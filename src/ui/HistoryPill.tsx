// HistoryPill — floating Undo / Redo capsule at the top of the canvas
// (Prism Lab: clear Prism Glass). Desktop + tablet; the phone keeps Undo/Redo
// in its compact top bar. Lives inside .vl-canvas, so it carries data-ui and
// stops pointerdown (the canvas must not start a gesture under it).
import { Redo2, Undo2 } from "lucide-react";
import { useDoc } from "../store/doc";
import { useViewport } from "./viewport";

export default function HistoryPill() {
  const phone = useViewport().mode === "phone";
  const canUndo = useDoc((s) => s.past.length > 0);
  const canRedo = useDoc((s) => s.future.length > 0);
  if (phone) return null;
  // a second finger on Undo mid-drag would rewind under the live gesture
  const undo = () => { if (!useDoc.getState().gestureActive) useDoc.getState().undo(); };
  const redo = () => { if (!useDoc.getState().gestureActive) useDoc.getState().redo(); };
  return (
    <div className="vl-history-pill prism-glass" data-ui="" role="group" aria-label="History" onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">
        <Undo2 size={17} strokeWidth={1.7} aria-hidden="true" />
      </button>
      <span className="vl-pill-sep" aria-hidden="true" />
      <button type="button" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Y)" aria-label="Redo">
        <Redo2 size={17} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </div>
  );
}
