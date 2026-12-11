// ============================================================================
// svgImport.ts — SVG file → editable VecObjects (plan: docs/vectorline-
// feature-upgrades.md, Pick 1). Two halves, same split as insertImage.ts:
//
//   parseSVG(text)             pure-ish parser (DOMParser; no store writes)
//   insertSvgObjects(parsed)   store commit: fit to page, fresh ids, ONE
//                              undo step, one group tag so the import moves
//                              as a block
//
// Supported subset (documented, never full conformance):
//   rect/circle/ellipse/line/polyline/polygon/path  → native kinds or paths
//   g / nested svg / a                              → recursed, CTM composed
//   linearGradient (objectBoundingBox)              → Gradient fill
//   text (single-line, font substituted)            → TextObj
//   image with a data: URL                          → ImageObj
// Everything else degrades: radial gradients → first-stop solid, <use>/CSS/
// unknown elements → skipped with a warning. The caller falls back to the
// old raster-<img> import when nothing usable parses.
//
// Security: the file is untrusted. DOMParser produces an inert document
// (scripts never run, nothing is injected into the live DOM); we only READ
// attributes, allowlist element names, and only accept data: image hrefs
// (isAllowedImageSrc). Size/element/node caps fail fast, never freeze.
// ============================================================================

import {
  uid, bezierToPath, INK,
  type VecObject, type PathObj, type TextObj, type ImageObj, type BezNode,
  type Gradient, type GradientStop,
} from "./types";
import { transformObject, NO_MIRROR, sanitizeGradient, isAllowedImageSrc } from "./types";
import { FONTS, DEFAULT_FONT, nearestWeight, syncTextBox, measureTextBlock } from "./text";
import { commitObjects } from "./insertImage";
import { useDoc, MAX_CANVAS_OBJECTS } from "../store/doc";

// ---------- caps: a hostile/pathological file degrades, never hangs ----------
const MAX_ELEMENTS = 5000; // walk guard (includes groups/defs)
const MAX_OBJECTS = 600; // drawables emitted per import

export interface ParsedSVG {
  /** Insert-ready objects, overall bbox normalized to (0,0). */
  objects: VecObject[];
  w: number;
  h: number;
  /** Human-readable degradation notes (deduped). */
  warnings: string[];
}

// ---------- 2×3 matrix [a b c d e f] (SVG order) ----------
type Mat = [number, number, number, number, number, number];
const IDENT: Mat = [1, 0, 0, 1, 0, 0];

const mmul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const mpoint = (m: Mat, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
});
/** Linear part only: for handle vectors (no translation). */
const mvec = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y, y: m[1] * x + m[3] * y });
/** Average scale factor: stroke widths/font sizes under this CTM. */
const mscale = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
/** Pure translate + positive axis scale: native rect/ellipse survive it. */
const isSimple = (m: Mat) =>
  Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && m[0] > 0 && m[3] > 0;

function parseTransform(raw: string | null): Mat {
  if (!raw) return IDENT;
  let m: Mat = IDENT;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t: RegExpExecArray | null;
  let guard = 0;
  while ((t = re.exec(raw)) && guard++ < 32) {
    const args = (t[2].match(/-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    const op = t[1];
    let n: Mat | null = null;
    if (op === "matrix" && args.length === 6) n = args as Mat;
    else if (op === "translate") n = [1, 0, 0, 1, args[0] ?? 0, args[1] ?? 0];
    else if (op === "scale") n = [args[0] ?? 1, 0, 0, args[1] ?? args[0] ?? 1, 0, 0];
    else if (op === "rotate") {
      const a = ((args[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(a), sin = Math.sin(a);
      n = [cos, sin, -sin, cos, 0, 0];
      if (args.length >= 3) {
        n = mmul(mmul([1, 0, 0, 1, args[1], args[2]], n), [1, 0, 0, 1, -args[1], -args[2]]);
      }
    } else if (op === "skewX") n = [1, 0, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (op === "skewY") n = [1, Math.tan(((args[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    if (n && n.every((v) => Number.isFinite(v))) m = mmul(m, n);
  }
  return m;
}

// ---------- colors: browser-normalized, cached ----------
let colorCtx: CanvasRenderingContext2D | null | undefined;
const colorCache = new Map<string, { hex: string; alpha: number } | null>();

/** Any CSS color → {#rrggbb, alpha 0..1}; null for invalid/none-like input. */
function parseColor(raw: string): { hex: string; alpha: number } | null {
  const key = raw.trim().toLowerCase();
  if (!key || key === "none" || key === "transparent") return null;
  const hit = colorCache.get(key);
  if (hit !== undefined) return hit;
  let out: { hex: string; alpha: number } | null = null;
  const hex6 = /^#([0-9a-f]{6})$/.exec(key);
  const hex3 = /^#([0-9a-f]{3})$/.exec(key);
  if (hex6) out = { hex: `#${hex6[1]}`, alpha: 1 };
  else if (hex3) out = { hex: `#${hex3[1][0]}${hex3[1][0]}${hex3[1][1]}${hex3[1][1]}${hex3[1][2]}${hex3[1][2]}`, alpha: 1 };
  else {
    try {
      if (colorCtx === undefined) colorCtx = document.createElement("canvas").getContext("2d");
      if (colorCtx) {
        // invalid assignments keep the previous value — seed a sentinel first
        colorCtx.fillStyle = "#010203";
        colorCtx.fillStyle = key;
        const v = String(colorCtx.fillStyle);
        if (v !== "#010203" || key === "#010203") {
          const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(v);
          if (m) {
            const h = (n: string) => Number(n).toString(16).padStart(2, "0");
            out = { hex: `#${h(m[1])}${h(m[2])}${h(m[3])}`, alpha: m[4] === undefined ? 1 : Number(m[4]) };
          } else if (/^#[0-9a-f]{6}$/.test(v)) out = { hex: v, alpha: 1 };
        }
      }
    } catch {
      out = null; // non-DOM environment: unknown formats stay invalid
    }
  }
  colorCache.set(key, out);
  return out;
}

// path data parsing lives in pathData.ts (shared with text-on-path and
// outlines, which must not pull this whole importer in eagerly)
export { parsePathData, SVG_MAX_BYTES } from "./pathData";
import { parsePathData, MAX_NODES, SVG_MAX_BYTES, type Sub } from "./pathData";

// ---------- gradients ----------
function collectGradients(doc: Document, warn: (m: string) => void): Map<string, Gradient> {
  const out = new Map<string, Gradient>();
  const els = Array.from(doc.querySelectorAll("linearGradient, radialGradient")).slice(0, 200);
  const byId = new Map<string, Element>();
  for (const el of els) {
    const id = el.getAttribute("id");
    if (id) byId.set(id, el);
  }
  const stopsOf = (el: Element, depth: number): GradientStop[] => {
    const own = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === "stop")
      .slice(0, 5)
      .map((s) => {
        const style = s.getAttribute("style") ?? "";
        const sc =
          /stop-color\s*:\s*([^;]+)/.exec(style)?.[1] ?? s.getAttribute("stop-color") ?? "#000";
        const c = parseColor(sc); // stop-opacity is dropped (solid-stop model)
        let off = parseFloat(s.getAttribute("offset") ?? "0");
        if ((s.getAttribute("offset") ?? "").includes("%")) off /= 100;
        return {
          offset: Number.isFinite(off) ? Math.min(1, Math.max(0, off)) : 0,
          color: c?.hex ?? "#000000",
        };
      });
    if (own.length) return own;
    // href inheritance (Illustrator/Inkscape exports): stops live on a parent
    const href = el.getAttribute("href") ?? el.getAttribute("xlink:href");
    if (href?.startsWith("#") && depth < 4) {
      const ref = byId.get(href.slice(1));
      if (ref) return stopsOf(ref, depth + 1);
    }
    return [];
  };
  for (const el of els) {
    const id = el.getAttribute("id");
    if (!id) continue;
    const stops = stopsOf(el, 0);
    if (stops.length < 2) continue;
    let angle = 90; // left → right (CSS semantics, see paint.ts vector())
    if (el.tagName.toLowerCase() === "lineargradient") {
      const f = (n: string, fb: number) => {
        const raw = el.getAttribute(n);
        if (raw == null) return fb;
        const v = parseFloat(raw);
        return Number.isFinite(v) ? (raw.includes("%") ? v / 100 : v) : fb;
      };
      const dx = f("x2", 1) - f("x1", 0);
      const dy = f("y2", 0) - f("y1", 0);
      angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
    } else {
      warn("radial gradients are approximated as linear");
    }
    const g = sanitizeGradient({ stops, angle });
    if (g) out.set(id, g);
  }
  return out;
}

// ---------- fonts ----------
export function mapFont(raw: string | undefined): string {
  if (!raw) return DEFAULT_FONT;
  // whole family names in stack order — a substring test maps "sans-serif"
  // to a serif and "SF Pro Display" to "Play"
  const fams = raw.split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, "").toLowerCase()).filter(Boolean);
  for (const fam of fams) {
    const hit = FONTS.find((f) => f.key.toLowerCase() === fam);
    if (hit) return hit.key;
  }
  for (const fam of fams) {
    if (/mono|courier|consolas/.test(fam)) return "JetBrains Mono";
    if (/cursive|script|brush/.test(fam)) return "Lobster";
    if (/condensed|impact|bebas/.test(fam)) return "Bebas Neue";
    if (/sans|arial|helvetica|verdana|segoe|system-ui/.test(fam)) return "Inter";
    if (/georgia|times|serif/.test(fam)) return "Merriweather";
  }
  return "Inter";
}

// ---------- the walk ----------
type Paint =
  | { kind: "color"; hex: string; alpha: number }
  | { kind: "grad"; g: Gradient }
  | { kind: "none" };

interface Inherit {
  ctm: Mat;
  fill: Paint;
  stroke: Paint;
  strokeWidth: number;
  opacity: number; // 0..1 accumulated
  dash: number[] | null; // user units
  fontSize: number;
  fontFamily?: string;
  fontWeight: number;
  anchor: "start" | "middle" | "end";
}

const SKIP_SILENT = new Set([
  "defs", "symbol", "clippath", "mask", "pattern", "marker", "metadata",
  "title", "desc", "lineargradient", "radialgradient", "stop", "filter",
]);
const CONTAINER = new Set(["g", "svg", "a", "switch"]);

interface Walker {
  objects: VecObject[];
  warnings: Set<string>;
  grads: Map<string, Gradient>;
  seen: number;
  baseName: string;
}

function styleProp(el: Element, name: string): string | undefined {
  const style = el.getAttribute("style");
  if (style) {
    const m = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(style);
    if (m) return m[1].trim();
  }
  return el.getAttribute(name) ?? undefined;
}

function paintOf(raw: string | undefined, inherit: Paint, w: Walker): Paint {
  if (raw === undefined || raw === "inherit") return inherit;
  const v = raw.trim();
  if (v === "none" || v === "transparent") return { kind: "none" };
  if (v === "currentColor") return { kind: "color", hex: INK, alpha: 1 };
  const url = /^url\(["']?#([^"')]+)["']?\)/.exec(v);
  if (url) {
    const g = w.grads.get(url[1]);
    if (g) return { kind: "grad", g };
    w.warnings.add("an unresolved paint reference became solid ink");
    return { kind: "color", hex: INK, alpha: 1 };
  }
  const c = parseColor(v);
  return c ? { kind: "color", hex: c.hex, alpha: c.alpha } : inherit;
}

const numAttr = (el: Element, name: string, fb: number): number => {
  const v = parseFloat(el.getAttribute(name) ?? "");
  return Number.isFinite(v) ? v : fb;
};

function inheritFrom(el: Element, p: Inherit, w: Walker): Inherit {
  const sw = styleProp(el, "stroke-width");
  const op = styleProp(el, "opacity");
  const fillOp = styleProp(el, "fill-opacity");
  const fs = styleProp(el, "font-size");
  const fw = styleProp(el, "font-weight");
  const ta = styleProp(el, "text-anchor");
  const dashRaw = styleProp(el, "stroke-dasharray");
  let dash = p.dash;
  if (dashRaw !== undefined) {
    const nums = (dashRaw.match(/[\d.]+/g) ?? []).map(Number).filter((n) => Number.isFinite(n) && n >= 0);
    dash = dashRaw.trim() === "none" || nums.length === 0 || nums.every((n) => n === 0) ? null : nums.slice(0, 8);
  }
  let opacity = p.opacity;
  const opv = op === undefined ? NaN : parseFloat(op);
  if (Number.isFinite(opv)) opacity *= Math.min(1, Math.max(0, opv));
  const fov = fillOp === undefined ? NaN : parseFloat(fillOp);
  if (Number.isFinite(fov)) opacity *= Math.min(1, Math.max(0, fov));
  const weightMap: Record<string, number> = { normal: 400, bold: 700, bolder: 700, lighter: 300 };
  const fwv = fw === undefined ? NaN : Number.isFinite(parseFloat(fw)) ? parseFloat(fw) : weightMap[fw] ?? NaN;
  return {
    ctm: mmul(p.ctm, parseTransform(el.getAttribute("transform"))),
    fill: paintOf(styleProp(el, "fill"), p.fill, w),
    stroke: paintOf(styleProp(el, "stroke"), p.stroke, w),
    strokeWidth: sw !== undefined && Number.isFinite(parseFloat(sw)) ? Math.max(0, parseFloat(sw)) : p.strokeWidth,
    opacity,
    dash,
    fontSize: fs !== undefined && Number.isFinite(parseFloat(fs)) ? parseFloat(fs) : p.fontSize,
    fontFamily: styleProp(el, "font-family") ?? p.fontFamily,
    fontWeight: Number.isFinite(fwv) ? fwv : p.fontWeight,
    anchor: ta === "middle" || ta === "end" ? ta : ta === "start" ? "start" : p.anchor,
  };
}

/** Base paint/geometry fields shared by every emitted object. */
function baseStyle(st: Inherit, w: Walker) {
  let fill: string | Gradient = "transparent";
  let alpha = 1;
  if (st.fill.kind === "color") {
    fill = st.fill.hex;
    alpha = st.fill.alpha;
  } else if (st.fill.kind === "grad") fill = st.fill.g;
  let stroke = "none";
  if (st.stroke.kind === "color") stroke = st.stroke.hex;
  else if (st.stroke.kind === "grad") {
    stroke = st.stroke.g.stops[0]?.color ?? INK;
    w.warnings.add("gradient strokes became solid");
  }
  const k = mscale(st.ctm);
  const strokeWidth = stroke === "none" ? 0 : Math.max(0, Math.round(st.strokeWidth * k * 100) / 100);
  if (st.fill.kind === "none" && st.stroke.kind === "color") alpha = st.stroke.alpha;
  const opacity = Math.round(Math.min(1, Math.max(0, st.opacity * alpha)) * 100);
  const strokeDash =
    st.dash && strokeWidth > 0
      ? st.dash.map((n) => Math.min(100, Math.round(((n * k) / strokeWidth) * 100) / 100))
      : undefined;
  return {
    fill, stroke, strokeWidth, opacity, rotation: 0,
    ...(strokeDash && strokeDash.some((n) => n > 0) ? { strokeDash } : {}),
  };
}

function objName(el: Element, w: Walker, fallback: string): string {
  const raw = el.getAttribute("id") ?? el.getAttribute("aria-label") ?? "";
  const clean = raw.replace(/^compose:/, "").replace(/[|]/g, " ").trim().slice(0, 48);
  return clean || `${w.baseName} ${fallback}`;
}

/** Subpaths (element-local) → one PathObj in user space. Single subpath gets
 *  editable nodes; multi-subpath keeps the full d (holes render via winding)
 *  and stays resizable through scaleAbsPathD in transformObject. */
function emitPath(subs: Sub[], el: Element, st: Inherit, w: Walker): PathObj | null {
  const mapped: Sub[] = subs.map((s) => ({
    closed: s.closed,
    nodes: s.nodes.map((n) => {
      const p = mpoint(st.ctm, n.x, n.y);
      return {
        x: p.x,
        y: p.y,
        h1: n.h1 ? mvec(st.ctm, n.h1.x, n.h1.y) : null,
        h2: n.h2 ? mvec(st.ctm, n.h2.x, n.h2.y) : null,
      };
    }),
  }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of mapped) {
    for (const n of s.nodes) {
      for (const pt of [
        { x: n.x, y: n.y },
        n.h1 ? { x: n.x + n.h1.x, y: n.y + n.h1.y } : null,
        n.h2 ? { x: n.x + n.h2.x, y: n.y + n.h2.y } : null,
      ]) {
        if (!pt) continue;
        x0 = Math.min(x0, pt.x);
        y0 = Math.min(y0, pt.y);
        x1 = Math.max(x1, pt.x);
        y1 = Math.max(y1, pt.y);
      }
    }
  }
  if (!Number.isFinite(x0)) return null;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const rel = mapped.map((s) => ({
    closed: s.closed,
    nodes: s.nodes.map((n) => ({
      x: r1(n.x - x0),
      y: r1(n.y - y0),
      h1: n.h1 ? { x: r1(n.h1.x), y: r1(n.h1.y) } : null,
      h2: n.h2 ? { x: r1(n.h2.x), y: r1(n.h2.y) } : null,
    })),
  }));
  const style = baseStyle(st, w);
  const single = rel.length === 1;
  // SVG fills open paths; our renderer needs a trailing Z. Auto-close is only
  // safe when there is no stroke (a Z would add a visible closing line).
  const hasOpen = rel.some((s) => !s.closed);
  const autoClose = hasOpen && style.fill !== "transparent" && style.stroke === "none";
  if (hasOpen && style.fill !== "transparent" && style.stroke !== "none") {
    w.warnings.add("open stroked paths lose their fill");
  }
  const d = rel.map((s) => bezierToPath(s.nodes, s.closed || autoClose)).join(" ");
  if (!d) return null;
  // fill="none" + no stroke is invisible in the source (Material icons open
  // with such a 24×24 bounding box): never turn it into solid ink
  if (style.fill === "transparent" && style.stroke === "none") return null;
  if ((styleProp(el, "fill-rule") ?? "") === "evenodd" && rel.length > 1) {
    w.warnings.add("even-odd holes may fill differently");
  }
  return {
    id: uid(),
    name: objName(el, w, "path"),
    kind: "path",
    x: r1(x0),
    y: r1(y0),
    w: Math.max(1, r1(x1 - x0)),
    h: Math.max(1, r1(y1 - y0)),
    ...style,
    fill: style.fill,
    d,
    ...(single ? { nodes: rel[0].nodes } : {}),
  };
}

const kappa = 0.5522847498;

/** Rounded-rect subpath in local coords (kappa quarter-arcs). */
function rectSub(x: number, y: number, w: number, h: number, rx: number, ry: number): Sub {
  if (rx <= 0 || ry <= 0) {
    return {
      closed: true,
      nodes: [
        { x, y, h1: null, h2: null },
        { x: x + w, y, h1: null, h2: null },
        { x: x + w, y: y + h, h1: null, h2: null },
        { x, y: y + h, h1: null, h2: null },
      ],
    };
  }
  const kx = rx * kappa, ky = ry * kappa;
  return {
    closed: true,
    nodes: [
      { x: x + rx, y, h1: { x: -kx, y: 0 }, h2: null },
      { x: x + w - rx, y, h1: null, h2: { x: kx, y: 0 } },
      { x: x + w, y: y + ry, h1: { x: 0, y: -ky }, h2: null },
      { x: x + w, y: y + h - ry, h1: null, h2: { x: 0, y: ky } },
      { x: x + w - rx, y: y + h, h1: { x: kx, y: 0 }, h2: null },
      { x: x + rx, y: y + h, h1: null, h2: { x: -kx, y: 0 } },
      { x, y: y + h - ry, h1: { x: 0, y: ky }, h2: null },
      { x, y: y + ry, h1: null, h2: { x: 0, y: -ky } },
    ],
  };
}

/** Full-curve closed ellipse subpath: 4 anchors + duplicate end anchor so the
 *  closing segment stays a curve (the engine's Z closes with a line). */
function ellipseSub(cx: number, cy: number, rx: number, ry: number): Sub {
  const kx = rx * kappa, ky = ry * kappa;
  return {
    closed: true,
    nodes: [
      { x: cx + rx, y: cy, h1: null, h2: { x: 0, y: ky } },
      { x: cx, y: cy + ry, h1: { x: kx, y: 0 }, h2: { x: -kx, y: 0 } },
      { x: cx - rx, y: cy, h1: { x: 0, y: ky }, h2: { x: 0, y: -ky } },
      { x: cx, y: cy - ry, h1: { x: -kx, y: 0 }, h2: { x: kx, y: 0 } },
      { x: cx + rx, y: cy, h1: { x: 0, y: -ky }, h2: null },
    ],
  };
}

function emitElement(el: Element, st: Inherit, w: Walker): void {
  const tag = el.tagName.toLowerCase();
  const push = (o: VecObject | null) => {
    if (o) w.objects.push(o);
  };
  switch (tag) {
    case "rect": {
      const x = numAttr(el, "x", 0), y = numAttr(el, "y", 0);
      const rw = numAttr(el, "width", 0), rh = numAttr(el, "height", 0);
      if (rw <= 0 || rh <= 0) return;
      let rx = numAttr(el, "rx", NaN), ry = numAttr(el, "ry", NaN);
      if (!Number.isFinite(rx)) rx = Number.isFinite(ry) ? ry : 0;
      if (!Number.isFinite(ry)) ry = rx;
      rx = Math.min(rx, rw / 2);
      ry = Math.min(ry, rh / 2);
      if (isSimple(st.ctm) && Math.abs(rx - ry) < 0.01) {
        const p = mpoint(st.ctm, x, y);
        const k = mscale(st.ctm);
        push({
          id: uid(), name: objName(el, w, "rect"), kind: "rect",
          x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
          w: Math.max(1, Math.round(rw * st.ctm[0] * 10) / 10),
          h: Math.max(1, Math.round(rh * st.ctm[3] * 10) / 10),
          rx: Math.round(rx * k * 10) / 10,
          ...baseStyle(st, w),
        });
        return;
      }
      push(emitPath([rectSub(x, y, rw, rh, rx, ry)], el, st, w));
      return;
    }
    case "circle":
    case "ellipse": {
      const cx = numAttr(el, "cx", 0), cy = numAttr(el, "cy", 0);
      const r = numAttr(el, "r", 0);
      const rx = tag === "circle" ? r : numAttr(el, "rx", 0);
      const ry = tag === "circle" ? r : numAttr(el, "ry", 0);
      if (rx <= 0 || ry <= 0) return;
      if (isSimple(st.ctm)) {
        const p = mpoint(st.ctm, cx - rx, cy - ry);
        push({
          id: uid(), name: objName(el, w, tag), kind: "ellipse",
          x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
          w: Math.max(1, Math.round(2 * rx * st.ctm[0] * 10) / 10),
          h: Math.max(1, Math.round(2 * ry * st.ctm[3] * 10) / 10),
          ...baseStyle(st, w),
        });
        return;
      }
      push(emitPath([ellipseSub(cx, cy, rx, ry)], el, st, w));
      return;
    }
    case "line": {
      const p1 = mpoint(st.ctm, numAttr(el, "x1", 0), numAttr(el, "y1", 0));
      const p2 = mpoint(st.ctm, numAttr(el, "x2", 0), numAttr(el, "y2", 0));
      const style = baseStyle(st, w);
      if (style.stroke === "none") return; // invisible
      // LineObj's w/h are a signed vector, but transformObject clamps them to
      // ≥1 — a negative-direction line would corrupt on resize. Keep native
      // only when the vector is non-negative; otherwise a 2-node path.
      const dw = p2.x - p1.x, dh = p2.y - p1.y;
      if (dw >= 0 && dh >= 0) {
        push({
          id: uid(), name: objName(el, w, "line"), kind: "line",
          x: Math.round(p1.x * 10) / 10, y: Math.round(p1.y * 10) / 10,
          w: Math.round(dw * 10) / 10, h: Math.round(dh * 10) / 10,
          ...style,
          fill: "transparent",
        });
        return;
      }
      push(emitPath(
        [{ nodes: [
          { x: numAttr(el, "x1", 0), y: numAttr(el, "y1", 0), h1: null, h2: null },
          { x: numAttr(el, "x2", 0), y: numAttr(el, "y2", 0), h1: null, h2: null },
        ], closed: false }],
        el, st, w
      ));
      return;
    }
    case "polyline":
    case "polygon": {
      const nums = (el.getAttribute("points")?.match(/-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
      const nodes: BezNode[] = [];
      for (let i = 0; i + 1 < nums.length && nodes.length < MAX_NODES; i += 2) {
        nodes.push({ x: nums[i], y: nums[i + 1], h1: null, h2: null });
      }
      if (nodes.length < 2) return;
      push(emitPath([{ nodes, closed: tag === "polygon" }], el, st, w));
      return;
    }
    case "path": {
      const subs = parsePathData(el.getAttribute("d") ?? "");
      if (!subs || subs.length === 0) {
        w.warnings.add("a path was too complex or malformed and was skipped");
        return;
      }
      push(emitPath(subs, el, st, w));
      return;
    }
    case "text": {
      const raw = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!raw) return;
      if (el.querySelector("tspan[x], tspan[y], tspan[dy]")) {
        w.warnings.add("multi-line text was flattened to one line");
      }
      const k = mscale(st.ctm);
      const fontFamily = mapFont(st.fontFamily);
      if (st.fontFamily && !FONTS.some((f) => st.fontFamily!.toLowerCase().includes(f.key.toLowerCase()))) {
        w.warnings.add("fonts were substituted with bundled families");
      }
      const fontSize = Math.max(4, Math.round(st.fontSize * k * 10) / 10);
      const fontWeight = nearestWeight(fontFamily, st.fontWeight);
      const style = baseStyle(st, w);
      // fill="none" with no stroke is invisible text in the source: skip it
      // (an outlined-only run still imports, as solid ink)
      if (style.fill === "transparent" && style.stroke === "none") return;
      const text = raw.slice(0, 500);
      const box = measureTextBlock({ lines: [text], fontSize, fontWeight, fontFamily });
      const p = mpoint(st.ctm, numAttr(el, "x", 0), numAttr(el, "y", 0));
      if (!isSimple(st.ctm)) w.warnings.add("rotated/skewed text was placed upright");
      const anchorDx = st.anchor === "middle" ? box.w / 2 : st.anchor === "end" ? box.w : 0;
      const o: TextObj = {
        id: uid(), name: objName(el, w, "text"), kind: "text",
        x: Math.round((p.x - anchorDx) * 10) / 10,
        // SVG y is the baseline; the renderer draws at y + fontSize*0.85
        y: Math.round((p.y - fontSize * 0.85) * 10) / 10,
        w: box.w, h: box.h,
        ...style,
        fill: typeof style.fill === "string" && style.fill === "transparent" ? INK : style.fill,
        stroke: "none", strokeWidth: 0,
        text, lines: [text], wrapW: null,
        fontSize, fontWeight, fontFamily,
      };
      const sync = syncTextBox(o);
      w.objects.push({ ...o, ...sync });
      return;
    }
    case "image": {
      const href = el.getAttribute("href") ?? el.getAttribute("xlink:href") ?? "";
      const iw = numAttr(el, "width", 0), ih = numAttr(el, "height", 0);
      if (!href.startsWith("data:image/") || !isAllowedImageSrc(href) || iw <= 0 || ih <= 0) {
        w.warnings.add("linked images were skipped (only embedded data URLs import)");
        return;
      }
      if (href.length > 4_000_000) {
        w.warnings.add("an embedded image was too large and was skipped");
        return;
      }
      const p = mpoint(st.ctm, numAttr(el, "x", 0), numAttr(el, "y", 0));
      const o: ImageObj = {
        id: uid(), name: objName(el, w, "image"), kind: "image",
        x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10,
        w: Math.max(1, Math.round(iw * (isSimple(st.ctm) ? st.ctm[0] : mscale(st.ctm)) * 10) / 10),
        h: Math.max(1, Math.round(ih * (isSimple(st.ctm) ? st.ctm[3] : mscale(st.ctm)) * 10) / 10),
        rotation: 0, fill: "transparent", stroke: "none", strokeWidth: 0,
        opacity: Math.round(st.opacity * 100),
        src: href, naturalW: Math.round(iw), naturalH: Math.round(ih),
      };
      w.objects.push(o);
      return;
    }
  }
}

function walk(el: Element, p: Inherit, w: Walker): void {
  if (++w.seen > MAX_ELEMENTS || w.objects.length >= MAX_OBJECTS) return;
  const tag = el.tagName.toLowerCase();
  if (SKIP_SILENT.has(tag)) return;
  if (tag === "script" || tag === "foreignobject" || tag.startsWith("animate") || tag === "set") {
    w.warnings.add("active content (scripts/animation/foreignObject) was ignored");
    return;
  }
  if (tag === "style") {
    w.warnings.add("CSS style rules are not applied (inline styles and attributes only)");
    return;
  }
  if (tag === "use") {
    w.warnings.add("<use> references were skipped");
    return;
  }
  const disp = styleProp(el, "display");
  const vis = styleProp(el, "visibility");
  if (disp === "none" || vis === "hidden" || vis === "collapse") return;
  let st = inheritFrom(el, p, w);
  // a nested <svg> is a new viewport: its x/y/width/height/viewBox map its
  // children into the parent user space
  if (tag === "svg") st = { ...st, ctm: mmul(st.ctm, viewportMatrix(el, false)) };
  if (CONTAINER.has(tag)) {
    for (const child of Array.from(el.children)) walk(child, st, w);
    return;
  }
  emitElement(el, st, w);
}

/**
 * User-space mapping of an <svg> viewport: viewBox establishes user units and
 * width/height (when they parse) scale them, uniformly (preserveAspectRatio
 * meet). Percent/missing sizes keep viewBox units. Only a nested svg is
 * offset by its x/y (the outermost one ignores them).
 */
function viewportMatrix(el: Element, isRoot: boolean): Mat {
  const ox = isRoot ? 0 : numAttr(el, "x", 0), oy = isRoot ? 0 : numAttr(el, "y", 0);
  let m: Mat = [1, 0, 0, 1, ox, oy];
  const vb = (el.getAttribute("viewBox")?.match(/-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    const aw = parseFloat(el.getAttribute("width") ?? "");
    const ah = parseFloat(el.getAttribute("height") ?? "");
    const pctW = (el.getAttribute("width") ?? "").includes("%");
    const pctH = (el.getAttribute("height") ?? "").includes("%");
    const sx = Number.isFinite(aw) && aw > 0 && !pctW ? aw / vb[2] : null;
    const sy = Number.isFinite(ah) && ah > 0 && !pctH ? ah / vb[3] : null;
    // a lone width/height sets the scale
    const k = sx !== null && sy !== null ? Math.min(sx, sy) : sx ?? sy ?? 1;
    m = mmul(m, mmul([k, 0, 0, k, 0, 0], [1, 0, 0, 1, -vb[0], -vb[1]]));
  }
  return m;
}

/** Parse an SVG document into insert-ready objects. Returns null when the
 *  text is not usable SVG at all (caller falls back to raster import). */
export function parseSVG(text: string, baseName = "svg"): ParsedSVG | null {
  if (typeof text !== "string" || text.length === 0 || text.length > SVG_MAX_BYTES) return null;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, "image/svg+xml");
  } catch {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return null;
  const w: Walker = {
    objects: [],
    warnings: new Set(),
    grads: new Map(),
    seen: 0,
    baseName: baseName.slice(0, 24) || "svg",
  };
  w.grads = collectGradients(doc, (m) => w.warnings.add(m));

  const ctm = viewportMatrix(root, true);
  const start: Inherit = {
    ctm,
    fill: { kind: "color", hex: "#000000", alpha: 1 }, // SVG default paint
    stroke: { kind: "none" },
    strokeWidth: 1,
    opacity: 1,
    dash: null,
    fontSize: 16,
    fontWeight: 400,
    anchor: "start",
  };
  // the root svg's own transform/styles apply to children
  const rootState = inheritFrom(root, { ...start, ctm }, w);
  for (const child of Array.from(root.children)) walk(child, rootState, w);
  if (w.seen > MAX_ELEMENTS || w.objects.length >= MAX_OBJECTS) {
    w.warnings.add(`large file truncated (${MAX_OBJECTS} object max)`);
  }
  if (w.objects.length === 0) return null;

  // normalize: overall bbox lands at (0,0)
  const x0 = Math.min(...w.objects.map((o) => o.x));
  const y0 = Math.min(...w.objects.map((o) => o.y));
  const x1 = Math.max(...w.objects.map((o) => o.x + o.w));
  const y1 = Math.max(...w.objects.map((o) => o.y + o.h));
  for (const o of w.objects) {
    o.x = Math.round((o.x - x0) * 10) / 10;
    o.y = Math.round((o.y - y0) * 10) / 10;
  }
  return {
    objects: w.objects,
    w: Math.max(1, Math.round((x1 - x0) * 10) / 10),
    h: Math.max(1, Math.round((y1 - y0) * 10) / 10),
    warnings: [...w.warnings],
  };
}

// ---------- store insert ----------
export interface SvgInsertResult {
  /** objects actually inserted (0 = canvas full) */
  count: number;
  /** objects the parse produced (count < total = cap-trimmed) */
  total: number;
}

/**
 * Insert parsed SVG objects centred on `at` (world coords; the page centre is
 * the origin), fit-down to 90% of the page, grouped when more than one object
 * so the import moves as a block. ONE undo step.
 */
export function insertSvgObjects(
  parsed: ParsedSVG,
  opts: { at?: { x: number; y: number } } = {}
): SvgInsertResult {
  const st = useDoc.getState();
  const room = MAX_CANVAS_OBJECTS - st.objects.length;
  const total = parsed.objects.length;
  if (room <= 0) return { count: 0, total };

  // fit-down only (never upscale): oversized art lands at 90% of the page
  const k = Math.min(1, (st.page.w * 0.9) / parsed.w, (st.page.h * 0.9) / parsed.h);
  const fw = parsed.w * k, fh = parsed.h * k;
  const cx = opts.at?.x ?? 0, cy = opts.at?.y ?? 0;
  const a = { x: 0, y: 0, w: parsed.w, h: parsed.h };
  const b = { x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh };

  const liveIds = new Set(st.objects.map((o) => o.id));
  const groupId = total > 1 ? uid() : undefined;
  const out: VecObject[] = [];
  for (const src of parsed.objects.slice(0, room)) {
    // unscaled: pure offset (keeps every d/node byte identical to the parse)
    let o: VecObject =
      k === 1
        ? { ...src, x: src.x + b.x, y: src.y + b.y }
        : transformObject(src, a, b, NO_MIRROR);
    if (k !== 1 && o.kind === "text") o = { ...o, ...syncTextBox(o) }; // re-measure scaled fonts
    let id = o.id;
    while (liveIds.has(id)) id = uid();
    liveIds.add(id);
    o = { ...o, id, ...(groupId ? { groupId } : {}) };
    out.push(o);
  }
  if (out.length === 0) return { count: 0, total };
  commitObjects([...st.objects, ...out], out.map((o) => o.id));
  return { count: out.length, total };
}
