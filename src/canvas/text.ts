import type { TextObj, TextSpan } from "./types";
import { cleanLineHeight } from "./types";
import { FONT_CATALOG } from "./fontCatalog";

export const LINE_H = 1.2;

export type FontCategory = "sans" | "serif" | "display" | "handwriting" | "mono";

export interface FontDef {
  key: string; // stored on TextObj.fontFamily
  label: string; // picker label
  css: string; // CSS font-family stack
  weights: number[]; // static weights with font files (ascending)
  category: FontCategory;
  /** Loaded on demand from the Fontsource CDN (fontLoader.ts); bundled
   *  fonts ship in the app and work offline. */
  remote?: boolean;
  /** Has a latin-ext file (accented letters beyond Western European). */
  ext?: boolean;
}

/** Fonts bundled via @fontsource (imports in index.css). Registry weights
 *  must exactly match the imported weight files. */
const BUNDLED_FONTS: FontDef[] = [
  { key: "Space Grotesk", label: "Space Grotesk", css: "'Space Grotesk', sans-serif", weights: [300, 400, 500, 600, 700], category: "sans", ext: true },
  { key: "Inter", label: "Inter", css: "'Inter', sans-serif", weights: [400, 500, 600, 700, 800, 900], category: "sans", ext: true },
  { key: "Playfair Display", label: "Playfair Display", css: "'Playfair Display', serif", weights: [400, 500, 600, 700, 800, 900], category: "serif", ext: true },
  { key: "Bebas Neue", label: "Bebas Neue", css: "'Bebas Neue', sans-serif", weights: [400], category: "display", ext: true },
  { key: "Oswald", label: "Oswald", css: "'Oswald', sans-serif", weights: [200, 300, 400, 500, 600, 700], category: "sans", ext: true },
  { key: "Merriweather", label: "Merriweather", css: "'Merriweather', serif", weights: [300, 400, 700, 900], category: "serif", ext: true },
  { key: "Lobster", label: "Lobster", css: "'Lobster', cursive", weights: [400], category: "display", ext: true },
  { key: "JetBrains Mono", label: "JetBrains Mono", css: "'JetBrains Mono', monospace", weights: [400, 500, 700], category: "mono", ext: true },
];

const CATEGORY: Record<string, [FontCategory, string]> = {
  s: ["sans", "sans-serif"],
  f: ["serif", "serif"],
  d: ["display", "sans-serif"],
  h: ["handwriting", "cursive"],
  m: ["mono", "monospace"],
};

/** Every font the editor offers: the bundled set first, then ~1,370 popular
 *  Google Fonts (fontCatalog.ts) that load when first used. */
export const FONTS: FontDef[] = [
  ...BUNDLED_FONTS,
  ...FONT_CATALOG.map(([family, cat, weights, ext]): FontDef => {
    const [category, generic] = CATEGORY[cat] ?? CATEGORY.s;
    return { key: family, label: family, css: `'${family}', ${generic}`, weights, category, remote: true, ext: ext === 1 };
  }),
];

const BY_KEY = new Map(FONTS.map((f) => [f.key, f]));

export const DEFAULT_FONT = "Space Grotesk";

export function fontDef(family: string): FontDef | undefined {
  return BY_KEY.get(family);
}

export function isFontKey(family: unknown): family is string {
  return typeof family === "string" && BY_KEY.has(family);
}

export function fontCss(family: string): string {
  return BY_KEY.get(family)?.css ?? FONTS[0].css;
}

export function fontWeights(family: string): number[] {
  return BY_KEY.get(family)?.weights ?? FONTS[0].weights;
}

/** Snap to the closest weight a family actually ships (used when switching fonts). */
export function nearestWeight(family: string, want: number): number {
  const ws = fontWeights(family);
  let best = ws[0];
  for (const w of ws) {
    if (Math.abs(w - want) < Math.abs(best - want)) best = w;
  }
  return best;
}

export function textFont(
  o: Pick<TextObj, "fontSize" | "fontWeight" | "fontFamily">
): string {
  return `${o.fontWeight} ${o.fontSize}px ${fontCss(o.fontFamily)}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Extra width tracking adds to a line: between letters only (the box hugs
 *  the glyphs), counted in code points so emoji/astral chars count once. */
export function trackingWidth(line: string, fontSize: number, letterSpacing = 0): number {
  if (!line || !letterSpacing || !Number.isFinite(letterSpacing)) return 0;
  return letterSpacing * fontSize * Math.max(0, [...line].length - 1);
}

export function measureLineWidth(
  line: string, fontSize: number, fontWeight: number, fontFamily: string, letterSpacing = 0
): number {
  if (!line) return 0;
  return Math.max(0, rawLineWidth(line, fontSize, fontWeight, fontFamily) + trackingWidth(line, fontSize, letterSpacing));
}

function rawLineWidth(
  line: string, fontSize: number, fontWeight: number, fontFamily: string
): number {
  try {
    if (!measureCtx) {
      const c = document.createElement("canvas");
      measureCtx = c.getContext("2d");
    }
    if (measureCtx) {
      measureCtx.font = `${fontWeight} ${fontSize}px ${fontCss(fontFamily)}`;
      return measureCtx.measureText(line).width;
    }
  } catch {
    // non-DOM environment: fall through to estimate
  }
  return line.length * fontSize * 0.55;
}

/** Split raw text into laid-out lines, word-wrapping at wrapW when set. */
export function layoutText(
  raw: unknown, fontSize: number, fontWeight: number, fontFamily: string, wrapW: number | null, letterSpacing = 0,
  spans?: TextSpan[]
): string[] {
  const paras = (typeof raw === "string" ? raw : "").split("\n");
  if (wrapW == null) return paras.length ? paras : [""];
  const base = { fontSize, fontWeight, fontFamily, letterSpacing };
  const out: string[] = [];
  let paraStart = 0; // raw index of the paragraph (spans are raw-indexed)
  for (const p of paras) {
    const pStart = paraStart;
    paraStart += p.length + 1;
    if (!p) {
      out.push("");
      continue;
    }
    // keep the real whitespace runs: every laid-out line must be an exact
    // slice of the raw text (lineStarts maps character spans through it);
    // only the run at a wrap point is consumed
    const parts = p.split(/(\s+)/); // word, sep, word, sep, ...
    let line = parts[0];
    let lineStart = 0, pos = parts[0].length;
    for (let i = 1; i < parts.length; i += 2) {
      const sep = parts[i], w = parts[i + 1] ?? "";
      const wStart = pos + sep.length;
      pos = wStart + w.length;
      const trial = line + sep + w;
      if (!line.trim() || richLineWidth(trial, pStart + lineStart, spans, base) <= wrapW) {
        line = trial;
      } else if (w) {
        out.push(line);
        line = w;
        lineStart = wStart;
      }
      // a trailing whitespace run that doesn't fit is simply not drawn
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

/** Raw-text index where each laid-out line begins. Lets character spans
 *  (TextObj.spans, indexed over the raw text) map onto rendered lines.
 *  Walks the characters each line consumed: newline after paragraph
 *  splits, collapsed whitespace runs after wraps. */
export function lineStarts(raw: string, lines: string[]): number[] {
  const starts: number[] = [];
  let pos = 0;
  for (const l of lines) {
    starts.push(pos);
    pos += l.length;
    if (pos < raw.length) {
      if (raw[pos] === "\n") pos += 1;
      else while (pos < raw.length && /\s/.test(raw[pos])) pos += 1;
    }
  }
  return starts;
}

export function measureTextBlock(
  o: Pick<TextObj, "lines" | "fontSize" | "fontWeight" | "fontFamily"> & { letterSpacing?: number; text?: string; spans?: TextSpan[]; lineHeight?: number }
): { w: number; h: number } {
  const raw = Array.isArray(o?.lines) ? o.lines : [];
  const lines = raw.filter((l) => typeof l === "string");
  const safe = lines.length ? lines : [""];
  const base = { fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: o.letterSpacing ?? 0 };
  const spans = typeof o.text === "string" ? o.spans : undefined;
  const starts = spans?.length ? lineStarts(o.text as string, safe) : [];
  const widths = safe.map((l, i) => richLineWidth(l, starts[i] ?? 0, spans, base));
  const w = Math.max(1, ...widths.filter((n) => Number.isFinite(n)));
  const h = Math.ceil(textLineMetrics({ text: o.text, lines: safe, fontSize: o.fontSize, spans, lineHeight: o.lineHeight }).h);
  return { w: Math.ceil(w), h: Number.isFinite(h) ? h : 1 };
}

type RichRun = { text: string; size: number; weight: number; family: string };

/** Measured runs of one line: span overrides resolved to registry keys. */
function richRuns(
  line: string, lineStart: number, spans: TextSpan[] | undefined,
  base: { fontSize: number; fontWeight: number; fontFamily: string }
): RichRun[] {
  const plain = (text: string): RichRun => ({ text, size: base.fontSize, weight: base.fontWeight, family: base.fontFamily });
  if (!spans?.length || !line) return [plain(line)];
  const out: RichRun[] = [];
  let pos = 0;
  const relevant = spans
    .filter((sp) => sp && sp.end > lineStart && sp.start < lineStart + line.length)
    .sort((a, b) => a.start - b.start);
  for (const sp of relevant) {
    const s = Math.max(pos, sp.start - lineStart), e = Math.min(line.length, sp.end - lineStart);
    if (e <= s) continue;
    if (s > pos) out.push(plain(line.slice(pos, s)));
    const size = typeof sp.fontSize === "number" && Number.isFinite(sp.fontSize) && sp.fontSize > 0 ? sp.fontSize : base.fontSize;
    out.push({ text: line.slice(s, e), size, weight: sp.fontWeight ?? base.fontWeight, family: sp.fontFamily ?? base.fontFamily });
    pos = e;
  }
  if (pos < line.length) out.push(plain(line.slice(pos)));
  return out;
}

/** Line width honouring per-letter span size/weight/font (spans index the
 *  raw text; lineStart is where this line begins in it). */
export function richLineWidth(
  line: string, lineStart: number, spans: TextSpan[] | undefined,
  base: { fontSize: number; fontWeight: number; fontFamily: string; letterSpacing?: number }
): number {
  const ls = base.letterSpacing ?? 0;
  if (!spans?.length) return measureLineWidth(line, base.fontSize, base.fontWeight, base.fontFamily, ls);
  let w = 0;
  for (const r of richRuns(line, lineStart, spans, base)) w += measureLineWidth(r.text, r.size, r.weight, r.family, 0);
  // renderers apply one letter-spacing (base size) to the whole line
  return Math.max(0, w + trackingWidth(line, base.fontSize, ls));
}

/**
 * Horizontal offset of each laid-out line inside the text box (o.w) for
 * TextObj.align: (w - lineW) / 2 centred, w - lineW right. Unset/"left" (and
 * garbage) is all zeros, so unaligned text renders exactly as before. Line
 * widths use richLineWidth (spans + tracking), trailing whitespace excluded
 * so the visible glyphs sit centred / flush right. Shared by the canvas,
 * export, clip, outline and caret code so every view agrees. Type on a path
 * ignores alignment — callers only use this for straight text.
 */
export function lineOffsets(
  o: { text?: unknown; w?: number; align?: unknown; fontSize: number; fontWeight: number; fontFamily: string; letterSpacing?: number; spans?: TextSpan[] },
  lines: string[], starts?: number[]
): number[] {
  const align = o.align;
  if (align !== "center" && align !== "right") return lines.map(() => 0);
  const boxW = typeof o.w === "number" && Number.isFinite(o.w) ? o.w : 0;
  const spans = typeof o.text === "string" && Array.isArray(o.spans) && o.spans.length ? o.spans : undefined;
  const st = starts ?? (spans ? lineStarts(o.text as string, lines) : []);
  const ls = typeof o.letterSpacing === "number" && Number.isFinite(o.letterSpacing) ? o.letterSpacing : 0;
  const base = { fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: ls };
  return lines.map((l, i) => {
    const lw = richLineWidth(l.replace(/\s+$/, ""), st[i] ?? 0, spans, base);
    const off = align === "center" ? (boxW - lw) / 2 : boxW - lw;
    return Number.isFinite(off) ? Math.round(off * 100) / 100 : 0;
  });
}

/** Box x after a re-measure changes the width from oldW to newW: centred
 *  text grows/shrinks around its middle, right-aligned text around its right
 *  edge (Canva), left/unset keeps x. Type on a path ignores alignment. */
export function alignedBoxX(
  o: { x: number; align?: unknown; curve?: number; onPath?: unknown }, oldW: number, newW: number
): number {
  const dw = newW - oldW;
  if (!Number.isFinite(dw) || dw === 0 || o.onPath || Math.abs(o.curve ?? 0) >= 1) return o.x;
  if (o.align === "center") return Math.round((o.x - dw / 2) * 100) / 100;
  if (o.align === "right") return Math.round((o.x - dw) * 100) / 100;
  return o.x;
}

/**
 * Vertical metrics shared by the canvas, export and clip renderers: each line
 * is as tall as its biggest letter (span fontSize) and its baseline sits at
 * 0.85 of that size below the line top. Without size spans this is the
 * classic fontSize * 0.85 + i * fontSize * LINE_H. Offsets are from o.y.
 */
export function textLineMetrics(
  o: { text?: unknown; lines: string[]; fontSize: number; spans?: TextSpan[]; lineHeight?: unknown }
): { sizes: number[]; baselines: number[]; h: number } {
  const fs = Number.isFinite(o.fontSize) && o.fontSize > 0 ? o.fontSize : 1;
  const lh = lineHeightOf(o);
  const lines = Array.isArray(o.lines) && o.lines.length ? o.lines : [""];
  const sized = typeof o.text === "string" && !!o.spans?.some((sp) => sp && sp.fontSize !== undefined);
  const starts = sized ? lineStarts(o.text as string, lines) : [];
  const sizes = lines.map((l, i) =>
    sized && l
      ? Math.max(...richRuns(l, starts[i] ?? 0, o.spans, { fontSize: fs, fontWeight: 400, fontFamily: "" }).map((r) => r.size))
      : fs
  );
  const baselines: number[] = [];
  let top = 0;
  sizes.forEach((sz, i) => {
    baselines.push(top + sz * 0.85);
    // the last line keeps the classic 1.2 box so a tight or loose leading
    // never clips descenders or pads the box below the final line
    top += sz * (i < sizes.length - 1 ? lh : LINE_H);
  });
  return { sizes, baselines, h: top };
}

/** Line spacing multiplier of a text object (unset / garbage = LINE_H). */
export function lineHeightOf(o: { lineHeight?: unknown }): number {
  return cleanLineHeight(o?.lineHeight) ?? LINE_H;
}

/** Type on a path renders one line: paragraph breaks become spaces (same
 *  length, so raw-indexed spans still line up). */
export const pathLine = (raw: unknown): string => (typeof raw === "string" ? raw : "").replace(/\n/g, " ");

/**
 * Arc text geometry. The baseline is a circular arc whose length equals the
 * text width, centred on 12 o'clock (curve > 0, glyphs outside the ring) or
 * 6 o'clock (curve < 0, glyphs inside). Returns the arc as a path `d` relative
 * to the box top-left plus the box size, so render, export and selection all
 * agree. The arc is two halves (each ≤ 180°) so a full ring never collapses.
 */
export function arcLayout(textW: number, fontSize: number, curve: number): { d: string; w: number; h: number } {
  const W = Math.max(1, Number.isFinite(textW) ? textW : 1);
  const fs = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 1;
  const deg = Math.max(1, Math.min(360, Math.abs(curve)));
  const th = (deg * Math.PI) / 180;
  const R = W / th;
  const up = curve > 0;
  const mid = up ? -Math.PI / 2 : Math.PI / 2;
  // reading direction: left → right across the top (clockwise) or bottom
  const a0 = up ? mid - th / 2 : mid + th / 2;
  const a1 = up ? mid + th / 2 : mid - th / 2;
  const asc = fs * 0.85, desc = fs * 0.25;
  const rIn = up ? R - desc : R - asc, rOut = up ? R + asc : R + desc;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    for (const r of [Math.max(0, rIn), rOut]) {
      const x = r * Math.cos(a), y = r * Math.sin(a);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  const f = (n: number) => String(Math.round(n * 100) / 100);
  const pt = (a: number) => `${f(R * Math.cos(a) - x0)} ${f(R * Math.sin(a) - y0)}`;
  const sweep = up ? 1 : 0;
  const d = `M ${pt(a0)} A ${f(R)} ${f(R)} 0 0 ${sweep} ${pt(mid)} A ${f(R)} ${f(R)} 0 0 ${sweep} ${pt(a1)}`;
  return { d, w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0) };
}

/** The text-path baseline of a text object (relative to its x/y), or null
 *  for ordinary straight text. Attached paths win over arcs. */
export function textPathD(
  o: Pick<TextObj, "text" | "fontSize" | "fontWeight" | "fontFamily"> & { letterSpacing?: number; spans?: TextSpan[]; curve?: number; onPath?: { d: string; offset: number } }
): { d: string; offset: number; arc: boolean } | null {
  if (o.onPath && typeof o.onPath.d === "string" && o.onPath.d) {
    return { d: o.onPath.d, offset: Number.isFinite(o.onPath.offset) ? o.onPath.offset : 0, arc: false };
  }
  const c = typeof o.curve === "number" && Number.isFinite(o.curve) ? o.curve : 0;
  if (Math.abs(c) < 1) return null;
  const w = richLineWidth(pathLine(o.text), 0, o.spans, {
    fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: o.letterSpacing ?? 0,
  });
  return { d: arcLayout(w, o.fontSize, c).d, offset: 50, arc: true };
}

/** Recompute lines + w/h after a text/size/weight/font/wrap edit. Returns a patch. */
export function syncTextBox(
  o: Pick<TextObj, "text" | "lines" | "wrapW" | "fontSize" | "fontWeight" | "fontFamily"> & {
    letterSpacing?: number; spans?: TextSpan[]; align?: unknown; lineHeight?: number;
    curve?: number; onPath?: { d: string; offset: number }; w?: number; h?: number;
  }
): { lines: string[]; w: number; h: number } {
  const ls = o.letterSpacing ?? 0;
  // type on a path: one line; an attached path owns the box, an arc sizes it
  if (o.onPath && typeof o.onPath.d === "string" && o.onPath.d) {
    return { lines: [pathLine(o.text)], w: Math.max(1, o.w ?? 1), h: Math.max(1, o.h ?? 1) };
  }
  if (typeof o.curve === "number" && Math.abs(o.curve) >= 1) {
    const line = pathLine(o.text);
    const tw = richLineWidth(line, 0, o.spans, { fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: ls });
    const a = arcLayout(tw, o.fontSize, o.curve);
    return { lines: [line], w: a.w, h: a.h };
  }
  const lines = layoutText(o.text, o.fontSize, o.fontWeight, o.fontFamily, o.wrapW, ls, o.spans);
  const { w, h } = measureTextBlock({
    lines, fontSize: o.fontSize, fontWeight: o.fontWeight, fontFamily: o.fontFamily, letterSpacing: ls,
    text: o.text, spans: o.spans, lineHeight: o.lineHeight,
  });
  // centred / right text in a wrap box keeps the wrap width as its box, so
  // the lines don't jump sideways when an edit shortens the longest one
  const aligned = o.align === "center" || o.align === "right";
  if (aligned && o.wrapW != null && Number.isFinite(o.wrapW)) return { lines, w: Math.max(w, Math.ceil(o.wrapW)), h };
  return { lines, w, h };
}

// ---------- per-letter style spans (TextObj.spans) ----------

export type SpanPatch = Partial<Pick<TextSpan, "fill" | "fontWeight" | "fontSize" | "fontFamily">>;

/** Clamp spans to the text length and drop degenerate ranges. */
export function normalizeSpans(
  spans: TextSpan[] | undefined, len: number
): TextSpan[] | undefined {
  if (!spans || spans.length === 0) return undefined;
  const out = spans
    .map((sp) => ({
      ...sp,
      start: Math.max(0, Math.min(sp.start, len)),
      end: Math.max(0, Math.min(sp.end, len)),
    }))
    .filter((sp) => sp.end > sp.start)
    .sort((a, b) => a.start - b.start);
  return out.length > 0 ? out : undefined;
}

const SPAN_PROPS = ["fill", "fontWeight", "fontSize", "fontFamily"] as const;

/** Neighbours with identical overrides become one span (keeps the list under
 *  the validator's span cap through many small edits); bare spans drop. */
function compactSpans(spans: TextSpan[]): TextSpan[] {
  const out: TextSpan[] = [];
  for (const sp of spans) {
    if (!SPAN_PROPS.some((k) => sp[k] !== undefined)) continue;
    const prev = out[out.length - 1];
    if (prev && prev.end === sp.start && SPAN_PROPS.every((k) => prev[k] === sp[k])) prev.end = sp.end;
    else out.push({ ...sp });
  }
  return out;
}

/** Style the character range [start, end): overlapping spans are split and
 *  the patch MERGES into whatever the range already had (recoloring letters
 *  keeps their size). A prop set to undefined in the patch clears that
 *  override (back to the text object's value). */
export function applySpanStyle(
  spans: TextSpan[] | undefined, start: number, end: number, patch: SpanPatch
): TextSpan[] {
  // Defensive: RunStyle.fontFamily is a CSS stack — never store it as a
  // TextSpan key (would break fontCss/nearestWeight lookups). Drop it.
  const safe: SpanPatch = { ...patch };
  if (typeof safe.fontFamily === "string" && /[,']/.test(safe.fontFamily)) {
    const hit = FONTS.find((f) => f.css === safe.fontFamily);
    safe.fontFamily = hit ? hit.key : undefined;
    if (!safe.fontFamily) delete safe.fontFamily;
  }
  const s0 = Math.max(0, Math.min(start, end));
  const e0 = Math.max(s0, end);
  if (e0 <= s0) return spans ?? [];
  const out: TextSpan[] = [];
  const inside: TextSpan[] = [];
  const sorted = [...(spans ?? [])].sort((a, b) => a.start - b.start);
  for (const sp of sorted) {
    const s = Math.max(0, sp.start), e = Math.max(s, sp.end);
    if (e <= s0 || s >= e0) {
      out.push({ ...sp, start: s, end: e }); // outside the styled range
      continue;
    }
    if (s < s0) out.push({ ...sp, start: s, end: s0 }); // untouched head
    if (e > e0) out.push({ ...sp, start: e0, end: e }); // untouched tail
    inside.push({ ...sp, start: Math.max(s, s0), end: Math.min(e, e0) });
  }
  // walk [s0, e0): styled fragments and the bare gaps between them all get
  // the patch on top of what they had
  let pos = s0;
  const seg = (sp: TextSpan) => {
    const merged = { ...sp, ...safe } as TextSpan;
    for (const k of SPAN_PROPS) if (merged[k] === undefined) delete merged[k];
    out.push(merged);
  };
  for (const f of inside) {
    if (f.start > pos) seg({ start: pos, end: f.start });
    if (f.end > Math.max(pos, f.start)) seg({ ...f, start: Math.max(pos, f.start) });
    pos = Math.max(pos, f.end);
  }
  if (pos < e0) seg({ start: pos, end: e0 });
  return compactSpans(out.sort((a, b) => a.start - b.start));
}

/** Resize: span sizes follow the text's own font scale, so big letters stay
 *  big relative to the rest. Kept inside the load validator's 1–1000. */
export function scaleSpans(spans: TextSpan[] | undefined, k: number): TextSpan[] | undefined {
  if (!spans?.length || !Number.isFinite(k) || k <= 0 || k === 1) return spans;
  return spans.map((sp) =>
    typeof sp.fontSize === "number"
      ? { ...sp, fontSize: Math.min(1000, Math.max(1, Math.round(sp.fontSize * k * 100) / 100)) }
      : sp
  );
}

/** The effective style of the character at `index` (span overrides over
 *  the text object's own values) — what the letter style bar shows. */
export function styleAt(
  o: Pick<TextObj, "fill" | "fontSize" | "fontWeight" | "fontFamily" | "spans">, index: number
): { fill: string; fontSize: number; fontWeight: number; fontFamily: string } {
  const sp = o.spans?.find((s) => s.start <= index && index < s.end);
  return {
    fill: sp?.fill ?? (typeof o.fill === "string" ? o.fill : "#111214"),
    fontSize: sp?.fontSize ?? o.fontSize,
    fontWeight: sp?.fontWeight ?? o.fontWeight,
    fontFamily: sp?.fontFamily ?? o.fontFamily,
  };
}

/** Shift span boundaries after an inline text edit: spans keep styling the
 *  same characters across insertions/deletions at the caret. */
export function remapSpansAfterEdit(
  spans: TextSpan[] | undefined, oldText: string, newText: string
): TextSpan[] | undefined {
  if (!spans || spans.length === 0) return undefined;
  const minLen = Math.min(oldText.length, newText.length);
  let p = 0;
  while (p < minLen && oldText[p] === newText[p]) p++;
  let s = 0;
  while (
    s < minLen - p &&
    oldText[oldText.length - 1 - s] === newText[newText.length - 1 - s]
  ) {
    s++;
  }
  const delta = newText.length - oldText.length;
  const editStart = p, editEndOld = oldText.length - s, editEndNew = newText.length - s;
  const mapPt = (b: number, isEnd: boolean) =>
    b <= editStart ? b : b >= editEndOld ? b + delta : isEnd ? editEndNew : editStart;
  const out = spans
    .map((sp) => ({ ...sp, start: mapPt(sp.start, false), end: mapPt(sp.end, true) }))
    .filter((sp) => sp.end > sp.start)
    .sort((a, b) => a.start - b.start);
  return out.length > 0 ? out : undefined;
}

/** One rendered run inside a laid-out line: the text slice plus whichever
 *  span overrides apply (null = inherit the text object's values).
 *  NOTE: RunStyle.fontFamily is a CSS stack (fontCss output), NOT a registry
 *  key — never write it back to TextSpan.fontFamily (which must stay a key). */
export interface RunStyle {
  fill?: string;
  fontWeight?: number;
  fontSize?: number;
  fontFamily?: string; // CSS stack
  fontKey?: string; // registry key of fontFamily (for font-table lookups)
}

export interface SpanRun {
  text: string;
  style: RunStyle | null;
}

/** Split a laid-out line into styled runs. `lineStart` is the raw-text index
 *  where the line begins (see lineStarts). */
export function styledRuns(line: string, lineStart: number, spans: TextSpan[]): SpanRun[] {
  if (!spans || spans.length === 0 || !line) return [{ text: line, style: null }];
  const relevant = spans
    .filter((sp) => sp && typeof sp === "object")
    .filter((sp) => sp.end > lineStart && sp.start < lineStart + line.length)
    .sort((a, b) => a.start - b.start);
  if (relevant.length === 0) return [{ text: line, style: null }];
  const runs: SpanRun[] = [];
  let pos = 0; // index within the line
  for (const sp of relevant) {
    const s = Math.max(0, sp.start - lineStart);
    const e = Math.min(line.length, sp.end - lineStart);
    if (e <= s) continue;
    if (s > pos) runs.push({ text: line.slice(pos, s), style: null });
    const style: RunStyle = {};
    if (sp.fill !== undefined) style.fill = sp.fill;
    if (sp.fontWeight !== undefined) style.fontWeight = sp.fontWeight;
    if (sp.fontSize !== undefined) style.fontSize = sp.fontSize;
    if (sp.fontFamily !== undefined) {
      style.fontFamily = fontCss(sp.fontFamily);
      style.fontKey = sp.fontFamily;
    }
    runs.push({
      text: line.slice(s, e),
      style: Object.keys(style).length > 0 ? style : null,
    });
    pos = e;
  }
  if (pos < line.length) runs.push({ text: line.slice(pos), style: null });
  return runs;
}
