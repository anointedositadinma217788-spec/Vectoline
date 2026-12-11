// NVIDIA NIM brain: Studio design calls walk a model pool; chat/quick edits
// sit between Gemini and Groq in the free failover chain.
import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GROQ_API_KEY = "test-groq-key";
process.env.NVIDIA_API_KEY = "test-nvidia-key";
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.AI_PROVIDER;
delete process.env.NVIDIA_DESIGN_MODELS;
process.env.BRAIN_MIN_INTERVAL_MS = "0";
const { chatBrain, resolveProvider, providerInfo, _resetProviderState } = await import("./brain.js");
const { designCallOther, nvidiaPool, stripThink, NVIDIA_DEFAULT_POOL } = await import("./design/providers.js");
const { validateDesignPayload, handleDesign } = await import("./design/route.js");

const canvas = { count: 0, objects: [] };
const originalFetch = globalThis.fetch;
const reply = (content, extra = {}) => Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 }, ...extra });

test("stripThink keeps only the answer", () => {
  assert.equal(stripThink("<think>plan it</think>\n```js\nx\n```"), "```js\nx\n```");
  assert.equal(stripThink("reasoning…</think>answer"), "answer");
  assert.equal(stripThink("plain"), "plain");
});

test("the design pool defaults to the probed models; env overrides it", () => {
  assert.deepEqual(nvidiaPool(), NVIDIA_DEFAULT_POOL.split(","));
  process.env.NVIDIA_DESIGN_MODELS = " a/one , b/two,a/one ";
  try {
    assert.deepEqual(nvidiaPool(), ["a/one", "b/two"]);
  } finally {
    delete process.env.NVIDIA_DESIGN_MODELS;
  }
});

test("a design call walks the pool past 404 / 429 and reports $0", async () => {
  process.env.NVIDIA_DESIGN_MODELS = "gone/model,busy/model,good/model";
  const seen = [];
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    seen.push({ url: String(url), model: b.model, auth: init.headers.Authorization, body: b });
    if (b.model === "gone/model") return new Response("not found", { status: 404 });
    if (b.model === "busy/model") return new Response("slow down", { status: 429 });
    return reply("<think>hmm</think>Here.\n```js\nfunction build(w,h){}\n```");
  };
  try {
    const r = await designCallOther("nvidia", { system: "sys", messages: [{ role: "user", content: [{ type: "text", text: "brief" }, { type: "image", source: { media_type: "image/png", data: "AAAA" } }] }] });
    assert.deepEqual(seen.map((s) => s.model), ["gone/model", "busy/model", "good/model"]);
    assert.match(seen[0].url, /integrate\.api\.nvidia\.com/);
    assert.equal(seen[0].auth, "Bearer test-nvidia-key");
    assert.equal(typeof seen[2].body.messages[1].content, "string", "images are dropped: user content is plain text");
    assert.equal(r.model, "good/model");
    assert.equal(r.costUsd, 0);
    assert.ok(!r.text.includes("think") && r.text.includes("function build"));
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.NVIDIA_DESIGN_MODELS;
  }
});

test("a 401 stops the walk (a bad key is not a busy model)", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response("bad key", { status: 401 });
  };
  try {
    await assert.rejects(designCallOther("nvidia", { system: "s", messages: [{ role: "user", content: "x" }] }), (e) => e.kind === "auth");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Studio accepts nvidia; it never gets the look step or the canvas image", async () => {
  assert.equal(validateDesignPayload({ mode: "generate", provider: "nvidia", brief: "A flyer", page: { w: 800, h: 1000 } }), null);
  assert.match(validateDesignPayload({ mode: "critique", provider: "nvidia", history: [], image: {} }) ?? "", /Orion Pro only/);
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return reply("Done.\n```js\nfunction build(w,h){ const k = kit(w,h); return k.build(); }\n```");
  };
  try {
    const out = await handleDesign({ mode: "generate", provider: "nvidia", brief: "A bake sale flyer", page: { w: 800, h: 1000 } });
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.match(out.body.program, /function build/);
    // user 2026-12-07: Nova designs its own layout in code, never copies a template
    const turn = JSON.stringify(sent[0].messages.at(-1));
    assert.match(turn, /Design an ORIGINAL layout/);
    assert.ok(!turn.includes("TEMPLATE TO ADAPT"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat: nvidia resolves by name and serves quick edits", async () => {
  _resetProviderState();
  assert.equal(resolveProvider("nvidia"), "nvidia");
  const urls = [];
  globalThis.fetch = async (url, init) => {
    urls.push(String(url));
    const b = JSON.parse(init.body);
    assert.ok(!("response_format" in b), "no json_object mode on NIM");
    return reply('<think>ok</think>{"reply":"Moved it"}');
  };
  try {
    const r = await chatBrain([{ role: "user", text: "move the title up" }], canvas, { provider: "nvidia" });
    assert.equal(r.provider, "nvidia");
    assert.equal(r.reply, "Moved it");
    assert.match(urls[0], /integrate\.api\.nvidia\.com/);
  } finally {
    globalThis.fetch = originalFetch;
    _resetProviderState();
  }
});

test("chat: a Gemini outage fails over to NVIDIA before Groq", async () => {
  _resetProviderState();
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes("googleapis")) return new Response("down", { status: 503 });
    return reply('{"reply":"Backup"}');
  };
  try {
    const r = await chatBrain([{ role: "user", text: "make it blue" }], canvas, { provider: "gemini" });
    assert.equal(r.provider, "nvidia");
    assert.ok(!urls.some((u) => u.includes("groq")));
  } finally {
    globalThis.fetch = originalFetch;
    _resetProviderState();
  }
});

test("NVIDIA_THINKING switches nemotron thinking; other models get no extra field", async () => {
  const bodies = [];
  globalThis.fetch = async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    return reply("```js\nfunction build(w,h){}\n```");
  };
  try {
    process.env.NVIDIA_THINKING = "off";
    process.env.NVIDIA_DESIGN_MODELS = "nvidia/nemotron-x";
    await designCallOther("nvidia", { system: "s", messages: [{ role: "user", content: "x" }] });
    process.env.NVIDIA_DESIGN_MODELS = "poolside/laguna-xs";
    await designCallOther("nvidia", { system: "s", messages: [{ role: "user", content: "x" }] });
    delete process.env.NVIDIA_THINKING;
    process.env.NVIDIA_DESIGN_MODELS = "nvidia/nemotron-x";
    await designCallOther("nvidia", { system: "s", messages: [{ role: "user", content: "x" }] });
    process.env.NVIDIA_THINKING = "model";
    await designCallOther("nvidia", { system: "s", messages: [{ role: "user", content: "x" }] });
    assert.deepEqual(bodies[0].chat_template_kwargs, { enable_thinking: false });
    assert.ok(!("chat_template_kwargs" in bodies[1]));
    assert.deepEqual(bodies[2].chat_template_kwargs, { enable_thinking: false }, "unset = off (speed)");
    assert.ok(!("chat_template_kwargs" in bodies[3]), "model = model default");
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.NVIDIA_THINKING;
    delete process.env.NVIDIA_DESIGN_MODELS;
  }
});

test("a failed NVIDIA design call is not reported as Claude", async () => {
  globalThis.fetch = async () => new Response("bad", { status: 400 });
  try {
    const out = await handleDesign({ mode: "generate", provider: "nvidia", brief: "A flyer", page: { w: 800, h: 1000 } });
    assert.equal(out.status, 502);
    assert.match(out.body.error, /^NVIDIA call failed \(400\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("provider info lists nvidia", () => {
  const info = providerInfo();
  assert.equal(info.available.nvidia, true);
  assert.ok(info.nvidia?.model);
  assert.ok("nvidia" in info.cooldownMs);
});
