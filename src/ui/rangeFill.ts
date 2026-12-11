import type { CSSProperties } from "react";

/** Inline `--fill` for a range input: how far the filled (spectrum) part of
 *  the track reaches (prismlab.css draws it). Bipolar ranges (min < 0 < max)
 *  fill from the centre zero instead of the left edge. */
export function rangeFill(value: number, min: number, max: number): CSSProperties {
  const span = max - min || 1;
  const at = Math.min(100, Math.max(0, ((value - min) / span) * 100));
  if (min < 0 && max > 0) {
    const zero = ((0 - min) / span) * 100;
    return { "--fill-from": `${Math.min(zero, at)}%`, "--fill": `${Math.max(zero, at)}%` } as CSSProperties;
  }
  return { "--fill": `${at}%` } as CSSProperties;
}
