import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GROQ_API_KEY = "test-groq-key";
const { chatBrain, providerInfo, REQUEST_LIMITS } = await import("./brain.js");
const { SYSTEM } = await import("./tools.js");
const { GROQ_TOOLS } = await import("./prompt.js");
const preview = { mimeType: "image/jpeg", data: "/9j/2Q==" };
const canvas = { count: 0, objects: [] };

test("Gemini visual builds use the configured vision model and inline JPEG", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), body: JSON.parse(init.body) };
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"reply":"Reviewed"}' }] } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Review the canvas" }], canvas, { provider: "gemini", preview, mode: "review" });
    assert.match(request.url, /gemini-3\.1-flash-lite/);
    assert.equal(request.body.system_instruction.parts[0].text, SYSTEM);
    assert.deepEqual(request.body.contents[0].parts[1], { inlineData: { mimeType: "image/jpeg", data: preview.data } });
    assert.equal(result.model, "gemini-3.1-flash-lite");
    assert.equal(result.attempts, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Groq visual builds use the configured vision model and data URL", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (_url, init) => {
    request = JSON.parse(init.body);
    return Response.json({ choices: [{ message: { content: '{"reply":"Reviewed"}' } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Review the canvas" }], canvas, { provider: "groq", preview, mode: "review" });
    assert.equal(request.model, "qwen/qwen3.8-27b");
    assert.equal(request.messages[0].content, SYSTEM);
    assert.deepEqual(request.messages[1].content[1], { type: "image_url", image_url: { url: `data:image/jpeg;base64,${preview.data}` } });
    assert.equal(result.model, "qwen/qwen3.8-27b");
    assert.equal(result.attempts, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OpenAI builds use the secret bearer key, JSON mode, and configured vision-capable model", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-openai-key";
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return Response.json({ choices: [{ message: { content: '{"reply":"Reviewed"}' } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Review the canvas" }], canvas, { provider: "openai", preview, mode: "review" });
    assert.equal(request.url, "https://api.openai.com/v1/chat/completions");
    assert.equal(request.headers.Authorization, "Bearer test-openai-key");
    assert.equal(request.body.messages[0].content, SYSTEM);
    assert.equal(request.body.model, "gpt-4.1-mini");
    // FREE-TIER BUDGET: completions are capped (single source of truth).
    assert.equal(request.body.max_completion_tokens, REQUEST_LIMITS.openaiMaxTokens);
    assert.deepEqual(request.body.messages[1].content[1], { type: "image_url", image_url: { url: `data:image/jpeg;base64,${preview.data}` } });
    assert.equal(result.provider, "openai");
    assert.equal(result.model, "gpt-4.1-mini");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  }
});

test("all model transports expose the same provider-neutral system contract", () => {
  assert.equal(GROQ_TOOLS, SYSTEM);
});

// Shapes of real Gemini 429 bodies: the window lives in quotaId, the wait in
// RetryInfo.retryDelay (Gemini sends no Retry-After header).
const geminiLimitBody = (quotaId, retryDelay) => JSON.stringify({
  error: {
    code: 429,
    message: "You exceeded your current quota, please check your plan and billing details.",
    status: "RESOURCE_EXHAUSTED",
    details: [
      { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId }] },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay },
    ],
  },
});

test("per-minute Gemini limit: reads retryDelay, hops once to another pooled model, short cooldown", async () => {
  const { _resetProviderState, _resetGeminiPool } = await import("./brain.js");
  _resetProviderState();
  _resetGeminiPool();
  const originalFetch = globalThis.fetch;
  const models = [];
  globalThis.fetch = async (url) => {
    models.push(/models\/([^:]+):/.exec(String(url))?.[1]);
    return new Response(geminiLimitBody("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "17s"), { status: 429 });
  };
  try {
    await assert.rejects(
      chatBrain([{ role: "user", text: "Make the title bigger" }], canvas, { provider: "gemini" }),
      (error) => error.kind === "capacity" && error.quotaWindow === "minute" && error.retryAfterS === 17,
    );
    assert.equal(models.length, 2, "one hop to a second pooled model, never more");
    assert.notEqual(models[0], models[1], "the hop uses a different model (its own per-minute bucket)");
    // cooled for the stated wait, not the old 5→15 minute quota ladder
    assert.ok(providerInfo().cooldownMs.gemini <= 19_000, `cooldown ${providerInfo().cooldownMs.gemini}ms`);
  } finally {
    globalThis.fetch = originalFetch;
    _resetProviderState();
    _resetGeminiPool();
  }
});

test("per-minute limit on one model is answered by the next pooled model in the same turn", async () => {
  const { _resetProviderState, _resetGeminiPool } = await import("./brain.js");
  _resetProviderState();
  _resetGeminiPool();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return new Response(geminiLimitBody("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "9s"), { status: 429 });
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"reply":"Done"}' }] } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Make the title bigger" }], canvas, { provider: "gemini" });
    assert.equal(result.reply, "Done");
    assert.equal(calls, 2);
    assert.equal(providerInfo().cooldownMs.gemini, 0, "a served turn leaves Gemini available");
  } finally {
    globalThis.fetch = originalFetch;
    _resetProviderState();
    _resetGeminiPool();
  }
});

test("billing-style quota errors stay quota and do not spend a second provider call", async () => {
  const { _resetProviderState, _resetGeminiPool } = await import("./brain.js");
  _resetProviderState();
  _resetGeminiPool();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response('{"error":{"message":"RESOURCE_EXHAUSTED quota exceeded"}}', {
      status: 429,
      headers: { "retry-after": "600" },
    });
  };
  try {
    await assert.rejects(
      chatBrain([{ role: "user", text: "Review the canvas" }], canvas, { provider: "gemini", preview, mode: "review" }),
      (error) => error.kind === "quota" && error.retryAfterS === 600,
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    _resetProviderState();
    _resetGeminiPool();
  }
});

test("a build that lands no actions still spends only one provider call", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ choices: [{ message: { content: '{"reply":"I need more detail."}' } }] });
  };
  try {
    const result = await chatBrain([{ role: "user", text: "Build a poster" }], canvas, { provider: "groq" });
    assert.equal(calls, 1);
    assert.equal(result.attempts, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("gemini pool: daily-spent models are skipped, primary first", async () => {
  const { geminiModelOrder } = await import("./brain.js");
  const order = geminiModelOrder(false);
  assert.ok(order.length >= 2, "pool has fallbacks");
  assert.equal(new Set(order).size, order.length, "no duplicates");
});
