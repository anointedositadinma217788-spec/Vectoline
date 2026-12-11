import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { designCallOther, isReasoningModel, openaiCostUsd } from "./providers.js";

const originalFetch = globalThis.fetch;
const MODEL = process.env.OPENAI_DESIGN_MODEL;
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (MODEL === undefined) delete process.env.OPENAI_DESIGN_MODEL;
  else process.env.OPENAI_DESIGN_MODEL = MODEL;
});

function chatReply(seen) {
  return async (url, init) => {
    seen.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 } }), { status: 200 });
  };
}

test("reasoning models: GPT-5.x / o-series, not 4.x", () => {
  assert.ok(isReasoningModel("gpt-5.4-mini") && isReasoningModel("gpt-5.5") && isReasoningModel("o3"));
  assert.ok(!isReasoningModel("gpt-4.1-mini") && !isReasoningModel("gpt-4o"));
});

test("openai prices: longest prefix wins; unknown models priced high", () => {
  assert.equal(openaiCostUsd("gpt-4.1-mini", 1e6, 1e6), 2);
  assert.equal(openaiCostUsd("gpt-4.1-2025-04-14", 1e6, 1e6), 10);
  assert.equal(openaiCostUsd("gpt-5.4-mini-2026-03-17", 1e6, 1e6), 5.25);
  assert.equal(openaiCostUsd("gpt-5.5", 1e6, 1e6), 35);
  assert.equal(openaiCostUsd("gpt-9-unknown", 1e6, 1e6), 35);
});

test("a GPT-5 design call sends max_completion_tokens + reasoning_effort, no temperature", async () => {
  process.env.OPENAI_DESIGN_MODEL = "gpt-5.4-mini";
  const seen = [];
  globalThis.fetch = chatReply(seen);
  const r = await designCallOther("openai", { system: "sys", messages: [{ role: "user", content: "hi" }], temperature: 0.4 });
  const b = seen[0].body;
  assert.equal(b.model, "gpt-5.4-mini");
  assert.ok(b.max_completion_tokens >= 32000 && !("max_tokens" in b) && !("temperature" in b));
  assert.equal(b.reasoning_effort, "medium");
  assert.equal(r.costUsd, 5.25);
});

test("gpt-4.1-mini keeps max_tokens + temperature", async () => {
  process.env.OPENAI_DESIGN_MODEL = "gpt-4.1-mini";
  const seen = [];
  globalThis.fetch = chatReply(seen);
  await designCallOther("openai", { system: "sys", messages: [{ role: "user", content: "hi" }], temperature: 0.2 });
  const b = seen[0].body;
  assert.equal(b.temperature, 0.2);
  assert.ok(b.max_tokens > 0 && !("reasoning_effort" in b));
});

test("Orion Pro designs with gpt-5.4-mini by default (not the chat model); repairs reason low", async () => {
  delete process.env.OPENAI_DESIGN_MODEL;
  const chat = process.env.OPENAI_MODEL;
  process.env.OPENAI_MODEL = "gpt-4.1-mini";
  try {
    const seen = [];
    globalThis.fetch = chatReply(seen);
    await designCallOther("openai", { system: "s", messages: [{ role: "user", content: "hi" }], effort: "low" });
    assert.equal(seen[0].body.model, "gpt-5.4-mini");
    assert.equal(seen[0].body.reasoning_effort, "low");
  } finally {
    if (chat === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = chat;
  }
});
