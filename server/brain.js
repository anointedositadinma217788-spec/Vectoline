// ============================================================================
// brain.js — BRAIN transport stage of the agentic pipeline (Claude + OpenAI + Gemini + Groq).
//
//   chatBrain(messages, canvas, opts) -> sanitized { reply, actions, ... }
//
// Pipeline: PROMPT (prompt.js) → one provider call (20s timeout) → FILTER
// (sight.js duplicate guard) → CONTRACT (tools.js sanitizer).
//
// - opts.provider: "auto" | "claude" | "gemini" | "groq" | "nvidia" | "openai" (default "auto").
//   NVIDIA NIM (NVIDIA_API_KEY, NVIDIA_MODEL) sits between Gemini and Groq in
//   every free-tier failover chain.
//   auto leads with Claude (Orion 2.0m Pro) when ANTHROPIC_API_KEY is set
//   (AI_CLAUDE_PRIMARY=false opts out), then OpenAI, then the free tiers.
//   auto leads with OpenAI when OPENAI_API_KEY is set (AI_OPENAI_PRIMARY=false
//   opts out), then Gemini, then Groq. Without the key: Gemini, then Groq.
// - Single model per provider (env override, no ladder):
//     GEMINI_MODEL (default "gemini-3.5-flash-lite")
//     GROQ_MODEL   (default "openai/gpt-oss-120b")
//     GROQ_API_URL (default "https://api.groq.com/openai/v1/chat/completions")
//     OPENAI_MODEL (default "gpt-4.1-mini"), OPENAI_API_URL (official endpoint)
// - Diagnostics: result.attempts is always one for successful calls.
// ============================================================================

import { SYSTEM, sanitizeResult, extractJson } from "./tools.js";
import { buildPrompt, GROQ_TOOLS } from "./prompt.js";
import { checkPlacements } from "./sight.js";
import { geminiImagePart, groqImagePart } from "./vision.js";
import Anthropic from "@anthropic-ai/sdk";
import { buildClaudeRequest, claudeConfig, claudeCostUsd, readClaudeMessage } from "./claude.js";
import { stripThink, nvidiaThinking } from "./design/providers.js";

const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim() || "gemini-3.5-flash-lite";
const GEMINI_VISION_MODEL = (process.env.GEMINI_VISION_MODEL || "gemini-3.1-flash-lite").trim() || "gemini-3.1-flash-lite";
const GROQ_MODEL = (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim() || "openai/gpt-oss-120b";
const GROQ_VISION_MODEL = (process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b").trim() || "qwen/qwen3.8-27b";
const GROQ_API_URL = (process.env.GROQ_API_URL || "https://api.groq.com/openai/v1/chat/completions").trim();
const OPENAI_MODEL = (process.env.OPENAI_MODEL || "gpt-4.1-mini").trim() || "gpt-4.1-mini";
const OPENAI_VISION_MODEL = (process.env.OPENAI_VISION_MODEL || OPENAI_MODEL).trim() || OPENAI_MODEL;
const OPENAI_API_URL = (process.env.OPENAI_API_URL || "https://api.openai.com/v1/chat/completions").trim();
// NVIDIA NIM free trial: quick edits/chat use one fast model (ultra answered a
// short task in 2.4 s on the 2026-12-04 probe); super-vl reads images.
const NVIDIA_MODEL = (process.env.NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b").trim() || "nvidia/nemotron-3-ultra-550b-a55b";
const NVIDIA_VISION_MODEL = (process.env.NVIDIA_VISION_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b").trim() || "nvidia/nemotron-3.5-super-vl-120b-a12b";
const NVIDIA_API_URL = (process.env.NVIDIA_API_URL || "https://integrate.api.nvidia.com/v1/chat/completions").trim();

function envInt(name, fallback, min = 128, max = 32768) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

// FREE-TIER BUDGET: Groq's free plan gives openai/gpt-oss-120b 8,000 TPM /
// 200,000 TPD (measured live 2026-09-30: empty prompt ~2235 input tokens,
// heavy 30-object prompt ~3520; +2048 reserved = 4283/5568 per edit, so two
// rapid heavies exceed the 8k minute). Completion budgets are capped here
// and overridable per .env. Reasoning tokens count against
// max_tokens on gpt-oss, so the default effort is "low".
const GROQ_MAX_TOKENS = envInt("GROQ_MAX_TOKENS", 1400);
const GEMINI_MAX_TOKENS = envInt("GEMINI_MAX_TOKENS", 1500);
// OpenAI is metered, not free-tier: a roomier cap keeps full builds from
// truncating mid-JSON (gpt-4.1-mini output is cheap).
const OPENAI_MAX_TOKENS = envInt("OPENAI_MAX_TOKENS", 2500);
// NVIDIA free trial is request-limited (~40 RPM), not token-limited; reasoning
// tokens count against the cap, so leave room for the action JSON.
const NVIDIA_MAX_TOKENS = envInt("NVIDIA_MAX_TOKENS", 4000);
const GROQ_REASONING_EFFORT = (process.env.GROQ_REASONING_EFFORT || "low").trim() || "low";
const REASONING_EFFORTS = new Set(["low", "medium", "high"]);

/** Token caps the transports actually send (single source of truth for probe + budget math). */
export const REQUEST_LIMITS = {
  groqMaxTokens: GROQ_MAX_TOKENS,
  geminiMaxTokens: GEMINI_MAX_TOKENS,
  openaiMaxTokens: OPENAI_MAX_TOKENS,
  groqReasoningEffort: REASONING_EFFORTS.has(GROQ_REASONING_EFFORT) ? GROQ_REASONING_EFFORT : "low",
};

/** Rough token estimate for a request payload (prose + JSON tokenize near 4 chars/token). */
export function estimateRequestTokens(promptChars) {
  return Math.ceil((Math.max(0, Number(promptChars) || 0) / 4) * 1.08);
}
const PROVIDER_COOLDOWNS = new Map();
const PROVIDER_FAILURES = new Map();
// Free-tier visibility: both providers enforce token budgets (Groq returns
// x-ratelimit-* on EVERY response, so its remaining budget is exact and free
// to read; Gemini returns usageMetadata only). We keep the last seen headers
// per model, plus a per-day token/request tally so /api/health can tell the
// user which free budget ran out instead of showing a bare HTTP error.
const PROVIDER_LIMITS = new Map();
const DAILY_USAGE = new Map();
const OPENAI_FALLBACK_ENABLED = process.env.AI_ALLOW_OPENAI_FALLBACK === "true";
// A configured OpenAI key is the primary brain; the free tiers back it up.
const openaiPrimary = () => process.env.AI_OPENAI_PRIMARY !== "false" && hasOpenAIKey();
// Orion 2.0m Pro: a configured Anthropic key leads auto mode above OpenAI.
const claudePrimary = () => process.env.AI_CLAUDE_PRIMARY !== "false" && hasClaudeKey();

// FREE-TIER GOVERNOR: serialize provider calls + coalesce duplicates + refuse
// calls we know cannot fit. One edit can cost >50% of Groq's 8k TPM minute,
// so parallel/rapid calls 429 the second one. All tunables via .env.
const VISION_TOKEN_EST = 1200; // JPEG preview rides the same TPM budget
// providers that keep an OPTIONAL preview: Gemini bills images per tile and
// Claude reads them well for about a cent; the TPM-bound tiers drop it
const KEEPS_OPTIONAL_PREVIEW = new Set(["gemini", "claude"]);
// 800ms: enough to keep back-to-back rounds from colliding; per-minute
// limits are handled by the Gemini pool hop + exact retryDelay cooldowns,
// not by making every turn wait.
const BRAIN_MIN_INTERVAL_MS = (() => {
  const n = Number(process.env.BRAIN_MIN_INTERVAL_MS);
  if (!Number.isFinite(n)) return 800;
  return Math.min(15000, Math.max(0, Math.floor(n)));
})();
const BRAIN_LOW_BUDGET_INTERVAL_MS = (() => {
  const n = Number(process.env.BRAIN_LOW_BUDGET_INTERVAL_MS);
  if (!Number.isFinite(n)) return 8000;
  return Math.min(30000, Math.max(0, Math.floor(n)));
})();
const LAST_CALL_AT = new Map(); // provider -> timestamp
const PROVIDER_QUEUES = new Map(); // provider -> tail promise (one lane per provider)
const INFLIGHT = new Map(); // promptHash+provider -> promise (coalesce)
// a whole turn (first call, JSON repair, text-only rescue, the other provider)
// must finish inside the client's 90s request timeout
const BRAIN_TURN_DEADLINE_MS = envInt("BRAIN_TURN_DEADLINE_MS", 75000);
function promptHash(s) {
  let h = 5381;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/** Abort-aware pause: Stop pressed while a call waits its turn resolves now
 *  (linkAbort then reports the stop) instead of after the full gap. */
function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); signal?.removeEventListener?.("abort", done); resolve(); }
    signal?.addEventListener?.("abort", done, { once: true });
  });
}
/** Per-call watchdog, clamped to the turn deadline (never under 3s). */
function callTimeout(opts, base) {
  if (!Number.isFinite(opts?.deadline)) return base;
  return Math.max(3000, Math.min(base, opts.deadline - Date.now()));
}

const QUOTA_TIMEZONE = "America/Los_Angeles";
/** Gemini RPD resets at midnight Pacific, so budget days are keyed the same way. */
export function quotaDayKey(now = new Date()) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: QUOTA_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(now)
        .map((part) => [part.type, part.value])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Groq sends "7.66s" or "2m59.56s"; return seconds or null. */
export function parseDurationSeconds(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  const match = /^(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?$/.exec(text);
  if (!match || (!match[1] && !match[2])) {
    const plain = Number(text);
    return Number.isFinite(plain) ? plain : null;
  }
  return (Number(match[1] || 0) * 60) + Number(match[2] || 0);
}

function readLimitHeaders(headers) {
  const get = (name) => {
    try {
      return headers && typeof headers.get === "function" ? headers.get(name) : null;
    } catch {
      return null;
    }
  };
  const int = (value) => {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  // Anthropic sends anthropic-ratelimit-* with RFC 3339 reset timestamps
  const untilS = (value) => {
    if (typeof value !== "string" || !value.trim()) return null;
    const t = Date.parse(value);
    return Number.isFinite(t) ? Math.max(0, (t - Date.now()) / 1000) : parseDurationSeconds(value);
  };
  const limits = {
    remainingTokens: int(get("x-ratelimit-remaining-tokens")) ?? int(get("anthropic-ratelimit-tokens-remaining")),
    limitTokens: int(get("x-ratelimit-limit-tokens")) ?? int(get("anthropic-ratelimit-tokens-limit")),
    resetTokensS: parseDurationSeconds(get("x-ratelimit-reset-tokens")) ?? untilS(get("anthropic-ratelimit-tokens-reset")),
    remainingRequests: int(get("x-ratelimit-remaining-requests")) ?? int(get("anthropic-ratelimit-requests-remaining")),
    limitRequests: int(get("x-ratelimit-limit-requests")) ?? int(get("anthropic-ratelimit-requests-limit")),
    resetRequests: get("x-ratelimit-reset-requests") || get("anthropic-ratelimit-requests-reset") || null,
  };
  return Object.values(limits).every((v) => v === null) ? null : limits;
}

/** Persist the last-seen free-tier budget for one provider+model. */
function recordLimits(key, headers) {
  const limits = readLimitHeaders(headers);
  if (!limits || !key) return limits;
  PROVIDER_LIMITS.set(key, { ...limits, at: new Date().toISOString() });
  return limits;
}

/** Token/request tally per provider per (Pacific) day — measured, never estimated. */
/** Per-call token usage forwarded to the client (bench + budget meter). */
function usageOf(input, output) {
  const i = Number(input);
  const o = Number(output);
  return { in: Number.isFinite(i) ? i : 0, out: Number.isFinite(o) ? o : 0 };
}

function recordUsage(provider, usage) {
  if (!provider || !usage || typeof usage !== "object") return;
  const input = Number(usage.inputTokens);
  const output = Number(usage.outputTokens);
  const day = quotaDayKey();
  const bucketKey = `${provider}|${day}`;
  const bucket = DAILY_USAGE.get(bucketKey) || { day, requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  bucket.requests += 1;
  const cost = Number(usage.costUsd);
  if (Number.isFinite(cost) && cost > 0) bucket.costUsd = (bucket.costUsd || 0) + cost;
  bucket.inputTokens += Number.isFinite(input) ? Math.max(0, input) : 0;
  bucket.outputTokens += Number.isFinite(output) ? Math.max(0, output) : 0;
  DAILY_USAGE.set(bucketKey, bucket);
  if (DAILY_USAGE.size > 24) {
    for (const key of DAILY_USAGE.keys()) {
      if (!key.endsWith(day)) DAILY_USAGE.delete(key);
      if (DAILY_USAGE.size <= 12) break;
    }
  }
}

export function hasGeminiKey() {
  const k = process.env.GEMINI_API_KEY;
  return !!(k && k.trim());
}

export function hasNvidiaKey() {
  const k = process.env.NVIDIA_API_KEY;
  return !!(k && k.trim());
}

export function hasGroqKey() {
  const k = process.env.GROQ_API_KEY;
  return !!(k && k.trim());
}

export function hasClaudeKey() {
  const k = process.env.ANTHROPIC_API_KEY;
  return typeof k === "string" && k.trim().length > 0;
}

/** Estimated Orion 2.0m Pro spend today (Pacific day), from measured usage. */
export function claudeSpentToday() {
  return DAILY_USAGE.get(`claude|${quotaDayKey()}`)?.costUsd || 0;
}

/** Jimoo 3 design calls share the Claude daily spend ledger (and its cap). */
export function recordClaudeSpend(usage) {
  if (!usage) return;
  recordUsage("claude", { inputTokens: usage.in, outputTokens: usage.out, costUsd: usage.costUsd });
}

export function hasOpenAIKey() {
  const k = process.env.OPENAI_API_KEY;
  return !!(k && k.trim());
}

export function defaultProvider() {
  const env = String(process.env.AI_PROVIDER || "auto").toLowerCase();
  if (env === "gemini" && hasGeminiKey()) return "gemini";
  if (env === "groq" && hasGroqKey()) return "groq";
  if (env === "nvidia" && hasNvidiaKey()) return "nvidia";
  if (env === "openai" && hasOpenAIKey()) return "openai";
  if (env === "claude" && hasClaudeKey()) return "claude";
  if (env === "mock") return "mock";
  if (claudePrimary() && !isCoolingDown("claude")) return "claude";
  // Auto leads with a configured OpenAI key; otherwise Gemini-first, and
  // OpenAI is only a fallback when the user opts in.
  if (openaiPrimary() && !isCoolingDown("openai")) return "openai";
  if (hasGeminiKey() && !isCoolingDown("gemini")) return "gemini";
  if (hasNvidiaKey() && !isCoolingDown("nvidia")) return "nvidia";
  if (hasGroqKey() && !isCoolingDown("groq")) return "groq";
  if (OPENAI_FALLBACK_ENABLED && hasOpenAIKey() && !isCoolingDown("openai")) return "openai";
  if (hasGeminiKey()) return "gemini";
  if (hasNvidiaKey()) return "nvidia";
  if (hasGroqKey()) return "groq";
  if (hasOpenAIKey()) return "openai";
  if (hasClaudeKey()) return "claude";
  return "mock";
}

function cooldownKey(provider, visual = false) {
  const model = provider === "gemini"
    ? visual ? GEMINI_VISION_MODEL : GEMINI_MODEL
    : provider === "groq" ? visual ? GROQ_VISION_MODEL : GROQ_MODEL
    : provider === "nvidia" ? visual ? NVIDIA_VISION_MODEL : NVIDIA_MODEL
    : provider === "claude" ? visual ? claudeConfig().visionModel : claudeConfig().model
    : visual ? OPENAI_VISION_MODEL : OPENAI_MODEL;
  return `${provider}:${model}`;
}

function isCoolingDown(provider, visual = false) {
  return (PROVIDER_COOLDOWNS.get(cooldownKey(provider, visual)) || 0) > Date.now();
}

/** Last-seen free-tier budget for a provider+model, or null when unknown.
 *  A refusal sends no request, so nothing would ever refresh it: the reading
 *  expires at the token reset it reported (60s when none was given). */
function lastLimits(provider, visual = false) {
  const key = cooldownKey(provider, visual);
  const limits = PROVIDER_LIMITS.get(key);
  if (!limits) return null;
  const resetS = Number.isFinite(limits.resetTokensS) && limits.resetTokensS > 0 ? limits.resetTokensS : 60;
  if (Date.now() > (Date.parse(limits.at) || 0) + resetS * 1000) {
    PROVIDER_LIMITS.delete(key);
    return null;
  }
  return limits;
}

/** True when the last response said this provider/model has the tokens left for one edit. */
function hasBudgetFor(provider, costTokens, visual = false) {
  // metered tiers bill per call: their (rounded, output-token) headers are no
  // proof a turn won't fit — the 16k max_tokens cap alone pre-refused Claude
  if (provider === "openai" || provider === "claude") return true;
  const limits = lastLimits(provider, visual);
  if (!limits || !Number.isFinite(limits.remainingTokens)) return true;
  return limits.remainingTokens >= costTokens;
}

function providerAvailable(provider) {
  if (provider === "gemini") return hasGeminiKey();
  if (provider === "groq") return hasGroqKey();
  if (provider === "nvidia") return hasNvidiaKey();
  if (provider === "openai") return hasOpenAIKey();
  if (provider === "claude") return hasClaudeKey();
  return false;
}

function providerOrder(requested, primary, visual = false) {
  // Keep an explicit choice first, but allow another configured provider to
  // take over if it has a transient outage.
  // paid tiers fail over to OpenAI (when it leads) and then the free tiers
  // free tiers fail over gemini → nvidia → groq (an explicit free pick leads)
  const FREE = ["gemini", "nvidia", "groq"];
  const claudeChain = ["claude", ...(openaiPrimary() ? ["openai"] : []), ...FREE];
  const candidates = requested === "claude"
    ? claudeChain
    : requested === "openai"
      ? ["openai", ...FREE]
      : FREE.includes(requested)
        ? [requested, ...FREE.filter((p) => p !== requested)]
        : claudePrimary() ? claudeChain
          : openaiPrimary() ? ["openai", ...FREE] : [...FREE];
  if ((OPENAI_FALLBACK_ENABLED || openaiPrimary()) && !candidates.includes("openai")) candidates.push("openai");
  // If Gemini/Groq are not configured, an explicitly configured OpenAI key
  // remains usable in auto mode as the only available provider.
  if (candidates.every((p) => !providerAvailable(p)) && hasOpenAIKey()) candidates.push("openai");
  if (candidates.every((p) => !providerAvailable(p)) && hasClaudeKey()) candidates.push("claude");
  const available = candidates.filter(providerAvailable);
  const ready = available.filter((p) => !isCoolingDown(p, visual));
  const ordered = ready;
  if (primary && ordered.includes(primary)) {
    ordered.splice(ordered.indexOf(primary), 1);
    ordered.unshift(primary);
  }
  return ordered;
}

function providerLabel(provider) {
  return provider === "gemini" ? "Gemini" : provider === "groq" ? "Groq" : provider === "nvidia" ? "NVIDIA" : provider === "claude" ? "Claude" : "OpenAI";
}

function failureKind(err) {
  // unreadable output is a one-off of that answer, not an outage: no cooldown
  // for the provider and no vision rescue (the image was not the problem)
  if (err?.badJson) return "bad_json";
  // a classifier decline is about this request, not an outage: no cooldown
  if (err?.kind === "refusal") return "refusal";
  if (err?.kind === "quota") return "quota";
  if (err?.kind === "auth") return "auth";
  if (err?.kind === "payload") return "payload";
  if (err?.status === 429) return "rate_limit";
  if (err?.status >= 500 || err?.transient || err?.name === "TypeError") return "transient";
  return "permanent";
}

function noteForFailure(provider, err) {
  const kind = failureKind(err);
  const reason = kind === "quota" ? "reached its free-tier quota"
    : kind === "auth" ? "rejected the key"
    : kind === "payload" ? "rejected the request size"
    : kind === "rate_limit" ? "hit its rate limit"
    : kind === "bad_json" ? "answered with unreadable JSON"
    : kind === "refusal" ? "declined this request"
    : err?.status >= 500 ? "is temporarily unavailable"
    : "did not respond in time";
  return `${providerLabel(provider)} ${reason}; ${providerLabel(err?.nextProvider)} handled this request.`;
}

function rememberFailure(provider, err, visual = false) {
  const kind = failureKind(err);
  if (kind === "permanent" || kind === "bad_json" || kind === "refusal") return;
  const key = cooldownKey(provider, visual);
  const failures = (PROVIDER_FAILURES.get(key) || 0) + 1;
  PROVIDER_FAILURES.set(key, failures);
  const retryAfterMs = Math.max(0, (err?.retryAfterS || 0) * 1000);
  // A rate limit that names its wait gets exactly that wait (+1s slack):
  // doubling a 17s wait into minutes is what made Gemini look "offline".
  if (kind === "rate_limit" && retryAfterMs > 0 && retryAfterMs <= 120_000) {
    PROVIDER_COOLDOWNS.set(key, Date.now() + retryAfterMs + 1000);
    return;
  }
  const base = kind === "quota" ? 5 * 60_000
    : kind === "auth" ? 15 * 60_000
    : kind === "payload" ? 20_000
    : kind === "rate_limit" ? 15_000
    : 10_000;
  // per-minute limits and blips (timeouts/5xx) clear fast: cap their backoff
  // at 1 minute; real quota/auth problems keep the long ladder
  const cap = kind === "rate_limit" || kind === "transient" ? 60_000 : 15 * 60_000;
  const backoff = Math.min(cap, base * (2 ** Math.min(failures - 1, 5)));
  const quotaWait = provider === "gemini" && err?.quotaWindow === "daily"
    ? msUntilGeminiQuotaReset()
    : provider === "gemini" && err?.quotaWindow === "spend" ? 10 * 60_000 : backoff;
  PROVIDER_COOLDOWNS.set(key, Date.now() + Math.max(retryAfterMs, quotaWait));
}

function msUntilGeminiQuotaReset() {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric", month: "numeric", day: "numeric", timeZoneName: "longOffset",
  });
  const parts = Object.fromEntries(formatter.formatToParts(new Date()).map((part) => [part.type, part.value]));
  const [, sign, hours = "0", minutes = "0"] = /GMT([+-])(\d{2}):(\d{2})/.exec(parts.timeZoneName || "") || [];
  const offset = (Number(hours) * 60 + Number(minutes)) * (sign === "+" ? 1 : -1);
  const nextLocalMidnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1);
  return Math.max(60_000, nextLocalMidnight - offset * 60_000 - Date.now());
}

function rememberSuccess(provider, visual = false) {
  const key = cooldownKey(provider, visual);
  PROVIDER_FAILURES.delete(key);
  PROVIDER_COOLDOWNS.delete(key);
}

export function resolveProvider(requested) {
  const r = String(requested || "auto").toLowerCase();
  if (r === "gemini" || r === "groq" || r === "nvidia" || r === "openai" || r === "claude" || r === "mock") return r;
  return defaultProvider();
}

/** Free-tier budget snapshot: cooldowns, last seen rate-limit headers, today's measured usage. */
export function providerBudgets() {
  const day = quotaDayKey();
  const out = {};
  for (const provider of ["gemini", "groq", "nvidia", "openai", "claude"]) {
    const today = DAILY_USAGE.get(`${provider}|${day}`) || { day, requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    const key = cooldownKey(provider);
    const visionKey = cooldownKey(provider, true);
    out[provider] = {
      model: key.split(":")[1] || null,
      coolingMs: Math.max(0, (PROVIDER_COOLDOWNS.get(key) || 0) - Date.now()),
      visionCoolingMs: Math.max(0, (PROVIDER_COOLDOWNS.get(visionKey) || 0) - Date.now()),
      lastLimits: PROVIDER_LIMITS.get(key) || null,
      today: { day, requests: today.requests, inputTokens: today.inputTokens, outputTokens: today.outputTokens, ...(provider === "claude" ? { costUsd: Math.round((today.costUsd || 0) * 10000) / 10000, budgetUsd: claudeConfig().dailyBudgetUsd } : {}) },
    };
  }
  return out;
}

export function providerInfo() {
  return {
    active: defaultProvider(),
    available: { gemini: hasGeminiKey(), groq: hasGroqKey(), nvidia: hasNvidiaKey(), openai: hasOpenAIKey(), claude: hasClaudeKey(), mock: true },
    gemini: hasGeminiKey() ? { model: GEMINI_MODEL } : null,
    groq: hasGroqKey() ? { model: GROQ_MODEL } : null,
    nvidia: hasNvidiaKey() ? { model: NVIDIA_MODEL } : null,
    openai: hasOpenAIKey() ? { model: OPENAI_MODEL } : null,
    claude: hasClaudeKey() ? { model: claudeConfig().model } : null,
    vision: { gemini: GEMINI_VISION_MODEL, groq: GROQ_VISION_MODEL, nvidia: NVIDIA_VISION_MODEL, openai: OPENAI_VISION_MODEL, claude: claudeConfig().visionModel },
    cooldownMs: Object.fromEntries(["gemini", "groq", "nvidia", "openai", "claude"].map((p) => [p, Math.max(0, (PROVIDER_COOLDOWNS.get(cooldownKey(p)) || 0) - Date.now())])),
    visionCooldownMs: Object.fromEntries(["gemini", "groq", "nvidia", "openai", "claude"].map((p) => [p, Math.max(0, (PROVIDER_COOLDOWNS.get(cooldownKey(p, true)) || 0) - Date.now())])),
    budgets: providerBudgets(),
    // ms until each spent pooled Gemini model resets (empty = all available)
    geminiPool: geminiPoolState(),
  };
}

/** Test-only: clears cooldowns, failure counts, budget headers, and usage tallies. */
export function _resetProviderState() {
  PROVIDER_COOLDOWNS.clear();
  PROVIDER_FAILURES.clear();
  PROVIDER_LIMITS.clear();
  DAILY_USAGE.clear();
  LAST_CALL_AT.clear();
  INFLIGHT.clear();
  PROVIDER_QUEUES.clear();
  CLAUDE_CLIENT = null;
}

function abortError(ext, timeoutMs, prefix) {
  if (ext && ext.aborted) {
    const stop = new Error("stopped");
    stop.transient = false;
    throw stop;
  }
  const err = new Error(`${prefix}_timeout`);
  err.transient = true;
  err.timeoutMs = timeoutMs;
  throw err;
}

function httpError(prefix, status, detail, headers, limitKey) {
  const err = new Error(`${prefix}_http_${status}`);
  err.status = status;
  err.detail = String(detail || "").slice(0, 300);
  err.transient = status === 429 || status >= 500;
  err.kind = status === 429 || status >= 500 ? "capacity" : "http";
  // Free-tier failures that deserve a NAME (and their own cooldown/failover):
  // 402 = billing/quota required (Gemini paid-only tier), 401/403 = key or
  // model permission refused, 413 = request body too large (usually the
  // attached preview image). None of them is "permanent" — the old mapping
  // threw immediately AND recorded no cooldown, so the same wall was hit on
  // every retry.
  if (status === 402) err.kind = "quota";
  else if (status === 401 || status === 403) err.kind = "auth";
  // Gemini answers a bad key with 400 API_KEY_INVALID, and a retired or
  // misspelled model with 404: both are configuration walls that must cool
  // down and let auto mode fail over, never "permanent" (mock every turn)
  else if (status === 400 && /API_KEY_INVALID|API key not valid|API_KEY/i.test(err.detail)) err.kind = "auth";
  else if (status === 404) err.kind = "auth";
  else if (status === 413) err.kind = "payload";
  if (headers) {
    const limits = recordLimits(limitKey, headers);
    if (limits) err.limits = limits;
  }
  const retryHeader = headers?.get?.("retry-after");
  const retrySeconds = Number(retryHeader);
  const retryDate = retryHeader && !Number.isFinite(retrySeconds) ? Date.parse(retryHeader) : NaN;
  if (Number.isFinite(retrySeconds) && retrySeconds > 0) err.retryAfterS = Math.ceil(retrySeconds);
  else if (Number.isFinite(retryDate) && retryDate > Date.now()) err.retryAfterS = Math.ceil((retryDate - Date.now()) / 1000);
  // Gemini sends no Retry-After header: the wait lives in the body as
  // RetryInfo.retryDelay ("17s") — read it so cooldowns match reality.
  const full = String(detail || "");
  if (!err.retryAfterS) {
    const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(full) || /retry in (\d+(?:\.\d+)?)\s*s/i.exec(full);
    if (delay) err.retryAfterS = Math.max(1, Math.ceil(Number(delay[1])));
  }
  if (/quota|RESOURCE_EXHAUSTED|rateLimitExceeded|generativelanguage.*429/i.test(err.detail)) {
    // Match the FULL body: quotaId (e.g. GenerateRequestsPerDayPerProjectPerModel-FreeTier)
    // sits past the 300-char detail slice. Gemini words its PER-MINUTE limit
    // as "exceeded your current quota" too — that one clears in seconds and
    // must stay a plain rate limit. Treating it as quota cooled Gemini for
    // 5→15 minutes after a few quick edits (the "goes offline" bug).
    const daily = /PerDay|requests?_per_day|daily quota/i.test(full);
    const perMinute = !daily && (/PerMinute|per.?minute/i.test(full) || (err.retryAfterS > 0 && err.retryAfterS <= 120));
    if (daily) {
      err.kind = "quota";
      err.quotaWindow = "daily";
    } else if (perMinute) {
      err.kind = "capacity";
      err.quotaWindow = "minute";
    } else {
      // Quota exhaustion (billing/spend) is NOT a blip — retrying the same
      // provider immediately just burns another call. Flag it so the UI can
      // name the real cause and offer the other provider instead of a retry.
      err.kind = "quota";
      if (/spend.?based|per 10.?minute/i.test(full)) err.quotaWindow = "spend";
    }
  }
  return err;
}

/** Shared external-abort wiring for one AbortController + its watchdog timer.
 *  Replicates each caller's exact pre-abort semantics via prefix. Returns
 *  unlink() for the finally block. Caller owns all timers. */
function linkAbort(opts, ctrl, timer, prefix, timeoutMs) {
  const ext = opts.signal;
  if (ext && ext.aborted) {
    // the user pressed Stop while this call waited in the queue: that is a
    // stop, not a provider timeout (a timeout here cooled down BOTH providers)
    clearTimeout(timer);
    abortError(ext, timeoutMs, prefix);
  }
  const onAbort = () => {
    try { ctrl.abort(); } catch { /* ignore */ }
  };
  if (ext && typeof ext.addEventListener === "function") ext.addEventListener("abort", onAbort, { once: true });
  return () => {
    if (ext && typeof ext.removeEventListener === "function") {
      try { ext.removeEventListener("abort", onAbort); } catch { /* ignore */ }
    }
  };
}

// FREE-TIER POOL: Gemini free quota is per model per day (measured
// 2026-10-07: gemini-3.5-flash = 20 requests/day, the lite models far more).
// When one model's DAILY quota is spent, the next model in the pool serves the
// call before the turn falls over to another provider. Per-minute 429s are
// NOT pooled (they clear in seconds; the governor paces them).
const GEMINI_POOL = (process.env.GEMINI_MODEL_POOL || "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash")
  .split(",").map((m) => m.trim()).filter(Boolean);
const GEMINI_DAILY_SPENT = new Map(); // model -> ms timestamp when its quota resets
// Short per-model rests: a per-minute 429 or a 5xx on one model says nothing
// about the others (each pooled model has its own RPM bucket and capacity).
const GEMINI_RESTING = new Map(); // model -> ms timestamp when it may be tried again

/** Models to try for this call, primary first, spent/resting ones skipped. */
export function geminiModelOrder(visual, now = Date.now()) {
  const primary = visual ? GEMINI_VISION_MODEL : GEMINI_MODEL;
  const usable = (m) => (GEMINI_DAILY_SPENT.get(m) || 0) <= now && (GEMINI_RESTING.get(m) || 0) <= now;
  return [primary, ...GEMINI_POOL.filter((m) => m !== primary)].filter(usable);
}

/** Test/inspection hook: which pooled models are spent for today. */
export function geminiPoolState() {
  return Object.fromEntries([...GEMINI_DAILY_SPENT.entries()].map(([m, t]) => [m, Math.max(0, t - Date.now())]));
}

/** Test-only: forget pooled-model state. */
export function _resetGeminiPool() {
  GEMINI_DAILY_SPENT.clear();
  GEMINI_RESTING.clear();
}

async function callGemini(prompt, apiKey, opts = {}) {
  const order = geminiModelOrder(!!opts.preview);
  let lastErr = null;
  let hops = 0;
  for (const model of order) {
    try {
      return await callGeminiModel(prompt, apiKey, opts, model);
    } catch (e) {
      lastErr = e;
      if (e?.status === 429 && e?.quotaWindow === "daily") {
        GEMINI_DAILY_SPENT.set(model, Date.now() + msUntilGeminiQuotaReset());
        continue; // next pooled model has its own daily allowance
      }
      // per-minute limit or capacity spike on THIS model: rest it briefly and
      // let the next pooled model answer now. Timeouts don't hop (another
      // 20s wait would double the user's wait); one hop per call keeps the
      // worst case at two fast failures.
      const minute = e?.status === 429 && e?.quotaWindow === "minute";
      const overloaded = (e?.status || 0) >= 500;
      if ((minute || overloaded) && hops < 1) {
        hops++;
        GEMINI_RESTING.set(model, Date.now() + (minute && e.retryAfterS ? e.retryAfterS * 1000 : 30_000));
        continue;
      }
      throw e;
    }
  }
  if (lastErr) throw lastErr;
  // nothing to try: either every model is spent for the day, or some are only
  // resting for seconds — the latter must read as a short rate limit, never
  // as a daily quota (which would cool Gemini down until midnight)
  const now = Date.now();
  const rests = [...GEMINI_RESTING.values()].filter((t) => t > now);
  if (rests.length > 0) {
    throw Object.assign(new Error("gemini_http_429"), { status: 429, quotaWindow: "minute", kind: "capacity", transient: true, retryAfterS: Math.max(1, Math.ceil((Math.min(...rests) - now) / 1000)) });
  }
  throw Object.assign(new Error("gemini_pool_spent"), { status: 429, quotaWindow: "daily", kind: "quota", transient: false });
}

async function callGeminiModel(prompt, apiKey, opts, model) {
  const timeoutMs = callTimeout(opts, 20000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ext = opts.signal;
  const unlink = linkAbort(opts, ctrl, timer, "gemini", timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: prompt }, ...(opts.preview ? [geminiImagePart(opts.preview)] : []), ...(opts.preview && opts.detail ? [{ text: "DETAIL: close-up of the current selection." }, geminiImagePart(opts.detail)] : [])] }],
          generationConfig: {
            temperature: opts.repair ? 0.2 : 0.6,
            maxOutputTokens: GEMINI_MAX_TOKENS,
            responseMimeType: "application/json",
          },
        }),
        signal: ctrl.signal,
      }
    );
    if (!res.ok) throw httpError("gemini", res.status, await res.text().catch(() => ""), res.headers, cooldownKey("gemini", !!opts.preview));
    const data = await res.json().catch(() => null);
    recordLimits(cooldownKey("gemini", !!opts.preview), res.headers);
    recordUsage("gemini", { inputTokens: data?.usageMetadata?.promptTokenCount, outputTokens: data?.usageMetadata?.candidatesTokenCount });
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map((p) => (typeof p.text === "string" ? p.text : "")).join("") : "";
    if (!text.trim()) {
      const err = new Error("empty_response");
      err.transient = true;
      throw err;
    }
    const parsed = extractJson(text);
    if (!parsed) {
      const err = new Error("gemini_bad_json");
      // hit the completion cap: the repair asks for a shorter answer
      if (data?.candidates?.[0]?.finishReason === "MAX_TOKENS") err.truncated = true;
      // unreadable output is usually a one-off: worth a repair retry and,
      // in auto mode, the other provider — never straight to the mock
      err.transient = true;
      err.badJson = true;
      throw err;
    }
    const clean = sanitizeResult(parsed);
    clean.model = model;
    clean.provider = "gemini";
    clean.usage = usageOf(data?.usageMetadata?.promptTokenCount, data?.usageMetadata?.candidatesTokenCount);
    return clean;
  } catch (e) {
    if (e?.name === "AbortError") abortError(ext, timeoutMs, "gemini");
    throw e;
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

async function callGroq(prompt, apiKey, opts = {}) {
  const model = opts.preview ? GROQ_VISION_MODEL : GROQ_MODEL;
  const timeoutMs = callTimeout(opts, 20000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ext = opts.signal;
  const unlink = linkAbort(opts, ctrl, timer, "groq", timeoutMs);
  try {
    // NOTE: the word "JSON" must appear for Groq json_object mode — buildPrompt ends with "JSON only".
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: GROQ_TOOLS },
          { role: "user", content: opts.preview ? [{ type: "text", text: prompt }, groqImagePart(opts.preview), ...(opts.detail ? [groqImagePart(opts.detail)] : [])] : prompt },
        ],
        temperature: opts.repair ? 0.2 : 0.5,
        max_tokens: GROQ_MAX_TOKENS,
        response_format: { type: "json_object" },
        // Reasoning tokens count against max_tokens on gpt-oss, so keep the
        // effort low by default: the action JSON must fit in the same budget.
        ...(model.includes("gpt-oss") ? { reasoning_effort: REQUEST_LIMITS.groqReasoningEffort } : {}),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw httpError("groq", res.status, await res.text().catch(() => ""), res.headers, cooldownKey("groq", !!opts.preview));
    const data = await res.json().catch(() => null);
    recordLimits(cooldownKey("groq", !!opts.preview), res.headers);
    recordUsage("groq", { inputTokens: data?.usage?.prompt_tokens, outputTokens: data?.usage?.completion_tokens });
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      const err = new Error("empty_response");
      err.transient = true;
      throw err;
    }
    const parsed = extractJson(text);
    if (!parsed) {
      const err = new Error("groq_bad_json");
      // hit the completion cap: the repair asks for a shorter answer
      if (data?.choices?.[0]?.finish_reason === "length") err.truncated = true;
      // unreadable output is usually a one-off: worth a repair retry and,
      // in auto mode, the other provider — never straight to the mock
      err.transient = true;
      err.badJson = true;
      throw err;
    }
    const clean = sanitizeResult(parsed);
    clean.model = model;
    clean.provider = "groq";
    clean.usage = usageOf(data?.usage?.prompt_tokens, data?.usage?.completion_tokens);
    return clean;
  } catch (e) {
    if (e?.name === "AbortError") abortError(ext, timeoutMs, "groq");
    throw e;
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

async function callOpenAI(prompt, apiKey, opts = {}) {
  const model = opts.preview ? OPENAI_VISION_MODEL : OPENAI_MODEL;
  const timeoutMs = callTimeout(opts, 30000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ext = opts.signal;
  const unlink = linkAbort(opts, ctrl, timer, "openai", timeoutMs);
  try {
    const res = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: GROQ_TOOLS },
          { role: "user", content: opts.preview ? [{ type: "text", text: prompt }, groqImagePart(opts.preview), ...(opts.detail ? [groqImagePart(opts.detail)] : [])] : prompt },
        ],
        temperature: opts.repair ? 0.2 : 0.5,
        max_completion_tokens: OPENAI_MAX_TOKENS,
        response_format: { type: "json_object" },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw httpError("openai", res.status, await res.text().catch(() => ""), res.headers, cooldownKey("openai", !!opts.preview));
    const data = await res.json().catch(() => null);
    recordLimits(cooldownKey("openai", !!opts.preview), res.headers);
    recordUsage("openai", { inputTokens: data?.usage?.prompt_tokens, outputTokens: data?.usage?.completion_tokens });
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      const err = new Error("empty_response");
      err.transient = true;
      throw err;
    }
    const parsed = extractJson(text);
    if (!parsed) {
      const err = new Error("openai_bad_json");
      // hit the completion cap: the repair asks for a shorter answer
      if (data?.choices?.[0]?.finish_reason === "length") err.truncated = true;
      // unreadable output is usually a one-off: worth a repair retry and,
      // in auto mode, the other provider — never straight to the mock
      err.transient = true;
      err.badJson = true;
      throw err;
    }
    const clean = sanitizeResult(parsed);
    clean.model = model;
    clean.provider = "openai";
    clean.usage = usageOf(data?.usage?.prompt_tokens, data?.usage?.completion_tokens);
    return clean;
  } catch (e) {
    if (e?.name === "AbortError") abortError(ext, timeoutMs, "openai");
    throw e;
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

// NVIDIA NIM (build.nvidia.com free trial): OpenAI-compatible chat. No
// json_object mode (not every pool model honours it) — extractJson reads the
// reply, and reasoning models' <think> text is stripped first.
async function callNvidia(prompt, apiKey, opts = {}) {
  const model = opts.preview ? NVIDIA_VISION_MODEL : NVIDIA_MODEL;
  const timeoutMs = callTimeout(opts, 30000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ext = opts.signal;
  const unlink = linkAbort(opts, ctrl, timer, "nvidia", timeoutMs);
  try {
    const res = await fetch(NVIDIA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: GROQ_TOOLS },
          { role: "user", content: opts.preview ? [{ type: "text", text: prompt }, groqImagePart(opts.preview), ...(opts.detail ? [groqImagePart(opts.detail)] : [])] : prompt },
        ],
        temperature: opts.repair ? 0.2 : 0.5,
        max_tokens: NVIDIA_MAX_TOKENS,
        ...nvidiaThinking(model),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw httpError("nvidia", res.status, await res.text().catch(() => ""), res.headers, cooldownKey("nvidia", !!opts.preview));
    const data = await res.json().catch(() => null);
    recordUsage("nvidia", { inputTokens: data?.usage?.prompt_tokens, outputTokens: data?.usage?.completion_tokens });
    const raw = data?.choices?.[0]?.message?.content;
    const text = typeof raw === "string" ? stripThink(raw) : "";
    if (!text) {
      const err = new Error("empty_response");
      err.transient = true;
      throw err;
    }
    const parsed = extractJson(text);
    if (!parsed) {
      const err = new Error("nvidia_bad_json");
      if (data?.choices?.[0]?.finish_reason === "length") err.truncated = true;
      err.transient = true;
      err.badJson = true;
      throw err;
    }
    const clean = sanitizeResult(parsed);
    clean.model = model;
    clean.provider = "nvidia";
    clean.usage = usageOf(data?.usage?.prompt_tokens, data?.usage?.completion_tokens);
    return clean;
  } catch (e) {
    if (e?.name === "AbortError") abortError(ext, timeoutMs, "nvidia");
    throw e;
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

// One SDK client per key (retries are brain.js's job: maxRetries 0). fetch is
// resolved per call so tests can stub globalThis.fetch like the other brains.
let CLAUDE_CLIENT = null;
function claudeClient(apiKey) {
  if (!CLAUDE_CLIENT || CLAUDE_CLIENT.key !== apiKey) {
    CLAUDE_CLIENT = {
      key: apiKey,
      client: new Anthropic({ apiKey, maxRetries: 0, fetch: (...a) => globalThis.fetch(...a) }),
    };
  }
  return CLAUDE_CLIENT.client;
}

async function callClaude(prompt, apiKey, opts = {}) {
  const cfg = claudeConfig();
  const visual = !!opts.preview;
  const limitKey = cooldownKey("claude", visual);
  // spend guard: refuse before sending once today's estimate reaches the cap
  if (cfg.dailyBudgetUsd > 0 && claudeSpentToday() >= cfg.dailyBudgetUsd) {
    const err = new Error("claude_daily_budget");
    err.kind = "quota";
    err.transient = false;
    err.detail = `daily spend cap of $${cfg.dailyBudgetUsd} reached (CLAUDE_DAILY_BUDGET_USD)`;
    err.retryAfterS = Math.ceil(msUntilGeminiQuotaReset() / 1000);
    throw err;
  }
  const timeoutMs = callTimeout(opts, cfg.timeoutMs);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ext = opts.signal;
  const unlink = linkAbort(opts, ctrl, timer, "claude", timeoutMs);
  try {
    const body = buildClaudeRequest(SYSTEM, prompt, opts, cfg);
    let data;
    let response;
    try {
      ({ data, response } = await claudeClient(apiKey).beta.messages
        .create(body, { signal: ctrl.signal, timeout: timeoutMs })
        .withResponse());
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError || ctrl.signal.aborted) abortError(ext, timeoutMs, "claude");
      if (e instanceof Anthropic.APIConnectionError) {
        // includes APIConnectionTimeoutError: a network blip, not an outage
        const err = new Error(e instanceof Anthropic.APIConnectionTimeoutError ? "claude_timeout" : "claude_network");
        err.transient = true;
        throw err;
      }
      if (e instanceof Anthropic.APIError && Number.isInteger(e.status)) {
        let detail;
        try { detail = JSON.stringify(e.error ?? e.message); } catch { detail = String(e.message); }
        // 529 overloaded and 5xx are blips; 402 billing and 401/403 keys stay named
        const err = httpError("claude", e.status, detail, e.headers, limitKey);
        // an empty prepaid balance arrives as a 400, not a 402: name it so
        // auto mode fails over instead of treating it as a malformed request
        if (e.status === 400 && /credit balance|billing/i.test(detail)) err.kind = "quota";
        throw err;
      }
      throw e;
    }
    recordLimits(limitKey, response?.headers);
    const read = readClaudeMessage(data);
    const costUsd = claudeCostUsd(read.usage, cfg);
    recordUsage("claude", { inputTokens: read.usage.in, outputTokens: read.usage.out, costUsd });
    const parsed = read.text.trim() ? extractJson(read.text) : null;
    if (!parsed) {
      const err = new Error(read.text.trim() || read.truncated ? "claude_bad_json" : "empty_response");
      err.transient = true;
      if (read.text.trim() || read.truncated) err.badJson = true;
      // hit the token cap: the repair asks for a shorter answer
      if (read.truncated) err.truncated = true;
      throw err;
    }
    const clean = sanitizeResult(parsed);
    clean.model = read.model || body.model;
    clean.provider = "claude";
    clean.usage = { in: read.usage.in, out: read.usage.out, cacheRead: read.usage.cacheRead, cacheWrite: read.usage.cacheWrite, costUsd: Math.round(costUsd * 1e6) / 1e6 };
    if (read.servedByFallback) clean.servedByFallback = true;
    return clean;
  } catch (e) {
    if (e?.name === "AbortError") abortError(ext, timeoutMs, "claude");
    throw e;
  } finally {
    clearTimeout(timer);
    unlink();
  }
}

/** Serialize provider calls so rapid clicks don't 429 each other, and coalesce
 *  concurrent identical prompts behind one in-flight request (N waiters, 1 bill). */
function governedCall(provider, messages, canvas, opts, promptForHash) {
  const key = `${provider}:${promptHash(promptForHash)}:${opts.preview ? "v" : "t"}`;
  const joined = INFLIGHT.get(key);
  if (joined) return joinInflight(joined, opts.signal);
  // the shared call owns its own signal: one waiter's Stop must not kill the
  // others' answer — it is aborted only when EVERY waiter has stopped
  const signal = opts.signal;
  const entry = { key, waiters: 0, shared: new AbortController(), run: null };
  opts = { ...opts, signal: entry.shared.signal };
  const run = (async () => {
    // one lane PER PROVIDER: a second tab's OpenAI call used to queue behind
    // a 20s Gemini call (and vice versa)
    const p = (PROVIDER_QUEUES.get(provider) || Promise.resolve()).catch(() => {});
    let release;
    PROVIDER_QUEUES.set(provider, new Promise((r) => { release = r; }));
    await p;
    try {
      const limits = lastLimits(provider, !!opts.preview);
      const low = limits && Number.isFinite(limits.remainingTokens) && limits.remainingTokens < 3000;
      // the minimum gap paces FREE tiers; metered OpenAI has no per-minute
      // request budget to protect
      const gap = provider === "openai" || provider === "claude" ? 0 : low ? BRAIN_LOW_BUDGET_INTERVAL_MS : BRAIN_MIN_INTERVAL_MS;
      const last = LAST_CALL_AT.get(provider) || 0;
      const wait = gap - (Date.now() - last);
      if (wait > 0) await sleep(wait, opts.signal);
      try {
        return await callOnce(provider, messages, canvas, opts);
      } finally {
        LAST_CALL_AT.set(provider, Date.now());
      }
    } finally {
      release();
    }
  })();
  entry.run = run;
  INFLIGHT.set(key, entry);
  const forget = () => { if (INFLIGHT.get(key) === entry) INFLIGHT.delete(key); };
  run.then(forget, forget);
  return joinInflight(entry, signal);
}

/** One waiter on a coalesced call: its own Stop rejects it at once, and each
 *  waiter gets its own copy of the result (callers mutate it per turn). */
function joinInflight(entry, signal) {
  entry.waiters++;
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (fn) => {
      if (settled) return false;
      settled = true;
      entry.waiters--;
      signal?.removeEventListener?.("abort", onAbort);
      fn();
      return true;
    };
    function onAbort() {
      settle(() => {
        if (entry.waiters === 0) {
          // last waiter gone: cancel the provider call, and let a fresh
          // request start its own instead of joining an aborted one
          if (INFLIGHT.get(entry.key) === entry) INFLIGHT.delete(entry.key);
          try { entry.shared.abort(); } catch { /* ignore */ }
        }
        reject(Object.assign(new Error("stopped"), { transient: false }));
      });
    }
    if (signal?.aborted) return onAbort();
    signal?.addEventListener?.("abort", onAbort, { once: true });
    entry.run.then(
      (r) => settle(() => {
        let copy = r;
        try { copy = structuredClone(r); } catch { /* not cloneable: share it */ }
        resolve(copy);
      }),
      (e) => settle(() => reject(e)),
    );
  });
}

async function callOnce(want, messages, canvas, opts) {
  // chatBrain hands over the prompt it already built for this option shape
  const prompt = typeof opts.promptText === "string" ? opts.promptText : buildPrompt(messages, canvas, opts);
  if (want === "gemini") {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    if (!key) throw Object.assign(new Error("no_key"), { transient: false });
    return callGemini(prompt, key, opts);
  }
  if (want === "claude") {
    const key = (process.env.ANTHROPIC_API_KEY || "").trim();
    if (!key) throw Object.assign(new Error("no_key"), { transient: false });
    const empty = !canvas || !Array.isArray(canvas.objects) || canvas.objects.length === 0;
    return callClaude(prompt, key, { ...opts, canvasEmpty: empty });
  }
  if (want === "openai") {
    const key = (process.env.OPENAI_API_KEY || "").trim();
    if (!key) throw Object.assign(new Error("no_key"), { transient: false });
    return callOpenAI(prompt, key, opts);
  }
  if (want === "nvidia") {
    const key = (process.env.NVIDIA_API_KEY || "").trim();
    if (!key) throw Object.assign(new Error("no_key"), { transient: false });
    return callNvidia(prompt, key, opts);
  }
  const key = (process.env.GROQ_API_KEY || "").trim();
  if (!key) throw Object.assign(new Error("no_key"), { transient: false });
  return callGroq(prompt, key, opts);
}

/** One user turn uses at most two providers and never retries a throttled one immediately. */
export async function chatBrain(messages, canvas, opts = {}) {
  const requested = String(opts.provider || "auto").toLowerCase();
  const want = resolveProvider(requested);
  if (want === "mock") {
    const err = new Error("mock_requested");
    err.transient = false;
    throw err;
  }
  // Post-call sight filter: drop exact-duplicate texts (canvas + batch),
  // record reasons for the UI. Explicit duplicate/copy/clone asks skip it.
  const lastUser = [...(Array.isArray(messages) ? messages : [])]
    .reverse()
    .find((m) => m && m.role === "user" && typeof m.text === "string");
  // "copy" alone is everyday design talk ("tighten the copy"): only an
  // explicit duplicate request lifts the duplicate-text filter
  const allowDupes = /\b(duplicat\w*|clone\w*|copy (?:it|this|that|them|the \w+)|make (?:a |another )?copy|copies of)\b/i.test(lastUser?.text || "");
  const sightFilter = (r) => {
    if (!r || !Array.isArray(r.actions)) return r;
    try {
      const { kept, dropped } = checkPlacements(r.actions, canvas, { allowDuplicates: allowDupes, lastUserText: lastUser?.text || "" });
      if (kept.length !== r.actions.length) {
        r.actions = kept;
        if (kept.length === 0) delete r.actions;
      }
      if (dropped.length > 0) r.dropped = [...(r.dropped || []), ...dropped].slice(0, 8);
    } catch {
      // sight never breaks the result
    }
    return r;
  };
  const visual = !!opts.preview;
  const candidates = providerOrder(requested, want, visual).filter(providerAvailable).slice(0, 2);
  if (candidates.length === 0 && requested === "auto") {
    const configured = ["gemini", "nvidia", "groq"].filter(providerAvailable);
    if (OPENAI_FALLBACK_ENABLED || openaiPrimary() || configured.length === 0) {
      if (hasOpenAIKey()) configured.push("openai");
    }
    if (hasClaudeKey()) configured.push("claude");
    if (configured.length > 0) {
      const nextRetry = Math.min(...configured.map((p) => PROVIDER_COOLDOWNS.get(cooldownKey(p, visual)) || Date.now()));
      const err = new Error("providers_cooling");
      err.kind = "cooldown";
      err.retryAfterS = Math.max(1, Math.ceil((nextRetry - Date.now()) / 1000));
      throw err;
    }
  }
  if (candidates.length === 0) candidates.push(want);
  // FREE-TIER BUDGET: prefer the candidate the last response said can afford
  // one edit (Groq reports exact remaining tokens on every response). When the
  // headers PROVE no candidate fits, refuse without burning a call.
  const costFor = (provider, visualCost = visual) => estimateRequestTokens(estimateChars) + (visualCost ? VISION_TOKEN_EST : 0) + (provider === "gemini" ? GEMINI_MAX_TOKENS : provider === "groq" ? GROQ_MAX_TOKENS : provider === "nvidia" ? NVIDIA_MAX_TOKENS : provider === "claude" ? claudeConfig().maxTokens : OPENAI_MAX_TOKENS);
  // coalescing key = the real prompt text (the length alone merged DIFFERENT
  // requests of equal size and handed one of them the other's result)
  // the prompt is built ONCE per option shape (it used to be built for the
  // key, for the estimate and again inside every call): the variants a turn
  // can need (preview stripped, repair) are cached and handed to callOnce
  const promptCache = new Map();
  const promptFor = (o) => {
    const k = `${!!o.preview}|${!!o.repair}|${!!o.truncated}`;
    if (!promptCache.has(k)) promptCache.set(k, buildPrompt(messages, canvas, o));
    return promptCache.get(k);
  };
  const promptKey = (() => {
    try { return promptFor(opts); } catch { return `${Date.now()}:${Math.random()}`; }
  })();
  const estimateChars = promptKey.length + SYSTEM.length;
  // past the deadline the current error stands instead of starting another
  // call the client would never wait for
  const deadline = Date.now() + BRAIN_TURN_DEADLINE_MS;
  const timeLeft = () => deadline - Date.now() > 4000;
  const withPrompt = (o) => {
    try { return { ...o, deadline, promptText: promptFor(o) }; } catch { return { ...o, deadline }; }
  };
  const fitsAll = candidates.every((p) => hasBudgetFor(p, costFor(p), visual));
  const fitsAny = candidates.some((p) => hasBudgetFor(p, costFor(p), visual));
  const knownBudgets = candidates.some((p) => {
    if (p === "openai" || p === "claude") return false; // metered: see hasBudgetFor
    const l = lastLimits(p, visual);
    return l && Number.isFinite(l.remainingTokens);
  });
  if (!fitsAny && knownBudgets) {
    const resets = candidates
      .map((p) => lastLimits(p, visual)?.resetTokensS)
      .filter((s) => Number.isFinite(s));
    const err = new Error("providers_cooling");
    err.kind = "cooldown";
    err.retryAfterS = Math.max(1, Math.ceil(resets.length > 0 ? Math.min(...resets) : 60));
    throw err;
  }
  // Vision is the most expensive bit: if the vision tier is broke but text
  // fits, drop the JPEG before spending a call the budget can't cover.
  let activeOpts = opts;
  let visionStrippedNote = null;
  if (visual && !fitsAny && !knownBudgets) {
    const textFits = candidates.some((p) => hasBudgetFor(p, costFor(p, false), false));
    if (textFits) {
      activeOpts = { ...opts, preview: undefined };
      visionStrippedNote = "Preview skipped to stay inside the free-tier minute budget; built from the object inventory instead.";
    }
  } else if (visual) {
    const visionFits = candidates.some((p) => hasBudgetFor(p, costFor(p, true), true));
    const textFits = candidates.some((p) => hasBudgetFor(p, costFor(p, false), false));
    if (!visionFits && textFits) {
      activeOpts = { ...opts, preview: undefined };
      visionStrippedNote = "Preview skipped to stay inside the free-tier minute budget; built from the object inventory instead.";
    }
  }
  const list = fitsAll || !fitsAny
    ? candidates
    : [...candidates.filter((p) => hasBudgetFor(p, costFor(p), visual)), ...candidates.filter((p) => !hasBudgetFor(p, costFor(p), visual))];
  const coolingPrimary = list[0] !== want && isCoolingDown(want, visual);
  const budgetPrimary = !coolingPrimary && list[0] !== want && !fitsAll;
  let lastError;
  let textOnlyRetried = false;
  let jsonRepaired = false;
  for (let i = 0; i < list.length; i++) {
    const provider = list[i];
    try {
      // Optional preview (edits on a populated canvas): Gemini bills images per
      // tile, so it keeps them; Groq/OpenAI ride tight TPM budgets and get the
      // object inventory + scene graph instead.
      const callOpts = activeOpts.previewOptional && !KEEPS_OPTIONAL_PREVIEW.has(provider) ? { ...activeOpts, preview: undefined, detail: undefined } : activeOpts;
      const result = sightFilter(await governedCall(provider, messages, canvas, withPrompt(callOpts), promptKey));
      rememberSuccess(provider, !!activeOpts.preview);
      result.attempts = i + 1;
      if (i > 0) result.fallbackNote = noteForFailure(list[i - 1], { ...lastError, nextProvider: provider });
      else if (coolingPrimary) result.fallbackNote = `${providerLabel(want)} is cooling down after recent errors; ${providerLabel(provider)} handled this request.`;
      else if (budgetPrimary) result.fallbackNote = `${providerLabel(want)} is out of free-tier tokens for this minute; ${providerLabel(provider)} handled this request.`;
      if (visionStrippedNote) result.fallbackNote = result.fallbackNote ? `${result.fallbackNote} ${visionStrippedNote}` : visionStrippedNote;
      return result;
    } catch (err) {
      lastError = err;
      if (err?.message === "stopped" || err?.message === "mock_requested") throw err;
      // JSON repair: one low-temperature retry on the same provider with the
      // PREVIOUS ATTEMPT FAILED TO PARSE line (prompt.js repairLine).
      if (err?.badJson && !jsonRepaired && timeLeft()) {
        jsonRepaired = true;
        try {
          const callOpts = activeOpts.previewOptional && !KEEPS_OPTIONAL_PREVIEW.has(provider) ? { ...activeOpts, preview: undefined, detail: undefined } : activeOpts;
          const repaired = sightFilter(await governedCall(provider, messages, canvas, withPrompt({ ...callOpts, repair: true, truncated: !!err.truncated }), promptKey + "|repair"));
          rememberSuccess(provider, !!activeOpts.preview);
          repaired.attempts = i + 2;
          return repaired;
        } catch (repairErr) {
          lastError = repairErr;
          if (repairErr?.message === "stopped") throw repairErr;
        }
      }
      // was an image really sent? optional previews are stripped for non-Gemini
      const sentPreview = !!activeOpts.preview && !(activeOpts.previewOptional && !KEEPS_OPTIONAL_PREVIEW.has(provider));
      rememberFailure(provider, lastError, sentPreview);
      // Vision rescue: a 503/413 on the pixel preview usually means the vision
      // tier is overloaded (measured: gemini-3.1-flash-lite 503'd on demand),
      // not that the edit is impossible — the object inventory in the prompt
      // carries placement truth. Retry the SAME provider text-only once before
      // spending the other provider's budget on an image it may also reject.
      const firstKind = failureKind(lastError);
      if (sentPreview && !textOnlyRetried && timeLeft() && (firstKind === "transient" || firstKind === "payload")) {
        textOnlyRetried = true;
        try {
          const retry = sightFilter(await governedCall(provider, messages, canvas, withPrompt({ ...activeOpts, preview: undefined }), promptKey + "|text-only"));
          // the TEXT tier succeeded: the vision cooldown set above must stand
          rememberSuccess(provider, false);
          retry.attempts = i + 1;
          const whyNote = `${providerLabel(provider)} read the canvas from its object inventory after the preview upload failed.`;
          retry.fallbackNote = retry.fallbackNote ? `${retry.fallbackNote} ${whyNote}` : whyNote;
          return retry;
        } catch (retryErr) {
          lastError = retryErr;
          if (retryErr?.message === "stopped" || retryErr?.message === "mock_requested") throw retryErr;
          // the text-only call failed: that is the text tier's failure
          rememberFailure(provider, retryErr, false);
        }
      }
      const kind = failureKind(lastError);
      // Auto mode fans out across free providers on quota/limit/auth/size
      // errors (the same edit succeeds on the other brain ~1s later). An
      // explicit single-provider choice stays fixed: only transient outages
      // move it, since the user deliberately picked that brain.
      const fanOut = requested === "auto" ? kind !== "permanent" : kind === "transient";
      if (i + 1 >= list.length || !fanOut || !timeLeft()) throw lastError;
    }
  }
  throw lastError || new Error("no_provider_available");
}
