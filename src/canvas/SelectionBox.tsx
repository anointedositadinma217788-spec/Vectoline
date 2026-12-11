import { memo } from "react";
import type { Box } from "../canvas/types";
import { SEL, HANDLE } from "./selColor";
import { CURSOR, resizeCursor } from "./cursors";

export type ScaleHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export type RotateHandle = "r-nw" | "r-ne" | "r-se" | "r-sw";

interface Props {
  box: Box;
  /** single rotated object: box is its local frame, drawn rotated about its centre */
  rotation?: number;
  zoom: number;
  rotateMode: boolean;
  pivot: { x: number; y: number };
  /** screen-px hit target around each handle (8 = the drawn size; touch uses more) */
  hit?: number;
  onScaleDown: (e: React.MouseEvent, h: ScaleHandle) => void;
  onRotateDown: (e: React.MouseEvent) => void;
  onPivotDown: (e: React.MouseEvent) => void;
  /** the handle being dragged (pressed look; its opposite shows as the anchor) */
  active?: ScaleHandle | "rotate" | null;
  /** touch: bigger offsets for the rotate handle and grip */
  coarse?: boolean;
  /** small selections: a move grip below the box keeps the object draggable */
  onGripDown?: (e: React.MouseEvent) => void;
  /** a single text box: only left/right side handles (they re-wrap the text) */
  textBox?: boolean;
}

export const SCALE_CURSORS: Record<ScaleHandle, string> = {
  nw: "nwse-resize", se: "nwse-resize",
  ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize",
  e: "ew-resize", w: "ew-resize",
};

const HANDLE_ANGLE: Record<ScaleHandle, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };

/** Resize cursor for a handle on a frame rotated by `rotation` degrees:
 *  a two-headed arrow at the handle's true angle (cursors.ts). */
export function scaleCursor(h: ScaleHandle, rotation = 0): string {
  return resizeCursor(HANDLE_ANGLE[h] + (Number.isFinite(rotation) ? rotation : 0));
}

function scaleXY(box: Box, h: ScaleHandle): { x: number; y: number } {
  const cx = box.x + box.w / 2;
  switch (h) {
    case "nw": return { x: box.x, y: box.y };
    case "n": return { x: cx, y: box.y };
    case "ne": return { x: box.x + box.w, y: box.y };
    case "e": return { x: box.x + box.w, y: box.y + box.h / 2 };
    case "se": return { x: box.x + box.w, y: box.y + box.h };
    case "s": return { x: cx, y: box.y + box.h };
    case "sw": return { x: box.x, y: box.y + box.h };
    case "w": return { x: box.x, y: box.y + box.h / 2 };
  }
}

function rotateXY(box: Box, h: RotateHandle, off: number): { x: number; y: number } {
  switch (h) {
    case "r-nw": return { x: box.x - off, y: box.y - off };
    case "r-ne": return { x: box.x + box.w + off, y: box.y - off };
    case "r-se": return { x: box.x + box.w + off, y: box.y + box.h + off };
    case "r-sw": return { x: box.x - off, y: box.y + box.h + off };
  }
}

const SCALE_HANDLES: ScaleHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const ROTATE_HANDLES: RotateHandle[] = ["r-nw", "r-ne", "r-se", "r-sw"];
const ROTATE_CURSOR = CURSOR.rotate;
const OPPOSITE: Record<ScaleHandle, ScaleHandle> = { nw: "se", n: "s", ne: "sw", e: "w", se: "nw", s: "n", sw: "ne", w: "e" };

// lucide "rotate-cw" and "move" glyphs (24-unit icons), drawn at 12 px
const ROTATE_GLYPH = ["M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8", "M21 3v5h-5"];
const MOVE_GLYPH = ["M12 2v20", "M2 12h20", "m15 19-3 3-3-3", "m19 9 3 3-3 3", "m9 5 3-3 3 3", "m5 15-3-3 3-3"];

function Glyph({ d, x, y, zoom }: { d: string[]; x: number; y: number; zoom: number }) {
  const k = 0.5 / zoom; // 24 → 12 screen px
  return (
    <g transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} fill="none" stroke={SEL} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
      {d.map((p) => <path key={p} d={p} />)}
    </g>
  );
}

function SelectionBoxInner({ box, rotation, zoom, rotateMode, pivot, hit = 8, active = null, coarse = false, onScaleDown, onRotateDown, onPivotDown, onGripDown, textBox = false }: Props) {
  const z = zoom;
  // invisible hit pad (touch: up to 28 px), never more than a third of the
  // box on screen: on small objects the pads used to cover the whole body,
  // so a drag always resized instead of moving
  const screenMin = Math.min(box.w, box.h) * z;
  const hs = Math.max(10, Math.min(hit, screenMin / 3)) / z;
  const small = screenMin < 24; // handles step outside; a move grip appears below
  const out = small ? 6 / z : 0;
  const rot = rotation || 0;
  const frame = rot ? `rotate(${rot} ${box.x + box.w / 2} ${box.y + box.h / 2})` : undefined;
  const cr = 5.5 / z; // corner circle radius (11 px)
  const pillL = 16 / z, pillT = 5 / z; // side pill: 16 × 5 px
  const showSide = (h: ScaleHandle) => (h === "n" || h === "s" ? !textBox && box.w * z >= 40 : box.h * z >= 24);
  const anchor = active && active !== "rotate" ? OPPOSITE[active] : null;
  const cx = box.x + box.w / 2;
  const below = box.y + box.h;
  const gripY = below + (coarse ? 26 : 20) / z;
  const rotY = below + (small ? (coarse ? 60 : 46) : coarse ? 34 : 26) / z;
  return (
    <g pointerEvents="none" transform={frame} className="vl-selbox">
      <rect
        x={box.x} y={box.y} width={Math.max(0.5, box.w)} height={Math.max(0.5, box.h)}
        fill="none" stroke={SEL} strokeWidth={1.5 / z}
      />
      {!rotateMode && (
        <>
          {/* rotate handle: always there, under the selection (Canva) */}
          <line x1={cx} y1={below} x2={cx} y2={rotY - 9 / z} stroke={SEL} strokeWidth={1 / z} opacity={0.5} className="vl-h-stem" />
          <g className="vl-hg" data-active={active === "rotate" ? "" : undefined}>
            <circle cx={cx} cy={rotY} r={Math.max(hs / 2, 14 / z)} fill="transparent" pointerEvents="all" style={{ cursor: ROTATE_CURSOR }} onPointerDown={(e) => onRotateDown(e)} data-handle="rotate" />
            <circle className="vl-h vl-h-shadow" cx={cx} cy={rotY + 1 / z} r={10 / z} fill="#000" opacity={0.16} />
            <circle className="vl-h" cx={cx} cy={rotY} r={9.5 / z} fill={HANDLE} stroke={SEL} strokeWidth={1.5 / z} />
            <Glyph d={ROTATE_GLYPH} x={cx} y={rotY} zoom={z} />
          </g>
          {small && onGripDown && (
            <g className="vl-hg">
              <circle cx={cx} cy={gripY} r={Math.max(hs / 2, 12 / z)} fill="transparent" pointerEvents="all" style={{ cursor: CURSOR.moveObject }} onPointerDown={onGripDown} data-handle="grip" />
              <circle className="vl-h" cx={cx} cy={gripY} r={8.5 / z} fill={HANDLE} stroke={SEL} strokeWidth={1.5 / z} />
              <Glyph d={MOVE_GLYPH} x={cx} y={gripY} zoom={z} />
            </g>
          )}
          {SCALE_HANDLES.map((h) => {
            const corner = h.length === 2;
            if (!corner && !showSide(h)) return null;
            const p0 = scaleXY(box, h);
            const p = corner ? { x: p0.x + (h.includes("e") ? out : -out), y: p0.y + (h.includes("s") ? out : -out) } : p0;
            const horizontal = h === "n" || h === "s";
            return (
              <g key={h} className={`vl-hg${h === anchor ? " anchor" : ""}`} data-active={active === h ? "" : undefined}>
                <rect
                  x={p.x - hs / 2} y={p.y - hs / 2} width={hs} height={hs}
                  fill="transparent" pointerEvents="all"
                  style={{ cursor: scaleCursor(h, rot) }}
                  onPointerDown={(e) => onScaleDown(e, h)}
                  data-handle={h}
                />
                {h === anchor && <circle cx={p.x} cy={p.y} r={10 / z} fill="none" stroke={SEL} strokeWidth={1 / z} opacity={0.35} />}
                {corner ? (
                  <>
                    <circle className="vl-h vl-h-shadow" cx={p.x} cy={p.y + 1 / z} r={cr + 0.8 / z} fill="#000" opacity={0.16} />
                    <circle className="vl-h" cx={p.x} cy={p.y} r={cr} fill={HANDLE} stroke={SEL} strokeWidth={1.5 / z} />
                  </>
                ) : (
                  <rect
                    className="vl-h"
                    x={p.x - (horizontal ? pillL : pillT) / 2} y={p.y - (horizontal ? pillT : pillL) / 2}
                    width={horizontal ? pillL : pillT} height={horizontal ? pillT : pillL} rx={pillT / 2}
                    fill={HANDLE} stroke={SEL} strokeWidth={1.5 / z}
                  />
                )}
              </g>
            );
          })}
        </>
      )}
      {rotateMode && (
        <>
          <line x1={pivot.x - 7 / z} y1={pivot.y} x2={pivot.x + 7 / z} y2={pivot.y} stroke={SEL} strokeWidth={1 / z} />
          <line x1={pivot.x} y1={pivot.y - 7 / z} x2={pivot.x} y2={pivot.y + 7 / z} stroke={SEL} strokeWidth={1 / z} />
          <circle cx={pivot.x} cy={pivot.y} r={Math.max(hs / 2, 8 / z)} fill="transparent" pointerEvents="all" style={{ cursor: CURSOR.pivot }} onPointerDown={onPivotDown} />
          <circle cx={pivot.x} cy={pivot.y} r={5 / z} fill="none" stroke={SEL} strokeWidth={1 / z} />
          {ROTATE_HANDLES.map((h) => {
            const p = rotateXY(box, h, 22 / z);
            return (
              <g key={h} className="vl-hg">
                <circle cx={p.x} cy={p.y} r={Math.max(hs / 2, 8 / z)} fill="transparent" pointerEvents="all" style={{ cursor: ROTATE_CURSOR }} onPointerDown={(e) => onRotateDown(e)} data-handle="rotate" />
                <circle className="vl-h" cx={p.x} cy={p.y} r={cr} fill={HANDLE} stroke={SEL} strokeWidth={1.5 / z} />
              </g>
            );
          })}
        </>
      )}
    </g>
  );
}

// no custom comparator: onScaleDown/onRotateDown close over live selection,
// so same-bbox/different-membership selections must never reuse a stale render
export default memo(SelectionBoxInner);
