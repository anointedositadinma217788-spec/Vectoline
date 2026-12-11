// Webfonts for SVGs that get rasterized through <img> (PNG/JPEG/raster-PDF
// export, the AI's canvas preview). An SVG image is sandboxed: it can't see
// the page's @font-face rules, so text drew in a fallback face (different
// widths, overflowing boxes) unless the font happened to be installed.
// Embedding the used faces as data URLs makes the raster match the editor.
import type { TextObj, VecObject } from "./types";
import { DEFAULT_FONT, FONTS, nearestWeight } from "./text";

// fontsource's subset ranges (latin / latin-ext), so both files can share
// one family+weight and the browser picks per glyph
const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

export interface Face { family: string; weight: number }

const known = (family: string | undefined) => (family && FONTS.some((f) => f.key === family) ? family : DEFAULT_FONT);

/** Every family+weight the text objects draw with (spans included), and
 *  whether any text needs latin-ext glyphs. */
export function usedFaces(objects: VecObject[]): { faces: Face[]; ext: boolean } {
  const seen = new Map<string, Face>();
  let ext = false;
  const add = (family: string | undefined, weight: number | undefined) => {
    const f = known(family);
    const w = nearestWeight(f, weight ?? 400);
    seen.set(`${f}|${w}`, { family: f, weight: w });
  };
  for (const o of objects) {
    if (o.kind !== "text" || o.hidden) continue;
    const t = o as TextObj;
    add(t.fontFamily, t.fontWeight);
    for (const sp of t.spans ?? []) {
      if (sp.fontFamily !== undefined || sp.fontWeight !== undefined) add(sp.fontFamily ?? t.fontFamily, sp.fontWeight ?? t.fontWeight);
    }
    if (!ext) for (let i = 0; i < t.text.length; i++) if (t.text.charCodeAt(i) > 0xff) { ext = true; break; }
  }
  return { faces: [...seen.values()], ext };
}

const fileOf = (f: Face, subset: "latin" | "latin-ext") =>
  `${f.family.toLowerCase().replace(/\s+/g, "-")}-${subset}-${f.weight}-normal.woff`;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Loads one font file as base64 (null when missing). Swappable for tests. */
export type FontDataLoader = (file: string) => Promise<string | null>;

const defaultLoader: FontDataLoader = async (file) => {
  const { fontUrl } = await import("./fontUrls");
  const url = await fontUrl(file);
  if (!url) return null;
  // a stalled font on a mobile link must not hang the export: 15 s, then the
  // text falls back to a system face in the image
  const r = await fetch(url, (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(15000) } : undefined));
  return r.ok ? toBase64(await r.arrayBuffer()) : null;
};

let loader: FontDataLoader = defaultLoader;
const cache = new Map<string, Promise<string | null>>();

export function setFontDataLoader(fn: FontDataLoader | null): void {
  loader = fn ?? defaultLoader;
  cache.clear();
}

function load(file: string): Promise<string | null> {
  let p = cache.get(file);
  if (!p) {
    p = loader(file).catch(() => null);
    cache.set(file, p);
    // a timeout or brief offline moment must not lose the face for the session
    void p.then((v) => {
      if (v === null && cache.get(file) === p) cache.delete(file);
    });
  }
  return p;
}

/** The <style> block for the faces `objects` use ("" when none load). */
export async function fontFaceCss(objects: VecObject[]): Promise<string> {
  const { faces, ext } = usedFaces(objects);
  const subsets: ["latin" | "latin-ext", string][] = ext ? [["latin", LATIN], ["latin-ext", LATIN_EXT]] : [["latin", LATIN]];
  const rules = await Promise.all(
    faces.flatMap((f) =>
      subsets.map(async ([subset, range]) => {
        const data = await load(fileOf(f, subset));
        return data
          ? `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};unicode-range:${range};src:url(data:font/woff;base64,${data}) format('woff')}`
          : "";
      })
    )
  );
  const css = rules.filter(Boolean).join("");
  return css ? `<style>${css}</style>` : "";
}

/** Insert the used faces right after the root <svg …> tag. Best-effort:
 *  an SVG without loadable fonts comes back unchanged. */
export async function embedFonts(svg: string, objects: VecObject[]): Promise<string> {
  const css = await fontFaceCss(objects);
  if (!css) return svg;
  const at = svg.indexOf(">", svg.indexOf("<svg"));
  return at < 0 ? svg : `${svg.slice(0, at + 1)}${css}${svg.slice(at + 1)}`;
}
