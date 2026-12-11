import type { CanvasSummary } from "./summary";
import { readComposition, type ComposeSpec } from "../layout/compose";
import { variantsOf, type Variant } from "../layout/variants";
import type { Gradient } from "../canvas/types";
import { buildCanvasSummary } from "./summary";
import { applyAgentActions } from "./actions";
import { repairAllTextContrast } from "./visibility-fix";
import { repairTextOverlaps } from "./layout-repair";
import { useDoc, HISTORY_LIMIT } from "../store/doc";
import { useLibrary } from "../store/library";
import { captureCanvasPreviews, type CanvasPreview, type PreviewView } from "./preview";
import { autoFix, fixPassGate, scoreDesign } from "./critic";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

/** Object refs are stable ids (preferred) or indexes into the round's summary `objects` array.
 *  The client maps them to live ids fresh every round; stale refs drop. */
export type Ref = number | string;

export interface ShadowSpec { color: string; dx: number; dy: number; blur: number }
/** Live repeat (same shape as canvas Repeat; server clamps it). */
export type RepeatSpec = import("../canvas/types").Repeat;

export type CanvasAction =
  | { op: "add"; kind: "rect" | "ellipse" | "line" | "polygon" | "star" | "text"; x: number; y: number; w: number; h: number; fill?: string | Gradient; stroke?: string; strokeWidth?: number; opacity?: number; rotation?: number; rx?: number; text?: string; fontSize?: number; fontFamily?: string; fontWeight?: number; wrapW?: number | null; sides?: number; points?: number; shadow?: ShadowSpec; repeat?: RepeatSpec; curve?: number }
  | { op: "move"; dx: number; dy: number; refs?: Ref[] }
  | { op: "style"; refs: Ref[]; fill?: string | Gradient; stroke?: string; strokeWidth?: number; opacity?: number; text?: string; fontSize?: number; fontFamily?: string; fontWeight?: number; shadow?: ShadowSpec | null; repeat?: RepeatSpec | null; curve?: number; /** style only this substring (span) */ match?: string }
  | { op: "transform"; refs?: Ref[]; x?: number; y?: number; dx?: number; dy?: number; w?: number; h?: number; rotation?: number }
  | { op: "arrange"; refs?: Ref[]; to?: "front" | "back" | "forward" | "backward"; align?: "left" | "centerX" | "right" | "top" | "centerY" | "bottom"; distribute?: "x" | "y" }
  | { op: "align"; mode: "left" | "centerX" | "right" | "top" | "centerY" | "bottom"; refs?: Ref[] }
  | { op: "distribute"; axis: "x" | "y"; refs?: Ref[] }
  | { op: "select"; refs: Ref[] }
  | { op: "duplicateSelection" }
  | { op: "duplicate"; refs: Ref[] }
  | { op: "group"; refs: Ref[] }
  | { op: "ungroup"; refs: Ref[] }
  | { op: "boolean"; mode: "union" | "subtract" | "intersect" | "exclude"; refs: Ref[] }
  /** NestClip: crop refs to a frame's shape — an existing closed shape/text,
   *  or a new frame shape created by this op. fit: fill (cover, default for
   *  images) | fit (contain) | center | none (keep position). */
  | { op: "clip"; refs: Ref[]; frame: Ref | ClipFrameSpec; fit?: "fill" | "fit" | "center" | "none" }
  /** release clipped contents (or every content of a ref'd frame) */
  | { op: "unclip"; refs: Ref[] }
  | { op: "deleteSelection" }
  /** AI clipboard (separate from the user's): explicit refs only */
  | { op: "copy"; refs: Ref[] }
  /** paste the AI clipboard, or the user's ("user") only when the user asked; placement required */
  | { op: "paste"; source?: "ai" | "user"; x?: number; y?: number; dx?: number; dy?: number }
  | { op: "delete"; refs: Ref[] }
  | { op: "setPage"; presetId: string }
  | { op: "band"; x: number; y: number; w: number; h: number; fill?: string | Gradient; opacity?: number }
  | { op: "well"; x: number; y: number; w: number; h: number; fill?: string | Gradient; stroke?: string; strokeWidth?: number; opacity?: number }
  | { op: "headline"; x: number; y: number; w: number; gap?: number; lines: { text: string; fontSize: number; fontFamily?: string; fill?: string | Gradient; fontWeight?: number }[] }
  | { op: "rule"; x: number; y: number; w: number; h?: number; fill?: string | Gradient }
  | { op: "chart"; chartType: "bar" | "pie" | "line"; x: number; y: number; w: number; h: number; data: number[]; labels?: string[]; fill?: string | Gradient }
  /** semantic layout: slots + named layout/palette/type, compiled by src/layout/compose.ts */
  | ({ op: "compose" } & ComposeSpec)
  | { op: "newProject"; title: string; fresh: boolean }
  | { op: "suggestPalette"; colors: string[] }
  /** layout primitive: place items sequentially from (x,y) — the client does
   *  the geometry. Text measures naturally; align = cross-axis alignment. */
  | { op: "stack"; dir: "x" | "y"; x: number; y: number; gap?: number; align?: "start" | "center" | "end"; items: StackItem[] };

export interface ClipFrameSpec {
  kind: "rect" | "ellipse" | "polygon" | "star";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string | Gradient;
  rx?: number;
  sides?: number;
  points?: number;
  rotation?: number;
}

export interface StackItem {
  kind: "rect" | "ellipse" | "line" | "text";
  w?: number;
  h?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  fill?: string | Gradient;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  rotation?: number;
  rx?: number;
  wrapW?: number | null;
  shadow?: ShadowSpec;
}

export interface ProjectPhase {
  i: number;
  n: number;
  label: string;
}

export interface ChatResult {
  reply: string;
  palette?: string[];
  actions?: CanvasAction[];
  /** Unsplash photo search phrase: Jimoo panel shows picks for it inline. */
  assetQuery?: string;
  /** Agentic loop: more rounds to come. Absent/false = done. */
  cont?: boolean;
  phase?: ProjectPhase;
  projectTitle?: string;
  sessionId?: string;
  dropped?: string[];
  /** true = the live provider failed and the offline mock brain answered */
  fallback?: boolean;
  /** machine-readable failure class: timeout | overloaded | bad_json | http | error | no_key */
  errorKind?: string;
  /** human + technical reason, e.g. "timed out after 20s (HTTP 503)" */
  reason?: string;
  /** mock-fallback note shown in the UI; never persisted into server history */
  fallbackNote?: string;
  /** which ladder model actually served this round */
  model?: string;
  /** provider calls spent this round (1 + governed retries) — diagnostics */
  attempts?: number;
  /** which provider served this round ("claude"|"gemini"|"groq"|"nvidia"|"openai") */
  provider?: string;
  /** per-call token usage reported by the provider */
  usage?: { in: number; out: number };
  /** compose builds: free local alternatives (same copy, other layout/palette/type) */
  variants?: Variant[];
}

/** TWO-SHOT: up to two BUILD calls per user message. Round 1 builds blind
 *  from the vector summary; round 2 re-reads the canvas WITH a pixel preview
 *  and fixes/polishes only concrete visible defects (or returns no actions).
 *  Polish beyond that stays an explicit user `continue`. History still
 *  squashes so one Ctrl+Z removes everything the session made. */
export const MAX_ROUNDS = 2;
/** "paste", "what I copied", "from my clipboard" — the only ways to unlock the user clipboard (mirrors server/sight.js) */
export const PASTE_ASK = /\bpaste\b|\bclipboard\b|what i (?:just )?(?:copied|cut)/i;
export const MAX_OPS_PER_PROJECT = 60;

/** Where a recorded history position is NOW. The stack is capped, so entries
 *  shift left as new ones arrive; find the anchor entry (by reference) rather
 *  than trusting the old length. 0 when the anchor itself shifted out. */
export function anchorIndex<T>(marker: T | undefined, recordedLen: number, list: T[]): number | null {
  if (marker === undefined) return Math.min(recordedLen, list.length);
  const at = list.lastIndexOf(marker);
  if (at >= 0) return at + 1;
  // shifted out of a full (capped) stack → everything left is newer; any other
  // miss means the user undid past it mid-turn: the position is unknown, so
  // callers must leave history alone (squashing from 0 wiped all undo steps)
  return list.length >= HISTORY_LIMIT ? 0 : null;
}

/** Pixel preview is expensive (image tokens ride on the same free-tier budget),
 *  so round 1 stays blind — only round 2 (the visual fix pass) and explicit
 *  visual asks bring the JPEG. Review mode always brings the preview; build
 *  mode only when the user asks to look, see, inspect, or critique — or on
 *  the round-2 fix pass over a non-empty canvas. */
function needsCanvasVision(messages: ChatMessage[], mode: "build" | "review" | undefined, canvasCount: number, round = 1): boolean {
  if (mode === "review") return true;
  if (canvasCount === 0) return false;
  if (round >= 2) return true;
  const last = [...messages].reverse().find((message) => message.role === "user")?.text ?? "";
  return /\b(?:look at|take a look|inspect the|critique|criticiz|what do you see|what(?:'s| is) wrong with|how does .{1,40} look|what does .{1,40} look like|visually|visual review)\b/i.test(last);
}

/** Orion 2.0m Pro sees the canvas from round 1: on the paid Claude tier an
 *  image costs about a cent, so an edit of a non-empty canvas sends one even
 *  when needsCanvasVision would stay blind. It travels as OPTIONAL — if the
 *  turn fails over, the server drops it for the token-limited brains.
 *  `choice` is the user's pick; `active` is what the server says auto serves. */
export function wantsOptionalPreview(choice: string | undefined, active: string | null | undefined, canvasCount: number, round: number, required: boolean): boolean {
  if (required || round !== 1 || canvasCount === 0) return false;
  const pick = (choice || "auto").toLowerCase();
  return pick === "claude" || (pick === "auto" && active === "claude");
}

export type Provider = "claude" | "gemini" | "groq" | "nvidia" | "openai" | "mock" | "offline";
/** Live (key-backed) brains, as opposed to the offline/mock states. */
export type LiveProvider = "claude" | "gemini" | "groq" | "nvidia" | "openai";
const LIVE_PROVIDERS: readonly string[] = ["claude", "gemini", "groq", "nvidia", "openai"];
export function isLiveProvider(p: string | null | undefined): p is LiveProvider {
  return typeof p === "string" && LIVE_PROVIDERS.includes(p);
}

let healthCache: { at: number; value: Provider } | null = null;
let healthModel: string | null = null;
/** Unified provider info from /api/health (no secrets). */
export interface ProvidersInfo {
  active: string;
  available: { gemini: boolean; groq: boolean; nvidia?: boolean; openai: boolean; claude?: boolean; mock: boolean };
  cooldownMs?: { gemini?: number; groq?: number; nvidia?: number; openai?: number; claude?: number };
  visionCooldownMs?: { gemini?: number; groq?: number; nvidia?: number; openai?: number; claude?: number };
  gemini: { model: string } | null;
  groq: { model: string } | null;
  nvidia?: { model: string } | null;
  openai: { model: string } | null;
  claude?: { model: string } | null;
  vision?: { gemini: string; groq: string; nvidia?: string; openai: string; claude?: string };
  /** observed (never authoritative) usage per provider; costUsd/budgetUsd are
   *  list-price ESTIMATES for the paid Claude tier */
  budgets?: Record<string, { today?: { requests: number; inputTokens: number; outputTokens: number; costUsd?: number; budgetUsd?: number }; lastLimits?: { remainingTokens?: number | null; limitTokens?: number | null } | null }>;
  /** pooled Gemini models spent for today: model -> ms until reset */
  geminiPool?: Record<string, number>;
}
let healthProviders: ProvidersInfo | null = null;
/** model the backend reports as its active ladder entry (for UI tooltips) */
export function lastHealthModel(): string | null {
  return healthModel;
}
/** ADDITIVE: last-seen provider map (null until first health check). */
export function lastProviders(): ProvidersInfo | null {
  return healthProviders;
}
export function bustHealthCache() {
  healthCache = null;
}
let healthInflight: Promise<Provider> | null = null;
export async function checkHealth(): Promise<Provider> {
  if (healthCache && Date.now() - healthCache.at < 15000) return healthCache.value;
  if (healthInflight) return healthInflight;
  healthInflight = (async () => {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4000);
      const res = await fetch("/api/health", { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) {
        healthCache = { at: Date.now(), value: "offline" };
        return "offline" as Provider;
      }
      const data = await res.json().catch(() => null);
      if (!data || data.ok !== true) {
        healthCache = { at: Date.now(), value: "offline" };
        return "offline" as Provider;
      }
      const v: Provider = isLiveProvider(data.provider) ? data.provider : "mock";
      if (typeof data.model === "string" && data.model) healthModel = data.model;
      if (data.providers && typeof data.providers === "object") healthProviders = data.providers as ProvidersInfo;
      healthCache = { at: Date.now(), value: v };
      return v;
    } catch (e) {
      // AbortError (our 4s timeout) is inconclusive — don't cache as offline
      if ((e as Error)?.name === "AbortError") return healthCache?.value ?? "offline";
      healthCache = { at: Date.now(), value: "offline" };
      return "offline" as Provider;
    } finally {
      healthInflight = null;
    }
  })();
  return healthInflight;
}

/** Fetch the unified provider map (GET /api/provider). */
export async function fetchProviders(): Promise<ProvidersInfo | null> {
  try {
    const res = await fetch("/api/provider");
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true) return null;
    healthProviders = {
      active: typeof data.active === "string" ? data.active : "auto",
      available: data.available ?? { gemini: false, groq: false, openai: false, claude: false, mock: true },
      cooldownMs: data.cooldownMs ?? undefined,
      visionCooldownMs: data.visionCooldownMs ?? undefined,
      gemini: data.gemini ?? null,
      groq: data.groq ?? null,
      nvidia: data.nvidia ?? null,
      openai: data.openai ?? null,
      claude: data.claude ?? null,
      vision: data.vision ?? undefined,
      budgets: data.budgets ?? undefined,
      geminiPool: data.geminiPool ?? undefined,
    };
    return healthProviders;
  } catch {
    return null;
  }
}

/** Persist the server default provider (POST /api/provider). */
export async function setServerProvider(p: "auto" | LiveProvider): Promise<boolean> {
  try {
    const res = await fetch("/api/provider", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: p }),
    });
    if (!res.ok) return false;
    bustHealthCache();
    return true;
  } catch {
    return false;
  }
}

export interface SessionMeta {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
}

export async function listSessions(): Promise<SessionMeta[]> {
  try {
    const res = await fetch("/api/sessions");
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.sessions) ? data.sessions : [];
  } catch {
    return [];
  }
}

export async function createSession(title?: string, docKey?: string, signal?: AbortSignal): Promise<string | null> {
  // runs on the send path before the turn: a hung backend used to hang the
  // turn here, and Stop could not cancel it
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  const forward = () => ctrl.abort();
  signal?.addEventListener("abort", forward, { once: true });
  try {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title || "Untitled project", docKey: docKey || "default" }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return typeof data?.session?.id === "string" ? data.session.id : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
  }
}

/** Compact canvas serializer: whole objects only, never mid-JSON cut.
 *  Prioritizes selected + recent; drops oldest with explicit droppedCount. */
// the server keeps 4000 chars of CANVAS: sending 9000 uploaded ~5 KB a round
// that was parsed and thrown away (a little over, so the server still has a
// choice of which objects to keep)
export function compactCanvas(canvas: CanvasSummary, maxChars = 4500): Record<string, unknown> {
  const raw = JSON.stringify(canvas);
  if (raw.length <= maxChars) return canvas as unknown as Record<string, unknown>;
  const sel = new Set(canvas.selIdx);
  const ranked = [...canvas.objects].sort((a, b) => {
    const sa = sel.has(a.i) ? 0 : 1;
    const sb = sel.has(b.i) ? 0 : 1;
    return sa - sb || b.i - a.i;
  });
  const kept: typeof ranked = [];
  const initialDropped = canvas.droppedCount ?? 0;
  const baseDroppedCount = initialDropped + canvas.objects.length;
  const base = {
    ...canvas,
    objects: [] as typeof ranked,
    truncated: true,
    droppedCount: baseDroppedCount,
  };
  const baseChars = JSON.stringify(base).length;
  let size = 0;
  for (const o of ranked) {
    const s = JSON.stringify(o).length;
    const nextDroppedCount = initialDropped + canvas.objects.length - (kept.length + 1);
    const candidateChars = baseChars + size + s + (kept.length > 0 ? 1 : 0)
      + String(nextDroppedCount).length - String(baseDroppedCount).length;
    if (candidateChars > maxChars) continue;
    kept.push(o);
    size += s;
  }
  kept.sort((a, b) => a.i - b.i);
  return {
    ...canvas,
    objects: kept,
    truncated: true,
    // honesty: earlier stages may already have dropped objects — accumulate,
    // never overwrite, so refs are judged against the true total.
    droppedCount: initialDropped + (canvas.objects.length - kept.length),
  };
}

const randomKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Stable id for one user intent (djb2 of its ingredients): the same message
 *  re-sent into the same thread (Retry, a double click) gets the same
 *  Idempotency-Key and replays the stored answer instead of billing again. */
export function intentKey(parts: unknown[]): string {
  const str = JSON.stringify(parts);
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return `i${(h >>> 0).toString(36)}${str.length.toString(36)}`;
}

/** POST /api/jimoo/chat and stream SSE deltas. Resolves with the final
 *  done payload. Throws with a human message on failure/abort. */
export async function sendChat(
  messages: ChatMessage[],
  canvas: CanvasSummary,
  opts: { signal?: AbortSignal; onDelta?: (d: string) => void; round?: number; loop?: boolean; sessionId?: string | null; timeoutMs?: number; provider?: string; preview?: CanvasPreview; detail?: CanvasPreview; previewOptional?: boolean; mode?: "build" | "review"; fixPass?: boolean; idempotencyKey?: string } = {}
): Promise<ChatResult> {
  // Leave room for a slow provider response plus server-side serialization.
  const timeoutMs = opts.timeoutMs ?? 90000;
  // an already-aborted signal never fires "abort": Stop pressed during the
  // health check / preview capture must not still send (and bill) the turn
  if (opts.signal?.aborted) throw new Error("stopped");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const forward = () => ctrl.abort();
  opts.signal?.addEventListener("abort", forward, { once: true });
  const cleanup = () => {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", forward);
  };
  // One key per intent (the loop passes it): double clicks and Retry replay
  // the stored answer instead of billing a second provider call. A fresh
  // random key per request never matched anything.
  let key = opts.idempotencyKey ?? randomKey();
  const body = JSON.stringify({
        // server accepts ≤40 messages; long threads used to 422 on every send
        // (the server aligns on the newest user turns, so trimming the head is safe)
        messages: messages.slice(-40),
        canvas: compactCanvas(canvas),
        ...(opts.round && opts.round > 1 ? { round: opts.round, loop: true } : {}),
        ...(opts.loop ? { loop: true } : {}),
        ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
        // per-request provider override (server validates)
        ...(opts.provider ? { provider: opts.provider } : {}),
        ...(opts.preview ? { preview: opts.preview } : {}),
        ...(opts.preview && opts.detail ? { detail: opts.detail } : {}),
        ...(opts.preview && opts.previewOptional ? { previewOptional: true } : {}),
        ...(opts.mode ? { mode: opts.mode } : {}),
        ...(opts.fixPass ? { fixPass: true } : {}),
  });
  const post = async (): Promise<Response> => {
    try {
      return await fetch("/api/jimoo/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body,
        signal: ctrl.signal,
      });
    } catch (e) {
      cleanup();
      if ((e as Error).name === "AbortError") {
        throw new Error(opts.signal?.aborted ? "stopped" : "brain timed out — try again");
      }
      throw new Error("backend not running — start it with run.bat");
    }
  };
  let res = await post();
  // the same intent on a changed canvas is a new request, not a conflict
  if (res.status === 422 && opts.idempotencyKey) {
    const data = await res.clone().json().catch(() => null);
    if (data?.code === "IDEMPOTENCY_CONFLICT") {
      key = randomKey();
      res = await post();
    }
  }
  if (res.status === 429) { cleanup(); throw new Error("slow down — 30 requests per minute max"); }
  if (res.status === 413) { cleanup(); throw new Error("canvas too large to send"); }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    cleanup();
    throw new Error(
      data && typeof data.error === "string" ? data.error : `backend error (${res.status})`
    );
  }
  const ctype = res.headers.get("content-type") || "";
  if (!ctype.includes("text/event-stream") || !res.body) {
    const data = (await res.json().catch(() => null)) as ChatResult | null;
    cleanup();
    if (!data || typeof data.reply !== "string") throw new Error("bad backend reply");
    return data;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let reply = "";
  let palette: string[] | undefined;
  let actions: CanvasAction[] | undefined;
  let assetQuery: string | undefined;
  let sessionId: string | undefined;
  let dropped: string[] | undefined;
  let fallback = false;
  let errorKind: string | undefined;
  let reason: string | undefined;
  let fallbackNote: string | undefined;
  let model: string | undefined;
  let providerName: string | undefined;
  let attempts: number | undefined;
  let cont: boolean | undefined;
  let phase: ProjectPhase | undefined;
  let projectTitle: string | undefined;
  const onEv = (ev: Record<string, unknown>) => {
    // progress heartbeats keep the stream alive — nothing to render
    if (typeof ev.progress === "number") return;
    if (typeof ev.delta === "string") {
      reply += ev.delta;
      opts.onDelta?.(ev.delta);
    }
    if (ev.done === true) {
      if (typeof ev.reply === "string" && ev.reply) reply = ev.reply;
      if (Array.isArray(ev.palette)) palette = ev.palette as string[];
      if (Array.isArray(ev.actions)) actions = ev.actions as CanvasAction[];
      if (typeof ev.assetQuery === "string" && ev.assetQuery.trim()) assetQuery = ev.assetQuery.slice(0, 120);
      if (typeof ev.sessionId === "string") sessionId = ev.sessionId;
      if (Array.isArray(ev.dropped)) dropped = ev.dropped as string[];
      if (ev.fallback === true) fallback = true;
      if (typeof ev.errorKind === "string") errorKind = ev.errorKind;
      if (typeof ev.reason === "string") reason = ev.reason;
      if (typeof ev.fallbackNote === "string") fallbackNote = ev.fallbackNote;
      if (typeof ev.model === "string") model = ev.model;
      if (typeof ev.provider === "string") providerName = ev.provider;
      if (typeof ev.attempts === "number" && Number.isFinite(ev.attempts)) attempts = Math.max(1, Math.floor(ev.attempts));
      if (typeof ev.cont === "boolean") cont = ev.cont;
      if (ev.phase && typeof ev.phase === "object") {
        const p = ev.phase as Record<string, unknown>;
        if (typeof p.i === "number" && typeof p.n === "number" && typeof p.label === "string") {
          phase = { i: Math.max(1, Math.min(12, Math.floor(p.i))), n: Math.max(1, Math.min(12, Math.floor(p.n))), label: p.label.slice(0, 60) };
        }
      }
      if (typeof ev.projectTitle === "string" && ev.projectTitle.trim()) projectTitle = ev.projectTitle.slice(0, 80);
    }
  };
  const drain = (chunk: string) => {
    buf += chunk;
    // tolerate \n\n and \r\n\r\n frame separators
    const sep = () => {
      const a = buf.indexOf("\n\n");
      const b = buf.indexOf("\r\n\r\n");
      if (a === -1) return b === -1 ? -1 : { i: b, len: 4 };
      if (b === -1) return { i: a, len: 2 };
      return b < a ? { i: b, len: 4 } : { i: a, len: 2 };
    };
    let s = sep();
    while (typeof s !== "number" && s.i >= 0) {
      const frame = buf.slice(0, s.i);
      buf = buf.slice(s.i + s.len);
      for (const line of frame.split("\n")) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        try {
          onEv(JSON.parse(t.slice(5).trim()));
        } catch {
          // ignore malformed frame
        }
      }
      s = sep();
    }
  };
  try {
    let cancelOnAbort: (() => void) | null = null;
    if (opts.signal) {
      cancelOnAbort = () => {
        try {
          reader.cancel();
        } catch {
          // ignore
        }
      };
      if (opts.signal.aborted) cancelOnAbort();
      else opts.signal.addEventListener("abort", cancelOnAbort, { once: true });
    }
    try {
      for (;;) {
        let read: ReadableStreamReadResult<Uint8Array>;
        try {
          read = await reader.read();
        } catch (e) {
          if ((e as Error)?.name === "AbortError" || opts.signal?.aborted || ctrl.signal.aborted) {
            throw new Error(opts.signal?.aborted ? "stopped" : "brain timed out — try again");
          }
          throw new Error("connection dropped — try again");
        }
        if (read.done) break;
        drain(decoder.decode(read.value, { stream: true }));
        if (opts.signal?.aborted) throw new Error("stopped");
        if (ctrl.signal.aborted) throw new Error("brain timed out — try again");
      }
      drain(decoder.decode());
      if (buf.trim()) {
        // server may close without trailing \n\n and coalesce frames:
        // split on every data: boundary instead of parsing one blob
        const parts = buf.split(/(?=data:)/g);
        for (const part of parts) {
          const t = part.trim();
          if (!t.startsWith("data:")) continue;
          try {
            onEv(JSON.parse(t.slice(5).trim()));
          } catch {
            // ignore trailing garbage
          }
        }
      }
    } finally {
      if (opts.signal && cancelOnAbort) {
        try {
          opts.signal.removeEventListener("abort", cancelOnAbort);
        } catch {
          // ignore
        }
      }
    }
  } finally {
    cleanup();
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
  if (!reply && !actions?.length && !palette?.length) throw new Error("empty backend reply");
  const out: ChatResult = { reply };
  if (palette) out.palette = palette;
  if (actions) out.actions = actions;
  if (assetQuery) out.assetQuery = assetQuery;
  if (sessionId) out.sessionId = sessionId;
  if (dropped) out.dropped = dropped;
  if (fallback) out.fallback = true;
  if (errorKind) out.errorKind = errorKind;
  if (reason) out.reason = reason;
  if (fallbackNote) out.fallbackNote = fallbackNote;
  if (model) out.model = model;
  if (providerName) out.provider = providerName;
  if (attempts) out.attempts = attempts;
  if (cont !== undefined) out.cont = cont;
  if (phase) out.phase = phase;
  if (projectTitle) out.projectTitle = projectTitle;
  return out;
}

export interface LoopHooks {
  signal?: AbortSignal;
  onDelta?: (d: string) => void;
  /** fired after each round is applied (append reply + progress in UI) */
  onRound?: (result: ChatResult, round: number) => void;
  sessionId?: string | null;
  /** per-loop provider override ("gemini"|"groq"|"auto") */
  provider?: string;
  mode?: "build" | "review";
  /** the loop itself replaced the document (newProject fresh): fired right
   *  after newDoc with the new docGen, so the UI adopts it instead of
   *  treating it as the user switching documents */
  onOwnDocChange?: (docGen: number) => void;
}

export interface LoopOutcome {
  rounds: number;
  appliedOps: number;
  done: boolean;
  capped: boolean;
  projectTitle?: string;
  fallbackRounds: number;
  lastError?: string;
  errorKind?: string;
  /** why the vision fix pass did or did not run (critic gate) */
  gate?: string;
  /** Jimoo started a fresh project this turn (its own newDoc, not the user's) */
  replacedCanvas?: boolean;
}

/** TWO-SHOT agent loop: round 1 builds blind from the vector summary;
 *  round 2 (build mode only, when round 1 changed the canvas) re-reads the
 *  canvas WITH a pixel preview and fixes/polishes concrete visible defects.
 *  History squashes at the end so one Ctrl+Z removes everything the session
 *  made — even when stopped early. Further polish is an explicit user
 *  `continue` (a fresh two-shot session with the op log as context). */
export async function runAgentLoop(
  seedMessages: ChatMessage[],
  hooks: LoopHooks = {}
): Promise<LoopOutcome> {
  const history: ChatMessage[] = seedMessages.map((m) => ({ ...m }));
  const projectIds = new Set<string>();
  // the document this turn works on: a user New/Open/template mid-turn must
  // stop the turn, never let later rounds land in the other document
  let ownGen = useDoc.getState().docGen;
  // critic verdict after round 1: decides (and briefs) the vision fix pass
  let gate: ReturnType<typeof fixPassGate> | null = null;
  // one corrective retry when an edit lands NOTHING (all ops rejected/stale)
  let missRetry: string[] | null = null;
  let pastKeep = useDoc.getState().past.length;
  // the history stack is capped (oldest entries shift out), so a recorded
  // LENGTH goes stale on a full stack — anchor on the entry itself instead
  const pastMarker = useDoc.getState().past[pastKeep - 1];
  let appliedOps = 0;
  let rounds = 0;
  let capped = false;
  let projectTitle: string | undefined;
  let replacedCanvas = false;
  let fallbackRounds = 0;
  let lastError: string | undefined;
  let errorKind: string | undefined;
  // Manual Retry in the UI remains the user-driven second chance.
  const HEX6 = /^#[0-9a-f]{6}$/i;
  // Tight grounding check (server regex over-fires on "letter"/"logo").
  const CLAIMS_TEXT = /\btext\b|typograph|wordmark|headline|\bOMI\b|academy/i;
  const hasTextOpActs = (acts: CanvasAction[]): boolean =>
    acts.some((a) => {
      if (!a) return false;
      if (a.op === "headline" || a.op === "compose") return true;
      if (a.op === "add" && a.kind === "text" && typeof a.text === "string" && a.text.trim()) return true;
      if (a.op === "stack" && Array.isArray(a.items)) {
        return a.items.some((it) => it && it.kind === "text" && typeof it.text === "string" && it.text.trim());
      }
      return false;
    });
  // Wipe intent must match how people actually phrase it — "delete
  // everything" failing this test used to resurrect the canvas via rollback.
  const userAskedWipe = (): boolean =>
    /clear|delete all|delete everything|remove all|remove everything|fresh|blank|new doc|wipe|entire canvas|all shapes|all objects|clear it|start over|reset canvas/i.test(
      [...seedMessages].reverse().find((m) => m.role === "user")?.text ?? ""
    );
  // one intent = one key family; each round / retry variant has its own
  const turnKey = intentKey([hooks.sessionId ?? null, hooks.mode ?? "build", history.length, [...history].reverse().find((m) => m.role === "user")?.text ?? ""]);
  // the user's own selection when the turn began: the only thing that earns
  // a close-up image (an AI-made selection sent a second image every fix pass)
  const startSel = new Set(useDoc.getState().selection);
  try {
    while (rounds < MAX_ROUNDS) {
      rounds++;
      // Round 1 builds blind; round 2 is the vision fix pass over round 1's work.
      const summary = buildCanvasSummary();
      // the post-apply summary, reused by the critic gate when nothing
      // changed in between (it was built up to four times a round)
      let postSummary: { at: unknown; summary: CanvasSummary } | null = null;
      if (rounds >= 2 && missRetry) summary.critique = missRetry;
      else if (rounds >= 2 && gate?.critique.length) summary.critique = gate.critique;
      const snapshot = new Map<number, string>(summary.objects.map((o) => [o.i, o.id]));
      const isFixPass = rounds >= 2 && (hooks.mode ?? "build") === "build" && !missRetry;
      let preview: CanvasPreview | undefined;
      let detail: CanvasPreview | undefined;
      // Pixels only when they earn their cost: review mode, explicit visual
      // asks, and the round-2 fix pass. Routine edits read the vector summary
      // (README contract) — an unrequested preview on every edit cost image
      // capture time, routed Gemini to the slower vision model and spent the
      // per-minute budget twice as fast.
      const required = needsCanvasVision(history, hooks.mode, summary.count, rounds);
      const optional = wantsOptionalPreview(hooks.provider, lastProviders()?.active, summary.count, rounds, required);
      if (required || optional) {
        try {
          // set-of-marks: tag the objects the model can ref, so what it sees
          // in pixels maps straight to a valid object.i
          const marks = summary.objects.map((o) => ({ i: o.i, x: Number(o.x), y: Number(o.y), w: Number(o.w), h: Number(o.h), role: typeof o.role === "string" ? o.role : undefined }));
          const views: PreviewView[] = [{ marks }];
          // close-up of the USER's selection: "fix this" is seen in detail
          const st = useDoc.getState();
          const sel = st.objects.filter((o) => startSel.has(o.id));
          if (sel.length > 0) {
            const x0 = Math.min(...sel.map((o) => o.x)), y0 = Math.min(...sel.map((o) => o.y));
            const x1 = Math.max(...sel.map((o) => o.x + o.w)), y1 = Math.max(...sel.map((o) => o.y + o.h));
            const pad = Math.max(16, (x1 - x0 + y1 - y0) * 0.08);
            views.push({ crop: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }, maxEdge: 512 });
          }
          // one render serves both views
          const shots = await captureCanvasPreviews(views, hooks.signal);
          preview = shots[0];
          detail = shots[1];
        } catch {
          // an optional preview that fails to render just stays home
          if (hooks.mode === "review" && required) throw new Error("could not capture the canvas preview; visual review was not sent");
          // fix pass degrades to the object inventory instead of dying
        }
      }
      if (hooks.signal?.aborted || useDoc.getState().docGen !== ownGen) throw new Error("stopped");
      let result: ChatResult;
      try {
        result = await sendChat(history, summary, {
        signal: hooks.signal,
        idempotencyKey: `${turnKey}:r${rounds}${missRetry ? ":retry" : ""}`,
        onDelta: hooks.onDelta,
        round: rounds,
        loop: rounds > 1,
        sessionId: hooks.sessionId ?? undefined,
        ...(hooks.provider ? { provider: hooks.provider } : {}),
        ...(preview ? { preview, ...(detail ? { detail } : {}), ...(optional ? { previewOptional: true } : {}) } : {}),
        ...(hooks.mode ? { mode: hooks.mode } : {}),
        ...(isFixPass ? { fixPass: true } : {}),
        });
      } catch (e) {
        // the optional visual fix pass failing must not turn round 1's
        // finished build into an error (no "Built…" message, no title)
        if (rounds >= 2 && !hooks.signal?.aborted) {
          lastError = e instanceof Error ? e.message : String(e);
          break;
        }
        throw e;
      }
      if (result.fallback) {
        fallbackRounds++;
        if (result.reason) lastError = result.reason;
        if (result.errorKind) errorKind = result.errorKind;
      }
      if (result.errorKind === "quota") {
        errorKind = result.errorKind;
        lastError = result.reason || result.reply;
      }
      if (result.projectTitle) projectTitle = result.projectTitle;
      // the reply arrived after the user switched documents: drop it
      if (useDoc.getState().docGen !== ownGen) throw new Error("stopped");
      let acts = result.actions ?? [];
      const wantsFresh = acts.some((a) => a.op === "newProject" && a.fresh);
      if (wantsFresh && summary.count > 0) {
        // the user's design goes to the library first — never build over it
        // or drop it when that save fails
        if (!useLibrary.getState().stashCanvas()) {
          throw new Error("couldn't save your current design to the library first (storage full or library full) — save it as a .vl file, then ask again");
        }
        useDoc.getState().newDoc();
        ownGen = useDoc.getState().docGen;
        hooks.onOwnDocChange?.(ownGen);
        appliedOps++;
        replacedCanvas = true;
      }
      acts = acts.filter((a) => !!a && typeof a === "object" && a.op !== "newProject");
      // A mock answer guesses from keywords ("remove the shadow" →
      // deleteSelection, "add a button" → a cyan rect). On a canvas that holds
      // work it only talks; a compose patch / palette is as far as it goes.
      if (result.fallback && !replacedCanvas && useDoc.getState().objects.length > 0) {
        acts = acts.filter((a) => a.op === "compose" || a.op === "suggestPalette");
      }
      // enforce op budget with expansion weights: stack→20, headline→6,
      // chart→12 (expands to ~2 objects per datum), select→0 (never applies
      // anything), everything else→1. Prevents one round of 60 stacks → 1200 objects.
      const weight = (a: { op: string; items?: unknown[]; lines?: unknown[]; data?: unknown[] }) =>
        a.op === "stack" && Array.isArray(a.items) ? Math.min(20, a.items.length)
        : a.op === "headline" && Array.isArray(a.lines) ? Math.min(6, a.lines.length)
        : a.op === "chart" && Array.isArray(a.data) ? Math.min(12, a.data.length)
        : a.op === "paste" ? Math.min(20, (((a as { source?: string }).source === "user" ? useDoc.getState().clipboard : useDoc.getState().aiClipboard)?.objects.length ?? 1))
        : a.op === "select" || a.op === "copy" ? 0
        : 1;
      const remaining = MAX_OPS_PER_PROJECT - appliedOps;
      if (remaining <= 0) {
        capped = true;
        break;
      }
      const weighted: typeof acts = [];
      let cost = 0;
      for (const a of acts) {
        const w = weight(a as { op: string; items?: unknown[]; lines?: unknown[] });
        if (cost + w > remaining) break;
        weighted.push(a);
        cost += w;
      }
      acts = weighted;
      // B13: palette applies via the suggestPalette action (single path) —
      // direct-set only when budget-trimming removed the action itself.
      const paletteViaAction = acts.some((a) => !!a && typeof a === "object" && a.op === "suggestPalette");
      const snapshotForRound = new Map<number, string>(snapshot);
      // Deterministic vision (no extra LLM call): snapshot live state so a
      // worse build rolls back instead of becoming the new truth.
      const preIssues = summary.issues?.length ?? 0;
      const preCount = summary.count;
      const liveBefore = useDoc.getState();
      // store objects are immutable: the array IS the snapshot (a JSON round
      // trip copied every image data URL each round)
      const snapObjs = liveBefore.objects;
      // a rollback restores the whole round, not just objects (setPage etc.)
      const pageBefore = { ...liveBefore.page };
      const blueprintBefore = { ...liveBefore.layoutBlueprint };
      const paletteBefore = [...liveBefore.jimooPalette];
      // texts already low-contrast BEFORE this round are the user's choice;
      // the sweep below only repairs what this round broke (or made)
      let preBadText = new Set<string>();
      try {
        const pre = repairAllTextContrast(liveBefore.objects);
        preBadText = new Set(pre.objects.filter((o, k) => o !== liveBefore.objects[k]).map((o) => o.id));
      } catch {
        preBadText = new Set();
      }
      const selBefore = [...liveBefore.selection];
      const pastLenBefore = liveBefore.past.length;
      const pastPageLenBefore = liveBefore.pastPage.length;
      const roundMarker = liveBefore.past[pastLenBefore - 1];
      const roundPageMarker = liveBefore.pastPage[pastPageLenBefore - 1];
      // Executor drop reasons (stale refs, no-op patches) surface in chat
      // alongside the server sanitizer drops — nothing fails silently.
      const execDropped: string[] = [];
      // the user's clipboard is only touched when their latest message asks to paste
      const askedPaste = PASTE_ASK.test([...history].reverse().find((m) => m.role === "user")?.text ?? "");
      const n = applyAgentActions(acts, { strict: false, projectIds, snapshot: snapshotForRound, dropped: execDropped, allowUserPaste: askedPaste });
      if (execDropped.length > 0) {
        result.dropped = [...(result.dropped ?? []), ...execDropped].slice(0, 8);
      }
      if (!paletteViaAction && result.palette && result.palette.length >= 3) {
        const colors = result.palette.filter((c) => typeof c === "string" && HEX6.test(c)).map((c) => c.toLowerCase()).slice(0, 6);
        if (colors.length >= 3) useDoc.getState().setJimooPalette(colors);
      }
      appliedOps += n;
      // Honesty + recovery: actions arrived but NOTHING landed. Never let the
      // model's "I've updated…" stand; retry once with the reasons and the
      // valid ways to target things, then report plainly if it still misses.
      const meaningful = acts.some((a) => !!a && a.op !== "suggestPalette" && a.op !== "select");
      // "landed" = the canvas or page actually changed. n alone lied: a
      // select/suggestPalette beside a rejected style counted as applied, so
      // "Added a shadow" stood next to "Not applied" and the retry never ran.
      const after = useDoc.getState();
      const landed = n > 0 && (after.objects !== liveBefore.objects || after.page !== liveBefore.page);
      if (!landed && meaningful && (result.dropped?.length ?? 0) > 0) {
        const reasons = (result.dropped ?? []).slice(0, 3).join("; ");
        if (rounds === 1 && !missRetry && !hooks.signal?.aborted) {
          missRetry = [
            `Your previous attempt changed nothing: ${reasons}.`,
            "Target things with: a compose patch (CANVAS.composition), role refs (title, subtitle, kicker, cta, badge, items, contact, footer, background), g:<id> group refs, or ids from CANVAS.objects. One word inside a text: style with match.",
          ];
          history.push({ role: "assistant", text: `(That attempt changed nothing: ${reasons})` });
          continue;
        }
        result.reply = `I couldn't apply that: ${reasons}. Try naming the element (headline, button, badge…) or select it first.`;
      }
      // Repair-before-judgment: recolor text stranded by this batch against
      // the FINAL canvas (a style-flipped background bypasses fresh-object
      // repair). Without this, light-style rounds get vetoed instead of fixed.
      // n counts palette-only ops too: repairs (and their history-less writes)
      // run only when this round really changed the objects
      const objectsChanged = useDoc.getState().objects !== liveBefore.objects;
      if (n > 0 && objectsChanged) {
        try {
          const cur = useDoc.getState().objects;
          const sweepable = new Set(cur.filter((o) => projectIds.has(o.id) || !preBadText.has(o.id)).map((o) => o.id));
          const swept = repairAllTextContrast(cur, sweepable);
          if (swept.fixed > 0) useDoc.setState({ objects: swept.objects, dirty: true, future: [], futurePage: [] });
        } catch {
          // repair never breaks the batch
        }
      }
      // Repair-before-judgment, part 2: deterministic text de-overlap with
      // measured heights. Runs BEFORE the post summary so fixed layouts
      // pass instead of rolling back (quota-burning veto loops).
      if (n > 0 && objectsChanged) {
        try {
          const r = repairTextOverlaps(projectIds);
          if (r.fixed > 0) {
            useDoc.setState({ dirty: true, future: [], futurePage: [] });
          }
        } catch {
          // repair never breaks the batch
        }
      }
      // Repair-before-judgment, part 3 (critic auto-fix): zero-quota margin
      // and near-miss alignment nudges, limited to objects this session made.
      if (n > 0 && objectsChanged) {
        try {
          const cur = useDoc.getState();
          const fix = autoFix(cur.objects, cur.page, projectIds);
          if (fix.fixed.length > 0) useDoc.setState({ objects: fix.objects, dirty: true, future: [], futurePage: [] });
        } catch {
          // repair never breaks the batch
        }
      }
      // Roll back when clearly worse — but never on fresh canvases (nothing
      // to restore) or explicit wipes.
      if (n > 0 && preCount > 0 && snapObjs) {
        const post = buildCanvasSummary();
        postSummary = { at: useDoc.getState().objects, summary: post };
        const postIssues = post.issues?.length ?? 0;
        // Lie detection, not movement detection: the penalty targets replies
        // that promise typography while the canvas ends up with NO text at
        // all (the missing-wordmark bug). A moves/styles-only polish of
        // existing text naturally mentions text — that is legitimate work,
        // and rolling it back throws away real fixes.
        const postHasText = post.objects.some((o) => o.kind === "text");
        let penalty = 0;
        if (CLAIMS_TEXT.test(result.reply) && !hasTextOpActs(acts) && !postHasText) penalty += 3;
        const wiped = post.count === 0;
        const gutted = post.count < preCount - 3;
        // Fewer objects is a legit rebuild (delete + rebuild complete is an
        // authorized pattern) — veto it only when the layout ALSO got worse.
        // Plain count loss with no new issues is accepted (single undo restores).
        const worse = postIssues + penalty > preIssues + (gutted ? 0 : 2);
        if (wiped || worse) {
          if (!userAskedWipe() && !replacedCanvas) {
            useDoc.setState((s) => {
              const at = anchorIndex(roundMarker, pastLenBefore, s.past);
              const atPage = anchorIndex(roundPageMarker, pastPageLenBefore, s.pastPage);
              return {
                objects: snapObjs,
                page: pageBefore,
                layoutBlueprint: blueprintBefore,
                jimooPalette: paletteBefore,
                selection: selBefore.filter((id) => (snapObjs as { id: string }[]).some((o) => o.id === id)),
                ...(at !== null && atPage !== null ? { past: s.past.slice(0, at), pastPage: s.pastPage.slice(0, atPage) } : {}),
                future: [],
                futurePage: [],
                dirty: true,
              };
            });
            appliedOps -= n;
            // Name the blockers so the user (and the next brain round, which
            // receives them via the issues line) knows what to fix — never a
            // bare "say continue" loop with no explanation.
            const why = (post.issues ?? [])
              .slice(0, 3)
              .map((r) => r.note)
              .filter((t) => typeof t === "string" && t)
              .join(" · ");
            // Penalty (reply promised text, no text op) fires the rollback
            // with identical issue counts — name it, not "0 vs 0 worse".
            // Gutted-rebuilds only roll back when issues worsened too.
            const cause = wiped
              ? "the build emptied the canvas"
              : penalty > 0
                ? "the reply promised typography but no text op landed"
                : gutted
                  ? `the rebuild lost objects (${preCount} → ${post.count}) while layout worsened`
                  : `layout got worse (${postIssues} issues vs ${preIssues} before)`;
            // History honesty: the next round reads this history — push the
            // ROLLBACK outcome, not the model's premature "Done". Otherwise
            // the next round believes the build landed and compounds the
            // failure (the doom loop). The attempted reply is kept
            // parenthetically so the attempt itself isn't forgotten.
            const rollbackReply =
              `Build checked itself and rolled back — ${cause}; canvas restored.` +
              (why ? ` Blockers: ${why}.` : "") +
              ` Say continue and I'll fix these specifically.`;
            history.push({
              role: "assistant",
              text: `${rollbackReply} (My previous reply claimed: "${result.reply.slice(0, 200)}")`,
            });
            hooks.onRound?.(
              {
                reply: rollbackReply,
                ...(result.dropped?.length ? { dropped: result.dropped } : {}),
              },
              rounds
            );
            break;
          }
        }
      }
      history.push({ role: "assistant", text: result.reply });
      // Variations (Pillar F): a compose build offers free local alternates.
      const composed = [...acts].reverse().find((a) => a && a.op === "compose") as ({ op: "compose" } & ComposeSpec) | undefined;
      if (composed && n > 0) {
        try {
          // from the LIVE merged recipe: a title-less patch alone compiles to
          // nothing (empty strip) and its missing layout read as layouts[0]
          const live = readComposition(useDoc.getState().objects);
          if (live) result.variants = variantsOf(live, useDoc.getState().page);
        } catch {
          // variants are a bonus, never a failure
        }
      }
      // Two phases in the timeline: Build → Visual check.
      result.phase = {
        i: rounds,
        n: 2,
        label: rounds >= 2 ? "Visual check" : (result.phase?.label || "Build"),
      };
      hooks.onRound?.(result, rounds);
      // SINGLE-SHOT: the single round always ends the loop (polish is an
      // explicit user `continue` = fresh single build). cont is informational.
      if (appliedOps >= MAX_OPS_PER_PROJECT) {
        capped = true;
        hooks.onRound?.(
          { reply: "Built the core (60-op cap) — say continue for polish." },
          rounds
        );
      }
      // Round 2 is the vision fix pass over round 1's work: only when round 1
      // actually changed the canvas (palette-only replies need no pixels),
      // never in explicit review mode, never when stopped or capped.
      if (rounds === 1 && (hooks.mode ?? "build") === "build" && !capped && !hooks.signal?.aborted) {
        const touchedCanvas = acts.some(
          (a) => !!a && typeof a === "object" && a.op !== "suggestPalette" && a.op !== "select"
        );
        // Edits of an existing design only earn the second call when the edit
        // itself introduced problems: judging the user's own art after every
        // small change doubled edit latency for nothing.
        const after = postSummary && postSummary.at === useDoc.getState().objects ? postSummary.summary : buildCanvasSummary();
        const editAddedIssues = preCount === 0 || (after.issues?.length ?? 0) > preIssues;
        if (n > 0 && touchedCanvas && after.count > 0 && editAddedIssues) {
          // Critic gate: the vision fix pass costs a provider call, so it runs
          // only when the local critic still sees problems the model must fix
          // (low score, missing brief facts, emptiness, collisions).
          try {
            const cur = useDoc.getState();
            const lastUser = [...history].reverse().find((m) => m.role === "user")?.text ?? "";
            const composed = cur.objects.some((o) => o.name.startsWith("compose:"));
            gate = fixPassGate(scoreDesign(cur.objects, cur.page, { brief: lastUser }), undefined, { composed });
          } catch {
            gate = { run: true, reason: "critic unavailable", critique: [] };
          }
          if (gate.run) continue;
        }
      }
      break;
    }
    return { rounds, appliedOps, done: true, capped, projectTitle, fallbackRounds, lastError, errorKind, replacedCanvas, ...(gate ? { gate: gate.reason } : {}) };
  } finally {
    if (appliedOps > 0) {
      const at = anchorIndex(pastMarker, pastKeep, useDoc.getState().past);
      if (at !== null) useDoc.getState().squashProjectHistory(at);
    }
  }
}
