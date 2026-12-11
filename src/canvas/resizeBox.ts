// Selection resize math (no React): the box a handle drag produces.
import type { Box } from "./types";
import type { ScaleHandle } from "./SelectionBox";

/** Resize a shared box from a handle drag. uniform = Shift, symmetric = Alt.
 *  keepAspect = uniform on the side handles too (the other axis follows,
 *  centred): a multi-selection holding text can't stretch, since text scales
 *  by one font factor while free stretching moved positions by two.
 *  Crossing the anchor mirrors through it (signed edges); the returned box
 *  is always positive with mx/my flags carrying the flips. */
export function resizeBox(
  box: Box, handle: ScaleHandle, dx: number, dy: number, uniform: boolean, symmetric: boolean, keepAspect = false
): { box: Box; mx: boolean; my: boolean } {
  let L = box.x, R = box.x + box.w, T = box.y, B = box.y + box.h;
  // from-centre resize moves both edges: the width changes by twice the
  // delta, so the dragged edge stays under the cursor
  const k2 = symmetric ? 2 : 1;
  if (handle.includes("w")) L += dx * k2;
  if (handle.includes("e")) R += dx * k2;
  if (handle.includes("n")) T += dy * k2;
  if (handle.includes("s")) B += dy * k2;
  let nw = R - L, nh = B - T;
  if (keepAspect && handle.length === 1 && box.w > 0 && box.h > 0) {
    const horiz = handle === "e" || handle === "w";
    const k = horiz ? nw / box.w : nh / box.h;
    const kk = k === 0 ? 0.02 : k; // never fully collapse
    // dragging past the anchor flips the dragged axis only
    nw = box.w * (horiz ? kk : Math.abs(kk));
    nh = box.h * (horiz ? Math.abs(kk) : kk);
    if (horiz) {
      const cy = box.y + box.h / 2;
      T = cy - nh / 2;
      B = T + nh;
      if (handle === "w") L = R - nw;
    } else {
      const cx = box.x + box.w / 2;
      L = cx - nw / 2;
      R = L + nw;
      if (handle === "n") T = B - nh;
    }
  }
  if ((uniform || keepAspect) && handle.length === 2 && box.w > 0 && box.h > 0) {
    const kx = nw / box.w, ky = nh / box.h;
    const k = Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
    const kk = k === 0 ? 0.02 : k; // never fully collapse
    nw = box.w * kk;
    nh = box.h * kk;
    const fx = handle.includes("w") ? box.x + box.w : box.x;
    const fy = handle.includes("n") ? box.y + box.h : box.y;
    L = handle.includes("w") ? fx - nw : fx;
    T = handle.includes("n") ? fy - nh : fy;
    R = L + nw;
    B = T + nh;
  }
  if (Math.abs(nw) < 1) {
    nw = (nw < 0 ? -1 : 1);
    R = L + nw;
  }
  if (Math.abs(nh) < 1) {
    nh = (nh < 0 ? -1 : 1);
    B = T + nh;
  }
  // centre last, so the <1px clamp above can't break the centring
  if (symmetric) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    L = cx - nw / 2; R = cx + nw / 2;
    T = cy - nh / 2; B = cy + nh / 2;
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    box: { x: r1(Math.min(L, R)), y: r1(Math.min(T, B)), w: Math.abs(nw), h: Math.abs(nh) },
    mx: nw < 0,
    my: nh < 0,
  };
}

// ---------- feel: resize + rotate notches (tasks/plan-2026-11-02-feel.md, FX.7/FX.8) ----------

/**
 * Gentle notches while resizing freely with a corner handle: when the box's
 * proportions come within `tol` (world units, on the moving edge) of one of
 * `ratios` (w / h), the moving height snaps to it. Side handles and
 * proportional resizes are left alone. Returns the box and the ratio hit.
 */
export function aspectNotch(box: Box, handle: string, ratios: number[], tol: number): { box: Box; ratio: number | null } {
  if (handle.length !== 2 || box.w <= 0 || box.h <= 0) return { box, ratio: null };
  for (const r of ratios) {
    if (!(r > 0) || !Number.isFinite(r)) continue;
    const want = box.w / r;
    if (Math.abs(want - box.h) <= tol) {
      const nb = { ...box, h: want };
      if (handle.includes("n")) nb.y = box.y + box.h - want; // the top edge was moving: keep the bottom
      return { box: nb, ratio: r };
    }
  }
  return { box, ratio: null };
}

/**
 * Magnetic angle notches: within `tol` degrees of a multiple of `step` the
 * angle snaps to it, with a wider pull at the "strong" angles (multiples of
 * 45°). Returns the angle and whether a notch engaged.
 */
export function angleNotch(angle: number, step = 15, tol = 2.5, strongTol = 4): { angle: number; notched: boolean } {
  const near = Math.round(angle / step) * step;
  const strong = Math.round(near) % 45 === 0;
  if (Math.abs(angle - near) <= (strong ? strongTol : tol)) return { angle: near, notched: true };
  return { angle, notched: false };
}
