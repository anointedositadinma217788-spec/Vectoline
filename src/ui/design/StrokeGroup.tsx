import { NumRow, Segmented, SliderRow, usePickerCheckpoint } from "./rows";
import { cleanDash, strokeStyle, type StrokeCap, type StrokeJoin, type VecObject } from "../../canvas/types";
import { useDoc } from "../../store/doc";
import ColorField from "../ColorField";
import PrismColorInput from "../PrismColor";

const QUICK = ["#00f0ff", "#7c3aed", "#f4f4f4", "#111214", "#22c55e", "#eab308", "#ff4d4d"];
const HEX6 = /^#[0-9a-f]{6}$/i;

// dash presets in multiples of the stroke width (scale with it)
const DASHES: { key: string; label: string; title: string; dash: number[] | null; cap?: StrokeCap }[] = [
  { key: "solid", label: "Solid", title: "Solid line", dash: null },
  { key: "dash", label: "Dash", title: "Dashes (3× width, 2× gap)", dash: [3, 2] },
  { key: "long", label: "Long", title: "Long dashes (6× width, 3× gap)", dash: [6, 3] },
  { key: "dot", label: "Dots", title: "Round dots (needs round ends)", dash: [0, 2], cap: "round" },
];

const dashKey = (d: number[] | undefined) => {
  const c = cleanDash(d);
  if (!c) return "solid";
  return DASHES.find((p) => p.dash && p.dash.join(",") === c.join(","))?.key ?? "custom";
};

/** STROKE — paint (color/none/width) + style (ends, corners, dashes). */
export default function StrokeGroup({ o }: { o: VecObject }) {
  const picker = usePickerCheckpoint();
  const updateObject = useDoc((s) => s.updateObject);
  // text only draws its stroke as an outline when outlineOn is set (like the
  // ColorBar / Outline switch): painting a stroke here turns it on
  const patch = (p: Partial<VecObject>) => {
    if (o.kind === "text" && ("stroke" in p || "strokeWidth" in p)) {
      const off = p.stroke === "none" || p.strokeWidth === 0;
      updateObject(o.id, { ...p, outlineOn: !off } as Partial<VecObject>);
      return;
    }
    updateObject(o.id, p);
  };
  const none = o.stroke === "none";
  const hex = HEX6.test(String(o.stroke)) ? String(o.stroke) : "#00f0ff";
  const ss = strokeStyle(o);
  const dk = dashKey(o.strokeDash);
  // text strokes are glyph outlines: ends/dashes rarely make sense there
  const showEnds = o.kind !== "text";
  // same-value commits push dead undos — skip the checkpoint when nothing changes
  const sameStroke = (v: string) =>
    HEX6.test(String(o.stroke)) && String(o.stroke).toLowerCase() === v.toLowerCase();
  const body = (
    <>
      <div className="ds-subhead">Stroke</div>
      <div className="ds-seg" role="group" aria-label="Stroke paint">
        <button
          className={`ds-seg-btn${!none ? " active" : ""}`}
          onClick={() => {
            if (!none) return;
            useDoc.getState().checkpoint();
            patch({ stroke: hex, strokeWidth: o.strokeWidth > 0 ? o.strokeWidth : 2 });
          }}
        >
          Paint
        </button>
        <button
          className={`ds-seg-btn${none ? " active" : ""}`}
          onClick={() => {
            if (none) return;
            useDoc.getState().checkpoint();
            patch({ stroke: "none", strokeWidth: 0 });
          }}
        >
          None
        </button>
      </div>
      {!none && (
        <>
          <div className="ds-swatches">
            {QUICK.map((c) => (
              <button
                key={c}
                className="ds-swatch"
                style={{ background: c }}
                title={c}
                aria-label={`Stroke ${c}`}
                aria-pressed={String(o.stroke).toLowerCase() === c}
                onClick={() => {
                  if (sameStroke(c)) return;
                  useDoc.getState().checkpoint();
                  patch({ stroke: c });
                }}
              />
            ))}
          </div>
          <div className="ds-row">
            <span className="ds-label">Hex</span>
            <ColorField
              key={o.id}
              className="ds-hex"
              value={hex}
              placeholder="#hex or name"
              ariaLabel="Stroke colour: hex or name"
              onCommit={(v) => {
                if (sameStroke(v.toLowerCase())) return;
                useDoc.getState().checkpoint();
                patch({ stroke: v.toLowerCase() });
              }}
            />
            <PrismColorInput
              className="ds-native"
              value={hex}
              onPointerDown={picker.arm}
              onFocus={picker.arm}
              onBlur={picker.arm}
              onChange={(e) => {
                if (sameStroke(e.target.value)) return;
                picker.once();
                patch({ stroke: e.target.value });
              }}
              aria-label="Custom stroke color"
            />
          </div>
          <SliderRow
            label="Width"
            value={o.strokeWidth}
            min={0}
            max={64}
            step={0.5}
            onCommit={(v) => patch({ strokeWidth: v })}
            onLive={(v) => patch({ strokeWidth: v })}
          />
          <NumRow label="Width pt" value={o.strokeWidth} min={0} step={0.5} onCommit={(v) => patch({ strokeWidth: v })} />
          {showEnds && (
            <Segmented<StrokeCap>
              label="Ends"
              value={ss.cap}
              options={[
                { value: "butt", label: "Flat", title: "Flat ends, cut at the endpoint" },
                { value: "round", label: "Round", title: "Rounded ends" },
                { value: "square", label: "Square", title: "Square ends past the endpoint" },
              ]}
              onPick={(v) => patch({ strokeCap: v })}
            />
          )}
          <Segmented<StrokeJoin>
            label="Corners"
            value={ss.join}
            options={[
              { value: "miter", label: "Sharp", title: "Sharp (mitered) corners" },
              { value: "round", label: "Round", title: "Rounded corners" },
              { value: "bevel", label: "Bevel", title: "Cut-off (bevelled) corners" },
            ]}
            onPick={(v) => patch({ strokeJoin: v })}
          />
          {showEnds && (
            <Segmented<string>
              label="Dash"
              value={dk}
              options={DASHES.map((d) => ({ value: d.key, label: d.label, title: d.title }))}
              onPick={(key) => {
                const d = DASHES.find((x) => x.key === key);
                if (!d) return;
                patch({
                  strokeDash: d.dash ?? undefined,
                  // dots are invisible with flat ends: switch to round
                  ...(d.cap && ss.cap === "butt" ? { strokeCap: d.cap } : null),
                });
              }}
            />
          )}
        </>
      )}
    </>
  );
  return <div className="ds-bare">{body}</div>;
}
