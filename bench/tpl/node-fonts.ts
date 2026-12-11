// Real font metrics + outlines under plain node, for the template gate and
// the contact-sheet renderer. Bundled faces come from node_modules/@fontsource,
// catalog faces from the Fontsource CDN (cached on disk). Text measurement in
// src/canvas/text.ts goes through a 2D canvas; here a tiny `document` shim
// answers measureText() from opentype.js advance widths, so templates lay out
// exactly as they will in the browser once the font is loaded.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import opentype from "opentype.js";
import { setFontLoader } from "../../src/canvas/outline.ts";
import { fontDef, nearestWeight } from "../../src/canvas/text.ts";
import type { TextObj, VecObject } from "../../src/canvas/types.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const CACHE = join(ROOT, "node_modules", ".cache", "vl-fonts");
const pkg = (family: string) => family.toLowerCase().trim().replace(/\s+/g, "-");

const bufs = new Map<string, ArrayBuffer | null>();
const fonts = new Map<string, opentype.Font>();

async function fileBuf(file: string): Promise<ArrayBuffer | null> {
  if (bufs.has(file)) return bufs.get(file)!;
  const m = /^(.+)-(latin|latin-ext)-(\d{3})-normal\.woff$/.exec(file);
  let out: ArrayBuffer | null = null;
  if (m) {
    const local = join(ROOT, "node_modules", "@fontsource", m[1], "files", file);
    const cached = join(CACHE, file);
    try {
      if (existsSync(local)) out = toAb(await readFile(local));
      else if (existsSync(cached)) out = toAb(await readFile(cached));
      else {
        const r = await fetch(`https://cdn.jsdelivr.net/npm/@fontsource/${m[1]}@5/files/${file}`);
        if (r.ok) {
          out = await r.arrayBuffer();
          await mkdir(CACHE, { recursive: true });
          await writeFile(cached, Buffer.from(out));
        }
      }
    } catch {
      out = null;
    }
  }
  bufs.set(file, out);
  return out;
}

const toAb = (b: Buffer): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const key = (family: string, weight: number) => `${family}|${weight}`;

/** Load (once) the faces for these family/weight pairs. Returns misses. */
export async function preloadFaces(faces: { family: string; weight: number }[]): Promise<string[]> {
  const miss: string[] = [];
  for (const f of faces) {
    const w = nearestWeight(f.family, f.weight);
    const k = key(f.family, w);
    if (fonts.has(k)) continue;
    const buf = await fileBuf(`${pkg(f.family)}-latin-${w}-normal.woff`);
    if (!buf) {
      miss.push(k);
      continue;
    }
    fonts.set(k, opentype.parse(buf));
  }
  return miss;
}

/** Every family/weight the text objects use (spans included). */
export function facesOf(objects: VecObject[]): { family: string; weight: number }[] {
  const out = new Map<string, { family: string; weight: number }>();
  for (const o of objects) {
    if (o.kind !== "text") continue;
    const t = o as TextObj;
    out.set(key(t.fontFamily, t.fontWeight), { family: t.fontFamily, weight: t.fontWeight });
    for (const sp of t.spans ?? []) {
      const fam = sp.fontFamily ?? t.fontFamily, w = sp.fontWeight ?? t.fontWeight;
      out.set(key(fam, w), { family: fam, weight: w });
    }
  }
  return [...out.values()];
}

export const unmeasured = new Set<string>();

function measure(fontCssStr: string, text: string): number {
  // "700 64px 'Playfair Display', serif"
  const m = /^(\d+)\s+([\d.]+)px\s+'([^']+)'/.exec(fontCssStr);
  if (!m) return text.length * 10;
  const weight = Number(m[1]), size = Number(m[2]), family = m[3];
  const def = fontDef(family);
  const w = def ? nearestWeight(family, weight) : weight;
  const f = fonts.get(key(family, w));
  if (!f) {
    unmeasured.add(key(family, w));
    return text.length * size * 0.55;
  }
  return f.getAdvanceWidth(text, size, { kerning: true });
}

/** Route text.ts measurement to opentype (call before any template builds). */
export function installMeasure(): void {
  const g = globalThis as unknown as { document?: unknown };
  if (g.document) return;
  let font = "";
  const ctx = {
    set font(v: string) { font = v; },
    get font() { return font; },
    measureText: (s: string) => ({ width: measure(font, s) }),
  };
  g.document = { createElement: () => ({ getContext: () => ctx }) };
  // outlines (contact sheet) read the same files
  setFontLoader(async (file) => fileBuf(file.replace(/\.woff2$/, ".woff")));
}
