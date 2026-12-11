// SmartHintLayer — snap lines and equal-spacing marks while dragging. Reads the
// gesture store, so a changing hint re-renders only this layer, never the
// canvas (moved out of CanvasViewport, tasks/plan-2026-11-02-feel.md F1.5).
import { memo } from "react";
import { useGesture } from "./gesture";

function SmartHintLayerInner({ zoom, color }: { zoom: number; color: string }) {
  const hint = useGesture((s) => s.snap);
  if (!hint) return null;
  const z = zoom;
  const tick = 4 / z;
  return (
    <g pointerEvents="none" stroke={color} strokeWidth={1 / z}>
      {hint.guides.map((g, i) =>
        g.axis === "x"
          ? <g key={`gx${Math.round(g.pos * 10)}-${i}`}><line className="vl-snap-line" pathLength={1} x1={g.pos} y1={(g.a + g.b) / 2} x2={g.pos} y2={g.a} /><line className="vl-snap-line" pathLength={1} x1={g.pos} y1={(g.a + g.b) / 2} x2={g.pos} y2={g.b} /></g>
          : <g key={`gy${Math.round(g.pos * 10)}-${i}`}><line className="vl-snap-line" pathLength={1} x1={(g.a + g.b) / 2} y1={g.pos} x2={g.a} y2={g.pos} /><line className="vl-snap-line" pathLength={1} x1={(g.a + g.b) / 2} y1={g.pos} x2={g.b} y2={g.pos} /></g>
      )}
      {hint.gaps.map((g, i) => {
        const label = String(Math.round(g.size));
        const [x1, y1, x2, y2] = g.axis === "x"
          ? [g.from, g.at, g.from + g.size, g.at]
          : [g.at, g.from, g.at, g.from + g.size];
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const lw = (label.length * 6 + 8) / z, lh = 14 / z;
        return (
          <g key={`s${i}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} />
            {g.axis === "x" ? (
              <>
                <line x1={x1} y1={y1 - tick} x2={x1} y2={y1 + tick} />
                <line x1={x2} y1={y2 - tick} x2={x2} y2={y2 + tick} />
              </>
            ) : (
              <>
                <line x1={x1 - tick} y1={y1} x2={x1 + tick} y2={y1} />
                <line x1={x2 - tick} y1={y2} x2={x2 + tick} y2={y2} />
              </>
            )}
            <rect x={mx - lw / 2} y={my - lh / 2} width={lw} height={lh} rx={3 / z} fill={color} stroke="none" />
            <text x={mx} y={my} fill="#fff" stroke="none" fontSize={10 / z}
              fontFamily="system-ui, sans-serif" textAnchor="middle" dominantBaseline="central">
              {label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export default memo(SmartHintLayerInner);
