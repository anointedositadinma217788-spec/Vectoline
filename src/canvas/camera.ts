// camera.ts — pure camera maths for the viewport (tasks/plan-2026-11-02-feel.md,
// FX.14 / F5): framing a box, and telling a trackpad scroll from a mouse wheel.

/**
 * Camera that frames `box` (world units) in a view of vw × vh px with `pad`
 * px of margin, zoom capped at `maxZoom`. The camera maps world → screen as
 * screen = world × zoom + (x, y).
 */
export function cameraToFit(box: { x: number; y: number; w: number; h: number }, vw: number, vh: number, pad = 48, maxZoom = 8) {
  const w = Math.max(1, box.w), h = Math.max(1, box.h);
  const zoom = Math.min(maxZoom, Math.max(0.1, Math.min((vw - pad * 2) / w, (vh - pad * 2) / h)));
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  return { zoom, x: vw / 2 - cx * zoom, y: vh / 2 - cy * zoom };
}

export type WheelPref = "auto" | "zoom" | "pan";

/**
 * What a wheel event means. Ctrl/⌘ + wheel (incl. trackpad pinch) always zooms.
 * "auto": trackpads — pixel deltas with a horizontal part or small/fractional
 * steps — pan; mouse wheels (line mode or big integer notches) zoom.
 */
export function wheelIntent(e: { ctrlKey: boolean; metaKey?: boolean; deltaMode: number; deltaX: number; deltaY: number }, pref: WheelPref = "auto"): "zoom" | "pan" {
  if (e.ctrlKey || e.metaKey) return "zoom";
  if (pref === "zoom") return "zoom";
  if (pref === "pan") return "pan";
  if (e.deltaMode !== 0) return "zoom";
  const trackpad = e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 40;
  return trackpad ? "pan" : "zoom";
}

/** Zoom per mouse-wheel detent (with or without Ctrl): a calm 12 %. */
export const ZOOM_NOTCH = 1.12;
/** Most a burst of wheel events may queue up before the glide catches up. */
export const MAX_QUEUED_ZOOM = 3;

/**
 * Zoom factor (>1 = in) for one wheel event. A mouse detent — line/page
 * mode, or a big whole-pixel step (100, 120, 125 × display scale…) — is one
 * fixed ZOOM_NOTCH step whatever the OS reports, so Ctrl+wheel no longer
 * jumps ~2.7× a click. Trackpad pinch (Ctrl + small fractional deltas) and
 * free-spin wheels stay proportional, with each event clamped.
 */
export function wheelZoomFactor(e: { ctrlKey: boolean; deltaMode: number; deltaX: number; deltaY: number }): number {
  const dy = e.deltaY;
  if (!dy) return 1;
  const notch = e.deltaMode !== 0 || (Number.isInteger(dy) && Math.abs(dy) >= 40 && e.deltaX === 0);
  if (notch) return Math.pow(ZOOM_NOTCH, -Math.sign(dy));
  const c = Math.max(-30, Math.min(30, dy));
  return Math.exp(-c * (e.ctrlKey ? 0.008 : 0.002));
}

/** Add one wheel step to the zoom still queued, capped both ways. */
export function queueZoom(queued: number, step: number): number {
  return Math.min(MAX_QUEUED_ZOOM, Math.max(1 / MAX_QUEUED_ZOOM, queued * step));
}
