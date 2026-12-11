// Eyedropper: pixel-true sampling of the rendered document plus exact style
// transfer between objects. The raster is built once per document state
// (objects + page) and reused for every hover/loupe/click until it changes.
import type { Gradient, TextObj, VecObject } from "./types";
import { isClosedPath } from "./types";
import { boundsOf, objectsToSVG } from "./export";
import { inlineRemoteImages } from "./inlineImages";
import { embedFonts } from "./embedFonts";
import { pageFill } from "./pagePaint";
import { syncTextBox } from "./text";
import type { Page } from "../store/doc";

export interface Rgba { r: number; g: number; b: number; a: number }

/** Rendered document: page (white) + every visible object, off-page included. */
export interface Sampler {
  objects: VecObject[];
  page: Page;
  canvas: HTMLCanvasElement;
  /** null when the browser refused pixel reads (tainted canvas) */
  data: Uint8ClampedArray | null;
  /** world coords of the canvas' top-left pixel, and pixels per world unit */
  ox: number;
  oy: number;
  scale: number;
}

// 4M pixels (16 MB of RGBA) keeps big documents cheap; small ones get 2x
const MAX_PIXELS = 4_000_000;
const MAX_SCALE = 2;

const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
export const rgbToHex = (c: { r: number; g: number; b: number }) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
export const normHex = (v: string) =>
  v.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3").toLowerCase();

/**
 * Average a `size`×`size` block centred on pixel (px, py), alpha-weighted so
 * transparent neighbours (antialiased edges, empty canvas) never grey the
 * colour out. Returns null when the block is fully transparent.
 */
export function readPixel(
  data: Uint8ClampedArray, w: number, h: number, px: number, py: number, size = 1,
): Rgba | null {
  const half = Math.floor(Math.max(1, size) / 2);
  let r = 0, g = 0, b = 0, a = 0, n = 0;
  for (let y = py - half; y <= py + half; y++) {
    if (y < 0 || y >= h) continue;
    for (let x = px - half; x <= px + half; x++) {
      if (x < 0 || x >= w) continue;
      const i = (y * w + x) * 4;
      const al = data[i + 3];
      n++;
      if (al === 0) continue;
      r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al;
    }
  }
  if (a === 0 || n === 0) return null;
  return { r: r / a, g: g / a, b: b / a, a: a / n };
}

/** Pixel colour at a world point (null outside the raster or on empty canvas). */
export function sampleAt(s: Sampler, wx: number, wy: number, size = 1): Rgba | null {
  if (!s.data) return null;
  const px = Math.floor((wx - s.ox) * s.scale);
  const py = Math.floor((wy - s.oy) * s.scale);
  if (px < 0 || py < 0 || px >= s.canvas.width || py >= s.canvas.height) return null;
  return readPixel(s.data, s.canvas.width, s.canvas.height, px, py, size);
}

/** World rect the sampler must cover: the page plus every visible object. */
export function samplerBounds(objects: VecObject[], page: Page) {
  const live = objects.filter((o) => o && !o.hidden && !o.guide);
  const pg = { x: -page.w / 2, y: -page.h / 2, w: page.w, h: page.h };
  if (live.length === 0) return { content: null, all: pg };
  const b = boundsOf(live);
  const x0 = Math.min(pg.x, b.x), y0 = Math.min(pg.y, b.y);
  const x1 = Math.max(pg.x + pg.w, b.x + b.w), y1 = Math.max(pg.y + pg.h, b.y + b.h);
  return { content: b, all: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

export function samplerScale(w: number, h: number): number {
  const area = Math.max(1, w * h);
  return Math.max(0.05, Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / area)));
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

/** Rasterize the document the way export does (same SVG), off-page included. */
export async function buildSampler(objects: VecObject[], page: Page): Promise<Sampler> {
  try {
    if (typeof document !== "undefined" && document.fonts) await document.fonts.ready;
  } catch {
    // best-effort: system fonts still give correct colours
  }
  const { content, all } = samplerBounds(objects, page);
  const scale = samplerScale(all.w, all.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(all.w * scale));
  canvas.height = Math.max(1, Math.ceil(all.h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = pageFill(page); // the page colour is pickable too
  ctx.fillRect((-page.w / 2 - all.x) * scale, (-page.h / 2 - all.y) * scale, page.w * scale, page.h * scale);
  if (content) {
    // fonts embedded too: a fallback face moves the glyphs off the sampled pixel
    const svg = await embedFonts(objectsToSVG(await inlineRemoteImages(objects)), objects);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = await loadImage(url);
      ctx.drawImage(img, (content.x - all.x) * scale, (content.y - all.y) * scale, content.w * scale, content.h * scale);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  let data: Uint8ClampedArray | null = null;
  try {
    data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch {
    data = null; // tainted: callers fall back to the object's own paint
  }
  return { objects, page, canvas, data, ox: all.x, oy: all.y, scale };
}

/** The colour an object visibly paints with (fallback when pixels are unavailable). */
export function objectPaintHex(o: VecObject): string | null {
  const strokeOnly = o.kind === "line" || (o.kind === "path" && !isClosedPath(o.d));
  const fill = typeof o.fill === "string" ? o.fill : o.fill.stops[0]?.color;
  if (!strokeOnly && isHex(fill)) return normHex(fill);
  if (isHex(o.stroke) && o.strokeWidth > 0) return normHex(o.stroke);
  return null;
}

const SNAP_DIST = 48; // RGB distance under which an antialiased pixel is the paint

function rgbOf(hex: string) {
  const h = normHex(hex);
  return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) };
}

/** Solid paints an object visibly uses (text includes per-letter fills). */
function solidPaints(o: VecObject): string[] {
  const strokeOnly = o.kind === "line" || (o.kind === "path" && !isClosedPath(o.d));
  const out: string[] = [];
  if (!strokeOnly && isHex(o.fill)) out.push(normHex(o.fill));
  if (o.kind === "text") {
    for (const sp of o.spans ?? []) if (isHex(sp.fill)) out.push(normHex(sp.fill));
    if (o.outlineOn && isHex(o.stroke)) out.push(normHex(o.stroke));
  } else if (isHex(o.stroke) && o.strokeWidth > 0) {
    out.push(normHex(o.stroke));
  }
  return out;
}

/**
 * Turn a raw raster sample into the colour the user meant. `hit` is the
 * object the pointer is really on (DOM hit test). For fully opaque objects
 * an antialiased edge snaps to the exact paint; text and strokes always give
 * their own colour (the raster draws glyphs in fallback fonts, and hairlines
 * are mostly blend). Gradients, images and translucent objects keep the
 * pixel as rendered.
 */
export function refineSample(raw: string | null, hit: VecObject | null): string | null {
  if (!hit || hit.opacity < 100 || hit.kind === "image") return raw ?? (hit ? objectPaintHex(hit) : null);
  const paints = solidPaints(hit);
  if (paints.length === 0) return raw ?? objectPaintHex(hit);
  if (raw) {
    const c = rgbOf(raw);
    let best: string | null = null, bestD = Infinity;
    for (const p of paints) {
      const q = rgbOf(p);
      const d = Math.hypot(c.r - q.r, c.g - q.g, c.b - q.b);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best && bestD <= SNAP_DIST) return best;
  }
  const strokeOnly = hit.kind === "line" || (hit.kind === "path" && !isClosedPath(hit.d));
  if (hit.kind === "text" || strokeOnly) return paints[0];
  return raw ?? paints[0];
}

const hollow = (v: string) => v === "none" || v === "transparent";
const cloneFill = (f: string | Gradient): string | Gradient =>
  typeof f === "string" ? f : { ...f, stops: f.stops.map((s) => ({ ...s })) };

/**
 * Exact style transfer (Alt-click): paint, outline, opacity and shadow; text
 * onto text also takes the typeface. Channels a target cannot show are
 * skipped (images keep their pixels, lines/open paths have no fill).
 */
export function transferStyle(src: VecObject, dst: VecObject): VecObject {
  const out = { ...dst } as VecObject;
  out.opacity = src.opacity;
  if (src.shadow) out.shadow = { ...src.shadow };
  else delete out.shadow;
  if (dst.kind === "image" || src.kind === "image") return out;

  const srcStrokeOnly = src.kind === "line" || (src.kind === "path" && !isClosedPath(src.d));
  const dstStrokeOnly = dst.kind === "line" || (dst.kind === "path" && !isClosedPath(dst.d));
  // a stroke-only source has no fill: its stroke is its colour
  if (!dstStrokeOnly && !srcStrokeOnly) out.fill = cloneFill(src.fill);
  if (dstStrokeOnly && srcStrokeOnly) {
    out.stroke = src.stroke;
    out.strokeWidth = src.strokeWidth;
  } else if (dstStrokeOnly) {
    // filled source onto a line: the line takes the fill colour as its ink
    const ink = typeof src.fill === "string" ? src.fill : src.fill.stops[0]?.color;
    if (isHex(ink)) out.stroke = ink;
  } else {
    out.stroke = src.stroke;
    out.strokeWidth = src.strokeWidth;
  }
  // stroke styling travels with the stroke (unset on the source = default look)
  for (const k of ["strokeCap", "strokeJoin"] as const) {
    if (src[k]) out[k] = src[k] as never;
    else delete out[k];
  }
  if (src.strokeDash) out.strokeDash = [...src.strokeDash];
  else delete out.strokeDash;

  if (out.kind === "text") {
    const t = out as TextObj;
    const srcOutline = src.kind === "text" ? src.outlineOn === true : !hollow(src.stroke) && src.strokeWidth > 0;
    t.outlineOn = srcOutline && !hollow(t.stroke);
    // copied paint/type replaces per-letter overrides of the same props
    const drop = src.kind === "text" ? ["fill", "fontFamily", "fontWeight"] : ["fill"];
    if (t.spans) {
      const spans = t.spans
        .map((sp) => {
          const next = { ...sp } as Record<string, unknown>;
          for (const k of drop) delete next[k];
          return next as unknown as typeof sp;
        })
        .filter((sp) => sp.fill !== undefined || sp.fontWeight !== undefined || sp.fontSize !== undefined || sp.fontFamily !== undefined);
      if (spans.length > 0) t.spans = spans;
      else delete t.spans;
    }
    if (
      src.kind === "text" &&
      (src.fontFamily !== t.fontFamily || src.fontWeight !== t.fontWeight || (src.letterSpacing ?? 0) !== (t.letterSpacing ?? 0))
    ) {
      t.fontFamily = src.fontFamily;
      t.fontWeight = src.fontWeight;
      if (src.letterSpacing) t.letterSpacing = src.letterSpacing;
      else delete t.letterSpacing;
      Object.assign(t, syncTextBox(t));
    }
  }
  return out;
}
