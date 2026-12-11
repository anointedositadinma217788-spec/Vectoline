// gestures.ts — pure touch-gesture arithmetic for the canvas (no DOM): pinch
// zoom/pan steps, long-press thresholds, and the tap counter that replaces
// MouseEvent.detail (pointer events report detail = 0). CanvasViewport feeds
// it pointer positions; bench/check-mobile.ts pins the maths.

export interface Pt {
  x: number;
  y: number;
}

/** Long-press: a touch held this long without travelling more than the slop. */
export const LONG_PRESS_MS = 450;
export const LONG_PRESS_SLOP = 8;
/** A tap: released within TAP_MAX_MS, moved less than TAP_SLOP screen px. */
export const TAP_MAX_MS = 500;
export const TAP_SLOP = 10;
/** Successive taps count as a multi-tap inside this window and radius. */
export const MULTI_TAP_MS = 350;
export const MULTI_TAP_SLOP = 24;

export interface PinchStep {
  /** zoom factor to apply around (cx, cy) AFTER panning by (dx, dy) */
  k: number;
  /** new midpoint in the same coordinate space as the inputs */
  cx: number;
  cy: number;
  /** midpoint travel since the previous step */
  dx: number;
  dy: number;
}

/**
 * One pinch update from the previous and current positions of two pointers.
 * Apply as `panBy(dx, dy)` then `zoomAt(cx, cy, k)`: the world point that was
 * under the old midpoint ends up under the new midpoint, scaled by k.
 */
export function pinchStep(a0: Pt, b0: Pt, a1: Pt, b1: Pt): PinchStep {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  // fingers (almost) on top of each other: no meaningful scale, pan only
  const k = d0 < 1 || d1 < 1 ? 1 : d1 / d0;
  return { k, cx: m1.x, cy: m1.y, dx: m1.x - m0.x, dy: m1.y - m0.y };
}

/** True once a press has travelled further than `slop` from where it began. */
export function pressMoved(sx: number, sy: number, x: number, y: number, slop = LONG_PRESS_SLOP): boolean {
  return Math.hypot(x - sx, y - sy) > slop;
}

/** True when a press that lasted `ms` and travelled `dist` px counts as a tap. */
export function isTap(dist: number, ms: number): boolean {
  return dist < TAP_SLOP && ms < TAP_MAX_MS;
}

/**
 * Counts successive presses the way browsers compute MouseEvent.detail:
 * a press within MULTI_TAP_MS and MULTI_TAP_SLOP of the previous one raises
 * the count (1 → 2 → 3…); anything else restarts at 1.
 */
export class TapCounter {
  private last: { x: number; y: number; t: number; n: number } | null = null;
  private readonly windowMs: number;
  private readonly slop: number;
  constructor(windowMs = MULTI_TAP_MS, slop = MULTI_TAP_SLOP) {
    this.windowMs = windowMs;
    this.slop = slop;
  }
  /** Register a press at (x, y) at time t (ms) and return its click count. */
  tap(x: number, y: number, t: number): number {
    const l = this.last;
    const n = l && t - l.t <= this.windowMs && Math.hypot(x - l.x, y - l.y) <= this.slop ? l.n + 1 : 1;
    this.last = { x, y, t, n };
    return n;
  }
  reset() {
    this.last = null;
  }
}

/** True while a pinch or a long-press owns the fingers: drags that run
 *  outside the viewport's refs (canvas/handles.tsx) stop following then. */
export const touchBusy = { current: false };

/** Mouse clicks: the OS double-click window (Windows default 500 ms) and a
 *  tight radius, like MouseEvent.detail. Touch taps use the defaults above. */
export const MOUSE_MULTI_CLICK_MS = 500;
export const MOUSE_MULTI_CLICK_SLOP = 4;
