// The turn deadline is read at import, so it gets a file of its own.
import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.OPENAI_API_KEY = "test-openai-key";
delete process.env.AI_PROVIDER;
delete process.env.AI_OPENAI_PRIMARY;
process.env.BRAIN_MIN_INTERVAL_MS = "0";
// timeLeft() needs 4s of margin: with 4.6s total, one 700ms call exhausts it
process.env.BRAIN_TURN_DEADLINE_MS = "4600";
const { chatBrain, _resetProviderState } = await import("./brain.js");
const canvas = { count: 0, objects: [] };

test("past the deadline no repair, rescue or fan-out call starts", async () => {
  _resetProviderState();
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    await new Promise((r) => setTimeout(r, 700));
    return Response.json({ choices: [{ message: { content: "no json here" } }] });
  };
  try {
    await assert.rejects(chatBrain([{ role: "user", text: "Make a poster" }], canvas, { provider: "auto" }), /openai_bad_json/);
    assert.equal(urls.length, 1, "the repair and the Gemini fallback would have exceeded the deadline");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
