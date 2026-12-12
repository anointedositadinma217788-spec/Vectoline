// ============================================================================
// layout/grammar.ts — the composition grammar (PDF §04). Six families built
// from primitives (split, image band, full-bleed + scrim, layered panel,
// oversized type, diagonal section, modular tiles). A family decides REGIONS
// (photo, panels, columns, decoration); the solver fills columns with the
// blueprint's blocks. Every region is aspect-aware (tall / portrait /
// square / wide). Overlap is explicit: text only ever sits on a scrim, a
// panel or a flat fill the family chose, never on a raw photo.
// ============================================================================
import { softShadow, type FontPair, type Kit, type Palette, type PairId, type PaletteId } from "../../../canvas/templates/kit/index";
import type { VecObject } from "../../../canvas/types";
import type { Blueprint, FamilyId, Motif, Role } from "../blueprint/schema";
import { contrast } from "../knowledge/colors";
import { aspectOf, type Aspect } from "../knowledge/composition";
import { photoIsDark } from "../knowledge/assets";
import { PHOTOS } from "../../../canvas/templates/kit/index";
import { blocksFor, typeUnit, type Ink } from "./constraints";
import { column, drawColumn, solveColumn, type Column, type Solved } from "./solver";
import type { Align } from "./measure";

export interface Genome {
  family: FamilyId;
  variant: number;
  palette: PaletteId | "brand";
  pair: PairId;
  style: string;
  /** headline size multiplier */
  scale: number;
  align: Align;
  /** catalog photo key, or null for no photo */
  photo: string | null;
  motif: Motif | null;
  offer: "pill" | "text" | "badge";
  caps: boolean;
  accentWord: boolean;
  /** image share of the page (split / band families) */
  split: number;
  seed: number;
  /** headline treatment: one block, a small kicker over a huge punch line, or a script kicker */
  headStyle?: "single" | "stack" | "script";
  /** offer as a hero number ("15%" huge, the rest small) when it starts with one */
  heroOffer?: boolean;
  /** clip shape for inset photos */
  frame?: "round" | "arch" | "circle" | "blob" | "pill" | "rect";
  /** an offset colour block behind framed photos (layered depth) */
  layer?: boolean;
  /** a second photo (collage) */
  photo2?: string | null;
}

export interface Rendered {
  columns: Solved[];
  /** the family drew the offer itself (badge) */
  badge: boolean;
  aspect: Aspect;
  /** text sits on a photo through a scrim */
  scrim: boolean;
  decor?: { x: number; y: number; w: number; h: number }[];
}

interface Ctx {
  k: Kit; bp: Blueprint; g: Genome; W: number; H: number; T: number; m: number; pal: Palette; pair: FontPair; aspect: Aspect;
  photoDark: boolean;
  /** the offer went into a badge (columns leave it out) */
  badgeDone?: boolean;
  /** page-space boxes of decoration (must stay clear of text) */
  decor: { x: number; y: number; w: number; h: number }[];
}

const ALL_ROLES: Role[] = ["brand", "eyebrow", "headline", "subhead", "body", "items", "offer", "details", "cta", "contact"];
const HEAD: Role[] = ["brand", "eyebrow", "headline", "subhead", "body"];
const FOOT: Role[] = ["items", "offer", "details", "cta", "contact"];
const only = (roles: Role[]) => ALL_ROLES.filter((r) => !roles.includes(r));

/** ink for text on a flat palette colour */
function inkOn(pal: Palette, bg: string = pal.bg): Ink {
  const pick = (...cs: string[]) => cs.reduce((best, c) => (contrast(c, bg) > contrast(best, bg) ? c : best));
  const ink = contrast(pal.ink, bg) >= 4.5 ? pal.ink : pick(pal.ink, pal.bg, "#ffffff", "#111111");
  const muted = contrast(pal.muted, bg) >= 4.5 ? pal.muted : ink;
  const accent = contrast(pal.accent, bg) >= 3 ? pal.accent : contrast(pal.accent2, bg) >= 3 ? pal.accent2 : ink;
  const onAccent = contrast(pal.onAccent, accent) >= 4.5 ? pal.onAccent : pick(bg, "#ffffff", "#111111");
  return { bg, ink, muted, accent, onAccent };
}

/** ink for text on a dark scrim over a photo */
function inkOnScrim(pal: Palette, scrim: string): Ink {
  const accent = [pal.accent, pal.accent2, "#ffd166"].find((c) => contrast(c, scrim) >= 3.2) ?? "#ffffff";
  return { bg: scrim, ink: "#ffffff", muted: "#e9e7e2", accent, onAccent: contrast("#111111", accent) >= contrast("#ffffff", accent) ? "#111111" : "#ffffff" };
}

function ctxOf(k: Kit, bp: Blueprint, g: Genome): Ctx {
  const p = g.photo ? PHOTOS.find((x) => x.key === g.photo) : undefined;
  return {
    k, bp, g, W: k.w, H: k.h, T: typeUnit(k.w, k.h), m: Math.round(Math.min(k.w, k.h) * 0.075), pal: k.pal, pair: k.pair,
    aspect: aspectOf(k.w, k.h), photoDark: p ? photoIsDark(p) : true, decor: [],
  };
}

function plan(c: Ctx, ink: Ink, roles: Role[], box: Omit<Column, "align"> & { align?: Align }, extra: Partial<Parameters<typeof blocksFor>[1]> = {}) {
  const blocks = blocksFor(c.bp, {
    pair: c.pair, ink, W: c.W, H: c.H, scale: c.g.scale, caps: c.g.caps, accentWord: c.g.accentWord,
    offer: c.badgeDone ? "none" : c.g.offer === "badge" ? "pill" : c.g.offer, skip: only(roles), rule: c.g.motif === "rule",
    headStyle: c.g.headStyle, heroOffer: c.g.heroOffer, ...extra,
  });
  if (!blocks.length) return null;
  return solveColumn(c.k, blocks, { align: c.g.align, ...box });
}

/** height a planned column actually uses */
const used = (s: Solved) => (s.placed.length ? s.placed[s.placed.length - 1].y + s.placed[s.placed.length - 1].h - s.placed[0].y : 0);

function col(c: Ctx, ink: Ink, roles: Role[], box: Omit<Column, "align"> & { align?: Align }, extra: Partial<Parameters<typeof blocksFor>[1]> = {}) {
  const blocks = blocksFor(c.bp, {
    pair: c.pair, ink, W: c.W, H: c.H, scale: c.g.scale, caps: c.g.caps, accentWord: c.g.accentWord,
    offer: c.badgeDone ? "none" : c.g.offer === "badge" ? "pill" : c.g.offer, skip: only(roles), rule: c.g.motif === "rule",
    headStyle: c.g.headStyle, heroOffer: c.g.heroOffer, ...extra,
  });
  if (!blocks.length) return null;
  return column(c.k, blocks, { align: c.g.align, ...box });
}

/** A photo clipped into the genome's frame shape, with an optional offset
 *  colour block behind it (layered depth). Returns the frame. */
function framed(c: Ctx, key: string, x: number, y: number, w: number, h: number, o: { name: string; shape?: NonNullable<Genome["frame"]>; ring?: boolean; rotation?: number } ) {
  const { k, T, pal } = c;
  const shape = o.shape ?? c.g.frame ?? "round";
  if (c.g.layer && !o.rotation) {
    const off = T * 2.2;
    const tone = contrast(pal.accent2, pal.bg) > 1.4 ? pal.accent2 : pal.accent;
    const ox = x + w + off > c.W - T ? -off : off;
    if (shape === "circle") k.ellipse(x + ox, y + off, w, h, tone, { name: "depth block" });
    else if (shape === "arch") k.arch(x + ox, y + off, w, h, tone, { name: "depth block" });
    else if (shape === "blob") k.blob(x + ox + w / 2, y + off + h / 2, Math.min(w, h) / 2, tone, w + h, { name: "depth block" });
    else k.rect(x + ox, y + off, w, h, tone, { rx: shape === "pill" ? Math.min(w, h) / 2 : shape === "rect" ? 0 : T * 1.4, name: "depth block" });
  }
  return k.photo(key, x, y, w, h, {
    shape, rx: T * 1.4, name: o.name, ...(o.rotation ? { rotation: o.rotation } : {}),
    ...(o.ring ? { stroke: pal.bg, strokeWidth: Math.max(3, T * 0.7), shadow: softShadow(k, 1) } : {}),
  });
}

/** offer as a round badge; false when it would not fit legibly */
function badge(c: Ctx, cx: number, cy: number, r: number): boolean {
  const text = c.bp.content.offer;
  if (!text || c.g.offer !== "badge") return false;
  const bg = contrast(c.pal.ink, c.pal.accent2) >= 4.5 ? c.pal.accent2 : c.pal.accent;
  const color = bg === c.pal.accent2 ? c.pal.ink : c.pal.onAccent;
  if (contrast(color, bg) < 4.5) return false;
  const min = Math.max(10, Math.min(c.W, c.H) * 0.026);
  let size = r * 0.36;
  const font = c.pair.display, weight = c.pair.displayWeight;
  for (let i = 0; i < 12; i++) {
    const m = c.k.measure(text, { size, font, weight, color, width: r * 1.6, align: "center" });
    const longest = Math.max(...text.split(/\s+/).map((w) => c.k.measure(w, { size, font, weight, color }).w));
    if (m.h <= r * 1.25 && longest <= r * 1.55) {
      c.k.badge(cx, cy, r, text, { size, bg, color, font, weight });
      c.badgeDone = true;
      return true;
    }
    size *= 0.9;
    if (size < min) return false;
  }
  return false;
}

/** low-key decoration kept to the page edges (never a text backdrop of its own) */
function motif(c: Ctx, corner: "tr" | "tl" | "br" | "bl", onColor = c.pal.bg) {
  const { k, W, H, T, pal } = c;
  const cx = corner.includes("r") ? W : 0, cy = corner.includes("b") ? H : 0;
  const tone = contrast(pal.accent2, onColor) > 1.6 ? pal.accent2 : pal.accent;
  switch (c.g.motif) {
    case "glow": k.glow(cx, cy, Math.min(W, H) * 0.55, pal.accent, 0.45); break;
    case "blob": {
      const bx = cx + (corner.includes("r") ? -T * 6 : T * 6), by = cy + (corner.includes("b") ? -T * 6 : T * 6), br = Math.min(W, H) * 0.3;
      k.blob(bx, by, br, tone, c.g.seed % 97, { opacity: 22 });
      c.decor.push({ x: bx - br, y: by - br, w: br * 2, h: br * 2 });
      break;
    }
    case "rings": {
      const r = Math.min(W, H) * 0.32;
      k.circle(cx, cy, r, "transparent", { stroke: tone, strokeWidth: Math.max(2, T * 0.5), opacity: 55, name: "ring" });
      k.circle(cx, cy, r * 1.35, "transparent", { stroke: tone, strokeWidth: Math.max(1, T * 0.25), opacity: 40, name: "ring" });
      c.decor.push({ x: cx - r * 1.35, y: cy - r * 1.35, w: r * 2.7, h: r * 2.7 });
      break;
    }
    case "dots": {
      const gap = T * 2.6, n = 6;
      const dx = corner.includes("r") ? W - c.m * 0.5 - gap * (n - 1) : c.m * 0.5, dy = corner.includes("b") ? H - c.m * 0.5 - gap * (n - 1) : c.m * 0.5;
      k.dots(dx, dy, n, n, gap, T * 0.35, tone, { opacity: 70 });
      c.decor.push({ x: dx - T, y: dy - T, w: gap * (n - 1) + T * 2, h: gap * (n - 1) + T * 2 });
      break;
    }
    case "stripes": {
      const s = Math.min(W, H) * 0.28, t = s * 0.07;
      let d = "";
      for (let i = 0; i < 4; i++) { const o = i * t * 2.2; d += `M${o} ${s} L${o + t} ${s} L${s} ${o + t} L${s} ${o} Z `; }
      k.path(corner.includes("r") ? W - s : 0, corner.includes("b") ? H - s : 0, s, s, d.trim(), tone, { opacity: 80, name: "stripes" });
      c.decor.push({ x: corner.includes("r") ? W - s : 0, y: corner.includes("b") ? H - s : 0, w: s, h: s });
      break;
    }
    default: break;
  }
}

// ---------- families ----------

function asymmetric(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  k.bg();
  const wide = c.aspect === "wide";
  const imgRight = g.variant % 2 === 1;
  const inset = g.variant >= 2;
  const split = wide ? Math.min(0.55, Math.max(0.4, g.split)) : Math.min(0.48, Math.max(0.38, g.split));
  const iw = Math.round(W * split);
  const ix = imgRight ? W - iw : 0;
  if (g.photo) {
    if (inset) framed(c, g.photo, imgRight ? ix + m * 0.4 : m, m * (g.layer ? 0.8 : 1), iw - m * 1.4 - (g.layer ? T * 2.2 : 0), H - m * 2 - (g.layer ? T * 2.2 : 0), { name: "hero photo", shape: g.frame === "circle" || g.frame === "blob" ? (wide ? "round" : "arch") : g.frame });
    else k.photo(g.photo, ix, 0, iw, H, { name: "hero photo" });
  }
  const tx = imgRight ? m : iw + m * (inset ? 0.6 : 1);
  const tw = W - iw - m * (inset ? 1.6 : 2);
  if (!inset) k.rect(imgRight ? ix - T * 0.9 : iw, 0, T * 0.9, H, pal.accent, { name: "seam" });
  motif(c, imgRight ? "bl" : "tr");
  const r = Math.min(iw, H) * 0.17;
  const hasBadge = badge(c, ix + iw / 2, H - m - r - (inset ? m * 0.3 : 0), r);
  const s = col(c, inkOn(pal), ALL_ROLES, { x: tx, top: m, width: tw, bottom: H - m, justify: H / W > 1.1 ? "spread" : "center" }, { narrow: true, headFrac: 0.48 });
  return { columns: s ? [s] : [], badge: hasBadge, aspect: c.aspect, scrim: false };
}

function editorial(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  k.bg();
  const bottomImg = g.variant === 2;
  const inset = g.variant === 1;
  const bandH = Math.round(H * Math.min(0.52, Math.max(0.36, g.split)));
  const by = bottomImg ? H - bandH : 0;
  if (g.photo) {
    if (inset) framed(c, g.photo, m, m, W - m * 2 - (g.layer ? T * 2.2 : 0), bandH - m - (g.layer ? T * 2.2 : 0), { name: "hero photo", shape: g.frame === "circle" || g.frame === "blob" || g.frame === "arch" ? "round" : g.frame });
    else k.photo(g.photo, 0, by, W, bandH, { name: "hero photo" });
  } else k.rect(0, by, W, bandH, pal.accent, { name: "colour band" });
  const r = Math.min(W, bandH) * 0.16;
  const hasBadge = badge(c, W - m - r, bottomImg ? by + m + r : bandH - r - m * 0.6, r);
  const top = bottomImg ? m : bandH + m * 0.8;
  const bottom = bottomImg ? by - m * 0.8 : H - m;
  motif(c, bottomImg ? "tl" : "br");
  const s = col(c, inkOn(pal), ALL_ROLES, { x: m, top, width: W - m * 2, bottom, justify: "spread" }, { headFrac: 0.5 });
  return { columns: s ? [s] : [], badge: hasBadge, aspect: c.aspect, scrim: false };
}

function overlap(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  const wide = c.aspect === "wide";
  const panel = g.variant >= 2;
  if (!g.photo) return typeled(c);
  if (!panel) {
    // full-bleed photo, a scrim on the reading side, type on the scrim
    k.bg();
    k.photo(g.photo, 0, 0, W, H, { name: "hero photo", focusY: g.variant === 1 ? 0.65 : 0.35 });
    const scrimC = pal.dark ? pal.bg : "#0c0c10";
    const fromTop = g.variant === 1;
    if (wide) k.scrim(0, 0, W * 0.75, H, scrimC, "left", 0.94);
    else k.scrim(0, fromTop ? 0 : H * 0.18, W, H * 0.82, scrimC, fromTop ? "top" : "bottom", 0.95);
    const r = Math.min(W, H) * 0.13;
    const hasBadge = badge(c, W - m - r, fromTop && !wide ? H - m - r : m + r, r);
    const box = wide
      ? { x: m, top: m, width: W * 0.5 - m, bottom: H - m, justify: "center" as const }
      : { x: m, top: fromTop ? m : H * 0.4, width: W - m * 2, bottom: fromTop ? H * 0.6 : H - m, justify: (fromTop ? "top" : "bottom") as Column["justify"] };
    const s = col(c, inkOnScrim(pal, scrimC), ALL_ROLES, box, { headFrac: 0.55 });
    return { columns: s ? [s] : [], badge: hasBadge, aspect: c.aspect, scrim: true };
  }
  // layered panel over the photo's edge
  k.bg();
  const pad = T * 4.2;
  if (wide) {
    const pw = Math.round(W * 0.6);
    k.photo(g.photo, W - pw, 0, pw, H, { name: "hero photo" });
    const card = { x: m, y: m, w: W * 0.5, h: H - m * 2 };
    k.rect(card.x, card.y, card.w, card.h, pal.surface, { rx: T * 1.2, shadow: softShadow(k, 1.2), name: "panel" });
    const s = col(c, inkOn(pal, pal.surface), ALL_ROLES, { x: card.x + pad, top: card.y + pad, width: card.w - pad * 2, bottom: card.y + card.h - pad, justify: "center" }, { headFrac: 0.5 });
    return { columns: s ? [s] : [], badge: false, aspect: c.aspect, scrim: false };
  }
  const ph = Math.round(H * (c.aspect === "square" ? 0.56 : 0.6));
  k.photo(g.photo, 0, 0, W, ph, { name: "hero photo" });
  const cardTop = ph - H * (g.variant === 3 ? 0.14 : 0.09);
  const card = { x: m, y: cardTop, w: W - m * 2, h: H - m - cardTop };
  k.rect(card.x, card.y, card.w, card.h, pal.surface, { rx: T * 1.2, shadow: softShadow(k, 1.2), name: "panel" });
  const r = Math.min(W, H) * 0.12;
  const hasBadge = badge(c, W - m - r, m + r, r);
  const s = col(c, inkOn(pal, pal.surface), ALL_ROLES, { x: card.x + pad, top: card.y + pad, width: card.w - pad * 2, bottom: card.y + card.h - pad, justify: "spread" }, { headFrac: 0.5 });
  return { columns: s ? [s] : [], badge: hasBadge, aspect: c.aspect, scrim: false };
}

function typeled(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  const onColor = g.variant === 1 || c.bp.colors.background === "color";
  const page = onColor ? pal.accent : pal.bg;
  k.bg(page);
  const ink = onColor ? inkOn({ ...pal, ink: pal.onAccent, muted: pal.onAccent, accent: pal.accent2, accent2: pal.ink, onAccent: pal.ink }, page) : inkOn(pal);
  motif(c, "tr", page);
  const bar = g.variant >= 2 && (c.bp.content.details?.length || c.bp.content.cta || c.bp.content.contact?.length);
  const wide = c.aspect === "wide";
  let top = m;
  // an optional framed photo as the accent (circle), above the type
  if (g.photo && !wide && g.variant % 2 === 1) {
    const d = Math.min(W, H) * 0.34;
    framed(c, g.photo, W - m - d - (g.layer ? T * 2.2 : 0), m, d, d, { name: "photo accent", shape: g.frame === "arch" || g.frame === "blob" ? g.frame : "circle" });
    top = m + d + T * 2;
  }
  const columns: Solved[] = [];
  let hasBadge = false;
  if (bar) {
    const barBg = onColor ? pal.ink : pal.ink === page ? pal.accent : pal.ink;
    const barInk = inkOn({ ...pal, ink: pal.bg, muted: pal.bg, accent: pal.accent2, accent2: pal.accent, onAccent: pal.ink }, barBg);
    // the bar is as tall as what it holds (a one-line bar must not eat a quarter of the page)
    const padY = m * 0.6;
    const probe = plan(c, barInk, ["details", "cta", "contact"], { x: m, top: H * 0.55, width: W - m * 2, bottom: H - padY, justify: "bottom" });
    const barH = Math.round(Math.min(H * (wide ? 0.42 : 0.34), Math.max(H * (wide ? 0.22 : 0.13), (probe ? used(probe) : 0) + padY * 2)));
    k.rect(0, H - barH, W, barH, barBg, { name: "info bar" });
    const head = col(c, ink, [...HEAD, "items", "offer"], { x: m, top, width: W - m * 2, bottom: H - barH - m * 0.7, justify: "spread" }, { boost: 1.3, headFrac: 0.66 });
    if (head) columns.push(head);
    const foot = plan(c, barInk, ["details", "cta", "contact"], { x: m, top: H - barH + padY, width: W - m * 2, bottom: H - padY, justify: "center" });
    if (foot) { drawColumn(k, foot); columns.push(foot); }
  } else {
    const r = Math.min(W, H) * 0.14;
    hasBadge = !wide && badge(c, W - m - r, H - m - r, r);
    const s = col(c, ink, ALL_ROLES, { x: m, top, width: W - m * 2 - (hasBadge ? 0 : 0), bottom: H - m - (hasBadge ? r * 2 + T : 0), justify: wide ? "center" : "spread" }, { boost: 1.3, headFrac: 0.66 });
    if (s) columns.push(s);
  }
  return { columns, badge: hasBadge, aspect: c.aspect, scrim: false };
}

function diagonal(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  k.bg();
  const flip = g.variant % 2 === 1;
  const wide = c.aspect === "wide";
  const columns: Solved[] = [];
  if (wide) {
    // a slanted seam: photo / colour on the right, type on the left
    const x1 = W * 0.5, x2 = W * 0.62;
    if (g.photo) k.photo(g.photo, W * 0.45, 0, W * 0.55, H, { name: "hero photo" });
    else k.rect(W * 0.45, 0, W * 0.55, H, pal.accent, { name: "colour block" });
    k.path(0, 0, x2, H, `M0 0 L${x2} 0 L${x1} ${H} L0 ${H} Z`, pal.bg, { name: "diagonal" });
    k.path(x1, 0, x2 - x1 + T, H, `M${x2 - x1} 0 L${x2 - x1 + T} 0 L${T} ${H} L0 ${H} Z`, pal.accent, { name: "diagonal edge" });
    const s = col(c, inkOn(pal), ALL_ROLES, { x: m, top: m, width: x1 - m * 1.6, bottom: H - m, justify: "center" }, { narrow: true });
    if (s) columns.push(s);
    return { columns, badge: false, aspect: c.aspect, scrim: false };
  }
  const y1 = H * (g.photo ? 0.46 : 0.4), y2 = H * (g.photo ? 0.58 : 0.52);
  const [ya, yb] = flip ? [y2, y1] : [y1, y2];
  if (g.photo) k.photo(g.photo, 0, 0, W, Math.max(ya, yb) + T * 2, { name: "hero photo" });
  else k.rect(0, 0, W, Math.max(ya, yb) + T * 2, pal.accent, { name: "colour block" });
  k.path(0, Math.min(ya, yb), W, H - Math.min(ya, yb), `M0 ${ya - Math.min(ya, yb)} L${W} ${yb - Math.min(ya, yb)} L${W} ${H - Math.min(ya, yb)} L0 ${H - Math.min(ya, yb)} Z`, pal.bg, { name: "diagonal" });
  const e = T * 1.1;
  k.path(0, Math.min(ya, yb) - e, W, Math.abs(yb - ya) + e * 2, `M0 ${ya - Math.min(ya, yb) + e} L${W} ${yb - Math.min(ya, yb) + e} L${W} ${yb - Math.min(ya, yb) + e * 2} L0 ${ya - Math.min(ya, yb) + e * 2} Z`, pal.accent2, { name: "diagonal edge" });
  const r = Math.min(W, H) * 0.13;
  let hasBadge = false;
  if (!g.photo) {
    // type on the colour block, the rest below the diagonal
    const top = col(c, inkOn(pal, pal.accent), HEAD, { x: m, top: m, width: W - m * 2, bottom: Math.min(ya, yb) - T * 2, justify: "center" }, { boost: 1.15, headFrac: 0.8 });
    if (top) columns.push(top);
    const low = col(c, inkOn(pal), FOOT, { x: m, top: Math.max(ya, yb) + T * 3, width: W - m * 2, bottom: H - m, justify: "center" });
    if (low) columns.push(low);
  } else {
    hasBadge = badge(c, flip ? m + r : W - m - r, m + r, r);
    const s = col(c, inkOn(pal), ALL_ROLES, { x: m, top: Math.max(ya, yb) + T * 2.4, width: W - m * 2, bottom: H - m, justify: "spread" }, { headFrac: 0.5 });
    if (s) columns.push(s);
  }
  return { columns, badge: hasBadge, aspect: c.aspect, scrim: false };
}

function modular(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  k.bg();
  const gut = Math.max(6, T * 1.6);
  const rx = T * 1.4;
  const pad = T * 3.6;
  const cw = W - m * 2;
  const headFirst = g.variant !== 1;
  const hA = Math.round((H - m * 2 - gut * 2) * 0.4);
  const hB = Math.round((H - m * 2 - gut * 2) * 0.33);
  const yA = headFirst ? m : m + hB + gut;
  const yB = headFirst ? m + hA + gut : m;
  const yD = m + hA + hB + gut * 2;
  const hD = H - m - yD;
  const mid: Role[] = ["offer", "items"].filter((r) => (r === "offer" ? !!c.bp.content.offer : !!c.bp.content.items?.length)) as Role[];
  const hasC = mid.length > 0;
  const wB = hasC ? Math.round((cw - gut) * 0.58) : cw;
  const columns: Solved[] = [];
  // A: the headline tile on the accent
  const tileA = g.variant === 2 ? pal.ink : pal.accent;
  k.rect(m, yA, cw, hA, tileA, { rx, name: "headline tile" });
  const inkA = inkOn({ ...pal, ink: pal.onAccent, muted: pal.onAccent, accent: pal.accent2, onAccent: pal.ink }, tileA);
  const a = col(c, inkA, HEAD, { x: m + pad, top: yA + pad, width: cw - pad * 2, bottom: yA + hA - pad, justify: "spread" }, { headFrac: 0.85 });
  if (a) columns.push(a);
  // B: photo (or a second colour)
  if (g.photo) k.photo(g.photo, m, yB, wB, hB, { shape: "round", rx, name: "photo tile" });
  else k.rect(m, yB, wB, hB, pal.accent2, { rx, name: "colour tile" });
  // C: the offer / list tile
  if (hasC) {
    const xC = m + wB + gut, wC = cw - wB - gut;
    k.rect(xC, yB, wC, hB, pal.surface, { rx, name: "offer tile" });
    const cc = col(c, inkOn(pal, pal.surface), mid, { x: xC + pad * 0.8, top: yB + pad * 0.8, width: wC - pad * 1.6, bottom: yB + hB - pad * 0.8, justify: "center" }, { offer: c.g.offer === "badge" ? "pill" : c.g.offer });
    if (cc) columns.push(cc);
  }
  // D: details / cta / contact
  const footRoles: Role[] = ["details", "cta", "contact"];
  k.rect(m, yD, cw, hD, pal.surface, { rx, name: "info tile" });
  const d = col(c, inkOn(pal, pal.surface), footRoles, { x: m + pad, top: yD + pad * 0.8, width: cw - pad * 2, bottom: yD + hD - pad * 0.8, justify: "center" });
  if (d) columns.push(d);
  return { columns, badge: false, aspect: c.aspect, scrim: false };
}

function collage(c: Ctx): Rendered {
  const { k, W, H, m, pal, g, T } = c;
  if (!g.photo) return typeled(c);
  k.bg();
  const second = g.photo2 && g.photo2 !== g.photo ? g.photo2 : null;
  const tilt = g.variant === 2 ? 3.5 : 0;
  const mirror = g.variant === 1;
  const columns: Solved[] = [];
  const main: NonNullable<Genome["frame"]> = g.frame === "arch" || g.frame === "rect" ? g.frame : "round";
  const minor: NonNullable<Genome["frame"]> = g.frame === "blob" || g.frame === "circle" ? g.frame : "round";
  let hasBadge = false;
  if (c.aspect === "tall" || c.aspect === "portrait") {
    const cw = W - m * 2;
    // photos take what the copy leaves: measure the column first
    const need = plan(c, inkOn(pal), ALL_ROLES, { x: m, top: 0, width: cw, bottom: H * 0.62, justify: "top" }, { headFrac: 0.55 });
    const needH = need ? used(need) : H * 0.3;
    const areaH = Math.max(H * 0.34, Math.min(H * 0.56, H - m * 2 - T * 3.5 - needH * 1.08));
    const w1 = cw * (second ? 0.64 : 0.9), h1 = areaH * (second ? 0.8 : 0.92);
    const x1 = mirror ? W - m - w1 : m;
    framed(c, g.photo, x1, m, w1, h1, { name: "hero photo", shape: main, rotation: tilt ? -tilt : 0 });
    if (second) {
      const w2 = minor === "round" ? cw * 0.5 : Math.min(cw * 0.5, areaH * 0.56), h2 = minor === "round" ? areaH * 0.56 : w2;
      framed(c, second, mirror ? m : W - m - w2, m + areaH - h2, w2, h2, { name: "second photo", shape: minor, ring: true, rotation: tilt });
    }
    const r = Math.min(W, H) * 0.11;
    hasBadge = badge(c, mirror ? W - m - r * 1.2 : m + r * 1.2, m + r * 1.2, r);
    const s = col(c, inkOn(pal), ALL_ROLES, { x: m, top: m + areaH + T * 3.5, width: cw, bottom: H - m, justify: "spread" }, { headFrac: 0.55 });
    if (s) columns.push(s);
  } else {
    // square / wide: photos on one half, type on the other
    const half = W * (c.aspect === "wide" ? 0.5 : 0.52);
    const px = mirror ? m : W - half;
    const w1 = (half - m) * (second ? 0.8 : 0.94), h1 = (H - m * 2) * (second ? 0.74 : 1);
    framed(c, g.photo, px + (mirror ? 0 : half - m - w1), m, w1, h1, { name: "hero photo", shape: main, rotation: tilt ? -tilt : 0 });
    if (second) {
      const w2 = (half - m) * 0.58, h2 = minor === "round" ? (H - m * 2) * 0.46 : (half - m) * 0.58;
      framed(c, second, px + (mirror ? half - m - w2 : 0), H - m - h2, w2, h2, { name: "second photo", shape: minor, ring: true, rotation: tilt });
    }
    const tx = mirror ? half + m * 0.6 : m;
    const s = col(c, inkOn(pal), ALL_ROLES, { x: tx, top: m, width: W - half - m * 1.6, bottom: H - m, justify: "center" }, { narrow: true });
    if (s) columns.push(s);
  }
  motif(c, mirror ? "bl" : "br");
  return { columns, badge: hasBadge, aspect: c.aspect, scrim: false };
}

const FAMILIES_IMPL: Record<FamilyId, (c: Ctx) => Rendered> = { asymmetric, editorial, overlap, typeled, diagonal, modular, collage };

/** Draw one candidate with the (recording) kit. */
export function renderGenome(k: Kit, bp: Blueprint, g: Genome): Rendered {
  const c = ctxOf(k, bp, g);
  const r = FAMILIES_IMPL[g.family](c);
  return { ...r, decor: c.decor };
}

export type { VecObject };
