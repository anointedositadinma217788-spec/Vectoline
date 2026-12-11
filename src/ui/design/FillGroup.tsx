import { useState } from "react";
import { SliderRow, usePickerCheckpoint } from "./rows";
import { isGradient, type VecObject } from "../../canvas/types";
import { useDoc } from "../../store/doc";
import ColorField from "../ColorField";
import PrismColorInput from "../PrismColor";
import { rangeFill } from "../rangeFill";

const QUICK = ["#0a0a0a", "#111214", "#f4f4f4", "#00f0ff", "#7c3aed", "#22c55e", "#eab308", "#ff4d4d"];
const HEX6 = /^#[0-9a-f]{6}$/i;

/** FILL — detail editor (ColorBar stays the quick strip). Solid + transparent only. */
export default function FillGroup({ o }: { o: VecObject }) {
  const picker = usePickerCheckpoint();
  const updateObject = useDoc((s) => s.updateObject);
  const applyColor = useDoc((s) => s.applyColor);
  const patch = (p: Partial<VecObject>) => updateObject(o.id, p);
  const isTransparent = o.fill === "transparent" || o.fill === "none";
  const hex = HEX6.test(String(o.fill)) ? String(o.fill) : "#111214";
  const currentGradient = isGradient(o.fill) ? o.fill : null;
  const seedFrom = currentGradient?.stops[0]?.color ?? hex;
  const seedTo = currentGradient?.stops.at(-1)?.color ?? "#00f0ff";
  const [gradientFrom, setGradientFrom] = useState(seedFrom);
  const [gradientTo, setGradientTo] = useState(seedTo);
  const [gradientAngle, setGradientAngle] = useState(currentGradient?.angle ?? 135);
  // re-seed the drafts when the object or its fill changes (adjusting state
  // during render, not in an effect: no extra commit with stale drafts)
  const syncKey = `${o.id}|${typeof o.fill === "string" ? o.fill : JSON.stringify(o.fill)}`;
  const [synced, setSynced] = useState(syncKey);
  if (synced !== syncKey) {
    setSynced(syncKey);
    setGradientFrom(seedFrom);
    setGradientTo(seedTo);
    setGradientAngle(currentGradient?.angle ?? 135);
  }
  // same-value commits push dead undos — skip the checkpoint when nothing changes
  const sameFill = (v: string) =>
    HEX6.test(String(o.fill)) && String(o.fill).toLowerCase() === v.toLowerCase();
  const commitFill = (hexValue: string) => {
    if (sameFill(hexValue)) return;
    const st = useDoc.getState();
    const prev = st.selection;
    st.setSelection([o.id]);
    try {
      const t = useDoc.getState().colorTarget;
      if (t !== "fill") useDoc.getState().setColorTarget("fill");
      // applyColor holds no history — checkpoint first like every other caller
      useDoc.getState().checkpoint();
      applyColor(hexValue);
    } finally {
      useDoc.getState().setSelection(prev);
    }
  };
  const commitGradient = () => {
    const stops = currentGradient?.stops.map((stop) => ({ ...stop })) ?? [
      { offset: 0, color: gradientFrom },
      { offset: 1, color: gradientTo },
    ];
    stops[0] = { ...stops[0], offset: 0, color: gradientFrom };
    stops[stops.length - 1] = { ...stops[stops.length - 1], offset: 1, color: gradientTo };
    const st = useDoc.getState();
    st.checkpoint();
    patch({ fill: { ...(currentGradient?.type ? { type: currentGradient.type } : {}), stops, angle: gradientAngle } });
  };
  const body = (
    <>
      <div className="ds-subhead">Fill</div>
      <div className="ds-swatches">
        {QUICK.map((c) => (
          <button
            key={c}
            className="ds-swatch"
            style={{ background: c }}
            title={c}
            aria-label={`Fill ${c}`}
            aria-pressed={String(o.fill).toLowerCase() === c}
            onClick={() => {
              if (sameFill(c)) return;
              useDoc.getState().checkpoint();
              patch({ fill: c });
            }}
          />
        ))}
        <button
          className="ds-swatch ds-swatch-transparent"
          title="Transparent fill"
          aria-label="Transparent fill"
          aria-pressed={isTransparent}
          onClick={() => {
            if (isTransparent) return;
            useDoc.getState().checkpoint();
            patch({ fill: "transparent" });
          }}
        />
      </div>
      <div className="ds-row">
        <span className="ds-label">Hex</span>
        {/* hex or a colour name ("sage"); draft resets when the object changes */}
        <ColorField
          key={o.id}
          className="ds-hex"
          value={isTransparent ? "transparent" : hex}
          placeholder="#hex or name"
          ariaLabel="Fill colour: hex or name"
          onCommit={(v) => commitFill(v.toLowerCase())}
          onTransparent={() => {
            if (isTransparent) return;
            useDoc.getState().checkpoint();
            patch({ fill: "transparent" });
          }}
        />
        <PrismColorInput
          className="ds-native"
          value={hex}
          onPointerDown={picker.arm}
          onFocus={picker.arm}
          onBlur={picker.arm}
          onChange={(e) => {
            if (sameFill(e.target.value)) return;
            picker.once();
            patch({ fill: e.target.value });
          }}
          aria-label="Custom fill color"
        />
      </div>
      <SliderRow
        label="Opacity"
        value={o.opacity}
        min={0}
        max={100}
        onCommit={(v) => patch({ opacity: Math.round(v) })}
        onLive={(v) => patch({ opacity: Math.round(v) })}
      />
      <div className="ds-subhead">Linear gradient</div>
      <div className="ds-gradient-preview" style={{ background: `linear-gradient(${gradientAngle}deg, ${gradientFrom}, ${gradientTo})` }} aria-label="Gradient preview" />
      <div className="ds-gradient-colors">
        <label title="First gradient color">
          <span>Start</span>
          <PrismColorInput value={gradientFrom} onChange={(e) => setGradientFrom(e.target.value)} aria-label="Gradient start color" />
        </label>
        <label title="Last gradient color">
          <span>End</span>
          <PrismColorInput value={gradientTo} onChange={(e) => setGradientTo(e.target.value)} aria-label="Gradient end color" />
        </label>
      </div>
      <div className="ds-row">
        <span className="ds-label">Angle</span>
        <input type="range" className="ds-slider" min={0} max={359} value={gradientAngle} style={rangeFill(gradientAngle, 0, 359)} onChange={(e) => setGradientAngle(Number(e.target.value))} aria-label="Gradient angle" />
        <span className="ds-angle-value">{gradientAngle}°</span>
      </div>
      <button className="ds-chip-btn ds-gradient-apply" onClick={commitGradient}>
        {currentGradient ? "Update gradient" : "Apply gradient"}
      </button>
    </>
  );
  return <div className="ds-bare">{body}</div>;
}
