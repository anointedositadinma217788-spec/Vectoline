import { ScanEye, X } from "lucide-react";
import { useDoc } from "../../store/doc";
import { focusLabel, liveFocus } from "../../ai/focus";

/** Above the composer while the Focus tool has pinned objects: "Focused on
 *  Heading ×". Clicking the name selects them on the canvas; × unpins. */
export default function FocusChip() {
  const ids = useDoc((s) => s.aiFocus);
  const objects = useDoc((s) => s.objects);
  const live = liveFocus(objects, ids);
  if (!live.length) return null;
  const label = focusLabel(objects, live);
  return (
    <div className="jm-focus" role="status">
      <ScanEye size={14} aria-hidden="true" className="jm-focus-icon" />
      <span className="jm-focus-text">Focused on</span>
      <button
        type="button"
        className="jm-focus-name"
        title="Select on the canvas"
        onClick={() => useDoc.getState().setSelection(live)}
      >
        {label}
      </button>
      <button
        type="button"
        className="jm-focus-x"
        aria-label="Stop focusing"
        title="Stop focusing"
        onClick={() => useDoc.getState().setAiFocus([])}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}
