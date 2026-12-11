import { useDoc } from "../../store/doc";
import { sanitizeRepeat, type Repeat, type VecObject } from "../../canvas/types";
import { Segmented, SliderRow, SwitchRow } from "./rows";

type Mode = "off" | Repeat["mode"];

/** Starting values per mode, sized from the object so the first click
 *  already looks intentional (radial ring clears the object, grid gaps
 *  scale with it). */
function defaults(o: VecObject, mode: Repeat["mode"]): Repeat {
  const size = Math.max(Math.abs(o.w), Math.abs(o.h), 10);
  const gap = Math.round(size * 0.15);
  switch (mode) {
    case "radial":
      return { mode, count: 8, radius: Math.round(size * 1.6), rotate: true };
    case "grid":
      return { mode, cols: 3, rows: 3, gapX: gap, gapY: gap };
    case "mirror":
      return { mode, axis: "x", gap: 0 };
  }
}

/** Live repeat (Illustrator Object › Repeat): radial / grid / mirror copies
 *  that follow every edit of the object; Expand turns them into objects. */
export default function RepeatGroup({ o }: { o: VecObject }) {
  const rep = o.repeat ? sanitizeRepeat(o.repeat) : null;
  const mode: Mode = rep ? rep.mode : "off";
  // mirrored text/images can't be expanded faithfully (no glyph/pixel flip)
  const canMirror = o.kind !== "text" && o.kind !== "image";

  const write = (next: Repeat | null) => {
    const clean = next ? sanitizeRepeat(next) : null;
    useDoc.setState((s) => ({
      objects: s.objects.map((x) => {
        if (x.id !== o.id) return x;
        if (clean) return { ...x, repeat: clean } as VecObject;
        const { repeat: _drop, ...rest } = x as VecObject & { repeat?: unknown };
        return rest as VecObject;
      }),
    }));
  };
  const commit = (patch: Partial<Repeat>) => {
    if (rep) write({ ...rep, ...patch } as Repeat);
  };

  return (
    <div>
      <div className="ds-subhead">Repeat</div>
      <Segmented<Mode>
        label="Mode"
        value={mode}
        options={[
          { value: "off", label: "Off" },
          { value: "radial", label: "Radial", title: "Copies around a centre" },
          { value: "grid", label: "Grid", title: "Rows and columns of copies" },
          {
            value: "mirror", label: "Mirror", disabled: !canMirror,
            title: canMirror ? "Reflected copy" : "Mirror works on shapes and paths",
          },
        ]}
        onPick={(m) => write(m === "off" ? null : defaults(o, m))}
      />
      {rep?.mode === "radial" && (
        <>
          <SliderRow label="Copies" value={rep.count} min={2} max={64} onCommit={(v) => commit({ count: v })} />
          <SliderRow label="Radius" value={rep.radius} min={0} max={2000} onCommit={(v) => commit({ radius: v })} />
          <SwitchRow
            label="Rotate copies"
            on={rep.rotate}
            hint="Turn each copy to face the centre"
            onToggle={() => commit({ rotate: !rep.rotate })}
          />
        </>
      )}
      {rep?.mode === "grid" && (
        <>
          <SliderRow label="Columns" value={rep.cols} min={1} max={20} onCommit={(v) => commit({ cols: v })} />
          <SliderRow label="Rows" value={rep.rows} min={1} max={20} onCommit={(v) => commit({ rows: v })} />
          <SliderRow label="Gap X" value={rep.gapX} min={-200} max={400} onCommit={(v) => commit({ gapX: v })} />
          <SliderRow label="Gap Y" value={rep.gapY} min={-200} max={400} onCommit={(v) => commit({ gapY: v })} />
        </>
      )}
      {rep?.mode === "mirror" && (
        <>
          <Segmented<"x" | "y">
            label="Axis"
            value={rep.axis}
            options={[
              { value: "x", label: "Horizontal", title: "Reflect to the right" },
              { value: "y", label: "Vertical", title: "Reflect downward" },
            ]}
            onPick={(axis) => commit({ axis })}
          />
          <SliderRow label="Gap" value={rep.gap} min={-400} max={400} onCommit={(v) => commit({ gap: v })} />
        </>
      )}
      {rep && (
        <div className="ds-row">
          <span className="ds-label">Expand</span>
          <button
            className="ds-chip-btn"
            title="Turn the copies into editable objects (grouped)"
            onClick={() => {
              const st = useDoc.getState();
              st.setSelection([o.id]);
              st.expandRepeatSelection();
            }}
          >
            Expand
          </button>
        </div>
      )}
    </div>
  );
}
