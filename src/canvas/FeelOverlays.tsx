// FeelOverlays — the feedback layer drawn over the canvas while you work
// (tasks/plan-2026-11-02-feel.md, F3.2/F3.3/FX.8). Each piece reads the
// gesture store, so updating it never re-renders the canvas:
//   HoverOutline  — thin outline on the object under the mouse (desktop)
//   RotationDial  — a faint dial with 15° ticks while rotating
//   ReadoutPill   — "X 120 · Y 48", "320 × 180", "45°" next to the pointer
import { memo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useDoc } from "../store/doc";
import { useGesture } from "./gesture";
import { byIdOf } from "./objectIndex";
import { memberIds } from "../groups/groups";
import { SEL } from "./selColor";

/** World-space outline of the hovered object (its group's box when grouped). */
export const HoverOutline = memo(function HoverOutline({ zoom }: { zoom: number }) {
  const hoverId = useGesture((s) => (s.kind ? null : s.hoverId));
  const shape = useDoc(
    useShallow((s) => {
      if (!hoverId || s.selection.includes(hoverId)) return null;
      const m = byIdOf(s.objects);
      const o = m.get(hoverId);
      if (!o || o.locked || o.hidden) return null;
      const members = memberIds(s.objects, hoverId);
      if (members.length > 1) {
        if (members.some((id) => s.selection.includes(id))) return null;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const id of members) {
          const g = m.get(id);
          if (!g) continue;
          x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h);
        }
        return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0, rot: 0 } : null;
      }
      return { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rotation || 0 };
    })
  );
  if (!shape) return null;
  const cx = shape.x + shape.w / 2, cy = shape.y + shape.h / 2;
  return (
    <rect
      className="vl-hover-outline"
      x={shape.x} y={shape.y} width={Math.max(0.5, shape.w)} height={Math.max(0.5, shape.h)}
      transform={shape.rot ? `rotate(${shape.rot} ${cx} ${cy})` : undefined}
      fill="none" stroke={SEL} strokeWidth={1.5 / zoom} pointerEvents="none"
    />
  );
});

/** Rotation dial: ring at the handle's radius, ticks every 15°, the swept arc. */
export const RotationDial = memo(function RotationDial({ zoom }: { zoom: number }) {
  const dial = useGesture((s) => s.dial);
  if (!dial) return null;
  const { cx, cy, r, angle } = dial;
  const ticks: React.ReactNode[] = [];
  for (let a = 0; a < 360; a += 15) {
    const strong = a % 45 === 0;
    const rad = ((a - 90) * Math.PI) / 180;
    const len = (strong ? 9 : 5) / zoom;
    const c = Math.cos(rad), s = Math.sin(rad);
    ticks.push(
      <line key={a} x1={cx + c * r} y1={cy + s * r} x2={cx + c * (r - len)} y2={cy + s * (r - len)}
        stroke={SEL} strokeWidth={(strong ? 1.5 : 1) / zoom} opacity={strong ? 0.75 : 0.45} />
    );
  }
  // arc from 0° (up) to the current angle
  const norm = ((angle % 360) + 360) % 360;
  const end = ((norm - 90) * Math.PI) / 180;
  const large = norm > 180 ? 1 : 0;
  const arc = norm < 0.5 ? null : `M ${cx} ${cy - r} A ${r} ${r} 0 ${large} 1 ${cx + Math.cos(end) * r} ${cy + Math.sin(end) * r}`;
  return (
    <g className="vl-dial" pointerEvents="none">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={SEL} strokeWidth={1 / zoom} opacity={0.25} />
      {ticks}
      {arc && <path d={arc} fill="none" stroke={SEL} strokeWidth={3 / zoom} strokeLinecap="round" opacity={0.85} />}
      <circle cx={cx} cy={cy} r={2.5 / zoom} fill={SEL} />
    </g>
  );
});

/** Screen-space pill next to the pointer; fades out shortly after the gesture ends. */
export function ReadoutPill() {
  const readout = useGesture((s) => s.readout);
  // keep the last text so the pill can fade out after the gesture ends
  const [last, setLast] = useState(readout);
  if (readout && readout !== last) setLast(readout);
  if (!last) return null;
  return (
    <div className={`vl-readout${readout ? " on" : ""}`} data-ui="" style={{ left: last.x, top: last.y }} aria-hidden="true">
      {last.text}
    </div>
  );
}
