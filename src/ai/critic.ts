// ============================================================================
// critic.ts — deterministic design critic (no network, no store, no DOM).
//
//   scoreDesign(objects, page) -> { score 0-100, metrics, issues }
//
// One score shared by the bench (Phase 0), the round-2 gate (Phase 2) and the
// local auto-fixer. Pure over plain objects so it runs headless and in tests.
// Metrics are deliberately conventional design heuristics (WCAG contrast,
// edge alignment, type-scale ratio, density, palette/font discipline) — a
// floor for "not broken", not a taste oracle.
// ============================================================================

import type { VecObject, Gradient } from "../canvas/types";
import { pageFill } from "../canvas/pagePaint";

/** fill: the page background (pagePaint.ts; unset = white paper) */
export interface CriticPage { w: number; h: number; fill?: string }

export interface CriticIssue {
  type: "fidelity" | "contrast" | "overlap" | "off-page" | "margin" | "hierarchy" | "align" | "density" | "palette" | "fonts" | "empty" | "balance";
  ids: string[];
  note: string;
  /** true when the local fixer can repair it without the model */
  fixable?: boolean;
}

export interface CriticMetrics {
  contrast: number;
  containment: number;
  overlap: number;
  hierarchy: number;
  alignment: number;
  density: number;
  balance: number;
  palette: number;
  fonts: number;
  completeness: number;
  /** share of the brief's exact facts present on canvas (100 when no brief given) */
  fidelity: number;
}

export interface CriticReport {
  score: number;
  metrics: CriticMetrics;
  issues: CriticIssue[];
}

// Weights sum to 1. Legibility + structure dominate; taste-ish metrics are light.
const WEIGHTS: CriticMetrics = {
  contrast: 0.18,
  containment: 0.1,
  overlap: 0.14,
  hierarchy: 0.12,
  alignment: 0.12,
  density: 0.08,
  balance: 0.06,
  palette: 0.06,
  fonts: 0.06,
  completeness: 0.08,
  fidelity: 0.2,
};

type Box = { x: number; y: number; w: number; h: number };

function hexRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Representative solid colour of a paint (gradient = first+last stop mean). */
export function paintHex(fill: string | Gradient | undefined): string | null {
  if (!fill) return null;
  if (typeof fill === "string") return hexRgb(fill) ? fill.toLowerCase() : null;
  const stops = Array.isArray(fill.stops) ? fill.stops : [];
  const rgbs = stops.map((s) => hexRgb(s.color)).filter((v): v is [number, number, number] => !!v);
  if (rgbs.length === 0) return null;
  const avg = [0, 1, 2].map((k) => Math.round(rgbs.reduce((a, c) => a + c[k], 0) / rgbs.length));
  return "#" + avg.map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** WCAG relative luminance. */
export function relLum(hex: string): number | null {
  const rgb = hexRgb(hex);
  if (!rgb) return null;
  const ch = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(a: string, b: string): number | null {
  const la = relLum(a);
  const lb = relLum(b);
  if (la == null || lb == null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function overlapFrac(A: Box, B: Box): number {
  const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
  const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
  if (ox <= 0 || oy <= 0) return 0;
  const smaller = Math.min(A.w * A.h, B.w * B.h);
  return smaller > 0 ? (ox * oy) / smaller : 0;
}

const isText = (o: VecObject): o is Extract<VecObject, { kind: "text" }> => o.kind === "text";

/** Colour of the topmost opaque non-text layer under (x,y) below layer `under`. The page colour when none. */
export function backgroundAt(objs: VecObject[], x: number, y: number, under: number, paper = "#ffffff"): { hex: string; id: string | null } {
  for (let k = Math.min(under, objs.length) - 1; k >= 0; k--) {
    const s = objs[k];
    if (s.hidden || s.guide || isText(s) || s.kind === "line") continue;
    if (s.opacity < 80) continue;
    if (x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) continue;
    if (s.kind === "image") return { hex: "#808080", id: s.id }; // unknown pixels: assume mid-grey
    const hex = paintHex(s.fill);
    if (!hex) continue;
    return { hex, id: s.id };
  }
  return { hex: paper, id: null };
}

const clamp100 = (v: number) => Math.max(0, Math.min(100, v));

/** Whole-page backdrop: covers most of the page, so it isn't "content". */
function isBackdrop(o: VecObject, page: CriticPage): boolean {
  if (isText(o)) return false;
  const area = page.w * page.h;
  if (area <= 0 || o.w * o.h < area * 0.6) return false;
  const ix = Math.max(0, Math.min(page.w / 2, o.x + o.w) - Math.max(-page.w / 2, o.x));
  const iy = Math.max(0, Math.min(page.h / 2, o.y + o.h) - Math.max(-page.h / 2, o.y));
  return ix * iy >= area * 0.55;
}

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";

/** Exact facts a design must carry: quoted copy, contacts, prices, dates, the brand. */
export function briefFacts(brief: string): string[] {
  const facts = new Set<string>();
  const add = (s: string | undefined) => {
    const t = (s ?? "").trim().replace(/[.,;:]+$/, "");
    if (t.length >= 2) facts.add(t);
  };
  for (const m of brief.matchAll(/["“]([^"”]{2,80})["”]/g)) add(m[1]);
  const emails = [...brief.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0]);
  emails.forEach(add);
  for (const m of brief.matchAll(/\b[\w-]+\.(?:com|co|io|org|edu|live|fit|vet|pizza|yoga|law|photo|studio|kitchen|net|app)(?:\/[\w/-]*)?\b/gi)) {
    if (!emails.some((e) => e.includes(m[0]))) add(m[0]);
  }
  // phones: (312) 555-0199 · +1 555 210 8890 · 555-0142 (no stray leading digits)
  for (const m of brief.matchAll(/(?:\+\d{1,3}\s)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])?\b\d{3}[\s.-]\d{4}\b/g)) add(m[0]);
  for (const m of brief.matchAll(/\$\s?\d[\d,.]*/g)) add(m[0]);
  for (const m of brief.matchAll(/\b\d{1,3}%/g)) add(m[0]);
  for (const m of brief.matchAll(new RegExp(`\\b(?:${MONTHS})[a-z]*\\.?\\s+\\d{1,2}\\b`, "gi"))) add(m[0]);
  for (const m of brief.matchAll(/(?<![\w.])@\w{2,}/g)) add(m[0]);
  // brand: capitalised run after "for" (e.g. "flyer for TrueFlow Plumbing")
  const brand = /\bfor\s+((?:(?:[A-Z][\w']*|&)\s?){1,5})/.exec(brief);
  const name = brand?.[1].trim().replace(/\s*&$/, "");
  // skip a capitalised word that is just part of quoted copy already captured
  if (name && ![...facts].some((f) => f.includes(name))) add(name);
  return [...facts].slice(0, 12);
}

const squash = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D/g, "");

/** Fraction of facts present in the canvas text (case/space-insensitive; phones by digits). */
export function factCoverage(facts: string[], texts: string[]): { pct: number; missing: string[] } {
  if (facts.length === 0) return { pct: 100, missing: [] };
  const hay = squash(texts.join(" \n "));
  const hayDigits = digits(hay);
  const missing: string[] = [];
  for (const f of facts) {
    const d = digits(f);
    const isPhone = d.length >= 7 && /^[+\d\s().-]+$/.test(f);
    const ok = isPhone ? hayDigits.includes(d) : hay.includes(squash(f));
    if (!ok) missing.push(f);
  }
  return { pct: ((facts.length - missing.length) / facts.length) * 100, missing };
}

export interface ScoreOpts {
  /** the user's brief — enables the fidelity metric */
  brief?: string;
}

export function scoreDesign(objects: VecObject[], page: CriticPage, opts: ScoreOpts = {}): CriticReport {
  const issues: CriticIssue[] = [];
  const objs = objects.filter((o) => !o.guide);
  const vis = objs.filter((o) => !o.hidden && o.opacity > 5);
  const texts = vis.filter(isText);
  const content = vis.filter((o) => !isBackdrop(o, page));
  const halfW = page.w / 2;
  const halfH = page.h / 2;
  const margin = Math.round(Math.min(page.w, page.h) * 0.04);

  // ---- completeness ------------------------------------------------------
  let completeness = 100;
  if (vis.length === 0) {
    completeness = 0;
    issues.push({ type: "empty", ids: [], note: "canvas is empty" });
  } else {
    if (texts.length === 0) completeness -= 50;
    if (content.length < 3) completeness -= 30;
  }

  // ---- contrast (WCAG, 5-point sample per text) --------------------------
  let contrastPass = 0;
  for (const t of texts) {
    const fg = paintHex(t.fill);
    if (!fg) {
      contrastPass++;
      continue;
    }
    const large = t.fontSize >= 24 || (t.fontSize >= 19 && t.fontWeight >= 700);
    const need = large ? 3 : 4.5;
    const idx = objs.indexOf(t);
    const ix = Math.min(4, t.w / 4);
    const iy = Math.min(4, t.h / 4);
    const pts = [
      [t.x + t.w / 2, t.y + t.h / 2],
      [t.x + ix, t.y + iy],
      [t.x + t.w - ix, t.y + iy],
      [t.x + ix, t.y + t.h - iy],
      [t.x + t.w - ix, t.y + t.h - iy],
    ];
    let worst = Infinity;
    let worstBg: string | null = null;
    for (const [px, py] of pts) {
      const bg = backgroundAt(objs, px, py, idx, pageFill(page));
      const r = contrastRatio(fg, bg.hex) ?? 21;
      if (r < worst) {
        worst = r;
        worstBg = bg.id;
      }
    }
    if (worst >= need) contrastPass++;
    else
      issues.push({
        type: "contrast",
        ids: worstBg ? [t.id, worstBg] : [t.id],
        note: `text "${t.text.slice(0, 24)}" contrast ${worst.toFixed(1)}:1 (needs ${need}:1)`,
        fixable: true,
      });
  }
  const contrast = texts.length ? (contrastPass / texts.length) * 100 : 100;

  // ---- containment (off-page / outside margin) ---------------------------
  let contained = 0;
  for (const o of content) {
    const off = o.x < -halfW - 1 || o.y < -halfH - 1 || o.x + o.w > halfW + 1 || o.y + o.h > halfH + 1;
    // decorative shapes may bleed; text and images may not leave the page
    if (off && (isText(o) || o.kind === "image")) {
      issues.push({ type: "off-page", ids: [o.id], note: `${o.kind} ${isText(o) ? `"${o.text.slice(0, 20)}" ` : ""}leaves the page`, fixable: true });
      continue;
    }
    if (isText(o)) {
      const tight = o.x < -halfW + margin * 0.5 || o.x + o.w > halfW - margin * 0.5 || o.y < -halfH + margin * 0.5 || o.y + o.h > halfH - margin * 0.5;
      if (tight) {
        issues.push({ type: "margin", ids: [o.id], note: `text "${o.text.slice(0, 20)}" crowds the page edge`, fixable: true });
        contained += 0.5;
        continue;
      }
    }
    contained++;
  }
  const containment = content.length ? (contained / content.length) * 100 : 100;

  // ---- overlap (text-text collisions) ------------------------------------
  let collisions = 0;
  for (let a = 0; a < texts.length; a++) {
    for (let b = a + 1; b < texts.length; b++) {
      if (overlapFrac(texts[a], texts[b]) > 0.15) {
        collisions++;
        issues.push({ type: "overlap", ids: [texts[a].id, texts[b].id], note: `texts "${texts[a].text.slice(0, 16)}" and "${texts[b].text.slice(0, 16)}" collide`, fixable: true });
      }
    }
  }
  const overlap = clamp100(100 - collisions * 25);

  // ---- hierarchy (type-scale ratio) --------------------------------------
  let hierarchy = 100;
  if (texts.length >= 2) {
    const sizes = texts.map((t) => t.fontSize).sort((a, b) => a - b);
    const max = sizes[sizes.length - 1];
    const median = sizes[Math.floor(sizes.length / 2)];
    const ratio = max / Math.max(1, median);
    const spread = max / Math.max(1, sizes[0]);
    // Calibrated on the 306 pro templates (max/median p50 = 1.5, 3-4 sizes):
    // 1.5x over the median or 2.5x over the smallest reads as a clear lead.
    hierarchy = clamp100(Math.max(((ratio - 1) / 0.5) * 100, ((spread - 1) / 1.5) * 100));
    const distinct = new Set(sizes.map((s) => Math.round(s))).size;
    if (distinct > 5) hierarchy = Math.min(hierarchy, 100 - (distinct - 5) * 12);
    if (hierarchy < 60) issues.push({ type: "hierarchy", ids: [], note: `weak type hierarchy (largest/median ${ratio.toFixed(2)}x, ${distinct} sizes)` });
    const tiny = texts.filter((t) => t.fontSize < Math.min(page.w, page.h) * 0.012);
    if (tiny.length) {
      hierarchy = Math.max(0, hierarchy - 15);
      issues.push({ type: "hierarchy", ids: tiny.map((t) => t.id).slice(0, 4), note: `${tiny.length} text(s) too small to read at this page size` });
    }
  } else if (texts.length === 1) {
    hierarchy = 80;
  }

  // ---- alignment (shared edges / centres) --------------------------------
  // An element is "aligned" if its left, centre or right edge lines up with
  // another content element, the page centre, or the margin.
  const tol = Math.max(3, Math.min(page.w, page.h) * 0.004);
  const anchors: number[] = [0, -halfW + margin, halfW - margin];
  const edges = content.map((o) => [o.x, o.x + o.w / 2, o.x + o.w]);
  let aligned = 0;
  const loose: string[] = [];
  content.forEach((o, i) => {
    const mine = edges[i];
    const hit =
      mine.some((e) => anchors.some((a) => Math.abs(e - a) <= tol)) ||
      edges.some((other, j) => j !== i && mine.some((e, k) => Math.abs(e - other[k]) <= tol));
    if (hit) aligned++;
    else loose.push(o.id);
  });
  const alignment = content.length ? (aligned / content.length) * 100 : 100;
  if (loose.length && alignment < 75) issues.push({ type: "align", ids: loose.slice(0, 6), note: `${loose.length} element(s) share no edge or centre with anything`, fixable: true });

  // ---- density (coverage of the page by content, 40px cells) -------------
  const cell = Math.max(16, Math.round(Math.min(page.w, page.h) / 30));
  const cols = Math.ceil(page.w / cell);
  const rows = Math.ceil(page.h / cell);
  const hit = new Uint8Array(cols * rows);
  let wx = 0;
  let wy = 0;
  let wsum = 0;
  for (const o of content) {
    const x0 = Math.max(0, Math.floor((o.x + halfW) / cell));
    const y0 = Math.max(0, Math.floor((o.y + halfH) / cell));
    const x1 = Math.min(cols, Math.ceil((o.x + o.w + halfW) / cell));
    const y1 = Math.min(rows, Math.ceil((o.y + o.h + halfH) / cell));
    for (let gy = y0; gy < y1; gy++) for (let gx = x0; gx < x1; gx++) hit[gy * cols + gx] = 1;
    // visual weight: area, boosted for text (ink density)
    const area = Math.max(0, Math.min(o.w * o.h, page.w * page.h));
    const wgt = Math.sqrt(area) * (isText(o) ? 1.5 : 1);
    wx += (o.x + o.w / 2) * wgt;
    wy += (o.y + o.h / 2) * wgt;
    wsum += wgt;
  }
  let covered = 0;
  for (const v of hit) covered += v;
  const coverPct = (covered / Math.max(1, cols * rows)) * 100;
  // sweet spot 30–75%: emptier looks unfinished, fuller looks cramped
  const density = coverPct < 30 ? clamp100((coverPct / 30) * 100) : coverPct > 75 ? clamp100(100 - (coverPct - 75) * 4) : 100;
  if (coverPct < 20 && vis.length > 0) issues.push({ type: "density", ids: [], note: `page is mostly empty (${Math.round(coverPct)}% used)` });
  if (coverPct > 85) issues.push({ type: "density", ids: [], note: `page is cramped (${Math.round(coverPct)}% used)` });

  // ---- balance (visual centre of mass) -----------------------------------
  let balance = 100;
  if (wsum > 0) {
    const dx = Math.abs(wx / wsum) / halfW;
    const dy = Math.abs(wy / wsum) / halfH;
    // asymmetry is fine; only a lopsided page (mass > ~35% off centre) costs
    const off = Math.max(0, Math.hypot(dx, dy) - 0.35);
    balance = clamp100(100 - off * 200);
    if (balance < 60) issues.push({ type: "balance", ids: [], note: "visual weight is lopsided toward one side" });
  }

  // ---- palette & font discipline ----------------------------------------
  const colours = new Set<string>();
  for (const o of vis) {
    const f = paintHex(o.fill);
    if (f) colours.add(f);
    if (o.stroke && o.stroke !== "none" && o.strokeWidth > 0) {
      const s = paintHex(o.stroke);
      if (s) colours.add(s);
    }
  }
  const palette = colours.size <= 6 ? 100 : clamp100(100 - (colours.size - 6) * 12);
  if (colours.size > 7) issues.push({ type: "palette", ids: [], note: `${colours.size} distinct colours — tighten the palette` });
  const families = new Set(texts.map((t) => t.fontFamily));
  const fonts = families.size <= 2 ? 100 : families.size === 3 ? 70 : 40;
  if (families.size > 2) issues.push({ type: "fonts", ids: [], note: `${families.size} font families — use at most two` });

  // ---- fidelity (brief facts on canvas) ----------------------------------
  let fidelity = 100;
  const facts = opts.brief ? briefFacts(opts.brief) : [];
  if (facts.length > 0) {
    const cov = factCoverage(facts, texts.map((t) => t.text));
    fidelity = cov.pct;
    if (cov.missing.length) issues.push({ type: "fidelity", ids: [], note: `missing from brief: ${cov.missing.slice(0, 4).map((m) => `"${m}"`).join(", ")}` });
  }

  const metrics: CriticMetrics = { contrast, containment, overlap, hierarchy, alignment, density, balance, palette, fonts, completeness, fidelity };
  // Without a brief, fidelity is unknowable: renormalise the other weights.
  const keys = (Object.keys(WEIGHTS) as (keyof CriticMetrics)[]).filter((k) => k !== "fidelity" || facts.length > 0);
  const wsumAll = keys.reduce((a, k) => a + WEIGHTS[k], 0);
  let score = 0;
  for (const k of keys) score += (metrics[k] * WEIGHTS[k]) / wsumAll;
  // an empty or textless canvas can't score well on vacuous metrics
  if (completeness === 0) score = 0;
  for (const k of Object.keys(metrics) as (keyof CriticMetrics)[]) metrics[k] = Math.round(metrics[k]);
  return { score: Math.round(score), metrics, issues: issues.slice(0, 16) };
}

// ============================================================================
// Local auto-fix (zero quota): only geometry nudges that cannot change the
// design's intent. Contrast and text de-overlap already have dedicated
// repairers (visibility-fix, layout-repair) that the loop runs first.
// ============================================================================

export interface AutoFixResult {
  objects: VecObject[];
  /** human-readable notes, one per change */
  fixed: string[];
}

/** onlyIds: restrict changes to these objects (the AI's own work) — never nudge the user's art. */
export function autoFix(objects: VecObject[], page: CriticPage, onlyIds?: Set<string>): AutoFixResult {
  const fixed: string[] = [];
  const halfW = page.w / 2;
  const halfH = page.h / 2;
  const margin = Math.round(Math.min(page.w, page.h) * 0.04);
  const next = objects.map((o) => ({ ...o })) as VecObject[];
  // crop frames and their contents move as one: nudging either alone shifts
  // the crop window (the frame's contents aren't in onlyIds, so they stayed)
  const frameOf = (o: VecObject) => (o as { clip?: { frameId?: unknown } }).clip?.frameId;
  const frameIds = new Set(objects.map(frameOf).filter((f): f is string => typeof f === "string"));
  const movable = (o: VecObject) => !o.locked && !o.hidden && !o.guide && !o.groupId && !frameOf(o) && !frameIds.has(o.id) && (!onlyIds || onlyIds.has(o.id));

  // 1. Text that leaves the page or hugs its edge: pull inside the margin
  //    (only when it fits; oversize text needs a real redesign, not a nudge).
  for (const o of next) {
    if (o.kind !== "text" || !movable(o)) continue;
    if (o.w > page.w - margin * 2 || o.h > page.h - margin * 2) continue;
    const nx = Math.min(Math.max(o.x, -halfW + margin), halfW - margin - o.w);
    const ny = Math.min(Math.max(o.y, -halfH + margin), halfH - margin - o.h);
    if (Math.abs(nx - o.x) > 0.5 || Math.abs(ny - o.y) > 0.5) {
      fixed.push(`pulled "${o.text.slice(0, 20)}" inside the margin`);
      o.x = Math.round(nx);
      o.y = Math.round(ny);
    }
  }

  // 2. Near-miss alignment: a left edge or centre within 1.5% of the page
  //    width of another element's edge/centre (or the page centre/margin)
  //    snaps onto it. Big gaps are left alone — they may be intentional.
  const snapTol = Math.max(3, page.w * 0.015);
  const content = next.filter((o) => !o.hidden && !o.guide && !isBackdrop(o, page));
  for (const o of content) {
    if (!movable(o)) continue;
    const anchors: number[] = [-halfW + margin, 0];
    for (const other of content) {
      if (other === o) continue;
      anchors.push(other.x, other.x + other.w / 2);
    }
    const left = o.x;
    const centre = o.x + o.w / 2;
    let best: { dx: number; what: string } | null = null;
    for (const a of anchors) {
      for (const [edge, what] of [[left, "left edge"], [centre, "centre"]] as const) {
        const d = a - edge;
        if (Math.abs(d) < 0.5) {
          best = { dx: 0, what };
          break;
        }
        if (Math.abs(d) <= snapTol && (!best || Math.abs(d) < Math.abs(best.dx))) best = { dx: d, what };
      }
      if (best && best.dx === 0) break;
    }
    if (best && best.dx !== 0) {
      o.x = Math.round(o.x + best.dx);
      fixed.push(`snapped ${o.kind}${o.kind === "text" ? ` "${o.text.slice(0, 16)}"` : ""} ${best.what} into alignment`);
    }
  }
  return { objects: next, fixed: fixed.slice(0, 12) };
}

// ============================================================================
// Round-2 gate: is a paid vision fix pass worth a call?
// ============================================================================

export interface GateDecision {
  run: boolean;
  reason: string;
  /** residual problems to hand the model when it runs */
  critique: string[];
}

/** Threshold overridable for A/B (bench passes it explicitly). */
export const FIX_PASS_GATE = 88;

const MODEL_ONLY: CriticIssue["type"][] = ["hierarchy", "density", "balance", "fidelity", "palette", "fonts", "empty", "contrast", "overlap"];

/** composed: the design came from the compose engine, whose whitespace and
 *  balance are deliberate (measured: a density-triggered fix pass on a
 *  composed poster nudged pieces and cost 7 points). Only content problems
 *  — missing facts, collisions, emptiness — justify a paid pass there. */
export function fixPassGate(report: CriticReport, threshold = FIX_PASS_GATE, opts: { composed?: boolean } = {}): GateDecision {
  // Issues the local fixers could not resolve, worded for the model.
  const styleOnly = (t: CriticIssue["type"]) => opts.composed && (t === "density" || t === "balance" || t === "hierarchy");
  const residual = report.issues.filter((i) => MODEL_ONLY.includes(i.type) && !styleOnly(i.type)).map((i) => i.note);
  if (report.score < threshold && (!opts.composed || residual.length > 0)) return { run: true, reason: `score ${report.score} < ${threshold}`, critique: residual.slice(0, 8) };
  const serious = report.issues.filter((i) => i.type === "fidelity" || i.type === "empty" || i.type === "overlap" || (!opts.composed && i.type === "density" && /mostly empty/.test(i.note)));
  if (serious.length > 0) return { run: true, reason: `unresolved: ${serious.map((i) => i.type).join(", ")}`, critique: residual.slice(0, 8) };
  return { run: false, reason: `score ${report.score} ≥ ${threshold}, nothing the model must fix`, critique: [] };
}
