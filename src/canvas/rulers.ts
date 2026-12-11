// rulers.ts — pure maths for rulers, guides and alignment checks
// (tasks/plan-2026-10-31-rulers-colors.md, Phase R). No DOM: tested by
// bench/check-rulers.ts.
//
// Coordinates: guides are stored in WORLD units, the same space as object
// x/y (the page spans -w/2..w/2 × -h/2..h/2), so snapping and alignment
// compare like with like. Rulers LABEL positions from the page's top-left
// corner (0 at the left/top page edge), the way design tools read.
import type { Box } from "./types";

export type GuideAxis = "x" | "y"; // "x": vertical line at x = pos · "y": horizontal line at y = pos
export interface Guide {
  id: string;
  axis: GuideAxis;
  pos: number;
}

export const MAX_GUIDES = 100;
const POS_LIMIT = 100_000;

/** Keep only well-formed guides (bad saved data never breaks a document). */
export function sanitizeGuides(v: unknown): Guide[] {
  if (!Array.isArray(v)) return [];
  const out: Guide[] = [];
  const seen = new Set<string>();
  for (const g of v as Record<string, unknown>[]) {
    if (out.length >= MAX_GUIDES) break;
    if (!g || typeof g !== "object") continue;
    const id = typeof g.id === "string" && g.id.length > 0 && g.id.length <= 64 ? g.id : null;
    const axis = g.axis === "x" || g.axis === "y" ? g.axis : null;
    const pos = typeof g.pos === "number" && Number.isFinite(g.pos) && Math.abs(g.pos) <= POS_LIMIT ? Math.round(g.pos * 100) / 100 : null;
    if (!id || !axis || pos === null || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, axis, pos });
  }
  return out;
}

// ---------- ruler ticks ----------

/** Smallest 1/2/5×10ⁿ step whose labels sit at least `minPx` apart on screen. */
export function rulerStep(zoom: number, minPx = 56): number {
  const raw = minPx / Math.max(1e-6, zoom);
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

export interface RulerTicks {
  step: number;
  major: { px: number; label: number }[];
  minor: number[];
}

/**
 * Ticks for one ruler. `cam` = screen position of world 0 on this axis
 * (camera.x or camera.y), `origin` = the world position labelled 0 (the page's
 * left/top edge), `length` = ruler length in screen px.
 */
export function rulerTicks(cam: number, zoom: number, length: number, origin: number, minPx = 56): RulerTicks {
  const step = rulerStep(zoom, minPx);
  const toLabel = (px: number) => (px - cam) / zoom - origin;
  const toPx = (label: number) => (label + origin) * zoom + cam;
  const first = Math.floor(toLabel(0) / step) * step;
  const last = toLabel(length);
  const major: { px: number; label: number }[] = [];
  const minor: number[] = [];
  const sub = step * zoom >= 60 ? 10 : 5; // minor ticks at least ~6 px apart
  for (let v = first; v <= last + step; v += step) {
    const px = toPx(v);
    if (px >= -1 && px <= length + 1) major.push({ px, label: Math.round(v * 1000) / 1000 });
    for (let k = 1; k < sub; k++) {
      const m = toPx(v + (step * k) / sub);
      if (m >= 0 && m <= length) minor.push(m);
    }
    if (major.length > 400) break; // safety
  }
  return { step, major, minor };
}

/** World position → ruler label (page top-left = 0). */
export const toRulerLabel = (world: number, origin: number) => Math.round((world - origin) * 10) / 10;
/** Ruler label → world position. */
export const fromRulerLabel = (label: number, origin: number) => label + origin;

// ---------- snapping to guides ----------

/** The guide position closest to `v` on `axis` within `tol`, or null. */
export function nearestGuide(guides: Guide[], axis: GuideAxis, v: number, tol: number): number | null {
  let best: number | null = null;
  let bestD = tol;
  for (const g of guides) {
    if (g.axis !== axis) continue;
    const d = Math.abs(g.pos - v);
    if (d <= bestD) {
      bestD = d;
      best = g.pos;
    }
  }
  return best;
}

/**
 * Shift that brings the closest of several candidate positions (edges and
 * centre of a box) onto a guide: returns the delta to add (0 when none is in
 * reach), and the guide it snapped to.
 */
export function snapToGuides(guides: Guide[], axis: GuideAxis, candidates: number[], tol: number): { delta: number; at: number | null } {
  let best: { delta: number; at: number | null } = { delta: 0, at: null };
  let bestD = Infinity;
  for (const c of candidates) {
    const g = nearestGuide(guides, axis, c, tol);
    if (g === null) continue;
    const d = Math.abs(g - c);
    if (d < bestD) {
      bestD = d;
      best = { delta: g - c, at: g };
    }
  }
  return best;
}

// ---------- alignment report ----------

export type Anchor = "start" | "center" | "end"; // left/centre/right or top/middle/bottom
export interface AlignmentHit {
  id: string;
  anchor: Anchor;
  /** object edge/centre minus guide position (0 = exactly on) */
  delta: number;
  on: boolean;
}

/** Below this an edge counts as exactly on the guide (rounding noise). */
export const ON_EPS = 0.5;

const anchorsOf = (b: Box, axis: GuideAxis): [Anchor, number][] =>
  axis === "x"
    ? [["start", b.x], ["center", b.x + b.w / 2], ["end", b.x + b.w]]
    : [["start", b.y], ["center", b.y + b.h / 2], ["end", b.y + b.h]];

/**
 * Which objects line up with a guide: for each object, its closest anchor
 * within `tol` of the guide — `on` (within ON_EPS) or a near miss with its
 * signed delta. Objects with no anchor in reach are left out.
 */
export function alignmentReport(boxes: { id: string; box: Box }[], guide: Guide, tol: number): AlignmentHit[] {
  const out: AlignmentHit[] = [];
  for (const { id, box } of boxes) {
    let best: AlignmentHit | null = null;
    for (const [anchor, v] of anchorsOf(box, guide.axis)) {
      const delta = Math.round((v - guide.pos) * 100) / 100;
      if (Math.abs(delta) > tol) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { id, anchor, delta, on: Math.abs(delta) <= ON_EPS };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => Number(b.on) - Number(a.on) || Math.abs(a.delta) - Math.abs(b.delta));
}

/** Move needed to put a hit exactly on its guide (inverse of delta). */
export const fixFor = (hit: AlignmentHit) => -hit.delta;

// ---------- distances ----------

export interface SideDistance {
  side: "left" | "right" | "top" | "bottom";
  /** gap in world units (≥ 0) */
  gap: number;
  /** what it measures to */
  to: "guide" | "page";
  /** world position of that guide / page edge */
  at: number;
}

/**
 * Distance from each side of a box to the nearest guide (or page edge when no
 * guide is closer) in that direction. Sides with nothing beyond them are omitted.
 */
export function sideDistances(box: Box, guides: Guide[], page: { w: number; h: number }): SideDistance[] {
  const L = -page.w / 2, R = page.w / 2, T = -page.h / 2, B = page.h / 2;
  const xs = guides.filter((g) => g.axis === "x").map((g) => g.pos);
  const ys = guides.filter((g) => g.axis === "y").map((g) => g.pos);
  const pick = (side: SideDistance["side"], edge: number, dir: -1 | 1, list: number[], pageEdge: number): SideDistance | null => {
    let best: SideDistance | null = null;
    const consider = (at: number, to: SideDistance["to"]) => {
      const gap = (at - edge) * dir;
      if (gap < -ON_EPS) return;
      if (!best || gap < best.gap) best = { side, gap: Math.max(0, Math.round(gap * 10) / 10), to, at };
    };
    for (const p of list) consider(p, "guide");
    consider(pageEdge, "page");
    return best;
  };
  const out = [
    pick("left", box.x, -1, xs, L),
    pick("right", box.x + box.w, 1, xs, R),
    pick("top", box.y, -1, ys, T),
    pick("bottom", box.y + box.h, 1, ys, B),
  ];
  return out.filter((d): d is SideDistance => d !== null);
}

/**
 * Gaps between two boxes (Alt-hover measure): horizontal and vertical
 * clearance; overlapping axes report 0. Positions give where to draw them.
 */
export function boxGaps(a: Box, b: Box): { dx: number; dy: number; x1: number; x2: number; y1: number; y2: number } {
  const ax2 = a.x + a.w, ay2 = a.y + a.h, bx2 = b.x + b.w, by2 = b.y + b.h;
  const [x1, x2] = bx2 < a.x ? [bx2, a.x] : b.x > ax2 ? [ax2, b.x] : [0, 0];
  const [y1, y2] = by2 < a.y ? [by2, a.y] : b.y > ay2 ? [ay2, b.y] : [0, 0];
  return { dx: Math.round((x2 - x1) * 10) / 10, dy: Math.round((y2 - y1) * 10) / 10, x1, x2, y1, y2 };
}

/** The guides a box's selection anchors would create ("Add guide: left" …). */
export function guideAtBox(box: Box, which: "left" | "center" | "right" | "top" | "middle" | "bottom"): { axis: GuideAxis; pos: number } {
  switch (which) {
    case "left": return { axis: "x", pos: box.x };
    case "center": return { axis: "x", pos: box.x + box.w / 2 };
    case "right": return { axis: "x", pos: box.x + box.w };
    case "top": return { axis: "y", pos: box.y };
    case "middle": return { axis: "y", pos: box.y + box.h / 2 };
    case "bottom": return { axis: "y", pos: box.y + box.h };
  }
}
