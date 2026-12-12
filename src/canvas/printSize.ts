// printSize.ts — physical page sizes (tasks/plan-2026-12-12-print-sizes.md).
//
// A page is drawn in CSS px; what comes off the printer is inches. The bridge:
//   - 96 px = 1 in (the CSS standard, and what PDF export always assumed), so
//     A4 is 794 × 1123 px and prints at exactly 210 × 297 mm;
//   - a page can carry `print: { w, h, unit }` — the size the person asked for
//     in in / ft / cm. Big prints (a 5 × 5 ft flex is 5760 px at 96 px/in) are
//     designed at a reduced scale so the canvas stays ≤ 4800 px, and exported
//     back at full size (PDF page size, raster dpi).
// Pure: no DOM, unit-tested in tests/printSize.test.ts.

export type PrintUnit = "in" | "ft" | "cm";
export type SizeUnit = PrintUnit | "px";
export interface PrintSize { w: number; h: number; unit: PrintUnit }

export const PX_PER_IN = 96;
/** canvas limits (persist.ts isValidDoc + the AI sandbox agree on these) */
export const MAX_CANVAS_PX = 4800;
export const MIN_CANVAS_PX = 72;
/** physical limits a print size may ask for */
export const MIN_PRINT_IN = 1;
export const MAX_PRINT_IN = 1200; // 100 ft
export const MAX_RATIO = 40;

const IN_PER: Record<PrintUnit, number> = { in: 1, ft: 12, cm: 1 / 2.54 };
export const UNIT_LABEL: Record<SizeUnit, string> = { in: "in", ft: "ft", cm: "cm", px: "px" };

export const toInches = (v: number, unit: PrintUnit): number => v * IN_PER[unit];
export const fromInches = (inches: number, unit: PrintUnit): number => inches / IN_PER[unit];

/** 5 → "5", 8.2677 → "8.27", 0.5 → "0.5" */
export function fmtNum(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return String(r);
}

export const isPrintUnit = (u: unknown): u is PrintUnit => u === "in" || u === "ft" || u === "cm";

/** "5 × 5 ft" */
export const describePrint = (p: PrintSize): string => `${fmtNum(p.w)} × ${fmtNum(p.h)} ${p.unit}`;

/** Why a physical size can't be used, or null. */
export function printSizeError(w: number, h: number, unit: PrintUnit): string | null {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return "enter a width and a height";
  const wi = toInches(w, unit), hi = toInches(h, unit);
  if (Math.min(wi, hi) < MIN_PRINT_IN) return `the smallest side is ${unit === "cm" ? "2.54 cm" : "1 in"}`;
  if (Math.max(wi, hi) > MAX_PRINT_IN) return "the largest side is 100 ft";
  if (Math.max(wi, hi) / Math.min(wi, hi) > MAX_RATIO) return `too long and thin (max ${MAX_RATIO}:1)`;
  return null;
}

/** Why a pixel size can't be used, or null. */
export function pxSizeError(w: number, h: number): string | null {
  if (!Number.isFinite(w) || !Number.isFinite(h)) return "enter a width and a height";
  if (Math.min(w, h) < MIN_CANVAS_PX || Math.max(w, h) > MAX_CANVAS_PX) return `canvas size must be ${MIN_CANVAS_PX}–${MAX_CANVAS_PX} px`;
  return null;
}

/**
 * The canvas for a physical size: 96 px/in when it fits, else scaled down so
 * the long side is 4800 px (and up so the short side is ≥ 72 px). `scale` is
 * canvas px per inch / 96 (1 = true size; 0.83 = a 5 × 5 ft flex).
 */
export function canvasFor(wIn: number, hIn: number): { w: number; h: number; scale: number } {
  let s = Math.min(1, MAX_CANVAS_PX / (Math.max(wIn, hIn) * PX_PER_IN));
  s = Math.max(s, MIN_CANVAS_PX / (Math.min(wIn, hIn) * PX_PER_IN));
  const w = Math.min(MAX_CANVAS_PX, Math.max(MIN_CANVAS_PX, Math.round(wIn * PX_PER_IN * s)));
  const h = Math.min(MAX_CANVAS_PX, Math.max(MIN_CANVAS_PX, Math.round(hIn * PX_PER_IN * s)));
  return { w, h, scale: s };
}

/** A page's canvas + print record for a physical size in a unit. */
export function pageForPrint(w: number, h: number, unit: PrintUnit): { w: number; h: number; print: PrintSize } {
  const c = canvasFor(toInches(w, unit), toInches(h, unit));
  return { w: c.w, h: c.h, print: { w, h, unit } };
}

interface PageLike { w: number; h: number; print?: unknown }

/** The page's `print`, if it is well-formed and matches the canvas shape. */
export function validPrint(page: PageLike): PrintSize | null {
  const p = page.print as Partial<PrintSize> | undefined;
  if (!p || typeof p !== "object" || !isPrintUnit(p.unit)) return null;
  if (typeof p.w !== "number" || typeof p.h !== "number" || printSizeError(p.w, p.h, p.unit)) return null;
  // a stale record (canvas resized some other way) is ignored, not trusted
  const a = page.w / page.h, b = p.w / p.h;
  if (Math.abs(a - b) / b > 0.03) return null;
  return { w: p.w, h: p.h, unit: p.unit };
}

/** What the page measures on paper, in inches. */
export function physicalOf(page: PageLike): { w: number; h: number; print: PrintSize | null } {
  const p = validPrint(page);
  if (p) return { w: toInches(p.w, p.unit), h: toInches(p.h, p.unit), print: p };
  return { w: page.w / PX_PER_IN, h: page.h / PX_PER_IN, print: null };
}

/** Canvas px per printed inch (96 = true size). */
export const canvasDpi = (page: PageLike): number => page.w / physicalOf(page).w;

/** "1:1.2" when the canvas is a reduced-scale drawing of the print, else null. */
export function scaleNote(page: PageLike): string | null {
  const d = canvasDpi(page);
  if (d >= PX_PER_IN * 0.98) return null;
  return `1:${fmtNum(PX_PER_IN / d, 1)}`;
}

/** Export dpi a printer expects at this size: banners are seen from afar. */
export function recommendedDpi(wIn: number, hIn: number): number {
  const long = Math.max(wIn, hIn);
  if (long >= 48) return 100; // flex, banners, backdrops
  if (long >= 24) return 150; // posters, roll-ups
  return 300; // paper, cards
}
export const DPI_CHOICES = [72, 100, 150, 300] as const;

/** Every unit at once: "60 × 60 in · 5 × 5 ft · 152.4 × 152.4 cm" */
export function readout(wIn: number, hIn: number): Record<PrintUnit, string> {
  const f = (u: PrintUnit) => `${fmtNum(fromInches(wIn, u), u === "cm" ? 1 : 2)} × ${fmtNum(fromInches(hIn, u), u === "cm" ? 1 : 2)} ${u}`;
  return { in: f("in"), ft: f("ft"), cm: f("cm") };
}

/** Short size label for chips and menus: "5 × 5 ft", "A4 · 8.27 × 11.69 in" style callers add names. */
export function sizeLabel(page: PageLike): string {
  const ph = physicalOf(page);
  if (ph.print) return describePrint(ph.print);
  return `${page.w} × ${page.h} px`;
}

/** A preset's size line: "8.27 × 11.69 in", "5 × 5 ft", "1080 × 1080 px". */
export function presetDim(p: { w: number; h: number; print?: PrintSize }): string {
  if (!p.print) return `${p.w} × ${p.h} px`;
  if (p.print.unit === "ft") return describePrint(p.print);
  const wi = toInches(p.print.w, p.print.unit), hi = toInches(p.print.h, p.print.unit);
  return `${fmtNum(wi)} × ${fmtNum(hi)} in`;
}

/** PDF page size in points for the physical size. PDF pages stop at 200 in
 *  (14400 pt): larger prints export at 1:N and say so. */
export function pdfPageSize(page: PageLike): { pw: number; ph: number; reduceBy: number } {
  const ph = physicalOf(page);
  const pw = ph.w * 72, pH = ph.h * 72;
  const reduceBy = Math.max(1, Math.ceil(Math.max(pw, pH) / 14400));
  return { pw: pw / reduceBy, ph: pH / reduceBy, reduceBy };
}

/** Raster scale (output px per canvas px) that gives `dpi` at print size. */
export const scaleForDpi = (page: PageLike, dpi: number): number => (physicalOf(page).w * dpi) / page.w;

// ------------------------------------------------------------ dpi in files
// Without it a 6000 px PNG opens in a printer's software as 83 in (72 dpi).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG with a pHYs chunk (pixels per metre) right after IHDR. */
export function withPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || sig.some((b, i) => png[i] !== b)) return png;
  // drop an existing pHYs so there is exactly one
  const chunks: Uint8Array[] = [png.subarray(0, 8)];
  let at = 8;
  let ihdrEnd = -1;
  while (at + 8 <= png.length) {
    const len = new DataView(png.buffer, png.byteOffset + at, 4).getUint32(0);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const end = at + 12 + len;
    if (end > png.length) return png;
    if (type !== "pHYs") chunks.push(png.subarray(at, end));
    if (type === "IHDR") ihdrEnd = chunks.length;
    at = end;
  }
  if (ihdrEnd < 0) return png;
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  chunks.splice(ihdrEnd, 0, chunk);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** JPEG whose JFIF header says `dpi` (browsers write density 1:1, no unit). */
export function withJpegDpi(jpg: Uint8Array, dpi: number): Uint8Array {
  const isJfif = jpg.length > 18 && jpg[0] === 0xff && jpg[1] === 0xd8 && jpg[2] === 0xff && jpg[3] === 0xe0
    && jpg[6] === 0x4a && jpg[7] === 0x46 && jpg[8] === 0x49 && jpg[9] === 0x46 && jpg[10] === 0;
  if (!isJfif) return jpg;
  const out = jpg.slice();
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  out[13] = 1; // dots per inch
  out[14] = d >> 8; out[15] = d & 0xff;
  out[16] = d >> 8; out[17] = d & 0xff;
  return out;
}
