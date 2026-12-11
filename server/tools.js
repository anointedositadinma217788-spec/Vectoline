// ============================================================================
// tools.js — the TOOL CONTRACT (engine side, not pipeline).
//
// Server-side result/action sanitizer. The provider-neutral design prompt
// lives in design-system.js; sanitizers below enforce its action contract.
// ============================================================================

import { VECTORLINE_SYSTEM } from "./design-system.js";

export const PALETTES = {
  dusk: ["#2b2d5c", "#7c3aed", "#e0653a", "#eab308", "#f4f4f4"],
  paper: ["#ffffff", "#111214", "#00f0ff", "#7c3aed", "#9a9da3"],
  mono: ["#111214", "#5c5f66", "#9a9da3", "#f4f4f4", "#00f0ff"],
  fresh: ["#00f0ff", "#22c55e", "#eab308", "#f4f4f4", "#111214"],
};

export const SYSTEM = VECTORLINE_SYSTEM;

const MAX_ACTIONS = 32;

const PRESETS = new Set([
  "a3", "a4", "a5", "letter", "flyer", "bizcard", "poster", "sq",
  "portrait", "story", "yt", "xhead", "fbcover", "link", "hd", "logo",
]);

// B8: the ONLY typefaces the renderer knows (mirrors FONTS in
// src/canvas/text.ts). Invalid optional font choices fall back to the
// renderer default so a typo cannot invalidate otherwise useful artwork.
const FONT_KEYS = new Set([
  "Space Grotesk", "Inter", "Playfair Display", "Bebas Neue",
  "Oswald", "Merriweather", "Lobster", "JetBrains Mono",
]);

export function sanitizeResult(raw) {
  const out = { reply: "I couldn't shape that into a safe reply — try rephrasing." };
  if (!raw || typeof raw !== "object") return out;
  if (typeof raw.reply === "string" && raw.reply.trim()) {
    out.reply = raw.reply.trim().slice(0, 600);
  }
  if (typeof raw.projectTitle === "string" && raw.projectTitle.trim()) {
    out.projectTitle = raw.projectTitle.trim().slice(0, 80);
  }
  if (typeof raw.assetQuery === "string" && raw.assetQuery.trim()) {
    const query = raw.assetQuery
      .split("")
      .map((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch)
      .join("")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (query.length >= 2) out.assetQuery = query;
  }
  if (typeof raw.cont === "boolean") out.cont = raw.cont;
  if (raw.phase && typeof raw.phase === "object") {
    const p = raw.phase;
    if (Number.isInteger(p.i) && Number.isInteger(p.n) && typeof p.label === "string") {
      out.phase = { i: Math.max(1, p.i), n: Math.max(1, Math.min(12, p.n)), label: p.label.slice(0, 60) };
    }
  }
  // durable project facts (goal, audience, copy, must-keep info) — persisted
  // server-side into the session brief and injected into every future round
  if (raw.brief && typeof raw.brief === "object" && !Array.isArray(raw.brief)) {
    const b = {};
    for (const [k, v] of Object.entries(raw.brief)) {
      if (typeof k !== "string" || !k.trim()) continue;
      if (typeof v === "string" && v.trim()) b[k.trim().slice(0, 30)] = v.trim().slice(0, 200);
    }
    if (Object.keys(b).length > 0) out.brief = b;
  }
  if (Array.isArray(raw.palette)) {
    const pal = raw.palette
      .map(paintHex)
      .filter(Boolean)
      .slice(0, 6);
    if (pal.length >= 3) {
      out.palette = pal;
      out.actions = [{ op: "suggestPalette", colors: pal }];
    }
  }
  if (Array.isArray(raw.actions)) {
    const acts = [];
    const dropped = [];
    const seededPalette = Array.isArray(out.actions) && out.actions.length === 1 && out.actions[0].op === "suggestPalette"
      ? out.actions[0].colors.join("|")
      : null;
    for (const a of raw.actions.slice(0, MAX_ACTIONS)) {
      const ok = sanitizeAction(a);
      if (ok) {
        if (ok.op === "suggestPalette" && seededPalette && ok.colors.join("|") === seededPalette) continue;
        acts.push(ok);
      }
      else if (a && typeof a.op === "string") dropped.push(rejectReason(a));
    }
    if (acts.length > 0) {
      out.actions = out.actions ? [...out.actions, ...acts].slice(0, MAX_ACTIONS) : acts;
      const palAct = out.actions.find((a) => a.op === "suggestPalette");
      if (palAct && !out.palette) out.palette = palAct.colors;
    } else if (out.actions && out.actions.length === 0) {
      delete out.actions;
    }
    if (dropped.length > 0) out.dropped = dropped.slice(0, 8);
  }
  // actions with no reply text still did the work: don't show it as a failure
  if (out.actions && !(typeof raw.reply === "string" && raw.reply.trim())) out.reply = "Done — I updated the canvas.";
  return out;
}

function num(v, lo, hi) {
  return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
}

function refs(v) {
  if (!Array.isArray(v)) return undefined;
  const r = v
    .filter(
      (i) =>
        (Number.isInteger(i) && i >= 0) ||
        (typeof i === "string" && i.length > 0 && i.length <= 128)
    )
    .slice(0, 100);
  return r.length > 0 ? r : undefined;
}

/** Canonical gradient fill or null. Wire shape: { stops: [[offset, hex]...]
 *  or [{offset, color}...] (2-5 stops), angle? 0-360. Mirrors the client-side
 *  validator in src/canvas/types.ts (boundary validation, not shared code —
 *  server is dependency-free JS). */
/** Stop offset 0–1; 1–100 (a percent habit) scales down; else null. */
function stopOffset(v) {
  if (typeof v === "string" && /^\s*\d+(\.\d+)?\s*%\s*$/.test(v)) v = parseFloat(v) / 100;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) return null;
  return v > 1 ? v / 100 : v;
}

export function sanitizeGradientFill(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  if (!Array.isArray(v.stops) || v.stops.length < 2 || v.stops.length > 5) return null;
  const stops = [];
  for (const s of v.stops) {
    if (Array.isArray(s)) {
      const off = stopOffset(s[0]), color = paintHex(s[1]);
      if (s.length !== 2 || off === null || !color) return null;
      stops.push({ offset: off, color });
    } else if (s && typeof s === "object") {
      const off = stopOffset(s.offset), color = paintHex(s.color);
      if (off === null || !color) return null;
      stops.push({ offset: off, color });
    } else {
      return null;
    }
  }
  stops.sort((a, b) => a.offset - b.offset);
  const out = { stops };
  if (typeof v.angle === "number" && Number.isFinite(v.angle)) {
    out.angle = ((v.angle % 360) + 360) % 360;
  }
  return out;
}

/** Shadow used when the model just asks for "a shadow" (true / {}). */
const DEFAULT_SHADOW = { color: "#000000", dx: 0, dy: 6, blur: 12, opacity: 0.35 };
const SHADOW_NAMES = {
  black: "#000000", white: "#ffffff", gray: "#808080", grey: "#808080",
  red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500",
  purple: "#800080", pink: "#ffc0cb", navy: "#000080", teal: "#008080", cyan: "#00ffff",
  magenta: "#ff00ff", brown: "#a52a2a", gold: "#ffd700", silver: "#c0c0c0", maroon: "#800000",
  olive: "#808000", lime: "#00ff00", indigo: "#4b0082", violet: "#ee82ee", beige: "#f5f5dc",
  coral: "#ff7f50", crimson: "#dc143c", ivory: "#fffff0", tan: "#d2b48c",
};

/** Any colour a model writes → lowercase #rrggbb, or null. The same reader
 *  as shadows: #rgb, #rrggbbaa, rgb()/rgba() and names used to be rejected
 *  as "not #rrggbb", which dropped a lone-fill style op or its colour. */
function paintHex(v) {
  return shadowColor(v)?.hex ?? null;
}

/** Opacity as a model writes it → 0–100 integer, or undefined. 0–1 is a
 *  fraction (CSS habit: 0.5 used to become 1% and the object vanished),
 *  "50%" is a percent, over-range clamps. */
function paintOpacity(v) {
  if (typeof v === "string" && /^\s*\d+(\.\d+)?\s*%\s*$/.test(v)) v = parseFloat(v);
  else if (typeof v === "string" && /^\s*\d*\.?\d+\s*$/.test(v)) v = parseFloat(v);
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return undefined;
  return Math.round(Math.min(100, v <= 1 ? v * 100 : v));
}

/** Opacity for an op: the explicit field, else a translucent fill colour's
 *  alpha (rgba(…, .5) / #rrggbb80 keep their see-through look). */
function opOpacity(op, fill) {
  const o = paintOpacity(op);
  if (o !== undefined) return o;
  const a = shadowColor(fill)?.alpha;
  return a !== undefined && a < 1 ? Math.round(Math.max(0, a) * 100) : undefined;
}

/** Stroke colour: a colour, "none" or "transparent" (lowercase), or null. */
function paintStroke(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s === "none" || s === "transparent") return s;
  return paintHex(s);
}

/** Any CSS-ish colour a model writes → { hex, alpha }; null when unreadable.
 *  #rgb #rgba #rrggbb #rrggbbaa rgb() rgba() and a few names. */
function shadowColor(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (SHADOW_NAMES[s]) return { hex: SHADOW_NAMES[s], alpha: undefined };
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    return { hex: `#${h.slice(0, 6)}`, alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : undefined };
  }
  m = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const ch = (t) => Math.max(0, Math.min(255, Math.round(t.endsWith("%") ? parseFloat(t) * 2.55 : parseFloat(t))));
    const hex = `#${[m[1], m[2], m[3]].map((t) => ch(t).toString(16).padStart(2, "0")).join("")}`;
    const alpha = m[4] === undefined ? undefined : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { hex, alpha: Number.isFinite(alpha) ? alpha : undefined };
  }
  return null;
}

/** A length as a model writes it: 4, "4", "4px", "-2.5". */
function shadowLen(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && /^\s*-?(\d+\.?\d*|\.\d+)\s*(px)?\s*$/i.test(v)) return parseFloat(v);
  return undefined;
}

/**
 * Canonical shadow ({color hex, dx/dy ±64, blur 0–32, opacity? 0–1}), null
 * (clear), or undefined (unusable). Lenient on purpose: models write CSS
 * (rgba, #rgb, "0 4px 12px rgba(…)", x/y or offsetX/offsetY, "4px", blur 40)
 * and rejecting those dropped whole style ops ("add shadow" did nothing).
 * Values are clamped, colour alpha becomes opacity, gaps get defaults.
 */
function paintShadow(v) {
  if (v === null || v === false || v === "none") return null;
  let color, dx, dy, blur, opacity;
  if (v === true) return { ...DEFAULT_SHADOW };
  if (typeof v === "string") {
    // CSS box/text-shadow: "<dx> <dy> [blur] [spread] [color]" (colour may lead)
    const cm = /(rgba?\([^)]*\)|#[0-9a-f]{3,8}\b|\b(?:black|white|gr[ae]y)\b)/i.exec(v);
    const lens = v.replace(cm ? cm[0] : "", " ").trim().split(/\s+/).filter(Boolean).map(shadowLen);
    if (!lens.length || lens.some((n) => n === undefined)) return undefined;
    [dx, dy, blur] = lens;
    color = cm ? cm[0] : undefined;
  } else if (v && typeof v === "object" && !Array.isArray(v)) {
    const pick = (...keys) => keys.map((k) => v[k]).find((x) => x !== undefined);
    color = pick("color", "colour", "flood", "floodColor");
    dx = shadowLen(pick("dx", "x", "offsetX", "offset_x", "offsetx"));
    dy = shadowLen(pick("dy", "y", "offsetY", "offset_y", "offsety"));
    blur = shadowLen(pick("blur", "radius", "blurRadius", "blur_radius"));
    if (blur === undefined) {
      const sd = shadowLen(v.stdDeviation);
      if (sd !== undefined) blur = sd * 2;
    }
    const op = pick("opacity", "alpha");
    if (typeof op === "number" && Number.isFinite(op)) opacity = op > 1 ? op / 100 : op;
  } else {
    return undefined;
  }
  const c = color === undefined ? null : shadowColor(color);
  if (color !== undefined && !c) return undefined; // a colour we can't read is an error, not black
  if (opacity === undefined && c?.alpha !== undefined) opacity = c.alpha;
  const clamp = (n, lo, hi, fb) => (n === undefined ? fb : Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)));
  const out = {
    color: c ? c.hex : DEFAULT_SHADOW.color,
    dx: clamp(dx, -64, 64, DEFAULT_SHADOW.dx),
    dy: clamp(dy, -64, 64, DEFAULT_SHADOW.dy),
    blur: clamp(blur, 0, 32, DEFAULT_SHADOW.blur),
  };
  if (opacity !== undefined) out.opacity = Math.min(1, Math.max(0, Math.round(opacity * 100) / 100));
  else if (!c) out.opacity = DEFAULT_SHADOW.opacity; // no colour given: the soft default
  return out;
}
/** Canonical live repeat (mirrors src/canvas/types.ts sanitizeRepeat), null
 *  (clear), or undefined (absent/invalid). */
function paintRepeat(v) {
  if (v === null) return null;
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const n = (x, lo, hi, fb) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x * 10) / 10)) : fb);
  const i = (x, lo, hi, fb) => Math.round(n(x, lo, hi, fb));
  if (v.mode === "radial") return { mode: "radial", count: i(v.count, 2, 64, 8), radius: n(v.radius, 0, 10000, 120), rotate: v.rotate !== false };
  if (v.mode === "grid") {
    const cols = i(v.cols, 1, 20, 3), rows = i(v.rows, 1, 20, 3);
    if (cols * rows < 2) return undefined;
    return { mode: "grid", cols, rows, gapX: n(v.gapX, -1000, 1000, 16), gapY: n(v.gapY, -1000, 1000, 16) };
  }
  if (v.mode === "mirror") return { mode: "mirror", axis: v.axis === "y" ? "y" : "x", gap: n(v.gap, -1000, 1000, 0) };
  return undefined;
}
/** Arc text curve in degrees (±360); 0 straightens. Undefined when invalid. */
function textCurve(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const c = Math.max(-360, Math.min(360, Math.round(v)));
  return Math.abs(c) < 1 ? 0 : c;
}
/** Canonical fill (hex | "transparent" | gradient) or null. */
function paintFill(v) {
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "transparent" || s === "none") return "transparent";
    return paintHex(s);
  }
  return sanitizeGradientFill(v);
}

/** Name WHY an op was refused — a bare "rejected" leaves the user and the model guessing. */
export function rejectReason(a) {
  const op = String(a.op).slice(0, 24);
  const KNOWN = ["add", "band", "well", "headline", "rule", "chart", "stack", "compose", "move", "style", "transform", "arrange", "align", "distribute", "select", "duplicate", "delete", "group", "ungroup", "boolean", "clip", "unclip", "setPage", "newProject", "suggestPalette", "duplicateSelection", "deleteSelection", "copy", "paste"];
  if (!KNOWN.includes(op)) return `${op}: unknown op`;
  const n = (v) => typeof v === "number" && Number.isFinite(v);
  if (["add", "band", "well", "headline", "rule", "chart", "stack"].includes(op) && (!n(a.x) || !n(a.y))) return `${op}: needs numeric x and y`;
  if (op === "add" && !["rect", "ellipse", "line", "polygon", "star", "text"].includes(a.kind)) return `add: unsupported kind "${String(a.kind).slice(0, 16)}"`;
  if (op === "add" && a.kind === "text" && !(typeof a.text === "string" && a.text.trim())) return "add text: empty text";
  if (["add", "band", "well"].includes(op) && (!n(a.w) || !n(a.h) || a.w < 2 || a.h < 2 || a.w > 2000 || a.h > 2000)) return `${op}: w/h must be 2–2000`;
  if (["style", "move", "transform", "delete", "duplicate", "group", "ungroup", "select", "boolean", "clip", "unclip"].includes(op) && !(Array.isArray(a.refs) && a.refs.length)) return `${op}: needs refs (id, g:<group>, role or exact text)`;
  if (op === "clip") return 'clip: needs "frame" — a ref to a closed shape/text, or a new shape {kind:"ellipse"|"rect"|"polygon"|"star",x,y,w,h}';
  if (op === "headline" && !(Array.isArray(a.lines) && a.lines.length <= 6 && a.lines.every((L) => L && typeof L.text === "string" && L.text.trim()))) return "headline: 1–6 lines, every line needs text";
  if (op === "paste") return "paste: needs a position (x,y or dx,dy)";
  if (op === "copy") return "copy: needs refs (id, g:<group>, role or exact text)";
  if (op === "compose") return "compose: needs a title (new design) or at least one slot to change (edit patch)";
  if (op === "setPage") return `setPage: unknown preset "${String(a.presetId).slice(0, 16)}"`;
  if (op === "style") {
    // name the field: the retry round (and the user) need to know what to fix
    const bad = [];
    if ("shadow" in a && paintShadow(a.shadow) === undefined) bad.push('shadow must be {"color":"#rrggbb","dx":0,"dy":4,"blur":12,"opacity":0.3} (blur 0–32, opacity 0–1) or null');
    if ("fill" in a && !paintFill(a.fill)) bad.push("fill must be a colour (#rrggbb, rgb(), a name), transparent or a gradient");
    if ("repeat" in a && paintRepeat(a.repeat) === undefined) bad.push('repeat needs mode "radial"|"grid"|"mirror"');
    if (bad.length) return `style: ${bad.join("; ")}`;
    return "style: nothing to change — give fill, stroke, strokeWidth, opacity, fontSize, fontFamily, fontWeight, text, shadow, repeat or curve";
  }
  return `${op}: invalid fields`;
}

export function sanitizeAction(a) {
  if (!a || typeof a !== "object" || typeof a.op !== "string") return null;
  // Providers sometimes flatten the add schema and use the primitive as the
  // operation name (for example { op: "rect", ... } / { op: "text", ... }).
  // Normalize that common equivalent form before applying the canonical guard.
  if (["rect", "ellipse", "line", "polygon", "star", "text"].includes(a.op)) {
    a = { ...a, kind: a.op, op: "add" };
  }
  switch (a.op) {
    case "newProject": {
      if (typeof a.title !== "string" || !a.title.trim()) return null;
      return { op: "newProject", title: a.title.trim().slice(0, 80), fresh: a.fresh === true };
    }
    case "setPage":
      if (typeof a.presetId !== "string" || !PRESETS.has(a.presetId)) return null;
      return { op: "setPage", presetId: a.presetId };
    case "add": {
      const kinds = ["rect", "ellipse", "line", "polygon", "star", "text"];
      if (!kinds.includes(a.kind)) return null;
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      // Text boxes are re-measured by the executor, so a missing/odd w,h is an
      // estimate problem, not a reason to lose the copy (measured: "add: rejected"
      // on a plain caption). Shapes still need real dimensions.
      if (a.kind === "text" && typeof a.text === "string" && a.text.trim() && (!num(a.w, 2, 5000) || !num(a.h, 2, 2000))) {
        const fs0 = num(a.fontSize, 8, 400) ? a.fontSize : 32;
        a = { ...a, w: Math.min(2000, Math.max(20, Math.round(a.text.trim().length * fs0 * 0.55))), h: Math.round(fs0 * 1.2) };
      }
      if (a.kind === "text" && num(a.w, 2000, 5000)) a = { ...a, w: 2000 };
      if (!num(a.w, 2, 2000) || !num(a.h, 2, 2000)) return null;
      const r = { op: "add", kind: a.kind, x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h) };
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      { const st = paintStroke(a.stroke); if (st) r.stroke = st === "transparent" ? "none" : st; }
      if (num(a.strokeWidth, 0, 64)) r.strokeWidth = a.strokeWidth;
      { const op = opOpacity(a.opacity, a.fill); if (op !== undefined) r.opacity = op; }
      if (num(a.rotation, -360, 360)) r.rotation = Math.round(a.rotation * 10) / 10;
      if (num(a.rx, 0, 500)) r.rx = Math.round(a.rx);
      if (a.kind === "text") {
        if (typeof a.text === "string" && a.text.trim()) r.text = a.text.trim().slice(0, 120);
        if (num(a.fontSize, 8, 400)) r.fontSize = Math.round(a.fontSize);
        else if (typeof a.fontSize === "number" && Number.isFinite(a.fontSize)) r.fontSize = Math.min(400, Math.max(8, Math.round(a.fontSize)));
        if (typeof a.fontFamily === "string") {
          // Font choice is optional presentation metadata. Providers often
          // invent a close-but-unsupported family (or append a generic
          // fallback such as "Inter, sans-serif"); rejecting the whole add
          // loses otherwise valid canvas work. The renderer uses its default
          // font when this field is absent.
          const requestedFont = a.fontFamily.trim();
          if (FONT_KEYS.has(requestedFont)) r.fontFamily = requestedFont;
        }
        if (num(a.fontWeight, 100, 900)) r.fontWeight = Math.round(a.fontWeight);
        if (a.wrapW === null || num(a.wrapW, 40, 5000)) r.wrapW = a.wrapW === null ? null : Math.round(a.wrapW);
        { const c = textCurve(a.curve); if (c) r.curve = c; }
      }
      if (num(a.sides, 3, 24)) r.sides = Math.round(a.sides);
      if (num(a.points, 3, 24)) r.points = Math.round(a.points);
      { const sh = paintShadow(a.shadow); if (sh) r.shadow = sh; }
      { const rp = paintRepeat(a.repeat); if (rp) r.repeat = rp; }
      return r;
    }
    case "band": {
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!num(a.w, 2, 2000) || !num(a.h, 2, 2000)) return null;
      const r = { op: "band", x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h) };
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      { const op = opOpacity(a.opacity, a.fill); if (op !== undefined) r.opacity = op; }
      return r;
    }
    case "well": {
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!num(a.w, 2, 2000) || !num(a.h, 2, 2000)) return null;
      const r = { op: "well", x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h) };
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      { const st = paintStroke(a.stroke); if (st) r.stroke = st === "transparent" ? "none" : st; }
      if (num(a.strokeWidth, 0, 64)) r.strokeWidth = a.strokeWidth;
      { const op = opOpacity(a.opacity, a.fill); if (op !== undefined) r.opacity = op; }
      return r;
    }
    case "headline": {
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!num(a.w, 40, 5000)) return null;
      if (!Array.isArray(a.lines) || a.lines.length === 0 || a.lines.length > 6) return null;
      const lines = [];
      for (const L of a.lines) {
        if (!L || typeof L !== "object") return null;
        if (typeof L.text !== "string" || !L.text.trim()) return null;
        const line = { text: L.text.trim().slice(0, 120) };
        // a missing/odd size defaults (lead line big, the rest half the line
        // above) instead of dropping every line of the headline
        const prevSize = lines.length ? lines[lines.length - 1].fontSize : 0;
        line.fontSize = typeof L.fontSize === "number" && Number.isFinite(L.fontSize)
          ? Math.min(400, Math.max(8, Math.round(L.fontSize)))
          : prevSize ? Math.max(16, Math.round(prevSize / 2)) : 56;
        if (typeof L.fontFamily === "string") {
          // unsupported font → default font (same rule as add/style), never
          // lose the whole headline over a font name like "Inter, sans-serif"
          if (FONT_KEYS.has(L.fontFamily.trim())) line.fontFamily = L.fontFamily.trim();
        }
        { const f = paintFill(L.fill); if (f) line.fill = f; }
        if (num(L.fontWeight, 100, 900)) line.fontWeight = Math.round(L.fontWeight);
        lines.push(line);
      }
      const r = { op: "headline", x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), lines };
      if (num(a.gap, 0, 200)) r.gap = Math.round(a.gap);
      return r;
    }
    case "rule": {
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!num(a.w, 2, 2000)) return null;
      const r = { op: "rule", x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w) };
      if (num(a.h, 1, 40)) r.h = Math.round(a.h);
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      return r;
    }
    case "chart": {
      if (a.chartType !== "bar" && a.chartType !== "pie" && a.chartType !== "line") return null;
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!num(a.w, 80, 5000) || !num(a.h, 80, 5000)) return null;
      if (!Array.isArray(a.data) || a.data.length < 2 || a.data.length > 12) return null;
      const data = [];
      for (const v of a.data) {
        if (!num(v, 0, 1000000000)) return null;
        data.push(v);
      }
      if (data.every((v) => v === 0)) return null;
      const r = { op: "chart", chartType: a.chartType, x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h), data };
      if (Array.isArray(a.labels)) {
        const labels = a.labels
          .filter((l) => typeof l === "string" && l.trim())
          .map((l) => l.trim().slice(0, 24));
        if (labels.length > 0) r.labels = labels.slice(0, 12);
      }
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      return r;
    }
    case "move": {
      // over-range moves clamp (a big nudge is still a nudge); missing axis = 0
      const d = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-2000, Math.min(2000, Math.round(v))) : undefined);
      const dx = d(a.dx), dy = d(a.dy);
      if (dx === undefined && dy === undefined) return null;
      const r = { op: "move", dx: dx ?? 0, dy: dy ?? 0 };
      const rf = refs(a.refs);
      if (rf) r.refs = rf;
      return r;
    }
    case "style": {
      const rf = refs(a.refs);
      const match = typeof a.match === "string" && a.match.trim() ? a.match.trim().slice(0, 60) : undefined;
      if (!rf && !match) return null;
      const r = { op: "style", refs: rf ?? [] };
      if (match) r.match = match;
      { const f = paintFill(a.fill); if (f) r.fill = f; }
      { const st = paintStroke(a.stroke); if (st) r.stroke = st; }
      if (num(a.strokeWidth, 0, 64)) r.strokeWidth = a.strokeWidth;
      { const op = opOpacity(a.opacity, a.fill); if (op !== undefined) r.opacity = op; }
      if (typeof a.text === "string" && a.text.trim()) r.text = a.text.trim().slice(0, 120);
      if (num(a.fontSize, 8, 400)) r.fontSize = Math.round(a.fontSize);
      // unknown families are ignored (not rejected): the restyle still lands,
      // and lone fontWeight resolves against current families client-side
      if (typeof a.fontFamily === "string" && FONT_KEYS.has(a.fontFamily)) r.fontFamily = a.fontFamily;
      if (num(a.fontWeight, 100, 900)) r.fontWeight = Math.round(a.fontWeight);
      if ("shadow" in a) {
        const sh = paintShadow(a.shadow);
        if (sh || sh === null) r.shadow = sh;
      }
      if ("repeat" in a) {
        const rp = paintRepeat(a.repeat);
        if (rp || rp === null) r.repeat = rp;
      }
      { const c = textCurve(a.curve); if (c !== undefined) r.curve = c; }
      if (Object.keys(r).length <= 2) return null;
      return r;
    }
    case "transform": {
      const rf = refs(a.refs);
      const r = { op: "transform" };
      if (rf) r.refs = rf;
      if (num(a.x, -100000, 100000)) r.x = Math.round(a.x);
      if (num(a.y, -100000, 100000)) r.y = Math.round(a.y);
      if (num(a.dx, -100000, 100000)) r.dx = Math.round(a.dx);
      if (num(a.dy, -100000, 100000)) r.dy = Math.round(a.dy);
      if (num(a.w, 1, 10000)) r.w = Math.round(a.w);
      if (num(a.h, 1, 10000)) r.h = Math.round(a.h);
      if (num(a.rotation, -3600, 3600)) r.rotation = Math.round(a.rotation * 10) / 10;
      if (Object.keys(r).length <= 1) return null;
      return r;
    }
    case "arrange": {
      const r = { op: "arrange" };
      const rf = refs(a.refs);
      if (rf) r.refs = rf;
      if (a.to === "front" || a.to === "back" || a.to === "forward" || a.to === "backward") r.to = a.to;
      if (["left", "centerX", "right", "top", "centerY", "bottom"].includes(a.align)) r.align = a.align;
      if (a.distribute === "x" || a.distribute === "y") r.distribute = a.distribute;
      if (!r.to && !r.align && !r.distribute) return null;
      return r;
    }
    case "select": {
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "select", refs: rf };
    }
    case "duplicate": {
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "duplicate", refs: rf };
    }
    case "group": {
      const rf = refs(a.refs);
      if (!rf || rf.length < 2) return null;
      return { op: "group", refs: rf.slice(0, 100) };
    }
    case "ungroup": {
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "ungroup", refs: rf };
    }
    case "boolean": {
      const rf = refs(a.refs);
      if (!rf || rf.length < 2) return null;
      if (!["union", "subtract", "intersect", "exclude"].includes(a.mode)) return null;
      return { op: "boolean", mode: a.mode, refs: rf.slice(0, 100) };
    }
    case "delete": {
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "delete", refs: rf };
    }
    case "clip": {
      // NestClip: crop refs to the shape of `frame` (an existing ref, or a
      // new frame shape created in the same op — new objects can't be ref'd
      // later in a batch, so "photo in a circle" needs the inline form).
      const rf = refs(a.refs);
      if (!rf) return null;
      const r = { op: "clip", refs: rf.slice(0, 20) };
      const f = a.frame;
      if ((Number.isInteger(f) && f >= 0) || (typeof f === "string" && f.length > 0 && f.length <= 128)) {
        r.frame = f;
      } else if (f && typeof f === "object" && ["rect", "ellipse", "polygon", "star"].includes(f.kind)) {
        if (!num(f.x, -100000, 100000) || !num(f.y, -100000, 100000) || !num(f.w, 2, 5000) || !num(f.h, 2, 5000)) return null;
        const shape = { kind: f.kind, x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h) };
        { const p = paintFill(f.fill); if (p) shape.fill = p; }
        if (num(f.rx, 0, 2500)) shape.rx = Math.round(f.rx);
        if (num(f.sides, 3, 24)) shape.sides = Math.round(f.sides);
        if (num(f.points, 3, 24)) shape.points = Math.round(f.points);
        if (num(f.rotation, -360, 360)) shape.rotation = Math.round(f.rotation * 10) / 10;
        r.frame = shape;
      } else {
        return null;
      }
      if (["fill", "fit", "center", "none"].includes(a.fit)) r.fit = a.fit;
      return r;
    }
    case "unclip": {
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "unclip", refs: rf };
    }
    case "align":
      if (!["left", "centerX", "right", "top", "centerY", "bottom"].includes(a.mode)) return null;
      { const rf = refs(a.refs); return rf ? { op: "align", mode: a.mode, refs: rf } : { op: "align", mode: a.mode }; }
    case "distribute":
      if (a.axis !== "x" && a.axis !== "y") return null;
      { const rf = refs(a.refs); return rf ? { op: "distribute", axis: a.axis, refs: rf } : { op: "distribute", axis: a.axis }; }
    case "duplicateSelection":
    case "deleteSelection":
      return { op: a.op };
    case "suggestPalette": {
      if (!Array.isArray(a.colors)) return null;
      const colors = a.colors
        .map(paintHex)
        .filter(Boolean)
        .slice(0, 6);
      if (colors.length < 3) return null;
      return { op: "suggestPalette", colors };
    }
    case "copy": {
      // strict: explicit refs (<=100) into the AI-only clipboard
      const rf = refs(a.refs);
      if (!rf) return null;
      return { op: "copy", refs: rf.slice(0, 100) };
    }
    case "paste": {
      // strict: a position is mandatory; source "user" is further gated by
      // sight.js (only when the user's latest message asks to paste)
      const r = { op: "paste", source: a.source === "user" ? "user" : "ai" };
      let placed = false;
      for (const k of ["x", "y", "dx", "dy"]) {
        if (num(a[k], -100000, 100000)) { r[k] = Math.round(a[k]); placed = true; }
      }
      return placed ? r : null;
    }
    case "compose": {
      // Semantic layout (src/layout/compose.ts compiles it). Names are
      // validated client-side (unknown names fall back to defaults), so the
      // server only bounds types and lengths.
      const s = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
      const title = s(a.title, 120);
      const SLOT_NAMES = ["kicker", "subtitle", "body", "items", "cta", "contact", "badge", "footer", "accent", "initials", "art", "mark"];
      const remove = Array.isArray(a.remove) ? a.remove.filter((k) => SLOT_NAMES.includes(k)).slice(0, 12) : [];
      // title-less compose = EDIT PATCH onto the live composition (client merges)
      const r = title ? { op: "compose", title } : { op: "compose" };
      if (remove.length) r.remove = remove;
      // palette 64: the canvas summary echoes brand palettes by value
      // ("brand~" + six hex = 47 chars); a cut value fell back to ink-paper
      for (const [k, max] of [["layout", 24], ["palette", 64], ["type", 24], ["kicker", 60], ["accent", 40], ["subtitle", 160], ["body", 320], ["cta", 60], ["contact", 160], ["badge", 24], ["footer", 120], ["initials", 3]]) {
        const v = s(a[k], max);
        if (v) r[k] = v;
      }
      if (Array.isArray(a.items)) {
        const items = a.items.map((x) => s(x, 60)).filter(Boolean).slice(0, 6);
        if (items.length) r.items = items;
      }
      if (a.art === "photo" || a.art === "shape" || a.art === "none") r.art = a.art;
      if (["circle", "square", "hex", "star", "arch", "leaf", "spark", "drop", "none"].includes(a.mark)) r.mark = a.mark;
      if (a.align === "left" || a.align === "center") r.align = a.align;
      if (!title && Object.keys(r).length === 1) return null; // empty patch
      return r;
    }
    case "stack": {
      if (a.dir !== "x" && a.dir !== "y") return null;
      if (!num(a.x, -100000, 100000) || !num(a.y, -100000, 100000)) return null;
      if (!Array.isArray(a.items) || a.items.length === 0 || a.items.length > 20) return null;
      const kinds = ["rect", "ellipse", "line", "text"];
      const items = [];
      for (const it of a.items) {
        if (!it || typeof it !== "object") return null;
        if (!kinds.includes(it.kind)) return null;
        const o = { kind: it.kind };
        if (it.w !== undefined) {
          if (!num(it.w, 2, 2000)) return null;
          o.w = Math.round(it.w);
        }
        if (it.h !== undefined) {
          if (!num(it.h, 2, 2000)) return null;
          o.h = Math.round(it.h);
        }
        if (typeof it.text === "string" && it.text.trim()) o.text = it.text.trim().slice(0, 120);
        if (num(it.fontSize, 8, 400)) o.fontSize = Math.round(it.fontSize);
        if (typeof it.fontFamily === "string") {
          if (FONT_KEYS.has(it.fontFamily.trim())) o.fontFamily = it.fontFamily.trim();
        }
        if (num(it.fontWeight, 100, 900)) o.fontWeight = Math.round(it.fontWeight);
        { const f = paintFill(it.fill); if (f) o.fill = f; }
        { const sh = paintShadow(it.shadow); if (sh) o.shadow = sh; }
        { const st = paintStroke(it.stroke); if (st) o.stroke = st; }
        if (num(it.strokeWidth, 0, 64)) o.strokeWidth = it.strokeWidth;
        { const op = opOpacity(it.opacity, it.fill); if (op !== undefined) o.opacity = op; }
        if (num(it.rotation, -360, 360)) o.rotation = Math.round(it.rotation * 10) / 10;
        if (num(it.rx, 0, 500)) o.rx = Math.round(it.rx);
        if (it.wrapW === null || num(it.wrapW, 40, 5000)) o.wrapW = it.wrapW === null ? null : Math.round(it.wrapW);
        items.push(o);
      }
      const r = { op: "stack", dir: a.dir, x: Math.round(a.x), y: Math.round(a.y), items };
      if (num(a.gap, 0, 500)) r.gap = Math.round(a.gap);
      if (a.align === "start" || a.align === "center" || a.align === "end") r.align = a.align;
      return r;
    }
    default:
      return null;
  }
}

/** Pull the first balanced {...} JSON object out of model text (fences/prose
 *  tolerant). A top-level array is unwrapped when it holds one object; prose
 *  containing a stray "{" before the JSON no longer aborts the scan. */
export function extractJson(text) {
  if (!text || typeof text !== "string") return null;
  const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  // only a reply envelope counts: when a long answer is cut off mid-JSON the
  // outer object never closes, and the scan below would otherwise return the
  // first complete ACTION inside it ({"op":…}) — a reply-less object that
  // surfaced as "couldn't shape that" instead of a parse failure + repair
  const envelope = (v) => !!v && (typeof v.reply === "string" || Array.isArray(v.actions) || Array.isArray(v.palette));
  const shape = (v) => {
    if (Array.isArray(v)) v = v.length === 1 && v[0] && typeof v[0] === "object" && !Array.isArray(v[0]) ? v[0] : null;
    return v && typeof v === "object" && envelope(v) ? v : null;
  };
  try {
    const whole = shape(JSON.parse(clean));
    if (whole) return whole;
  } catch {
    // fall through to the balanced scan
  }
  for (let start = clean.indexOf("{"); start >= 0; start = clean.indexOf("{", start + 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < clean.length; i++) {
      const ch = clean[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            const v = shape(JSON.parse(clean.slice(start, i + 1)));
            if (v) return v;
          } catch {
            // not JSON: try the next "{"
          }
          break;
        }
      }
    }
  }
  return null;
}
