// ============================================================================
// build.ts — interpreted PDF scene → Vectorline objects (pure; no DOM).
//
// Every item lands as the most editable thing that draws it faithfully:
//   1. native object   rect / ellipse / line / path / text / image
//   2. approximation   (warned) e.g. radial-gradient centre, upright slanted text
//   3. raster tile     only the unsupported operators, isolated (raster.ts)
// in the PDF's drawing order. Images and tiles come back as "slots" whose
// pixels raster.ts fills in (pdf.js decoding needs a canvas).
// ============================================================================

import {
  uid, bezierToPath, cleanTracking, cleanLineHeight,
  type VecObject, type PathObj, type TextObj, type ImageObj, type RectObj, type EllipseObj, type LineObj,
  type Gradient, type GradientStop, type TextSpan, type StrokeCap, type StrokeJoin,
} from "../../canvas/types";
import { syncTextBox, richLineWidth, lineStarts, textLineMetrics } from "../../canvas/text";
import {
  apply, boxContains, boxEmpty, interBox, subsBox, isAxisRect, scaleOf, EMPTY_BOX, unionBox,
  type Box, type ClipState, type DevSub, type ImageItem, type Item, type Paint, type PathItem, type Pt,
  type RasterUnit, type Scene, type AxialRadial, type Mat, type ImageSrc,
} from "./interpret";
import { layoutText, styleKey, type SegStyle, type TextBlock } from "./textlayout";
import type { FontResolution } from "./fonts";

export interface ImageRequest {
  src: ImageSrc;
  /** unit square → device */
  m: Mat;
  /** device rect the object covers (crop result or bbox for baked images) */
  rect: Box;
  /** draw mode: "upright" = placed via x/y/w/h/rotation; "bake" = full affine into rect */
  mode: "upright" | "bake";
  flipX: boolean;
  flipY: boolean;
  /** crop (device, axis-aligned images only) */
  crop: Box | null;
}
export type Slot =
  | { k: "obj"; order: number; obj: VecObject }
  | { k: "image"; order: number; obj: ImageObj; req: ImageRequest }
  | { k: "unit"; order: number; obj: ImageObj; unit: RasterUnit };

export interface BuildCounts {
  textBlocks: number;
  textChars: number;
  vectors: number;
  gradients: number;
  images: number;
  tiles: number;
  frames: number;
  clippedAway: number;
  italicUpright: number;
  slantedUpright: number;
}
export interface BuildResult {
  slots: Slot[];
  pageFill: string | null;
  counts: BuildCounts;
  tileReasons: Map<string, number>;
  fonts: Map<string, FontResolution & { uses: number }>;
  warnings: Set<string>;
}

export interface BuildOptions {
  /** canvas size; device px == canvas px */
  w: number;
  h: number;
  /** native object budget for this page */
  maxObjects: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const MAX_D = 480_000;
const MAX_NODES = 9_000;

// ---------- gradients ----------
/** Colour of a stop list at t (linear, clamped = PDF Extend). */
function sampleStops(stops: [number, string][], t: number): string {
  if (t <= stops[0][0]) return stops[0][1];
  const last = stops[stops.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    if (t <= b[0]) {
      const k = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
      return mixHex(a[1], b[1], k);
    }
  }
  return last[1];
}
const hexRgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a: string, b: string, k: number) => {
  const A = hexRgb(a), B = hexRgb(b);
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
};
const colorDist = (a: string, b: string) => {
  const A = hexRgb(a), B = hexRgb(b);
  return Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]);
};

/** A colour function on [0,1] → at most 5 stops (greedy max-error picks). */
function fitStops(colorAt: (t: number) => string): GradientStop[] {
  const N = 33;
  const samples = Array.from({ length: N }, (_, i) => ({ t: i / (N - 1), c: colorAt(i / (N - 1)) }));
  const picked = new Set([0, N - 1]);
  while (picked.size < 5) {
    const idx = [...picked].sort((a, b) => a - b);
    let best = -1, err = 6; // ignore sub-visible errors
    for (let s = 0; s + 1 < idx.length; s++) {
      const a = idx[s], b = idx[s + 1];
      for (let i = a + 1; i < b; i++) {
        const k = (i - a) / (b - a);
        const e = colorDist(samples[i].c, mixHex(samples[a].c, samples[b].c, k));
        if (e > err) {
          err = e;
          best = i;
        }
      }
    }
    if (best < 0) break;
    picked.add(best);
  }
  return [...picked].sort((a, b) => a - b).map((i) => ({ offset: Math.round(samples[i].t * 1000) / 1000, color: samples[i].c }));
}

/** PDF shading (device-mapped) → Vectorline gradient in the object's box. */
function gradientFor(sh: AxialRadial, m: Mat, box: Box, warn: (s: string) => void): Gradient | null {
  const bw = Math.max(1e-6, box.x1 - box.x0), bh = Math.max(1e-6, box.y1 - box.y0);
  const stops = sh.stops;
  if (!stops.length) return null;
  if (sh.type === "axial") {
    const p0 = apply(m, sh.p0[0], sh.p0[1]), p1 = apply(m, sh.p1[0], sh.p1[1]);
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    if (Math.hypot(dx, dy) < 1e-6) return null;
    // objectBoundingBox space: the gradient normal is perpendicular there
    const gx = dx * bw, gy = dy * bh;
    const rad = Math.atan2(gy, gx);
    const u = { x: Math.cos(rad), y: Math.sin(rad) };
    const q = (p: Pt) => ({ x: (p.x - box.x0) / bw, y: (p.y - box.y0) / bh });
    const tv = (p: Pt) => (q(p).x - 0.5) * u.x + (q(p).y - 0.5) * u.y + 0.5;
    const t0 = tv(p0), t1 = tv(p1);
    const span = t1 - t0 || 1e-6;
    const g: Gradient = { stops: fitStops((t) => sampleStops(stops, (t - t0) / span)), angle: Math.round(((rad * 180) / Math.PI + 90 + 360) % 360) };
    return g;
  }
  // radial: Vectorline draws centre-out, filling the box (r = half size)
  const c0 = apply(m, sh.p0[0], sh.p0[1]), c1 = apply(m, sh.p1[0], sh.p1[1]);
  const k = scaleOf(m);
  const r0 = sh.r0 * k, rr1 = sh.r1 * k;
  const cx = box.x0 + bw / 2, cy = box.y0 + bh / 2;
  if (Math.hypot(c1.x - cx, c1.y - cy) > 0.1 * Math.max(bw, bh) || Math.hypot(c1.x - c0.x, c1.y - c0.y) > 0.05 * Math.max(bw, bh)) {
    warn("off-centre radial gradients were centred");
  }
  const R = (bw + bh) / 4;
  const dr = rr1 - r0 || 1e-6;
  return { type: "radial", stops: fitStops((t) => sampleStops(stops, (t * R - r0) / dr)) };
}

// ---------- paths ----------
function polygonOf(s: DevSub): Pt[] {
  const out: Pt[] = [];
  const ns = s.nodes;
  for (let i = 0; i < ns.length; i++) {
    const a = ns[i];
    out.push({ x: a.x, y: a.y });
    const b = ns[i + 1] ?? (s.closed ? ns[0] : null);
    if (!b || !(a.h2 || b.h1)) continue;
    const c1 = { x: a.x + (a.h2?.x ?? 0), y: a.y + (a.h2?.y ?? 0) }, c2 = { x: b.x + (b.h1?.x ?? 0), y: b.y + (b.h1?.y ?? 0) };
    for (const t of [0.25, 0.5, 0.75]) {
      const mt = 1 - t;
      out.push({
        x: mt * mt * mt * a.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * b.x,
        y: mt * mt * mt * a.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * b.y,
      });
    }
  }
  return out;
}
const area = (p: Pt[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i], w = p[(i + 1) % p.length];
    a += q.x * w.y - w.x * q.y;
  }
  return a / 2;
};
export function pointInPoly(pt: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside;
  }
  return inside;
}
const reverseSub = (s: DevSub): DevSub => ({
  closed: s.closed,
  nodes: [...s.nodes].reverse().map((n) => ({ x: n.x, y: n.y, h1: n.h2 ? { ...n.h2 } : null, h2: n.h1 ? { ...n.h1 } : null })),
});

/** Vectorline fills nonzero. An even-odd PDF path keeps its holes when each
 *  subpath is wound by its nesting depth (outer +, hole −, island +…). */
export function evenOddToNonzero(subs: DevSub[]): DevSub[] {
  if (subs.length < 2 || subs.length > 400) return subs;
  const polys = subs.map(polygonOf);
  return subs.map((s, i) => {
    const probe = polys[i][0];
    if (!probe) return s;
    let depth = 0;
    for (let j = 0; j < polys.length; j++) if (j !== i && polys[j].length > 2 && pointInPoly(probe, polys[j])) depth++;
    const want = depth % 2 === 0 ? 1 : -1;
    const has = Math.sign(area(polys[i])) || 1;
    return has === want ? s : reverseSub(s);
  });
}

/** Merge a duplicate closing anchor into the first node (for shape tests). */
function ringNodes(s: DevSub) {
  const ns = s.nodes.map((n) => ({ ...n }));
  if (ns.length > 2) {
    const a = ns[0], z = ns[ns.length - 1];
    if (Math.abs(a.x - z.x) < 0.05 && Math.abs(a.y - z.y) < 0.05) {
      a.h1 = z.h1;
      ns.pop();
    }
  }
  return ns;
}

/** A 4-arc closed curve whose anchors sit on the bbox midpoints = ellipse. */
function isEllipse(subs: DevSub[]): boolean {
  if (subs.length !== 1 || !subs[0].closed) return false;
  const ns = ringNodes(subs[0]);
  if (ns.length !== 4 || ns.some((n) => !n.h1 || !n.h2)) return false;
  const b = subsBox(subs);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2;
  if (rx < 0.5 || ry < 0.5) return false;
  const tol = Math.max(0.6, 0.015 * Math.max(rx, ry));
  for (const n of ns) {
    const onX = Math.abs(Math.abs(n.x - cx) - rx) < tol && Math.abs(n.y - cy) < tol;
    const onY = Math.abs(Math.abs(n.y - cy) - ry) < tol && Math.abs(n.x - cx) < tol;
    if (!onX && !onY) return false;
    const want = (onX ? ry : rx) * 0.5523;
    for (const h of [n.h1!, n.h2!]) if (Math.abs(Math.hypot(h.x, h.y) - want) > Math.max(0.8, want * 0.12)) return false;
  }
  return true;
}

const CAPS: StrokeCap[] = ["butt", "round", "square"];
const JOINS: StrokeJoin[] = ["miter", "round", "bevel"];

interface Ctx {
  opts: BuildOptions;
  warnings: Set<string>;
  counts: BuildCounts;
  ox: number; // device → world offset (page centre is the origin)
  oy: number;
}

const toWorldBox = (c: Ctx, b: Box) => ({ x: r1(b.x0 - c.ox), y: r1(b.y0 - c.oy), w: Math.max(1, r1(b.x1 - b.x0)), h: Math.max(1, r1(b.y1 - b.y0)) });

function paintToFill(c: Ctx, p: Paint | null, box: Box): string | Gradient {
  if (!p || p.k === "none") return "transparent";
  if (p.k === "rgb") return p.hex;
  if (p.k === "shading") {
    const g = gradientFor(p.sh, p.m, box, (w) => c.warnings.add(w));
    if (g) {
      c.counts.gradients++;
      return g;
    }
    return p.sh.stops[0]?.[1] ?? "#000000";
  }
  return "#808080";
}
const paintToStroke = (c: Ctx, p: Paint | null): string => {
  if (!p || p.k === "none") return "none";
  if (p.k === "rgb") return p.hex;
  if (p.k === "shading") {
    c.warnings.add("gradient strokes became solid");
    return p.sh.stops[0]?.[1] ?? "#000000";
  }
  return "#808080";
};

/** One path item → native objects (may split fill + open stroke). Null when
 *  too complex for the object model (caller makes it a tile). */
function pathObjects(c: Ctx, it: PathItem, subsIn: DevSub[], name: string): VecObject[] | null {
  let subs = it.evenOdd && it.fill ? evenOddToNonzero(subsIn) : subsIn;
  const nodeCount = subs.reduce((n, s) => n + s.nodes.length, 0);
  if (nodeCount > MAX_NODES) return null;
  const hasOpen = subs.some((s) => !s.closed);
  if (it.fill && it.stroke && hasOpen) {
    // PDF fills an open subpath as if closed, but its stroke stays open:
    // two objects reproduce that exactly
    const f = pathObjects(c, { ...it, stroke: null }, subs, name);
    const s = pathObjects(c, { ...it, fill: null }, subs, `${name} outline`);
    return f && s ? [...f, ...s] : null;
  }
  // a fill-only open subpath is painted as if closed (PDF 8.5.3.1)
  if (it.fill && !it.stroke && hasOpen) subs = subs.map((s) => ({ ...s, closed: true }));
  const box = subsBox(subs);
  if (boxEmpty({ x0: box.x0, y0: box.y0, x1: box.x1 + 1e-3, y1: box.y1 + 1e-3 })) return null;
  const alpha = it.fill ? it.fillAlpha : it.strokeAlpha;
  if (it.fill && it.stroke && Math.abs(it.fillAlpha - it.strokeAlpha) > 0.02) c.warnings.add("separate fill and stroke opacity were merged");
  const strokeWidth = it.stroke ? r2(Math.min(500, it.lineWidth)) : 0;
  const base = {
    id: uid(), name, rotation: 0,
    fill: paintToFill(c, it.fill, box),
    stroke: paintToStroke(c, it.stroke),
    strokeWidth,
    opacity: Math.round(Math.max(0, Math.min(1, alpha)) * 100),
    ...(it.stroke ? { strokeCap: CAPS[it.cap] ?? "butt", strokeJoin: JOINS[it.join] ?? "miter" } : {}),
    ...(it.stroke && it.dash && strokeWidth > 0
      ? { strokeDash: it.dash.map((d) => Math.min(100, r2(d / strokeWidth))) }
      : {}),
  };
  const wb = toWorldBox(c, box);
  // native rectangle
  if (isAxisRect(subs)) {
    const o: RectObj = { ...base, kind: "rect", x: wb.x, y: wb.y, w: Math.max(1, r1(box.x1 - box.x0)), h: Math.max(1, r1(box.y1 - box.y0)), rx: 0 };
    return [o];
  }
  if (isEllipse(subs)) {
    const o: EllipseObj = { ...base, kind: "ellipse", x: wb.x, y: wb.y, w: wb.w, h: wb.h };
    return [o];
  }
  if (subs.length === 1 && subs[0].nodes.length === 2 && !subs[0].closed && !it.fill && !subs[0].nodes.some((n) => n.h1 || n.h2)) {
    const [a, b] = subs[0].nodes;
    if (b.x - a.x >= 0 && b.y - a.y >= 0) {
      const o: LineObj = { ...base, fill: "transparent", kind: "line", x: r1(a.x - c.ox), y: r1(a.y - c.oy), w: r1(b.x - a.x), h: r1(b.y - a.y) };
      return [o];
    }
  }
  const rel = subs.map((s) => ({
    closed: s.closed,
    nodes: s.nodes.map((n) => ({
      x: r1(n.x - box.x0), y: r1(n.y - box.y0),
      h1: n.h1 ? { x: r1(n.h1.x), y: r1(n.h1.y) } : null,
      h2: n.h2 ? { x: r1(n.h2.x), y: r1(n.h2.y) } : null,
    })),
  }));
  const d = rel.map((s) => bezierToPath(s.nodes, s.closed)).join(" ");
  if (!d || d.length > MAX_D) return null;
  const o: PathObj = { ...base, kind: "path", ...wb, d, ...(rel.length === 1 ? { nodes: rel[0].nodes } : {}) };
  return [o];
}

// ---------- text ----------
function textObject(c: Ctx, b: TextBlock): TextObj | null {
  // dominant style over the block (by characters)
  const tally = new Map<string, { st: SegStyle; n: number }>();
  for (const L of b.lines) for (const s of L.segs) {
    const k = styleKey(s.style);
    const e = tally.get(k) ?? { st: s.style, n: 0 };
    e.n += s.text.length;
    tally.set(k, e);
  }
  const base = [...tally.values()].sort((a, z) => z.n - a.n)[0]?.st;
  if (!base) return null;
  const lines = b.lines.map((L) => L.segs.map((s) => s.text).join(""));
  const text = lines.join("\n").slice(0, 20000);
  if (!text.trim()) return null;
  const fontSize = Math.max(1, Math.min(1000, r1(base.size)));
  // spans: every run whose style differs from the block's
  const spans: TextSpan[] = [];
  let pos = 0;
  for (const L of b.lines) {
    for (const s of L.segs) {
      const start = pos, end = pos + s.text.length;
      pos = end;
      if (end <= start || styleKey(s.style) === styleKey(base)) continue;
      const sp: TextSpan = { start, end };
      if (s.style.fill?.k === "rgb" && (base.fill?.k !== "rgb" || s.style.fill.hex !== base.fill.hex)) sp.fill = s.style.fill.hex;
      if (s.style.font.key !== base.font.key) sp.fontFamily = s.style.font.key;
      if (s.style.font.weight !== base.font.weight || s.style.font.key !== base.font.key) sp.fontWeight = s.style.font.weight;
      if (Math.abs(s.style.size - base.size) > 0.05 * base.size) sp.fontSize = Math.max(1, Math.min(1000, r1(s.style.size)));
      if (Object.keys(sp).length > 2) spans.push(sp);
    }
    pos += 1; // "\n"
  }
  if (spans.length > 400) spans.length = 400;
  const angle = (Math.atan2(b.dir.y, b.dir.x) * 180) / Math.PI;
  const rotation = Math.abs(angle) < 0.05 ? 0 : Math.round(angle * 100) / 100;
  if (b.lines.some((L) => L.skewed)) c.counts.slantedUpright++;
  if (base.font.italic) c.counts.italicUpright++;
  const outline = !!base.stroke && base.stroke.k !== "none";
  const lineHeight = b.leading !== null ? cleanLineHeight(b.leading) : undefined;
  let o: TextObj = {
    id: uid(),
    name: text.replace(/\s+/g, " ").slice(0, 32),
    kind: "text",
    x: 0, y: 0, w: 1, h: 1, rotation,
    fill: base.fill ? (base.fill.k === "rgb" ? base.fill.hex : "#000000") : "transparent",
    stroke: outline ? paintToStroke(c, base.stroke) : "none",
    strokeWidth: outline ? r2(Math.min(500, base.strokeWidth)) : 0,
    ...(outline ? { outlineOn: true } : {}),
    opacity: Math.round(Math.max(0, Math.min(1, base.alpha)) * 100),
    text, lines, wrapW: null,
    fontSize, fontWeight: base.font.weight, fontFamily: base.font.key,
    ...(spans.length ? { spans } : {}),
    ...(b.align !== "left" ? { align: b.align } : {}),
    ...(lineHeight !== undefined ? { lineHeight } : {}),
  };
  // letter-spacing fit: the substituted font should span what the PDF spans
  const starts = lineStarts(text, lines);
  const ratios: number[] = [];
  b.lines.forEach((L, i) => {
    const n = [...lines[i]].length;
    if (n < 4) return;
    const pdfW = Math.hypot(L.p1.x - L.p0.x, L.p1.y - L.p0.y);
    const nat = richLineWidth(lines[i], starts[i] ?? 0, o.spans, { fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: 0 });
    if (nat > 0 && pdfW > 0 && Math.abs(pdfW - nat) > 0.03 * pdfW) ratios.push((pdfW - nat) / (fontSize * n));
  });
  if (ratios.length) {
    ratios.sort((a, z) => a - z);
    const med = ratios[Math.floor(ratios.length / 2)];
    const ls = cleanTracking(Math.max(-0.12, Math.min(0.4, med)));
    if (Math.abs(ls) >= 0.005) o = { ...o, letterSpacing: ls };
  }
  const box = syncTextBox(o);
  o = { ...o, ...box };
  // gradient text: map the shading onto the final box
  if (base.fill?.k === "shading") {
    const L0 = b.lines[0];
    const bb: Box = { x0: L0.p0.x, y0: L0.p0.y - base.size * 0.85, x1: L0.p0.x + o.w, y1: L0.p0.y - base.size * 0.85 + o.h };
    const g = gradientFor(base.fill.sh, base.fill.m, bb, (w) => c.warnings.add(w));
    if (g) {
      o = { ...o, fill: g };
      c.counts.gradients++;
    }
  }
  // anchor the first line where the PDF drew it, through the rotation pivot
  const first = b.lines[0];
  const anchorDev = b.align === "center"
    ? { x: (first.p0.x + first.p1.x) / 2, y: (first.p0.y + first.p1.y) / 2 }
    : b.align === "right" ? first.p1 : first.p0;
  const ax = b.align === "center" ? o.w / 2 : b.align === "right" ? o.w : 0;
  const ay = textLineMetrics(o).baselines[0] ?? fontSize * 0.85;
  const th = (rotation * Math.PI) / 180;
  const lx = ax - o.w / 2, ly = ay - o.h / 2;
  const cx = anchorDev.x - (lx * Math.cos(th) - ly * Math.sin(th));
  const cy = anchorDev.y - (lx * Math.sin(th) + ly * Math.cos(th));
  o = { ...o, x: r1(cx - o.w / 2 - c.ox), y: r1(cy - o.h / 2 - c.oy) };
  c.counts.textBlocks++;
  c.counts.textChars += text.replace(/\s/g, "").length;
  return o;
}

// ---------- clip frames ----------
interface FrameSlot { id: string; uses: number }

function frameObject(c: Ctx, clip: ClipState): VecObject {
  if (clip.shape) {
    const subs = clip.shape.map((s) => ({ ...s, closed: true }));
    const objs = pathObjects(c, {
      t: "path", i: 0, clip: null, bbox: subsBox(subs), subs, fill: { k: "none" }, fillAlpha: 1, stroke: null, strokeAlpha: 1,
      lineWidth: 0, cap: 0, join: 0, dash: null, evenOdd: clip.evenOdd,
    }, subs, "Clip frame");
    if (objs && objs.length === 1) return { ...objs[0], fill: "transparent", stroke: "none", strokeWidth: 0 };
  }
  const wb = toWorldBox(c, clip.box);
  return { id: uid(), name: "Clip frame", kind: "rect", ...wb, rx: 0, rotation: 0, fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100 };
}

/** Is the item entirely inside the clip (so no frame is needed)? */
function clipIrrelevant(it: Item, clip: ClipState): boolean {
  if (!boxContains(clip.box, it.bbox, 0.75)) return false;
  if (!clip.shape) return true;
  const poly = clip.shape.flatMap(polygonOf);
  const corners = [
    { x: it.bbox.x0 + 0.5, y: it.bbox.y0 + 0.5 }, { x: it.bbox.x1 - 0.5, y: it.bbox.y0 + 0.5 },
    { x: it.bbox.x1 - 0.5, y: it.bbox.y1 - 0.5 }, { x: it.bbox.x0 + 0.5, y: it.bbox.y1 - 0.5 },
  ];
  return poly.length > 2 && corners.every((p) => pointInPoly(p, poly));
}

// ---------- images ----------
function imageGeometry(it: ImageItem): { req: Omit<ImageRequest, "src" | "m" | "crop">; w: number; h: number; rot: number; cx: number; cy: number } {
  const TL = apply(it.m, 0, 1), TR = apply(it.m, 1, 1), BL = apply(it.m, 0, 0);
  const u = { x: TR.x - TL.x, y: TR.y - TL.y }, v = { x: BL.x - TL.x, y: BL.y - TL.y };
  const wl = Math.hypot(u.x, u.y), hl = Math.hypot(v.x, v.y);
  const ortho = Math.abs(u.x * v.x + u.y * v.y) < 1e-3 * Math.max(1, wl * hl);
  if (!ortho || wl < 0.5 || hl < 0.5) {
    return { req: { rect: it.bbox, mode: "bake", flipX: false, flipY: false }, w: it.bbox.x1 - it.bbox.x0, h: it.bbox.y1 - it.bbox.y0, rot: 0, cx: (it.bbox.x0 + it.bbox.x1) / 2, cy: (it.bbox.y0 + it.bbox.y1) / 2 };
  }
  const rot = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  const th = (rot * Math.PI) / 180;
  const down = { x: -Math.sin(th), y: Math.cos(th) };
  const flipY = v.x * down.x + v.y * down.y < 0;
  const cx = TL.x + (u.x + v.x) / 2, cy = TL.y + (u.y + v.y) / 2;
  return { req: { rect: it.bbox, mode: "upright", flipX: false, flipY }, w: wl, h: hl, rot: Math.abs(rot) < 0.05 ? 0 : Math.round(rot * 100) / 100, cx, cy };
}

// ---------- main ----------
export function buildPage(scene: Scene, opts: BuildOptions): BuildResult {
  const c: Ctx = {
    opts,
    warnings: new Set(scene.warnings),
    counts: { textBlocks: 0, textChars: 0, vectors: 0, gradients: 0, images: 0, tiles: 0, frames: 0, clippedAway: 0, italicUpright: 0, slantedUpright: 0 },
    ox: opts.w / 2,
    oy: opts.h / 2,
  };
  const page: Box = { x0: 0, y0: 0, x1: opts.w, y1: opts.h };
  const slots: Slot[] = [];
  const tileReasons = new Map<string, number>();
  const fonts = new Map<string, FontResolution & { uses: number }>();
  let pageFill: string | null = null;

  // items that end up outside every clip (or the page) draw nothing
  const visibleBox = (it: Item) => interBox(it.clip ? interBox(it.bbox, it.clip.box) : it.bbox, page);
  const live = scene.items.filter((it) => {
    if (it.unit !== undefined) return true;
    const v = visibleBox(it);
    if (v.x1 - v.x0 < 0.05 || v.y1 - v.y0 < 0.05) {
      c.counts.clippedAway++;
      return false;
    }
    return true;
  });

  // tail unit: past the object budget the rest of the page becomes one tile
  const units = new Map(scene.units);
  let tail: RasterUnit | null = null;
  const toTail = (it: Item) => {
    if (!tail) {
      tail = { id: -1, reason: "object limit reached", ops: [], bbox: { ...EMPTY_BOX } };
      units.set(-1, tail);
    }
    it.unit = -1;
    tail.ops.push(it.i);
    tail.bbox = unionBox(tail.bbox, visibleBox(it));
  };
  const tooComplex = (it: Item) => {
    const id = -2 - units.size;
    units.set(id, { id, reason: "too complex to edit", ops: [it.i], bbox: visibleBox(it) });
    it.unit = id;
  };

  // page background: an opaque first rectangle covering the page
  const first = live.find((it) => it.unit === undefined);
  if (first && first === live[0] && first.t === "path" && first.fill?.k === "rgb" && !first.stroke && first.fillAlpha >= 0.999 &&
      isAxisRect(first.subs) && boxContains(subsBox(first.subs), { x0: 1, y0: 1, x1: opts.w - 1, y1: opts.h - 1 }, 0)) {
    pageFill = first.fill.hex;
    live.shift();
  }

  // text blocks are laid out from all editable runs at once
  const textItems = live.filter((it): it is Extract<Item, { t: "text" }> => it.t === "text" && it.unit === undefined);
  const blocks = layoutText(textItems);
  // text is what people edit most: its objects are reserved up front
  const textReserve = Math.min(blocks.length, Math.floor(opts.maxObjects / 2));
  let budget = opts.maxObjects - textReserve;

  // frames shared by consecutive items with the same clip (≤ 3 contents)
  const frames = new Map<ClipState, FrameSlot>();
  const clipFor = (it: Item, order: number): string | null => {
    const clip = it.clip;
    if (!clip || clipIrrelevant(it, clip)) return null;
    let f = frames.get(clip);
    if (!f || f.uses >= 3) {
      if (budget <= 1) return null;
      const obj = frameObject(c, clip);
      f = { id: obj.id, uses: 0 };
      frames.set(clip, f);
      slots.push({ k: "obj", order: order - 0.5, obj });
      c.counts.frames++;
      budget--;
    }
    f.uses++;
    return f.id;
  };

  for (const it of live) {
    if (it.unit !== undefined || it.t === "text") continue;
    if (budget <= 0) {
      toTail(it);
      continue;
    }
    if (it.t === "path") {
      if (it.subs.length === 0) continue;
      const objs = pathObjects(c, it, it.subs, it.fill?.k === "shading" ? "Gradient" : it.fill ? "Shape" : "Line");
      if (!objs) {
        tooComplex(it);
        continue;
      }
      // a plain rectangle clipped by a rectangle: intersect the geometry
      let clipped = objs;
      if (it.clip && !it.clip.shape && objs.length === 1 && objs[0].kind === "rect" && !it.stroke && !clipIrrelevant(it, it.clip)) {
        const v = interBox(subsBox(it.subs), it.clip.box);
        const wb = toWorldBox(c, v);
        clipped = [{ ...objs[0], ...wb }];
        if (it.fill?.k === "shading") clipped = [{ ...clipped[0], fill: paintToFill(c, it.fill, v) } as VecObject];
      } else {
        const fid = clipFor(it, it.i);
        if (fid) clipped = objs.map((o) => ({ ...o, clip: { frameId: fid } }));
      }
      for (const o of clipped) slots.push({ k: "obj", order: it.i, obj: o });
      c.counts.vectors += clipped.length;
      budget -= clipped.length;
    } else if (it.t === "shade") {
      const region = it.clip?.shape ? it.clip.shape.map((s) => ({ ...s, closed: true })) : null;
      const rect = interBox(it.clip ? it.clip.box : page, page);
      if (boxEmpty(rect)) continue;
      const subs: DevSub[] = region ?? [{
        closed: true,
        nodes: [
          { x: rect.x0, y: rect.y0, h1: null, h2: null }, { x: rect.x1, y: rect.y0, h1: null, h2: null },
          { x: rect.x1, y: rect.y1, h1: null, h2: null }, { x: rect.x0, y: rect.y1, h1: null, h2: null },
        ],
      }];
      const objs = pathObjects(c, {
        t: "path", i: it.i, clip: null, bbox: subsBox(subs), subs, fill: { k: "shading", sh: it.sh, m: it.m },
        fillAlpha: it.alpha, stroke: null, strokeAlpha: 1, lineWidth: 0, cap: 0, join: 0, dash: null, evenOdd: !!it.clip?.evenOdd,
      } satisfies PathItem, subs, "Gradient");
      if (!objs) {
        tooComplex(it);
        continue;
      }
      for (const o of objs) slots.push({ k: "obj", order: it.i, obj: o });
      c.counts.vectors += objs.length;
      budget -= objs.length;
    } else if (it.t === "image") {
      const g = imageGeometry(it);
      let crop: Box | null = null;
      let fid: string | null = null;
      if (it.clip && !clipIrrelevant(it, it.clip)) {
        if (!it.clip.shape && g.req.mode === "upright" && g.rot === 0) crop = interBox(it.bbox, it.clip.box);
        else fid = clipFor(it, it.i);
      }
      const rect = crop ?? (g.req.mode === "bake" ? it.bbox : null);
      const w = rect ? rect.x1 - rect.x0 : g.w, h = rect ? rect.y1 - rect.y0 : g.h;
      const cx = rect ? (rect.x0 + rect.x1) / 2 : g.cx, cy = rect ? (rect.y0 + rect.y1) / 2 : g.cy;
      const obj: ImageObj = {
        id: uid(), name: "Image", kind: "image",
        x: r1(cx - w / 2 - c.ox), y: r1(cy - h / 2 - c.oy), w: Math.max(1, r1(w)), h: Math.max(1, r1(h)),
        rotation: rect ? 0 : g.rot, fill: "transparent", stroke: "none", strokeWidth: 0,
        opacity: Math.round(Math.max(0, Math.min(1, it.alpha)) * 100),
        src: "", naturalW: 1, naturalH: 1,
        ...(fid ? { clip: { frameId: fid } } : {}),
      };
      slots.push({ k: "image", order: it.i, obj, req: { ...g.req, rect: rect ?? it.bbox, src: it.src, m: it.m, crop } });
      c.counts.images++;
      budget--;
    }
  }

  // text: one object per block, above everything drawn before its last run
  let textBudget = textReserve + Math.max(0, budget);
  const byOp = new Map(textItems.map((t) => [t.i, t]));
  for (const b of blocks) {
    if (textBudget <= 0) {
      c.warnings.add("some text was flattened: the page has more objects than one design can hold");
      for (const i of b.ops) {
        const t = byOp.get(i);
        if (t && t.unit === undefined) toTail(t);
      }
      continue;
    }
    const o = textObject(c, b);
    if (!o) continue;
    for (const L of b.lines) for (const s of L.segs) {
      const k = `${s.style.font.source}→${s.style.font.key}`;
      const e = fonts.get(k) ?? { ...s.style.font, uses: 0 };
      e.uses++;
      fonts.set(k, e);
    }
    slots.push({ k: "obj", order: b.order, obj: o });
    textBudget--;
  }

  // raster tiles: one image slot per unit, at its first operator
  for (const u of units.values()) {
    if (!u.ops.length) continue;
    const bb = interBox(u.bbox, page);
    if (boxEmpty(bb)) continue;
    const pad = 1;
    const rb: Box = { x0: Math.max(0, Math.floor(bb.x0 - pad)), y0: Math.max(0, Math.floor(bb.y0 - pad)), x1: Math.min(opts.w, Math.ceil(bb.x1 + pad)), y1: Math.min(opts.h, Math.ceil(bb.y1 + pad)) };
    u.bbox = rb;
    tileReasons.set(u.reason, (tileReasons.get(u.reason) ?? 0) + 1);
    const wb = toWorldBox(c, rb);
    slots.push({
      k: "unit", order: Math.min(...u.ops), unit: u,
      obj: {
        id: uid(), name: `Flattened: ${u.reason} (not editable)`, kind: "image", ...wb, rotation: 0,
        fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100, src: "", naturalW: 1, naturalH: 1,
      },
    });
    c.counts.tiles++;
  }

  slots.sort((a, b) => a.order - b.order);
  return { slots, pageFill, counts: c.counts, tileReasons, fonts, warnings: c.warnings };
}
