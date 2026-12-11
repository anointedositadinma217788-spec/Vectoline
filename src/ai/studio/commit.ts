// Jimoo Studio → canvas: the whole turn is ONE undo step.
//
//   const c = beginStudioCommit({ page });   // before the first await
//   c.apply(objects)                         // first version: one history step
//   c.apply(objects)                         // polish: live replace, no step
//   c.finish()                               // fold the turn into one step
//
// The first apply goes through commitProject (objects + optional page preset
// in exactly one history entry). Later versions replace only the design's own
// objects, live — unless the user edited the canvas in between: their edit
// wins and the polish is dropped. finish() squashes everything pushed since
// the turn began (user edits mid-turn fold into the AI's step by design, like
// runAgentLoop) and sends the Unsplash "used" ping for the committed photos.
// A different document (docGen moved) is never written to.
import { useDoc, type Page } from "../../store/doc";
import type { VecObject } from "../../canvas/types";
import { anchorIndex } from "../client";
import { trackTemplatePhotos } from "../../canvas/templates/prepare";
import { isProgramObject } from "./base";

export interface StudioCommit {
  /** put a version on the canvas; false when it was not written */
  apply: (objects: VecObject[]) => boolean;
  /** a version reached the canvas this turn */
  committed: () => boolean;
  /** end of turn: one undo step + photo pings. Idempotent. */
  finish: () => void;
}

/** The canvas with the program objects of `tag` swapped for `objects`: the
 *  new ones go where the first old one sat, everything else (objects the user
 *  or the ops pipeline added) keeps its place in the stack. */
export function replaceProgramObjects(current: readonly VecObject[], tag: string, objects: VecObject[]): VecObject[] {
  const at = current.findIndex((o) => isProgramObject(o, tag));
  const rest = current.filter((o) => !isProgramObject(o, tag));
  if (at < 0) return [...rest, ...objects];
  const before = current.slice(0, at).filter((o) => !isProgramObject(o, tag)).length;
  return [...rest.slice(0, before), ...objects, ...rest.slice(before)];
}

/** `replaceTag`: an EDIT of the Studio design run with that tag — the first
 *  version replaces only its objects (one undo step, selection kept). */
export function beginStudioCommit(opts: { page?: Page | null; replaceTag?: string } = {}): StudioCommit {
  const start = useDoc.getState();
  const gen = start.docGen;
  const pastKeep = start.past.length;
  const pastMarker = start.past[pastKeep - 1];
  /** the store's objects array right after our last write */
  let written: VecObject[] | null = null;
  let designIds = new Set<string>();
  let finished = false;

  const apply = (objects: VecObject[]): boolean => {
    const s = useDoc.getState();
    if (finished || s.docGen !== gen || objects.length === 0) return false;
    if (!written && opts.replaceTag) {
      const sel = s.selection;
      s.commitProject(null, replaceProgramObjects(s.objects, opts.replaceTag, objects), true);
      const alive = new Set(useDoc.getState().objects.map((o) => o.id));
      useDoc.getState().setSelection(sel.filter((id) => alive.has(id)));
      written = useDoc.getState().objects;
      designIds = new Set(objects.map((o) => o.id));
      return true;
    }
    if (!written) {
      s.commitProject(opts.page ?? null, objects, false);
      written = useDoc.getState().objects;
      designIds = new Set(objects.map((o) => o.id));
      return written !== s.objects;
    }
    // the user touched the canvas since our last write: keep their work
    if (s.objects !== written) return false;
    const keep = s.objects.filter((o) => !designIds.has(o.id));
    // the first version arrived selected: the polished one takes its place
    const selWasDesign = s.selection.length > 0 && s.selection.every((id) => designIds.has(id));
    s.setObjectsLive(opts.replaceTag ? replaceProgramObjects(s.objects, opts.replaceTag, objects) : [...keep, ...objects]);
    if (selWasDesign) useDoc.getState().setSelection(objects.map((o) => o.id));
    written = useDoc.getState().objects;
    designIds = new Set(objects.map((o) => o.id));
    return true;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    if (!written) return;
    const s = useDoc.getState();
    if (s.docGen !== gen) return;
    const at = anchorIndex(pastMarker, pastKeep, s.past);
    if (at !== null) s.squashProjectHistory(at);
    const live = useDoc.getState().objects.filter((o) => designIds.has(o.id));
    try {
      trackTemplatePhotos(live);
    } catch {
      // a ping never breaks the turn
    }
  };

  return { apply, committed: () => written !== null, finish };
}
