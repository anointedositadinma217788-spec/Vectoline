// ============================================================================
// interpret.ts — pdf.js operator list → device-space scene (pure, no DOM).
//
// Replays the subset of the PDF graphics model Vectorline can map:
//   q/Q + cm (CTM stack), form XObjects, colours (pdf.js hands us #rrggbb for
//   every colour space), fill/stroke alpha, line width/cap/join/dash, clipping
//   paths, text state (Tm, Tc, Tw, Tz, TL, Ts, Tr) and glyph advances, images,
//   axial/radial shadings, transparency groups, soft masks, optional content.
//
// Output is in DEVICE space: page pixels, top-left origin, the viewport's
// transform already applied (one matrix for page origin, crop box, rotation
// and UserUnit — never per-object flips).
//
// Anything the canvas model can't hold natively (tiling patterns, mesh
// shadings, Type3/vertical text, soft-masked content, text used as a clip…)
// is tagged with a raster UNIT: build.ts later renders exactly those paint
// operators, isolated, onto a transparent tile (raster.ts) at their place in
// the drawing order. No full-page screenshot, no duplicated background.
// ============================================================================

import { DRAW_OPS, type OpsTable } from "./pdfjs";

export type Mat = [number, number, number, number, number, number];
export const IDENT: Mat = [1, 0, 0, 1, 0, 0];

/** m·n: apply n first, then m (pdf.js / canvas transform order). */
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export const vec = (m: Mat, x: number, y: number) => ({ x: m[0] * x + m[2] * y, y: m[1] * x + m[3] * y });
export const det = (m: Mat) => m[0] * m[3] - m[1] * m[2];
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(det(m))) || 0;

const asMat = (v: unknown): Mat | null => {
  if (!v || typeof v !== "object") return null;
  const a = v as ArrayLike<number>;
  const m = [a[0], a[1], a[2], a[3], a[4], a[5]] as Mat;
  return m.every((n) => typeof n === "number" && Number.isFinite(n)) ? m : null;
};

// ---------- geometry ----------
export interface Pt { x: number; y: number }
export interface DevNode { x: number; y: number; h1: Pt | null; h2: Pt | null }
export interface DevSub { closed: boolean; nodes: DevNode[] }
export interface Box { x0: number; y0: number; x1: number; y1: number }

export const EMPTY_BOX: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
export const boxEmpty = (b: Box) => !(b.x1 > b.x0 && b.y1 > b.y0);
export const unionBox = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export const interBox = (a: Box, b: Box): Box => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
export const boxContains = (outer: Box, inner: Box, tol = 0.5) =>
  inner.x0 >= outer.x0 - tol && inner.y0 >= outer.y0 - tol && inner.x1 <= outer.x1 + tol && inner.y1 <= outer.y1 + tol;
const ptsBox = (pts: Pt[]): Box => {
  let b = { ...EMPTY_BOX };
  for (const p of pts) b = { x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) };
  return b;
};
export function subsBox(subs: DevSub[]): Box {
  const pts: Pt[] = [];
  for (const s of subs) {
    for (const n of s.nodes) {
      pts.push(n);
      if (n.h1) pts.push({ x: n.x + n.h1.x, y: n.y + n.h1.y });
      if (n.h2) pts.push({ x: n.x + n.h2.x, y: n.y + n.h2.y });
    }
  }
  return ptsBox(pts);
}

/** One closed, axis-aligned, straight 4-corner subpath (the common clip). */
export function isAxisRect(subs: DevSub[]): boolean {
  if (subs.length !== 1) return false;
  const s = subs[0];
  let ns = s.nodes;
  if (ns.some((n) => n.h1 || n.h2)) return false;
  if (ns.length === 5 && Math.abs(ns[4].x - ns[0].x) < 0.01 && Math.abs(ns[4].y - ns[0].y) < 0.01) ns = ns.slice(0, 4);
  if (ns.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const a = ns[i], b = ns[(i + 1) % 4];
    if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) return false;
  }
  return true;
}

// ---------- paint ----------
/** pdf.js shading IR: ["RadialAxial", "axial"|"radial", bbox, stops, p0, p1, r0, r1]. */
export interface AxialRadial {
  type: "axial" | "radial";
  stops: [number, string][];
  p0: [number, number];
  p1: [number, number];
  r0: number;
  r1: number;
}
export type Paint =
  | { k: "rgb"; hex: string }
  | { k: "shading"; sh: AxialRadial; m: Mat } // shading space → device
  | { k: "tiling" }
  | { k: "mesh" }
  | { k: "none" };

export interface ClipState {
  box: Box;
  /** The innermost non-rectangular clip outline (device), null = box only. */
  shape: DevSub[] | null;
  evenOdd: boolean;
  /** Two non-rect clips were nested: the outer one is dropped (warned). */
  approx: boolean;
}

// ---------- text ----------
export interface FontInfoLite {
  /** Font family/style as best known: "Montserrat SemiBold", "Liberation Sans Bold"… */
  name: string;
  fallback: "serif" | "sans-serif" | "monospace" | "cursive" | string;
  bold: boolean;
  black: boolean;
  italic: boolean;
  fontMatrix: Mat;
  vertical: boolean;
  type3: boolean;
}
export interface GlyphPos { ch: string; s: number; e: number }
export interface TextRun {
  block: number;
  font: FontInfoLite | null;
  /** device px: pen position where the run's first glyph starts */
  origin: Pt;
  /** unit baseline direction and unit "up" (towards ascenders), device space */
  dir: Pt;
  up: Pt;
  /** em size in device px */
  size: number;
  glyphs: GlyphPos[];
  fill: Paint | null;
  stroke: Paint | null;
  strokeWidth: number;
  alpha: number;
  /** glyphs with no Unicode mapping (never invented) */
  unmapped: number;
  skewed: boolean;
}

// ---------- scene ----------
interface ItemBase { i: number; clip: ClipState | null; bbox: Box; unit?: number }
export interface PathItem extends ItemBase {
  t: "path";
  subs: DevSub[];
  fill: Paint | null;
  fillAlpha: number;
  stroke: Paint | null;
  strokeAlpha: number;
  lineWidth: number; // device px
  cap: 0 | 1 | 2;
  join: 0 | 1 | 2;
  dash: number[] | null; // device px
  evenOdd: boolean;
}
export interface TextItem extends ItemBase { t: "text"; run: TextRun }
export type ImageSrc =
  | { k: "xobject"; objId: string }
  | { k: "inline"; data: unknown }
  | { k: "mask"; data: unknown; color: string };
export interface ImageItem extends ItemBase { t: "image"; src: ImageSrc; m: Mat; alpha: number }
export interface ShadeItem extends ItemBase { t: "shade"; sh: AxialRadial; m: Mat; alpha: number }
export type Item = PathItem | TextItem | ImageItem | ShadeItem;

export interface RasterUnit {
  id: number;
  reason: string;
  ops: number[];
  bbox: Box;
}

export interface SceneStats {
  paths: number;
  textRuns: number;
  images: number;
  shadings: number;
  invisibleText: number;
  hiddenByLayers: number;
  blendModes: number;
  softMasks: number;
  tilingPatterns: number;
  meshShadings: number;
  type3Text: number;
  verticalText: number;
  textClips: number;
  nestedClips: number;
}

export interface Scene {
  width: number;
  height: number;
  items: Item[];
  units: Map<number, RasterUnit>;
  /** indices of visible paint operators: the raster filter drops these unless
   *  they belong to the unit being drawn (everything else = state, kept) */
  paintOps: Set<number>;
  stats: SceneStats;
  warnings: Set<string>;
  /** operator list was longer than the walk budget */
  truncated: boolean;
}

export interface InterpretInput {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<unknown>;
  ops: OpsTable;
  /** viewport.transform: PDF user space → device px (flip, crop, rotation) */
  viewport: { transform: ArrayLike<number>; width: number; height: number };
  font: (ref: string) => FontInfoLite | null;
  /** pdf.js objs lookup for shading patterns */
  shading: (objId: string) => unknown;
  /** optional content (layers): false = hidden */
  isVisible?: (props: unknown) => boolean;
  /** walk budget (operators) */
  maxOps?: number;
}

interface Gs {
  ctm: Mat;
  /** pattern space for setFillColorN shadings: the page / form base */
  base: Mat;
  fill: Paint;
  stroke: Paint;
  fillAlpha: number;
  strokeAlpha: number;
  /** alpha of enclosing transparency groups (approximation: multiplied in) */
  groupAlpha: number;
  lw: number;
  cap: 0 | 1 | 2;
  join: 0 | 1 | 2;
  dash: number[] | null;
  clip: ClipState | null;
  /** inside a soft-mask's own content: draws the mask, never visible */
  maskContent: boolean;
  /** content under an active soft mask / knockout / text clip → this unit */
  forceUnit: number | null;
  font: string | null;
  fontSize: number;
  fontDir: 1 | -1;
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  leading: number;
  rise: number;
  mode: number;
}

const LIGATURES: Record<string, string> = { "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st" };

const shadingFrom = (ir: unknown): AxialRadial | "mesh" | null => {
  if (!Array.isArray(ir)) return null;
  if (ir[0] === "Mesh") return "mesh";
  if (ir[0] !== "RadialAxial") return null;
  const type = ir[1] === "radial" ? "radial" : ir[1] === "axial" ? "axial" : null;
  const stops = Array.isArray(ir[3])
    ? (ir[3] as unknown[]).filter((s): s is [number, string] => Array.isArray(s) && typeof s[0] === "number" && typeof s[1] === "string")
    : [];
  const p0 = ir[4] as [number, number], p1 = ir[5] as [number, number];
  if (!type || stops.length === 0 || !Array.isArray(p0) || !Array.isArray(p1)) return null;
  return { type, stops, p0: [Number(p0[0]), Number(p0[1])], p1: [Number(p1[0]), Number(p1[1])], r0: Number(ir[6]) || 0, r1: Number(ir[7]) || 0 };
};

export function interpret(input: InterpretInput): Scene {
  const O = input.ops;
  const VT = asMat(input.viewport.transform) ?? IDENT;
  const scene: Scene = {
    width: input.viewport.width,
    height: input.viewport.height,
    items: [],
    units: new Map(),
    paintOps: new Set(),
    stats: {
      paths: 0, textRuns: 0, images: 0, shadings: 0, invisibleText: 0, hiddenByLayers: 0, blendModes: 0,
      softMasks: 0, tilingPatterns: 0, meshShadings: 0, type3Text: 0, verticalText: 0, textClips: 0, nestedClips: 0,
    },
    warnings: new Set(),
    truncated: false,
  };
  const pageBox: Box = { x0: 0, y0: 0, x1: input.viewport.width, y1: input.viewport.height };

  let gs: Gs = {
    ctm: IDENT, base: IDENT, fill: { k: "rgb", hex: "#000000" }, stroke: { k: "rgb", hex: "#000000" },
    fillAlpha: 1, strokeAlpha: 1, groupAlpha: 1, lw: 1, cap: 0, join: 0, dash: null, clip: null,
    maskContent: false, forceUnit: null,
    font: null, fontSize: 0, fontDir: 1, charSpacing: 0, wordSpacing: 0, hScale: 1, leading: 0, rise: 0, mode: 0,
  };
  const stack: Gs[] = [];
  /** optional content: one flag per marked-content level */
  const mcVisible: boolean[] = [];
  const visible = () => mcVisible.every(Boolean);

  // text object state (not part of q/Q in PDF)
  let tm: Mat = IDENT;
  let tx = 0, ty = 0, lineX = 0, lineY = 0;
  let block = 0;
  /** runs of the current BT block that need a raster unit as a whole */
  let blockUnitReason: string | null = null;
  let blockItems: TextItem[] = [];

  let nextUnit = 1;
  const newUnit = (reason: string): number => {
    const id = nextUnit++;
    scene.units.set(id, { id, reason, ops: [], bbox: { ...EMPTY_BOX } });
    return id;
  };
  const joinUnit = (it: Item, unit: number) => {
    const u = scene.units.get(unit);
    if (!u) return;
    it.unit = unit;
    u.ops.push(it.i);
    const vis = it.clip ? interBox(it.bbox, it.clip.box) : it.bbox;
    u.bbox = unionBox(u.bbox, boxEmpty(vis) ? it.bbox : vis);
  };
  const push = (it: Item, unitReason?: string) => {
    if (!visible()) {
      scene.stats.hiddenByLayers++;
      return;
    }
    scene.paintOps.add(it.i);
    scene.items.push(it);
    if (gs.forceUnit !== null) joinUnit(it, gs.forceUnit);
    else if (unitReason) joinUnit(it, newUnit(unitReason));
  };

  const device = () => mul(VT, gs.ctm);

  const pathFrom = (buf: unknown, m: Mat): DevSub[] => {
    const data = buf as ArrayLike<number> | null | undefined;
    const subs: DevSub[] = [];
    if (!data || typeof data.length !== "number") return subs;
    let cur: DevSub | null = null;
    let start: Pt | null = null;
    const last = () => (cur && cur.nodes.length ? cur.nodes[cur.nodes.length - 1] : null);
    const P = (x: number, y: number) => apply(m, x, y);
    let i = 0;
    const n = data.length;
    let guard = 0;
    while (i < n && guard++ < 400000) {
      const op = data[i++];
      if (op === DRAW_OPS.moveTo) {
        const p = P(data[i++], data[i++]);
        cur = { closed: false, nodes: [{ x: p.x, y: p.y, h1: null, h2: null }] };
        subs.push(cur);
        start = p;
      } else if (op === DRAW_OPS.lineTo) {
        const p = P(data[i++], data[i++]);
        if (!cur) {
          cur = { closed: false, nodes: [] };
          subs.push(cur);
        }
        cur.nodes.push({ x: p.x, y: p.y, h1: null, h2: null });
      } else if (op === DRAW_OPS.curveTo) {
        const c1 = P(data[i++], data[i++]), c2 = P(data[i++], data[i++]), p = P(data[i++], data[i++]);
        const prev = last();
        if (!cur || !prev) {
          cur = { closed: false, nodes: [{ x: p.x, y: p.y, h1: null, h2: null }] };
          subs.push(cur);
          continue;
        }
        prev.h2 = { x: c1.x - prev.x, y: c1.y - prev.y };
        cur.nodes.push({ x: p.x, y: p.y, h1: { x: c2.x - p.x, y: c2.y - p.y }, h2: null });
      } else if (op === DRAW_OPS.quadraticCurveTo) {
        const q = P(data[i++], data[i++]), p = P(data[i++], data[i++]);
        const prev = last();
        if (!cur || !prev) continue;
        // quadratic → cubic: controls at 2/3 towards the quad control
        prev.h2 = { x: ((q.x - prev.x) * 2) / 3, y: ((q.y - prev.y) * 2) / 3 };
        cur.nodes.push({ x: p.x, y: p.y, h1: { x: ((q.x - p.x) * 2) / 3, y: ((q.y - p.y) * 2) / 3 }, h2: null });
      } else if (op === DRAW_OPS.closePath) {
        if (cur) {
          cur.closed = true;
          // the pen returns to the subpath start: a following lineTo starts there
          if (start) {
            const s = start;
            cur = { closed: false, nodes: [] };
            subs.push(cur);
            cur.nodes.push({ x: s.x, y: s.y, h1: null, h2: null });
          }
        }
      } else {
        break; // unknown sub-op: stop rather than misread the buffer
      }
    }
    // drop empty / single-point leftovers (the auto-started sub after a close)
    return subs.filter((s) => s.nodes.length >= 2 || (s.nodes.length === 1 && s.closed));
  };

  const addClip = (subs: DevSub[], evenOdd: boolean) => {
    if (subs.length === 0) return;
    const box = subsBox(subs);
    const prev = gs.clip;
    const nb = prev ? interBox(prev.box, box) : box;
    const rect = isAxisRect(subs);
    let shape = prev?.shape ?? null;
    let eo = prev?.evenOdd ?? false;
    let approx = prev?.approx ?? false;
    if (!rect) {
      if (shape) {
        approx = true;
        scene.stats.nestedClips++;
      }
      shape = subs;
      eo = evenOdd;
    }
    gs.clip = { box: nb, shape, evenOdd: eo, approx };
  };

  const strokeSpec = (): { lw: number; dash: number[] | null } => {
    const k = scaleOf(device());
    const lw = gs.lw > 0 ? gs.lw * k : 0.75; // 0 = thinnest line the device can draw
    const dash = gs.dash && gs.dash.length && gs.dash.some((d) => d > 0) ? gs.dash.map((d) => d * k) : null;
    return { lw, dash };
  };

  const paintFromColorN = (args: unknown[], forFill: boolean): Paint => {
    const ir = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
    if (ir[0] === "TilingPattern") {
      scene.stats.tilingPatterns++;
      return { k: "tiling" };
    }
    if (ir[0] === "Shading") {
      const sh = shadingFrom(input.shading(String(ir[1])));
      if (sh === "mesh") {
        scene.stats.meshShadings++;
        return { k: "mesh" };
      }
      if (!sh) return forFill ? { k: "rgb", hex: "#000000" } : { k: "none" };
      const pm = asMat(ir[2]) ?? IDENT;
      return { k: "shading", sh, m: mul(VT, mul(gs.base, pm)) };
    }
    return { k: "none" };
  };

  const unitReasonForPaint = (p: Paint | null): string | null =>
    p?.k === "tiling" ? "pattern fill" : p?.k === "mesh" ? "mesh gradient" : null;

  const showText = (i: number, glyphs: unknown) => {
    if (!Array.isArray(glyphs) || !gs.font) return;
    const font = input.font(gs.font);
    const fontMatrix = font?.fontMatrix ?? [0.001, 0, 0, 0.001, 0, 0];
    const size = gs.fontSize;
    if (!size) return;
    const vertical = !!font?.vertical;
    const hs = gs.hScale * gs.fontDir;
    const advScale = size * fontMatrix[0];
    const T = mul(device(), tm);
    let x = 0;
    const positions: GlyphPos[] = [];
    const startPen = apply(T, tx, ty + gs.rise);
    const dirV = vec(T, hs >= 0 ? 1 : -1, 0);
    const upV = vec(T, 0, 1);
    const dl = Math.hypot(dirV.x, dirV.y) || 1, ul = Math.hypot(upV.x, upV.y) || 1;
    const dir = { x: dirV.x / dl, y: dirV.y / dl };
    // device y grows down; the em "up" vector (glyph y+) maps through T
    const up = { x: upV.x / ul, y: upV.y / ul };
    const devSize = size * ul;
    let unmapped = 0;
    for (const g of glyphs as unknown[]) {
      if (typeof g === "number") {
        x += (vertical ? 1 : -1) * g * size / 1000;
        continue;
      }
      const gl = g as { unicode?: string; width?: number; isSpace?: boolean; vmetric?: number[] };
      const spacing = (gl.isSpace ? gs.wordSpacing : 0) + gs.charSpacing;
      const w = vertical && Array.isArray(gl.vmetric) ? -gl.vmetric[0] : Number(gl.width) || 0;
      const charW = w * advScale + spacing * gs.fontDir;
      const a = apply(T, tx + x * hs, ty + gs.rise);
      const b = apply(T, tx + (x + w * advScale) * hs, ty + gs.rise);
      let ch = typeof gl.unicode === "string" ? gl.unicode : "";
      ch = [...ch].map((c) => LIGATURES[c] ?? c).join("");
      // eslint-disable-next-line no-control-regex -- strips control characters from untrusted text
      if (!ch || /^[\u0000-\u0008\u000e-\u001f�]+$/.test(ch) || /^[-]+$/.test(ch)) {
        unmapped++;
        ch = "";
      }
      const s = (a.x - startPen.x) * dir.x + (a.y - startPen.y) * dir.y;
      const e = (b.x - startPen.x) * dir.x + (b.y - startPen.y) * dir.y;
      if (ch) positions.push({ ch, s, e });
      x += charW;
    }
    if (vertical) ty -= x;
    else tx += x * hs;

    const mode = gs.mode & 3;
    const clipMode = gs.mode >= 4;
    if (mode === 3 && !clipMode) {
      // invisible (OCR layers over scans): never shown as live text on top of
      // the image it describes — the "Recover text" flow is separate
      scene.stats.invisibleText++;
      return;
    }
    if (positions.length === 0 && unmapped === 0) return;
    const fill = mode === 0 || mode === 2 ? gs.fill : null;
    const stroke = mode === 1 || mode === 2 ? gs.stroke : null;
    const skewed = Math.abs(dir.x * -up.y + dir.y * up.x) < 0.985; // dir ⟂ up?
    const run: TextRun = {
      block, font, origin: startPen, dir, up, size: devSize, glyphs: positions,
      fill, stroke, strokeWidth: strokeSpec().lw, alpha: (fill ? gs.fillAlpha : gs.strokeAlpha) * gs.groupAlpha,
      unmapped, skewed,
    };
    const last = positions[positions.length - 1];
    const along = (t: number, h: number) => ({ x: startPen.x + dir.x * t + up.x * h, y: startPen.y + dir.y * t + up.y * h });
    const len = last ? last.e : 0;
    const bbox = ptsBox([along(0, devSize * 0.95), along(len, devSize * 0.95), along(0, -devSize * 0.3), along(len, -devSize * 0.3)]);
    const item: TextItem = { t: "text", i, clip: gs.clip, bbox, run };
    scene.stats.textRuns++;
    let reason: string | null = null;
    if (font?.type3) {
      reason = "Type3 font";
      scene.stats.type3Text++;
    } else if (vertical) {
      reason = "vertical text";
      scene.stats.verticalText++;
    } else if (unmapped > 0 && unmapped >= (positions.length + unmapped) * 0.3) {
      reason = "text without a character map";
    } else if (unitReasonForPaint(fill) || unitReasonForPaint(stroke)) {
      reason = "pattern-filled text";
    } else if (clipMode) {
      reason = "text used as a clipping path";
    }
    if (reason && !blockUnitReason) blockUnitReason = reason;
    blockItems.push(item);
    push(item);
    if (clipMode) {
      // what this text clips (an image cut to letters…) can only be a tile
      scene.stats.textClips++;
      gs.forceUnit ??= newUnit("content clipped to text");
    }
  };

  const fn = input.fnArray;
  const args = input.argsArray;
  const n = Math.min(fn.length, input.maxOps ?? 400000);
  if (fn.length > n) scene.truncated = true;
  let pendingClip: 0 | 1 | 2 = 0; // 1 = nonzero, 2 = even-odd

  for (let i = 0; i < n; i++) {
    const op = fn[i];
    const a = (args[i] ?? []) as unknown[];
    switch (op) {
      case O.save:
        stack.push({ ...gs });
        break;
      case O.restore:
        if (stack.length) gs = stack.pop()!;
        break;
      case O.transform: {
        const m = asMat(a);
        if (m) gs.ctm = mul(gs.ctm, m);
        break;
      }
      case O.setLineWidth:
        gs.lw = Number(a[0]) || 0;
        break;
      case O.setLineCap:
        gs.cap = (Number(a[0]) as 0 | 1 | 2) || 0;
        break;
      case O.setLineJoin:
        gs.join = (Number(a[0]) as 0 | 1 | 2) || 0;
        break;
      case O.setDash:
        gs.dash = Array.isArray(a[0]) ? (a[0] as number[]).map(Number).filter((d) => Number.isFinite(d) && d >= 0).slice(0, 8) : null;
        break;
      case O.setGState: {
        const states = Array.isArray(a[0]) ? (a[0] as unknown[]) : [];
        for (const st of states) {
          if (!Array.isArray(st)) continue;
          const [key, value] = st as [string, unknown];
          if (key === "LW") gs.lw = Number(value) || 0;
          else if (key === "LC") gs.cap = (Number(value) as 0 | 1 | 2) || 0;
          else if (key === "LJ") gs.join = (Number(value) as 0 | 1 | 2) || 0;
          else if (key === "D" && Array.isArray(value)) gs.dash = Array.isArray(value[0]) ? (value[0] as number[]).map(Number) : null;
          else if (key === "CA") gs.strokeAlpha = Math.max(0, Math.min(1, Number(value)));
          else if (key === "ca") gs.fillAlpha = Math.max(0, Math.min(1, Number(value)));
          else if (key === "BM") {
            if (value && value !== "source-over") {
              scene.stats.blendModes++;
              scene.warnings.add("blend modes (multiply, screen…) are shown as normal");
            }
          } else if (key === "SMask") {
            if (value) {
              scene.stats.softMasks++;
              gs.forceUnit = newUnit("soft mask");
            } else if (gs.forceUnit !== null && scene.units.get(gs.forceUnit)?.reason === "soft mask") {
              gs.forceUnit = null;
            }
          } else if (key === "Font" && Array.isArray(value)) {
            gs.font = String(value[0]);
            gs.fontSize = Math.abs(Number(value[1]) || 0);
          }
        }
        break;
      }
      case O.setFillRGBColor:
        gs.fill = typeof a[0] === "string" && /^#[0-9a-f]{6}$/i.test(a[0]) ? { k: "rgb", hex: (a[0] as string).toLowerCase() } : { k: "rgb", hex: "#000000" };
        break;
      case O.setStrokeRGBColor:
        gs.stroke = typeof a[0] === "string" && /^#[0-9a-f]{6}$/i.test(a[0]) ? { k: "rgb", hex: (a[0] as string).toLowerCase() } : { k: "rgb", hex: "#000000" };
        break;
      case O.setFillTransparent:
        gs.fill = { k: "none" };
        break;
      case O.setStrokeTransparent:
        gs.stroke = { k: "none" };
        break;
      case O.setFillColorN:
        gs.fill = paintFromColorN(a, true);
        break;
      case O.setStrokeColorN:
        gs.stroke = paintFromColorN(a, false);
        break;
      case O.clip:
        pendingClip = 1;
        break;
      case O.eoClip:
        pendingClip = 2;
        break;
      case O.constructPath: {
        const paint = Number(a[0]);
        const buf = Array.isArray(a[1]) ? (a[1] as unknown[])[0] : a[1];
        const subs = a[2] ? pathFrom(buf, device()) : [];
        const closing = paint === O.closeStroke || paint === O.closeFillStroke || paint === O.closeEOFillStroke;
        if (closing && subs.length) subs[subs.length - 1].closed = true;
        const fills = paint === O.fill || paint === O.eoFill || paint === O.fillStroke || paint === O.eoFillStroke ||
          paint === O.closeFillStroke || paint === O.closeEOFillStroke || paint === O.rawFillPath;
        const strokes = paint === O.stroke || paint === O.closeStroke || paint === O.fillStroke || paint === O.eoFillStroke ||
          paint === O.closeFillStroke || paint === O.closeEOFillStroke;
        const evenOdd = paint === O.eoFill || paint === O.eoFillStroke || paint === O.closeEOFillStroke;
        if ((fills || strokes) && subs.length && !gs.maskContent) {
          const { lw, dash } = strokeSpec();
          const fill = fills && gs.fill.k !== "none" ? gs.fill : null;
          const stroke = strokes && gs.stroke.k !== "none" ? gs.stroke : null;
          if (fill || stroke) {
            const b = subsBox(subs);
            const pad = stroke ? lw / 2 : 0;
            const item: PathItem = {
              t: "path", i, clip: gs.clip, bbox: { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad },
              subs, fill, fillAlpha: gs.fillAlpha * gs.groupAlpha, stroke, strokeAlpha: gs.strokeAlpha * gs.groupAlpha,
              lineWidth: lw, cap: gs.cap, join: gs.join, dash, evenOdd,
            };
            scene.stats.paths++;
            push(item, unitReasonForPaint(fill) ?? unitReasonForPaint(stroke) ?? undefined);
          }
        }
        if (pendingClip) {
          addClip(subs, pendingClip === 2);
          pendingClip = 0;
        }
        break;
      }
      case O.shadingFill: {
        if (gs.maskContent) break;
        const sh = shadingFrom(input.shading(String(a[0])));
        const box = gs.clip ? interBox(gs.clip.box, pageBox) : pageBox;
        if (sh === "mesh" || !sh) {
          scene.stats.meshShadings += sh === "mesh" ? 1 : 0;
          // the tile covers the clip area the shading paints
          const proxy: PathItem = {
            t: "path", i, clip: gs.clip, bbox: box, subs: [], fill: { k: "mesh" }, fillAlpha: gs.fillAlpha * gs.groupAlpha,
            stroke: null, strokeAlpha: 1, lineWidth: 0, cap: 0, join: 0, dash: null, evenOdd: false,
          };
          push(proxy, "mesh gradient");
          break;
        }
        scene.stats.shadings++;
        push({ t: "shade", i, clip: gs.clip, bbox: box, sh, m: device(), alpha: gs.fillAlpha * gs.groupAlpha });
        break;
      }
      case O.paintImageXObject:
      case O.paintInlineImageXObject:
      case O.paintImageMaskXObject:
      case O.paintSolidColorImageMask: {
        if (gs.maskContent) break;
        const m = device();
        const bbox = ptsBox([apply(m, 0, 0), apply(m, 1, 0), apply(m, 0, 1), apply(m, 1, 1)]);
        if (op === O.paintSolidColorImageMask) {
          if (gs.fill.k === "none") break;
          const q = [apply(m, 0, 0), apply(m, 1, 0), apply(m, 1, 1), apply(m, 0, 1)];
          scene.stats.paths++;
          push({
            t: "path", i, clip: gs.clip, bbox, subs: [{ closed: true, nodes: q.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })) }],
            fill: gs.fill, fillAlpha: gs.fillAlpha * gs.groupAlpha, stroke: null, strokeAlpha: 1, lineWidth: 0, cap: 0, join: 0, dash: null, evenOdd: false,
          }, unitReasonForPaint(gs.fill) ?? undefined);
          break;
        }
        let src: ImageSrc;
        if (op === O.paintImageXObject) src = { k: "xobject", objId: String(a[0]) };
        else if (op === O.paintInlineImageXObject) src = { k: "inline", data: a[0] };
        else {
          // stencil mask: painted in the current fill colour
          const color = gs.fill.k === "rgb" ? gs.fill.hex : "#000000";
          src = { k: "mask", data: a[0], color };
        }
        scene.stats.images++;
        const reason = op === O.paintImageMaskXObject && gs.fill.k !== "rgb" ? "pattern-filled mask" : undefined;
        push({ t: "image", i, clip: gs.clip, bbox, src, m, alpha: gs.fillAlpha * gs.groupAlpha }, reason);
        break;
      }
      case O.paintFormXObjectBegin: {
        stack.push({ ...gs });
        const m = asMat(a[0]);
        if (m) gs.ctm = mul(gs.ctm, m);
        gs.base = gs.ctm;
        const bb = a[1] as ArrayLike<number> | null;
        if (bb && typeof bb[0] === "number") {
          const dm = device();
          const corners = [apply(dm, bb[0], bb[1]), apply(dm, bb[2], bb[1]), apply(dm, bb[2], bb[3]), apply(dm, bb[0], bb[3])];
          addClip([{ closed: true, nodes: corners.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })) }], false);
        }
        break;
      }
      case O.paintFormXObjectEnd:
        if (stack.length) gs = stack.pop()!;
        break;
      case O.beginGroup: {
        stack.push({ ...gs });
        const g = (a[0] ?? {}) as { smask?: unknown; knockout?: boolean; bbox?: ArrayLike<number>; matrix?: unknown };
        if (g.smask) {
          // the soft mask's own content: draws the mask, is never visible
          gs.maskContent = true;
          break;
        }
        if (g.knockout && gs.forceUnit === null) gs.forceUnit = newUnit("knockout group");
        if (g.bbox && typeof g.bbox[0] === "number") {
          const dm = mul(device(), asMat(g.matrix) ?? IDENT);
          const bb = g.bbox;
          const corners = [apply(dm, bb[0], bb[1]), apply(dm, bb[2], bb[1]), apply(dm, bb[2], bb[3]), apply(dm, bb[0], bb[3])];
          addClip([{ closed: true, nodes: corners.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })) }], false);
        }
        // a group painted at reduced alpha: its contents inherit it (approx.)
        gs.groupAlpha *= gs.fillAlpha;
        gs.fillAlpha = 1;
        gs.strokeAlpha = 1;
        break;
      }
      case O.endGroup:
        if (stack.length) gs = stack.pop()!;
        break;
      case O.beginMarkedContent:
        mcVisible.push(true);
        break;
      case O.beginMarkedContentProps:
        mcVisible.push(a[0] === "OC" && input.isVisible ? input.isVisible(a[1]) !== false : true);
        break;
      case O.endMarkedContent:
        mcVisible.pop();
        break;
      // ---- text ----
      case O.beginText:
        tm = IDENT;
        tx = ty = lineX = lineY = 0;
        block++;
        blockUnitReason = null;
        blockItems = [];
        break;
      case O.endText:
        if (blockUnitReason && blockItems.length) {
          // the whole text object rasters together: pdf.js positions each run
          // from the previous one, so a partial filter would misplace glyphs
          const u = newUnit(blockUnitReason);
          for (const it of blockItems) if (it.unit === undefined) joinUnit(it, u);
        }
        blockUnitReason = null;
        blockItems = [];
        break;
      case O.setFont:
        gs.font = String(a[0]);
        {
          const s = Number(a[1]) || 0;
          gs.fontDir = s < 0 ? -1 : 1;
          gs.fontSize = Math.abs(s);
        }
        break;
      case O.setCharSpacing:
        gs.charSpacing = Number(a[0]) || 0;
        break;
      case O.setWordSpacing:
        gs.wordSpacing = Number(a[0]) || 0;
        break;
      case O.setHScale:
        gs.hScale = (Number(a[0]) || 100) / 100;
        break;
      case O.setLeading:
        gs.leading = -(Number(a[0]) || 0);
        break;
      case O.setTextRenderingMode:
        gs.mode = Number(a[0]) || 0;
        break;
      case O.setTextRise:
        gs.rise = Number(a[0]) || 0;
        break;
      case O.moveText:
        tx = lineX += Number(a[0]) || 0;
        ty = lineY += Number(a[1]) || 0;
        break;
      case O.setLeadingMoveText:
        gs.leading = Number(a[1]) || 0;
        tx = lineX += Number(a[0]) || 0;
        ty = lineY += Number(a[1]) || 0;
        break;
      case O.setTextMatrix: {
        const m = asMat(Array.isArray(a) && a.length === 1 ? a[0] : a);
        if (m) tm = m;
        tx = ty = lineX = lineY = 0;
        break;
      }
      case O.nextLine:
        ty = lineY += gs.leading;
        tx = lineX;
        break;
      case O.showText:
      case O.showSpacedText:
        showText(i, a[0]);
        break;
      case O.nextLineShowText:
        ty = lineY += gs.leading;
        tx = lineX;
        showText(i, a[0]);
        break;
      case O.nextLineSetSpacingShowText:
        gs.wordSpacing = Number(a[0]) || 0;
        gs.charSpacing = Number(a[1]) || 0;
        ty = lineY += gs.leading;
        tx = lineX;
        showText(i, a[2]);
        break;
      default:
        if (
          op === O.paintImageXObjectRepeat || op === O.paintImageMaskXObjectRepeat ||
          op === O.paintImageMaskXObjectGroup || op === O.paintInlineImageXObjectGroup
        ) {
          if (gs.maskContent) break;
          // repeated/grouped image tiles: one raster tile for the lot
          const proxy: PathItem = {
            t: "path", i, clip: gs.clip, bbox: gs.clip ? interBox(gs.clip.box, pageBox) : pageBox, subs: [], fill: { k: "tiling" },
            fillAlpha: gs.fillAlpha, stroke: null, strokeAlpha: 1, lineWidth: 0, cap: 0, join: 0, dash: null, evenOdd: false,
          };
          scene.stats.images++;
          push(proxy, "repeated image");
        }
        break;
    }
  }
  if (scene.stats.nestedClips) scene.warnings.add("nested clipping shapes were simplified to the innermost one");
  return scene;
}
