// ============================================================================
// visibility-fix.ts — ADDITIVE CLIENT FIX LAYER (v2, full-access).
//
// The AI keeps 100% edit power: delete anything anytime, arrange anything.
// This file never blocks/drops/caps an op. It only REPAIRS visibility so
// full-access edits land well:
//
// 1. Hollow rings stay hollow: transparent fill + visible stroke is kept as
//    transparent (template buildLogo relies on it). The old sanitize path
//    coerced every transparent shape to black, turning rings into discs.
// 2. Text auto-contrast: light text with nowhere dark to sit becomes ink;
//    dark text fully inside dark becomes paper. No op is dropped.
// 3. Straddle nudge: light text hanging off its dark band edge is nudged fully
//    inside (16px pad) when it fits; otherwise fill is fixed so the white part
//    still reads.
// 4. Buried-text lift: after a batch, text fully covered by an opaque shape
//    above it is reordered to front (one setState, covered by the loop's
//    checkpoint/squash — no extra history).
//
// All helpers are pure + O(n*m) with n<=60: zero measurable latency.
// ============================================================================

import type { Gradient, VecObject } from "../canvas/types";
import { isGradient } from "../canvas/types";

export const INK = "#111214";
export const PAPER = "#f4f4f4";

export function lum(hex: string): number | null {
  if (typeof hex !== "string") return null; // gradient fills have no single luminance
  const m = /^#([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** Effective luminance of any fill: hex string or gradient (mean of stops). */
export function fillLum(fill: unknown): number | null {
  if (typeof fill === "string") return lum(fill);
  if (fill && typeof fill === "object" && Array.isArray((fill as Gradient).stops)) {
    const ls = (fill as Gradient).stops
      .map((s) => (typeof s?.color === "string" ? lum(s.color) : null))
      .filter((l): l is number => l != null);
    if (ls.length === 0) return null;
    return ls.reduce((a, b) => a + b, 0) / ls.length;
  }
  return null;
}

export function isLightFill(fill: string | Gradient): boolean {
  const l = fillLum(fill);
  return l != null && l > 0.7;
}

export function isDarkFill(fill: string | Gradient): boolean {
  const l = fillLum(fill);
  return l != null && l < 0.35;
}

/** Should a transparent shape request stay transparent? Yes when the stroke
 *  is visible — that is a hollow ring/frame, not a missing fill. */
export function keepTransparentFill(
  requestedFill: unknown,
  stroke: string,
  strokeWidth: number
): boolean {
  return (
    requestedFill === "transparent" &&
    stroke !== "none" &&
    stroke !== "transparent" &&
    strokeWidth > 0
  );
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Smallest dark shape fully containing the box (opaque, non-text). */
export function coveringDark(
  box: Box,
  objects: VecObject[]
): VecObject | null {
  let best: VecObject | null = null;
  for (const o of objects) {
    // hidden shapes and guides paint nothing: never a background
    if (!o || (o.kind as string) === "text" || o.hidden || o.guide) continue;
    const fill = (o as { fill?: unknown }).fill;
    if (typeof fill !== "string" && !isGradient(fill)) continue;
    if (!isDarkFill(fill as string | Gradient)) continue;
    if (typeof o.opacity === "number" && o.opacity < 80) continue;
    if (o.x <= box.x + 4 && o.y <= box.y + 4 && o.x + o.w >= box.x + box.w - 4 && o.y + o.h >= box.y + box.h - 4) {
      if (!best || o.w * o.h < best.w * best.h) best = o;
    }
  }
  return best;
}

/** Largest dark shape overlapping the box center (for straddle detection). */
export function darkUnderCenter(
  box: Box,
  objects: VecObject[]
): VecObject | null {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  for (let k = objects.length - 1; k >= 0; k--) {
    const o = objects[k];
    if (!o || (o.kind as string) === "text" || o.hidden || o.guide) continue;
    const fill = (o as { fill?: unknown }).fill;
    if (typeof fill !== "string" && !isGradient(fill)) continue;
    if (!isDarkFill(fill as string | Gradient)) continue;
    if (typeof o.opacity === "number" && o.opacity < 80) continue;
    if (cx >= o.x && cx <= o.x + o.w && cy >= o.y && cy <= o.y + o.h) return o;
  }
  return null;
}

/** Repair fill for a text bbox. Returns corrected fill or null (keep).
 *  Gradient fills have no single luminance — always kept as-is. */
export function fixTextFill(
  fill: string | Gradient,
  box: Box,
  objects: VecObject[]
): string | null {
  if (typeof fill !== "string") return null;
  // Image pixels are not represented by the image object's vector fill. Do
  // not overwrite an intentional foreground color when media sits beneath it;
  // the contrast repair cannot infer the image's actual luminance.
  const boxArea = Math.max(1, box.w * box.h);
  const hasMediaBehind = objects.some((o) => {
    if (o.kind !== "image" || o.hidden || o.opacity < 80) return false;
    const overlapW = Math.max(0, Math.min(box.x + box.w, o.x + o.w) - Math.max(box.x, o.x));
    const overlapH = Math.max(0, Math.min(box.y + box.h, o.y + o.h) - Math.max(box.y, o.y));
    return overlapW * overlapH / boxArea >= 0.15;
  });
  if (hasMediaBehind) return null;
  const light = isLightFill(fill);
  const l = fillLum(fill);
  const dark = l != null && l < 0.3;
  const cover = coveringDark(box, objects);
  if (light && !cover) return INK; // white on white paper -> ink
  if (dark && cover) return PAPER; // ink inside dark band -> paper
  return null;
}

/** Nudge a light-text box fully inside its dark cover (16px pad) when it fits.
 *  Returns adjusted {x,y} or null. Never moves dark-on-paper text. */
export function nudgeInsideCover(
  box: Box,
  cover: VecObject
): { x: number; y: number } | null {
  const pad = 16;
  // only makes sense if the box can fit at all
  if (box.w > cover.w - pad * 2 || box.h > cover.h - pad * 2) return null;
  let nx = box.x;
  let ny = box.y;
  if (nx < cover.x + pad) nx = cover.x + pad;
  if (ny < cover.y + pad) ny = cover.y + pad;
  if (nx + box.w > cover.x + cover.w - pad) nx = cover.x + cover.w - box.w - pad;
  if (ny + box.h > cover.y + cover.h - pad) ny = cover.y + cover.h - box.h - pad;
  nx = Math.round(nx);
  ny = Math.round(ny);
  if (nx === Math.round(box.x) && ny === Math.round(box.y)) return null;
  return { x: nx, y: ny };
}

/** Repair a freshly built text object in place (fill + straddle).
 *  Called from buildObject: live objects are the current canvas (pre-add). */
export function repairFreshText(
  obj: { x: number; y: number; w: number; h: number; fill: string | Gradient },
  liveObjects: VecObject[]
): void {
  const box: Box = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
  const fixedFill = fixTextFill(obj.fill, box, liveObjects);
  if (fixedFill) {
    obj.fill = fixedFill;
    return; // fill now contrasts paper; no nudge needed
  }
  // light text with a center-cover but straddling the edge -> nudge inside
  if (isLightFill(obj.fill)) {
    const under = darkUnderCenter(box, liveObjects);
    const full = coveringDark(box, liveObjects);
    if (under && !full) {
      const nudged = nudgeInsideCover(box, under);
      if (nudged) {
        obj.x = nudged.x;
        obj.y = nudged.y;
      }
    }
  }
}

/** Post-batch contrast sweep: fix EVERY text's fill against the FINAL canvas.
 *  Fresh-object repair only sees pre-add state, and style ops (e.g. flipping
 *  a background light) never see repair at all — leaving white text stranded
 *  on white. The loop runs this before judging the batch, so light-style
 *  rounds get fixed instead of vetoed. Pure: returns a new array (or the same
 *  ref when nothing changed). Skips faint (watermark) and locked texts.
 *  Same no-extra-history setState pattern as liftBuriedTexts. */
export function repairAllTextContrast(
  objects: VecObject[],
  /** limit recolouring to these ids (the AI session's own objects): user
   *  text is the user's call, never silently recoloured */
  only?: Set<string>
): { objects: VecObject[]; fixed: number } {
  if (!Array.isArray(objects)) return { objects: [], fixed: 0 };
  let out: VecObject[] | null = null;
  let fixed = 0;
  for (let k = 0; k < objects.length; k++) {
    const o = objects[k];
    if (!o || o.kind !== "text" || o.hidden || o.locked) continue;
    if (only && !only.has(o.id)) continue;
    // compose engine output is contrast-checked by construction (tokens.ts);
    // this sampler mis-reads pills/bars and flipped correct text (measured)
    if (o.name.startsWith("compose:")) continue;
    if (typeof o.opacity === "number" && o.opacity < 80) continue;
    if (typeof (o as { fill?: unknown }).fill !== "string") continue;
    const box = { x: o.x, y: o.y, w: o.w, h: o.h };
    const fill = fixTextFill((o as { fill: string }).fill, box, objects);
    if (fill && fill !== (o as { fill: string }).fill) {
      if (!out) out = objects.slice();
      out[k] = { ...o, fill } as VecObject;
      fixed++;
    }
  }
  return out ? { objects: out, fixed } : { objects, fixed: 0 };
}

/** Is `text` fully covered at its center by an opaque non-text object above it? */
function isBuried(
  text: VecObject,
  objects: VecObject[]
): boolean {
  const cx = text.x + text.w / 2;
  const cy = text.y + text.h / 2;
  const ti = objects.findIndex((o) => o.id === text.id);
  if (ti < 0) return false;
  for (let k = ti + 1; k < objects.length; k++) {
    const o = objects[k];
    if (!o || o.kind === "text" || o.hidden) continue;
    if (typeof o.opacity === "number" && o.opacity < 95) continue;
    const fill = (o as { fill?: unknown }).fill;
    if (fill === "transparent" || fill === "none") continue;
    if (cx >= o.x && cx <= o.x + o.w && cy >= o.y && cy <= o.y + o.h) return true;
  }
  return false;
}

/** Reorder so buried text moves to front, preserving relative order.
 *  Pure: returns a new array (or the same ref when nothing buried). */
export function liftBuriedTexts(objects: VecObject[], only?: Set<string>): VecObject[] {
  if (objects.length < 2) return objects;
  const buriedIds = new Set<string>();
  for (const o of objects) {
    // locked text and (when scoped) the user's own text keep their z-order
    if (o.kind === "text" && !o.hidden && !o.locked && (!only || only.has(o.id)) && isBuried(o, objects)) buriedIds.add(o.id);
  }
  if (buriedIds.size === 0) return objects;
  const rest = objects.filter((o) => !buriedIds.has(o.id));
  const buried = objects.filter((o) => buriedIds.has(o.id));
  return [...rest, ...buried];
}
