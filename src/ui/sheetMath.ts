// sheetMath.ts — pure arithmetic for the bottom sheet (ui/Sheet.tsx):
// where a grip drag snaps to, and how far the soft keyboard pushes the
// sheet up. No DOM, so bench/check-mobile.ts can pin it.

export type SheetSize = "half" | "full";
export type SheetSnap = SheetSize | "closed";

/** A grip tap (no travel) toggles half ↔ full. */
export const SHEET_TAP_SLOP = 8;

/**
 * Next snap after releasing the grip. `dy` is the drag travel in px
 * (positive = down), `h` the sheet's current height.
 *  - a tap toggles half ↔ full
 *  - a pull up past 20 % expands to full
 *  - a pull down past 30 % collapses full → half, or closes a half sheet
 */
export function sheetSnap(current: SheetSize, dy: number, h: number): SheetSnap {
  if (Math.abs(dy) <= SHEET_TAP_SLOP) return current === "half" ? "full" : "half";
  if (dy < 0) return dy < -h * 0.2 ? "full" : current;
  if (dy > h * 0.3) return current === "full" ? "half" : "closed";
  return current;
}

/**
 * Bottom inset (px) that keeps a bottom-anchored element above the soft
 * keyboard: the layout viewport height minus the visual viewport's bottom
 * edge. 0 when no keyboard (or when the browser resized the layout itself).
 */
export function keyboardInset(innerHeight: number, vvHeight: number, vvOffsetTop: number): number {
  return Math.max(0, Math.round(innerHeight - (vvHeight + vvOffsetTop)));
}
