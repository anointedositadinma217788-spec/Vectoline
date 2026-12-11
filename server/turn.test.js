// Turn-level brain behaviour (2026-10-17 audit): unreadable JSON is not an
// outage, and providers don't queue behind each other.
import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GROQ_API_KEY = "test-groq-key";
process.env.OPENAI_API_KEY = "test-openai-key";
delete process.env.AI_PROVIDER;
delete process.env.AI_OPENAI_PRIMARY;
process.env.BRAIN_MIN_INTERVAL_MS = "300";
const { chatBrain, providerInfo, _resetProviderState } = await import("./brain.js");
const canvas = { count: 0, objects: [] };
const openaiReply = (text) => Response.json({ choices: [{ message: { content: text } }] });
const geminiReply = (text) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("unreadable JSON is repaired on the same provider and leaves no cooldown", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (url) => {
    n++;
    if (!String(url).includes("openai.com")) throw new Error("unexpected provider");
    return openaiReply(n === 1 ? "sorry, here is prose and no JSON at all" : '{"reply":"Fixed"}');
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Make a poster" }], canvas, { provider: "auto" });
    assert.equal(result.reply, "Fixed");
    assert.equal(result.attempts, 2);
    assert.equal(providerInfo().cooldownMs.openai, 0, "bad JSON must not cool OpenAI down");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("bad JSON twice fans out in auto mode, still without a cooldown", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes("openai.com")) return openaiReply("not json");
    return geminiReply('{"reply":"Gemini took it"}');
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "auto" });
    assert.equal(result.provider, "gemini");
    assert.equal(urls.filter((u) => u.includes("openai.com")).length, 2, "one call + one repair");
    assert.equal(providerInfo().cooldownMs.openai, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("providers have their own lanes: OpenAI and Gemini calls overlap", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    await sleep(250);
    return String(url).includes("openai.com") ? openaiReply('{"reply":"A"}') : geminiReply('{"reply":"B"}');
  };
  try {
    const t0 = Date.now();
    const [a, b] = await Promise.all([
      chatBrain([{ role: "user", text: "one" }], canvas, { provider: "openai" }),
      chatBrain([{ role: "user", text: "two" }], canvas, { provider: "gemini" }),
    ]);
    const took = Date.now() - t0;
    assert.equal(a.provider, "openai");
    assert.equal(b.provider, "gemini");
    assert.ok(took < 450, `serialized lanes would take ≥500ms, took ${took}ms`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("coalesced identical turns: one bill, own result copies, one waiter's Stop spares the other", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    await sleep(120);
    return geminiReply('{"reply":"shared"}');
  };
  try {
    const msgs = [{ role: "user", text: "same ask" }];
    const ctrlA = new AbortController();
    const a = chatBrain(msgs, canvas, { provider: "gemini", signal: ctrlA.signal });
    const b = chatBrain(msgs, canvas, { provider: "gemini", signal: new AbortController().signal });
    const c = chatBrain(msgs, canvas, { provider: "gemini" });
    setTimeout(() => ctrlA.abort(), 20);
    await assert.rejects(a, /stopped/);
    const [rb, rc] = await Promise.all([b, c]);
    assert.equal(rb.reply, "shared");
    assert.equal(calls, 1, "identical in-flight prompts bill once");
    assert.notEqual(rb, rc, "each waiter gets its own result object");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a Stop while waiting in the queue returns at once, not after the gap", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => geminiReply('{"reply":"first"}');
  try {
    await chatBrain([{ role: "user", text: "warm" }], canvas, { provider: "gemini" });
    const ctrl = new AbortController();
    const t0 = Date.now();
    const p = chatBrain([{ role: "user", text: "second" }], canvas, { provider: "gemini", signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 20);
    await assert.rejects(p, /stopped/);
    assert.ok(Date.now() - t0 < 200, "the 300ms pacing gap must not delay the stop");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
