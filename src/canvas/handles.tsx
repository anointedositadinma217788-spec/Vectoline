// On-canvas handles for live features: the radial-repeat orbit centre and the
// start point of text attached to a path. Each handle maps the pointer into
// its own SVG user space via getScreenCTM, so it needs no camera plumbing.
// One undo step per drag (checkpoint on the first move, plain updates after).
import { useLayoutEffect, useRef, useState } from "react";
import { useDoc } from "../store/doc";
import type { TextObj, VecObject } from "./types";
import { SEL } from "./selColor";
import { CURSOR } from "./cursors";
import { viewport } from "../ui/viewport";
import { touchBusy } from "./gestures";

function toLocal(el: SVGGraphicsElement | null, clientX: number, clientY: number): { x: number; y: number } | null {
  const m = el?.getScreenCTM();
  if (!el || !m) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

/** Press → drag → release with window listeners; Escape-free, one history step. */
function startDrag(e: React.PointerEvent, onMove: (ev: PointerEvent) => void) {
  e.stopPropagation();
  e.preventDefault();
  if (touchBusy.current) return; // a second finger of a pinch, or after a long-press
  const id = e.pointerId;
  let started = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return; // another finger
    if (touchBusy.current) return up(); // a pinch / long-press took over
    if (!useDoc.getState().gestureActive) return up(); // Esc cancelled the gesture
    // checkpoint on the first real move: a click without a drag records nothing
    if (!started) {
      started = true;
      useDoc.getState().checkpoint();
    }
    onMove(ev);
  };
  useDoc.getState().setGestureActive(true);
  function up(ev?: PointerEvent) {
    if (ev && ev.pointerId !== id) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    useDoc.getState().setGestureActive(false);
  }
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

// visible 10px dot; touch screens get a 28px translucent one (hit area = dot)
const dot = (zoom: number) => ({
  r: (viewport().coarse ? 14 : 5) / zoom, fill: "#ffffff", stroke: SEL, strokeWidth: 1.5 / zoom, style: { cursor: CURSOR.adjust } as const,
  fillOpacity: viewport().coarse ? 0.35 : 1,
});

/** Radial repeat: drag the orbit centre up/down to set the radius. */
export function RepeatRadiusHandle({ o, zoom }: { o: VecObject; zoom: number }) {
  const ref = useRef<SVGCircleElement>(null);
  if (o.repeat?.mode !== "radial" || o.locked) return null;
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const r = o.repeat.radius;
  return (
    <g>
      <line x1={cx} y1={cy} x2={cx} y2={cy + r} stroke={SEL} strokeWidth={1 / zoom} strokeDasharray={`${3 / zoom} ${3 / zoom}`} pointerEvents="none" />
      <circle
        ref={ref}
        cx={cx} cy={cy + r}
        {...dot(zoom)}
        onPointerDown={(e) =>
          startDrag(e, (ev) => {
            const p = toLocal(ref.current, ev.clientX, ev.clientY);
            const cur = useDoc.getState().objects.find((x) => x.id === o.id);
            if (!p || !cur || cur.repeat?.mode !== "radial") return;
            const radius = Math.max(0, Math.round(p.y - (cur.y + cur.h / 2)));
            useDoc.getState().updateObject(o.id, { repeat: { ...cur.repeat, radius } } as Partial<VecObject>);
          })
        }
      >
        <title>Drag to set the repeat radius</title>
      </circle>
    </g>
  );
}

/** Text on a path: drag along the path to move where the text starts.
 *  Rendered in the text's local space (inside translate(x y)). */
export function TextPathStartHandle({ o, zoom }: { o: TextObj; zoom: number }) {
  const pathRef = useRef<SVGPathElement>(null);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const d = o.onPath?.d ?? "";
  const offset = o.onPath?.offset ?? 0;
  useLayoutEffect(() => {
    const el = pathRef.current;
    if (!el || !d) return;
    try {
      const p = el.getPointAtLength((el.getTotalLength() * offset) / 100);
      setPt({ x: p.x, y: p.y });
    } catch {
      setPt(null);
    }
  }, [d, offset]);
  if (!o.onPath || o.locked) return null;
  return (
    <g>
      <path ref={pathRef} d={d} fill="none" stroke="none" pointerEvents="none" />
      {pt && (
        <circle
          cx={pt.x} cy={pt.y}
          {...dot(zoom)}
          onPointerDown={(e) =>
            startDrag(e, (ev) => {
              const el = pathRef.current;
              const p = toLocal(el, ev.clientX, ev.clientY);
              if (!el || !p) return;
              // nearest sample along the path → % of its length
              const total = el.getTotalLength();
              if (!(total > 0)) return;
              let best = 0, bestD = Infinity;
              const N = 200;
              for (let i = 0; i <= N; i++) {
                const q = el.getPointAtLength((total * i) / N);
                const dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
                if (dd < bestD) { bestD = dd; best = i; }
              }
              const cur = useDoc.getState().objects.find((x) => x.id === o.id);
              if (!cur || cur.kind !== "text" || !cur.onPath) return;
              useDoc.getState().updateObject(o.id, { onPath: { ...cur.onPath, offset: Math.round((best / N) * 1000) / 10 } } as Partial<VecObject>);
            })
          }
        >
          <title>Drag along the path to move the text start</title>
        </circle>
      )}
    </g>
  );
}
