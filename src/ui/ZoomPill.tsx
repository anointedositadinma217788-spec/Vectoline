// ZoomPill — on-canvas zoom controls for touch screens (no wheel, no
// keyboard): zoom out / level / zoom in / fit. Tapping the level fits the
// page. Every screen (Prismatic workspace: a floating pill, bottom centre).
import { Maximize2, Minus, Plus } from "lucide-react";
import { useDoc } from "../store/doc";
import { sendCanvasCmd } from "./canvasCommands";
import { useViewport } from "./viewport";

export default function ZoomPill() {
  const vp = useViewport();
  const zoom = useDoc((s) => s.camera.zoom);
  return (
    <div className={`vl-zoom-pill vl-prism-glass${vp.coarse ? " coarse" : ""}`} data-ui="" role="group" aria-label="Zoom" onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" aria-label="Zoom out" onClick={() => sendCanvasCmd("zoomOut")}><Minus size={18} aria-hidden="true" /></button>
      <button type="button" className="lvl" aria-label="Fit page" onClick={() => sendCanvasCmd("fitPage")}>{Math.round(zoom * 100)}%</button>
      <button type="button" aria-label="Zoom in" onClick={() => sendCanvasCmd("zoomIn")}><Plus size={18} aria-hidden="true" /></button>
      <button type="button" aria-label="Fit page" onClick={() => sendCanvasCmd("fitPage")}><Maximize2 size={16} aria-hidden="true" /></button>
    </div>
  );
}
