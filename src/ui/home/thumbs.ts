// Home helpers: template thumbnails (built once, shared by the gallery and the
// hero wall) and the prompt → page-size guess for "Describe a design".
import { presetById } from "../../canvas/templates/presets";
import { describePrint, pageForPrint, printSizeError, pxSizeError, type PrintSize } from "../../canvas/printSize";
import type { Template } from "../../canvas/templates";
import { objectsToSVG, type PageBounds } from "../../canvas/export";
import type { VecObject } from "../../canvas/types";

const cache = new Map<string, string>();

/** SVG data URL for a template at its preset size; null if it can't build. */
export function templateThumb(t: Template): string | null {
  const hit = cache.get(t.id);
  if (hit) return hit;
  try {
    const p = presetById(t.presetId);
    if (!p) return null;
    const svg = objectsToSVG(t.build(p.w, p.h), { w: p.w, h: p.h });
    const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    cache.set(t.id, url);
    return url;
  } catch {
    return null; // a broken thumb never breaks home
  }
}

export function cachedThumb(id: string): string | null {
  return cache.get(id) ?? null;
}

// ---- full-fidelity thumbnails: the template's real fonts + photos ----
// The quick SVG thumb above is drawn inside an <img>, which can see neither
// webfonts nor remote photos (so every template looked like Times + grey
// boxes). This renders the real thing once — fonts embedded, small photos
// inlined — rasterised to a WebP blob URL, two at a time.

const hq = new Map<string, string>();
const hqPending = new Map<string, Promise<string | null>>();
let running = 0;
const waiters: (() => void)[] = [];

async function slot(): Promise<void> {
  while (running >= 2) await new Promise<void>((r) => waiters.push(r));
  running++;
}
function release(): void {
  running--;
  waiters.shift()?.();
}

/** Unsplash URL at a smaller width (thumbnails never need 2400 px). */
export function smallPhoto(src: string, px: number): string {
  try {
    const u = new URL(src);
    u.searchParams.set("w", String(px));
    u.searchParams.set("q", "70");
    return u.href;
  } catch {
    return src;
  }
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

async function renderHQ(t: Template, width: number): Promise<string | null> {
  const { buildTemplate } = await import("../../canvas/templates/prepare");
  const built = await buildTemplate(t);
  if (!built) return null;
  return rasterThumb(built.objects, built.preset, width);
}

/** Objects → WebP blob URL `width` px wide, with the real fonts embedded and
 *  stock photos inlined at a thumbnail-friendly size. */
export async function rasterThumb(objects: VecObject[], p: PageBounds, width: number): Promise<string | null> {
  const [{ inlineRemoteImages }, { embedFonts }, { isRemoteStockSrc }] = await Promise.all([
    import("../../canvas/inlineImages"),
    import("../../canvas/embedFonts"),
    import("../../canvas/types"),
  ]);
  const k = width / p.w;
  const small = objects.map((o) => {
    if (o.kind !== "image" || !isRemoteStockSrc(o.src)) return o;
    const px = Math.min(1200, Math.max(200, Math.ceil((o.w * k * 2) / 100) * 100));
    return { ...o, src: smallPhoto(o.src, px) };
  });
  const live = await inlineRemoteImages(small);
  const svg = await embedFonts(objectsToSVG(live, p), live);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await loadImg(svgUrl);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width);
    canvas.height = Math.max(1, Math.round((width * p.h) / p.w));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.86));
    canvas.width = 0;
    canvas.height = 0;
    return blob ? URL.createObjectURL(blob) : null;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/** Real-fonts-and-photos thumbnail (blob URL), cached per template. Falls
 *  back to null — callers keep showing the quick thumb. */
export function templateThumbHQ(t: Template, width = 440): Promise<string | null> {
  const hit = hq.get(t.id);
  if (hit) return Promise.resolve(hit);
  let p = hqPending.get(t.id);
  if (!p) {
    p = (async () => {
      await slot();
      try {
        const url = await renderHQ(t, width);
        if (url) hq.set(t.id, url);
        return url;
      } catch {
        return null;
      } finally {
        release();
        hqPending.delete(t.id);
      }
    })();
    hqPending.set(t.id, p);
  }
  return p;
}

/** Run a render in the shared 2-at-a-time queue. */
export async function queued<T>(fn: () => Promise<T>): Promise<T> {
  await slot();
  try {
    return await fn();
  } finally {
    release();
  }
}

export function cachedThumbHQ(id: string): string | null {
  return hq.get(id) ?? null;
}

// first match wins: specific formats before generic words
const FORMAT_RULES: [RegExp, string][] = [
  [/\b(story|stories|reel|reels|tiktok|shorts)\b/, "story"],
  [/\bbusiness ?cards?\b|\bvisiting cards?\b/, "bizcard"],
  [/\byou ?tube\b|\bthumbnail\b/, "yt"],
  [/\b(x|twitter) (header|banner|cover)\b/, "xhead"],
  [/\bfacebook (cover|banner|header)\b|\bfb cover\b/, "fbcover"],
  [/\blink ?preview\b|\bog image\b|\bopen ?graph\b/, "link"],
  [/\blogo\b/, "logo"],
  [/\bportrait post\b/, "portrait"],
  [/\b(instagram|insta|ig)\b|\bsquare\b|\bcarousel\b|\bsocial post\b/, "sq"],
  [/\bposter\b/, "poster"],
  [/\bflyers?\b|\bleaflet\b/, "flyer"],
  // print banners (sold by the foot) before the screen "banner"
  [/\broll[- ]?up\b|\bpull[- ]?up banner\b|\bretractable banner\b|\bx[- ]banner\b/, "rollup"],
  [/\bbackdrop\b|\bstep[- ]and[- ]repeat\b|\bpress wall\b/, "backdrop"],
  [/\bflex\b|\bvinyl banner\b|\bshop banner\b|\bprinted banner\b/, "flex3x4"],
  [/\b(banner|slide|presentation|deck|desktop wallpaper|16:9)\b/, "hd"],
  [/\ba3\b/, "a3"],
  [/\ba5\b/, "a5"],
  [/\bus letter\b|\bletterhead\b/, "letter"],
];

/** The page preset a brief names ("instagram post" → sq), or null when it
 *  names no format (Jimoo Studio then keeps the current page). */
export function matchPreset(prompt: string): string | null {
  const q = prompt.toLowerCase();
  for (const [re, id] of FORMAT_RULES) if (re.test(q)) return id;
  return null;
}

/** Best page preset for a free-text brief (A4 when nothing matches). */
export function guessPreset(prompt: string): string {
  return matchPreset(prompt) ?? "a4";
}

/** Short project title from a brief: first clause, max ~42 chars, on a word. */
export function titleFromPrompt(prompt: string): string {
  const first = prompt.trim().split(/[.!?\n]/)[0].replace(/\s+/g, " ").trim();
  if (first.length <= 42) return first || "Untitled project";
  const cut = first.slice(0, 42);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 20 ? cut.slice(0, sp) : cut).trim()}…`;
}

const UNIT_WORD: Record<string, "ft" | "in" | "cm" | "px"> = {
  ft: "ft", feet: "ft", foot: "ft", "'": "ft", in: "in", inch: "in", inches: "in", '"': "in", cm: "cm", px: "px",
};
const SIZE_RE = /(\d+(?:\.\d+)?)\s*(ft|feet|foot|inch(?:es)?|in|cm|px|'|")?\.?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(ft|feet|foot|inch(?:es)?|in|cm|px|'|")(?![a-z])/i;

/** An explicit size in a brief — "a 5x5 ft flex", "6 by 4 feet banner",
 *  "18 x 24 inch poster", "1080x1080px" — as a page, or null. */
export function sizeFromBrief(prompt: string): { w: number; h: number; name: string; presetId: string; print?: PrintSize } | null {
  const m = prompt.match(SIZE_RE);
  if (!m) return null;
  const unit = UNIT_WORD[(m[4] ?? m[2]).toLowerCase()];
  const w = Number(m[1]), h = Number(m[3]);
  if (!unit || !(w > 0) || !(h > 0)) return null;
  if (unit === "px") return pxSizeError(Math.round(w), Math.round(h)) ? null : { w: Math.round(w), h: Math.round(h), name: `${Math.round(w)}×${Math.round(h)}`, presetId: "custom" };
  if (printSizeError(w, h, unit)) return null;
  const p = pageForPrint(w, h, unit);
  return { ...p, name: describePrint(p.print), presetId: "custom" };
}
