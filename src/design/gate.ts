// ============================================================================
// gate.ts — the design quality gate (tasks/plan-2026-11-05-jimoo-3.md §4).
//
//   gateDesign(objects, page, opts?) -> GateIssue[]
//   formatIssues(issues, max?)       -> compact text for a repair prompt
//
// One gate for the template bench (bench/check-templates.ts) and the app's AI:
// Jimoo runs it on its own designs and sends the issues back to the model.
// Every message names the object and carries the measured numbers; every fix
// says what to change. Pure: no node APIs, no DOM — text widths come from
// src/canvas/text.ts (canvas in the browser, the opentype shim in the bench).
// World coords, page centred on the origin; messages speak page px.
// ============================================================================

import { isGradient, type Gradient, type TextObj, type VecObject } from "../canvas/types";
import { lineOffsets, lineStarts, richLineWidth } from "../canvas/text";
import { contrastRatio } from "../ai/critic";
import { pageFill } from "../canvas/pagePaint";

export type GateCode =
  | "off-page" // an object lies entirely outside the page
  | "safe-area" // text ink leaves the 2.5 % margin
  | "collision" // two text blocks overlap
  | "contrast" // text unreadable on what is composited below it
  | "min-size" // text below max(7, 1.8 % of the short side)
  | "families" // more than 3 font families
  | "placeholder" // stand-in copy ("Photo here", lorem ipsum)
  | "flat" // no photo / gradient / shadow / curve / repeat / accent text
  | "overflow" // a wrapped line is wider than its column
  | "no-text" // nothing to read
  | "unframed-photo" // a photo with no clip frame (warn)
  // ---- blanks + consistency (tasks/plan-2026-11-07-studio-everywhere.md, Phase 1)
  | "duplicate" // the same fact (price, date, phone, phrase…) printed twice (warn)
  | "empty-text" // a text object with nothing in it (warn)
  | "empty-card" // a card / panel / button shape with nothing on it (warn)
  | "dead-zone" // a big band of the page with no text or photo (warn)
  | "near-edge" // left edges a few px apart: meant to line up (warn)
  | "uneven-gaps"; // a list whose rows are spaced unevenly (warn)

export interface GateIssue {
  code: GateCode;
  severity: "error" | "warn";
  ids: string[];
  names: string[];
  message: string;
  fix: string;
}

export interface GatePage { w: number; h: number; fill?: string }
export interface GateOptions {
  /** codes to leave out (e.g. "flat" for a quick edit of a single block) */
  skip?: GateCode[];
}

export const GATE_SAFE_FRAC = 0.025;
export const GATE_MIN_SIZE_FRAC = 0.018;
export const GATE_MAX_FAMILIES = 3;
export const PLACEHOLDER_RE = /^((photo|image)( here)?|portrait|(exterior|customer|product|hero|team|food) photo|logo( here)?|your logo|placeholder)$|lorem ipsum/i;

// ---------- geometry ----------
interface Box { x: number; y: number; w: number; h: number }

/** Where the glyphs actually are: aligned text can sit inside a wider box. */
export function inkBox(o: TextObj): Box {
  const starts = lineStarts(o.text, o.lines);
  const offs = lineOffsets(o, o.lines, starts);
  const base = { fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: o.letterSpacing ?? 0 };
  let l = Infinity, r = -Infinity;
  o.lines.forEach((ln, i) => {
    if (!ln.trim()) return;
    const lw = richLineWidth(ln.replace(/\s+$/, ""), starts[i] ?? 0, o.spans, base);
    l = Math.min(l, o.x + (offs[i] ?? 0));
    r = Math.max(r, o.x + (offs[i] ?? 0) + lw);
  });
  if (!Number.isFinite(l)) return { x: o.x, y: o.y, w: o.w, h: o.h };
  return { x: l, y: o.y, w: r - l, h: o.h };
}

/** (x, y) rotated by `deg` about (cx, cy). */
function rot(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180, dx = x - cx, dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

function covers(o: VecObject, x: number, y: number): boolean {
  // test in the shape's own frame: rotate the point back about its centre
  if (o.rotation) [x, y] = rot(x, y, o.x + o.w / 2, o.y + o.h / 2, -o.rotation);
  if (x < o.x || x > o.x + o.w || y < o.y || y > o.y + o.h) return false;
  if (o.kind === "ellipse") {
    const rx = o.w / 2, ry = o.h / 2;
    return ((x - o.x - rx) / rx) ** 2 + ((y - o.y - ry) / ry) ** 2 <= 1;
  }
  return true;
}

// ---------- paint compositing (for contrast) ----------
type RGBA = [number, number, number, number];
const hexRgb = (h: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: number[]) => `#${c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;

function gradAt(g: Gradient, u: number, v: number): RGBA {
  let t: number;
  if (g.type === "radial") t = Math.min(1, Math.hypot(u - 0.5, v - 0.5) / 0.5);
  else {
    const rad = ((((g.angle ?? 135) % 360) + 360) % 360 - 90) * (Math.PI / 180);
    const c = Math.cos(rad) / 2, s = Math.sin(rad) / 2;
    const x1 = 0.5 - c, y1 = 0.5 - s, dx = 2 * c, dy = 2 * s;
    t = Math.max(0, Math.min(1, ((u - x1) * dx + (v - y1) * dy) / (dx * dx + dy * dy || 1)));
  }
  const st = [...g.stops].sort((a, b) => a.offset - b.offset);
  let a = st[0], b = st[st.length - 1];
  for (let i = 0; i < st.length - 1; i++) if (t >= st[i].offset && t <= st[i + 1].offset) { a = st[i]; b = st[i + 1]; break; }
  const f = b.offset === a.offset ? 0 : Math.max(0, Math.min(1, (t - a.offset) / (b.offset - a.offset)));
  const ca = hexRgb(a.color) ?? [128, 128, 128], cb = hexRgb(b.color) ?? [128, 128, 128];
  const oa = a.opacity ?? 1, ob = b.opacity ?? 1;
  return [ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f, oa + (ob - oa) * f];
}

/** Composite colour of everything below layer `under` at (x, y), over the
 *  page paint. A photo counts as its catalog colour (asset.color, else grey).
 *  `photo` is true when a photo shows through at that point. */
function backdrop(objs: VecObject[], under: number, x: number, y: number, byId: Map<string, VecObject>, base: number[]): { hex: string; photo: boolean } {
  let col = base;
  let photo = false;
  for (let i = 0; i < under; i++) {
    const o = objs[i];
    if (o.hidden || o.guide || o.kind === "text" || o.kind === "line") continue;
    if (!covers(o, x, y)) continue;
    if (o.clip) {
      const f = byId.get(o.clip.frameId);
      if (f && !covers(f, x, y)) continue;
    }
    let paint: RGBA | null = null;
    if (o.kind === "image") {
      const c = hexRgb(o.asset && "color" in o.asset && o.asset.color ? o.asset.color : "#808080") ?? [128, 128, 128];
      paint = [c[0], c[1], c[2], 1];
    } else if (isGradient(o.fill)) paint = gradAt(o.fill, (x - o.x) / (o.w || 1), (y - o.y) / (o.h || 1));
    else if (typeof o.fill === "string") {
      const c = hexRgb(o.fill);
      if (c) paint = [c[0], c[1], c[2], 1];
    }
    if (!paint) continue;
    const a = paint[3] * (o.opacity / 100);
    if (o.kind === "image") photo ||= a >= 0.5;
    else if (a >= 0.95) photo = false; // a solid panel hides it
    col = col.map((v, j) => v * (1 - a) + paint![j] * a);
  }
  return { hex: toHex(col), photo };
}

// ---------- copy ----------
const r1 = (n: number) => Math.round(n * 10) / 10;
const px = (n: number) => `${Math.round(n)}px`;
function quote(s: string, max = 40): string {
  const t = s.replace(/\s+/g, " ").trim();
  return `"${t.length > max ? t.slice(0, max - 1) + "…" : t}"`;
}
const textLabel = (o: TextObj) => `Text ${quote(o.text)} (${r1(o.fontSize)}px)`;
function objLabel(o: VecObject): string {
  if (o.kind === "text") return textLabel(o);
  return `${o.kind === "image" ? "Photo" : o.kind[0].toUpperCase() + o.kind.slice(1)} "${o.name}"`;
}

// ---------- the gate ----------
export function gateDesign(objects: VecObject[], page: GatePage, opts: GateOptions = {}): GateIssue[] {
  const out: GateIssue[] = [];
  const skip = new Set(opts.skip ?? []);
  const add = (i: GateIssue) => { if (!skip.has(i.code)) out.push(i); };
  const err = (code: GateCode, objs: VecObject[], message: string, fix: string) =>
    add({ code, severity: "error", ids: objs.map((o) => o.id), names: objs.map((o) => o.name), message, fix });

  const W = page.w, H = page.h;
  const x0 = -W / 2, y0 = -H / 2, short = Math.min(W, H);
  const safe = short * GATE_SAFE_FRAC;
  const minSize = Math.max(7, short * GATE_MIN_SIZE_FRAC);
  const base = hexRgb(pageFill({ fill: page.fill })) ?? [255, 255, 255];
  const byId = new Map(objects.map((o) => [o.id, o]));
  const texts = objects.map((o, i) => ({ o, i })).filter((e): e is { o: TextObj; i: number } => e.o.kind === "text" && !e.o.hidden && !e.o.guide);
  // page px (top-left origin) — what the model's program speaks
  const pX = (x: number) => Math.round(x - x0), pY = (y: number) => Math.round(y - y0);

  if (!texts.length) err("no-text", [], "The design has no visible text", "add at least a headline (and usually a supporting line) so the design says something");

  // ---- objects: off-page, rich element, unframed photos
  let rich = false;
  for (const o of objects) {
    if (o.kind === "image") {
      rich = true;
      if (!o.clip && !skip.has("unframed-photo"))
        out.push({ code: "unframed-photo", severity: "warn", ids: [o.id], names: [o.name], message: `Photo "${o.name}" (${px(o.w)}×${px(o.h)}) has no frame`, fix: "clip it into a frame (rect / ellipse / arch) so the crop is controlled" });
    }
    if (isGradient(o.fill) || o.shadow || o.kind === "path" || o.repeat) rich = true;
    if (o.kind === "text" && o.spans?.length) rich = true;
    if (o.hidden || o.guide) continue;
    if (o.x > x0 + W || o.y > y0 + H || o.x + o.w < x0 || o.y + o.h < y0)
      err("off-page", [o], `${objLabel(o)} is entirely off the ${W}×${H} page (box at x ${pX(o.x)}, y ${pY(o.y)}, ${px(o.w)}×${px(o.h)} in page px)`,
        `move it onto the page (x 0..${W}, y 0..${H}) or delete it — nothing outside the page is seen`);
  }
  if (!rich)
    err("flat", [], "Flat design: no photo, gradient, shadow, curve/path, repeat or accent-styled text",
      "add one rich element: a catalog photo in a frame, a gradient background or scrim, a soft shadow under a card, a curved shape, or an accent span (colour/italic/script) in the headline");

  // ---- per text: families, placeholder, size, safe area, overflow, contrast
  const famUse = new Map<string, TextObj[]>();
  const noteFam = (f: string, o: TextObj) => { const l = famUse.get(f) ?? []; if (!l.includes(o)) l.push(o); famUse.set(f, l); };
  const inks = new Map<TextObj, Box>();
  for (const { o, i } of texts) {
    const label = textLabel(o);
    noteFam(o.fontFamily, o);
    for (const sp of o.spans ?? []) if (sp.fontFamily) noteFam(sp.fontFamily, o);

    if (PLACEHOLDER_RE.test(o.text.trim()))
      err("placeholder", [o], `${label} is placeholder copy`, "replace it with real copy for this brief (or remove it); photos need no caption saying \"photo\"");

    if (o.fontSize < minSize) {
      const need = Math.ceil(minSize);
      err("min-size", [o], `Text ${quote(o.text)} is ${r1(o.fontSize)}px; the minimum on this ${W}×${H} page is ${r1(minSize)}px`,
        `raise its fontSize to at least ${need} (shorten the copy if it no longer fits)`);
    }

    const ib = inkBox(o);
    inks.set(o, ib);
    if (!o.rotation) {
      const over = {
        left: x0 + safe - ib.x, top: y0 + safe - ib.y,
        right: ib.x + ib.w - (x0 + W - safe), bottom: ib.y + ib.h - (y0 + H - safe),
      };
      const sides = (Object.keys(over) as (keyof typeof over)[]).filter((k) => over[k] > 0.5);
      if (sides.length) {
        const what = sides.map((s) => `${px(over[s])} past the ${s}`).join(", ");
        const tooWide = over.left > 0.5 && over.right > 0.5, tooTall = over.top > 0.5 && over.bottom > 0.5;
        const moves = sides.map((s) => ({ left: `right ${Math.ceil(over.left)}px`, right: `left ${Math.ceil(over.right)}px`, top: `down ${Math.ceil(over.top)}px`, bottom: `up ${Math.ceil(over.bottom)}px` })[s]);
        const fix = tooWide || tooTall
          ? `it is ${tooWide ? `${px(ib.w)} wide but the content width is ${px(W - 2 * safe)}` : `${px(ib.h)} tall but the content height is ${px(H - 2 * safe)}`} — reduce fontSize, ${tooWide ? `set wrapW ≤ ${Math.floor(W - 2 * safe)}` : "cut lines"} or shorten the copy`
          : `move it ${moves.join(" and ")} (or shrink it) so the ink stays ≥ ${px(safe)} from every page edge`;
        err("safe-area", [o], `${label} leaves the ${px(safe)} safe margin: ink ${what}`, fix);
      }
    }

    if (o.wrapW != null && ib.w > o.wrapW + 2)
      err("overflow", [o], `${label} overflows its column: widest line is ${px(ib.w)}, wrapW is ${px(o.wrapW)}`,
        `re-wrap it (widen wrapW to ≥ ${Math.ceil(ib.w)}, or let the kit re-measure), reduce fontSize, or shorten the copy`);

    // contrast: worst of 5 sample points inside the ink box (rotated with the text)
    const fill = typeof o.fill === "string" ? o.fill : null;
    if (fill && hexRgb(fill)) {
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      const pts = [[0.5, 0.5], [0.15, 0.3], [0.85, 0.3], [0.15, 0.75], [0.85, 0.75]].map(([u, v]) => {
        const x = ib.x + ib.w * u, y = ib.y + ib.h * v;
        return o.rotation ? rot(x, y, cx, cy, o.rotation) : [x, y];
      });
      let worst = 99, at = "", onPhoto = false;
      for (const [x, y] of pts) {
        const bg = backdrop(objects, i, x, y, byId, base);
        const c = contrastRatio(fill, bg.hex) ?? 99;
        if (c < worst) { worst = c; at = bg.hex; onPhoto = bg.photo; }
      }
      const large = o.fontSize >= short * 0.045 || (o.fontSize >= short * 0.035 && o.fontWeight >= 600);
      const need = large ? 3 : 4.5;
      if (worst < need) {
        const dark = contrastRatio("#111111", at) ?? 0, light = contrastRatio("#ffffff", at) ?? 0;
        const [alt, altC] = dark >= light ? ["#111111", dark] : ["#ffffff", light];
        const recolor = altC >= need ? `set its fill to ${alt} (contrast ${r1(altC)})` : `${dark >= light ? "darken" : "lighten"} the text`;
        const fix = onPhoto
          ? `the text sits on a photo: add a dark scrim between photo and text (e.g. k.scrim over that area, solid end ≥ 0.85) or put the text on a solid panel, and/or ${recolor}`
          : `${recolor}, or change what is behind it (a darker/lighter panel or scrim)`;
        err("contrast", [o], `${label} has contrast ${worst.toFixed(2)} on ${at}${onPhoto ? " (photo)" : ""} — needs ${need}${large ? " (large text)" : ""}`, fix);
      }
    }
  }

  if (famUse.size > GATE_MAX_FAMILIES) {
    const ranked = [...famUse.entries()].sort((a, b) => b[1].length - a[1].length);
    const keep = ranked.slice(0, GATE_MAX_FAMILIES).map(([f]) => f);
    const extra = ranked.slice(GATE_MAX_FAMILIES);
    const objs = [...new Set(extra.flatMap(([, l]) => l))];
    err("families", objs, `${famUse.size} font families (${ranked.map(([f, l]) => `${f} ×${l.length}`).join(", ")}) — max ${GATE_MAX_FAMILIES}`,
      `keep ${keep.join(", ")}; switch the ${extra.map(([f]) => f).join(" / ")} text (${objs.slice(0, 4).map((o) => quote(o.text, 20)).join(", ")}) to one of them`);
  }

  // ---- text collisions (pill labels sit on their own box, not on text)
  for (let a = 0; a < texts.length; a++) {
    for (let b = a + 1; b < texts.length; b++) {
      const A = texts[a].o, B = texts[b].o;
      if (A.rotation || B.rotation) continue;
      const IA = inks.get(A)!, IB = inks.get(B)!;
      const ix = Math.min(IA.x + IA.w, IB.x + IB.w) - Math.max(IA.x, IB.x);
      // compare INK boxes: a 1.2em line box carries ~0.12em of empty
      // leading above and below the glyphs (tight title stacks are fine)
      const ink = (o: TextObj) => [o.y + o.fontSize * 0.12, o.y + o.h - o.fontSize * 0.12];
      const [at, ab] = ink(A), [bt, bb] = ink(B);
      const iy = Math.min(ab, bb) - Math.max(at, bt);
      if (ix > 2 && iy > 1) {
        const [up, low] = at <= bt ? [A, B] : [B, A];
        const [, upB] = ink(up), [lowT] = ink(low);
        const gap = Math.round(Math.max(up.fontSize, low.fontSize) * 0.3);
        const down = Math.ceil(upB - lowT + gap);
        err("collision", [A, B], `${textLabel(A)} collides with ${textLabel(B)}: ink overlaps ${px(ix)}×${px(iy)}`,
          `move ${quote(low.text, 24)} down ${down}px so it sits below ${quote(up.text, 24)} (e.g. y = k.below(<that text>, ${gap})), move it beside it, or shrink one of them`);
      }
    }
  }
  for (const i of consistencyIssues(objects, page, texts.map((t) => t.o))) add(i);
  return out;
}

// ---------- blanks + consistency ----------
// What a judge reads as "inconsistent" or "left blank": the same fact twice,
// empty cards, dead bands, near-miss sizes / edges, unevenly spaced lists.
// All are warnings: they feed the tidy repair and the look step, where the
// model judges them (an invoice repeats its total on purpose; a flyer that
// prints its date twice looks redundant — the judge marks it down).
// Calibrated 2026-12-04 on 306 templates vs 29 Orion Pro bench designs:
// duplicate 9 % vs 34 %, dead-zone 5 % vs 31 % (the judge's "redundant" and
// "empty space" complaints). Near-equal sizes / size counts were dropped:
// templates trip them as often as weak designs (no signal).

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const FACT_RES: RegExp[] = [
  /(?:[$€£₦¥]\s?\d[\d,]*(?:\.\d+)?)|(?:\b\d[\d,]*(?:\.\d+)?\s?(?:usd|eur|gbp|ngn)\b)/gi, // price
  /\b\d{1,3}\s?%/g, // percent / offer
  new RegExp(`\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}`, "gi"), // date
  /\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, // numeric date
  /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/gi, // time
  /\+?\d[\d\s().-]{7,}\d/g, // phone
  /[\w.+-]+@[\w-]+\.[\w.]+/g, // email
  /\b(?:https?:\/\/)?(?:www\.)?[\w-]+\.(?:com|co|org|net|io|app|studio|shop|store|dev|me|ng|uk|design)(?:\/[\w/-]*)?\b/gi, // url
  /(?:^|\s)@[\w.]{3,}/g, // handle
];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%$€£₦¥@.+]+/gu, " ").replace(/\s+/g, " ").trim();
const factKey = (s: string) => s.toLowerCase().replace(/(st|nd|rd|th)\b/g, "").replace(/[^a-z0-9%$€£₦¥@.+]/g, "");

function factsOf(text: string): { key: string; raw: string }[] {
  const out = new Map<string, string>();
  for (const re of FACT_RES) for (const m of text.matchAll(re)) {
    const k = factKey(m[0]);
    if (k.length >= 2 && !out.has(k)) out.set(k, m[0].trim());
  }
  return [...out].map(([key, raw]) => ({ key, raw }));
}

export function consistencyIssues(objects: VecObject[], page: GatePage, texts?: TextObj[]): GateIssue[] {
  const out: GateIssue[] = [];
  const W = page.w, H = page.h, short = Math.min(W, H);
  const x0 = -W / 2, y0 = -H / 2;
  const pX = (x: number) => Math.round(x - x0), pY = (y: number) => Math.round(y - y0);
  const vis = objects.filter((o) => !o.hidden && !o.guide);
  const ts = (texts ?? vis.filter((o): o is TextObj => o.kind === "text")).filter((t) => !t.hidden && !t.guide);
  const warn = (code: GateCode, objs: VecObject[], message: string, fix: string) =>
    out.push({ code, severity: "warn", ids: objs.map((o) => o.id), names: objs.map((o) => o.name), message, fix });

  // ---- duplicate facts / phrases: two different text objects
  const seen = new Map<string, TextObj>();
  const dupPairs = new Set<string>();
  const flag = (a: TextObj, b: TextObj, what: string) => {
    const key = [a.id, b.id].sort().join("|");
    if (dupPairs.has(key)) return;
    dupPairs.add(key);
    const [keep, drop] = a.fontSize >= b.fontSize ? [a, b] : [b, a];
    out.push({
      code: "duplicate", severity: "warn", ids: [drop.id, keep.id], names: [drop.name, keep.name],
      message: `${what} appears twice: in ${textLabel(keep)} and again in ${textLabel(drop)}`,
      fix: `say it once — remove it from ${quote(drop.text, 24)} (or delete that text) and give the space to air or a real element; keep both only if the format truly needs it (an invoice total, a ticket stub)`,
    });
  };
  for (const t of ts) {
    for (const f of factsOf(t.text)) {
      const prev = seen.get(f.key);
      if (prev && prev !== t) flag(prev, t, `"${f.raw}"`);
      else seen.set(f.key, t);
    }
  }
  // the same phrase (≥ 2 words, ≥ 8 chars) in two texts, or one text whole inside another
  const phrases = ts.map((t) => ({ t, n: norm(t.text) })).filter((p) => p.n.length >= 8 && p.n.includes(" "));
  for (let a = 0; a < phrases.length; a++) {
    for (let b = a + 1; b < phrases.length; b++) {
      const A = phrases[a], B = phrases[b];
      const [s, l] = A.n.length <= B.n.length ? [A, B] : [B, A];
      if (s.n === l.n || (s.n.length >= 10 && (` ${l.n} `).includes(` ${s.n} `))) flag(A.t, B.t, `The phrase ${quote(s.t.text, 30)}`);
    }
  }
  // the same piece between separators ("Aug 21–23 · Riverside Park" + "Riverside Park · Live music")
  const pieces = (t: TextObj) => t.text.split(/\s*(?:[·|•\n]|\s[–—-]\s)\s*/).map((p) => ({ raw: p.trim(), n: norm(p) })).filter((p) => p.n.length >= 8 && p.n.includes(" "));
  const byPiece = new Map<string, { t: TextObj; raw: string }>();
  for (const t of ts) {
    for (const p of pieces(t)) {
      const prev = byPiece.get(p.n);
      if (prev && prev.t !== t) flag(prev.t, t, `The phrase ${quote(p.raw, 30)}`);
      else if (!prev) byPiece.set(p.n, { t, raw: p.raw });
    }
  }

  // ---- empty text
  for (const t of ts) if (!t.text.trim()) warn("empty-text", [t], `Text "${t.name}" at x ${pX(t.x)}, y ${pY(t.y)} is empty`, "delete it or give it real copy");

  // ---- empty cards: a rounded / shadowed / outlined panel with nothing on it
  const frames = new Set(vis.map((o) => o.clip?.frameId).filter(Boolean) as string[]);
  const area = W * H;
  vis.forEach((o, i) => {
    if (o.kind !== "rect" || frames.has(o.id) || o.opacity < 60) return;
    const cardish = (o.rx ?? 0) > 0 || !!o.shadow || (!!o.stroke && o.stroke !== "transparent" && (o.strokeWidth ?? 0) > 0);
    const a = o.w * o.h;
    if (!cardish || a < area * 0.015 || a > area * 0.7) return;
    const holds = vis.some((c, j) => j > i && c !== o && c.kind !== "rect" && (() => {
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      return cx > o.x && cx < o.x + o.w && cy > o.y && cy < o.y + o.h;
    })());
    if (!holds)
      warn("empty-card", [o], `Card "${o.name}" (${Math.round(o.w)}×${Math.round(o.h)} at x ${pX(o.x)}, y ${pY(o.y)}) has nothing on it`,
        "put its content on it (text, icon or photo inside its box), shrink it to fit what is there (k.panel), or delete it");
  });

  // ---- dead zone: a band of the page (along the long axis) with no text,
  // photo or mark. Marks = visible shapes under a quarter of the page (a logo
  // disc, an icon, a badge); bigger shapes are backgrounds/cards, and an empty
  // card is exactly the "unfinished" look this check is for.
  const vertical = H >= W * 0.8;
  const span = vertical ? H : W;
  const frameIds = new Set(vis.map((o) => o.clip?.frameId).filter(Boolean) as string[]);
  const content = vis.filter((o) => o.kind === "text" || o.kind === "image"
    || (o.kind !== "line" && !frameIds.has(o.id) && o.opacity >= 50 && o.w * o.h < area * 0.25 && o.w * o.h > area * 0.002));
  if (content.length && ts.length) {
    const iv = content.map((o) => (vertical ? [pY(o.y), pY(o.y + o.h)] : [pX(o.x), pX(o.x + o.w)]) as [number, number])
      .map(([a, b]) => [Math.max(0, a), Math.min(span, b)] as [number, number]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
    const gaps: { from: number; to: number; edge: "start" | "end" | null }[] = [];
    let cur = 0;
    for (const [a, b] of iv) {
      if (a > cur) gaps.push({ from: cur, to: a, edge: cur === 0 ? "start" : null });
      cur = Math.max(cur, b);
    }
    if (cur < span) gaps.push({ from: cur, to: span, edge: "end" });
    const startGap = gaps.find((g) => g.edge === "start")?.to ?? 0;
    const endGap = gaps.find((g) => g.edge === "end") ? span - (gaps.find((g) => g.edge === "end")!.from) : 0;
    for (const g of gaps) {
      const len = g.to - g.from;
      if (len < span * 0.33) continue;
      // a centred block (logo, quote) leaves equal air at both ends: fine
      if (g.edge && Math.min(startGap, endGap) > Math.max(startGap, endGap) * 0.55) continue;
      const axis = vertical ? `y ${g.from}–${g.to}` : `x ${g.from}–${g.to}`;
      warn("dead-zone", [], `${Math.round((len / span) * 100)}% of the page (${axis}) has no text, photo or icon — the layout looks unfinished there`,
        vertical
          ? "spread the content over the page (bigger headline/photo, more space between blocks, k.centerY the block), or fill the band with a photo or a real element — not an empty box"
          : "spread the content across the width (bigger type/photo, a second column) or fill the band with a photo or a real element");
    }
  }

  // ---- near-miss left edges (left-aligned texts 1.5–6 px apart, close in y)
  const lefts = ts.filter((t) => !t.rotation && (t.align ?? "left") === "left");
  const nearEdge: [TextObj, TextObj, number][] = [];
  for (let a = 0; a < lefts.length; a++) for (let b = a + 1; b < lefts.length; b++) {
    const A = lefts[a], B = lefts[b];
    const dx = Math.abs(A.x - B.x);
    const dy = Math.max(A.y, B.y) - Math.min(A.y + A.h, B.y + B.h);
    if (dx >= 1.5 && dx <= Math.max(6, short * 0.006) && dy < short * 0.25) nearEdge.push([A, B, dx]);
  }
  for (const [a, b, dx] of nearEdge.slice(0, 3))
    warn("near-edge", [a, b], `${textLabel(a)} starts at x ${pX(a.x)} and ${textLabel(b)} at x ${pX(b.x)} — ${r1(dx)}px apart, so they look misaligned`,
      `give them the same x (e.g. both at x ${pX(Math.min(a.x, b.x))})`);

  // ---- uneven list gaps: ≥ 3 same-style texts in one column, stacked
  const cols = new Map<string, TextObj[]>();
  for (const t of lefts) {
    const k = `${t.fontFamily}|${t.fontWeight}|${Math.round(t.fontSize)}|${Math.round(t.x / 3)}`;
    cols.set(k, [...(cols.get(k) ?? []), t]);
  }
  for (const col of cols.values()) {
    if (col.length < 3) continue;
    const s = [...col].sort((a, b) => a.y - b.y);
    const gaps = s.slice(1).map((t, i) => t.y - (s[i].y + s[i].h));
    if (gaps.some((g) => g < -1)) continue;
    const min = Math.min(...gaps), max = Math.max(...gaps), mean = gaps.reduce((p, q) => p + q, 0) / gaps.length;
    if (max - min > Math.max(4, mean * 0.35) && max < short * 0.2)
      warn("uneven-gaps", s, `The list ${s.slice(0, 3).map((t) => quote(t.text, 16)).join(", ")}… is spaced unevenly (gaps ${gaps.map((g) => Math.round(g)).join(", ")}px)`,
        `stack the rows with one gap (k.below(prev, ${Math.round(mean)}) for every row)`);
  }

  return out;
}

/** Compact, numbered issue list for a repair prompt (errors first). */
export function formatIssues(issues: GateIssue[], max = 12): string {
  if (!issues.length) return "No issues.";
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  const lines = sorted.slice(0, max).map((i, n) => `${n + 1}. [${i.code}${i.severity === "warn" ? ", warn" : ""}] ${i.message}. Fix: ${i.fix}.`);
  if (sorted.length > max) lines.push(`… and ${sorted.length - max} more`);
  return lines.join("\n");
}
