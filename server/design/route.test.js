import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { handleDesign, validateDesignPayload, validHistory } from "./route.js";

const originalFetch = globalThis.fetch;
const KEY = process.env.ANTHROPIC_API_KEY;
const BUDGET = process.env.CLAUDE_DAILY_BUDGET_USD;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = KEY;
  if (BUDGET === undefined) delete process.env.CLAUDE_DAILY_BUDGET_USD;
  else process.env.CLAUDE_DAILY_BUDGET_USD = BUDGET;
});

const PROG = "function build(w, h) {\n  const k = kit(w, h);\n  k.bg();\n  return k.build();\n}";
const page = { w: 1080, h: 1080, presetId: "sq", name: "Square post" };

/** A Messages API SSE stream carrying one text reply (what the SDK's stream() parses). */
function sseReply(text, stop = "end_turn", seen = []) {
  return async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const body =
      ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 } } }) +
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }) +
      ev("content_block_stop", { index: 0 }) +
      ev("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 900 } }) +
      ev("message_stop", {});
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
}

test("validation: modes, brief, page, history, image", () => {
  assert.equal(validateDesignPayload({ mode: "generate", brief: "Yoga flyer", page }), null);
  assert.match(validateDesignPayload({ mode: "generate", brief: "", page }), /brief/);
  assert.match(validateDesignPayload({ mode: "generate", brief: "x".repeat(5000), page }), /brief/);
  assert.match(validateDesignPayload({ mode: "generate", brief: "ok", page: { w: 10, h: 10 } }), /page/);
  assert.match(validateDesignPayload({ mode: "hack" }), /mode/);
  const h = [{ role: "user", content: "brief" }, { role: "assistant", content: [{ type: "text", text: "x" }] }];
  assert.equal(validHistory(h), true);
  assert.equal(validHistory([...h, { role: "user", content: "y" }]), false, "must end on assistant");
  assert.equal(validHistory([h[1], h[0]]), false, "must start on user");
  assert.equal(validHistory([h[0], { role: "assistant", content: [{ type: "tool_use", id: "x", name: "y", input: {} }] }]), false);
  assert.equal(validHistory([{ role: "user", content: [{ type: "image", source: { type: "url", url: "http://evil" } }] }, h[1]]), false);
  assert.match(validateDesignPayload({ mode: "repair", history: h }), /issues or error/);
  assert.equal(validateDesignPayload({ mode: "repair", history: h, issues: "1. [collision] …" }), null);
  assert.equal(validateDesignPayload({ mode: "repair", history: h, error: { kind: "runtime", message: "boom" } }), null);
  assert.match(validateDesignPayload({ mode: "critique", history: h, image: { mimeType: "image/gif", data: "AAAA" } }), /image/);
  assert.match(validateDesignPayload({ mode: "critique", history: h, image: { mimeType: "image/png", data: "not base64!" } }), /image/);
  assert.equal(validateDesignPayload({ mode: "critique", history: h, image: { mimeType: "image/png", data: "iVBORw0KGgo=" } }), null);
});

test("no Claude key → 503 NO_CLAUDE (client falls back to compose)", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const r = await handleDesign({ mode: "generate", brief: "Yoga flyer", page });
  assert.equal(r.status, 503);
  assert.equal(r.body.code, "NO_CLAUDE");
});

test("generate: examples in the prompt, cached system, program + history back", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  const seen = [];
  globalThis.fetch = sseReply(`A calm yoga flyer.\n\`\`\`js\n${PROG}\n\`\`\``, "end_turn", seen);
  const r = await handleDesign({ mode: "generate", brief: "Flyer for Still Water Yoga — free first class", page: { w: 630, h: 891, presetId: "flyer" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.reply, "A calm yoga flyer.");
  assert.match(r.body.program, /function build\(w, h\)/);
  assert.equal(r.body.history.length, 2);
  assert.equal(r.body.history[1].role, "assistant");
  assert.ok(r.body.anchor, "an anchor template was retrieved");
  const req = seen[0].body;
  assert.equal(req.model, "claude-opus-5-5");
  assert.equal(req.output_config.effort, "high");
  assert.equal(req.system[0].cache_control.type, "ephemeral");
  assert.ok(!("thinking" in req) && !("temperature" in req));
  assert.match(req.messages[0].content, /ANCHOR/);
  assert.ok(r.body.usage.costUsd > 0);
});

test("repair + critique build their own user turns; SHIP is detected", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  const history = [{ role: "user", content: "brief" }, { role: "assistant", content: [{ type: "text", text: "x" }] }];
  let seen = [];
  globalThis.fetch = sseReply(`Fixed.\n\`\`\`js\n${PROG}\n\`\`\``, "end_turn", seen);
  const rep = await handleDesign({ mode: "repair", history, issues: "1. [collision] A × B" });
  assert.equal(rep.status, 200);
  assert.match(seen[0].body.messages[2].content, /quality gate[\s\S]*collision/);
  assert.equal(seen[0].body.output_config.effort, "medium");
  seen = [];
  globalThis.fetch = sseReply("SHIP", "end_turn", seen);
  const cr = await handleDesign({ mode: "critique", history, image: { mimeType: "image/png", data: "iVBORw0KGgo=" } });
  assert.equal(cr.status, 200);
  assert.equal(cr.body.ship, true);
  assert.equal(cr.body.program, null);
  const last = seen[0].body.messages.at(-1);
  assert.equal(last.content[0].type, "image");
  assert.match(last.content[1].text, /SHIP/);
});

test("gemini / openai: adapt-mode prompt, own endpoints; only openai looks", async () => {
  process.env.GEMINI_API_KEY = "g-key";
  process.env.OPENAI_API_KEY = "o-key";
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    const text = `Adapted.\n\`\`\`js\n${PROG}\n\`\`\``;
    if (String(url).includes("generativelanguage")) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 7000, candidatesTokenCount: 900 } }), { status: 200 });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 7000, completion_tokens: 900 } }), { status: 200 });
  };
  const g = await handleDesign({ mode: "generate", provider: "gemini", brief: "Flyer for Still Water Yoga", page: { w: 630, h: 891, presetId: "flyer" } });
  assert.equal(g.status, 200, JSON.stringify(g.body));
  assert.equal(g.body.provider, "gemini");
  assert.match(g.body.program, /function build/);
  assert.match(seen[0].url, /generativelanguage\.googleapis\.com/);
  assert.match(seen[0].body.contents[0].parts[0].text, /TEMPLATE TO ADAPT/);
  assert.equal(g.body.history[1].role, "assistant");
  // the history round-trips into a repair on the same brain
  const rep = await handleDesign({ mode: "repair", provider: "gemini", history: g.body.history, issues: "1. [collision] A × B" });
  assert.equal(rep.status, 200);
  assert.equal(seen[1].body.contents.at(-2).role, "model");
  const o = await handleDesign({ mode: "generate", provider: "openai", brief: "Gym flyer", page });
  assert.equal(o.status, 200);
  assert.match(seen[2].url, /openai\.com/);
  assert.equal(seen[2].body.messages[0].role, "system");
  assert.ok(o.body.usage.costUsd > 0 && o.body.usage.costUsd < 0.01);
  assert.match(validateDesignPayload({ mode: "critique", provider: "gemini", history: g.body.history, image: { mimeType: "image/png", data: "iVBORw0KGgo=" } }), /Claude \/ Orion Pro only/);
  assert.match(validateDesignPayload({ mode: "generate", provider: "groq", brief: "x", page }), /provider/);
  // the ADAPT generate turn asks for a layout plan, and the plan never reaches the user
  assert.match(seen[0].body.contents[0].parts[0].text, /LAYOUT PLAN:/);
  // Orion Pro looks: critique with a readout, a defects-only prompt, low effort
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    const text = "Fixed the empty card.\nLAYOUT PLAN:\n- top 30%\n```js\n" + PROG + "\n```";
    return new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 7000, completion_tokens: 900 } }), { status: 200 });
  };
  const look = await handleDesign({ mode: "critique", provider: "openai", history: o.body.history, image: { mimeType: "image/png", data: "iVBORw0KGgo=" }, readout: "Page 630×891 px\n#pa_1  k.head L4  text  40,40 500×80" });
  assert.equal(look.status, 200, JSON.stringify(look.body));
  assert.equal(look.body.reply, "Fixed the empty card.");
  const lastTurn = seen.at(-1).body.messages.at(-1).content;
  assert.equal(lastTurn[0].type, "image_url");
  assert.match(lastTurn[1].text, /CONCRETE defects only/);
  assert.match(lastTurn[1].text, /WHAT YOUR CODE DREW[\s\S]*k\.head L4/);
  assert.equal(seen.at(-1).body.reasoning_effort, "low");
  // repairs carry the readout too
  await handleDesign({ mode: "repair", provider: "openai", history: o.body.history, issues: "1. [collision] A × B", readout: "Page 630×891 px\n#pa_2  k.body L6  text" });
  assert.match(seen.at(-1).body.messages.at(-1).content, /WHAT YOUR CODE DREW[\s\S]*k\.body L6/);
  assert.match(validateDesignPayload({ mode: "repair", provider: "openai", history: o.body.history, issues: "x", readout: "y".repeat(17000) }), /readout/);
  delete process.env.GEMINI_API_KEY;
  const nokey = await handleDesign({ mode: "generate", provider: "gemini", brief: "x", page });
  assert.equal(nokey.status, 503);
});

test("refusal → 422 REFUSAL; upstream error → 502; spend cap → 429", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  globalThis.fetch = sseReply("", "refusal");
  const r1 = await handleDesign({ mode: "generate", brief: "x", page });
  assert.equal(r1.status, 422);
  assert.equal(r1.body.code, "REFUSAL");
  globalThis.fetch = async () => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "bad" } }), { status: 400, headers: { "content-type": "application/json" } });
  const r2 = await handleDesign({ mode: "generate", brief: "x", page });
  assert.equal(r2.status, 502);
  assert.equal(r2.body.code, "UPSTREAM");
  process.env.CLAUDE_DAILY_BUDGET_USD = "0.000001";
  globalThis.fetch = sseReply(`ok\n\`\`\`js\n${PROG}\n\`\`\``);
  await handleDesign({ mode: "generate", brief: "x", page }); // records spend
  const r3 = await handleDesign({ mode: "generate", brief: "x", page });
  assert.equal(r3.status, 429);
  assert.equal(r3.body.code, "BUDGET");
});

test("edit: validation (program, instruction, page, sizes, image Claude + Orion Pro)", () => {
  const ok = { mode: "edit", program: PROG, instruction: "Make the headline bigger", page };
  assert.equal(validateDesignPayload(ok), null);
  assert.equal(validateDesignPayload({ ...ok, changes: "- text moved", selection: "- text \"Hi\"", provider: "gemini" }), null);
  assert.match(validateDesignPayload({ ...ok, program: "const x = 1;" }), /program/);
  assert.match(validateDesignPayload({ ...ok, program: "function build(){}" + "x".repeat(70 * 1024) }), /program/);
  assert.match(validateDesignPayload({ ...ok, instruction: "" }), /instruction/);
  assert.match(validateDesignPayload({ ...ok, page: { w: 10, h: 10 } }), /page/);
  assert.match(validateDesignPayload({ ...ok, changes: "x".repeat(7000) }), /changes/);
  assert.equal(validateDesignPayload({ ...ok, image: { mimeType: "image/jpeg", data: "AAAA" }, provider: "openai" }), null);
  assert.match(validateDesignPayload({ ...ok, image: { mimeType: "image/jpeg", data: "AAAA" }, provider: "gemini" }), /Claude \/ Orion Pro only/);
  assert.equal(validateDesignPayload({ ...ok, readout: "Page 1×1" }), null);
  assert.equal(validateDesignPayload({ ...ok, image: { mimeType: "image/jpeg", data: "AAAA" } }), null);
  assert.match(validateDesignPayload({ ...ok, image: { mimeType: "image/gif", data: "AAAA" } }), /image/);
});

test("edit: the turn carries program, request, hand changes, selection and the canvas image", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  const seen = [];
  globalThis.fetch = sseReply(`Made the headline bigger.\n\`\`\`js\n${PROG}\n\`\`\``, "end_turn", seen);
  const r = await handleDesign({
    mode: "edit", program: PROG, instruction: "Make the headline bigger", page,
    changes: "- text \"Sale\": text → \"Big Sale\"", selection: "- text \"Big Sale\" at 10,10 200×40",
    image: { mimeType: "image/jpeg", data: "AAAA" },
    readout: "Page 630×891 px\n#pq_3  k.head L5  text  40,40 500×80  \"Sale\"",
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.reply, "Made the headline bigger.");
  assert.match(r.body.program, /function build/);
  const req = seen[0].body;
  assert.equal(req.output_config.effort, "medium");
  const blocks = req.messages[0].content;
  assert.equal(blocks[1].type, "image");
  const text = blocks[2].text;
  assert.match(text, /design currently on the user's canvas/);
  assert.match(text, /function build/);
  assert.match(text, /HAND CHANGES[\s\S]*Big Sale/);
  assert.match(text, /SELECTED/);
  assert.match(text, /USER REQUEST:\nMake the headline bigger/);
  assert.match(text, /THE CANVAS NOW[\s\S]*k\.head L5/);
  // the critique after an edit checks the request
  const crit = [];
  globalThis.fetch = sseReply("SHIP", "end_turn", crit);
  const c = await handleDesign({ mode: "critique", history: r.body.history.map((m) => (m.role === "user" ? { role: "user", content: "x" } : m)), image: { mimeType: "image/jpeg", data: "AAAA" }, focus: "Make the headline bigger" });
  assert.equal(c.status, 200);
  assert.equal(c.body.ship, true);
  assert.match(crit[0].body.messages.at(-1).content[1].text, /The user asked: "Make the headline bigger"/);
});

test("edit: a no-change reply comes back with no program", async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  globalThis.fetch = sseReply("It already uses blue — nothing to change.");
  const r = await handleDesign({ mode: "edit", program: PROG, instruction: "use blue", page });
  assert.equal(r.status, 200);
  assert.equal(r.body.program, null);
});
