// ============================================================================
// evaluation/aesthetics.ts — the fast aesthetic ranker (PDF §07). Heuristics
// over the drawn objects, each 0–100, weighted Typography 25 · Composition 20
// · Brief relevance 20 · Visual hierarchy 15 · Originality 10 · Colour
// harmony 10. It ranks candidates that already PASSED the technical gate; it
// is a proxy for taste, not a judge (the bench's vision judge is the judge).
// ============================================================================
import type { TextObj, VecObject } from "../../../canvas/types";
import type { Blueprint } from "../blueprint/schema";
import type { Genome, Rendered } from "../layout/grammar";
import type { Technical } from "./technical";
import { stylesFor } from "../knowledge/styles";
import { contrast } from "../knowledge/colors";
import { PAIRS_FOR, PAIRS_FOR_MOOD } from "../knowledge/typography";

export const WEIGHTS = { typography: 25, composition: 20, relevance: 20, hierarchy: 15, originality: 10, color: 10 } as const;
export type Breakdown = Record<keyof typeof WEIGHTS, number>;

const clamp = (v: number) => Math.max(0, Math.min(100, v));
/** 100 inside [lo, hi], falling off linearly over `soft` outside it */
const band = (v: number, lo: number, hi: number, soft: number) => clamp(100 - (v < lo ? (lo - v) / soft : v > hi ? (v - hi) / soft : 0) * 100);

export interface AestheticInput {
  objects: VecObject[];
  page: { w: number; h: number };
  bp: Blueprint;
  g: Genome;
  r: Rendered;
  tech: Technical;
  /** ranked catalog photos for this brief (keys) */
  photoRank: string[];
  /** families / bucket keys shown recently (penalise repeats) */
  recent?: string[];
  paletteBg: string;
}

export function aesthetics(x: AestheticInput): Breakdown {
  const { objects, page, bp, g, r } = x;
  const W = page.w, H = page.h;
  const texts = objects.filter((o): o is TextObj => o.kind === "text");
  const headline = texts.find((t) => t.name === "headline");
  const sizes = texts.map((t) => t.fontSize).sort((a, b) => b - a);
  const headSize = headline?.fontSize ?? sizes[0] ?? 1;
  const second = sizes.find((s) => s < headSize - 0.5) ?? headSize;

  // ---- typography: headline dominance, line count, rag, scale discipline, shrink
  const dominance = band(headSize / second, 2, 4.5, 1.2);
  const lines = headline?.lines.length ?? 1;
  const lineScore = band(lines, 1, 3, 1.5);
  const lens = (headline?.lines ?? []).map((l) => l.trim().length);
  const rag = lens.length > 1 ? band(Math.min(...lens) / Math.max(...lens), 0.45, 1, 0.3) : 100;
  const distinct = new Set(sizes.map((s) => Math.round(s))).size;
  const scaleDisc = band(distinct, 2, 6, 3);
  const kept = Math.min(...r.columns.map((c) => c.headlineKept), 1);
  const shrink = band(kept, 0.75, 1, 0.35);
  // presence: the headline must own a real share of the page
  const headArea = headline ? (headline.w * headline.h) / (W * H) : 0;
  const presence = band(headArea, W / H > 1.6 ? 0.06 : 0.07, 0.32, 0.05);
  const typography = clamp(dominance * 0.25 + lineScore * 0.15 + rag * 0.15 + scaleDisc * 0.1 + shrink * 0.1 + presence * 0.25);

  // ---- composition: margins, crowding, balance, alignment, gate warnings
  const px = (o: VecObject) => ({ x: o.x + W / 2, y: o.y + H / 2, w: o.w, h: o.h });
  const S = Math.min(W, H);
  const edges = texts.map((t) => { const b = px(t); return Math.min(b.x, b.y, W - b.x - b.w, H - b.y - b.h); });
  const margin = band(Math.min(...edges, S) / S, 0.045, 1, 0.03);
  const textArea = texts.reduce((a, t) => a + t.w * t.h, 0) / (W * H);
  const crowd = band(textArea, 0.06, 0.34, 0.12);
  let mx = 0, my = 0, mass = 0;
  for (const o of objects) {
    if (o.name === "background") continue;
    const b = px(o);
    const wgt = (o.kind === "text" ? 1.4 : o.kind === "image" ? 0.6 : 0.3) * Math.min(b.w * b.h, W * H * 0.6);
    mx += (b.x + b.w / 2) * wgt; my += (b.y + b.h / 2) * wgt; mass += wgt;
  }
  const off = mass ? Math.hypot(mx / mass / W - 0.5, my / mass / H - 0.5) : 0;
  const balance = band(off, 0, 0.16, 0.2);
  const lefts = new Set(texts.filter((t) => !(t as TextObj & { align?: string }).align).map((t) => Math.round((t.x + W / 2) / (S * 0.01))));
  const alignment = band(lefts.size, 1, 3, 3);
  const warnPenalty = Math.min(40, x.tech.warnings.filter((w) => w.code !== "unframed-photo").length * 8);
  // empty bands: the biggest gap between consecutive blocks of one column
  let maxGap = 0;
  for (const c of r.columns) for (let i = 1; i < c.placed.length; i++) maxGap = Math.max(maxGap, c.placed[i].y - (c.placed[i - 1].y + c.placed[i - 1].h));
  const gaps = band(maxGap / H, 0, 0.16, 0.12);
  // decoration must not sit under / over text
  const hit = (r.decor ?? []).some((a) => texts.some((t) => { const b = px(t); return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }));
  const composition = clamp(margin * 0.2 + crowd * 0.2 + balance * 0.15 + alignment * 0.2 + gaps * 0.25 - warnPenalty - (hit ? 30 : 0));

  // ---- brief relevance: style fit, typography fit, photo fit, family the director asked for
  const styles = stylesFor(bp.direction.mood).map((s) => s.id);
  const styleFit = styles.indexOf(g.style) < 0 ? 40 : 100 - styles.indexOf(g.style) * 15;
  const pairFit = PAIRS_FOR[bp.typography.headline].includes(g.pair) ? 100 : bp.direction.mood.some((m) => PAIRS_FOR_MOOD[m]?.includes(g.pair)) ? 80 : 45;
  // a relevant photo is what makes social posts and thumbnails read (judge: "plain text on a background")
  const social = bp.format === "social" || bp.format === "banner";
  const photoFit = g.photo ? 100 - Math.max(0, x.photoRank.indexOf(g.photo)) * 12 : bp.composition.imageRole === "none" || !x.photoRank.length ? 90 : social ? 15 : 40;
  const familyFit = bp.composition.families.includes(g.family) ? 100 : 65;
  const dominantFit = bp.direction.dominant === "type" ? (["typeled", "diagonal"].includes(g.family) ? 100 : 70) : bp.direction.dominant === "image" ? (["overlap", "asymmetric", "editorial"].includes(g.family) && g.photo ? 100 : 60) : 85;
  const relevance = clamp(styleFit * 0.25 + pairFit * 0.25 + photoFit * 0.2 + familyFit * 0.15 + dominantFit * 0.15);

  // ---- hierarchy: headline biggest and first to read; facts in blueprint order
  const order = ["brand", "eyebrow", "kicker", "headline", "subhead", "body", "items", "offer", "details", "cta", "contact"];
  const placed = r.columns.flatMap((c) => c.placed.map((p) => ({ role: p.block.role, y: p.y + c.col.top * 0 })));
  let inversions = 0;
  for (let i = 1; i < placed.length; i++) if (order.indexOf(placed[i].role) < order.indexOf(placed[i - 1].role)) inversions++;
  const headBiggest = headline && headSize >= sizes[0] - 0.5 ? 100 : 40;
  const headTop = headline ? band((headline.y + H / 2) / H, 0, 0.62, 0.25) : 50;
  const hierarchy = clamp(headBiggest * 0.45 + headTop * 0.25 + band(inversions, 0, 0, 1) * 0.3);

  // ---- originality: not the safe default, not what we just showed
  const bucket = `${g.family}:${g.variant}`;
  const repeat = x.recent?.includes(bucket) ? 45 : x.recent?.some((b) => b.startsWith(`${g.family}:`)) ? 20 : 0;
  const plain = (g.motif ? 0 : 10) + (g.align === "center" && g.family !== "typeled" ? 5 : 0) + (g.accentWord ? 0 : 5);
  const originality = clamp(100 - repeat - plain);

  // ---- colour harmony: text contrast headroom, accent restraint
  const inkC = headline && typeof headline.fill === "string" ? contrast(headline.fill, x.paletteBg) : 7;
  const contrastScore = r.scrim ? 85 : band(inkC, 7, 21, 4);
  const accents = objects.filter((o) => typeof o.fill === "string" && o.kind !== "text" && o.name !== "background" && o.fill.toLowerCase() !== x.paletteBg.toLowerCase()).length;
  const restraint = band(accents, 1, 8, 6);
  const color = clamp(contrastScore * 0.6 + restraint * 0.4);

  return { typography, composition, relevance, hierarchy, originality, color };
}

export function weighted(b: Breakdown): number {
  let s = 0, t = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) { s += b[k as keyof Breakdown] * w; t += w; }
  return Math.round((s / t) * 10) / 10;
}
