import { useDoc } from "../../store/doc";
import { cleanCurve, type TextObj, type VecObject } from "../../canvas/types";
import { syncTextBox } from "../../canvas/text";
import { flipSelectionTextPath, releaseSelectionTextPath } from "../../canvas/textPath";
import { createOutlines } from "../../canvas/outlineCommand";
import { SliderRow } from "./rows";

/** Type on a path: arc curve slider, or — for text attached to a path —
 *  start offset, flip and release. Attaching itself is a two-object action
 *  (text + path) in the canvas context menu. */
export default function TextPathGroup({ o }: { o: TextObj }) {
  const curve = cleanCurve(o.curve);

  // the arc resizes the box: keep it centred where it was
  const setCurve = (v: number) => {
    const c = cleanCurve(v);
    const next = { ...o, curve: c || undefined, wrapW: c ? null : o.wrapW };
    const m = syncTextBox(next);
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    useDoc.getState().updateObject(o.id, {
      curve: c || undefined, wrapW: next.wrapW, ...m,
      x: Math.round(cx - m.w / 2), y: Math.round(cy - m.h / 2),
    } as Partial<VecObject>);
  };
  const runOnThis = (fn: () => void) => {
    const st = useDoc.getState();
    st.setSelection([o.id]);
    fn();
  };

  return (
    <div>
      <div className="ds-subhead">Text path</div>
      {o.onPath ? (
        <>
          <SliderRow
            label="Start"
            value={o.onPath.offset}
            min={0}
            max={100}
            onCommit={(v) => useDoc.getState().updateObject(o.id, { onPath: { ...o.onPath!, offset: v } } as Partial<VecObject>)}
            onLive={(v) => useDoc.getState().updateObject(o.id, { onPath: { ...o.onPath!, offset: v } } as Partial<VecObject>)}
          />
          <div className="ds-row">
            <span className="ds-label">Path</span>
            <button className="ds-chip-btn" title="Run the text along the other side" onClick={() => runOnThis(flipSelectionTextPath)}>
              Flip
            </button>
            <button className="ds-chip-btn" title="Straighten the text and give the path back" onClick={() => runOnThis(releaseSelectionTextPath)}>
              Release
            </button>
          </div>
        </>
      ) : (
        <>
          <SliderRow label="Curve" value={curve} min={-360} max={360} onCommit={setCurve} onLive={setCurve} />
          {curve !== 0 && (
            <div className="ds-row">
              <span className="ds-label">Arc</span>
              <button className="ds-chip-btn" title="Straight text again" onClick={() => runOnThis(releaseSelectionTextPath)}>
                Straighten
              </button>
            </div>
          )}
          <div className="ds-note">Tip: select this text and a path, then right-click › Type on Path.</div>
        </>
      )}
      <div className="ds-subhead">Outlines</div>
      <div className="ds-row">
        <span className="ds-label">Convert</span>
        <button
          className="ds-chip-btn"
          title="Turn the letters into vector paths (Ctrl+Shift+O) — no longer editable as text"
          onClick={() => { void createOutlines([o.id]); }}
        >
          Create outlines
        </button>
      </div>
    </div>
  );
}
