// Background removal, the pure part: model choice, mask clean-up, subject
// bounds, and where the trimmed cut-out goes so the subject doesn't move on
// the canvas. No DOM — unit-tested in bench/bgremove.test.ts.

export type BgQuality = "auto" | "best" | "fast";

export interface BgModel {
  id: string; // Hugging Face repo (transformers.js format)
  dtype: "fp16" | "fp32";
  /** the weights file that dtype downloads (its browser-cache key) */
  file: string;
  label: string;
  /** one-time download, MB (shown before the first use) */
  sizeMB: number;
}

/** MIT — sharp edges, hair, products. Needs a capable GPU to be quick. */
export const BEST_MODEL: BgModel = { id: "onnx-community/BiRefNet_lite-ONNX", dtype: "fp16", file: "onnx/model_fp16.onnx", label: "Best quality", sizeMB: 115 };
/** Apache-2.0 — portrait matting: great on people, weaker on objects.
 *  Half precision on the GPU; full precision on the CPU, where fp16 weights
 *  run slower (they're converted on the fly). */
export const FAST_MODEL: BgModel = { id: "Xenova/modnet", dtype: "fp16", file: "onnx/model_fp16.onnx", label: "Fast", sizeMB: 13 };
export const FAST_MODEL_CPU: BgModel = { id: "Xenova/modnet", dtype: "fp32", file: "onnx/model.onnx", label: "Fast", sizeMB: 26 };

/** What the device's GPU is good for: "strong" runs Best in a few seconds,
 *  "weak" (older integrated graphics) only the small model, "none" = CPU. */
export type GpuTier = "none" | "weak" | "strong";

/** Classify a WebGPU adapter from what the browser reports about it. Half-
 *  precision shaders are required (every model here is fp16 on the GPU). */
export function classifyGpu(info: { vendor?: string; architecture?: string; isFallbackAdapter?: boolean } | null, hasF16: boolean): GpuTier {
  if (!info || info.isFallbackAdapter || !hasF16) return "none";
  const vendor = (info.vendor ?? "").toLowerCase();
  const arch = (info.architecture ?? "").toLowerCase();
  if (/nvidia|amd|ati|apple/.test(vendor)) return "strong";
  // Intel: Xe (gen-12 and later) is fine; gen-9/gen-11 HD/UHD graphics are not
  if (vendor.includes("intel")) return /xe|gen-1[2-9]|gen-[2-9]\d/.test(arch) ? "strong" : "weak";
  return "weak"; // unknown: don't gamble a slow 115 MB model on it
}

export interface ModelPlan {
  model: BgModel;
  device: "webgpu" | "wasm";
}

/** Auto = Best only on a strong GPU, Fast everywhere else. A forced choice
 *  is honoured, on the best device for it. */
export function pickModel(quality: BgQuality, gpu: GpuTier, small = false): ModelPlan {
  const device = gpu === "none" ? "wasm" : "webgpu";
  const fast: ModelPlan = { model: device === "webgpu" ? FAST_MODEL : FAST_MODEL_CPU, device };
  if (quality === "best") return { model: BEST_MODEL, device };
  if (quality === "fast") return fast;
  // Auto (user 2026-12-07: "the background remover is so dumb"): the people-
  // only Fast model failed on every product/food/object photo. Best runs on
  // any desktop — slower without a strong GPU, but it actually cuts things
  // out. Phones / small-memory devices keep Fast (115 MB can kill the tab).
  return small ? fast : { model: BEST_MODEL, device };
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Mask levels: at or below LO is background (fully clear), at or above HI
 *  is subject (fully solid); edges in between are stretched to 0–255. Soft
 *  matting models leave a faint veil (alpha ~10–30) over the whole old
 *  background — this clears it while keeping hair and edges smooth. */
export const ALPHA_LO = 32;
export const ALPHA_HI = 224;

/** Clear the background completely and make the subject solid. In place. */
export function cleanAlpha(alpha: Uint8Array | Uint8ClampedArray): void {
  const span = ALPHA_HI - ALPHA_LO;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    alpha[i] = a <= ALPHA_LO ? 0 : a >= ALPHA_HI ? 255 : Math.round(((a - ALPHA_LO) * 255) / span);
  }
}

/** Fraction of pixels that are (mostly) kept. */
export function coverage(alpha: Uint8Array | Uint8ClampedArray): number {
  if (!alpha.length) return 0;
  let kept = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] >= 128) kept++;
  return kept / alpha.length;
}

/** Bounds of the visible subject (alpha > 0), or null when nothing is left. */
export function alphaBounds(alpha: Uint8Array | Uint8ClampedArray, w: number, h: number): Rect | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (alpha[row + x] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Grow a pixel rect by `pad` on every side, inside the w×h image. */
export function padRect(r: Rect, w: number, h: number, pad: number): Rect {
  const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad);
  return { x, y, w: Math.min(w, r.x + r.w + pad) - x, h: Math.min(h, r.y + r.h + pad) - y };
}

/** What a mask says about the result: usable, or why not. */
export function judgeMask(alpha: Uint8Array | Uint8ClampedArray): "ok" | "empty" | "nothing-removed" {
  const c = coverage(alpha);
  if (c < 0.002) return "empty"; // no subject found
  let clear = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] === 0) clear++;
  if (clear / alpha.length < 0.005) return "nothing-removed"; // the whole photo is "subject"
  return "ok";
}

/** Where the image's pixels actually draw inside its box: the canvas and
 *  every exporter use preserveAspectRatio "xMidYMid meet". */
export function drawnRect(box: Rect, iw: number, ih: number): Rect {
  const s = Math.min(box.w / iw, box.h / ih);
  const w = iw * s, h = ih * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The new box for an image trimmed to `crop` (pixels of the iw×ih image it
 * was cut from), so the subject stays exactly where it was. A rotated image
 * turns about its own centre, which moves with the trim: the new centre is
 * carried through the old rotation.
 */
export function placeCutout(
  o: Rect & { rotation?: number }, iw: number, ih: number, crop: Rect
): Rect {
  const d = drawnRect(o, iw, ih);
  const k = d.w / iw;
  const w = crop.w * k, h = crop.h * k;
  let cx = d.x + crop.x * k + w / 2, cy = d.y + crop.y * k + h / 2;
  const rot = o.rotation ?? 0;
  if (rot) {
    const ox = o.x + o.w / 2, oy = o.y + o.h / 2;
    const a = (rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const dx = cx - ox, dy = cy - oy;
    cx = ox + dx * cos - dy * sin;
    cy = oy + dx * sin + dy * cos;
  }
  return { x: r1(cx - w / 2), y: r1(cy - h / 2), w: Math.max(1, r1(w)), h: Math.max(1, r1(h)) };
}

/** Longest edge the cut-out is computed and stored at (same cap as uploads:
 *  storage, not the model, is the limit). */
export const WORK_MAX = 1600;

export function workSize(w: number, h: number, max = WORK_MAX): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}
