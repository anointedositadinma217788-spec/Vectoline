// The program behind a Studio canvas (tasks/plan-2026-11-07-studio-edits.md).
// Studio objects carry ids `p<tag>_<n>` from the sandbox; re-running the same
// program with the same tag reproduces them exactly, which is how an edit
// tells "what the program made" from "what the user changed by hand".
import type { VecObject } from "../../canvas/types";

export interface StudioBase {
  program: string;
  tag: string;
}

const ID = /^p([A-Za-z0-9]{1,16})_\d+$/;

/** The run tag of a Studio object id, or null. */
export function tagOfId(id: string): string | null {
  const m = ID.exec(id);
  return m ? m[1] : null;
}

/** Objects that belong to the program run with `tag`. */
export function isProgramObject(o: VecObject, tag: string): boolean {
  return tagOfId(o.id) === tag;
}

/** The most common Studio tag among the visible objects (older chats stored
 *  the program without its tag). */
export function inferTag(objects: readonly VecObject[]): string | null {
  const count = new Map<string, number>();
  for (const o of objects) {
    if (o.hidden) continue;
    const t = tagOfId(o.id);
    if (t) count.set(t, (count.get(t) ?? 0) + 1);
  }
  let best: string | null = null;
  let n = 0;
  for (const [t, c] of count) if (c > n) { best = t; n = c; }
  return best;
}

/** The newest stored program of this chat, if its design is still on the
 *  canvas (≥ 1 visible object from its run). Otherwise null: the user
 *  deleted it or another design replaced it. */
export function studioBase(msgs: readonly { program?: string; programTag?: string }[], objects: readonly VecObject[]): StudioBase | null {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!m.program) continue;
    const tag = m.programTag && /^[A-Za-z0-9]{1,16}$/.test(m.programTag) ? m.programTag : inferTag(objects);
    if (!tag) return null;
    return objects.some((o) => !o.hidden && isProgramObject(o, tag)) ? { program: m.program, tag } : null;
  }
  return null;
}
