import { useDoc } from "../../store/doc";
import { SHADOW_OPACITY, type VecObject } from "../../canvas/types";
import { SliderRow, usePickerCheckpoint } from "./rows";
import PrismColorInput from "../PrismColor";

/** Non-destructive drop shadow (feDropShadow). Toggle + offsets + blur.
 *  One history step per gesture (SliderRow checkpoints on first change). */
export default function ShadowGroup({ o }: { o: VecObject }) {
  const picker = usePickerCheckpoint();
  const sh = o.shadow;
  const cur = sh ?? { color: "#111214", dx: 0, dy: 6, blur: 10 };

  const toggle = () => {
    const st = useDoc.getState();
    st.checkpoint();
    if (sh) {
      useDoc.setState((s) => ({
        objects: s.objects.map((x) => {
          if (x.id !== o.id || !("shadow" in x)) return x;
          const { shadow: _drop, ...rest } = x as VecObject & { shadow?: unknown };
          return rest as VecObject;
        }),
      }));
    } else {
      st.updateObject(o.id, { shadow: { ...cur } } as Partial<VecObject>);
    }
  };

  const commit = (patch: { color?: string; dx?: number; dy?: number; blur?: number; opacity?: number }) => {
    useDoc.getState().updateObject(o.id, { shadow: { ...cur, ...patch } } as Partial<VecObject>);
  };

  return (
    <div>
      <div className="ds-subhead">Shadow</div>
      <div className="ds-row">
        <span className="ds-label">Enabled</span>
        <button className={`ds-chip-btn${sh ? " active" : ""}`} onClick={toggle}>
          {sh ? "On" : "Off"}
        </button>
        {sh && (
          <PrismColorInput
            className="ds-native"
            value={cur.color}
            onPointerDown={picker.arm}
            onFocus={picker.arm}
            onBlur={picker.arm}
            onChange={(e) => {
              picker.once();
              commit({ color: e.target.value });
            }}
            aria-label="Shadow color"
          />
        )}
      </div>
      {sh && (
        <>
          <SliderRow label="X offset" value={cur.dx} min={-32} max={32} onCommit={(v) => commit({ dx: v })} />
          <SliderRow label="Y offset" value={cur.dy} min={-32} max={32} onCommit={(v) => commit({ dy: v })} />
          <SliderRow label="Blur" value={cur.blur} min={0} max={32} onCommit={(v) => commit({ blur: v })} />
          <SliderRow
            label="Opacity"
            value={Math.round((cur.opacity ?? SHADOW_OPACITY) * 100)}
            min={0}
            max={100}
            onCommit={(v) => commit({ opacity: Math.round(v) / 100 })}
          />
        </>
      )}
    </div>
  );
}
