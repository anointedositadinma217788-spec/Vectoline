import {
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  BringToFront,
  ChevronDown,
  ChevronUp,
  Copy,
  MoveHorizontal,
  MoveVertical,
  SendToBack,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { AlignMode } from "../../store/doc";
import { useDoc } from "../../store/doc";

/** ARRANGE — Inkscape-like Align & Distribute grid + stacking order. */
export default function ArrangeGroup({ count }: { count: number }) {
  const alignSelection = useDoc((s) => s.alignSelection);
  const distributeSelection = useDoc((s) => s.distributeSelection);
  const bringToFront = useDoc((s) => s.bringToFront);
  const sendToBack = useDoc((s) => s.sendToBack);
  const bringForward = useDoc((s) => s.bringForward);
  const sendBackward = useDoc((s) => s.sendBackward);
  const duplicateSelection = useDoc((s) => s.duplicateSelection);
  const deleteSelection = useDoc((s) => s.deleteSelection);
  const multi = count > 1;
  // No pre-checkpoint here: every action below owns its history step and
  // pushes only when something changed (see store). A pre-push here used to
  // cost TWO undos per click, with the first undo visibly doing nothing.
  const act = (fn: () => void) => () => {
    fn();
  };
  const cells: { mode: AlignMode; title: string; Icon: LucideIcon }[] = [
    { mode: "left", title: "Align left", Icon: ArrowLeftToLine },
    { mode: "centerX", title: "Align center horizontally", Icon: MoveHorizontal },
    { mode: "right", title: "Align right", Icon: ArrowRightToLine },
    { mode: "top", title: "Align top", Icon: ArrowUpToLine },
    { mode: "centerY", title: "Align center vertically", Icon: MoveVertical },
    { mode: "bottom", title: "Align bottom", Icon: ArrowDownToLine },
  ];
  return (
    <div className="ds-bare">
      <div className="ds-align-grid">
        {cells.map(({ mode, title, Icon }) => (
          <button
            key={mode}
            className="ds-align-btn"
            title={title}
            aria-label={title}
            disabled={!multi}
            onClick={act(() => alignSelection(mode))}
          >
            <Icon size={14} aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="ds-row">
        <span className="ds-label">Spread</span>
        <button
          className="ds-chip-btn"
          title="Distribute centers horizontally"
          disabled={!multi}
          onClick={act(() => distributeSelection("x"))}
        >
          <AlignHorizontalDistributeCenter size={12} aria-hidden="true" /> X
        </button>
        <button
          className="ds-chip-btn"
          title="Distribute centers vertically"
          disabled={!multi}
          onClick={act(() => distributeSelection("y"))}
        >
          <AlignVerticalDistributeCenter size={12} aria-hidden="true" /> Y
        </button>
      </div>
      <div className="ds-row">
        <span className="ds-label">Order</span>
        <button className="ds-chip-btn" title="Bring forward one step (Page Up)" disabled={!count} onClick={act(bringForward)}>
          <ChevronUp size={12} aria-hidden="true" /> Fwd
        </button>
        <button className="ds-chip-btn" title="Bring to front (Ctrl+Page Up)" disabled={!count} onClick={act(bringToFront)}>
          <BringToFront size={12} aria-hidden="true" /> Front
        </button>
        <button className="ds-chip-btn" title="Send backward one step (Page Down)" disabled={!count} onClick={act(sendBackward)}>
          <ChevronDown size={12} aria-hidden="true" /> Bwd
        </button>
        <button className="ds-chip-btn" title="Send to back (Ctrl+Page Down)" disabled={!count} onClick={act(sendToBack)}>
          <SendToBack size={12} aria-hidden="true" /> Back
        </button>
      </div>
      <div className="ds-row">
        <button className="ds-chip-btn" title="Duplicate selection" onClick={duplicateSelection}>
          <Copy size={12} aria-hidden="true" /> Duplicate
        </button>
        <button className="ds-chip-btn" title="Delete selection" onClick={deleteSelection}>
          <Trash2 size={12} aria-hidden="true" /> Delete
        </button>
      </div>
      {!multi && (
        <div className="ds-note">Select 2+ objects to unlock align + distribute.</div>
      )}
    </div>
  );
}
