// Which image the editor panel is open on, and Apply: write the edited
// pixels back into the document as ONE undo step, keeping the kept part of
// the photo exactly where it was on the canvas.
import { create } from "zustand";
import { flashStatus, useDoc } from "../store/doc";
import { commitObjects } from "../canvas/insertImage";
import type { ImageObj } from "../canvas/types";
import { isUntouched, placeEdited, type EditState } from "./edit";
import { encode, renderFinal } from "./render";

interface EditorState {
  /** image being edited (null = closed) */
  id: string | null;
  /** the src it was opened on: Apply refuses if the image changed meanwhile */
  src: string | null;
  /** tab to open on */
  tab: "crop" | "adjust" | "cutout";
}

export const useImageEditor = create<EditorState>(() => ({ id: null, src: null, tab: "crop" }));

/** Open the editor on an image (unlocked, visible). */
export function openImageEditor(id: string, tab: EditorState["tab"] = "crop") {
  const o = useDoc.getState().objects.find((x) => x.id === id);
  if (!o || o.kind !== "image") return;
  if (o.locked || o.hidden) {
    flashStatus("unlock the image to edit it");
    return;
  }
  useImageEditor.setState({ id, src: o.src, tab });
}

export function closeImageEditor() {
  useImageEditor.setState({ id: null, src: null });
}

/**
 * Bake `s` (on `base`, the image's pixels — possibly already cut out) into
 * the image. Returns an error message, or null when applied.
 */
export function applyImageEdit(id: string, openedSrc: string, base: HTMLCanvasElement, s: EditState, cutout: boolean): string | null {
  const st = useDoc.getState();
  const cur = st.objects.find((x) => x.id === id) as ImageObj | undefined;
  if (!cur || cur.kind !== "image") return "that image is gone — nothing was changed";
  if (cur.src !== openedSrc) return "the image changed while the editor was open — nothing was changed";
  if (cur.locked || cur.hidden) return "that image is locked now — nothing was changed";
  if (isUntouched(s, cutout)) return null;
  let data: string;
  let out: HTMLCanvasElement;
  try {
    out = renderFinal(base, s);
    data = encode(out);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  const box = placeEdited(cur, cur.naturalW, cur.naturalH, s);
  const next = st.objects.map((x) =>
    x.id === id
      ? ({ ...x, ...box, src: data, naturalW: out.width, naturalH: out.height } as ImageObj) // credit, clip, group, shadow kept
      : x
  );
  commitObjects(next, st.selection.includes(id) ? st.selection : [id]);
  return null;
}
