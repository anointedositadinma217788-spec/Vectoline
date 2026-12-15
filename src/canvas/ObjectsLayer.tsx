// ObjectsLayer + DefsLayer — the document on the canvas, rendered so that a
// change to one object re-renders that object only (tasks/plan-2026-11-02-feel.md,
// F2.1/F2.2). The list re-renders only when objects are added, removed or
// reordered; each slot subscribes to its own object (plus its clip url and
// off-page dimming). Gradient/shadow definitions are one entry per object, so
// resizing one gradient-filled shape no longer re-parses every definition.
import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useDoc } from "../store/doc";
import type { VecObject } from "./types";
import ObjectNode from "./ObjectNode";
import { clipId, clipRefOf, collectClipDefs, isClipFrame, visibleBBoxOf } from "./clip";
import { collectGradientDefs, collectObjectFilterDefs } from "./paint";
import { isGradient } from "./types";
import { byIdOf, nodeZoom } from "./objectIndex";
export { byIdOf, nodeZoom };

type DownFn = (e: React.PointerEvent | React.MouseEvent, id: string) => void;

interface SlotProps {
  id: string;
  selected: boolean;
  zoom: number;
  onDown: DownFn;
}

function ObjectSlotInner({ id, selected, zoom, onDown }: SlotProps) {
  const [o, clipUrl, dimmed] = useDoc(
    useShallow((s): [VecObject | undefined, string | undefined, boolean] => {
      const m = byIdOf(s.objects);
      const obj = m.get(id);
      if (!obj) return [undefined, undefined, false];
      const fid = clipRefOf(obj);
      const frame = fid ? m.get(fid) : undefined;
      const url = fid && frame && isClipFrame(frame) ? `#${clipId(fid)}` : undefined;
      // dim by the VISIBLE (post-clip) box, so content cropped into the page stays lit
      const vb = visibleBBoxOf(obj, (x) => m.get(x)) ?? obj;
      const p = s.page;
      const off = vb.x + vb.w < -p.w / 2 || vb.x > p.w / 2 || vb.y + vb.h < -p.h / 2 || vb.y > p.h / 2;
      return [obj, url, off];
    })
  );
  if (!o) return null;
  return (
    // data-mv: the element a move gesture translates (no React render per frame)
    <g data-mv={id}>
      <ObjectNode o={o} selected={selected} zoom={nodeZoom(o, selected, zoom)} clipUrl={clipUrl} dimmed={dimmed} onDown={onDown} />
    </g>
  );
}
const ObjectSlot = memo(ObjectSlotInner);

interface LayerProps {
  zoom: number;
  selectedIds: Set<string>;
  /** an object hidden while its (non-live) text editor is open */
  hiddenId: string | null;
  onDown: DownFn;
}

function ObjectsLayerInner({ zoom, selectedIds, hiddenId, onDown }: LayerProps) {
  // ids only: moving/resizing an object does not re-render the list
  const ids = useDoc(useShallow((s) => s.objects.map((o) => o.id)));
  return (
    <>
      {ids.map((id) =>
        id === hiddenId ? null : <ObjectSlot key={id} id={id} selected={selectedIds.has(id)} zoom={zoom} onDown={onDown} />
      )}
    </>
  );
}
export const ObjectsLayer = memo(ObjectsLayerInner);

// ---------- definitions ----------

const DefEntry = memo(function DefEntry({ o }: { o: VecObject }) {
  const html = (isGradient(o.fill) ? collectGradientDefs([o]) : "") + collectObjectFilterDefs([o]);
  return html ? <g dangerouslySetInnerHTML={{ __html: html }} /> : null;
});

function DefsLayerInner() {
  const objects = useDoc((s) => s.objects);
  // clip paths depend on frames AND their contents: one string, rewritten only when it changes
  const clipDefs = collectClipDefs(objects, objects);
  return (
    <>
      {objects.map((o) => (isGradient(o.fill) || o.shadow || o.blur ? <DefEntry key={o.id} o={o} /> : null))}
      {/* NestClip: userSpaceOnUse clipPaths in RAW WORLD coords — they resolve
          against the referencing element's user space, which is world space */}
      <g dangerouslySetInnerHTML={{ __html: clipDefs }} />
    </>
  );
}
export const DefsLayer = memo(DefsLayerInner);
