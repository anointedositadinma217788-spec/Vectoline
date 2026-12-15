// ============================================================================
// fonts.ts — which font is this PDF text in, and what do we draw it with?
//
// pdf.js 6 no longer hands the PDF BaseFont name to the main thread. What it
// does give us: systemFontInfo.baseFontName (non-embedded fonts, browsers),
// and — with fontExtraProperties — the converted OpenType bytes, whose `name`
// table carries the embedded font's family/style (standard-14 fonts arrive as
// their metric twins, e.g. Helvetica → "Liberation Sans").
//
// Resolution order (spec §16): exact family in Vectorline's catalog →
// metric-compatible / look-alike open family → category fallback. Embedded
// font programs are NEVER extracted or re-embedded: we only read the name.
// ============================================================================

import type { FontInfoLite, Mat } from "./interpret";
import { FONTS, nearestWeight } from "../../canvas/text";

/** OpenType `name` table → the strings we care about. Total: never throws. */
export function parseNameTable(buf: Uint8Array | null | undefined): { family?: string; sub?: string; ps?: string } {
  const out: { family?: string; sub?: string; ps?: string } = {};
  try {
    if (!buf || buf.length < 12) return out;
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const numTables = v.getUint16(4);
    for (let t = 0; t < Math.min(numTables, 64); t++) {
      const r = 12 + t * 16;
      if (r + 16 > buf.length) break;
      if (String.fromCharCode(buf[r], buf[r + 1], buf[r + 2], buf[r + 3]) !== "name") continue;
      const off = v.getUint32(r + 8);
      const count = v.getUint16(off + 2);
      const strOff = off + v.getUint16(off + 4);
      const got: Record<number, string> = {};
      for (let j = 0; j < Math.min(count, 512); j++) {
        const e = off + 6 + j * 12;
        if (e + 12 > buf.length) break;
        const pid = v.getUint16(e), nid = v.getUint16(e + 6), len = v.getUint16(e + 8), o = v.getUint16(e + 10);
        if (![1, 2, 4, 6, 16, 17].includes(nid) || got[nid]) continue;
        const start = strOff + o;
        if (start + len > buf.length) continue;
        let s = "";
        if (pid === 3 || pid === 0) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode((buf[start + k] << 8) | buf[start + k + 1]);
        else for (let k = 0; k < len; k++) s += String.fromCharCode(buf[start + k]);
        s = s.replace(/\0/g, "").trim();
        if (s) got[nid] = s;
      }
      out.family = got[16] ?? got[1];
      out.sub = got[17] ?? got[2];
      out.ps = got[6];
      break;
    }
  } catch {
    // malformed table: no name, the category fallback still works
  }
  return out;
}

/** pdf.js commonObjs font object → the fields the engine uses. */
export function fontInfoFrom(o: unknown): FontInfoLite | null {
  if (!o || typeof o !== "object") return null;
  const f = o as {
    fallbackName?: string; bold?: boolean; black?: boolean; italic?: boolean; fontMatrix?: ArrayLike<number>;
    vertical?: boolean; isType3Font?: boolean; data?: Uint8Array; systemFontInfo?: { baseFontName?: string } | null;
    loadedName?: string;
  };
  const fm = f.fontMatrix && typeof f.fontMatrix[0] === "number"
    ? ([f.fontMatrix[0], f.fontMatrix[1], f.fontMatrix[2], f.fontMatrix[3], f.fontMatrix[4], f.fontMatrix[5]] as Mat)
    : ([0.001, 0, 0, 0.001, 0, 0] as Mat);
  let name = "";
  const sys = f.systemFontInfo?.baseFontName;
  if (typeof sys === "string" && sys) name = sys;
  else {
    let data: Uint8Array | undefined;
    try {
      data = f.data; // getter; absent for missing / type3 fonts
    } catch {
      data = undefined;
    }
    const nt = parseNameTable(data);
    if (nt.family) name = nt.sub && !/^(regular|normal)$/i.test(nt.sub) ? `${nt.family} ${nt.sub}` : nt.family;
    else if (nt.ps) name = nt.ps;
  }
  return {
    name: name.replace(/^[A-Z]{6}\+/, ""),
    fallback: typeof f.fallbackName === "string" ? f.fallbackName : "sans-serif",
    bold: !!f.bold,
    black: !!f.black,
    italic: !!f.italic,
    fontMatrix: fm,
    vertical: !!f.vertical,
    type3: !!f.isType3Font,
  };
}

const WEIGHTS: [RegExp, number][] = [
  [/(thin|hairline)/, 100],
  [/(extra|ultra)\s*light/, 200],
  [/(semi|demi)\s*bold|\bdemi\b/, 600],
  [/(extra|ultra)\s*bold/, 800],
  [/(black|heavy)/, 900],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
];
/** weight / slope / vendor words: never part of a catalog family name */
const STYLE_WORDS = /\b(thin|hairline|extra\s*light|ultra\s*light|light|regular|normal|book|roman|medium|semi\s*bold|demi\s*bold|demi|extra\s*bold|ultra\s*bold|bold|black|heavy|italic|oblique|it|mt|ps|std|pro|lt)\b/g;
/** width words: tried WITH them first ("Roboto Condensed" is its own family) */
const WIDTH_WORDS = /\b(condensed?|cond|narrow|compressed|expanded|extended|wide)\b/g;

/** "Montserrat-SemiBoldItalic" → words "montserrat semi bold italic" */
const words = (raw: string) =>
  raw
    .replace(/^[A-Z]{6}\+/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[-_,]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const BY_SQUASH = new Map(FONTS.map((f) => [squash(f.key), f.key]));
const has = (k: string) => BY_SQUASH.get(squash(k));
const firstOf = (...keys: string[]) => keys.map(has).find(Boolean) ?? null;

/** Proprietary / system families → the closest open family we ship
 *  (metric-compatible where one exists: Arimo, Tinos, Carlito, Gelasio). */
const ALIASES: [RegExp, string[]][] = [
  [/^(arial|helvetica|helvetica neue|liberation sans|arimo|nimbus sans|swiss)/, ["Arimo", "Inter"]],
  [/^(times|times new roman|liberation serif|tinos|nimbus roman)/, ["Tinos", "Merriweather"]],
  [/^(courier|courier new|liberation mono|cousine|nimbus mono)/, ["Cousine", "JetBrains Mono"]],
  [/^calibri/, ["Carlito", "Open Sans"]],
  [/^source sans/, ["Source Sans 3"]],
  [/^source serif/, ["Source Serif 4"]],
  [/^source code/, ["JetBrains Mono"]],
  [/^cambria/, ["Caladea", "Tinos"]],
  [/^georgia/, ["Gelasio", "Merriweather"]],
  [/^(segoe|sf pro|san francisco|system ui|roboto flex)/, ["Inter", "Open Sans"]],
  [/^(verdana|tahoma|trebuchet)/, ["PT Sans", "Open Sans"]],
  [/^(futura|century gothic|avant ?garde)/, ["Jost", "Questrial"]],
  [/^(avenir|proxima nova|gotham|canva sans|glacial)/, ["Montserrat", "Nunito Sans"]],
  [/^(myriad|frutiger|gill sans|segoe)/, ["Source Sans 3", "PT Sans"]],
  [/^(minion|adobe garamond|garamond)/, ["EB Garamond", "Crimson Pro"]],
  [/^(bodoni|didot)/, ["Bodoni Moda", "Playfair Display"]],
  [/^(baskerville)/, ["Libre Baskerville"]],
  [/^(franklin gothic)/, ["Libre Franklin"]],
  [/^(impact|haettenschweiler)/, ["Anton", "Bebas Neue"]],
  [/^(rockwell|clarendon)/, ["Roboto Slab"]],
  [/^(brush script|segoe script)/, ["Dancing Script", "Lobster"]],
  [/^(comic sans)/, ["Comic Neue"]],
  [/^(consolas|menlo|monaco|sf mono)/, ["JetBrains Mono"]],
];

export interface FontResolution {
  /** Vectorline font key */
  key: string;
  weight: number;
  /** the source asked for italic (Vectorline draws upright) */
  italic: boolean;
  /** what the PDF called it, for the report ("" = unnamed) */
  source: string;
  match: "exact" | "similar" | "fallback";
}

const cache = new Map<string, FontResolution>();

/** Map a PDF font to a Vectorline font + weight. Deterministic, cached. */
export function resolveFont(info: FontInfoLite | null): FontResolution {
  const name = info?.name ?? "";
  const ck = `${name}|${info?.fallback}|${info?.bold}|${info?.black}|${info?.italic}`;
  const hit = cache.get(ck);
  if (hit) return hit;
  const w = words(name);
  let weight = info?.black ? 900 : info?.bold ? 700 : 400;
  for (const [re, v] of WEIGHTS) {
    if (re.test(w)) {
      weight = v;
      break;
    }
  }
  const italic = !!info?.italic || /\b(italic|oblique)\b/.test(w) || /(italic|oblique)$/i.test(name);
  const clean = (x: string) => x.replace(/\s+/g, " ").trim();
  const withWidth = clean(w.replace(STYLE_WORDS, " "));
  const family = clean(withWidth.replace(WIDTH_WORDS, " "));
  let key: string | null = null;
  let match: FontResolution["match"] = "fallback";
  for (const cand of [withWidth, family]) {
    if (!cand || key) continue;
    // exact: the family itself, then shorter prefixes ("open sans semi" …)
    const parts = cand.split(" ");
    for (let k = parts.length; k >= 1 && !key; k--) key = has(parts.slice(0, k).join(" ")) ?? null;
  }
  if (key) match = "exact";
  if (!key) {
    for (const [re, cands] of ALIASES) {
      if (re.test(family) || re.test(w)) {
        key = firstOf(...cands);
        if (key) {
          match = "similar";
          break;
        }
      }
    }
  }
  if (!key) {
    const cat = /mono|code|courier|console/.test(w) || info?.fallback === "monospace"
      ? "mono"
      : /script|hand|brush|cursive/.test(w) || info?.fallback === "cursive"
        ? "script"
        : /condensed|narrow|compressed|\bcond\b/.test(w)
          ? "condensed"
          : /serif|times|roman|garamond|book|antiqua|caslon/.test(w) && !/sans/.test(w) || info?.fallback === "serif"
            ? "serif"
            : "sans";
    key =
      cat === "mono" ? firstOf("Cousine", "JetBrains Mono")
        : cat === "script" ? firstOf("Dancing Script", "Lobster")
          : cat === "condensed" ? firstOf("Roboto Condensed", "Oswald")
            : cat === "serif" ? firstOf("Tinos", "Merriweather")
              : firstOf("Arimo", "Inter");
    key ??= "Inter";
  }
  const res: FontResolution = { key, weight: nearestWeight(key, weight), italic, source: name, match };
  cache.set(ck, res);
  return res;
}
