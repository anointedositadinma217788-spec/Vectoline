import type { VecObject } from "../canvas/types";
import { uid } from "../canvas/types";

/**
 * Grouping layer — flat logical groups (CorelDRAW/Canva model).
 * Pure helpers only: no store access, never throw. A group = the set of
 * objects sharing one `groupId` string. Flat by design: grouping grouped
 * objects merges them into a single group (no nesting).
 */

/** The group tag of an object, or null when ungrouped/malformed. */
export function groupIdOf(o: VecObject | undefined | null): string | null {
  if (!o || typeof o !== "object") return null;
  const g = (o as { groupId?: unknown }).groupId;
  return typeof g === "string" && g.length > 0 && g.length <= 128 ? g : null;
}

/** True when the object belongs to any group. */
export function isGrouped(o: VecObject | undefined | null): boolean {
  return groupIdOf(o) !== null;
}

/** All ids sharing the group of `id` (includes `id` itself). Empty when ungrouped. */
export function memberIds(objects: VecObject[], id: string): string[] {
  const target = objects.find((o) => o.id === id);
  const gid = groupIdOf(target);
  if (!gid) return [];
  return objects.filter((o) => groupIdOf(o) === gid).map((o) => o.id);
}

/** Expand ids so every touched group is included whole (flat, deduped). */
export function expandToGroups(objects: VecObject[], ids: string[]): string[] {
  const wanted = new Set(ids);
  const gids = new Set<string>();
  for (const id of ids) {
    const o = objects.find((x) => x.id === id);
    const gid = groupIdOf(o);
    if (gid) gids.add(gid);
  }
  if (gids.size === 0) return [...ids];
  const out = [...ids];
  for (const o of objects) {
    const gid = groupIdOf(o);
    if (gid && gids.has(gid) && !wanted.has(o.id)) {
      wanted.add(o.id);
      out.push(o.id);
    }
  }
  return out;
}

/** Distinct group ids touched by `ids`. */
export function touchedGroupIds(objects: VecObject[], ids: string[]): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const o = objects.find((x) => x.id === id);
    const gid = groupIdOf(o);
    if (gid) out.add(gid);
  }
  return [...out];
}

/** Patch assigning a fresh shared groupId to `ids` (flat merge). */
export function groupPatch(): { groupId: string } {
  return { groupId: uid() };
}

/** True when `ids` (editable) can form a group: >= 2 distinct objects. */
export function canGroup(ids: string[]): boolean {
  return new Set(ids).size >= 2;
}
