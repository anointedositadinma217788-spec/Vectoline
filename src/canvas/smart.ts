// Smart Layout snapping (pure, no React): object edges/centres, page, layout
// blueprint lines and equal spacing. Targets are collected ONCE per drag and
// kept sorted, so each pointer move is a binary search plus one row scan.
import type { Box, VecObject } from "./types";
import { worldBBox } from "./clip";
import type { BlueprintGeometry } from "../layout/blueprint";
import type { Page } from "../store/doc";

export interface SmartSources {
  objects: boolean;
  page: boolean;
  grid: boolean;
  spacing: boolean;
  /** ruler guides (page.guides) */
  guides: boolean;
}

export const DEFAULT_SMART_SOURCES: SmartSources = { objects: true, page: true, grid: true, spacing: true, guides: true };

/** A snap line: `pos` on its axis, spanning `a..b` on the other axis.
 *  axis "x" = vertical line at x = pos. */
interface Line { pos: number; a: number; b: number }

export interface SmartTargets {
  xs: Line[]; // sorted by pos
  ys: Line[];
  baselines: Line[]; // fallback only: dense, so they never beat a real line
  boxes: Box[]; // spacing candidates: ungrouped objects + one box per group
}

/** Rendered guide: axis "x" = vertical line at x = pos from a..b (world). */
export interface SmartGuide { axis: "x" | "y"; pos: number; a: number; b: number }

/** Equal-gap marker: a gap of `size` on `axis` from `from` to `from+size`,
 *  drawn at perpendicular coordinate `at`. */
export interface SmartGap { axis: "x" | "y"; from: number; size: number; at: number }

export interface SmartResult { dx: number; dy: number; guides: SmartGuide[]; gaps: SmartGap[] }

const EPS = 0.5;

function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** World bbox of the moving objects (rotation-aware). */
export function selectionBox(objects: VecObject[], ids: Iterable<string>): Box | null {
  const want = new Set(ids);
  return unionBox(objects.filter((o) => want.has(o.id)).map(worldBBox));
}

/**
 * Everything a dragged box may snap to. Hidden objects, clipped content
 * (its visible area is not its box) and `exclude` (the dragged set plus
 * frame followers) never attract. `view` culls far-off objects on big
 * canvases. Blueprint lines count only when the guides are visible —
 * invisible lines that pull objects read as a bug.
 */
export function collectTargets(
  objects: VecObject[],
  page: Page,
  blueprint: BlueprintGeometry | null,
  exclude: Set<string>,
  sources: SmartSources,
  view?: Box,
): SmartTargets {
  const xs: Line[] = [];
  const ys: Line[] = [];
  const baselines: Line[] = [];
  const addBox = (b: Box) => {
    xs.push({ pos: b.x, a: b.y, b: b.y + b.h }, { pos: b.x + b.w / 2, a: b.y, b: b.y + b.h }, { pos: b.x + b.w, a: b.y, b: b.y + b.h });
    ys.push({ pos: b.y, a: b.x, b: b.x + b.w }, { pos: b.y + b.h / 2, a: b.x, b: b.x + b.w }, { pos: b.y + b.h, a: b.x, b: b.x + b.w });
  };

  const loose: Box[] = [];
  const groups = new Map<string, Box[]>();
  if (sources.objects || sources.spacing) {
    for (const o of objects) {
      if (o.hidden || o.clip || exclude.has(o.id)) continue;
      const b = worldBBox(o);
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      if (view && !overlaps(b, view)) continue;
      if (o.groupId) {
        const list = groups.get(o.groupId) ?? [];
        list.push(b);
        groups.set(o.groupId, list);
      } else loose.push(b);
    }
  }
  const groupBoxes = [...groups.values()].map((l) => unionBox(l)!);
  if (sources.objects) {
    for (const b of loose) addBox(b);
    for (const l of groups.values()) for (const b of l) addBox(b);
    for (const b of groupBoxes) addBox(b);
  }
  if (sources.page) {
    addBox({ x: -page.w / 2, y: -page.h / 2, w: page.w, h: page.h });
  }
  // ruler guides: infinite lines (drawn across the view while snapping)
  if (sources.guides && page.guides?.length) {
    const span = view ?? { x: -page.w, y: -page.h, w: page.w * 2, h: page.h * 2 };
    for (const g of page.guides) {
      if (g.axis === "x") xs.push({ pos: g.pos, a: span.y, b: span.y + span.h });
      else ys.push({ pos: g.pos, a: span.x, b: span.x + span.w });
    }
  }
  if (sources.grid && blueprint) {
    const s = blueprint.safe;
    addBox(s);
    for (const c of blueprint.columns) {
      xs.push({ pos: c.x, a: s.y, b: s.y + s.h }, { pos: c.x + c.w, a: s.y, b: s.y + s.h });
    }
    for (const y of blueprint.baselines) baselines.push({ pos: y, a: s.x, b: s.x + s.w });
  }
  xs.sort((p, q) => p.pos - q.pos);
  ys.sort((p, q) => p.pos - q.pos);
  baselines.sort((p, q) => p.pos - q.pos);
  return { xs, ys, baselines, boxes: sources.spacing ? [...loose, ...groupBoxes] : [] };
}

/** First index with lines[i].pos >= v. */
function lowerBound(lines: Line[], v: number): number {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].pos < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Smallest correction moving any of `anchors` onto a line within `tol`. */
function nearestLine(lines: Line[], anchors: number[], tol: number): number | null {
  let best: number | null = null;
  for (const v of anchors) {
    for (let i = lowerBound(lines, v - tol); i < lines.length && lines[i].pos <= v + tol; i++) {
      const off = lines[i].pos - v;
      if (best === null || Math.abs(off) < Math.abs(best)) best = off;
    }
  }
  return best;
}

interface GapSnap { off: number; size: number; pairs: { from: number; at: number }[] }

/**
 * Equal-spacing snap along `axis`: either centre the box between its two
 * row neighbours, or repeat a gap that already exists in the row.
 */
function nearestGap(boxes: Box[], box: Box, axis: "x" | "y", tol: number): GapSnap | null {
  const pos = (b: Box) => (axis === "x" ? b.x : b.y);
  const len = (b: Box) => (axis === "x" ? b.w : b.h);
  const crossA = (b: Box) => (axis === "x" ? b.y : b.x);
  const crossL = (b: Box) => (axis === "x" ? b.h : b.w);
  const inRow = (b: Box) => crossA(b) < crossA(box) + crossL(box) && crossA(box) < crossA(b) + crossL(b);
  const mid = (b: Box, c: Box) => {
    const lo = Math.max(crossA(b), crossA(c)), hi = Math.min(crossA(b) + crossL(b), crossA(c) + crossL(c));
    return (lo + hi) / 2;
  };

  const row = boxes.filter(inRow).sort((p, q) => pos(p) - pos(q));
  if (row.length === 0) return null;
  const start = pos(box), end = start + len(box);
  let before: Box | null = null, after: Box | null = null;
  for (const b of row) {
    if (pos(b) + len(b) <= start + tol && (!before || pos(b) + len(b) > pos(before) + len(before))) before = b;
    if (pos(b) >= end - tol && (!after || pos(b) < pos(after))) after = b;
  }

  // gaps already present between row neighbours that do not overlap
  const existing: { size: number; from: number; at: number }[] = [];
  for (let i = 0; i + 1 < row.length; i++) {
    const p = row[i], q = row[i + 1];
    const g = pos(q) - (pos(p) + len(p));
    if (g > EPS) existing.push({ size: g, from: pos(p) + len(p), at: mid(p, q) });
  }

  const candidates: { off: number; size: number }[] = [];
  if (before && after) {
    const room = pos(after) - (pos(before) + len(before)) - len(box);
    if (room > 0) candidates.push({ off: pos(before) + len(before) + room / 2 - start, size: room / 2 });
  }
  for (const g of existing) {
    if (before) candidates.push({ off: pos(before) + len(before) + g.size - start, size: g.size });
    if (after) candidates.push({ off: pos(after) - g.size - end, size: g.size });
  }
  let pickC: { off: number; size: number } | null = null;
  for (const c of candidates) {
    if (Math.abs(c.off) > tol || c.size <= EPS) continue;
    if (!pickC || Math.abs(c.off) < Math.abs(pickC.off)) pickC = c;
  }
  if (!pickC) return null;
  const found: GapSnap = { ...pickC, pairs: [] };
  const s = start + found.off, e = end + found.off;
  const moved = axis === "x" ? { ...box, x: s } : { ...box, y: s };
  if (before && Math.abs(s - (pos(before) + len(before)) - found.size) < EPS) {
    found.pairs.push({ from: pos(before) + len(before), at: mid(before, moved) });
  }
  if (after && Math.abs(pos(after) - e - found.size) < EPS) {
    found.pairs.push({ from: e, at: mid(moved, after) });
  }
  for (const g of existing) {
    if (Math.abs(g.size - found.size) < EPS) found.pairs.push({ from: g.from, at: g.at });
  }
  return found;
}

/** Guides for every line the snapped box now touches on one axis. */
function touching(lines: Line[], anchors: number[], lo: number, hi: number, axis: "x" | "y"): SmartGuide[] {
  const out: SmartGuide[] = [];
  for (const v of anchors) {
    for (let i = lowerBound(lines, v - EPS); i < lines.length && lines[i].pos <= v + EPS; i++) {
      // one guide per anchor, stretched over every line it touches
      const prev = out.find((g) => Math.abs(g.pos - v) < EPS);
      if (prev) {
        prev.a = Math.min(prev.a, lines[i].a);
        prev.b = Math.max(prev.b, lines[i].b);
      } else {
        out.push({ axis, pos: v, a: Math.min(lo, lines[i].a), b: Math.max(hi, lines[i].b) });
      }
    }
  }
  return out;
}

/**
 * Snap a moving box (already offset by the raw drag delta). Returns the
 * extra correction plus guides/gap markers to draw. Edge/centre lines win
 * ties against spacing; each axis snaps independently.
 */
export function snapMove(box: Box, targets: SmartTargets, tol: number): SmartResult {
  const ax = [box.x, box.x + box.w / 2, box.x + box.w];
  const ay = [box.y, box.y + box.h / 2, box.y + box.h];
  const lx = nearestLine(targets.xs, ax, tol);
  const gx = nearestGap(targets.boxes, box, "x", tol);
  const gy = nearestGap(targets.boxes, box, "y", tol);
  let ly = nearestLine(targets.ys, ay, tol);
  // baselines only catch top/bottom edges, and only when nothing else is near
  const onBaseline = ly === null && !gy;
  if (onBaseline) ly = nearestLine(targets.baselines, [box.y, box.y + box.h], tol);

  const pick = (line: number | null, gap: GapSnap | null) => {
    if (line !== null && (!gap || Math.abs(line) <= Math.abs(gap.off))) return { off: line, gap: null };
    if (gap) return { off: gap.off, gap };
    return { off: 0, gap: null };
  };
  const px = pick(lx, gx);
  const py = pick(ly, gy);
  const snapped = { x: box.x + px.off, y: box.y + py.off, w: box.w, h: box.h };

  const guides: SmartGuide[] = [];
  if (lx !== null || px.gap) {
    guides.push(...touching(targets.xs, [snapped.x, snapped.x + snapped.w / 2, snapped.x + snapped.w], snapped.y, snapped.y + snapped.h, "x"));
  }
  if (onBaseline && ly !== null) {
    guides.push(...touching(targets.baselines, [snapped.y, snapped.y + snapped.h], snapped.x, snapped.x + snapped.w, "y"));
  } else if (ly !== null || py.gap) {
    guides.push(...touching(targets.ys, [snapped.y, snapped.y + snapped.h / 2, snapped.y + snapped.h], snapped.x, snapped.x + snapped.w, "y"));
  }
  const gaps: SmartGap[] = [];
  if (px.gap) for (const p of px.gap.pairs) gaps.push({ axis: "x", from: p.from, size: px.gap.size, at: p.at });
  if (py.gap) for (const p of py.gap.pairs) gaps.push({ axis: "y", from: p.from, size: py.gap.size, at: p.at });
  return { dx: px.off, dy: py.off, guides, gaps };
}

// ---------- snap feel (tasks/plan-2026-11-02-feel.md, F3.4) ----------

/** Lines engaged on the previous frame (null = none on that axis). */
export interface HeldSnap { x: number | null; y: number | null }

/**
 * Hysteresis: a snap engages at `tol` but releases only beyond `tol × hold`,
 * so a line doesn't flicker on and off at the edge of its pull. `box` is the
 * UNSNAPPED box at the raw pointer offset; `res` the fresh snap result.
 * Returns the (possibly held) result and what is engaged now.
 */
export function withHysteresis(box: Box, res: SmartResult, prev: HeldSnap, tol: number, hold = 1.6): { res: SmartResult; held: HeldSnap } {
  const out: SmartResult = { dx: res.dx, dy: res.dy, guides: [...res.guides], gaps: res.gaps };
  const held: HeldSnap = { x: null, y: null };
  const axis = (a: "x" | "y") => {
    const fresh = res.guides.find((g) => g.axis === a);
    if (fresh) { held[a] = fresh.pos; return; }
    const p = prev[a];
    if (p === null) return;
    const c = a === "x" ? [box.x, box.x + box.w / 2, box.x + box.w] : [box.y, box.y + box.h / 2, box.y + box.h];
    let best: number | null = null;
    for (const v of c) if (Math.abs(p - v) <= tol * hold && (best === null || Math.abs(p - v) < Math.abs(p - best))) best = v;
    if (best === null) return;
    held[a] = p;
    if (a === "x") {
      out.dx = p - best;
      out.guides.push({ axis: "x", pos: p, a: box.y - 40, b: box.y + box.h + 40 });
    } else {
      out.dy = p - best;
      out.guides.push({ axis: "y", pos: p, a: box.x - 40, b: box.x + box.w + 40 });
    }
  };
  axis("x");
  axis("y");
  return { res: out, held };
}
