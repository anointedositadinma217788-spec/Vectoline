// Orion 2.0m Pro (Claude API): request contract, response reading, routing,
// failover, refusals, rate-limit headers and the daily spend guard. No key,
// no network: globalThis.fetch is stubbed (the SDK client resolves it per call).
import test from "node:test";
import assert from "node:assert/strict";

process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.GROQ_API_KEY = "test-groq-key";
process.env.OPENAI_API_KEY = "test-openai-key";
process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
delete process.env.AI_PROVIDER;
delete process.env.AI_OPENAI_PRIMARY;
delete process.env.AI_CLAUDE_PRIMARY;
delete process.env.CLAUDE_DAILY_BUDGET_USD;
process.env.BRAIN_MIN_INTERVAL_MS = "0";

const { buildClaudeRequest, readClaudeMessage, claudeUsage, claudeCostUsd, claudeConfig, effortFor } = await import("./claude.js");
const { chatBrain, resolveProvider, providerInfo, _resetProviderState } = await import("./brain.js");

const canvas = { count: 0, objects: [] };
const busy = { count: 1, objects: [{ i: 0, id: "o1", kind: "rect", x: 0, y: 0, w: 10, h: 10 }] };
const JPEG = { mimeType: "image/jpeg", data: "AAAA" };

const message = (text, extra = {}) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  stop_sequence: null,
  stop_details: null,
  usage: { input_tokens: 400, output_tokens: 200, cache_read_input_tokens: 1200, cache_creation_input_tokens: 0 },
  ...extra,
});
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const apiError = (status, type, msg, headers = {}) => json({ type: "error", error: { type, message: msg } }, status, headers);
const openaiOk = () => Response.json({ choices: [{ message: { content: '{"reply":"OpenAI here"}' } }] });

/** Run fn with a stubbed fetch; returns the calls it saw. */
async function withFetch(handler, fn) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url instanceof Request ? url.url : url);
    let body = null;
    try { body = init.body ? JSON.parse(String(init.body)) : null; } catch { body = null; }
    const headers = new Headers(init.headers || (url instanceof Request ? url.headers : undefined));
    calls.push({ url: u, body, headers });
    return handler(u, body, calls.length);
  };
  try {
    await fn(calls);
  } finally {
    globalThis.fetch = original;
  }
  return calls;
}

test("request: cached system block, images before text, explicit effort, no thinking/temperature", () => {
  const cfg = claudeConfig();
  const build = buildClaudeRequest("SYSTEM PROMPT", "make a flyer", { preview: JPEG, detail: JPEG, canvasEmpty: true }, cfg);
  assert.equal(build.model, "claude-opus-5-5");
  assert.deepEqual(build.system, [{ type: "text", text: "SYSTEM PROMPT", cache_control: { type: "ephemeral" } }]);
  const content = build.messages[0].content;
  assert.deepEqual(content.map((b) => b.type), ["image", "image", "text"]);
  assert.equal(content[0].source.media_type, "image/jpeg");
  assert.equal(build.output_config.effort, "medium");
  assert.equal(build.max_tokens, 16000);
  assert.ok(!("thinking" in build) && !("temperature" in build) && !("tool_choice" in build));
  assert.equal(build.fallbacks, "default");
  assert.deepEqual(build.betas, ["server-side-fallback-2026-07-01"]);
  // edits, repairs, review and the fix pass think less
  assert.equal(effortFor({ canvasEmpty: false }, cfg), "low");
  assert.equal(effortFor({ canvasEmpty: true, repair: true }, cfg), "low");
  assert.equal(effortFor({ mode: "review" }, cfg), "low");
  assert.equal(effortFor({ fixPass: true }, cfg), "low");
});

test("request: fallbacks can be switched off", () => {
  process.env.CLAUDE_FALLBACKS = "false";
  try {
    const body = buildClaudeRequest("S", "p", {}, claudeConfig());
    assert.ok(!("fallbacks" in body) && !("betas" in body));
  } finally {
    delete process.env.CLAUDE_FALLBACKS;
  }
});

test("response: refusal is its own error kind; usage counts cached tokens", () => {
  assert.throws(() => readClaudeMessage(message("", { stop_reason: "refusal", stop_details: { type: "refusal", category: "cyber" } })),
    (e) => e.kind === "refusal" && e.transient === false && /cyber/.test(e.detail));
  const read = readClaudeMessage(message('{"reply":"ok"}', { stop_reason: "max_tokens" }));
  assert.equal(read.truncated, true);
  const u = claudeUsage({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 });
  assert.deepEqual(u, { in: 130, out: 5, uncached: 10, cacheWrite: 20, cacheRead: 100 });
  // $4 in, $20 out, $0.20 cache read, $5 cache write per MTok
  assert.ok(Math.abs(claudeCostUsd(u) - (10 * 4 + 20 * 5 + 100 * 0.2 + 5 * 20) / 1e6) < 1e-12);
});

test("auto leads with Claude when its key is set; opt-out keeps OpenAI first", () => {
  _resetProviderState();
  assert.equal(resolveProvider("auto"), "claude");
  assert.equal(resolveProvider("claude"), "claude");
  process.env.AI_CLAUDE_PRIMARY = "false";
  try {
    assert.equal(resolveProvider("auto"), "openai");
  } finally {
    delete process.env.AI_CLAUDE_PRIMARY;
  }
  assert.equal(providerInfo().available.claude, true);
  assert.equal(providerInfo().claude.model, "claude-opus-5-5");
});

test("a Claude turn goes to the Messages API and records usage, cost and rate limits", async () => {
  _resetProviderState();
  const calls = await withFetch(
    () => json(message('{"reply":"Built a flyer","actions":[{"op":"setPage","presetId":"flyer"}]}'), 200, {
      "anthropic-ratelimit-tokens-remaining": "190000",
      "anthropic-ratelimit-tokens-limit": "200000",
      "anthropic-ratelimit-tokens-reset": new Date(Date.now() + 30_000).toISOString(),
    }),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "auto" });
      assert.equal(result.provider, "claude");
      assert.equal(result.reply, "Built a flyer");
      assert.equal(result.usage.cacheRead, 1200);
      assert.ok(result.usage.costUsd > 0);
    },
  );
  assert.match(calls[0].url, /api\.anthropic\.com\/v1\/messages/);
  assert.match(calls[0].headers.get("anthropic-beta") || "", /server-side-fallback-2026-07-01/);
  assert.equal(calls[0].headers.get("x-api-key"), "test-anthropic-key");
  assert.equal(calls[0].body.system[0].cache_control.type, "ephemeral");
  assert.equal(calls[0].body.output_config.effort, "medium");
  const budget = providerInfo().budgets.claude;
  assert.equal(budget.today.requests, 1);
  assert.ok(budget.today.costUsd > 0);
  assert.equal(budget.lastLimits.remainingTokens, 190000);
  assert.ok(budget.lastLimits.resetTokensS > 20 && budget.lastLimits.resetTokensS <= 30);
});

test("low Claude rate-limit headers never pre-refuse the next turn (metered tier)", async () => {
  _resetProviderState();
  const calls = await withFetch(
    () => json(message('{"reply":"ok"}'), 200, {
      "anthropic-ratelimit-tokens-remaining": "8000",
      "anthropic-ratelimit-tokens-limit": "8000",
      "anthropic-ratelimit-tokens-reset": new Date(Date.now() + 60_000).toISOString(),
    }),
    async () => {
      await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "claude" });
      // 8000 < prompt + 16000 max_tokens: this used to throw providers_cooling
      const result = await chatBrain([{ role: "user", text: "Make a poster" }], canvas, { provider: "claude" });
      assert.equal(result.provider, "claude");
      assert.ok(!result.fallbackNote, String(result.fallbackNote));
    },
  );
  assert.equal(calls.filter((c) => c.url.includes("anthropic.com")).length, 2);
});

test("an edit on a populated canvas runs at low effort and keeps an optional preview", async () => {
  _resetProviderState();
  const calls = await withFetch(() => json(message('{"reply":"Tweaked"}')), async () => {
    await chatBrain([{ role: "user", text: "make it bluer" }], busy, { provider: "claude", preview: JPEG, previewOptional: true });
  });
  assert.equal(calls[0].body.output_config.effort, "low");
  assert.equal(calls[0].body.messages[0].content[0].type, "image");
});

test("a 529 overload fails over to OpenAI", async () => {
  _resetProviderState();
  const calls = await withFetch(
    (url) => (url.includes("anthropic.com") ? apiError(529, "overloaded_error", "Overloaded") : openaiOk()),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a poster" }], canvas, { provider: "claude" });
      assert.equal(result.provider, "openai");
      assert.match(result.fallbackNote, /Claude is temporarily unavailable/);
    },
  );
  assert.match(calls[0].url, /anthropic\.com/);
  assert.match(calls[1].url, /openai\.com/);
});

test("a 429 cools Claude down for exactly retry-after; auto then leads with OpenAI", async () => {
  _resetProviderState();
  await withFetch(
    (url) => (url.includes("anthropic.com") ? apiError(429, "rate_limit_error", "rate limited", { "retry-after": "7" }) : openaiOk()),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a logo" }], canvas, { provider: "auto" });
      assert.equal(result.provider, "openai");
    },
  );
  const ms = providerInfo().cooldownMs.claude;
  assert.ok(ms > 6000 && ms <= 8000, `cooldown ${ms}`);
  assert.equal(resolveProvider("auto"), "openai");
});

test("a refusal sets no cooldown; auto mode lets another brain answer", async () => {
  _resetProviderState();
  await withFetch(
    (url) => (url.includes("anthropic.com")
      ? json(message("", { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null } }))
      : openaiOk()),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a card" }], canvas, { provider: "auto" });
      assert.equal(result.provider, "openai");
      assert.match(result.fallbackNote, /Claude declined this request/);
    },
  );
  assert.equal(providerInfo().cooldownMs.claude, 0);
  assert.equal(resolveProvider("auto"), "claude");
});

test("an empty credit balance (HTTP 400) is a quota wall that fails over", async () => {
  _resetProviderState();
  await withFetch(
    (url) => (url.includes("anthropic.com")
      ? apiError(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.")
      : openaiOk()),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a banner" }], canvas, { provider: "auto" });
      assert.equal(result.provider, "openai");
    },
  );
});

test("unreadable output gets one repair call at low effort", async () => {
  _resetProviderState();
  const calls = await withFetch(
    (url, _body, n) => json(message(n === 1 ? "not json at all" : '{"reply":"Fixed"}')),
    async () => {
      const result = await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "claude" });
      assert.equal(result.reply, "Fixed");
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.output_config.effort, "low");
});

test("the daily spend guard refuses before sending and auto falls back", async () => {
  _resetProviderState();
  process.env.CLAUDE_DAILY_BUDGET_USD = "0.000001";
  try {
    // first call spends past the tiny cap
    await withFetch(() => json(message('{"reply":"one"}')), async () => {
      await chatBrain([{ role: "user", text: "Make a flyer" }], canvas, { provider: "claude" });
    });
    const calls = await withFetch(
      (url) => (url.includes("anthropic.com") ? json(message('{"reply":"should not run"}')) : openaiOk()),
      async () => {
        const result = await chatBrain([{ role: "user", text: "Make another flyer" }], canvas, { provider: "auto" });
        assert.equal(result.provider, "openai");
      },
    );
    assert.ok(calls.every((c) => !c.url.includes("anthropic.com")), "no Claude call past the cap");
  } finally {
    delete process.env.CLAUDE_DAILY_BUDGET_USD;
  }
});
