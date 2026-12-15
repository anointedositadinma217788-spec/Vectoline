// ============================================================================
// textlayout.ts — PDF glyph runs → editable lines and paragraphs (pure).
//
// PDF text is positioned glyph by glyph; words, lines and paragraphs are not
// stored. We rebuild them from geometry, with every threshold in EMS of the
// run's own size (never fixed pixels):
//
//   run → fragments   split at column gaps (> 2.5 em) and back-jumps; a gap
//                     wider than ~0.18 em becomes a space (TJ kerning stays)
//   fragments → lines same direction, baseline within 0.25 em, the next
//                     fragment starts at most 1.5 em past the line's end
//   lines → blocks    same size/font, consistent leading (0.9–2.2 em, ±8 %
//                     once set), aligned left / centre / right within 0.6 em
//
// Style changes inside a line (colour, weight, font, size) become spans.
// Text is never invented: unmapped glyphs are dropped and counted upstream.
// ============================================================================

import type { Paint, Pt, TextItem } from "./interpret";
import { resolveFont, type FontResolution } from "./fonts";

export interface SegStyle {
  font: FontResolution;
  size: number;
  /** solid colour, gradient source, or null (stroke-only text) */
  fill: Paint | null;
  stroke: Paint | null;
  strokeWidth: number;
  alpha: number;
}

interface Fragment {
  text: string;
  /** baseline start / end, device px */
  p0: Pt;
  p1: Pt;
  dir: Pt;
  up: Pt;
  size: number;
  style: SegStyle;
  order: number;
  skewed: boolean;
}

export interface LineSeg { text: string; style: SegStyle }
export interface TextLine {
  segs: LineSeg[];
  /** baseline origin of the first glyph and the line's along-baseline extent */
  p0: Pt;
  p1: Pt;
  dir: Pt;
  up: Pt;
  size: number;
  order: number;
  /** operator indices of every run in the line */
  ops: number[];
  skewed: boolean;
}
export interface TextBlock {
  lines: TextLine[];
  align: "left" | "center" | "right";
  /** baseline-to-baseline distance / size; null for a single line */
  leading: number | null;
  /** last operator index among its runs (z-order: above what came before) */
  order: number;
  ops: number[];
  dir: Pt;
  up: Pt;
  size: number;
}

const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const sub = (a: Pt, b: Pt) => ({ x: a.x - b.x, y: a.y - b.y });
const paintKey = (p: Paint | null) => (!p ? "-" : p.k === "rgb" ? p.hex : p.k === "shading" ? `sh${p.sh.type}${p.sh.stops.map((s) => s[1]).join("")}` : p.k);
export const styleKey = (s: SegStyle) =>
  `${s.font.key}|${s.font.weight}|${Math.round(s.size * 10)}|${paintKey(s.fill)}|${paintKey(s.stroke)}|${Math.round(s.alpha * 100)}`;

function fragmentsOf(item: TextItem): Fragment[] {
  const r = item.run;
  const em = r.size || 1;
  const style: SegStyle = {
    font: resolveFont(r.font),
    size: r.size,
    fill: r.fill,
    stroke: r.stroke,
    strokeWidth: r.strokeWidth,
    alpha: r.alpha,
  };
  const out: Fragment[] = [];
  let text = "";
  let s0 = 0, s1 = 0;
  const at = (s: number) => ({ x: r.origin.x + r.dir.x * s, y: r.origin.y + r.dir.y * s });
  const flush = () => {
    const t = text.replace(/\s+$/, "");
    if (t.trim()) out.push({ text: t.replace(/^\s+/, ""), p0: at(s0), p1: at(s1), dir: r.dir, up: r.up, size: em, style, order: item.i, skewed: r.skewed });
    text = "";
  };
  let prevE: number | null = null;
  let prevSpace = false;
  for (const g of r.glyphs) {
    const isSpace = /^\s+$/.test(g.ch);
    if (prevE !== null) {
      const gap = g.s - prevE;
      if (gap > 2.5 * em || gap < -0.6 * em) {
        flush();
        prevE = null;
      } else if (gap > 0.18 * em && !isSpace && !prevSpace && text) {
        text += " ";
      }
    }
    if (!text && isSpace) {
      prevE = g.e;
      continue; // no leading spaces in a fragment
    }
    if (!text) s0 = g.s;
    text += isSpace ? " " : g.ch;
    if (!isSpace) s1 = g.e;
    prevE = g.e;
    prevSpace = isSpace;
  }
  flush();
  return out;
}

/** Glyph runs (draw order) → text blocks. */
export function layoutText(items: TextItem[]): TextBlock[] {
  const frags = items.flatMap(fragmentsOf);

  // ---- fragments → lines ----
  const lines: (TextLine & { end: number })[] = [];
  for (const f of frags) {
    let joined = false;
    for (let k = lines.length - 1; k >= Math.max(0, lines.length - 8); k--) {
      const L = lines[k];
      if (dot(L.dir, f.dir) < 0.999) continue;
      const rel = sub(f.p0, L.p0);
      const across = dot(rel, L.up);
      const em = Math.max(L.size, f.size);
      if (Math.abs(across) > 0.25 * Math.min(L.size, f.size)) continue;
      const ratio = f.size / L.size;
      if (ratio < 0.5 || ratio > 2) continue;
      const along = dot(rel, L.dir);
      const gap = along - L.end;
      if (gap < -0.3 * em || gap > 1.5 * em) continue;
      const lastSeg = L.segs[L.segs.length - 1];
      const space = gap > 0.18 * em && !/\s$/.test(lastSeg.text) ? " " : "";
      if (styleKey(lastSeg.style) === styleKey(f.style)) lastSeg.text += space + f.text;
      else {
        if (space) lastSeg.text += space;
        L.segs.push({ text: f.text, style: f.style });
      }
      L.end = Math.max(L.end, dot(sub(f.p1, L.p0), L.dir));
      L.p1 = { x: L.p0.x + L.dir.x * L.end, y: L.p0.y + L.dir.y * L.end };
      L.order = Math.max(L.order, f.order);
      if (!L.ops.includes(f.order)) L.ops.push(f.order);
      L.skewed ||= f.skewed;
      // the line's size is its largest letter (spans carry the others)
      if (f.size > L.size) L.size = f.size;
      joined = true;
      break;
    }
    if (!joined) {
      lines.push({
        segs: [{ text: f.text, style: f.style }], p0: f.p0, p1: f.p1, dir: f.dir, up: f.up,
        size: f.size, order: f.order, ops: [f.order], skewed: f.skewed, end: dot(sub(f.p1, f.p0), f.dir),
      });
    }
  }

  // ---- lines → blocks ----
  const blocks: (TextBlock & { cands: Set<"left" | "center" | "right"> })[] = [];
  const dominant = (L: TextLine) => {
    let best = L.segs[0].style, n = -1;
    const count = new Map<string, number>();
    for (const s of L.segs) {
      const k = styleKey(s.style);
      const c = (count.get(k) ?? 0) + s.text.length;
      count.set(k, c);
      if (c > n) {
        n = c;
        best = s.style;
      }
    }
    return best;
  };
  for (const L of lines) {
    const ds = dominant(L);
    let placed = false;
    for (let k = blocks.length - 1; k >= Math.max(0, blocks.length - 4); k--) {
      const B = blocks[k];
      const A = B.lines[B.lines.length - 1];
      if (dot(A.dir, L.dir) < 0.999) continue;
      const da = dominant(A);
      if (da.font.key !== ds.font.key || Math.abs(L.size - A.size) > 0.08 * A.size) continue;
      // baseline step, measured downwards (against "up")
      const step = -dot(sub(L.p0, A.p0), A.up) / A.size;
      if (step < 0.9 || step > 2.2) continue;
      if (B.leading !== null && Math.abs(step - B.leading) > 0.08 * B.leading) continue;
      // horizontal relationship, along the baseline from the block's first line
      const first = B.lines[0];
      const pos = (p: Pt) => dot(sub(p, first.p0), first.dir);
      const aL = pos(A.p0), aR = pos(A.p1), lL = pos(L.p0), lR = pos(L.p1);
      if (lR < aL - 0.5 * A.size || lL > aR + 0.5 * A.size) continue; // no overlap
      const tol = 0.6 * A.size;
      const cands = new Set(
        [...B.cands].filter((c) =>
          c === "left" ? Math.abs(lL - pos(first.p0)) <= tol
            : c === "right" ? Math.abs(lR - pos(first.p1)) <= tol
              : Math.abs((lL + lR) / 2 - (pos(first.p0) + pos(first.p1)) / 2) <= tol
        )
      );
      if (cands.size === 0) continue;
      B.cands = cands;
      B.lines.push(L);
      B.leading = B.leading === null ? step : (B.leading * (B.lines.length - 2) + step) / (B.lines.length - 1);
      B.order = Math.max(B.order, L.order);
      B.ops.push(...L.ops);
      placed = true;
      break;
    }
    if (!placed) {
      blocks.push({
        lines: [L], align: "left", leading: null, order: L.order, ops: [...L.ops], dir: L.dir, up: L.up, size: L.size,
        cands: new Set(["left", "center", "right"]),
      });
    }
  }
  return blocks.map(({ cands, ...b }) => ({
    ...b,
    align: b.lines.length < 2 ? "left" : cands.has("left") ? "left" : cands.has("center") ? "center" : "right",
  }));
}
