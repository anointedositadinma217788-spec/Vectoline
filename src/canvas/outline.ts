// Create Outlines (Illustrator Type › Create Outlines): live text → vector
// paths from the bundled @fontsource .woff files via opentype.js. Layout
// mirrors the renderers (textLineMetrics baselines, styledRuns spans,
// letter-spacing, arc/attached text paths), so outlines land where the
// glyphs were drawn. DOM-free: fonts come through a pluggable loader
// (the app fetches Vite asset URLs; the bench reads node_modules).
import type { Font, Glyph } from "opentype.js";
import {
  uid, type Gradient, type PathObj, type TextObj, type VecObject,
} from "./types";
import { lineOffsets, lineStarts, nearestWeight, pathLine, styledRuns, textLineMetrics, textPathD } from "./text";
import { parsePathData } from "./pathData";

// ---------- fonts ----------

/** Loads one font file by its fontsource file name (e.g. inter-latin-400-normal.woff). */
export type FontFileLoader = (file: string) => Promise<ArrayBuffer | null>;

const defaultLoader: FontFileLoader = async (file) => {
  const { fontUrl } = await import("./fontUrls");
  const url = await fontUrl(file);
  if (!url) return null;
  const r = await fetch(url, (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(15000) } : undefined)); // never hang an export on one font
  return r.ok ? r.arrayBuffer() : null;
};

let loader: FontFileLoader = defaultLoader;
const cache = new Map<string, Promise<Font | null>>();

/** Swap the font source (tests); clears the parsed-font cache. */
export function setFontLoader(fn: FontFileLoader | null): void {
  loader = fn ?? defaultLoader;
  cache.clear();
}

const pkgOf = (family: string) => family.toLowerCase().trim().replace(/\s+/g, "-");

function loadFile(file: string): Promise<Font | null> {
  let p = cache.get(file);
  if (!p) {
    p = (async () => {
      try {
        const buf = await loader(file);
        if (!buf) return null;
        const ot = (await import("opentype.js")) as unknown as { parse?: (b: ArrayBuffer) => Font; default?: { parse: (b: ArrayBuffer) => Font } };
        const parse = ot.parse ?? ot.default?.parse;
        return parse ? parse(buf) : null;
      } catch {
        return null;
      }
    })();
    cache.set(file, p);
    const mine = p;
    void mine.then((v) => {
      if (v === null && cache.get(file) === mine) cache.delete(file); // retry next export
    });
  }
  return p;
}

type FontSet = Font[]; // latin first, then latin-ext for accented extras
const setKey = (family: string, weight: number) => `${family}|${weight}`;

async function loadSet(family: string, weight: number): Promise<FontSet> {
  const pkg = pkgOf(family);
  const fonts = await Promise.all(
    ["latin", "latin-ext"].map((sub) => loadFile(`${pkg}-${sub}-${weight}-normal.woff`))
  );
  return fonts.filter((f): f is Font => !!f);
}

/** Every family/weight a text object draws with (base + span overrides). */
function needs(o: TextObj): { family: string; weight: number }[] {
  const out = new Map<string, { family: string; weight: number }>();
  const add = (family: string, w: number) => {
    const weight = nearestWeight(family, w);
    out.set(setKey(family, weight), { family, weight });
  };
  add(o.fontFamily, o.fontWeight);
  for (const sp of o.spans ?? []) add(sp.fontFamily ?? o.fontFamily, sp.fontWeight ?? o.fontWeight);
  return [...out.values()];
}

export type FontTable = Map<string, FontSet>;

/** Load every font the given texts need. Missing files simply stay absent. */
export async function loadFontsFor(texts: TextObj[]): Promise<FontTable> {
  const table: FontTable = new Map();
  const wanted = new Map<string, { family: string; weight: number }>();
  for (const t of texts) for (const n of needs(t)) wanted.set(setKey(n.family, n.weight), n);
  await Promise.all(
    [...wanted.entries()].map(async ([k, n]) => {
      const set = await loadSet(n.family, n.weight);
      if (set.length) table.set(k, set);
    })
  );
  return table;
}

// ---------- geometry ----------

type Cmd = { t: "M" | "L" | "C" | "Q" | "Z"; p: number[] };
type Affine = (x: number, y: number) => [number, number];

/** One outlined glyph in world space. */
export interface GlyphOutline { cmds: Cmd[]; fill: string | Gradient; ch: string }

function glyphCmds(g: Glyph, size: number, at: Affine): Cmd[] {
  const out: Cmd[] = [];
  for (const c of g.getPath(0, 0, size).commands) {
    const pt = (x: number, y: number) => at(x, y);
    switch (c.type) {
      case "M": case "L": out.push({ t: c.type, p: pt(c.x, c.y) }); break;
      case "C": out.push({ t: "C", p: [...pt(c.x1, c.y1), ...pt(c.x2, c.y2), ...pt(c.x, c.y)] }); break;
      case "Q": out.push({ t: "Q", p: [...pt(c.x1, c.y1), ...pt(c.x, c.y)] }); break;
      case "Z": out.push({ t: "Z", p: [] }); break;
    }
  }
  return out;
}

interface Placed { glyph: Glyph; size: number; fill: string | Gradient; ch: string; x: number; adv: number }

/** Lay out one line of glyphs from x = 0 (advance + kerning + tracking). */
function layoutLine(
  o: TextObj, fonts: FontTable, line: string, lineStart: number, missing: Set<string>
): Placed[] {
  const out: Placed[] = [];
  const track = (o.letterSpacing ?? 0) * o.fontSize;
  let pen = 0;
  let prev: { font: Font; glyph: Glyph; size: number } | null = null;
  for (const run of styledRuns(line, lineStart, o.spans ?? [])) {
    const size = run.style?.fontSize ?? o.fontSize;
    const family = run.style?.fontKey ?? o.fontFamily;
    const set = fonts.get(setKey(family, nearestWeight(family, run.style?.fontWeight ?? o.fontWeight))) ?? [];
    const fill = run.style?.fill ?? o.fill;
    for (const ch of [...run.text]) {
      const font = set.find((f) => f.charToGlyphIndex(ch) > 0) ?? set[0];
      if (!font) { missing.add(ch); continue; }
      const glyph = font.charToGlyph(ch);
      const k = size / font.unitsPerEm;
      if (prev && prev.font === font && prev.size === size) pen += font.getKerningValue(prev.glyph, glyph) * k;
      const adv = (glyph.advanceWidth ?? 0) * k;
      // no bundled font has it: report, keep the spacing, never draw .notdef
      if (glyph.index === 0 && !/\s/.test(ch)) missing.add(ch);
      else out.push({ glyph, size, fill, ch, x: pen, adv });
      pen += adv + track;
      prev = { font, glyph, size };
    }
  }
  return out;
}

/** Flattened baseline path: points + cumulative lengths (first subpath). */
function sampler(d: string): { at: (s: number) => { x: number; y: number; a: number }; length: number } | null {
  const sub = parsePathData(d)?.find((s) => s.nodes.length >= 2);
  if (!sub) return null;
  const pts: { x: number; y: number }[] = [];
  const n = sub.nodes;
  const segs = sub.closed ? n.length : n.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = n[i], b = n[(i + 1) % n.length];
    const p1 = { x: a.x + (a.h2?.x ?? 0), y: a.y + (a.h2?.y ?? 0) };
    const p2 = { x: b.x + (b.h1?.x ?? 0), y: b.y + (b.h1?.y ?? 0) };
    const steps = a.h2 || b.h1 ? 24 : 1;
    for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      pts.push({
        x: u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x,
        y: u * u * u * a.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * b.y,
      });
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const length = cum[cum.length - 1];
  if (!(length > 0)) return null;
  const at = (s: number) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const p = pts[i - 1], q = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / seg));
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, a: Math.atan2(q.y - p.y, q.x - p.x) };
  };
  return { at, length };
}

/**
 * Outline one text object into world-space glyphs. Whitespace produces no
 * glyph; characters no bundled font covers are reported in `missing`.
 */
export function outlineGlyphs(o: TextObj, fonts: FontTable): { glyphs: GlyphOutline[]; missing: string[] } {
  const missing = new Set<string>();
  const glyphs: GlyphOutline[] = [];
  // the object's rotation is baked in (outlines get their own box)
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const ra = ((o.rotation || 0) * Math.PI) / 180;
  const rc = Math.cos(ra), rs = Math.sin(ra);
  const rot = (x: number, y: number): [number, number] =>
    ra ? [cx + (x - cx) * rc - (y - cy) * rs, cy + (x - cx) * rs + (y - cy) * rc] : [x, y];
  const push = (pl: Placed, at: Affine) => {
    if (/\s/.test(pl.ch)) return;
    const cmds = glyphCmds(pl.glyph, pl.size, at);
    if (cmds.length) glyphs.push({ cmds, fill: pl.fill, ch: pl.ch });
  };

  const tp = textPathD(o);
  if (tp) {
    const path = sampler(tp.d);
    const placed = layoutLine(o, fonts, pathLine(o.text), 0, missing);
    if (path) {
      const total = placed.length ? placed[placed.length - 1].x + placed[placed.length - 1].adv : 0;
      const start = tp.arc ? path.length / 2 - total / 2 : (path.length * tp.offset) / 100;
      for (const pl of placed) {
        const mid = start + pl.x + pl.adv / 2;
        if (mid < 0 || mid > path.length) continue; // off the path: SVG hides it too
        const p = path.at(mid);
        const c = Math.cos(p.a), s = Math.sin(p.a);
        const ox = o.x + p.x - c * (pl.adv / 2), oy = o.y + p.y - s * (pl.adv / 2);
        push(pl, (x, y) => rot(ox + x * c - y * s, oy + x * s + y * c));
      }
    }
    return { glyphs, missing: [...missing] };
  }

  const lines = o.lines?.length ? o.lines : [o.text ?? ""];
  const starts = lineStarts(o.text ?? "", lines);
  const bl = textLineMetrics({ text: o.text, lines, fontSize: o.fontSize, spans: o.spans, lineHeight: o.lineHeight }).baselines;
  // align: the same per-line offsets the renderers use (0 when unset/left)
  const offs = lineOffsets(o, lines, starts);
  lines.forEach((line, li) => {
    const by = o.y + bl[li];
    for (const pl of layoutLine(o, fonts, line, starts[li] ?? 0, missing)) {
      const ox = o.x + offs[li] + pl.x;
      push(pl, (x, y) => rot(ox + x, by + y));
    }
  });
  return { glyphs, missing: [...missing] };
}

const f2 = (n: number) => String(Math.round(n * 100) / 100);

/** World glyphs → one path object (box = control-point bounds). */
function toPath(cmds: Cmd[], o: TextObj, fill: string | Gradient, extra: Partial<PathObj>): PathObj | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cmds) for (let i = 0; i < c.p.length; i += 2) {
    x0 = Math.min(x0, c.p[i]); x1 = Math.max(x1, c.p[i]);
    y0 = Math.min(y0, c.p[i + 1]); y1 = Math.max(y1, c.p[i + 1]);
  }
  if (!Number.isFinite(x0)) return null;
  const d = cmds
    .map((c) => (c.t === "Z" ? "Z" : `${c.t} ${c.p.map((v, i) => f2(v - (i % 2 ? y0 : x0))).join(" ")}`))
    .join(" ");
  const outline = o.outlineOn === true && o.stroke !== "none" && o.stroke !== "transparent" && o.strokeWidth > 0;
  return {
    id: uid(), name: o.name, kind: "path",
    x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), rotation: 0,
    fill, stroke: outline ? o.stroke : "none", strokeWidth: outline ? o.strokeWidth : 0,
    opacity: o.opacity,
    ...(outline ? { strokeJoin: "round" as const } : {}),
    ...(o.shadow ? { shadow: { ...o.shadow } } : {}),
    ...(o.clip ? { clip: { ...o.clip } } : {}),
    ...(o.locked ? { locked: true } : {}),
    ...(o.hidden ? { hidden: true } : {}),
    d,
    ...extra,
  };
}

const fillKey = (f: string | Gradient) => (typeof f === "string" ? f : JSON.stringify(f));

/**
 * Outlined replacement for a text object.
 * - "letters": one path per glyph, grouped (Illustrator's result) — each
 *   letter can be moved/recoloured on its own.
 * - "merged": one compound path per fill colour; the first keeps the text's
 *   id (NestClip frame refs survive) and the repeat rides along. Used for
 *   export and whenever the text clips other objects or has a repeat.
 */
export function outlineObjects(o: TextObj, glyphs: GlyphOutline[], mode: "letters" | "merged"): PathObj[] {
  if (mode === "letters") {
    const groupId = o.groupId ?? uid();
    return glyphs
      .map((g) => toPath(g.cmds, o, g.fill, { name: `${o.name} ${g.ch}`, groupId }))
      .filter((p): p is PathObj => !!p);
  }
  const byFill = new Map<string, { fill: string | Gradient; cmds: Cmd[] }>();
  for (const g of glyphs) {
    const k = fillKey(g.fill);
    const e = byFill.get(k) ?? { fill: g.fill, cmds: [] };
    e.cmds.push(...g.cmds);
    byFill.set(k, e);
  }
  const groups = [...byFill.values()];
  const groupId = groups.length > 1 ? o.groupId ?? uid() : o.groupId;
  return groups
    .map((e, i) =>
      toPath(e.cmds, o, e.fill, {
        ...(i === 0 ? { id: o.id } : {}),
        ...(groupId ? { groupId } : {}),
        ...(o.repeat ? { repeat: { ...o.repeat } } : {}),
      })
    )
    .filter((p): p is PathObj => !!p);
}

/** Export: every visible text becomes merged outlines (vector PDF can't
 *  embed the webfonts and svg2pdf has no textPath). Text whose fonts fail
 *  to load is left as live text — never dropped. */
export async function outlineTextsForExport(objects: VecObject[]): Promise<VecObject[]> {
  const texts = objects.filter((o): o is TextObj => o.kind === "text" && !o.hidden && !o.guide);
  if (!texts.length) return objects;
  const fonts = await loadFontsFor(texts);
  return objects.flatMap((o) => {
    if (o.kind !== "text" || o.hidden || o.guide) return [o];
    if (!needs(o).every((n) => fonts.has(setKey(n.family, n.weight)))) return [o];
    const { glyphs } = outlineGlyphs(o, fonts);
    const paths = outlineObjects(o, glyphs, "merged");
    return paths.length ? paths : [o];
  });
}
