// fitToPage.ts — a canvas resize that carries the design with it: every
// object scales uniformly (fonts, paths, text-on-path) and the whole layout
// is centred on the new page. Used by Canvas size… → "Scale design to fit"
// (tasks/plan-2026-12-12-print-sizes.md), e.g. an A4 design → a 5×5 ft flex.
import { NO_MIRROR, transformObject, type VecObject } from "./types";
import { syncTextBox } from "./text";

export interface Size { w: number; h: number }

/** The uniform scale + offset that fits page `from` inside page `to`, centred. */
export function fitTransform(from: Size, to: Size): { k: number; dx: number; dy: number } {
  const k = Math.min(to.w / from.w, to.h / from.h);
  return { k, dx: (to.w - from.w * k) / 2, dy: (to.h - from.h * k) / 2 };
}

export function fitObjectsToPage(objects: VecObject[], from: Size, to: Size): VecObject[] {
  const { k, dx, dy } = fitTransform(from, to);
  if (Math.abs(k - 1) < 1e-6) return objects.map((o) => (dx || dy ? { ...o, x: o.x + dx, y: o.y + dy } : o));
  const a = { x: 0, y: 0, w: from.w, h: from.h };
  const b = { x: dx, y: dy, w: from.w * k, h: from.h * k };
  return objects.map((src) => {
    let o = transformObject(src, a, b, NO_MIRROR);
    if (o.kind === "text") o = { ...o, ...syncTextBox(o) }; // re-measure scaled fonts
    // strokes and corner radii follow the drawing, as they would on paper
    const sw = (o as { strokeWidth?: number }).strokeWidth;
    if (typeof sw === "number" && sw > 0) o = { ...o, strokeWidth: Math.max(0.25, Math.round(sw * k * 100) / 100) } as VecObject;
    return o;
  });
}
