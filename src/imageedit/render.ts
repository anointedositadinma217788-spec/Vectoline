// Image editor, the pixel part (browser only): load an image's pixels, draw
// the quarter-turned / flipped / cropped / colour-adjusted result, and encode
// it for the document. Logic lives in edit.ts (tested); this is canvas glue.
import { inlineStockPhoto } from "../canvas/inlineImages";
import { isRemoteStockSrc, type ImageObj } from "../canvas/types";
import { adjustPixels, outputSize, turnedSize, type Adjust, type EditState } from "./edit";

/** Same cap the document validator puts on one image src. */
export const MAX_SRC = 8_000_000;
/** Longest edge kept in memory while editing. */
const BASE_MAX = 3200;
/** Longest edge of the live preview (fast enough to redraw on every slider tick). */
export const PREVIEW_MAX = 1100;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("this browser can't edit image pixels");
  return ctx;
}

/** The image's pixels at up to BASE_MAX on the long edge. Stock photos are
 *  fetched first (their CDN allows it); nothing is uploaded anywhere. */
export async function loadBase(o: ImageObj): Promise<HTMLCanvasElement> {
  const src = isRemoteStockSrc(o.src) ? await inlineStockPhoto(o.src) : o.src;
  if (!src) throw new Error("couldn't download that photo — check your connection");
  const img = new Image();
  img.decoding = "async";
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) throw new Error("that image has no usable size");
  const s = Math.min(1, BASE_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const c = makeCanvas(img.naturalWidth * s, img.naturalHeight * s);
  ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** A smaller copy (preview / mask work). */
export function scaled(src: HTMLCanvasElement, max: number): HTMLCanvasElement {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  if (s === 1) return src;
  const c = makeCanvas(src.width * s, src.height * s);
  const ctx = ctx2d(c);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Draw `src` quarter-turned and flipped (no crop, no colour). */
export function turned(src: HTMLCanvasElement, s: Pick<EditState, "rot" | "flipH" | "flipV">): HTMLCanvasElement {
  if (s.rot === 0 && !s.flipH && !s.flipV) return src;
  const t = turnedSize(src.width, src.height, s.rot);
  const c = makeCanvas(t.w, t.h);
  const ctx = ctx2d(c);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((s.rot * Math.PI) / 180);
  ctx.scale(s.flipH ? -1 : 1, s.flipV ? -1 : 1);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

/** Colour-adjust a canvas in place. */
export function adjustCanvas(c: HTMLCanvasElement, a: Adjust): void {
  const ctx = ctx2d(c);
  const px = ctx.getImageData(0, 0, c.width, c.height);
  adjustPixels(px.data, a);
  ctx.putImageData(px, 0, 0);
}

/** Preview: the whole turned image with colours applied (the crop is drawn
 *  as an overlay by the panel, so the user can still widen it). */
export function renderPreview(base: HTMLCanvasElement, s: EditState): HTMLCanvasElement {
  const t = turned(base, s);
  const c = makeCanvas(t.width, t.height);
  ctx2d(c).drawImage(t, 0, 0);
  adjustCanvas(c, s.adjust);
  return c;
}

/** Does the canvas have any see-through pixels? (sampled) */
export function hasAlpha(c: HTMLCanvasElement): boolean {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  const step = Math.max(4, Math.floor(d.length / 4 / 40000) * 4);
  for (let i = 3; i < d.length; i += step) if (d[i] < 250) return true;
  return false;
}

/** The final result at full size: turn → crop → colours. */
export function renderFinal(base: HTMLCanvasElement, s: EditState): HTMLCanvasElement {
  const t = turned(base, s);
  const size = outputSize(base.width, base.height, s);
  const out = makeCanvas(size.w, size.h);
  const ctx = ctx2d(out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(t, s.crop.x * t.width, s.crop.y * t.height, s.crop.w * t.width, s.crop.h * t.height, 0, 0, out.width, out.height);
  adjustCanvas(out, s.adjust);
  return out;
}

/** Encode for the document: WebP (keeps transparency, small), PNG when the
 *  browser can't write WebP; shrinks until it fits the per-image cap. */
export function encode(c: HTMLCanvasElement): string {
  let cur = c;
  for (let i = 0; i < 4; i++) {
    let data = cur.toDataURL("image/webp", 0.9);
    if (!data.startsWith("data:image/webp")) data = cur.toDataURL("image/png");
    if (data.length <= MAX_SRC) return data;
    cur = scaled(cur, Math.max(cur.width, cur.height) * 0.75);
  }
  throw new Error("the edited image is too large to store — crop it smaller");
}
