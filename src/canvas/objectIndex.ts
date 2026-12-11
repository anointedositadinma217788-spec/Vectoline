// objectIndex.ts — small pure helpers for per-object rendering (ObjectsLayer).
import type { VecObject } from "./types";

/** id → object map for a given objects array (built once per array). */
const byIdCache = new WeakMap<VecObject[], Map<string, VecObject>>();
export function byIdOf(objects: VecObject[]): Map<string, VecObject> {
  let m = byIdCache.get(objects);
  if (!m) {
    m = new Map(objects.map((o) => [o.id, o] as const));
    byIdCache.set(objects, m);
  }
  return m;
}

/** Zoom an object is drawn at: selected ones and zoom-sensitive kinds follow the
 *  camera; others use 1 so camera zoom never re-renders them. */
export function nodeZoom(o: VecObject, selected: boolean, zoom: number): number {
  if (selected) return zoom;
  const usesZoom = o.guide || o.kind === "line" || o.kind === "path" || (o.kind === "text" && (!!o.curve || !!o.onPath));
  return usesZoom ? Math.pow(2, Math.round(Math.log2(zoom) * 2) / 2) : 1;
}
