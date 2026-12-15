// Caret + selection geometry for live (WYSIWYG) text editing. Uses the same
// layout the renderers use (lines, lineStarts, textLineMetrics, richLineWidth),
// so a caret lands between the real glyphs even when letters have their own
// size or font. Coordinates are world space before the object's rotation
// (the caller wraps them in the same rotate() as ObjectNode).
import type { TextObj } from "./types";
import { LINE_H, lineHeightOf, lineOffsets, lineStarts, richLineWidth, textLineMetrics } from "./text";

type CaretText = Pick<TextObj, "x" | "y" | "text" | "lines" | "fontSize" | "fontWeight" | "fontFamily" | "spans" | "letterSpacing"> &
  Partial<Pick<TextObj, "w" | "align" | "lineHeight">>;

export interface TextLayout {
  lines: string[];
  starts: number[];
  tops: number[]; // line tops, offsets from o.y
  sizes: number[]; // each line's biggest letter
  offsets: number[]; // align: each line's x offset inside the box (0 = left)
}

export function caretLayout(o: CaretText): TextLayout {
  const lines = o.lines?.length ? o.lines : [o.text ?? ""];
  const starts = lineStarts(o.text ?? "", lines);
  const { sizes } = textLineMetrics({ text: o.text, lines, fontSize: o.fontSize, spans: o.spans, lineHeight: o.lineHeight });
  const lh = lineHeightOf(o);
  const tops: number[] = [];
  let top = 0;
  for (const sz of sizes) {
    tops.push(top);
    top += sz * lh;
  }
  return { lines, starts, tops, sizes, offsets: lineOffsets(o, lines, starts) };
}

/** Width from the line start to just before character `col` (letter
 *  spacing follows every drawn letter, as in SVG). */
function prefixWidth(o: CaretText, L: TextLayout, li: number, col: number): number {
  if (col <= 0) return 0;
  const line = L.lines[li];
  const ls = o.letterSpacing ?? 0;
  const base = { fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: 0 };
  return richLineWidth(line.slice(0, col), L.starts[li], o.spans, base) + ls * o.fontSize * [...line.slice(0, col)].length;
}

/** Laid-out line + column of a raw-text index. An index inside the
 *  whitespace a wrap swallowed sits at the end of its line. */
export function lineColOf(L: TextLayout, index: number): { li: number; col: number } {
  let li = 0;
  for (let i = 0; i < L.starts.length; i++) if (L.starts[i] <= index) li = i;
  return { li, col: Math.max(0, Math.min(index - L.starts[li], L.lines[li].length)) };
}

export function caretRect(o: CaretText, index: number, L = caretLayout(o)): { x: number; y: number; h: number } {
  const { li, col } = lineColOf(L, index);
  const sz = L.sizes[li];
  return { x: o.x + L.offsets[li] + prefixWidth(o, L, li, col), y: o.y + L.tops[li], h: sz * LINE_H };
}

/** One highlight rect per line the range [s, e) touches. */
export function selectionRects(o: CaretText, s: number, e: number, L = caretLayout(o)): { x: number; y: number; w: number; h: number }[] {
  if (e <= s) return [];
  const a = lineColOf(L, s), b = lineColOf(L, e);
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let li = a.li; li <= b.li; li++) {
    const c0 = li === a.li ? a.col : 0;
    const c1 = li === b.li ? b.col : L.lines[li].length;
    const x0 = prefixWidth(o, L, li, c0);
    // a selected line break shows as a small tail past the last letter
    const x1 = li < b.li && c1 === L.lines[li].length ? prefixWidth(o, L, li, c1) + L.sizes[li] * 0.3 : prefixWidth(o, L, li, c1);
    if (x1 > x0) out.push({ x: o.x + L.offsets[li] + x0, y: o.y + L.tops[li], w: x1 - x0, h: L.sizes[li] * LINE_H });
  }
  return out;
}

/** Nearest caret index to a point (world, unrotated). */
export function indexAtPoint(o: CaretText, px: number, py: number, L = caretLayout(o)): number {
  const dy = py - o.y;
  let li = 0;
  for (let i = 0; i < L.tops.length; i++) if (dy >= L.tops[i]) li = i;
  return L.starts[li] + colAtX(o, L, li, px - o.x - L.offsets[li]);
}

function colAtX(o: CaretText, L: TextLayout, li: number, x: number): number {
  const len = L.lines[li].length;
  let best = 0, bestD = Infinity;
  for (let c = 0; c <= len; c++) {
    const d = Math.abs(prefixWidth(o, L, li, c) - x);
    if (d < bestD) {
      best = c;
      bestD = d;
    } else if (d > bestD) break; // widths only grow along a line
  }
  return best;
}

/** Caret one laid-out line up (-1) or down (+1), keeping its x. Off the
 *  first/last line it goes to the text start/end, like a text field. */
export function verticalMove(o: CaretText, index: number, dir: -1 | 1, L = caretLayout(o)): number {
  const { li, col } = lineColOf(L, index);
  const to = li + dir;
  if (to < 0) return 0;
  if (to >= L.lines.length) return (o.text ?? "").length;
  // keep the on-screen x: lines can sit at different offsets (align)
  return L.starts[to] + colAtX(o, L, to, L.offsets[li] + prefixWidth(o, L, li, col) - L.offsets[to]);
}

/** Start / end of the laid-out line holding `index` (Home / End). */
export function lineEdge(o: CaretText, index: number, edge: "start" | "end", L = caretLayout(o)): number {
  const { li } = lineColOf(L, index);
  return edge === "start" ? L.starts[li] : L.starts[li] + L.lines[li].length;
}

/** The word around `index` (double-click). */
export function wordAt(text: string, index: number): { start: number; end: number } {
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}_'’-]/u.test(ch);
  let s = index, e = index;
  if (!isWord(text[s]) && isWord(text[s - 1])) s = e = index - 1;
  while (s > 0 && isWord(text[s - 1])) s--;
  while (e < text.length && isWord(text[e])) e++;
  return e > s ? { start: s, end: e } : { start: index, end: Math.min(text.length, index + 1) };
}
