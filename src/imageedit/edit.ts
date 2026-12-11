// Image editor, the pure part: edit state, crop-box dragging with aspect
// presets, colour adjustments on raw pixels, filter presets, and where the
// edited image lands on the canvas so the kept part doesn't move.
// No DOM — unit-tested in bench/check-imageedit.ts.
import { drawnRect, type Rect } from "../bgremove/cutout";

/** Crop rect in 0–1 of the (rotated/flipped) image. */
export interface Rect01 { x: number; y: number; w: number; h: number }

/** Colour adjustments, each −100…100 (fade 0…100); 0 = untouched. */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  fade: number;
}

export type Turn = 0 | 90 | 180 | 270;

export interface EditState {
  rot: Turn;
  flipH: boolean;
  flipV: boolean;
  crop: Rect01;
  adjust: Adjust;
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0 };
export const FULL: Rect01 = { x: 0, y: 0, w: 1, h: 1 };

export function freshEdit(): EditState {
  return { rot: 0, flipH: false, flipV: false, crop: { ...FULL }, adjust: { ...NO_ADJUST } };
}

export const isNoAdjust = (a: Adjust) =>
  a.brightness === 0 && a.contrast === 0 && a.saturation === 0 && a.warmth === 0 && a.fade === 0;

export const isFullCrop = (c: Rect01) =>
  Math.abs(c.x) < 1e-4 && Math.abs(c.y) < 1e-4 && Math.abs(c.w - 1) < 1e-4 && Math.abs(c.h - 1) < 1e-4;

/** Nothing would change: Apply can be skipped. */
export function isUntouched(s: EditState, cutout = false): boolean {
  return !cutout && s.rot === 0 && !s.flipH && !s.flipV && isFullCrop(s.crop) && isNoAdjust(s.adjust);
}

/** Pixel size of the image after the quarter turn. */
export function turnedSize(w: number, h: number, rot: Turn): { w: number; h: number } {
  return rot === 90 || rot === 270 ? { w: h, h: w } : { w, h };
}

// ---------------------------------------------------------------- presets

export interface FilterPreset { id: string; label: string; adjust: Adjust }

export const FILTERS: FilterPreset[] = [
  { id: "none", label: "Original", adjust: { ...NO_ADJUST } },
  { id: "vivid", label: "Vivid", adjust: { brightness: 4, contrast: 18, saturation: 40, warmth: 0, fade: 0 } },
  { id: "warm", label: "Warm", adjust: { brightness: 3, contrast: 6, saturation: 10, warmth: 40, fade: 0 } },
  { id: "cool", label: "Cool", adjust: { brightness: 2, contrast: 6, saturation: 0, warmth: -40, fade: 0 } },
  { id: "bw", label: "B&W", adjust: { brightness: 0, contrast: 20, saturation: -100, warmth: 0, fade: 0 } },
  { id: "vintage", label: "Vintage", adjust: { brightness: 4, contrast: -10, saturation: -25, warmth: 30, fade: 40 } },
  { id: "fade", label: "Matte", adjust: { brightness: 6, contrast: -14, saturation: -10, warmth: 0, fade: 55 } },
  { id: "drama", label: "Drama", adjust: { brightness: -8, contrast: 40, saturation: -15, warmth: -6, fade: 0 } },
];

export const sameAdjust = (a: Adjust, b: Adjust) =>
  a.brightness === b.brightness && a.contrast === b.contrast && a.saturation === b.saturation && a.warmth === b.warmth && a.fade === b.fade;

// ---------------------------------------------------------------- pixels

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Apply colour adjustments to RGBA pixels in place (alpha untouched). */
export function adjustPixels(data: Uint8ClampedArray, a: Adjust): void {
  if (isNoAdjust(a)) return;
  const bright = (a.brightness / 100) * 90; // additive, ±90 levels at the ends
  const con = 1 + a.contrast / 100; // 0…2
  const sat = 1 + a.saturation / 100; // 0 (grey) … 2
  const warm = (a.warmth / 100) * 28; // red up / blue down (or the reverse)
  const fade = Math.max(0, Math.min(100, a.fade)) / 100;
  const fadeMul = 1 - 0.28 * fade, fadeAdd = 58 * fade; // lifts blacks, softens whites
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    r += bright; g += bright; b += bright;
    r = (r - 128) * con + 128; g = (g - 128) * con + 128; b = (b - 128) * con + 128;
    if (sat !== 1) {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    }
    if (warm) { r += warm; b -= warm; g += warm * 0.15; }
    if (fade) { r = r * fadeMul + fadeAdd; g = g * fadeMul + fadeAdd; b = b * fadeMul + fadeAdd; }
    data[i] = clamp255(r); data[i + 1] = clamp255(g); data[i + 2] = clamp255(b);
  }
}

// ---------------------------------------------------------------- crop box

export type CropHandle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Aspect presets: w/h of the CROP in pixels; null = free, "orig" = the image's own. */
export const ASPECTS: { id: string; label: string; ratio: number | null | "orig" }[] = [
  { id: "free", label: "Free", ratio: null },
  { id: "orig", label: "Original", ratio: "orig" },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:2", label: "3:2", ratio: 3 / 2 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

export const MIN_CROP = 0.03;

/** Largest centred crop with pixel aspect `ratio` on an iw×ih image. */
export function aspectCrop(ratio: number, iw: number, ih: number): Rect01 {
  const imgRatio = iw / ih;
  if (!(ratio > 0) || !(imgRatio > 0)) return { ...FULL };
  if (ratio >= imgRatio) {
    const h = imgRatio / ratio; // full width
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = ratio / imgRatio; // full height
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}

const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * The crop after dragging `handle` by (dx, dy) — fractions of the image — from
 * `start`. Stays inside the image, never smaller than MIN_CROP, and keeps the
 * pixel aspect `ratio` (w/h) when one is set.
 */
export function dragCrop(
  start: Rect01, handle: CropHandle, dx: number, dy: number,
  ratio: number | null, iw: number, ih: number
): Rect01 {
  if (handle === "move") {
    return { ...start, x: cl(start.x + dx, 0, 1 - start.w), y: cl(start.y + dy, 0, 1 - start.h) };
  }
  let x0 = start.x, y0 = start.y, x1 = start.x + start.w, y1 = start.y + start.h;
  if (handle.includes("w")) x0 = cl(x0 + dx, 0, x1 - MIN_CROP);
  if (handle.includes("e")) x1 = cl(x1 + dx, x0 + MIN_CROP, 1);
  if (handle.includes("n")) y0 = cl(y0 + dy, 0, y1 - MIN_CROP);
  if (handle.includes("s")) y1 = cl(y1 + dy, y0 + MIN_CROP, 1);
  if (!ratio || !(iw > 0) || !(ih > 0)) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };

  // locked aspect: in 0–1 units, h = w * k where k = (iw / ih) / ratio
  const k = iw / ih / ratio;
  const horizontal = handle === "e" || handle === "w";
  const vertical = handle === "n" || handle === "s";
  let w = x1 - x0, h = y1 - y0;
  if (vertical) w = h / k;
  else if (horizontal) h = w * k;
  else if (Math.abs(dx) >= Math.abs(dy) * (iw / ih)) h = w * k; // corner: the bigger move leads
  else w = h / k;
  // anchor: the opposite edge/corner (sides stay centred on the other axis)
  const ax = handle.includes("w") ? x1 : handle.includes("e") ? x0 : (start.x + start.w / 2);
  const ay = handle.includes("n") ? y1 : handle.includes("s") ? y0 : (start.y + start.h / 2);
  const roomX = handle.includes("w") ? ax : handle.includes("e") ? 1 - ax : 2 * Math.min(ax, 1 - ax);
  const roomY = handle.includes("n") ? ay : handle.includes("s") ? 1 - ay : 2 * Math.min(ay, 1 - ay);
  // shrink to fit, keeping the aspect
  const s = Math.min(1, roomX / w, roomY / h);
  w *= s; h *= s;
  const minS = Math.max(MIN_CROP / w, MIN_CROP / h, 1);
  if (minS > 1 && w * minS <= roomX + 1e-9 && h * minS <= roomY + 1e-9) { w *= minS; h *= minS; }
  const nx = handle.includes("w") ? ax - w : handle.includes("e") ? ax : ax - w / 2;
  const ny = handle.includes("n") ? ay - h : handle.includes("s") ? ay : ay - h / 2;
  return { x: cl(nx, 0, 1 - w), y: cl(ny, 0, 1 - h), w, h };
}

/** Crop clamped into the image (load/garbage safety). */
export function clampCrop(c: Rect01): Rect01 {
  const w = cl(Number.isFinite(c.w) ? c.w : 1, MIN_CROP, 1);
  const h = cl(Number.isFinite(c.h) ? c.h : 1, MIN_CROP, 1);
  return { x: cl(Number.isFinite(c.x) ? c.x : 0, 0, 1 - w), y: cl(Number.isFinite(c.y) ? c.y : 0, 0, 1 - h), w, h };
}

// ---------------------------------------------------------------- output

/** Longest edge of the saved result (storage, not quality, is the limit). */
export const OUT_MAX = 2400;

/** Pixel size of the result: crop of the turned source, capped at OUT_MAX. */
export function outputSize(srcW: number, srcH: number, s: EditState, max = OUT_MAX): { w: number; h: number; scale: number } {
  const t = turnedSize(srcW, srcH, s.rot);
  const cw = t.w * s.crop.w, ch = t.h * s.crop.h;
  const scale = Math.min(1, max / Math.max(cw, ch));
  return { w: Math.max(1, Math.round(cw * scale)), h: Math.max(1, Math.round(ch * scale)), scale };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The edited image's box: the kept part stays exactly where it showed on the
 * canvas. Quarter turns pivot on the image's centre; a rotated object's centre
 * offset is carried through its rotation.
 */
export function placeEdited(
  o: Rect & { rotation?: number }, naturalW: number, naturalH: number, s: EditState
): Rect {
  const d = drawnRect(o, Math.max(1, naturalW), Math.max(1, naturalH));
  const t = turnedSize(d.w, d.h, s.rot); // what shows, after the quarter turn
  const c = clampCrop(s.crop);
  const w = t.w * c.w, h = t.h * c.h;
  const dx = (c.x + c.w / 2 - 0.5) * t.w, dy = (c.y + c.h / 2 - 0.5) * t.h;
  let cx = d.x + d.w / 2 + dx, cy = d.y + d.h / 2 + dy;
  const rot = o.rotation ?? 0;
  if (rot) {
    const ox = d.x + d.w / 2, oy = d.y + d.h / 2;
    const a = (rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    cx = ox + dx * cos - dy * sin;
    cy = oy + dx * sin + dy * cos;
  }
  return { x: r1(cx - w / 2), y: r1(cy - h / 2), w: Math.max(1, r1(w)), h: Math.max(1, r1(h)) };
}
