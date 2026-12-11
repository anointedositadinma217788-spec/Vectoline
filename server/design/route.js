// ============================================================================
// route.js — POST /api/design (Jimoo 3 "design as code", Phase 2). Framework-
// agnostic: server/index.js (local) and server/app.js (Vercel) both call
// handleDesign(payload) and send back { status, body }. Stateless: the client
// keeps the conversation (`history`) and sends it back for repair/critique.
//
// Request (JSON):
//   { mode: "generate", brief, page: { w, h, presetId?, name? } }
//   { mode: "repair",   history, issues }            // gate problems (text)
//   { mode: "repair",   history, error: { kind, message, line? } }
//   { mode: "critique", history, image: { mimeType: "image/png"|"image/jpeg", data }, focus? }
//   { mode: "blueprint", brief, page: { w, h, presetId?, name? } }
//     (Creative Engine v2: ONE cheap call → { blueprint | null, model, usage } — the
//      client's engine builds the design; provider may also be "groq" here)
//   { mode: "edit", program, instruction, page: { w, h }, changes?, selection?, image? }
//     (a follow-up on a Studio design: the program behind the canvas + the request;
//      `changes` = the user's hand edits, `image` = the current canvas, Claude only;
//      `focus` on critique = the edit request the render is checked against)
//   + optional provider: "claude" (default) | "gemini" | "openai" on every mode. Non-Claude
//     brains use ADAPT mode (copy the closest template, swap copy/photos/colours),
//     except NVIDIA (Orion Nova): ORIGINAL mode, its own layout written in kit code.
//     Claude and OpenAI (Orion Pro) look at renders (critique, edit image); Gemini
//     doesn't (its vision edits made designs worse, measured 2026-11-05).
//   + optional readout on repair / edit / critique: the client's text map of what the
//     program drew (page px, each object tied to its kit call + program line).
// 200 → { reply, program | null, ship, history, usage: { in, out, costUsd }, model, anchor }
// errors → { error, code }: NO_CLAUDE 503 · BUDGET 429 · VALIDATION_ERROR 422 ·
//          REFUSAL 422 · UPSTREAM 502 · TIMEOUT 504
//
// The server builds every user turn itself (prompt.js) from structured fields;
// history from the client is shape-checked and size-capped.
// ============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { claudeConfig } from "../claude.js";
import { claudeSpentToday, hasClaudeKey, hasGeminiKey, hasGroqKey, hasNvidiaKey, hasOpenAIKey, recordClaudeSpend } from "../brain.js";
import { directBlueprint } from "./creative-director.js";
import { designCallOther } from "./providers.js";
import { designSystem } from "./prompt.js";
import { designCall } from "./claude-design.js";
import { generateTurn, repairTurn, critiqueTurn, editTurn, editCritiqueTurn, extractProgram, isShip, replyOf } from "./prompt.js";
import { pickExamples, parsePhotoCatalog, suggestPhotos, suggestIcons } from "./retrieve.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const DESIGN_LIMITS = {
  brief: 4000,
  issues: 8000,
  historyTurns: 12,
  historyChars: 1_400_000,
  imageBase64: 1_600_000,
  program: 60 * 1024,
  instruction: 2000,
  changes: 6000,
  selection: 2000,
  /** "what your code drew" (client readout.ts) on repair / edit / critique */
  readout: 16000,
};

/** Brains that look at a render: Claude and OpenAI (Orion Pro, decided
 *  2026-11-07). Gemini stays text-only — its vision edits measured worse. */
export const LOOKING_PROVIDERS = ["claude", "openai"];
const looks = (p) => LOOKING_PROVIDERS.includes(p ?? "claude");

const validImage = (img) => isObj(img) && /^image\/(png|jpeg)$/.test(img.mimeType) && str(img.data, DESIGN_LIMITS.imageBase64) && /^[A-Za-z0-9+/=]+$/.test(img.data);
const optStr = (v, max) => v === undefined || v === "" || (typeof v === "string" && v.length <= max);

let corpus = null;
function getCorpus() {
  if (!corpus) {
    try {
      corpus = JSON.parse(readFileSync(join(HERE, "templates.corpus.json"), "utf8"));
    } catch {
      corpus = [];
    }
  }
  return corpus;
}

let photoCatalog = null;
function getPhotos() {
  if (!photoCatalog) {
    try {
      photoCatalog = parsePhotoCatalog(readFileSync(join(HERE, "kit-catalog.txt"), "utf8"));
    } catch {
      photoCatalog = [];
    }
  }
  return photoCatalog;
}

let client = null;
let clientKey = null;
function claude() {
  const key = (process.env.ANTHROPIC_API_KEY || "").trim();
  if (!client || clientKey !== key) {
    client = new Anthropic({ apiKey: key, maxRetries: 1, fetch: (...a) => globalThis.fetch(...a) });
    clientKey = key;
  }
  return client;
}

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const ASSISTANT_BLOCKS = new Set(["text", "thinking", "redacted_thinking", "fallback"]);

/** Conversation from the client: alternating turns, known block types, capped size. */
export function validHistory(h) {
  if (!Array.isArray(h) || h.length < 2 || h.length > DESIGN_LIMITS.historyTurns) return false;
  if (JSON.stringify(h).length > DESIGN_LIMITS.historyChars) return false;
  for (let i = 0; i < h.length; i++) {
    const m = h[i];
    if (!isObj(m) || m.role !== (i % 2 === 0 ? "user" : "assistant")) return false;
    if (m.role === "user") {
      if (typeof m.content === "string") continue;
      if (!Array.isArray(m.content) || !m.content.length) return false;
      for (const b of m.content) {
        if (!isObj(b)) return false;
        if (b.type === "text" && typeof b.text === "string") continue;
        if (b.type === "image" && isObj(b.source) && b.source.type === "base64" && /^image\/(png|jpeg)$/.test(b.source.media_type) && typeof b.source.data === "string") continue;
        return false;
      }
    } else {
      if (!Array.isArray(m.content) || !m.content.length) return false;
      if (!m.content.every((b) => isObj(b) && ASSISTANT_BLOCKS.has(b.type))) return false;
    }
  }
  return h[h.length - 1].role === "assistant";
}

/** Validate a request; returns null when OK, else a short reason. */
export const DESIGN_PROVIDERS = ["claude", "gemini", "openai", "nvidia"];

export const BLUEPRINT_PROVIDERS = [...DESIGN_PROVIDERS, "groq"];

export function validateDesignPayload(p) {
  if (!isObj(p)) return "body must be an object";
  if (p.mode === "blueprint") {
    if (p.provider !== undefined && !BLUEPRINT_PROVIDERS.includes(p.provider)) return "provider must be claude, gemini, openai, nvidia or groq";
    if (!str(p.brief, DESIGN_LIMITS.brief)) return `brief must be 1–${DESIGN_LIMITS.brief} chars`;
    const pg = p.page;
    if (!isObj(pg) || !Number.isFinite(pg.w) || !Number.isFinite(pg.h) || pg.w < 50 || pg.h < 50 || pg.w > 10000 || pg.h > 10000) return "page needs w and h (50–10000)";
    return null;
  }
  if (p.provider !== undefined && !DESIGN_PROVIDERS.includes(p.provider)) return "provider must be claude, gemini, openai or nvidia";
  if (p.mode === "critique" && !looks(p.provider)) return "critique is Claude / Orion Pro only";
  if (!optStr(p.readout, DESIGN_LIMITS.readout)) return `readout must be ≤ ${DESIGN_LIMITS.readout} chars`;
  if (p.mode === "generate") {
    if (!str(p.brief, DESIGN_LIMITS.brief)) return `brief must be 1–${DESIGN_LIMITS.brief} chars`;
    const pg = p.page;
    if (!isObj(pg) || !Number.isFinite(pg.w) || !Number.isFinite(pg.h) || pg.w < 50 || pg.h < 50 || pg.w > 10000 || pg.h > 10000) return "page needs w and h (50–10000)";
    return null;
  }
  if (p.mode === "edit") {
    if (!str(p.program, DESIGN_LIMITS.program) || !/function\s+build\s*\(/.test(p.program)) return "edit needs the program (with function build)";
    if (!str(p.instruction, DESIGN_LIMITS.instruction)) return `instruction must be 1–${DESIGN_LIMITS.instruction} chars`;
    const pg = p.page;
    if (!isObj(pg) || !Number.isFinite(pg.w) || !Number.isFinite(pg.h) || pg.w < 50 || pg.h < 50 || pg.w > 10000 || pg.h > 10000) return "page needs w and h (50–10000)";
    if (!optStr(p.changes, DESIGN_LIMITS.changes)) return `changes must be ≤ ${DESIGN_LIMITS.changes} chars`;
    if (!optStr(p.selection, DESIGN_LIMITS.selection)) return `selection must be ≤ ${DESIGN_LIMITS.selection} chars`;
    if (p.image !== undefined) {
      if (!looks(p.provider)) return "the canvas image is Claude / Orion Pro only";
      if (!validImage(p.image)) return "image must be png/jpeg base64";
    }
    return null;
  }
  if (p.mode === "repair" || p.mode === "critique") {
    if (!validHistory(p.history)) return "invalid history";
    if (p.mode === "repair") {
      const okIssues = str(p.issues, DESIGN_LIMITS.issues);
      const okError = isObj(p.error) && str(p.error.kind, 40) && str(p.error.message, 2000);
      if (!okIssues && !okError) return "repair needs issues or error";
      return null;
    }
    if (!validImage(p.image)) return "critique needs a png/jpeg image";
    if (!optStr(p.focus, DESIGN_LIMITS.instruction)) return `focus must be ≤ ${DESIGN_LIMITS.instruction} chars`;
    return null;
  }
  return "mode must be generate, blueprint, edit, repair or critique";
}

/** Handle one /api/design request. Never throws. */
export async function handleDesign(payload, { signal } = {}) {
  const bad = validateDesignPayload(payload);
  if (bad) return { status: 422, body: { error: bad, code: "VALIDATION_ERROR" } };
  const provider = payload.provider ?? "claude";
  const hasKey = provider === "claude" ? hasClaudeKey() : provider === "gemini" ? hasGeminiKey() : provider === "nvidia" ? hasNvidiaKey() : provider === "groq" ? hasGroqKey() : hasOpenAIKey();
  if (!hasKey) return { status: 503, body: { error: `Jimoo Studio has no ${provider} key on the server`, code: "NO_CLAUDE" } };
  const cfg = claudeConfig();
  if (provider === "claude" && cfg.dailyBudgetUsd > 0 && claudeSpentToday() >= cfg.dailyBudgetUsd) {
    return { status: 429, body: { error: `daily Claude spend cap of $${cfg.dailyBudgetUsd} reached`, code: "BUDGET" } };
  }

  if (payload.mode === "blueprint") {
    try {
      const pg = payload.page;
      const r = await directBlueprint(provider, {
        brief: payload.brief.trim(),
        page: { w: Math.round(pg.w), h: Math.round(pg.h), name: typeof pg.name === "string" ? pg.name.slice(0, 60) : undefined },
        signal, client: provider === "claude" ? claude() : undefined,
      });
      if (provider === "claude") recordClaudeSpend({ in: r.usage.in, out: r.usage.out, costUsd: r.costUsd });
      return { status: 200, body: { blueprint: r.blueprint, attempts: r.attempts, usage: { in: r.usage.in, out: r.usage.out, costUsd: Math.round(r.costUsd * 1e5) / 1e5 }, model: r.model, provider } };
    } catch (e) {
      if (provider !== "claude" && e?.status === 429) return { status: 429, body: { error: `${provider} is busy (rate limit)`, code: "UPSTREAM" } };
      if (e instanceof Anthropic.APIUserAbortError || e?.name === "AbortError") return { status: 504, body: { error: "design request cancelled or timed out", code: "TIMEOUT" } };
      return { status: 502, body: { error: "creative director call failed", code: "UPSTREAM" } };
    }
  }

  let messages;
  let anchor = null;
  if (payload.mode === "generate") {
    const pg = payload.page;
    const ex = pickExamples(getCorpus(), { brief: payload.brief, presetId: pg.presetId });
    anchor = ex.anchor?.id ?? null;
    messages = [{ role: "user", content: generateTurn({ brief: payload.brief.trim(), page: { w: Math.round(pg.w), h: Math.round(pg.h), name: typeof pg.name === "string" ? pg.name.slice(0, 60) : undefined, presetId: typeof pg.presetId === "string" ? pg.presetId.slice(0, 30) : undefined }, examples: ex, adapt: provider !== "claude" && provider !== "nvidia", original: provider === "nvidia", ...(provider !== "claude" ? { photos: suggestPhotos(getPhotos(), payload.brief), icons: suggestIcons(payload.brief) } : {}) }) }];
  } else if (payload.mode === "edit") {
    const text = editTurn({
      program: payload.program,
      instruction: payload.instruction,
      page: { w: Math.round(payload.page.w), h: Math.round(payload.page.h) },
      changes: payload.changes || "",
      selection: payload.selection || "",
      readout: payload.readout || "",
    });
    messages = [{ role: "user", content: payload.image
      ? [{ type: "text", text: "This is the user's canvas right now:" }, { type: "image", source: { type: "base64", media_type: payload.image.mimeType, data: payload.image.data } }, { type: "text", text }]
      : text }];
  } else if (payload.mode === "repair") {
    const turn = payload.error
      ? repairTurn({ error: { kind: payload.error.kind, message: payload.error.message, line: Number.isInteger(payload.error.line) ? payload.error.line : undefined } })
      : repairTurn({ issues: payload.issues, readout: payload.readout || "" });
    messages = [...payload.history, { role: "user", content: turn }];
  } else {
    messages = [...payload.history, { role: "user", content: [
      { type: "image", source: { type: "base64", media_type: payload.image.mimeType, data: payload.image.data } },
      { type: "text", text: payload.focus
        ? editCritiqueTurn(payload.focus, { readout: payload.readout || "", adapt: provider !== "claude" })
        : critiqueTurn({ readout: payload.readout || "", adapt: provider !== "claude" }) },
    ] }];
  }

  try {
    const r = provider === "claude"
      ? await designCall(claude(), { messages, effort: payload.mode === "generate" ? "high" : "medium", signal })
      : await designCallOther(provider, { system: designSystem(), messages, temperature: payload.mode === "generate" ? 0.4 : 0.2, effort: payload.mode === "repair" || payload.mode === "critique" ? "low" : "medium", signal });
    if (provider === "claude") recordClaudeSpend({ in: r.usage.in, out: r.usage.out, costUsd: r.costUsd });
    const program = extractProgram(r.text);
    const ship = payload.mode === "critique" && isShip(r.text);
    // the user-facing line: the text before the code fence, without the
    // model's working notes (the LAYOUT PLAN of a generate turn)
    const reply = replyOf(r.text) || (ship ? "Looks good." : "Here's a design.");
    return {
      status: 200,
      body: {
        reply, program, ship, truncated: r.truncated,
        history: [...messages, { role: "assistant", content: r.content }],
        usage: { in: r.usage.in, out: r.usage.out, costUsd: Math.round(r.costUsd * 1e5) / 1e5 },
        model: r.model, anchor, provider,
      },
    };
  } catch (e) {
    if (e?.kind === "refusal") return { status: 422, body: { error: "Claude declined this request", code: "REFUSAL" } };
    if (provider !== "claude" && e?.status === 429) return { status: 429, body: { error: `${provider} is busy (rate limit)`, code: "UPSTREAM" } };
    if (e instanceof Anthropic.APIUserAbortError || e?.name === "AbortError") return { status: 504, body: { error: "design request cancelled or timed out", code: "TIMEOUT" } };
    const status = e instanceof Anthropic.APIError && Number.isInteger(e.status) ? e.status : Number.isInteger(e?.status) ? e.status : 0;
    // the client brands vendor names (brandText); a raw "nvidia_timeout" etc. is not shown
    const who = provider === "claude" ? "Claude" : provider === "openai" ? "OpenAI" : provider === "gemini" ? "Gemini" : "NVIDIA";
    return { status: 502, body: { error: `${who} call failed${status ? ` (${status})` : ""}`, code: "UPSTREAM" } };
  }
}
