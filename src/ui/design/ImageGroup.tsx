import { useEffect } from "react";
import { Crop, Sparkles, X } from "lucide-react";
import type { ImageObj, VecObject } from "../../canvas/types";
import { useDoc } from "../../store/doc";
import { SliderRow, usePickerCheckpoint } from "./rows";
import { useBgRemoval, type BgJob } from "../../bgremove/store";
import { cancelBackgroundRemoval, removeBackgrounds, warmUp } from "../../bgremove/run";
import { openImageEditor } from "../../imageedit/store";
import PrismColorInput from "../PrismColor";

const STAGE_LABEL: Record<BgJob["stage"], string> = {
  prepare: "Reading photo…",
  download: "Downloading AI model…",
  run: "Removing background…",
  finish: "Finishing…",
};

/** Progress for one image: the bar fills during the model download and
 *  pulses (indeterminate) while the model runs. */
export function BgProgress({ job }: { job: BgJob }) {
  const determinate = job.stage === "download" && job.progress > 0;
  return (
    <div className="ds-bg-progress" role="status" aria-live="polite">
      <div className="ds-bg-progress-row">
        <span>
          {STAGE_LABEL[job.stage]}
          {determinate ? ` ${Math.round(job.progress * 100)}%` : ""}
          {job.count > 1 ? ` · ${job.index} of ${job.count}` : ""}
        </span>
        <button type="button" className="ds-bg-cancel" onClick={cancelBackgroundRemoval} aria-label="Cancel background removal" title="Cancel">
          <X size={13} />
        </button>
      </div>
      <div className={`ds-bg-bar${determinate ? "" : " busy"}`}>
        <div style={determinate ? { width: `${Math.round(job.progress * 100)}%` } : undefined} />
      </div>
    </div>
  );
}

/** Design panel → Paint, one image selected. */
export default function ImageGroup({ o }: { o: ImageObj }) {
  const job = useBgRemoval((s) => s.jobs[o.id]);
  const busy = useBgRemoval((s) => Object.keys(s.jobs).length > 0);
  // selecting an image loads an already-downloaded model in the background
  useEffect(() => {
    void warmUp();
  }, []);
  return (
    <div>
      <div className="ds-subhead">Image</div>
      <button
        type="button"
        className="ds-bg-btn"
        disabled={o.locked || !!job}
        title={o.locked ? "Unlock the image first" : "Crop, rotate, adjust colours or remove the background"}
        onClick={() => openImageEditor(o.id)}
        style={{ marginBottom: 6 }}
      >
        <Crop size={15} aria-hidden="true" />
        Edit image…
      </button>
      {job ? (
        <BgProgress job={job} />
      ) : (
        <button
          type="button"
          className="ds-bg-btn"
          disabled={o.locked || busy}
          title={o.locked ? "Unlock the image first" : "Cut the subject out of this photo (runs on your device)"}
          onClick={() => void removeBackgrounds([o.id])}
        >
          <Sparkles size={15} aria-hidden="true" />
          Remove background
        </button>
      )}
      <div className="ds-note">AI cut-out, done on your device. Ctrl+Z brings the background back.</div>
      <OverlayControls o={o} />
    </div>
  );
}

/** Quick overlay colours: darken, lighten, and two common washes. */
const OVERLAY_SWATCHES = [
  { color: "#000000", label: "Black (darken)" },
  { color: "#ffffff", label: "White (lighten)" },
  { color: "#0b1f3a", label: "Navy" },
  { color: "#7a3b12", label: "Warm brown" },
];
const DEFAULT_OVERLAY = { color: "#000000", opacity: 40 };

/** Colour overlay on the photo (user 2026-12-07: "make an image darker").
 *  Non-destructive: colour + intensity live on the image; Off removes it. */
function OverlayControls({ o }: { o: ImageObj }) {
  const picker = usePickerCheckpoint();
  const ov = o.overlay;
  const cur = ov ?? DEFAULT_OVERLAY;
  const set = (patch: Partial<typeof cur>) =>
    useDoc.getState().updateObject(o.id, { overlay: { ...cur, ...patch } } as Partial<VecObject>);
  const toggle = () => {
    const st = useDoc.getState();
    st.checkpoint();
    if (ov) {
      useDoc.setState((s) => ({
        objects: s.objects.map((x) => {
          if (x.id !== o.id || x.kind !== "image") return x;
          const { overlay: _drop, ...rest } = x;
          return rest as VecObject;
        }),
      }));
    } else st.updateObject(o.id, { overlay: { ...DEFAULT_OVERLAY } } as Partial<VecObject>);
  };
  return (
    <div className="ds-overlay">
      <div className="ds-subhead">Overlay</div>
      <div className="ds-row">
        <span className="ds-label">Enabled</span>
        <button className={`ds-chip-btn${ov ? " active" : ""}`} onClick={toggle} disabled={o.locked} title="Tint the photo with a colour (e.g. darken it so text reads on top)">
          {ov ? "On" : "Off"}
        </button>
        {ov && (
          <PrismColorInput
            className="ds-native"
            value={cur.color}
            disabled={o.locked}
            onPointerDown={picker.arm}
            onFocus={picker.arm}
            onBlur={picker.arm}
            onChange={(e) => {
              picker.once();
              set({ color: e.target.value });
            }}
            aria-label="Overlay colour"
          />
        )}
      </div>
      {ov && (
        <>
          <div className="ds-row ds-overlay-swatches">
            <span className="ds-label">Colour</span>
            {OVERLAY_SWATCHES.map((s) => (
              <button
                key={s.color}
                type="button"
                className="ds-swatch"
                aria-pressed={cur.color === s.color}
                style={{ background: s.color }}
                title={s.label}
                aria-label={s.label}
                disabled={o.locked}
                onClick={() => { useDoc.getState().checkpoint(); set({ color: s.color }); }}
              />
            ))}
          </div>
          <SliderRow label="Intensity" value={cur.opacity} min={0} max={100} onCommit={(v) => set({ opacity: Math.round(v) })} />
        </>
      )}
    </div>
  );
}
