// On-demand webfonts for the catalog fonts (text.ts FONTS with remote: true).
// Each family+weight is fetched once from the Fontsource packages on jsDelivr
// and registered with document.fonts; bundled fonts are already in the CSS.
// Listeners hear when a face lands so text measured with the fallback face
// can be re-measured (fontSync.ts).
import { fontDef, nearestWeight } from "./text";

// fontsource's subset ranges (latin / latin-ext), so both files can share
// one family+weight and the browser picks per glyph
export const LATIN_RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
export const LATIN_EXT_RANGE = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

/** Fontsource package name: the family lowercased, spaces → dashes. */
export const fontPkg = (family: string) => family.toLowerCase().trim().replace(/\s+/g, "-");

const CDN = "https://cdn.jsdelivr.net/npm/@fontsource";

/** CDN URL of one catalog font file, e.g. roboto-latin-700-normal.woff2. */
export function remoteFontUrl(file: string): string | null {
  const m = /^(.+)-(latin|latin-ext)-(\d{3})-normal\.(woff2?)$/.exec(file);
  if (!m) return null;
  return `${CDN}/${m[1]}@5/files/${file}`;
}

type Listener = (family: string) => void;
const listeners = new Set<Listener>();
const faces = new Map<string, Promise<boolean>>();

export function onFontLoaded(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** True once this family+weight is usable (bundled fonts always are). */
export function fontReady(family: string, weight = 400): boolean {
  const def = fontDef(family);
  if (!def?.remote) return true;
  return ready.has(`${family}|${nearestWeight(family, weight)}`);
}
const ready = new Set<string>();

/** Load a catalog font face (no-op for bundled fonts and outside a browser).
 *  Resolves true when the latin face loaded. */
export function ensureFont(family: string, weight = 400): Promise<boolean> {
  const def = fontDef(family);
  if (!def?.remote) return Promise.resolve(true);
  if (typeof document === "undefined" || typeof FontFace === "undefined" || !document.fonts) return Promise.resolve(false);
  const w = nearestWeight(family, weight);
  const key = `${family}|${w}`;
  let p = faces.get(key);
  if (!p) {
    p = (async () => {
      const pkg = fontPkg(family);
      const src = (sub: string) =>
        `url(${CDN}/${pkg}@5/files/${pkg}-${sub}-${w}-normal.woff2) format("woff2"), url(${CDN}/${pkg}@5/files/${pkg}-${sub}-${w}-normal.woff) format("woff")`;
      const desc = { weight: String(w), style: "normal" };
      try {
        const latin = new FontFace(family, src("latin"), { ...desc, unicodeRange: LATIN_RANGE });
        document.fonts.add(latin);
        // latin-ext only downloads if a text actually uses those letters
        if (def.ext) document.fonts.add(new FontFace(family, src("latin-ext"), { ...desc, unicodeRange: LATIN_EXT_RANGE }));
        await latin.load();
        ready.add(key);
        for (const fn of listeners) fn(family);
        return true;
      } catch {
        faces.delete(key); // offline / blocked: try again next time it's needed
        return false;
      }
    })();
    faces.set(key, p);
  }
  return p;
}
