// ============================================================================
// layout/solver.ts — the column solver (PDF §05). Continuous choices (sizes,
// gaps, positions) are solved here; discrete ones (family, palette, pair…)
// belong to the search. Hard constraints: every fact fits inside the column,
// no word breaks, nothing below its minimum size. Soft: headline dominance
// (shrunk last among the big moves), rhythm (gaps scale together).
// Measure → solve → re-measure until stable (≤ 14 passes).
//
// A 1-D stack solver, not a general Cassowary system: every v2 layout is a
// set of columns with fixed edges, so the only coupled unknowns are the
// sizes and gaps inside one column.
// ============================================================================
import type { Kit } from "../../../canvas/templates/kit/index";
import type { VecObject } from "../../../canvas/types";
import { drawBlock, longestWord, measureBlock, type Align, type Block } from "./measure";

export interface Column {
  x: number;
  top: number;
  width: number;
  bottom: number;
  align: Align;
  justify: "top" | "center" | "bottom" | "spread";
}

export interface Solved {
  col: Column;
  placed: { block: Block; y: number; h: number }[];
  dropped: Block["role"][];
  /** everything fits without going under a minimum */
  fits: boolean;
  /** the headline's final size / its requested size */
  headlineKept: number;
}

export function solveColumn(k: Kit, input: Block[], col: Column): Solved {
  let blocks = input.map((b) => ({ ...b }));
  const avail = Math.max(1, col.bottom - col.top);
  const head = blocks.find((b) => b.role === "headline");
  const headStart = head?.size ?? 1;
  const dropped: Block["role"][] = [];

  // a word may never break: the headline's longest word fits the column
  for (const b of blocks) {
    if (b.kind !== "text") continue;
    for (let i = 0; i < 20 && b.size > b.min && longestWord(k, b) > col.width; i++) b.size = Math.max(b.min, Math.floor(b.size * 0.94));
    for (let i = 0; i < 30 && b.oneLine && b.size > b.min && measureBlock(k, b, col.width, col.align).lines > 1; i++) b.size = Math.max(b.min, Math.floor(b.size * 0.94));
  }

  // a short headline grows to own its column (fill the measure, ≤ 2× the request)
  if (head && head.balance) {
    const start = measureBlock(k, head, col.width, col.align);
    const tall = avail > col.width * 0.9 && head.text.split(/\s+/).length >= 3;
    const lines0 = head.oneLine ? 1 : Math.max(1, Math.min(3, tall ? Math.max(start.lines, 3) : start.lines));
    for (let i = 0; i < 12 && head.size < headStart * 2; i++) {
      const next = { ...head, size: Math.round(head.size * 1.08) };
      const m = measureBlock(k, next, col.width, col.align);
      if (m.lines > lines0 || m.w > col.width * 0.96 || m.h > avail * (head.maxFrac ?? 0.5) || longestWord(k, next) > col.width * 0.96) break;
      head.size = next.size;
    }
  }
  const grown = head?.size ?? 1;

  let heights: number[] = [];
  let total = 0;
  let fits = false;
  for (let pass = 0; pass < 14; pass++) {
    heights = blocks.map((b) => measureBlock(k, b, col.width, col.align).h);
    const firstFoot = blocks.findIndex((b) => b.group === "foot");
    total = heights.reduce((a, h, i) => a + h + (i === 0 || i === firstFoot ? 0 : blocks[i].gap), 0);
    const split = col.justify === "spread" && firstFoot > 0 ? Math.max(blocks[firstFoot].gap * 1.6, avail * 0.04) : firstFoot > 0 ? blocks[firstFoot].gap : 0;
    total += split;
    const hi = head ? blocks.indexOf(head) : -1;
    if (head && hi >= 0 && head.maxFrac && heights[hi] > avail * head.maxFrac && head.size > head.min) {
      head.size = Math.max(head.min, Math.floor(head.size * 0.92));
      continue;
    }
    if (total <= avail) { fits = true; break; }
    // over: the headline gives first (down to 60 %), then everything else, then optional blocks go
    if (head && head.size > Math.max(head.min, Math.min(grown, headStart) * 0.6)) {
      head.size = Math.max(head.min, Math.floor(head.size * 0.9));
      continue;
    }
    let shrunk = false;
    for (const b of blocks) {
      if (b === head) continue;
      if (b.size > b.min) { b.size = Math.max(b.min, b.size * 0.93); shrunk = true; }
      b.gap *= 0.9;
    }
    if (shrunk) continue;
    const opt = [...blocks].reverse().find((b) => b.optional);
    if (opt) {
      dropped.push(opt.role);
      blocks = blocks.filter((b) => b !== opt);
      continue;
    }
    if (head && head.size > head.min) { head.size = Math.max(head.min, Math.floor(head.size * 0.9)); continue; }
    break;
  }

  // positions
  const placed: Solved["placed"] = [];
  const firstFoot = blocks.findIndex((b) => b.group === "foot");
  const stack = (from: number, to: number, y0: number) => {
    let y = y0;
    for (let i = from; i < to; i++) {
      if (i > from) y += blocks[i].gap;
      placed.push({ block: blocks[i], y, h: heights[i] });
      y += heights[i];
    }
    return y;
  };
  const span = (from: number, to: number) => heights.slice(from, to).reduce((a, h, j) => a + h + (j === 0 ? 0 : blocks[from + j].gap), 0);
  if (col.justify === "spread" && firstFoot > 0 && fits) { // an overfull spread would collide head and foot
    stack(0, firstFoot, col.top);
    stack(firstFoot, blocks.length, col.bottom - span(firstFoot, blocks.length));
  } else {
    const y0 = col.justify === "top" ? col.top : col.justify === "bottom" ? col.bottom - total : col.top + (avail - total) / 2;
    stack(0, blocks.length, Math.max(col.top, y0));
  }
  return { col, placed, dropped, fits, headlineKept: head ? Math.min(1, head.size / headStart) : 1 };
}

export function drawColumn(k: Kit, s: Solved): VecObject[] {
  const out: VecObject[] = [];
  for (const p of s.placed) out.push(...drawBlock(k, p.block, s.col.x, p.y, s.col.width, s.col.align));
  return out;
}

/** solve + draw in one go */
export function column(k: Kit, blocks: Block[], col: Column): Solved & { objects: VecObject[] } {
  const s = solveColumn(k, blocks, col);
  return { ...s, objects: drawColumn(k, s) };
}
