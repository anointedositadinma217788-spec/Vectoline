import type { VecObject } from "../canvas/types";
import { worldBBox } from "../canvas/clip";

export interface MarqueeWorld { x: number; y: number; w: number; h: number }

/** Minimum drag distance (screen px) before a press becomes a marquee. */
export const MARQUEE_MIN_PX = 4;

/** Screen-space drag rect (client coords, like zoomBox/nodeMarquee). */
export function screenDragDist(sx: number, sy: number, cx: number, cy: number): number {
  return Math.hypot(cx - sx, cy - sy);
}

/** Convert a screen-space drag into a normalized world-space box. */
export function marqueeWorldFromScreen(
  sx: number, sy: number, cx: number, cy: number,
  rectLeft: number, rectTop: number,
  camX: number, camY: number, zoom: number,
): MarqueeWorld {
  const wx0 = (Math.min(sx, cx) - rectLeft - camX) / zoom;
  const wy0 = (Math.min(sy, cy) - rectTop - camY) / zoom;
  const wx1 = (Math.max(sx, cx) - rectLeft - camX) / zoom;
  const wy1 = (Math.max(sy, cy) - rectTop - camY) / zoom;
  return { x: wx0, y: wy0, w: Math.max(0, wx1 - wx0), h: Math.max(0, wy1 - wy0) };
}

/** Containment rule (user's choice, 2026-11-05): the box must hold the whole
 *  object — a partial overlap no longer selects. */
export function contains(
  o: { x: number; y: number; w: number; h: number },
  m: MarqueeWorld,
): boolean {
  return o.x >= m.x && o.y >= m.y && o.x + o.w <= m.x + m.w && o.y + o.h <= m.y + m.h;
}

/**
 * Pick selectable object ids the marquee fully contains (its world box —
 * rotated objects by their rotated bounds). Skips locked/hidden (matches
 * onObjectDown). Pure: no store access.
 */
export function pickInMarquee(objects: VecObject[], m: MarqueeWorld): string[] {
  const out: string[] = [];
  // a group counts only when ALL its visible members are inside (one member
  // inside must not pull in a group that mostly sticks out)
  const groupOut = new Set<string>();
  for (const o of objects) {
    if (o.hidden || !o.groupId) continue;
    if (!contains(worldBBox(o), m)) groupOut.add(o.groupId);
  }
  for (const o of objects) {
    if (o.locked || o.hidden) continue;
    if (o.groupId && groupOut.has(o.groupId)) continue;
    if (contains(worldBBox(o), m)) out.push(o.id);
  }
  return out;
}

/** Merge hits into a selection: replace, or union with base for Shift-drag. */
export function mergeMarqueeSelection(base: string[], hits: string[], additive: boolean): string[] {
  if (!additive) return hits;
  const seen = new Set(base);
  const out = [...base];
  for (const id of hits) {
    if (!seen.has(id)) { seen.add(id); out.push(id); }
  }
  return out;
}
