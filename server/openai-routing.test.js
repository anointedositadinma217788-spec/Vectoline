// A configured OpenAI key leads auto mode; the free tiers back it up.
import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GROQ_API_KEY = "test-groq-key";
process.env.OPENAI_API_KEY = "test-openai-key";
delete process.env.AI_PROVIDER;
delete process.env.AI_OPENAI_PRIMARY;
process.env.BRAIN_MIN_INTERVAL_MS = "0";
const { chatBrain, resolveProvider } = await import("./brain.js");
const canvas = { count: 0, objects: [] };
const ask = [{ role: "user", text: "Make a poster" }];

test("auto resolves to OpenAI when its key is set", () => {
  assert.equal(resolveProvider("auto"), "openai");
  assert.equal(resolveProvider("gemini"), "gemini");
});

test("auto sends the turn to OpenAI first", async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return Response.json({ choices: [{ message: { content: '{"reply":"Done"}' } }] });
  };
  try {
    const result = await chatBrain(ask, canvas, { provider: "auto" });
    assert.equal(result.provider, "openai");
    assert.match(urls[0], /api\.openai\.com/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an OpenAI outage fails over to a free provider", async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).includes("openai.com")) return new Response("down", { status: 503 });
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"reply":"Backup"}' }] } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "openai" });
    assert.match(urls[0], /api\.openai\.com/);
    assert.equal(result.provider, "gemini");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
