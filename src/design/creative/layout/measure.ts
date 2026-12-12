// ============================================================================
// layout/measure.ts — content blocks and their REAL measured sizes (PDF §05:
// "measured headline line breaks"). A block is one role of the blueprint set
// in a treatment; measure() asks the kit (real font metrics), draw() places it.
// ============================================================================
import type { Accent, IconName, Kit } from "../../../canvas/templates/kit/index";
import type { VecObject } from "../../../canvas/types";
import type { Role } from "../blueprint/schema";

export type Align = "left" | "center";

export interface Block {
  role: Role | "rule" | "kicker";
  kind: "text" | "pill" | "list" | "rule";
  text: string;
  items?: string[];
  icons?: (IconName | null)[];
  size: number;
  /** never shrink below (gate min size + legibility) */
  min: number;
  font: string;
  weight: number;
  color: string;
  upper?: boolean;
  tracking?: number;
  /** pill fill / rule colour */
  bg?: string;
  accent?: Accent;
  /** headline: balance the line lengths */
  balance?: boolean;
  /** space above this block, px */
  gap: number;
  /** "head" sits at the top of a column, "foot" at the bottom (spread layouts) */
  group: "head" | "foot";
  /** may be dropped when space runs out (never facts) */
  optional?: boolean;
  /** must set on a single line (a stacked headline's punch) */
  oneLine?: boolean;
  /** largest share of the column height this block may take */
  maxFrac?: number;
}

const textOpts = (b: Block, width?: number, align?: Align) => ({
  size: b.size, font: b.font, weight: b.weight, color: b.color,
  ...(width ? { width } : {}), ...(align && align !== "left" ? { align } : {}),
  ...(b.upper ? { upper: true } : {}), ...(b.tracking ? { tracking: b.tracking } : {}),
  ...(b.accent ? { accent: b.accent } : {}),
});

/** the text of a list block on one line ("a · b · c") */
const joined = (b: Block) => (b.items ?? []).join("  ·  ");

/** list rows when the column is wide enough for icons + text, else one wrapped line */
const asRows = (b: Block, align: Align) => align === "left" && (b.items?.length ?? 0) > 0 && (b.items?.length ?? 0) <= 6;

export function measureBlock(k: Kit, b: Block, width: number, align: Align): { h: number; w: number; lines: number } {
  if (b.kind === "rule") return { h: Math.max(1, b.size), w: width, lines: 0 };
  if (b.kind === "pill") {
    const m = k.measure(b.text, textOpts(b, undefined));
    const padY = b.size * 0.62, padX = b.size * 1.1;
    if (m.w + padX * 2 > width) {
      const wrapped = k.measure(b.text, textOpts(b, width - padX * 2, "center"));
      return { h: wrapped.h + padY * 2, w: width, lines: wrapped.lines };
    }
    return { h: m.h + padY * 2, w: m.w + padX * 2, lines: m.lines };
  }
  if (b.kind === "list") {
    if (!asRows(b, align)) return k.measure(joined(b), textOpts(b, width, align));
    const iconW = b.icons?.some(Boolean) ? b.size * 1.6 : 0;
    let h = 0, w = 0, lines = 0;
    for (const it of b.items ?? []) {
      const m = k.measure(it, textOpts(b, width - iconW));
      h += m.h + b.size * 0.45;
      w = Math.max(w, m.w + iconW);
      lines += m.lines;
    }
    return { h: Math.max(0, h - b.size * 0.45), w, lines };
  }
  return k.measure(b.text, textOpts(b, width, align));
}

/** the narrowest column that keeps the same line count (balanced rag) */
export function balancedWidth(k: Kit, b: Block, width: number, align: Align): number {
  const base = k.measure(b.text, textOpts(b, width, align));
  if (base.lines < 2) return width;
  let lo = width * 0.55, hi = width;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    const m = k.measure(b.text, textOpts(b, mid, align));
    if (m.lines === base.lines && m.w <= mid + 1) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi + 2);
}

/** widest single word at this size (a word may never break) */
export function longestWord(k: Kit, b: Block): number {
  const words = (b.upper ? b.text.toUpperCase() : b.text).split(/\s+/).filter(Boolean);
  let w = 0;
  for (const word of words) w = Math.max(w, k.measure(word, textOpts(b)).w);
  return w;
}

export function drawBlock(k: Kit, b: Block, x: number, y: number, width: number, align: Align): VecObject[] {
  const name = b.role;
  if (b.kind === "rule") {
    const rw = Math.min(width, Math.max(b.size * 24, width * 0.18));
    return [k.rect(align === "center" ? x + (width - rw) / 2 : x, y, rw, Math.max(1, b.size), b.bg ?? b.color, { name: "accent rule" })];
  }
  if (b.kind === "pill") {
    const m = measureBlock(k, b, width, align);
    // too long for a button: set it as accent text instead (same height budget)
    if (m.w >= width) return [k.text(b.text, x, y + b.size * 0.62, { ...textOpts(b, width, align), color: b.bg ?? b.color, name })];
    const p = k.pill(b.text, align === "center" ? x + width / 2 : x, y, {
      ...textOpts(b), bg: b.bg, ...(align === "center" ? { anchor: "center" as const } : {}),
    });
    return [p.box, p.label];
  }
  if (b.kind === "list") {
    if (!asRows(b, align)) return [k.text(joined(b), x, y, { ...textOpts(b, width, align), name })];
    const out: VecObject[] = [];
    const hasIcons = b.icons?.some(Boolean);
    const iconW = hasIcons ? b.size * 1.6 : 0;
    let cy = y;
    (b.items ?? []).forEach((it, i) => {
      const ic = b.icons?.[i];
      if (ic) out.push(k.icon(ic, x, cy + b.size * 0.12, b.size * 1.05, b.bg ?? b.color, { name: `${name} icon` }));
      else if (hasIcons) out.push(k.circle(x + b.size * 0.45, cy + b.size * 0.62, b.size * 0.2, b.bg ?? b.color, { name: `${name} bullet` }));
      const t = k.text(it, x + iconW, cy, { ...textOpts(b, width - iconW), name: `${name} ${i + 1}` });
      out.push(t);
      cy += t.h + b.size * 0.45;
    });
    return out;
  }
  let w = width, xx = x;
  if (b.balance) {
    w = balancedWidth(k, b, width, align);
    if (align === "center") xx = x + (width - w) / 2;
  }
  return [k.text(b.text, xx, y, { ...textOpts(b, w, align), name })];
}
