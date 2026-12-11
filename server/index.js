// Gimoo backend — simple brain edition (node >= 20, zero dependencies).
// - GET  /api/health      -> { ok, provider: "claude"|"gemini"|"groq"|"openai"|"mock", model }
// - GET  /api/provider    -> providerInfo() (no secrets)
// - POST /api/provider    -> { provider: "auto"|"claude"|"gemini"|"groq"|"openai" } sets default
// - CRUD /api/sessions    -> per-project chat threads (backend-persisted)
// - POST /api/jimoo/chat  -> SSE: delta events, then one done event:
//     data: {"delta":"..."}
//     data: {"done":true,"reply":"...","palette":[...],"actions":[...]}
//
// The BRAIN is server/brain.js: auto routing (OpenAI first when its key is
// set, then Gemini, then Groq) with one bounded fallback provider. The TOOL CONTRACT (prompt + sanitizer) is server/tools.js.
// Without a key the server runs the deterministic mock brain.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load local settings before importing modules that capture configuration.
try {
  const hereEnv = path.dirname(fileURLToPath(import.meta.url));
  const envPath = path.join(hereEnv, "..", ".env");
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#") || !t.includes("=")) continue;
      const eq = t.indexOf("=");
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (k && !(k in process.env)) process.env[k] = v;
    }
  }
} catch {
  // env is optional — never block boot
}

const { chatBrain, providerInfo, resolveProvider } = await import("./brain.js");
const { handleDesign } = await import("./design/route.js");
const { createSession, getSession, listSessions, appendMessages, appendAndPatch, patchSession, opLogDigest } = await import("./sessions.js");

import { mockBrain } from "./mock.js";
import { sanitizeResult } from "./tools.js";
import { mergeThread } from "./thread.js";
import { validateCanvasPreview } from "./vision.js";
import { createStockEngine, StockError } from "./stock.js";
import { trustedRequest, lanEnabled } from "./trust.js";

const PORT = [process.env.JIMOO_PORT, process.env.PORT, "8787"]
  .map((v) => Number(v))
  .find((n) => Number.isInteger(n) && n > 0 && n < 65536) ?? 8787;
const BOOT_AT = Date.now();
let fallbackCount = 0;
let lastError = null;
let lastErrorAt = null;

function logLine(msg) {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dataDir = process.env.JIMOO_DATA_DIR || path.join(here, ".data");
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(path.join(dataDir, "last-run.log"), `${new Date().toISOString()} ${redactSecrets(msg)}\n`);
  } catch {
    // logging never breaks chat
  }
}

/** Provider error bodies are logged for diagnosis — never let a key ride along. */
function redactSecrets(text) {
  return String(text ?? "")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[redacted-key]")
    .replace(/AQ\.[0-9A-Za-z_.-]{10,}/g, "[redacted-key]")
    .replace(/gsk_[0-9A-Za-z]{10,}/g, "[redacted-key]")
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, "[redacted-key]")
    .replace(/key=[^&\s"]+/g, "key=[redacted]");
}

/** One-line provider failure context: status + raw body + free-tier headers. */
function failureContext(err) {
  if (!err) return "";
  const status = Number.isFinite(err.status) ? ` status=${err.status}` : "";
  const kind = err.kind ? ` kind=${err.kind}` : "";
  const windows = err.quotaWindow ? ` window=${err.quotaWindow}` : "";
  const limits = err.limits ? ` limits=${JSON.stringify(err.limits)}` : "";
  const body = err.detail ? ` body=${redactSecrets(String(err.detail).replace(/\s+/g, " ")).slice(0, 220)}` : "";
  return `${kind}${status}${windows}${limits}${body}`;
}

/** Friendly + technical reason for UI banner. Never exposes keys. */
function humanReason(err, timeoutMs) {
  if (!err) return { kind: "no_key", text: "no API key set" };
  const m = err.message || "unknown";
  if (m === "providers_cooling") {
    const wait = err.retryAfterS >= 3600
      ? `${Math.ceil(err.retryAfterS / 3600)} hours`
      : `${Math.ceil((err.retryAfterS || 60) / 60)} minutes`;
    return { kind: "cooldown", text: `configured AI providers are cooling down — retry in about ${wait}` };
  }
  if (m === "stopped") return { kind: "stopped", text: "stopped by you" };
  if (m === "gemini_pool_spent")
    return { kind: "quota", text: "every Gemini model hit its daily free quota — it resets tomorrow" };
  if (/_timeout$/.test(m))
    return { kind: "timeout", text: `timed out after ${Math.round((err.timeoutMs || timeoutMs || 20000) / 1000)}s` };
  if (/_bad_json$/.test(m) || m === "empty_response")
    return { kind: "bad_json", text: "returned an unreadable reply" };
  if (m === "claude_refusal")
    return { kind: "refusal", text: "Claude declined this request — rephrase it or pick another model" };
  if (m === "claude_daily_budget")
    return { kind: "quota", text: `Claude reached today's spend cap (${err.detail || "CLAUDE_DAILY_BUDGET_USD"}) — raise the cap or pick another model` };
  if (m === "claude_network")
    return { kind: "error", text: "couldn't reach the Claude API — check the connection and retry" };
  if (/^(gemini|groq|nvidia|openai|claude)_http_/.test(m)) {
    const who = m.startsWith("gemini_http_") ? "Gemini" : m.startsWith("groq_http_") ? "Groq" : m.startsWith("nvidia_http_") ? "NVIDIA" : m.startsWith("claude_http_") ? "Claude" : "OpenAI";
    const other = m.startsWith("gemini_http_") ? "groq" : "gemini";
    const code = m.replace(/^(gemini|groq|openai|claude)_http_/, "HTTP ");
    if (who === "Claude" && err.kind === "quota") {
      return { kind: "quota", text: `Claude billing needs attention (${code}) — add credits in the Claude Console or pick another model` };
    }
    const span = (s) => (s >= 90 ? `about ${Math.round(s / 60)} minutes` : `about ${Math.max(1, Math.round(s))} seconds`);
    const reset = err?.limits?.resetTokensS != null && Number.isFinite(err.limits.resetTokensS) ? span(err.limits.resetTokensS) : null;
    if (err.kind === "auth") {
      return { kind: "auth", text: `${who} refused the request (${code}) — the key or model permission needs fixing, not a retry` };
    }
    if (err.kind === "payload") {
      return { kind: "payload", text: `${who} rejected the request size (${code}) — retrying without the preview usually fits` };
    }
    // Quota exhaustion: named + actionable (same-provider retry just burns
    // another call). The UI renders reason verbatim, so the budget window
    // travels with the banner — no client change needed.
    if (err.kind === "quota") {
      if (err.quotaWindow === "daily") {
        return { kind: "quota", text: `${who} daily free budget spent — back around midnight Pacific; switch BRAIN to ${other} meanwhile` };
      }
      const wait = reset ? `back in ${reset}` : err.retryAfterS ? `wait ${err.retryAfterS} seconds` : "wait a minute";
      return { kind: "quota", text: `${who} free-tier budget spent (${code}) — ${wait}, or switch BRAIN to ${other}` };
    }
    if (err.status === 429) return { kind: "overloaded", text: `${who} rate-limited (${code}) — retry${reset ? ` in ${reset}` : " shortly"}` };
    if ((err.status || 0) >= 500) return { kind: "overloaded", text: `${who} is having a capacity spike (${code}) — retry shortly` };
    return { kind: "http", text: code };
  }
  if (m === "no_key" || m === "mock_requested") return { kind: "no_key", text: "no API key set" };
  return { kind: "error", text: "service error — retry shortly" };
}

const BODY_LIMIT = 2 * 1024 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;
const hits = new Map(); // ip -> number[]
const stockHits = new Map();
const stockUseHits = new Map();
const stock = createStockEngine();

function rateOk(ip, bucket = hits, max = RATE_MAX) {
  const now = Date.now();
  const arr = (bucket.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  arr.push(now);
  bucket.set(ip, arr);
  if (bucket.size > 2000) {
    for (const [k, v] of bucket) {
      if (!Array.isArray(v) || v.length === 0 || now - v[v.length - 1] > RATE_WINDOW_MS) bucket.delete(k);
      if (bucket.size <= 1500) break;
    }
  }
  return arr.length <= max;
}

// Idempotency: the client generates one key per intent and reuses it on retry
// (double-click, timeout retry). Same key + same body replays the stored
// result instead of billing a second provider call; same key + different body
// is a client bug and fails loudly (422). Single-process Map is atomic here;
// entries expire after 30 min and the map is capped.
const IDEMPOTENCY_TTL_MS = 30 * 60_000;
const IDEMPOTENCY_MAX = 200;
const idempotencyStore = new Map(); // key -> { hash, at, result }
function idemHash(s) {
  let h = 5381;
  const str = String(s || "");
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function idemPrune() {
  if (idempotencyStore.size <= IDEMPOTENCY_MAX) return;
  const now = Date.now();
  for (const [k, v] of idempotencyStore) {
    if (now - v.at > IDEMPOTENCY_TTL_MS) idempotencyStore.delete(k);
    if (idempotencyStore.size <= IDEMPOTENCY_MAX - 50) break;
  }
  if (idempotencyStore.size > IDEMPOTENCY_MAX) {
    const keys = [...idempotencyStore.keys()].slice(0, idempotencyStore.size - IDEMPOTENCY_MAX);
    for (const k of keys) idempotencyStore.delete(k);
  }
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let over = false;
    req.on("data", (c) => {
      if (over) return; // drain the rest so the 413 can still be written
      size += c.length;
      if (size > BODY_LIMIT) {
        over = true;
        chunks.length = 0;
        reject(new Error("body_too_large"));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function validChatPayload(v) {
  if (!v || typeof v !== "object") return false;
  if (!Array.isArray(v.messages) || v.messages.length === 0 || v.messages.length > 40) return false;
  for (const m of v.messages) {
    if (!m || typeof m !== "object") return false;
    if (m.role !== "user" && m.role !== "assistant") return false;
    if (typeof m.text !== "string" || m.text.length === 0 || m.text.length > 4000) return false;
  }
  if (v.canvas !== undefined && (typeof v.canvas !== "object" || v.canvas === null)) return false;
  if (v.canvas !== undefined) {
    try {
      if (JSON.stringify(v.canvas).length > 20000) return false;
    } catch {
      return false;
    }
  }
  if (v.sessionId !== undefined && (typeof v.sessionId !== "string" || v.sessionId.length > 128)) return false;
  if (v.round !== undefined && (!Number.isInteger(v.round) || v.round < 1 || v.round > 12)) return false;
    if (v.provider !== undefined && !["gemini", "groq", "nvidia", "openai", "claude", "auto", "mock"].includes(v.provider)) return false;
  if (v.mode !== undefined && !["build", "review"].includes(v.mode)) return false;
  if (v.preview !== undefined && !validateCanvasPreview(v.preview)) return false;
  if (v.detail !== undefined && !validateCanvasPreview(v.detail)) return false;
  if (v.previewOptional !== undefined && typeof v.previewOptional !== "boolean") return false;
  return true;
}

function openStream(res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
}

function streamResult(res, result, alreadyOpen = false) {
  if (!alreadyOpen) openStream(res);
  const words = String(result.reply || "").split(/(\s+)/).filter((w) => w.length > 0);
  let i = 0;
  const step = () => {
    if (res.writableEnded || res.destroyed) return;
    if (i < words.length) {
      const chunk = words.slice(i, i + 12).join("");
      i += 12;
      res.write(`data: ${JSON.stringify({ delta: chunk })}\n\n`);
      setImmediate(step);
      return;
    }
    const done = { done: true, reply: result.reply };
    if (result.palette) done.palette = result.palette;
    if (result.actions) done.actions = result.actions;
    if (result.assetQuery) done.assetQuery = result.assetQuery;
    if (result.cont) done.cont = true;
    if (result.phase) done.phase = result.phase;
    if (result.projectTitle) done.projectTitle = result.projectTitle;
    if (result.sessionId) done.sessionId = result.sessionId;
    if (result.dropped) done.dropped = result.dropped;
    if (result.fallback) done.fallback = true;
    if (result.errorKind) done.errorKind = result.errorKind;
    if (result.reason) done.reason = result.reason;
    if (result.fallbackNote) done.fallbackNote = result.fallbackNote;
    if (result.model) done.model = result.model;
    if (result.provider) done.provider = result.provider;
    if (result.attempts) done.attempts = result.attempts;
    if (result.usage) done.usage = result.usage;
    res.write(`data: ${JSON.stringify(done)}\n\n`);
    res.end();
  };
  step();
}

// last line of defence: a stray rejection must log, never kill the backend
process.on("unhandledRejection", (e) => {
  console.error(`[gimoo] unhandled rejection: ${e && e.message ? e.message : e}`);
});

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(`[gimoo] request failed: ${e && e.message ? e.message : e}`);
    try {
      if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
      else res.end();
    } catch {
      // socket already gone
    }
  });
});

async function handle(req, res) {
  if (!trustedRequest(req)) {
    sendJson(res, 403, { error: "forbidden origin" });
    return;
  }
  let url;
  try {
    url = new URL(req.url || "/", "http://localhost");
  } catch {
    sendJson(res, 400, { error: "bad request target" });
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/health") {
    let providers = null;
    try {
      providers = providerInfo();
    } catch {
      providers = null;
    }
    const active = providers ? providers.active : "mock";
    const model = active === "gemini" ? providers.gemini?.model ?? null
      : active === "groq" ? providers.groq?.model ?? null
      : active === "nvidia" ? providers.nvidia?.model ?? null
      : active === "openai" ? providers.openai?.model ?? null
      : active === "claude" ? providers.claude?.model ?? null
      : "mock-1";
    sendJson(res, 200, {
      ok: true,
      provider: active,
      model,
      keyPresent: active !== "mock",
      providers,
      // Free-tier truth: cooldowns, last seen x-ratelimit-* headers, and today's
      // measured token/request spend per provider (Pacific day, like Gemini RPD).
      budgets: providers?.budgets ?? null,
      uptimeS: Math.round((Date.now() - BOOT_AT) / 1000),
      lastError,
      lastErrorAt,
      fallbackCount,
    });
    return;
  }
  // --- provider switch: which brain serves chat ---
  // GET  /api/provider -> providerInfo() (no secrets)
  // POST /api/provider { provider: "auto"|"gemini"|"groq"|"openai" } -> server default
  if (req.method === "GET" && url.pathname === "/api/provider") {
    sendJson(res, 200, { ok: true, ...providerInfo() });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/provider") {
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "request too large (2mb max)" });
      return;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid JSON body" });
      return;
    }
    const p = String(body?.provider || "").toLowerCase();
    if (!["auto", "gemini", "groq", "nvidia", "openai", "claude"].includes(p)) {
      sendJson(res, 400, { error: 'expected { provider: "auto"|"claude"|"gemini"|"groq"|"nvidia"|"openai" }' });
      return;
    }
    process.env.AI_PROVIDER = p;
    sendJson(res, 200, { ok: true, ...providerInfo() });
    return;
  }
  // Unsplash stock photos (server/stock.js). The access key never leaves the
  // server; responses carry only Unsplash CDN URLs (hotlinking is required).
  if (url.pathname.startsWith("/api/stock/")) {
    const ip = req.socket.remoteAddress || "local";
    const fail = (e) => {
      if (e instanceof StockError) {
        sendJson(res, e.status, { error: e.message, code: e.code, ...(e.retryAfterMin ? { retryAfterMin: e.retryAfterMin } : {}) });
      } else {
        sendJson(res, 502, { error: "photo search failed — try again", code: "upstream" });
      }
    };
    try {
      if (req.method === "GET" && url.pathname === "/api/stock/status") {
        sendJson(res, 200, stock.status());
        return;
      }
      if (req.method === "GET" && (url.pathname === "/api/stock/search" || url.pathname === "/api/stock/featured")) {
        if (!rateOk(ip, stockHits, 60)) {
          sendJson(res, 429, { error: "too many searches — slow down for a moment", code: "local_rate" });
          return;
        }
        const q = url.searchParams;
        const data = url.pathname === "/api/stock/search"
          ? await stock.search({ q: q.get("q"), page: q.get("page") ?? 1, orientation: q.get("orientation") || undefined, color: q.get("color") || undefined })
          : await stock.featured({ page: q.get("page") ?? 1 });
        sendJson(res, 200, data);
        return;
      }
      const use = req.method === "POST" && url.pathname.match(/^\/api\/stock\/([A-Za-z0-9_-]{6,32})\/use$/);
      if (use) {
        if (!rateOk(ip, stockUseHits, 30)) {
          sendJson(res, 429, { error: "too many inserts — slow down for a moment", code: "local_rate" });
          return;
        }
        sendJson(res, 200, await stock.use(use[1]));
        return;
      }
      sendJson(res, 404, { error: "unknown stock route" });
    } catch (e) {
      fail(e);
    }
    return;
  }
  // --- project sessions (per-project chat threads, backend-persisted) ---
  if (req.method === "GET" && url.pathname === "/api/sessions") {
    const docKey = url.searchParams.get("docKey") || undefined;
    sendJson(res, 200, { ok: true, sessions: listSessions(docKey) });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/sessions") {
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "request too large (2mb max)" });
      return;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid JSON body" });
      return;
    }
    const s = createSession(body || {});
    sendJson(res, 200, { ok: true, session: s });
    return;
  }
  if (req.method === "GET" && url.pathname.startsWith("/api/sessions/")) {
    const id = url.pathname.split("/")[3];
    const s = getSession(id);
    if (!s) {
      sendJson(res, 404, { error: "session not found" });
      return;
    }
    sendJson(res, 200, { ok: true, session: s });
    return;
  }
  if ((req.method === "PATCH" || req.method === "POST") && url.pathname.startsWith("/api/sessions/")) {
    const id = url.pathname.split("/")[3];
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "request too large (2mb max)" });
      return;
    }
    let body;
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      sendJson(res, 400, { error: "invalid JSON body" });
      return;
    }
    const s = patchSession(id, body || {});
    if (!s) {
      sendJson(res, 404, { error: "session not found" });
      return;
    }
    sendJson(res, 200, { ok: true, session: s });
    return;
  }
  // Jimoo 3 design-as-code (server/design/route.js): stateless, one Claude call per request
  if (req.method === "POST" && url.pathname === "/api/design") {
    const ip = req.socket.remoteAddress || "local";
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "request too large (2mb max)" });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid JSON body", code: "INVALID_JSON" });
      return;
    }
    if (!rateOk(ip)) {
      sendJson(res, 429, { error: "slow down — 30 requests per minute max", code: "RATE_LIMITED" });
      return;
    }
    // the client hanging up (Stop) cancels the Claude call; hard cap 150 s
    const aborter = new AbortController();
    const timer = setTimeout(() => aborter.abort(), 150000);
    const onClose = () => { if (!res.writableEnded) aborter.abort(); };
    res.on("close", onClose);
    try {
      const out = await handleDesign(payload, { signal: aborter.signal });
      if (!res.writableEnded) sendJson(res, out.status, out.body);
    } finally {
      clearTimeout(timer);
      res.off("close", onClose);
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/jimoo/chat") {
    const ip = req.socket.remoteAddress || "local";
    let raw;
    try {
      raw = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "request too large (2mb max)" });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "invalid JSON body", code: "INVALID_JSON" });
      return;
    }
    if (!validChatPayload(payload)) {
      sendJson(res, 422, { error: "invalid chat payload", code: "VALIDATION_ERROR" });
      return;
    }
    if (payload.preview) payload.preview = validateCanvasPreview(payload.preview);
    if (payload.detail) payload.detail = validateCanvasPreview(payload.detail);
    if (!rateOk(ip)) {
      sendJson(res, 429, { error: "slow down — 30 requests per minute max", code: "RATE_LIMITED" });
      return;
    }
    // Idempotency-Key: replay the stored result for the same intent instead of
    // billing a second provider call. Header name is case-insensitive via Node.
    const idemKey = typeof req.headers?.["idempotency-key"] === "string"
      ? req.headers["idempotency-key"].slice(0, 128)
      : null;
    const idemHashNow = idemKey ? idemHash(raw) : null;
    if (idemKey) {
      const seen = idempotencyStore.get(idemKey);
      if (seen && Date.now() - seen.at < IDEMPOTENCY_TTL_MS) {
        if (seen.hash !== idemHashNow) {
          sendJson(res, 422, { error: "idempotency key reused with a different payload", code: "IDEMPOTENCY_CONFLICT" });
          return;
        }
        if (seen.result) {
          try {
            if (!res.writableEnded) streamResult(res, seen.result, false);
          } catch {
            try { res.end(); } catch { /* ignore */ }
          }
          return;
        }
        // same intent still being answered: never bill a second provider call
        if (seen.pending) {
          sendJson(res, 409, { error: "this request is already being answered", code: "IDEMPOTENCY_IN_FLIGHT" });
          return;
        }
      }
      // registered BEFORE the brain call: a concurrent duplicate now waits on
      // this one instead of racing it (the result replaces the marker below)
      idempotencyStore.set(idemKey, { hash: idemHashNow, at: Date.now(), pending: true });
      idemPrune();
    }
    const canvas = payload.canvas && typeof payload.canvas === "object" ? payload.canvas : {};
    const round = Number.isInteger(payload.round) ? payload.round : 1;
    const forceMock = url.searchParams.get("mock") === "1";
    // session threading: stored thread + brief so the brain keeps project
    // context across rounds AND across app restarts
    let sessionId = typeof payload.sessionId === "string" ? payload.sessionId : null;
    let messages = payload.messages;
    let brief = null;
    let sessionContext = null;
    if (sessionId) {
      const s = getSession(sessionId);
      if (s) {
        brief = s.brief || null;
        const digest = opLogDigest(sessionId);
        sessionContext = { title: s.title, palette: Array.isArray(s.palette) ? s.palette : [], digest };
        const merged = mergeThread(s.messages, messages);
        messages = merged.messages;
        try {
          if (merged.freshUsers.length) appendMessages(sessionId, merged.freshUsers);
        } catch (e) {
          console.error(`[gimoo] session append failed: ${e.message}`);
        }
      } else {
        sessionId = null;
      }
    }
    const wantProvider = resolveProvider(payload.provider || url.searchParams.get("provider") || "auto");
    const live = wantProvider !== "mock" && !forceMock && wantProvider !== "mock";
    // client abort → stop the provider call promptly
    const aborter = new AbortController();
    let clientGone = false;
    const onClose = () => {
      if (res.writableEnded) return;
      clientGone = true;
      try {
        aborter.abort();
      } catch {
        // ignore
      }
    };
    res.on("close", onClose);
    const brainOpts = { round, brief, project: sessionContext, provider: wantProvider, preview: payload.preview, ...(payload.preview && payload.detail ? { detail: payload.detail } : {}), ...(payload.previewOptional === true ? { previewOptional: true } : {}), mode: payload.mode, ...(payload.fixPass === true ? { fixPass: true } : {}) };
    let result = null;
    let lastErr = null;
    if (live && wantProvider !== "mock") {
      try {
        result = await chatBrain(messages, canvas, { ...brainOpts, signal: aborter.signal });
      } catch (e) {
        lastErr = e;
        if (e.message !== "stopped" && e.message !== "mock_requested" && e.message !== "no_key") {
          console.error(`[gimoo] brain failed (${e.message}${e.status ? ` HTTP ${e.status}` : ""})`);
        } else if (e.message === "no_key" || e.message === "mock_requested") {
          lastErr = e;
        } else {
          console.error(`[gimoo] brain failed (${e.message}${e.status ? ` HTTP ${e.status}` : ""})`);
        }
      }
    }
    if (!result && lastErr?.kind === "quota") {
      const { kind, text } = humanReason(lastErr, 20000);
      logLine(`quota kind=${kind} provider=${wantProvider} round=${round} session=${sessionId || "-"} detail=${text}${failureContext(lastErr)}`);
      result = { reply: text, errorKind: kind, reason: text, provider: wantProvider, attempts: 1 };
      lastError = text;
      lastErrorAt = new Date().toISOString();
    }
    if (!result) {
      // visible fallback, never silent: the client shows a mock-brain warning.
      // User Stop is never a fallback — close without a body (client already aborted).
      if (lastErr && lastErr.message === "stopped") {
        // returns before the finally below: free the key so a resend is not 409'd
        if (idemKey && idempotencyStore.get(idemKey)?.pending) idempotencyStore.delete(idemKey);
        try {
          res.destroy();
        } catch {
          // ignore
        }
        return;
      }
      const { kind, text } = humanReason(lastErr, 20000);
      logLine(`fallback kind=${kind} provider=${wantProvider} round=${round} session=${sessionId || "-"} detail=${text}${failureContext(lastErr)}`);
      lastError = text;
      lastErrorAt = new Date().toISOString();
      fallbackCount++;
      result = sanitizeResult(mockBrain(messages, canvas, round));
      result.fallback = !forceMock && wantProvider !== "mock";
      result.errorKind = kind;
      result.reason = text;
      if (result.fallback) result.fallbackNote = `Brain unavailable (${text}) — mock brain answering`;
      result.reply = String(result.reply || "").slice(0, 600);
    }
    if (sessionId) {
      // fallback mock text is ephemeral: persist a clean marker so mock copy
      // never pollutes the model's thread context (quota/billing notices too —
      // they are not Jimoo's words)
      const historyText = result.fallback
        ? `[mock fallback: ${result.reason || "unavailable"}]`
        : result.errorKind
          ? `[provider error: ${result.reason || result.errorKind}]`
          : result.reply;
      try {
        const briefUpdate = result.brief
          ? { ...(brief || {}), ...result.brief }
          : undefined;
        appendAndPatch(
          sessionId,
          [{ role: "assistant", text: historyText }],
          {
            // a mock answer invented its title/palette/ops: storing them told
            // later prompts "built so far" about work the brain never did
            title: (!result.fallback && result.projectTitle) || undefined,
            brief: result.fallback ? undefined : briefUpdate,
            palette: (!result.fallback && result.palette) || undefined,
            opLogAdd: !result.fallback && Array.isArray(result.actions) ? result.actions.slice(0, 20) : undefined,
            snapshot: { count: canvas.count ?? null, at: new Date().toISOString() },
          }
        );
      } catch (e) {
        console.error(`[gimoo] session persist failed: ${e.message}`);
      }
      result.sessionId = sessionId;
    }
    try {
      if (!clientGone) {
        if (idemKey && result && !lastErr?.message?.includes("stopped")) {
          idempotencyStore.set(idemKey, { hash: idemHashNow, at: Date.now(), result });
          idemPrune();
        } else if (idemKey && idempotencyStore.get(idemKey)?.pending) {
          idempotencyStore.delete(idemKey);
        }
        streamResult(res, result, false);
      }
      else {
        try {
          res.destroy();
        } catch {
          // ignore
        }
      }
    } catch (e) {
      console.error(`[gimoo] stream end failed: ${e.message}`);
      try {
        res.end();
      } catch {
        // ignore
      }
    } finally {
      // a turn that ended without a stored result frees its key for a retry
      if (idemKey && idempotencyStore.get(idemKey)?.pending) idempotencyStore.delete(idemKey);
      try {
        res.off("close", onClose);
      } catch {
        try {
          res.removeListener("close", onClose);
        } catch {
          // ignore
        }
      }
    }
    return;
  }
  sendJson(res, 404, { error: "not found" });
}

server.listen(PORT, "127.0.0.1", () => {
  let providers = null;
  try {
    providers = providerInfo();
  } catch {
    providers = null;
  }
  const mode = providers && providers.active !== "mock"
    ? `brain: ${providers.active} (${providers[providers.active]?.model ?? "?"})`
    : "mock (no API key)";
  console.log(`[gimoo] backend live on http://127.0.0.1:${PORT} — ${mode}`);
  if (lanEnabled()) console.log("[gimoo] JIMOO_LAN=1: private-network (phone/tablet) origins accepted via the Vite proxy");
});
