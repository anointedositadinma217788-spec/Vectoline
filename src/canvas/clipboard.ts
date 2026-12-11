// ============================================================================
// clipboard.ts — copy/paste core (plan: tasks/plan-clipboard.md). Pure: no
// store, no DOM, so the rules are testable headless and shared by paste AND
// duplicate (they must never drift apart).
//
//   snapshot(objects, ids)        -> Clip | null   (deep-cloned, frozen copy)
//   serialize(clip) / parseClip() -> system-clipboard text (cross-tab)
//   prepareInsert(src, live, opt) -> fresh, insert-ready objects
// ============================================================================

import { uid, type VecObject } from "./types";
import { clipRefOf } from "./clip";
import { groupIdOf } from "../groups/groups";

export interface Clip {
  v: 1;
  objects: VecObject[];
  /** group tags that were copied WHOLE (they stay a group on paste) */
  wholeGroups: string[];
  page: { w: number; h: number };
}

export const CLIP_MAX = 500;
export const CLIP_HEADER = "gimoo/objects;v1\n";
const MAX_TEXT = 20_000_000;

const deepClone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Same eligibility as Duplicate: visible, unlocked, not a construction guide. */
const copyable = (o: VecObject) => !o.locked && !o.hidden && !o.guide;

/**
 * Snapshot the selection (layer order kept). Contents clipped into a copied
 * frame ride along — they move with the frame on canvas, so a frame copy
 * without them would paste an empty window.
 */
export function snapshot(objects: VecObject[], ids: string[], page: { w: number; h: number }, max = CLIP_MAX): Clip | null {
  const want = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of objects) {
      const f = clipRefOf(o);
      if (f && want.has(f) && !want.has(o.id) && copyable(o)) {
        want.add(o.id);
        grew = true;
      }
    }
  }
  const picked = objects.filter((o) => want.has(o.id) && copyable(o)).slice(0, max);
  if (picked.length === 0) return null;
  const pickedIds = new Set(picked.map((o) => o.id));
  const wholeGroups = [...new Set(picked.map(groupIdOf).filter((g): g is string => !!g))].filter((g) =>
    objects.filter((o) => groupIdOf(o) === g).every((o) => pickedIds.has(o.id))
  );
  return { v: 1, objects: deepClone(picked), wholeGroups, page: { w: page.w, h: page.h } };
}

export function serialize(clip: Clip): string {
  return CLIP_HEADER + JSON.stringify(clip);
}

/**
 * Parse system-clipboard text. Untrusted: header + shape checks here, object
 * validation by the caller-supplied validator (the autosave rules), so a
 * paste can never create a document the autosave would quarantine.
 */
export function parseClip(text: unknown, validate: (objs: unknown) => boolean): Clip | null {
  if (typeof text !== "string" || !text.startsWith(CLIP_HEADER) || text.length > MAX_TEXT) return null;
  try {
    const v = JSON.parse(text.slice(CLIP_HEADER.length)) as Partial<Clip>;
    if (!v || v.v !== 1 || !Array.isArray(v.objects) || v.objects.length === 0 || v.objects.length > CLIP_MAX) return null;
    if (!validate(v.objects)) return null;
    const page = v.page && Number.isFinite(v.page.w) && Number.isFinite(v.page.h) ? { w: v.page.w, h: v.page.h } : { w: 1000, h: 1000 };
    const wholeGroups = Array.isArray(v.wholeGroups) ? v.wholeGroups.filter((g): g is string => typeof g === "string").slice(0, CLIP_MAX) : [];
    return { v: 1, objects: v.objects as VecObject[], wholeGroups, page };
  } catch {
    return null;
  }
}

/** "compose:title|…" → "title copy": copies must never count as the live
 *  composition (a re-compose would delete them; a pasted recipe name would be
 *  read as the design's recipe). */
export function copyName(name: string): string {
  const base = String(name || "").replace(/^compose:/, "").split("|")[0].trim() || "object";
  return /\bcopy$/i.test(base) ? base : `${base} copy`;
}

export interface InsertOpts {
  dx: number;
  dy: number;
  /** group tags copied whole — they get ONE fresh tag each; others are dropped */
  wholeGroups: Set<string>;
  /** max objects to return (canvas cap headroom) */
  room: number;
  /** recentre on this page when the result would land fully off it */
  page?: { w: number; h: number };
}

/**
 * Fresh, insert-ready copies: new ids, copy names, offset, groups retagged
 * (never merged into the original), clip refs rewired to copied frames or
 * kept only when the original frame still exists.
 */
export function prepareInsert(src: VecObject[], live: VecObject[], opts: InsertOpts): VecObject[] {
  const take = src.slice(0, Math.max(0, opts.room));
  if (take.length === 0) return [];
  const liveIds = new Set(live.map((o) => o.id));
  const used = new Set(liveIds);
  const freshId = () => {
    let id = uid();
    while (used.has(id)) id = uid();
    used.add(id);
    return id;
  };
  const idMap = new Map(take.map((o) => [o.id, freshId()]));
  const freshGroup = new Map<string, string>();
  const out = take.map((o) => {
    const copy = deepClone(o);
    copy.id = idMap.get(o.id) as string;
    copy.name = copyName(o.name);
    copy.x = o.x + opts.dx;
    copy.y = o.y + opts.dy;
    const gid = groupIdOf(o);
    if (gid && opts.wholeGroups.has(gid)) {
      let next = freshGroup.get(gid);
      if (!next) { next = uid(); freshGroup.set(gid, next); }
      copy.groupId = next;
    } else {
      delete copy.groupId;
    }
    const fid = clipRefOf(o);
    if (fid) {
      const fresh = idMap.get(fid);
      if (fresh) copy.clip = { frameId: fresh };
      else if (!liveIds.has(fid)) delete copy.clip; // frame gone: never dangle
    }
    return copy;
  });
  if (opts.page && out.length) {
    const x0 = Math.min(...out.map((o) => o.x)), y0 = Math.min(...out.map((o) => o.y));
    const x1 = Math.max(...out.map((o) => o.x + o.w)), y1 = Math.max(...out.map((o) => o.y + o.h));
    const hw = opts.page.w / 2, hh = opts.page.h / 2;
    const offPage = x1 < -hw || x0 > hw || y1 < -hh || y0 > hh;
    if (offPage) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      for (const o of out) {
        o.x = Math.round(o.x - cx);
        o.y = Math.round(o.y - cy);
      }
    }
  }
  return out;
}
