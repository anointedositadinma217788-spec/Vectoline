// The page's own paint (Canva-style page background): a background colour and
// an optional border drawn just inside the page edge. Unset = the classic
// white page with no border, so old documents and templates look the same.
// Shared by the canvas, every export, the eyedropper and the AI's view.

export const PAGE_FILL = "#ffffff";
export const MAX_PAGE_BORDER = 200;

export interface PagePaint {
  /** background, #rrggbb (unset = white) */
  fill?: string;
  /** border colour, #rrggbb (unset = no border) */
  stroke?: string;
  /** border width in page units (0 / unset = no border) */
  strokeWidth?: number;
}

const HEX = /^#[0-9a-f]{6}$/;

/** #rgb / #rrggbb (any case) → #rrggbb, else null. */
export function hex6(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, "#$1$1$2$2$3$3");
  return HEX.test(s) ? s : null;
}

/** The background colour to draw. */
export function pageFill(p: PagePaint): string {
  return hex6(p.fill) ?? PAGE_FILL;
}

/** The border to draw, or null for none. */
export function pageBorder(p: PagePaint): { color: string; width: number } | null {
  const color = hex6(p.stroke);
  const width = typeof p.strokeWidth === "number" && Number.isFinite(p.strokeWidth) ? Math.min(MAX_PAGE_BORDER, Math.max(0, p.strokeWidth)) : 0;
  return color && width > 0 ? { color, width } : null;
}

/** Load-time cleaning: bad values drop to unset (never reject the document). */
export function cleanPagePaint(p: PagePaint): PagePaint {
  const fill = hex6(p.fill);
  const stroke = hex6(p.stroke);
  const w = typeof p.strokeWidth === "number" && Number.isFinite(p.strokeWidth) ? Math.min(MAX_PAGE_BORDER, Math.max(0, Math.round(p.strokeWidth * 10) / 10)) : 0;
  return {
    ...(fill && fill !== PAGE_FILL ? { fill } : {}),
    ...(stroke ? { stroke } : {}),
    ...(stroke && w > 0 ? { strokeWidth: w } : {}),
  };
}

/** The page background, in the page's own 0..w × 0..h space. */
export function pageBgSvg(p: PagePaint & { w: number; h: number }): string {
  return `<rect x="0" y="0" width="${p.w}" height="${p.h}" fill="${pageFill(p)}"/>`;
}

/** The border inset by half its width (a clip at the page edge cuts none of
 *  it), with its rect in the page's 0..w × 0..h space. It is a frame: drawn
 *  ABOVE the objects, so a full-page photo never hides it. */
export function pageBorderRect(p: PagePaint & { w: number; h: number }): { x: number; y: number; w: number; h: number; sw: number; color: string } | null {
  const b = pageBorder(p);
  if (!b) return null;
  const sw = Math.min(b.width, p.w / 2, p.h / 2);
  return { x: sw / 2, y: sw / 2, w: Math.max(0, p.w - sw), h: Math.max(0, p.h - sw), sw, color: b.color };
}

export function pageBorderSvg(p: PagePaint & { w: number; h: number }): string {
  const r = pageBorderRect(p);
  return r ? `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="none" stroke="${r.color}" stroke-width="${r.sw}"/>` : "";
}
