// ============================================================================
// raster.ts — the pixel side of the PDF engine.
//
//  • image slots: pdf.js's decoded image objects → embedded PNG/JPEG at their
//    own resolution (capped), placed/cropped/flipped exactly as the PDF did.
//  • raster tiles: ONLY the operators of an unsupported construct (soft mask,
//    tiling pattern, Type3 text…) re-rendered by pdf.js with operationsFilter,
//    on a transparent background, cropped to the construct's box. Everything
//    else on the page stays a native object.
//  • flat page: the whole page as one image (explicit "flat" mode only).
//
// No DOM assumption beyond a 2D canvas: the canvas factory is injected, so
// bench/check-pdf-raster.ts runs this with @napi-rs/canvas in Node.
// ============================================================================

import type { ImageObj } from "../../canvas/types";
import { mul, type Box, type Mat, type Scene } from "./interpret";
import type { ImageRequest, Slot } from "./build";
import { ANNOTATIONS_OFF } from "./page";

/** The bits of a 2D canvas this file uses (HTMLCanvasElement, OffscreenCanvas-free). */
export interface CanvasLike {
  width: number;
  height: number;
  getContext(kind: "2d"): unknown;
  toDataURL(type?: string, quality?: number): string;
}
export type MakeCanvas = (w: number, h: number) => CanvasLike;
type Ctx2D = CanvasRenderingContext2D;
const ctxOf = (c: CanvasLike) => c.getContext("2d") as Ctx2D;

/** Minimal structural view of a pdf.js page (no import of DOM-typed classes). */
export interface PageLike {
  objs: ObjStore;
  commonObjs: ObjStore;
  getViewport(o: { scale: number }): unknown;
  render(o: Record<string, unknown>): { promise: Promise<void>; cancel(): void };
}
interface ObjStore {
  get(id: string, cb?: (d: unknown) => void, err?: (e: unknown) => void): unknown;
}

/** Longest side of an embedded image. Keeps documents light enough to
 *  autosave; detail above this is rarely visible on a design canvas. */
export const MAX_IMAGE_SIDE = 2400;
/** Embedded data URL budget (persist.ts rejects > 8 000 000 chars). */
const MAX_DATA_URL = 7_600_000;
/** Raster tiles render at up to 2× canvas resolution, within this area. */
const MAX_TILE_PASS_PX = 12_000_000;

const abortErr = () => new DOMException("cancelled", "AbortError");

function lookup(page: PageLike, id: string, ms = 15000): Promise<unknown> {
  const store = id.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`image ${id} never arrived`)), ms);
    store.get(id, (d) => {
      clearTimeout(t);
      resolve(d);
    }, (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

interface PdfImage {
  width: number;
  height: number;
  kind?: number;
  data?: ArrayLike<number> | string;
  bitmap?: unknown;
  interpolate?: boolean;
}
const isImage = (v: unknown): v is PdfImage =>
  !!v && typeof v === "object" && Number((v as PdfImage).width) > 0 && Number((v as PdfImage).height) > 0;

/** pdf.js image object → canvas at its natural size. Masks paint `color`
 *  where the stencil is 0 (pdf.js has already applied /Decode). */
export function decodeImage(img: PdfImage, make: MakeCanvas, maskColor: string | null): CanvasLike | null {
  const w = Math.floor(img.width), h = Math.floor(img.height);
  if (w < 1 || h < 1 || w * h > 60_000_000) return null;
  const cv = make(w, h);
  const ctx = ctxOf(cv);
  if (img.bitmap) {
    ctx.drawImage(img.bitmap as CanvasImageSource, 0, 0);
  } else {
    const src = img.data;
    if (!src || typeof src === "string") return null;
    const out = ctx.createImageData(w, h);
    const d = out.data;
    if (maskColor !== null) {
      const row = (w + 7) >> 3;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const bit = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1;
          d[(y * w + x) * 4 + 3] = bit ? 0 : 255;
        }
      }
    } else if (img.kind === 1) {
      const row = (w + 7) >> 3;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const v = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
          const o = (y * w + x) * 4;
          d[o] = d[o + 1] = d[o + 2] = v;
          d[o + 3] = 255;
        }
      }
    } else if (img.kind === 2) {
      for (let p = 0, q = 0, n = w * h; p < n; p++, q += 3) {
        d[p * 4] = src[q];
        d[p * 4 + 1] = src[q + 1];
        d[p * 4 + 2] = src[q + 2];
        d[p * 4 + 3] = 255;
      }
    } else if (img.kind === 3) {
      const n = Math.min(d.length, src.length);
      for (let i = 0; i < n; i++) d[i] = src[i];
    } else {
      return null;
    }
    ctx.putImageData(out, 0, 0);
  }
  if (maskColor !== null) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = maskColor;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }
  return cv;
}

/** Opaque → JPEG 0.9, else PNG; shrinks until it fits the document budget. */
export function encodeCanvas(cv: CanvasLike, make: MakeCanvas): { src: string; w: number; h: number } | null {
  let cur = cv;
  for (let tries = 0; tries < 5; tries++) {
    let opaque = false;
    try {
      const px = ctxOf(cur).getImageData(0, 0, cur.width, cur.height).data;
      opaque = true;
      for (let i = 3; i < px.length; i += 4) if (px[i] < 255) {
        opaque = false;
        break;
      }
    } catch {
      opaque = false;
    }
    const src = opaque ? cur.toDataURL("image/jpeg", 0.9) : cur.toDataURL("image/png");
    if (src.length <= MAX_DATA_URL && /^data:image\/(png|jpeg);base64,/.test(src)) return { src, w: cur.width, h: cur.height };
    const nw = Math.max(1, Math.floor(cur.width * 0.72)), nh = Math.max(1, Math.floor(cur.height * 0.72));
    const next = make(nw, nh);
    const c2 = ctxOf(next);
    c2.imageSmoothingQuality = "high";
    c2.drawImage(cur as unknown as CanvasImageSource, 0, 0, nw, nh);
    cur = next;
  }
  return null;
}

/** device → the object's own pixel grid (top-left 0,0; rotation undone). */
function deviceToLocal(obj: ImageObj, ox: number, oy: number, kx: number, ky: number): Mat {
  const cx = obj.x + obj.w / 2 + ox, cy = obj.y + obj.h / 2 + oy;
  const th = (-(obj.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(th), sin = Math.sin(th);
  // scale(k) · translate(w/2,h/2) · rotate(-rot) · translate(-cx,-cy)
  const R: Mat = [cos, sin, -sin, cos, 0, 0];
  const T1: Mat = [1, 0, 0, 1, -cx, -cy];
  const T2: Mat = [kx, 0, 0, ky, (kx * obj.w) / 2, (ky * obj.h) / 2];
  return mul(T2, mul(R, T1));
}

/** Image px per device px along the image's own two axes (native density). */
function density(m: Mat, W: number, H: number): [number, number] {
  const ux = Math.hypot(m[0], m[1]), vy = Math.hypot(m[2], m[3]);
  if (ux < 1e-6 || vy < 1e-6) return [1, 1];
  return [W / ux, H / vy];
}

/** Draw one image slot into its own bitmap (encode with encodeCanvas). */
export async function drawImageSlot(
  page: PageLike, req: ImageRequest, obj: ImageObj, ox: number, oy: number, make: MakeCanvas,
): Promise<CanvasLike | null> {
  let raw: unknown;
  let mask: string | null = null;
  if (req.src.k === "xobject") raw = await lookup(page, req.src.objId);
  else if (req.src.k === "inline") raw = req.src.data;
  else {
    mask = req.src.color;
    const m = req.src.data as PdfImage;
    raw = typeof m?.data === "string" ? { ...(await lookup(page, m.data) as object), width: m.width, height: m.height } : m;
  }
  if (!isImage(raw)) return null;
  const natural = decodeImage(raw, make, mask);
  if (!natural) return null;
  const W = natural.width, H = natural.height;
  // keep the image's own detail (capped); never below 1 px per device px for baked/cropped ones
  // one uniform density (the canvas shows images aspect-fit, so the bitmap
  // keeps the box's aspect): the sharper axis's native detail, at least one
  // pixel per canvas px so tiny images (QR codes, pixel art) stay crisp
  const [kx, ky] = density(req.m, W, H);
  const k = Math.min(Math.max(1, kx, ky), MAX_IMAGE_SIDE / Math.max(obj.w, obj.h, 1));
  const ow = Math.max(1, Math.round(obj.w * k)), oh = Math.max(1, Math.round(obj.h * k));
  const out = make(ow, oh);
  const ctx = ctxOf(out);
  // pixel → unit square (top row at y=1) → device → object pixels
  const P: Mat = [1 / W, 0, 0, -1 / H, 0, 1];
  const t = mul(deviceToLocal(obj, ox, oy, ow / obj.w, oh / obj.h), mul(req.m, P));
  ctx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]);
  // like pdf.js: smooth when shrinking or when the PDF asks (/Interpolate),
  // hard pixels when enlarging
  ctx.imageSmoothingEnabled = raw.interpolate === true || kx > k * 1.01 || ky > k * 1.01;
  ctx.drawImage(natural as unknown as CanvasImageSource, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** Group tiles into render passes whose boxes don't overlap: one pdf.js
 *  render per pass, then each tile is cut out of it. */
function passes(units: Extract<Slot, { k: "unit" }>[]): Extract<Slot, { k: "unit" }>[][] {
  const out: { boxes: Box[]; items: Extract<Slot, { k: "unit" }>[] }[] = [];
  const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  for (const u of units) {
    const p = out.find((g) => g.boxes.every((b) => !hit(b, u.unit.bbox)));
    if (p) {
      p.boxes.push(u.unit.bbox);
      p.items.push(u);
    } else out.push({ boxes: [u.unit.bbox], items: [u] });
  }
  return out.map((g) => g.items);
}

export function tileScale(w: number, h: number): number {
  return Math.max(0.25, Math.min(2, Math.sqrt(MAX_TILE_PASS_PX / Math.max(1, w * h))));
}

/** Render every raster tile of a page: tile object id → its bitmap. */
export async function renderUnitTiles(
  page: PageLike, scene: Scene, pageScale: number,
  units: Extract<Slot, { k: "unit" }>[], make: MakeCanvas, signal?: AbortSignal,
): Promise<Map<string, CanvasLike>> {
  const res = new Map<string, CanvasLike>();
  if (!units.length) return res;
  const viewport = page.getViewport({ scale: pageScale });
  for (const group of passes(units)) {
    if (signal?.aborted) throw abortErr();
    const keep = new Set<number>();
    const u: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const s of group) {
      for (const i of s.unit.ops) keep.add(i);
      u.x0 = Math.min(u.x0, s.unit.bbox.x0);
      u.y0 = Math.min(u.y0, s.unit.bbox.y0);
      u.x1 = Math.max(u.x1, s.unit.bbox.x1);
      u.y1 = Math.max(u.y1, s.unit.bbox.y1);
    }
    const pw = u.x1 - u.x0, ph = u.y1 - u.y0;
    if (pw < 1 || ph < 1) continue;
    const s = tileScale(pw, ph);
    const cw = Math.max(1, Math.ceil(pw * s)), ch = Math.max(1, Math.ceil(ph * s));
    const cv = make(cw, ch);
    const task = page.render({
      canvasContext: ctxOf(cv),
      canvas: cv,
      viewport,
      intent: "display",
      annotationMode: ANNOTATIONS_OFF,
      transform: [s, 0, 0, s, -u.x0 * s, -u.y0 * s],
      background: "rgba(0,0,0,0)",
      // state operators always run; paint operators only for this pass's tiles
      operationsFilter: (i: number) => !scene.paintOps.has(i) || keep.has(i),
    });
    const stop = () => task.cancel();
    signal?.addEventListener("abort", stop, { once: true });
    try {
      await task.promise;
    } finally {
      signal?.removeEventListener("abort", stop);
    }
    if (signal?.aborted) throw abortErr();
    for (const t of group) {
      const b = t.unit.bbox;
      const tw = Math.max(1, Math.round((b.x1 - b.x0) * s)), th = Math.max(1, Math.round((b.y1 - b.y0) * s));
      const tile = make(tw, th);
      ctxOf(tile).drawImage(cv as unknown as CanvasImageSource, Math.round((b.x0 - u.x0) * s), Math.round((b.y0 - u.y0) * s), tw, th, 0, 0, tw, th);
      res.set(t.obj.id, tile);
    }
  }
  return res;
}

/** Whole page → one image (flat mode / fidelity reference). `background`
 *  null = white paper, as a PDF viewer shows it. */
export async function renderWholePage(
  page: PageLike, pageScale: number, size: { w: number; h: number }, scale: number, make: MakeCanvas,
  opts: { background?: string; signal?: AbortSignal } = {},
): Promise<CanvasLike> {
  const cw = Math.max(1, Math.round(size.w * scale)), ch = Math.max(1, Math.round(size.h * scale));
  const cv = make(cw, ch);
  const task = page.render({
    canvasContext: ctxOf(cv),
    canvas: cv,
    viewport: page.getViewport({ scale: pageScale }),
    intent: "display",
    annotationMode: ANNOTATIONS_OFF,
    transform: [cw / size.w, 0, 0, ch / size.h, 0, 0],
    background: opts.background ?? "#ffffff",
  });
  const stop = () => task.cancel();
  opts.signal?.addEventListener("abort", stop, { once: true });
  try {
    await task.promise;
  } finally {
    opts.signal?.removeEventListener("abort", stop);
  }
  if (opts.signal?.aborted) throw abortErr();
  return cv;
}

/** Visual similarity of two same-size RGBA buffers, 0..1: 1 − mean absolute
 *  channel difference. A measured number, reported as such (never a claim
 *  about editability). */
export function visualMatch(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let diff = 0;
  for (let i = 0; i < n; i += 4) {
    diff += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return 1 - diff / ((n / 4) * 3 * 255);
}
