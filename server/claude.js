// ============================================================================
// claude.js — Orion 2.0m Pro (Claude API) request/response shaping.
//
// Pure helpers only: brain.js owns the transport, retries, cooldowns and
// budget ledger exactly as for the other providers. Keeping these pure makes
// the request contract unit-testable without a key or a network.
//
// Contract (Claude API, 2026-10, claude-opus-5-5):
// - thinking is always on (adaptive) on Opus 5.5: never send `thinking`
//   (disabled / budget_tokens are 400s) and never send `temperature`.
// - depth is set by output_config.effort; Opus 5.5 defaults to "medium", so
//   it is always sent explicitly.
// - the provider-neutral system prompt rides in ONE cached system block; it
//   never varies per call, so every call after the first reads it from cache.
// - images go before the text block.
// - refusals arrive as HTTP 200 with stop_reason "refusal"; the server-side
//   fallback opt-in reroutes a false positive to the recommended model.
// ============================================================================

const env = (name, fallback) => {
  const v = (process.env[name] || "").trim();
  return v || fallback;
};

const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);
const effortEnv = (name, fallback) => {
  const v = env(name, fallback).toLowerCase();
  return EFFORTS.has(v) ? v : fallback;
};

function intEnv(name, fallback, min, max) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function numEnv(name, fallback, min = 0) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

/** Live config (read per call so tests and /api/provider see env changes). */
export function claudeConfig() {
  const model = env("CLAUDE_MODEL", "claude-opus-5-5");
  return {
    model,
    visionModel: env("CLAUDE_VISION_MODEL", model),
    // thinking counts toward max_tokens: a compose reply is ~200 tokens but
    // the thinking before it needs room, or replies get cut off
    maxTokens: intEnv("CLAUDE_MAX_TOKENS", 16000, 1024, 64000),
    effortBuild: effortEnv("CLAUDE_EFFORT_BUILD", "medium"),
    effortEdit: effortEnv("CLAUDE_EFFORT_EDIT", "low"),
    timeoutMs: intEnv("CLAUDE_TIMEOUT_MS", 60000, 5000, 600000),
    fallbacks: process.env.CLAUDE_FALLBACKS !== "false",
    // 0 disables the daily spend guard
    dailyBudgetUsd: numEnv("CLAUDE_DAILY_BUDGET_USD", 5),
    // list prices per million tokens (Claude Opus 5.5, 2026-10); estimates only
    price: {
      input: numEnv("CLAUDE_PRICE_INPUT", 4),
      output: numEnv("CLAUDE_PRICE_OUTPUT", 20),
      cacheRead: numEnv("CLAUDE_PRICE_CACHE_READ", 0.2),
      cacheWrite: numEnv("CLAUDE_PRICE_CACHE_WRITE", 5),
    },
  };
}

export const CLAUDE_FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** low for edits/review/fix/repair, the build effort for a new design. */
export function effortFor(opts = {}, cfg = claudeConfig()) {
  const edit = !!(opts.repair || opts.fixPass || opts.mode === "review" || opts.canvasEmpty === false);
  return edit ? cfg.effortEdit : cfg.effortBuild;
}

function imageBlock(preview) {
  return { type: "image", source: { type: "base64", media_type: preview.mimeType, data: preview.data } };
}

/** Messages API body for one Jimoo turn (beta endpoint when fallbacks are on). */
export function buildClaudeRequest(system, prompt, opts = {}, cfg = claudeConfig()) {
  const content = [];
  if (opts.preview) {
    content.push(imageBlock(opts.preview));
    if (opts.detail) content.push(imageBlock(opts.detail));
  }
  content.push({ type: "text", text: String(prompt) });
  const body = {
    model: opts.preview ? cfg.visionModel : cfg.model,
    max_tokens: cfg.maxTokens,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
    output_config: { effort: effortFor(opts, cfg) },
  };
  if (cfg.fallbacks) {
    body.betas = [CLAUDE_FALLBACK_BETA];
    body.fallbacks = "default";
  }
  return body;
}

/** Total prompt tokens = uncached + cache writes + cache reads. */
export function claudeUsage(usage) {
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const uncached = n(usage?.input_tokens);
  const cacheWrite = n(usage?.cache_creation_input_tokens);
  const cacheRead = n(usage?.cache_read_input_tokens);
  return { in: uncached + cacheWrite + cacheRead, out: n(usage?.output_tokens), uncached, cacheWrite, cacheRead };
}

/** Estimated USD for one call from its usage (list prices, not the bill). */
export function claudeCostUsd(u, cfg = claudeConfig()) {
  if (!u) return 0;
  const p = cfg.price;
  const usd = (u.uncached * p.input + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead + u.out * p.output) / 1e6;
  return Number.isFinite(usd) ? usd : 0;
}

/**
 * Read a Messages API response. Returns { text, usage, model, servedByFallback }
 * or throws an error shaped like brain.js errors:
 * - refusal  -> kind "refusal" (no cooldown; auto mode may try another brain)
 * - max_tokens with no closing JSON -> handled by the caller's badJson path
 *   (`truncated` is set here so the repair asks for a shorter answer)
 */
export function readClaudeMessage(msg) {
  if (!msg || typeof msg !== "object") {
    const err = new Error("empty_response");
    err.transient = true;
    throw err;
  }
  if (msg.stop_reason === "refusal") {
    const err = new Error("claude_refusal");
    err.kind = "refusal";
    err.transient = false;
    const cat = msg.stop_details && typeof msg.stop_details.category === "string" ? msg.stop_details.category : null;
    err.detail = cat ? `declined (${cat})` : "declined";
    throw err;
  }
  const blocks = Array.isArray(msg.content) ? msg.content : [];
  const text = blocks
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");
  const iterations = Array.isArray(msg.usage?.iterations) ? msg.usage.iterations : [];
  return {
    text,
    truncated: msg.stop_reason === "max_tokens",
    usage: claudeUsage(msg.usage),
    model: typeof msg.model === "string" ? msg.model : null,
    servedByFallback: iterations.some((it) => it && it.type === "fallback_message"),
  };
}
