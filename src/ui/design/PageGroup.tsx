// PageGroup — the page itself, Canva-style (tasks/plan-2026-11-05-page-style.md):
// shown while the page is selected (click empty page area). Background colour,
// border colour and width; the page has no position or size handles here —
// it never moves or scales. One undo step per pick (checkpoint, then a live
// write, like the stroke group).
import { useDoc } from "../../store/doc";
import { pageBorder, pageFill } from "../../canvas/pagePaint";
import ColorField from "../ColorField";
import { NumRow, usePickerCheckpoint } from "./rows";
import PrismColorInput from "../PrismColor";

const SWATCHES = ["#ffffff", "#f7f4ee", "#111214", "#0b2545", "#00f0ff", "#7c3aed", "#e4572e", "#ffe14d", "#2f6b4f", "#fbf0f2"];

export default function PageGroup() {
  const page = useDoc((s) => s.page);
  const bg = pageFill(page);
  const border = pageBorder(page);
  const bgPicker = usePickerCheckpoint();
  const borderPicker = usePickerCheckpoint();
  const setPaint = (p: Parameters<ReturnType<typeof useDoc.getState>["setPagePaint"]>[0]) => useDoc.getState().setPagePaint(p);
  const commit = (p: Parameters<typeof setPaint>[0]) => {
    useDoc.getState().checkpoint();
    setPaint(p);
  };
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  return (
    <div className="ds-page">
      <div className="ds-subhead">Page background</div>
      <div className="ds-swatches" role="group" aria-label="Page background colours">
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            className="ds-swatch"
            style={{ background: c }}
            aria-label={`Background ${c}`}
            aria-pressed={same(bg, c)}
            onClick={() => !same(bg, c) && commit({ fill: c })}
          />
        ))}
      </div>
      <div className="ds-row">
        <span className="ds-label">Colour</span>
        <ColorField
          className="ds-hex"
          value={bg}
          placeholder="#hex or name"
          ariaLabel="Page background: hex or name"
          onCommit={(v) => !same(bg, v) && commit({ fill: v })}
        />
        <PrismColorInput
          className="ds-native"
          value={bg}
          onPointerDown={bgPicker.arm}
          onFocus={bgPicker.arm}
          onBlur={bgPicker.arm}
          onChange={(e) => {
            if (same(bg, e.target.value)) return;
            bgPicker.once();
            setPaint({ fill: e.target.value });
          }}
          aria-label="Custom page background colour"
        />
      </div>

      <div className="ds-subhead">Page border</div>
      <div className="ds-row">
        <span className="ds-label">Colour</span>
        <ColorField
          className="ds-hex"
          value={border ? border.color : "none"}
          placeholder="#hex or name"
          ariaLabel="Page border colour: hex or name"
          onCommit={(v) => !(border && same(border.color, v)) && commit({ stroke: v })}
          onNone={() => border && commit({ stroke: "none" })}
        />
        <PrismColorInput
          className="ds-native"
          value={border ? border.color : "#111214"}
          onPointerDown={borderPicker.arm}
          onFocus={borderPicker.arm}
          onBlur={borderPicker.arm}
          onChange={(e) => {
            if (border && same(border.color, e.target.value)) return;
            borderPicker.once();
            setPaint({ stroke: e.target.value });
          }}
          aria-label="Custom page border colour"
        />
      </div>
      <NumRow label="Width px" value={border ? border.width : 0} min={0} max={200} step={1} onCommit={(v) => setPaint({ strokeWidth: v })} />
      <div className="ds-note">The page stays put: it never moves or scales. Fill/Stroke in the colour bar paint it too.</div>
    </div>
  );
}
