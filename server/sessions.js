// Session store: per-project AI threads persisted on disk.
// Default: server/.data/sessions.json (JSON file, no deps). Each session:
// { id, title, docKey, brief, messages[], memory{facts[]}, palette, opLog[], snapshot, createdAt, updatedAt }
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.JIMOO_DATA_DIR || path.join(here, ".data");
const FILE = path.join(DATA_DIR, "sessions.json");

const MAX_MESSAGES = 40;
const MAX_OPLOG = 200;
const MAX_FACTS = 16;
// AUDIT FIX (P1): sessions.json hit 126KB because every turn re-read and
// re-wrote the whole store (sync fs on the request path) and opLogs/messages
// grew per project. Cap the serialized store; prune oldest-updated sessions.
const MAX_FILE_BYTES = 96 * 1024;
const MAX_SESSIONS = 60;

function pruneSessions(all) {
  const ids = Object.keys(all).filter((id) => id && !isUnsafeKey(id));
  const small = Buffer.byteLength(JSON.stringify(all)) <= MAX_FILE_BYTES;
  if (small && ids.length <= MAX_SESSIONS) return all;
  // first squeeze per-session fat, oldest threads lose the most history
  const byAge = [...ids].sort((a, b) => {
    const ta = Date.parse(all[a] && all[a].updatedAt) || 0;
    const tb = Date.parse(all[b] && all[b].updatedAt) || 0;
    return ta - tb;
  });
  const out = {};
  let bytes = 2;
  // newest first; at most MAX_SESSIONS survive. A session that doesn't fit
  // the remaining budget is skipped (not a full stop): one oversized thread
  // must never evict every older project's history.
  for (let i = byAge.length - 1; i >= 0 && Object.keys(out).length < MAX_SESSIONS; i--) {
    const id = byAge[i];
    const s = all[id];
    if (!s || typeof s !== "object") continue;
    const trimmed = i < byAge.length - 20
      ? { ...s, messages: Array.isArray(s.messages) ? s.messages.slice(-12) : [], opLog: Array.isArray(s.opLog) ? s.opLog.slice(-40) : [] }
      : s;
    const size = Buffer.byteLength(JSON.stringify({ [id]: trimmed }));
    if (bytes + size > MAX_FILE_BYTES) continue;
    out[id] = trimmed;
    bytes += size;
  }
  return out;
}

function ensureDir() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

/** The store lives in memory after the first read; the file is the durable
 *  copy, written behind a short debounce. Every round used to read + parse
 *  the whole file ~4 times and write it twice (with fsync) on the request path. */
let CACHE = null;
let flushTimer = null;
let dirty = false;

function readAll() {
  if (!CACHE) CACHE = readDisk();
  return CACHE;
}

function readDisk() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = fs.readFileSync(FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (e) {
      if (e && e.code === "ENOENT") return {};
      // possible torn read from concurrent writer — retry once before quarantine
      if (attempt === 0) continue;
      try {
        if (fs.existsSync(FILE)) {
          fs.renameSync(FILE, `${FILE}.corrupt-${Date.now()}`);
        }
      } catch {
        // ignore
      }
    }
  }
  return {};
}

const FLUSH_DELAY_MS = 250;

function writeAll(all) {
  // the count cap applies at once (cheap); the byte cap at flush time
  CACHE = Object.keys(all).length > MAX_SESSIONS ? pruneSessions(all) : all;
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      flushSessions();
    } catch (e) {
      console.error(`[gimoo] session flush failed: ${e.message}`);
    }
  }, FLUSH_DELAY_MS);
  flushTimer.unref?.();
}

/** Write the store to disk now (atomic: temp file + rename). Bounded so the
 *  one-time parse at boot stays cheap; pruning only when over budget. */
export function flushSessions() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!dirty || !CACHE) return false;
  ensureDir();
  const bounded = pruneSessions(CACHE);
  CACHE = bounded;
  const tmp = `${FILE}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(bounded));
    try {
      const fd = fs.openSync(tmp, "r");
      try {
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      // fsync best-effort
    }
    fs.renameSync(tmp, FILE);
  } catch (e) {
    // a rename refused by a scanner (EPERM on Windows) used to leak the temp
    // file; the store stays dirty and the next flush retries
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    throw e;
  }
  dirty = false;
  return true;
}

// the debounce must not lose the last round on shutdown
process.on("exit", () => { try { flushSessions(); } catch { /* best effort */ } });
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    try { flushSessions(); } catch { /* best effort */ }
    process.exit(0);
  });
}

function isUnsafeKey(k) {
  return k === "__proto__" || k === "constructor" || k === "prototype";
}

/** Session ids index a plain object: never let "__proto__"/"constructor" or an
 *  inherited key resolve to Object.prototype (writes would pollute every object). */
function validId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !isUnsafeKey(id);
}
function own(all, id) {
  return validId(id) && Object.hasOwn(all, id) ? all[id] : null;
}

const OPLOG_OPS = new Set(["add", "align", "arrange", "band", "boolean", "chart", "clip", "compose", "copy", "delete", "deleteSelection", "distribute", "duplicate", "duplicateSelection", "group", "headline", "move", "newProject", "paste", "rule", "select", "setPage", "stack", "style", "suggestPalette", "transform", "unclip", "ungroup", "well"]);
/** opLog entries feed prompt digests: keep only small, well-shaped records. */
function cleanOpLogEntry(a) {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.op !== "string") return null;
  const op = a.op.slice(0, 24);
  const out = { op: OPLOG_OPS.has(op) ? op : "other" };
  if (typeof a.presetId === "string") out.presetId = a.presetId.slice(0, 40);
  if (typeof a.kind === "string") out.kind = a.kind.slice(0, 20);
  if (typeof a.text === "string") out.text = a.text.slice(0, 80);
  if (typeof a.title === "string") out.title = a.title.slice(0, 80);
  if (Array.isArray(a.colors)) out.colors = a.colors.filter((c) => typeof c === "string").slice(0, 8).map((c) => c.slice(0, 16));
  return out;
}

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function cleanMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (!m || typeof m !== "object") continue;
    if (m.role !== "user" && m.role !== "assistant") continue;
    if (typeof m.text !== "string" || !m.text.trim()) continue;
    out.push({ role: m.role, text: m.text.slice(0, 4000) });
  }
  return out.slice(-MAX_MESSAGES);
}

/** Distill (not shred): when history exceeds 24, the oldest messages collapse
 *  into durable one-line memory facts that are injected into EVERY future
 *  prompt — instead of the old 600-char pipe-joined blob that lost everything. */
function distillOldMessages(s, messages) {
  if (messages.length <= 24) {
    s.messages = messages;
    return;
  }
  const drop = messages.length - 24;
  const dropped = messages.slice(0, drop);
  const mem = s.memory && Array.isArray(s.memory.facts) ? [...s.memory.facts] : [];
  for (const m of dropped) {
    const line = `${m.role === "user" ? "user" : "jimoo"}: ${m.text.slice(0, 140)}`;
    const probe = line.slice(0, 60);
    if (!mem.some((f) => f.includes(probe))) mem.push(line);
  }
  s.memory = { facts: mem.slice(-MAX_FACTS) };
  s.messages = messages.slice(drop);
}

export function createSession({ title, docKey, brief } = {}) {
  const all = readAll();
  const now = new Date().toISOString();
  let cleanBrief = null;
  if (brief && typeof brief === "object" && !Array.isArray(brief)) {
    cleanBrief = {};
    for (const [k, v] of Object.entries(brief).slice(0, 20)) {
      if (isUnsafeKey(k)) continue;
      if (typeof k !== "string" || k.length === 0 || k.length > 30) continue;
      if (typeof v !== "string" || v.length > 200) continue;
      cleanBrief[k] = v;
    }
  }
  const s = {
    id: uid(),
    title: typeof title === "string" && title.trim() ? title.trim().slice(0, 80) : "Untitled project",
    docKey: typeof docKey === "string" ? docKey.slice(0, 64) : "default",
    brief: cleanBrief,
    messages: [],
    memory: { facts: [] },
    palette: [],
    opLog: [],
    snapshot: null,
    createdAt: now,
    updatedAt: now,
  };
  all[s.id] = s;
  writeAll(all);
  return s;
}

export function getSession(id) {
  if (!validId(id)) return null;
  return own(readAll(), id);
}

export function listSessions(docKey) {
  const all = readAll();
  const arr = Object.values(all).filter((s) => s && typeof s === "object");
  const filtered = docKey ? arr.filter((s) => s && s.docKey === docKey) : arr;
  filtered.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return filtered.map((s) => ({
    id: s.id,
    title: s.title,
    docKey: s.docKey,
    updatedAt: s.updatedAt,
    messageCount: Array.isArray(s.messages) ? s.messages.length : 0,
  }));
}

export function appendMessages(id, messages) {
  const all = readAll();
  const s = own(all, id);
  if (!s) return null;
  if (!Array.isArray(messages) || messages.length === 0) return s; // nothing to persist
  distillOldMessages(s, cleanMessages([...(Array.isArray(s.messages) ? s.messages : []), ...(Array.isArray(messages) ? messages : [])]));
  s.updatedAt = new Date().toISOString();
  writeAll(all);
  return s;
}

/** Single read-modify-write for assistant reply + metadata (avoids lost-update race). */
export function appendAndPatch(id, messages, patch = {}) {
  const all = readAll();
  const s = own(all, id);
  if (!s) return null;
  if (Array.isArray(messages) && messages.length > 0) {
    distillOldMessages(s, cleanMessages([...(Array.isArray(s.messages) ? s.messages : []), ...messages]));
  }
  applyPatch(s, patch);
  s.updatedAt = new Date().toISOString();
  writeAll(all);
  return s;
}

function applyPatch(s, patch) {
  if (!patch || typeof patch !== "object") return;
  if (typeof patch.title === "string" && patch.title.trim()) s.title = patch.title.trim().slice(0, 80);
  if (patch.brief && typeof patch.brief === "object") {
    const clean = {};
    for (const [k, v] of Object.entries(patch.brief)) {
      if (isUnsafeKey(k)) continue;
      if (typeof k !== "string" || k.length === 0 || k.length > 30) continue;
      if (typeof v !== "string" || v.length > 200) continue;
      clean[k] = v;
    }
    s.brief = { ...((s.brief && typeof s.brief === "object") ? s.brief : {}), ...clean };
  }
  if (Array.isArray(patch.memoryAdd)) {
    const facts = s.memory && Array.isArray(s.memory.facts) ? [...s.memory.facts] : [];
    for (const f of patch.memoryAdd) {
      if (typeof f === "string" && f.trim() && !facts.includes(f.trim().slice(0, 200))) {
        facts.push(f.trim().slice(0, 200));
      }
    }
    s.memory = { facts: facts.slice(-MAX_FACTS) };
  }
  if (Array.isArray(patch.palette)) {
    s.palette = patch.palette.filter((c) => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c)).slice(0, 6);
  }
  if (Array.isArray(patch.opLogAdd) && patch.opLogAdd.length > 0) {
    const add = patch.opLogAdd.slice(0, 40).map(cleanOpLogEntry).filter(Boolean);
    s.opLog = [...(Array.isArray(s.opLog) ? s.opLog : []), ...add].slice(-MAX_OPLOG);
  }
  // snapshot is a tiny canvas marker ({count, at}), never arbitrary payload
  if (patch.snapshot === null) s.snapshot = null;
  else if (patch.snapshot && typeof patch.snapshot === "object") {
    const count = Number.isFinite(patch.snapshot.count) ? patch.snapshot.count : null;
    const at = typeof patch.snapshot.at === "string" ? patch.snapshot.at.slice(0, 40) : null;
    s.snapshot = { count, at };
  }
}

export function patchSession(id, patch) {
  const all = readAll();
  const s = own(all, id);
  if (!s) return null;
  applyPatch(s, patch);
  s.updatedAt = new Date().toISOString();
  writeAll(all);
  return s;
}

/** Human-readable digest of what was actually built this project (for prompts). */
export function opLogDigest(id, max = 12) {
  const s = getSession(id);
  if (!s || !Array.isArray(s.opLog) || s.opLog.length === 0) return "";
  return s.opLog
    .slice(-max)
    .map((a) => {
      // stored data is untrusted (older files, hand edits): never throw here
      if (!a || typeof a !== "object") return "";
      if (a.op === "setPage") return `page ${a.presetId}`;
      if (a.op === "add") {
        const label = a.kind === "text" ? `text "${String(a.text ?? "").slice(0, 40)}"` : a.kind;
        return `+ ${label}`;
      }
      if (a.op === "suggestPalette") return `palette ${Array.isArray(a.colors) ? a.colors.join(" ") : ""}`;
      if (a.op === "newProject") return `project "${a.title}"`;
      return typeof a.op === "string" ? a.op : "";
    })
    .filter(Boolean)
    .join("; ")
    .slice(0, 800);
}
