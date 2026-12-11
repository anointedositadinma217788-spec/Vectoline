// ============================================================================
// providers.js — Jimoo 3 design calls on the non-Claude brains (Groq, Gemini,
// OpenAI, NVIDIA NIM). Same input/output shape as designCall() in claude-design.js so the
// orchestrator and bench don't care which brain answers.
//
//   designCallOther(provider, { system, messages, maxTokens, temperature, signal })
//     -> { text, content: [{ type: "text", text }], usage: { in, out }, costUsd, model, truncated }
//
// `messages` are Messages-API shaped (user: string | text/image blocks;
// assistant: blocks) and are converted per provider. Groq and Gemini free
// tiers report $0; OpenAI is estimated from list prices.
// ============================================================================

const env = (n, d) => (process.env[n] || "").trim() || d;

export const OTHER_MODELS = {
  groq: () => env("GROQ_DESIGN_MODEL", env("GROQ_MODEL", "openai/gpt-oss-120b")),
  gemini: () => env("GEMINI_DESIGN_MODEL", "gemini-3.5-flash-lite"),
  // Orion Pro in Studio. Not inherited from OPENAI_MODEL (the chat brain):
  // bench 2026-11-07, 30 briefs — gpt-5.4-mini judge 70.0 / gate 97 % / ~$0.05
  // a design vs gpt-4.1-mini 64.3 / 73 % (failed gates shipped broken layouts)
  openai: () => env("OPENAI_DESIGN_MODEL", "gpt-5.4-mini"),
  // NVIDIA NIM (build.nvidia.com, free trial). First of the pool; the rest are
  // walked on 404/429/5xx/timeout because trial model ids churn.
  nvidia: () => nvidiaPool()[0],
};

/** NVIDIA model pool — env NVIDIA_DESIGN_MODELS (comma list) or the default.
 *  Bench 2026-12-04 (30 briefs, real app loop, thinking off): ultra judge
 *  66.1 / gate 73 % / median 35 s; super-vl 62.4 / 77 % / 21 s. On the real
 *  design prompt minimax-m3.1-flash + step-5-preview timed out (150 s),
 *  lightning came back empty, glm-5.3-flash hung even on a tiny task. */
export const NVIDIA_DEFAULT_POOL = "nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-super-vl-120b-a12b";
export function nvidiaPool() {
  return [...new Set(env("NVIDIA_DESIGN_MODELS", NVIDIA_DEFAULT_POOL).split(",").map((x) => x.trim()).filter(Boolean))];
}
export const NVIDIA_URL = () => env("NVIDIA_API_URL", "https://integrate.api.nvidia.com/v1/chat/completions");

/** Nemotron models think through chat_template_kwargs.enable_thinking (the
 *  build.nvidia.com sample turns it on). Default OFF: with thinking a design
 *  took 1–8 min (ultra 9.6k reasoning tokens on one generate); off, ~10–35 s.
 *  NVIDIA_THINKING=on turns it back on; =model leaves the model default.
 *  Only sent to nemotron ids. */
export function nvidiaThinking(model) {
  const want = env("NVIDIA_THINKING", "off").toLowerCase();
  if (!/nemotron/i.test(String(model)) || (want !== "on" && want !== "off")) return {};
  return { chat_template_kwargs: { enable_thinking: want === "on" } };
}

/** Reasoning models may inline their thinking; keep only the answer. */
export const stripThink = (t) => String(t ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^[\s\S]*?<\/think>/i, "").trim();

const textOf = (content) =>
  typeof content === "string" ? content : (content ?? []).filter((b) => b?.type === "text").map((b) => b.text).join("\n");

/** GPT-5.x and o-series models reason: different request fields. */
export function isReasoningModel(model) {
  return /^(gpt-5|o\d)/i.test(String(model ?? ""));
}

/** $ per million tokens [in, out] — list prices as of 2026-11 (estimates;
 *  the longest matching prefix wins; unknown models priced like gpt-5.5 so
 *  the spend estimate never reads low). */
export const OPENAI_PRICES = {
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1": [2, 8],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10],
  "gpt-5-nano": [0.05, 0.4],
  "gpt-5-mini": [0.25, 2],
  "gpt-5.4-nano": [0.2, 1.25],
  "gpt-5.4-mini": [0.75, 4.5],
  "gpt-5.5": [5, 30],
};
export function openaiCostUsd(model, inTok, outTok) {
  const m = String(model ?? "").toLowerCase();
  const key = Object.keys(OPENAI_PRICES).filter((k) => m.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  const [pin, pout] = key ? OPENAI_PRICES[key] : OPENAI_PRICES["gpt-5.5"];
  return (inTok * pin + outTok * pout) / 1e6;
}

/** OpenAI-compatible chat messages (Groq + OpenAI). */
function toChat(system, messages) {
  const out = [{ role: "system", content: system }];
  for (const m of messages) {
    if (m.role === "assistant") out.push({ role: "assistant", content: textOf(m.content) });
    else if (typeof m.content === "string") out.push({ role: "user", content: m.content });
    else
      out.push({
        role: "user",
        content: m.content.map((b) =>
          b.type === "image" ? { type: "image_url", image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } } : { type: "text", text: b.text },
        ),
      });
  }
  return out;
}

/** Gemini contents (assistant → "model"). */
function toGemini(messages) {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts:
      typeof m.content === "string"
        ? [{ text: m.content }]
        : m.content.map((b) => (b.type === "image" ? { inlineData: { mimeType: b.source.media_type, data: b.source.data } } : { text: b.type === "text" ? b.text : "" })),
  }));
}

function httpFail(provider, status, body) {
  const err = new Error(`${provider}_http_${status}`);
  err.status = status;
  err.detail = String(body || "").slice(0, 300);
  err.kind = status === 429 ? "capacity" : status === 413 ? "too_large" : status === 401 || status === 403 ? "auth" : "upstream";
  return err;
}

export async function designCallOther(provider, { system, messages, maxTokens = 16000, temperature = 0.4, effort = "medium", signal } = {}) {
  const model = OTHER_MODELS[provider]?.();
  if (!model) throw new Error(`unknown provider ${provider}`);

  if (provider === "gemini") {
    const key = env("GEMINI_API_KEY", "");
    // free-tier models get "high demand" 503s / per-model 429s: walk a small pool
    const pool = [...new Set([model, ...env("GEMINI_DESIGN_FALLBACKS", "gemini-3.1-flash-lite,gemini-3.5-flash").split(",").map((s) => s.trim()).filter(Boolean)])];
    let res = null;
    let used = model;
    let lastErr = null;
    for (const m of pool) {
      used = m;
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: toGemini(messages),
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        }),
        signal,
      });
      if (res.ok) break;
      lastErr = httpFail("gemini", res.status, await res.text().catch(() => ""));
      if (res.status !== 429 && res.status < 500) throw lastErr;
      res = null;
    }
    if (!res) throw lastErr;
    const data = await res.json();
    const cand = data?.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
    const u = data?.usageMetadata ?? {};
    return { text, content: [{ type: "text", text: text || "(empty)" }], usage: { in: u.promptTokenCount ?? 0, out: u.candidatesTokenCount ?? 0 }, costUsd: 0, model: used, truncated: cand?.finishReason === "MAX_TOKENS" };
  }

  if (provider === "nvidia") return nvidiaCall({ system, messages, maxTokens, temperature, signal });

  // Groq + OpenAI: chat completions
  const url = provider === "groq" ? env("GROQ_API_URL", "https://api.groq.com/openai/v1/chat/completions") : env("OPENAI_API_URL", "https://api.openai.com/v1/chat/completions");
  const key = provider === "groq" ? env("GROQ_API_KEY", "") : env("OPENAI_API_KEY", "");
  // GPT-5.x / o-series are reasoning models: max_completion_tokens (reasoning
  // counts against it), no temperature, an explicit reasoning effort
  const reasoning = provider === "openai" && isReasoningModel(model);
  const body = reasoning
    ? { model, messages: toChat(system, messages), max_completion_tokens: Math.max(maxTokens, 32000), reasoning_effort: env("OPENAI_DESIGN_REASONING", effort) }
    : { model, messages: toChat(system, messages), max_tokens: maxTokens, temperature };
  if (model.includes("gpt-oss")) body.reasoning_effort = env("GROQ_DESIGN_REASONING", "medium");
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal });
  if (!res.ok) throw httpFail(provider, res.status, await res.text().catch(() => ""));
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? "";
  const inTok = data?.usage?.prompt_tokens ?? 0, outTok = data?.usage?.completion_tokens ?? 0;
  // OpenAI list prices per model (estimate); Groq free tier → 0
  const costUsd = provider === "openai" ? openaiCostUsd(model, inTok, outTok) : 0;
  return { text, content: [{ type: "text", text: text || "(empty)" }], usage: { in: inTok, out: outTok }, costUsd, model, truncated: data?.choices?.[0]?.finish_reason === "length" };
}

/** NVIDIA NIM chat completions, walking the model pool. Free trial → $0.
 *  Images are dropped (most pool models are text-only). */
async function nvidiaCall({ system, messages, maxTokens, temperature, signal }) {
  const key = env("NVIDIA_API_KEY", "");
  const chat = toChat(system, messages).map((m) => (Array.isArray(m.content) ? { ...m, content: m.content.filter((b) => b.type === "text").map((b) => b.text).join("\n") } : m));
  const timeoutMs = Number(env("NVIDIA_TIMEOUT_MS", "150000")) || 150000;
  let lastErr = null;
  for (const model of nvidiaPool()) {
    if (signal?.aborted) throw signal.reason ?? new Error("aborted");
    const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetch(NVIDIA_URL(), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages: chat, max_tokens: Math.min(maxTokens, 16000), temperature, ...nvidiaThinking(model) }),
        signal: sig,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = Object.assign(new Error("nvidia_timeout"), { kind: "capacity", detail: `${model}: ${e?.message ?? e}` });
      continue; // this model hung: try the next
    }
    if (!res.ok) {
      lastErr = httpFail("nvidia", res.status, await res.text().catch(() => ""));
      if (res.status === 404 || res.status === 410 || res.status === 429 || res.status >= 500) continue;
      throw lastErr;
    }
    const data = await res.json();
    const text = stripThink(data?.choices?.[0]?.message?.content ?? "");
    if (!text) { lastErr = Object.assign(new Error("nvidia_empty"), { kind: "upstream", detail: model }); continue; }
    const inTok = data?.usage?.prompt_tokens ?? 0, outTok = data?.usage?.completion_tokens ?? 0;
    return { text, content: [{ type: "text", text }], usage: { in: inTok, out: outTok }, costUsd: 0, model, truncated: data?.choices?.[0]?.finish_reason === "length" };
  }
  throw lastErr ?? new Error("nvidia_no_models");
}
