// Personal — creators, personal brands and life-in-public posts
// (tasks/plan-2026-11-05-templates.md). Built on the template kit: page
// space, measured type, real photos. Every template stacks text with
// k.below() and scales from k.u so it holds at any format.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Template } from "./index";

type K = ReturnType<typeof kit>;

// ---------- local helpers (candidates for the kit) ----------

/** scale every number in a path drawn on a 100-unit grid */
const sp = (d: string, f: number) => d.replace(/-?\d+(?:\.\d+)?/g, (n) => String(Math.round(parseFloat(n) * f * 10) / 10));

const HEART = "M50 90 C22 70 4 54 4 33 C4 16 16 6 30 6 C40 6 47 12 50 21 C53 12 60 6 70 6 C84 6 96 16 96 33 C96 54 78 70 50 90 Z";
const TICK = "M16 52 L40 74 L84 26";
const ARROW = "M14 42 L58 42 L58 22 L90 50 L58 78 L58 58 L14 58 Z";
const CHEVRON = "M32 14 L68 50 L32 86";

/** an icon path on a 100-unit grid, drawn into an s × s box */
function icon(k: K, d: string, x: number, y: number, s: number, fill: string, o: { stroke?: string; strokeWidth?: number; name?: string } = {}) {
  return k.path(x, y, s, s, sp(d, s / 100), fill, { name: o.name ?? "icon", stroke: o.stroke, strokeWidth: o.strokeWidth });
}

/** opening quote marks (two “66” shapes) with their top-left at x, y; s = height */
function quoteMark(k: K, x: number, y: number, s: number, color: string) {
  const f = s / 100;
  for (let i = 0; i < 2; i++) {
    const ox = x + i * s * 0.58;
    k.circle(ox + 24 * f, y + 74 * f, 24 * f, color, { name: "quote mark" });
    k.path(ox, y, 50 * f, 78 * f, sp("M0 74 C0 40 18 12 46 0 L50 8 C32 20 24 36 24 54 Z", f), color, { name: "quote tail" });
  }
}

/** smooth line through normalised points (0..1, y up) inside a w × h box */
function curveD(pts: [number, number][], w: number, h: number, close: boolean): string {
  const P = pts.map(([x, y]) => [x * w, (1 - y) * h]);
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(P[0][0])} ${r(P[0][1])}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p2[0])} ${r(p2[1])}`;
  }
  if (close) d += ` L${r(w)} ${r(h)} L0 ${r(h)} Z`;
  return d;
}

/** white ring + circular photo (ring sits behind so the photo never covers it) */
function avatar(k: K, key: string, cx: number, cy: number, r: number, ring: number, o: { focusY?: number; shadow?: boolean; ringColor?: string } = {}) {
  k.circle(cx, cy, r + ring, o.ringColor ?? "#ffffff", { name: "photo ring", shadow: o.shadow ? softShadow(k, 1.2) : undefined });
  return k.photo(key, cx - r, cy - r, r * 2, r * 2, { shape: "circle", focusY: o.focusY ?? 0.3 });
}

// ---------- YouTube thumbnails ----------

/* Vlog thumbnail — sunny yellow, circle portrait, huge condensed title */
function vlogThumb(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "impact");
  const { m, u, pal } = k;
  k.bg(linear(135, "#ffd84d", "#ffb020"));
  k.dots(w * 0.43, m * 0.7, 5, 3, u * 3.2, u * 0.45, pal.ink, { opacity: 25 });
  const r = h * 0.4, cx = w - m - r, cy = h / 2 + u * 2;
  k.circle(cx - u * 3.5, cy + u * 3.5, r + u * 1.2, "#e5482a", { name: "offset disc" });
  avatar(k, "portrait3", cx, cy, r, u * 1.2, { focusY: 0.28, shadow: true });
  k.badge(cx - r * 0.78, cy - r * 0.72, u * 8.5, "7\nDAYS", { size: u * 4.2, bg: pal.ink, color: "#ffffff", shadow: softShadow(k, 0.8) });
  const tag = k.pill("NEW VLOG · EP 48", m, h * 0.16, { size: u * 3, bg: pal.ink, color: "#ffffff" });
  const t = k.head("I MOVED TO BALI", m, k.below(tag.box, u * 3), { size: u * 17, width: w * 0.48 - m, color: pal.ink, accent: { word: "BALI", color: "#b42d15" }, name: "title" });
  k.body("with $400 and one suitcase", m, k.below(t, u * 2.5), { size: u * 4.2, color: pal.ink, weight: 600 });
  return k.build();
}

/* Tutorial thumbnail — before/after photo pair with an arrow between */
function tutorialThumb(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "condensed");
  const { m, u, pal } = k;
  k.bg(linear(160, "#133d3e", "#0a2223"));
  k.glow(w * 0.5, h * 0.7, h * 0.6, pal.accent, 0.16);
  const t = k.head("EDIT LIKE A PRO", m, m - u, { size: u * 16, color: "#ffffff", accent: { word: "PRO", color: pal.accent }, name: "title" });
  k.body("5 steps · free preset", w - m, m + u * 2.6, { size: u * 3.2, color: "#cfe0db", align: "right", weight: 600 });
  const top = k.below(t, u * 3), gap = u * 12, ph = h - m - top, pw = (w - m * 2 - gap) / 2;
  k.photo("travel1", m, top, pw, ph, { shape: "round", rx: u * 2.4, name: "before photo" });
  k.rect(m, top, pw, ph, "#5d6867", { rx: u * 2.4, opacity: 58, name: "flat grade" });
  k.photo("travel1", m + pw + gap, top, pw, ph, { shape: "round", rx: u * 2.4, zoom: 1.08, shadow: softShadow(k, 1.6), name: "after photo" });
  const ax = m + pw + gap / 2, ay = top + ph / 2;
  k.circle(ax, ay, u * 5.6, pal.accent, { name: "arrow disc", shadow: softShadow(k, 1) });
  icon(k, ARROW, ax - u * 3.6, ay - u * 3.6, u * 7.2, pal.bg, { name: "arrow" });
  const ph2 = u * 3.2 * 2.44;
  k.pill("BEFORE", m + u * 2.5, top + ph - u * 2.5 - ph2, { size: u * 3.2, bg: "#ffffff", color: pal.bg });
  k.pill("AFTER", m + pw + gap + u * 2.5, top + ph - u * 2.5 - ph2, { size: u * 3.2, bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Review thumbnail — product in a circle, price badge, star rating */
function reviewThumb(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "heavy");
  const { m, u, pal } = k;
  k.bg();
  const cx = w * 0.27, cy = h * 0.5, r = h * 0.36;
  k.circle(cx + u * 4, cy - u * 2, h * 0.43, pal.accent2, { opacity: 45, name: "sun" });
  k.photo("sneakers3", cx - r, cy - r, r * 2, r * 2, { shape: "circle", shadow: softShadow(k, 1.6), name: "sneaker photo" });
  k.badge(cx + r * 0.78, cy - r * 0.8, u * 9, "$65", { size: u * 6, bg: pal.accent, color: "#ffffff", shadow: softShadow(k, 0.8) });
  const x = w * 0.54, cw = w - m - x;
  const e = k.eyebrow("Honest review · 30 days later", x, h * 0.2, { size: u * 3, color: shade(pal.accent, -0.2) });
  const t = k.head("WORTH THE HYPE?", x, k.below(e, u * 2), { size: u * 11, width: cw, color: pal.ink, accent: { word: "HYPE?", color: pal.accent }, name: "title" });
  const sy = k.below(t, u * 4), s = u * 5.6;
  for (let i = 0; i < 5; i++) {
    k.star(x + i * s * 1.25, sy, s, s, i < 4 ? pal.accent2 : "transparent", 5, 0.45, { name: `star ${i + 1}`, stroke: i < 4 ? undefined : pal.accent2, strokeWidth: i < 4 ? undefined : u * 0.4 });
  }
  k.body("4.2 / 5 — comfy, but not for runs", x, sy + s + u * 3, { size: u * 3, color: pal.muted, width: cw });
  return k.build();
}

/* Listicle thumbnail — giant number, three travel tiles */
function listThumb(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "tech");
  const { m, u } = k;
  const gold = "#ffd166";
  k.bg(linear(135, "#14223b", "#0a1222"));
  k.glow(m + u * 20, h * 0.5, h * 0.55, gold, 0.2);
  const ns = u * 60;
  k.text("5", m - u, h / 2 - ns * 0.62, { size: ns, font: k.pair.display, weight: 700, color: gold, name: "number" });
  const x = m + u * 50, cw = w - m - x;
  const e = k.eyebrow("Top 5 · 2026 edition", x, m + u, { size: u * 2.8, color: gold });
  const t = k.head("Budget travel hacks that actually work", x, k.below(e, u * 2), { size: u * 6, width: cw, color: "#ffffff", name: "title" });
  const top = k.below(t, u * 4), gap = u * 2.2, tw = (cw - gap * 2) / 3, th = h - m - top;
  ["travel2", "beach2", "travel3"].forEach((key, i) => {
    const tx = x + i * (tw + gap);
    k.photo(key, tx, top, tw, th, { shape: "round", rx: u * 2, name: `tip ${i + 1} photo` });
    k.pill(`#${i + 1}`, tx + u * 1.8, top + th - u * 1.8 - u * 2.8 * 2.44, { size: u * 2.8, bg: gold, color: "#10131f" });
  });
  return k.build();
}

// ---------- blog, quotes, podcast ----------

/* Blog header — essay title beside a tall forest photo, author row */
function blogHeader(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "modern");
  const { m, u, pal } = k;
  k.bg();
  const px = w * 0.56, pw = w - m - px;
  k.dots(px - u * 5, h - m - u * 13, 5, 4, u * 3, u * 0.5, pal.accent2, { opacity: 55 });
  k.photo("nature2", px, m, pw, h - m * 2, { shape: "round", rx: u * 3, name: "forest photo" });
  const cw = px - m - u * 8;
  const e = k.eyebrow("Field notes · Essay 14", m, m + u * 3, { size: u * 2.6, color: shade(pal.accent2, -0.2) });
  const t = k.head("The Sunday Reset", m, k.below(e, u * 2.5), { size: u * 15, width: cw, accent: { word: "Reset", color: pal.accent2 }, name: "title" });
  k.body("A calmer week starts with a slower Sunday, and three small rituals that take under an hour.", m, k.below(t, u * 3), { size: u * 3.8, width: cw, color: pal.muted });
  const ar = u * 5.6, ay = h - m - ar * 2;
  k.photo("portrait1", m, ay, ar * 2, ar * 2, { shape: "circle", focusY: 0.3, name: "author photo" });
  const n = k.body("Maya Chen", m + ar * 2 + u * 2.5, ay + u * 1.4, { size: u * 3.2, color: pal.ink, weight: 700 });
  k.body("6 min read · May 2026", m + ar * 2 + u * 2.5, k.below(n, u * 0.4), { size: u * 2.6, color: pal.muted });
  return k.build();
}

/* Pull quote — sage gradient, drawn quote marks, one handwritten word */
function pullQuote(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "editorial");
  const { m, u, pal } = k;
  k.bg(linear(160, "#f2f5ed", "#dce5d4"));
  k.circle(w - u * 4, u * 6, u * 26, pal.accent2, { opacity: 30, name: "sun" });
  quoteMark(k, m, h * 0.18, u * 12, pal.accent);
  const q = k.head("Rest is a feature, not a reward.", m, h * 0.18 + u * 17, { size: u * 9.5, width: k.cw, color: pal.ink, accent: { word: "a feature,", font: "Caveat", color: pal.accent, weight: 700 }, name: "quote" });
  const r = k.hr(m, k.below(q, u * 5), u * 10, pal.accent, u * 0.5);
  k.body("Maya Chen, from The Sunday Reset", m, k.below(r, u * 3), { size: u * 3, color: pal.ink, weight: 600 });
  k.hr(m, h - m - u * 7, k.cw, pal.ink, Math.max(1, u * 0.15), { opacity: 20 });
  k.body("@fieldnotes", m, h - m - u * 3.6, { size: u * 3, color: pal.muted });
  k.body("Essay 14  →", w - m, h - m - u * 3.6, { size: u * 3, color: pal.ink, weight: 600, align: "right" });
  return k.build();
}

/* Podcast cover — ember gradient, portrait in sound-wave rings */
function podCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "impact");
  const { m, u } = k;
  k.bg(linear(180, "#b8441a", "#5e1f08"));
  const cx = w / 2, cy = h * 0.38, r = u * 21;
  k.ellipse(cx - u * 46, cy - u * 46, u * 92, u * 92, radial("#ff9a5c", 0.35, 0), { name: "warm glow" });
  [5, 10, 15].forEach((d, i) => k.circle(cx, cy, r + u * d, "transparent", { stroke: "#ffd9c2", strokeWidth: u * 0.35, opacity: 50 - i * 15, name: "sound ring" }));
  avatar(k, "portrait2", cx, cy, r, u * 1.2, { focusY: 0.3, ringColor: "#fff1e6" });
  k.eyebrow("A podcast about slow work", 0, m - u * 4, { size: u * 2.8, width: w, align: "center", color: "#ffffff" });
  const t = k.head("THE QUIET BUILD", 0, cy + r + u * 16, { size: u * 13, width: w, align: "center", color: "#ffffff", tracking: 0.02, name: "title" });
  k.body("with Maya Chen  ·  new episodes every Tuesday", 0, k.below(t, u * 1.5), { size: u * 2.8, width: w, align: "center", color: "#ffe2cf" });
  return k.build();
}

/* Podcast episode — guest photo, waveform, episode pill */
function podEpisode(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "clean");
  const { m, u, pal } = k;
  k.bg(linear(160, "#1f1a55", "#100c2a"));
  k.glow(w * 0.88, h * 0.1, u * 42, pal.accent2, 0.18);
  const ep = k.pill("EP 12", m, m, { size: u * 3, bg: pal.accent, color: pal.onAccent });
  k.body("The Quiet Build", w - m, m + u * 3 * 0.62, { size: u * 3, color: pal.muted, align: "right", weight: 600 });
  const t = k.head("Pricing without panic", m, k.below(ep.box, u * 4), { size: u * 10, width: k.cw, color: pal.ink, accent: { word: "panic", color: pal.accent }, name: "title" });
  const py = k.below(t, u * 6), px = w * 0.44;
  k.photo("portrait4", px, py, w - m - px, h - m - py, { shape: "round", rx: u * 3, focusY: 0.3, name: "guest photo" });
  const lw = px - m - u * 5;
  const g1 = k.eyebrow("This week", m, py, { size: u * 3, color: pal.accent2 });
  const g2 = k.head("Jonas Beck", m, k.below(g1, u * 1.5), { size: u * 5, width: lw, color: pal.ink });
  k.body("Founder of Kiln Studio", m, k.below(g2, u * 1.2), { size: u * 3, width: lw, color: pal.muted });
  const bars = [0.35, 0.6, 0.9, 0.5, 0.75, 1, 0.55, 0.8, 0.4, 0.65, 0.3, 0.5];
  const bw = lw / (bars.length * 1.8), base = h - m - u * 12;
  bars.forEach((b, i) => {
    const bh = u * 7 * b;
    k.rect(m + i * bw * 1.8, base - bh / 2, bw, bh, pal.accent2, { rx: bw / 2, opacity: 85, name: "wave bar" });
  });
  k.body("41 min · listen anywhere", m, h - m - u * 3.6, { size: u * 3, color: pal.ink, weight: 600 });
  return k.build();
}

// ---------- streaming ----------

/* Stream screens — three gradient state cards with drawn icons */
function streamScreens(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "grotesk");
  const { m, u } = k;
  k.bg("#0d0d14");
  k.eyebrow("Stream overlay kit · 16:9", m, m, { size: u * 2.6, color: "#a2a2b0" });
  k.text("@mayamakes", w - m, m, { size: u * 2.6, font: k.pair.body, weight: 600, color: "#ffffff", align: "right" });
  const top = m + u * 8, ch = h - m - top, gap = u * 3, cw = (w - m * 2 - gap * 2) / 3;
  const cards: [string, string, string, string][] = [
    ["Starting soon", "grab a drink, 5 min", "#7b5cff", "#24145f"],
    ["Be right back", "stretch break", "#22b8a2", "#073b37"],
    ["Live now", "let's build a logo", "#ff4d6d", "#650a24"],
  ];
  cards.forEach(([flag, sub, c1, c2], i) => {
    const x = m + i * (cw + gap);
    k.rect(x, top, cw, ch, linear(180, [c1, 0], [c2, 0.62]), { rx: u * 3, shadow: softShadow(k, 1.2), name: `${flag} screen` });
    const ix = x + cw / 2, iy = top + ch * 0.3, ir = u * 7;
    k.glow(ix, iy, ir * 2.6, "#ffffff", 0.18);
    if (i === 0) {
      k.circle(ix, iy, ir, "transparent", { stroke: "#ffffff", strokeWidth: u * 0.7, name: "clock" });
      k.rect(ix - u * 0.35, iy - ir * 0.62, u * 0.7, ir * 0.62, "#ffffff", { rx: u * 0.35, name: "hand" });
      k.rect(ix - u * 0.35, iy - u * 0.35, ir * 0.5, u * 0.7, "#ffffff", { rx: u * 0.35, name: "hand" });
    } else if (i === 1) {
      k.rect(ix - ir * 0.62, iy - ir, ir * 0.42, ir * 2, "#ffffff", { rx: u * 0.8, name: "pause" });
      k.rect(ix + ir * 0.2, iy - ir, ir * 0.42, ir * 2, "#ffffff", { rx: u * 0.8, name: "pause" });
    } else {
      k.circle(ix, iy, ir, "transparent", { stroke: "#ffffff", strokeWidth: u * 0.7, name: "rec ring" });
      k.circle(ix, iy, ir * 0.5, "#ffffff", { name: "rec dot" });
    }
    const f = k.head(flag, x + u * 4.5, top + ch * 0.62, { size: u * 4.6, width: cw - u * 9, color: "#ffffff" });
    k.body(sub, x + u * 4.5, k.below(f, u * 1.2), { size: u * 2.6, width: cw - u * 9, color: "#ece8f6" });
  });
  return k.build();
}

/* Channel panels — three gradient panel buttons with drawn icons */
function panelRow(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "rounded");
  const { m, u, pal } = k;
  k.bg(linear(135, "#f3efff", "#e2d9ff"));
  k.blob(w * 0.94, h * 0.1, u * 22, "#d6c9ff", 4, { opacity: 80 });
  k.blob(w * 0.05, h * 0.94, u * 18, "#ffd3e6", 7, { opacity: 80 });
  const e = k.eyebrow("Twitch panels · 320 × 100", 0, m + u * 6, { size: u * 2.8, width: w, align: "center", color: pal.accent });
  const t = k.head("Panels for @mayamakes", 0, k.below(e, u * 2), { size: u * 9, width: w, align: "center", color: pal.ink, accent: { word: "@mayamakes", color: pal.accent } });
  const gap = u * 3, pw = (w - m * 2 - gap * 2) / 3, ph = u * 28, py = k.below(t, u * 9);
  const panels: [string, string, string][] = [["About me", "#8b6dff", "#5032e0"], ["Donate", "#ff5f9e", "#c41e62"], ["Schedule", "#25a891", "#0b6c5f"]];
  panels.forEach(([label, c1, c2], i) => {
    const x = m + i * (pw + gap);
    k.rect(x, py, pw, ph, linear(135, c1, c2), { rx: u * 3, shadow: softShadow(k, 1.4, c2), name: `${label} panel` });
    const ir = u * 7, ix = x + u * 4 + ir, iy = py + ph / 2;
    k.circle(ix, iy, ir, "#ffffff", { opacity: 22, name: "icon disc" });
    if (i === 0) {
      k.circle(ix, iy - ir * 0.28, ir * 0.3, "#ffffff", { name: "head" });
      k.arch(ix - ir * 0.5, iy + ir * 0.1, ir, ir * 0.48, "#ffffff", { name: "shoulders" });
    } else if (i === 1) icon(k, HEART, ix - ir * 0.55, iy - ir * 0.5, ir * 1.1, "#ffffff", { name: "heart" });
    else {
      k.circle(ix, iy, ir * 0.55, "transparent", { stroke: "#ffffff", strokeWidth: u * 0.5, name: "clock" });
      k.rect(ix - u * 0.25, iy - ir * 0.36, u * 0.5, ir * 0.36, "#ffffff", { name: "hand" });
      k.rect(ix - u * 0.25, iy - u * 0.25, ir * 0.3, u * 0.5, "#ffffff", { name: "hand" });
    }
    k.head(label, ix + ir + u * 2.5, iy - u * 5 * 0.6, { size: u * 5, color: "#ffffff" });
  });
  k.body("Swap the words, keep the colours", 0, py + ph + u * 7, { size: u * 2.8, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* Highlight covers — four circle photos with rings, script title */
function highlightCovers(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "classic");
  const { m, u, pal } = k;
  k.bg();
  k.glow(w / 2, 0, u * 50, pal.accent2, 0.28);
  const e = k.eyebrow("Story highlight covers", 0, m, { size: u * 2.6, width: w, align: "center", color: shade(pal.accent, -0.2) });
  const t = k.text("my highlights", 0, k.below(e, u), { size: u * 11, font: "Dancing Script", weight: 700, color: pal.ink, width: w, align: "center", name: "title" });
  const d = u * 22, top = k.below(t, u * 4);
  const items: [string, string][] = [["travel4", "Travel"], ["food3", "Food"], ["fashion2", "Style"], ["beauty3", "Glow"]];
  items.forEach(([key, label], i) => {
    const cx = i % 2 ? w * 0.7 : w * 0.3;
    const cy = top + d / 2 + Math.floor(i / 2) * (d + u * 12);
    k.circle(cx, cy, d / 2 + u * 1.8, "transparent", { stroke: pal.accent2, strokeWidth: u * 0.5, name: "ring" });
    k.photo(key, cx - d / 2, cy - d / 2, d, d, { shape: "circle", name: `${label} cover` });
    k.text(label, cx - u * 15, cy + d / 2 + u * 3.6, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink, upper: true, tracking: 0.16, width: u * 30, align: "center" });
  });
  return k.build();
}

// ---------- personal brand ----------

/* Monogram — deep green, gold double ring, serif initials */
function monogram(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "luxe");
  const { u } = k;
  const gold = "#d9b26a";
  k.bg(linear(160, "#173a33", "#0c1f1b"));
  const cx = w / 2, cy = h * 0.42, r = u * 21;
  k.glow(cx, cy, u * 46, gold, 0.14);
  k.circle(cx, cy, r, "transparent", { stroke: gold, strokeWidth: u * 0.45, name: "outer ring" });
  k.circle(cx, cy, r - u * 2, "transparent", { stroke: gold, strokeWidth: u * 0.15, opacity: 70, name: "inner ring" });
  const s = u * 17;
  k.text("MC", 0, cy - s * 0.64, { size: s, font: k.pair.display, weight: 600, color: "#ecd29b", width: w, align: "center", tracking: 0.04, name: "initials" });
  k.star(cx - r - u * 1.4, cy - u * 1.4, u * 2.8, u * 2.8, gold, 4, 0.4, { name: "spark" });
  k.star(cx + r - u * 1.4, cy - u * 1.4, u * 2.8, u * 2.8, gold, 4, 0.4, { name: "spark" });
  const n = k.text("MAYA CHEN", 0, cy + r + u * 9, { size: u * 4.2, font: k.pair.body, weight: 600, color: "#f3ead7", tracking: 0.42, width: w, align: "center", name: "name" });
  k.text("Design studio · Lisbon · Est. 2019", 0, k.below(n, u * 2.2), { size: u * 2.2, font: k.pair.body, weight: 500, color: "#b9c7bf", tracking: 0.24, width: w, align: "center", upper: true });
  return k.build();
}

/* Media kit cover — fashion photo melting into black, name + stat row */
function kitCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "fashion");
  const { m, u, pal } = k;
  k.bg("#111111");
  const ph = h * 0.66;
  k.photo("fashion4", 0, 0, w, ph, { focusY: 0.28, name: "creator photo" });
  k.scrim(0, ph * 0.5, w, ph * 0.5 + 2, "#111111", "bottom", 1);
  k.scrim(0, 0, w, h * 0.16, "#111111", "top", 0.6);
  k.eyebrow("Media kit 2026", m, m, { size: u * 2.8, color: "#ffffff" });
  k.text("avalaurent.com", w - m, m, { size: u * 2.8, font: k.pair.body, weight: 600, color: "#ffffff", align: "right" });
  const t = k.head("Ava Laurent", m, h * 0.53, { size: u * 13, color: "#ffffff", name: "name" });
  k.rect(m, k.below(t, u * 1), u * 10, u * 0.6, pal.accent, { name: "accent bar" });
  const n = k.body("Slow fashion, city style and honest reviews from Paris", m, k.below(t, u * 4), { size: u * 2.8, width: k.cw, color: "#c9c3ba" });
  const r = k.hr(m, k.below(n, u * 5), k.cw, "#ffffff", Math.max(1, u * 0.15), { opacity: 28 });
  const stats: [string, string][] = [["480K", "followers"], ["6.8%", "engagement"], ["62%", "women 25–34"]];
  const colW = k.cw / 3;
  stats.forEach(([v, l], i) => {
    const num = k.head(v, m + i * colW, k.below(r, u * 4), { size: u * 7, color: "#ffffff" });
    k.body(l, m + i * colW, k.below(num, u * 0.6), { size: u * 2.8, color: "#a59f95", upper: true, tracking: 0.12 });
  });
  return k.build();
}

/* Reach stats — rose cards with big serif numbers and progress bars */
function kitStats(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "royal");
  const { m, u, pal } = k;
  k.bg(linear(180, "#fbf4f1", "#f4e6e1"));
  k.glow(w * 0.92, h * 0.04, u * 40, pal.accent2, 0.32);
  const e = k.eyebrow("Media kit · Q3 2026", m, m, { size: u * 2.8, color: pal.accent });
  const t = k.head("The numbers", m, k.below(e, u * 1.5), { size: u * 8, color: pal.ink, accent: { word: "numbers", color: pal.accent }, name: "title" });
  const ar = u * 6.5;
  avatar(k, "portrait1", w - m - ar, m + ar, ar, u * 0.9, { shadow: true });
  const footY = h - m - u * 2.8 * 1.2;
  const top = k.below(t, u * 6), gap = u * 3;
  const ch = (footY - u * 5 - top - gap * 2) / 3;
  const stats: [string, string, string, number][] = [
    ["480K", "Followers", "across Instagram and TikTok", 0.82],
    ["6.8%", "Engagement", "three times the niche average", 0.68],
    ["62%", "Women 25–34", "my core audience", 0.62],
  ];
  stats.forEach(([v, l, d, p], i) => {
    const y = top + i * (ch + gap);
    k.rect(m, y, k.cw, ch, "#ffffff", { rx: u * 3, shadow: softShadow(k, 0.8), name: "stat card" });
    k.head(v, m + u * 5, y + ch / 2 - u * 8 * 0.62, { size: u * 8, color: pal.accent });
    const lx = m + u * 40, lw = w - m - u * 5 - lx;
    const lab = k.text(l, lx, y + ch / 2 - u * 6.5, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, upper: true, tracking: 0.14 });
    const desc = k.body(d, lx, k.below(lab, u * 0.8), { size: u * 2.8, width: lw, color: pal.muted });
    const by = k.below(desc, u * 2.2);
    k.rect(lx, by, lw, u * 1, "#f1e2df", { rx: u * 0.5, name: "bar track" });
    k.rect(lx, by, lw * p, u * 1, linear(90, pal.accent2, pal.accent), { rx: u * 0.5, name: "bar" });
  });
  k.body("hello@avalaurent.com  ·  @ava.laurent", 0, footY, { size: u * 2.8, width: w, align: "center", color: pal.ink, weight: 600 });
  return k.build();
}

/* Link-in-bio — soft gradient, avatar, four white link buttons */
function linkpage(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "friendly");
  const { m, u, pal } = k;
  k.bg(linear(180, "#d9ccff", "#ffd9e8"));
  k.blob(w * 0.96, h * 0.07, u * 28, "#ffffff", 5, { opacity: 35 });
  k.blob(w * 0.03, h * 0.9, u * 30, "#ffffff", 9, { opacity: 30 });
  const r = u * 17, cy = h * 0.12 + r;
  avatar(k, "portrait3", w / 2, cy, r, u * 1.2, { shadow: true, focusY: 0.28 });
  const n = k.head("Maya Chen", 0, cy + r + u * 5, { size: u * 8, width: w, align: "center", color: pal.ink, name: "name" });
  const b = k.body("Designer · slow-living notes from Lisbon", 0, k.below(n, u * 1.2), { size: u * 3.4, width: w, align: "center", color: shade(pal.muted, -0.3) });
  const links: [string, string][] = [
    ["New video: my 5 AM reset", pal.accent],
    ["Free Notion life planner", "#e8337f"],
    ["Warm film presets", "#e98a00"],
    ["Book a 1:1 portfolio call", "#0f9d7a"],
  ];
  const bh = u * 15, gap = u * 3.6;
  let y = k.below(b, u * 9);
  for (const [label, c] of links) {
    k.rect(m, y, k.cw, bh, "#ffffff", { rx: bh / 2, shadow: softShadow(k, 0.7, "#5b3df5"), name: `${label} link` });
    k.circle(m + bh / 2, y + bh / 2, bh * 0.28, c, { name: "link dot" });
    icon(k, CHEVRON, w - m - bh / 2 - u * 1.6, y + bh / 2 - u * 1.6, u * 3.2, "transparent", { stroke: pal.muted, strokeWidth: u * 0.45, name: "chevron" });
    k.text(label, m, y + (bh - u * 3.4 * 1.2) / 2, { size: u * 3.4, font: k.pair.body, weight: 600, color: pal.ink, width: k.cw, align: "center" });
    y += bh + gap;
  }
  k.body("maya.co  ·  @maya.makes", 0, h - m - u * 5, { size: u * 3.4, width: w, align: "center", color: pal.ink, weight: 600 });
  return k.build();
}

/* Tap card — dark NFC card on a light desk, QR built from squares */
function tapCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "grotesk");
  const { u, pal } = k;
  k.bg(linear(135, "#eef2f7", "#dbe3ee"));
  k.dots(u * 6, u * 6, 7, 4, u * 3.2, u * 0.4, "#9aa8bd", { opacity: 60 });
  const cw = w * 0.7, ch = cw / 1.72, x = (w - cw) / 2, y = h * 0.075, pad = u * 6.5;
  k.rect(x, y, cw, ch, linear(135, "#1f2846", "#0b0f1d"), { rx: u * 3.5, shadow: softShadow(k, 2.2, "#0b1530"), name: "card" });
  k.glow(x + cw * 0.86, y + ch * 0.12, ch * 0.6, "#4f7cff", 0.32);
  // NFC waves
  for (let i = 0; i < 3; i++) {
    const s = u * (3 + i * 2.2);
    k.path(x + cw - pad - u * 8 + i * u * 1.6, y + pad + u * 4 - s / 2, s / 2, s, `M0 0 C${Math.round(s * 0.66)} ${Math.round(s * 0.2)} ${Math.round(s * 0.66)} ${Math.round(s * 0.8)} 0 ${Math.round(s)}`, "transparent", { stroke: "#8fb0ff", strokeWidth: u * 0.5, name: "nfc wave", opacity: 90 - i * 20 });
  }
  const role = k.eyebrow("Product designer", x + pad, y + pad, { size: u * 2.8, color: "#8fb0ff" });
  k.head("Maya Chen", x + pad, k.below(role, u * 1.2), { size: u * 8.5, color: "#ffffff", name: "name" });
  const c2 = k.body("+351 912 000 145", x + pad, y + ch - pad - u * 3.2 * 1.2, { size: u * 3.2, color: "#c7cfe2" });
  k.body("hello@maya.co", x + pad, k.top(c2) - u * 1 - u * 3.2 * 1.2, { size: u * 3.2, color: "#c7cfe2" });
  // QR
  const qs = u * 23, qx = x + cw - pad - qs, qy = y + ch - pad - qs, qp = u * 1.6, n = 11, c = (qs - qp * 2) / n;
  k.rect(qx, qy, qs, qs, "#ffffff", { rx: u * 1.4, name: "qr" });
  const ink = "#0f1424";
  const finder = (fx: number, fy: number) => {
    k.rect(qx + qp + fx * c, qy + qp + fy * c, c * 3, c * 3, ink, { rx: c * 0.4, name: "qr finder" });
    k.rect(qx + qp + (fx + 0.5) * c, qy + qp + (fy + 0.5) * c, c * 2, c * 2, "#ffffff", { rx: c * 0.3, name: "qr finder" });
    k.rect(qx + qp + (fx + 1) * c, qy + qp + (fy + 1) * c, c, c, ink, { name: "qr finder" });
  };
  finder(0, 0); finder(n - 3, 0); finder(0, n - 3);
  let s = 7;
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
    const inFinder = (gx < 4 && gy < 4) || (gx > n - 5 && gy < 4) || (gx < 4 && gy > n - 5);
    s = (s * 9301 + 49297) % 233280;
    if (inFinder || s / 233280 < 0.52) continue;
    k.rect(qx + qp + gx * c, qy + qp + gy * c, c, c, ink, { name: "qr cell" });
  }
  k.body("Tap your phone on the card, or scan the code to save my contact.", 0, y + ch + u * 5, { size: u * 3.2, width: w, align: "center", color: shade(pal.muted, -0.25) });
  return k.build();
}

// ---------- creator products ----------

/* Course card — studio photo, title, numbered modules, enrol button */
function coursePromo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "clean");
  const { m, u, pal } = k;
  k.bg();
  const ph = h * 0.27;
  const photo = k.photo("workspace2", m, m, k.cw, ph, { shape: "round", rx: u * 3, name: "studio photo" });
  k.pill("4-week live course", m + u * 3, m + u * 3, { size: u * 2.8, bg: "#ffffff", color: pal.ink });
  const t = k.head("Master type systems", m, k.below(photo, u * 6), { size: u * 8, width: k.cw, color: pal.ink, accent: { word: "type", color: pal.accent }, name: "title" });
  const meta = k.body("Starts Jan 12  ·  Live on Zoom  ·  40 seats", m, k.below(t, u * 2), { size: u * 2.8, color: pal.muted });
  const mods: [string, string][] = [
    ["Taste and principles", "Scale, contrast, rhythm"],
    ["Systems that scale", "Tokens, grids, components"],
    ["A portfolio that hires", "Case studies people finish"],
  ];
  let y = k.below(meta, u * 6);
  const rh = u * 11;
  mods.forEach(([a, b], i) => {
    const cy = y + rh / 2;
    k.circle(m + u * 4, cy, u * 4, pal.accent2, { name: "module dot" });
    k.text(`0${i + 1}`, m + u * 4, cy - u * 2.8 * 0.6, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, align: "center" });
    const ta = k.text(a, m + u * 12, cy - u * 4, { size: u * 3.4, font: k.pair.body, weight: 700, color: pal.ink });
    k.body(b, m + u * 12, k.below(ta, u * 0.4), { size: u * 2.8, color: pal.muted });
    if (i < mods.length - 1) k.hr(m + u * 12, y + rh + u * 0.5, k.cw - u * 12, pal.ink, Math.max(1, u * 0.12), { opacity: 14 });
    y += rh + u * 1;
  });
  const cta = k.pill("Enroll now · $290", m, h - m - u * 3.4 * 2.44, { size: u * 3.4, bg: pal.accent, color: pal.onAccent, shadow: softShadow(k, 0.8, pal.accent) });
  k.body("Early bird until Dec 31", w - m, k.top(cta.box) + (cta.h - u * 2.8 * 1.2) / 2, { size: u * 2.8, color: pal.muted, align: "right" });
  return k.build();
}

/* eBook — book mockup with photo cover, headline + download button */
function ebookCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "vintage");
  const { m, u, pal } = k;
  k.bg();
  const bw = u * 50, bh = bw * 1.36, bx = (w - bw) / 2, by = m;
  k.circle(w / 2, by + bh * 0.45, u * 38, pal.accent2, { opacity: 30, name: "sun" });
  k.rect(bx, by, bw, bh, "#f8f2e4", { rx: u * 0.8, shadow: softShadow(k, 2.2), name: "book" });
  k.photo("coffee3", bx, by, bw, bh * 0.56, { name: "cover photo" });
  k.rect(bx, by, u * 3, bh, linear(90, ["#000000", 0, 0.28], ["#000000", 1, 0]), { name: "spine shade" });
  k.head("Slow Mornings", bx + u * 5, by + bh * 0.56 + u * 4, { size: u * 6, width: bw - u * 9, color: pal.ink, name: "cover title" });
  k.text("Maya Chen", bx + u * 5, by + bh - u * 5 - u * 2.8 * 1.2, { size: u * 2.8, font: k.pair.body, weight: 600, color: pal.accent, upper: true, tracking: 0.16 });
  const e = k.eyebrow("Free guide · 68 pages", 0, by + bh + u * 7, { size: u * 2.8, width: w, align: "center", color: pal.accent });
  const t = k.head("Start the day like you mean it.", m, k.below(e, u * 1.5), { size: u * 6, width: k.cw, align: "center", color: pal.ink, name: "headline" });
  k.pill("Download the free guide", w / 2, k.below(t, u * 4), { size: u * 2.8, anchor: "center", bg: pal.ink, color: pal.bg });
  return k.build();
}

/* Checklist — mint card of tick rows, blobs, download button */
function checklistMagnet(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "rounded");
  const { m, u, pal } = k;
  k.bg();
  k.blob(w * 0.9, h * 0.1, u * 24, pal.accent2, 2, { opacity: 75 });
  k.blob(0, h * 0.52, u * 18, "#bfe9d6", 6);
  const e = k.eyebrow("Free checklist", m, m + u * 2, { size: u * 2.8, color: pal.accent });
  const t = k.head("The 10-minute Sunday reset", m, k.below(e, u * 1.5), { size: u * 8.5, width: k.cw * 0.86, color: pal.ink, accent: { word: "Sunday", color: pal.accent }, name: "title" });
  const rows = ["Clear the desk and the inbox", "Pick three priorities", "Prep two lunches", "Move for twenty minutes", "Phone off by 10 PM"];
  const rh = u * 10, pad = u * 5, cy = k.below(t, u * 6), ch = rows.length * rh + pad * 2;
  k.rect(m, cy, k.cw, ch, "#ffffff", { rx: u * 3, shadow: softShadow(k, 1), name: "card" });
  rows.forEach((row, i) => {
    const ry = cy + pad + i * rh, s = u * 5.4, bx = m + u * 6, byy = ry + (rh - s) / 2;
    const done = i < 2;
    k.rect(bx, byy, s, s, done ? pal.accent : "transparent", { rx: u * 1.4, stroke: done ? undefined : pal.accent, strokeWidth: done ? undefined : u * 0.4, name: "checkbox" });
    if (done) icon(k, TICK, bx + s * 0.15, byy + s * 0.15, s * 0.7, "transparent", { stroke: "#ffffff", strokeWidth: u * 0.6, name: "tick" });
    k.text(row, m + u * 16, ry + (rh - u * 3.4 * 1.2) / 2, { size: u * 3.4, font: k.pair.body, weight: done ? 400 : 500, color: done ? pal.muted : pal.ink });
    if (i < rows.length - 1) k.hr(m + u * 16, ry + rh, k.cw - u * 22, "#dbeee5", Math.max(1, u * 0.15));
  });
  const cta = k.pill("Get the free PDF", m, cy + ch + u * 6, { size: u * 3.4, bg: pal.accent, color: pal.onAccent });
  k.body("Printable · A4 + Letter", w - m, k.top(cta.box) + (cta.h - u * 2.8 * 1.2) / 2, { size: u * 2.8, color: pal.muted, align: "right" });
  return k.build();
}

// ---------- speaking & proof ----------

/* Host intro — photo panel left, name, bio and stats right */
function hostSlide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "editorial");
  const { m, u, pal } = k;
  k.bg();
  const pw = w * 0.4;
  k.photo("portrait2", 0, 0, pw, h, { focusY: 0.3, name: "host photo" });
  k.dots(w - m - u * 15, m, 6, 4, u * 3, u * 0.45, pal.accent2, { opacity: 60 });
  const x = pw + u * 9, cw = w - m - x;
  const e = k.eyebrow("Meet your host", x, m + u * 4, { size: u * 3, color: shade(pal.accent, -0.22) });
  const n = k.head("Maya Chen", x, k.below(e, u * 1.5), { size: u * 14, color: pal.ink, name: "name" });
  const b = k.body("Designer with 480k followers, two exits and a soft spot for tidy systems.", x, k.below(n, u * 2), { size: u * 3.6, width: cw, color: pal.muted });
  const r = k.hr(x, k.below(b, u * 5), cw, pal.ink, Math.max(1, u * 0.15), { opacity: 18 });
  const stats: [string, string][] = [["12 yrs", "in product"], ["480k", "followers"], ["40+", "talks"]];
  const colW = cw / 3;
  stats.forEach(([v, l], i) => {
    const num = k.head(v, x + i * colW, k.below(r, u * 4), { size: u * 7.5, color: i === 0 ? pal.accent : pal.ink });
    k.body(l, x + i * colW, k.below(num, u * 0.5), { size: u * 3, color: pal.muted, upper: true, tracking: 0.1 });
  });
  k.pill("Live · Thu 6 PM CET", x, h - m - u * 3 * 2.44, { size: u * 3, bg: shade(pal.accent, -0.22), color: pal.onAccent });
  return k.build();
}

/* Speaker one-sheet — full-bleed portrait, deep plum scrim, date pill */
function speakerSheet(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "elegant");
  const { m, u, pal } = k;
  k.bg("#1b1226");
  k.photo("fashion1", 0, 0, w, h, { focusY: 0.25, name: "speaker photo" });
  k.scrim(0, h * 0.36, w, h * 0.64, "#1b1226", "bottom", 0.97);
  k.scrim(0, 0, w, h * 0.2, "#1b1226", "top", 0.55);
  k.eyebrow("Keynote speaker", m, m, { size: u * 2.8, color: "#ffffff" });
  k.text("Design Week Lisbon", w - m, m, { size: u * 2.8, font: k.pair.body, weight: 600, color: "#ffffff", align: "right" });
  const n = k.head("Ada Okafor", m, h * 0.6, { size: u * 12, color: "#ffffff", name: "name" });
  const tp = k.head("“Design for people in a hurry”", m, k.below(n, u * 1.5), { size: u * 5, width: k.cw, color: "#ffd1e1", name: "topic" });
  k.pill("Oct 14  ·  Main stage  ·  10:30", m, k.below(tp, u * 4), { size: u * 2.8, bg: pal.accent, color: pal.onAccent });
  k.hr(m, h - m - u * 6.5, k.cw, "#ffffff", Math.max(1, u * 0.15), { opacity: 25 });
  k.body("40+ stages  ·  TEDx Porto  ·  hello@adaokafor.com", m, h - m - u * 3.4, { size: u * 2.8, width: k.cw, color: "#d9cbd6" });
  return k.build();
}

/* Testimonial — terracotta, cream card, stars, avatar row */
function clientQuote(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "classic");
  const { m, u, pal } = k;
  k.bg(linear(160, "#b24f29", "#7f3418"));
  k.glow(w * 0.08, h * 0.04, u * 40, "#ffb38a", 0.25);
  const e = k.eyebrow("Kind words", 0, m - u, { size: u * 3, width: w, align: "center", color: "#ffffff" });
  const cy = k.below(e, u * 4), ch = h - m - cy, pad = u * 7;
  k.rect(m, cy, k.cw, ch, "#fff8f1", { rx: u * 3, shadow: softShadow(k, 1.6, "#3b1405"), name: "card" });
  quoteMark(k, w - m - pad - u * 14, cy + pad, u * 8, "#f0d7c6");
  const s = u * 4.4;
  for (let i = 0; i < 5; i++) k.star(m + pad + i * s * 1.25, cy + pad, s, s, "#e39b2d", 5, 0.45, { name: "star" });
  k.head("Maya saw the story we couldn't see ourselves, and told it better than we ever had.", m + pad, cy + pad + s + u * 4, { size: u * 6.2, width: k.cw - pad * 2, color: pal.ink, name: "quote" });
  const r = u * 5.5, ay = cy + ch - pad - r * 2;
  k.photo("portrait4", m + pad, ay, r * 2, r * 2, { shape: "circle", focusY: 0.3, name: "client photo" });
  const nm = k.text("Lena Hale", m + pad + r * 2 + u * 3, ay + u * 0.8, { size: u * 3, font: k.pair.body, weight: 700, color: pal.ink });
  k.body("Founder, Hale & Co. · rebrand 2026", m + pad + r * 2 + u * 3, k.below(nm, u * 0.4), { size: u * 3, color: pal.muted });
  return k.build();
}

/* Results card — huge lime metric, revenue curve in a dark card */
function resultsCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "condensed");
  const { m, u, pal } = k;
  k.bg(linear(135, "#13261f", "#0a1611"));
  const e = k.eyebrow("Case study · Hale & Co.", m, m + u * 8, { size: u * 2.6, color: pal.accent });
  const num = k.head("+212%", m - u * 0.5, k.below(e, u * 1), { size: u * 30, color: pal.accent, name: "metric" });
  const cap = k.body("Email revenue in 90 days, without a single discount code.", m, k.below(num, u * 0.5), { size: u * 3.8, width: w * 0.42 - m, color: pal.ink });
  k.pill("Read the 5-min breakdown  →", m, k.below(cap, u * 5), { size: u * 2.6, bg: pal.ink, color: pal.bg });
  const x = w * 0.5, y = m, cw = w - m - x, ch = h - m * 2, pad = u * 5;
  k.rect(x, y, cw, ch, pal.surface, { rx: u * 3, name: "chart card" });
  k.body("Monthly email revenue", x + pad, y + pad, { size: u * 2.6, color: pal.muted });
  const gx = x + pad, gy = y + pad + u * 9, gw = cw - pad * 2, gh = ch - pad * 2 - u * 15;
  for (let i = 0; i < 4; i++) k.hr(gx, gy + (gh / 3) * i, gw, pal.ink, Math.max(1, u * 0.12), { opacity: 10 });
  const pts: [number, number][] = [[0, 0.1], [0.14, 0.16], [0.28, 0.13], [0.42, 0.3], [0.56, 0.42], [0.7, 0.38], [0.84, 0.66], [1, 0.92]];
  k.path(gx, gy, gw, gh, curveD(pts, gw, gh, true), linear(180, [pal.accent, 0, 0.42], [pal.accent, 1, 0]), { name: "area" });
  k.path(gx, gy, gw, gh, curveD(pts, gw, gh, false), "transparent", { stroke: pal.accent, strokeWidth: u * 0.7, name: "line" });
  const ex = gx + gw, ey = gy + gh * (1 - 0.92);
  k.circle(ex, ey, u * 3.2, pal.accent, { opacity: 25, name: "end halo" });
  k.circle(ex, ey, u * 1.4, pal.accent, { name: "end dot" });
  ["Jan", "Feb", "Mar"].forEach((mo, i) => {
    const lx = gx + (gw / 2) * i;
    k.body(mo, lx, gy + gh + u * 2.5, { size: u * 2.6, color: pal.muted, align: i === 0 ? "left" : i === 1 ? "center" : "right" });
  });
  return k.build();
}

// ---------- about me & life ----------

/* About me — arch photo, circle inset, script hello, three facts */
function aboutMe(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "friendly");
  const { m, u, pal } = k;
  k.bg();
  k.dots(w - m - u * 16, m, 6, 6, u * 3.2, u * 0.5, pal.accent2);
  const aw = k.cw * 0.68, ah = h * 0.5;
  k.photo("yoga2", m, m, aw, ah, { shape: "arch", focusY: 0.4, name: "main photo" });
  const r = u * 14, ccx = m + k.cw * 0.8, ccy = m + ah * 0.78;
  k.blob(ccx + u * 3, ccy - u * 2, r * 1.3, pal.accent2, 5, { opacity: 70 });
  avatar(k, "beach3", ccx, ccy, r, u * 1.2, { shadow: true, focusY: 0.5 });
  const t = k.head("hello, I'm Maya", m, m + ah + u * 6, { size: u * 11, width: k.cw, color: pal.ink, accent: { word: "hello,", font: "Caveat", color: pal.accent, weight: 700 }, name: "hello" });
  const facts = ["Lisbon-based, working worldwide", "Ex-agency, now independent", "Collector of film cameras (eleven so far)"];
  let y = k.below(t, u * 4);
  for (const f of facts) {
    k.circle(m + u * 1.3, y + u * 3.4 * 0.62, u * 1.3, pal.accent, { name: "bullet" });
    const tx = k.body(f, m + u * 5, y, { size: u * 3.4, width: k.cw - u * 5, color: pal.ink });
    y = k.below(tx, u * 2);
  }
  return k.build();
}

/* Day in my life — warm gradient, photo stops on a vertical rail */
function dayTimeline(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "modern");
  const { m, u, pal } = k;
  k.bg(linear(180, "#fff6ec", "#ffe2c9"));
  k.glow(w * 0.95, h * 0.02, u * 40, pal.accent2, 0.35);
  const e = k.eyebrow("Tuesday · slow edition", m, m, { size: u * 2.6, color: shade(pal.accent, -0.3) });
  const t = k.head("A day in my life", m, k.below(e, u * 1.5), { size: u * 11, color: pal.ink, accent: { word: "life", color: pal.accent }, name: "title" });
  const stops: [string, string, string][] = [
    ["6:30 AM", "Run, then espresso on the balcony", "coffee1"],
    ["9:00 AM", "Two deep-work blocks, phone away", "workspace3"],
    ["1:00 PM", "Yoga in the park with Inês", "yoga3"],
    ["9:30 PM", "Film, tea and lights out", "city2"],
  ];
  const top = k.below(t, u * 7), r = u * 8.5, step = (h - m - top - r * 2) / (stops.length - 1);
  k.rect(m + r - u * 0.25, top + r, u * 0.5, step * (stops.length - 1), pal.accent2, { name: "rail" });
  const x = m + r * 2 + u * 6, cw = w - m - x;
  stops.forEach(([time, label, key], i) => {
    const cy = top + r + i * step;
    avatar(k, key, m + r, cy, r, u * 0.9, { shadow: true, focusY: 0.5 });
    const tm = k.eyebrow(time, x, cy - u * 6.5, { size: u * 2.6, color: shade(pal.accent, -0.3) });
    k.head(label, x, k.below(tm, u * 1), { size: u * 5, width: cw, color: pal.ink });
  });
  return k.build();
}

/* My setup — desk photo with numbered hotspots, gear list */
function deskSetup(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "grotesk");
  const { m, u, pal } = k;
  k.bg(linear(135, "#16161c", "#0b0b0f"));
  const px = w * 0.46, pw = w - m - px, ph = h - m * 2;
  k.glow(px + pw / 2, h / 2, h * 0.6, pal.accent2, 0.14);
  k.photo("workspace4", px, m, pw, ph, { shape: "round", rx: u * 3, name: "desk photo" });
  const spots: [number, number][] = [[0.3, 0.42], [0.64, 0.36], [0.8, 0.72]];
  spots.forEach(([fx, fy], i) => {
    const cx = px + pw * fx, cy = m + ph * fy;
    k.circle(cx, cy, u * 5.2, "transparent", { stroke: pal.accent, strokeWidth: u * 0.3, opacity: 70, name: "hotspot ring" });
    k.circle(cx, cy, u * 3.4, pal.accent, { shadow: softShadow(k, 0.8), name: "hotspot" });
    k.text(String(i + 1), cx, cy - u * 2.6 * 0.6, { size: u * 2.6, font: k.pair.body, weight: 800, color: pal.onAccent, align: "center" });
  });
  const cw = px - m - u * 6;
  const e = k.eyebrow("My setup · 2026", m, m + u * 4, { size: u * 2.6, color: pal.accent });
  const t = k.head("The desk that pays the bills", m, k.below(e, u * 2), { size: u * 8.5, width: cw, color: "#ffffff", name: "title" });
  const items = ["iMac 24\": the main screen", "MacBook Pro 14\": travel rig", "Magic Mouse: yes, really"];
  let y = k.below(t, u * 6);
  items.forEach((it, i) => {
    k.circle(m + u * 2.6, y + u * 3.4 * 0.6, u * 2.6, "transparent", { stroke: pal.accent, strokeWidth: u * 0.3, name: "num ring" });
    k.text(String(i + 1), m + u * 2.6, y + u * 3.4 * 0.6 - u * 2.6 * 0.6, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.accent, align: "center" });
    const tx = k.body(it, m + u * 8, y, { size: u * 3.4, width: cw - u * 8, color: "#e6e6ee" });
    y = k.below(tx, u * 3);
  });
  k.body("Full gear list at maya.co/setup", m, h - m - u * 3, { size: u * 2.6, color: pal.muted });
  return k.build();
}

/* Reading now — drawn book, progress bar, serif quote, handwritten note */
function readingNow(w: number, h: number): VecObject[] {
  const k = kit(w, h, "ocean", "elegant");
  const { m, u, pal } = k;
  k.bg();
  const bx = m + u * 2, by = m + u * 3, bw = u * 38, bh = u * 54;
  k.circle(bx + bw * 0.55, by + bh * 0.5, u * 31, pal.accent2, { opacity: 22, name: "sun" });
  k.rect(bx + u * 1.4, by + u * 1.4, bw, bh, "#d3e0e8", { rx: u * 0.8, name: "pages" });
  k.rect(bx, by, bw, bh, linear(160, "#1f6f9e", "#0d3a57"), { rx: u * 0.8, shadow: softShadow(k, 1.6), name: "book" });
  k.rect(bx, by, u * 2.4, bh, linear(90, ["#000000", 0, 0.3], ["#000000", 1, 0]), { name: "spine shade" });
  k.head("The Quiet Hours", bx + u * 5, by + u * 7, { size: u * 7.5, width: bw - u * 9, color: "#f6efe3", name: "cover title" });
  k.hr(bx + u * 5, by + bh - u * 12, u * 8, pal.accent2, u * 0.5);
  k.text("Elena Marsh", bx + u * 5, by + bh - u * 9, { size: u * 2.6, font: k.pair.body, weight: 600, color: "#cfe1ec", upper: true, tracking: 0.18 });
  const x = bx + bw + u * 9, cw = w - m - x;
  const e = k.eyebrow("Currently reading", x, by + u * 12, { size: u * 2.6, color: pal.accent });
  const a = k.body("Essays on attention, book 9 of 24 this year", x, k.below(e, u * 2), { size: u * 2.6, width: cw, color: shade(pal.muted, -0.25) });
  const pb = k.below(a, u * 4);
  k.rect(x, pb, cw, u * 1.2, "#d3e0e8", { rx: u * 0.6, name: "progress track" });
  k.rect(x, pb, cw * 0.46, u * 1.2, pal.accent, { rx: u * 0.6, name: "progress" });
  k.body("Page 142 of 308", x, pb + u * 3.4, { size: u * 2.6, color: pal.ink, weight: 600 });
  const q = k.head("“Slow is not late. Slow is on purpose.”", m, by + bh + u * 9, { size: u * 7.5, width: k.cw, color: pal.ink, name: "quote" });
  k.text("underlined twice", w - m - u * 2, k.below(q, u * 2.5), { size: u * 7.5, font: "Caveat", weight: 700, color: "#c26b12", align: "right", rotation: -3 });
  k.hr(m, h - m - u * 6.5, k.cw, pal.ink, Math.max(1, u * 0.15), { opacity: 18 });
  k.body("Reading list on the blog  ·  @maya.reads", m, h - m - u * 3.2, { size: u * 2.6, color: pal.muted });
  return k.build();
}

/* Tool stack — four white rows with gradient app tiles */
function toolStack(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "heavy");
  const { m, u, pal } = k;
  k.bg(linear(160, "#f7f6f2", "#eae8e1"));
  const t = k.head("Four tabs I never close", m, m, { size: u * 6.5, width: k.cw, color: pal.ink, accent: { word: "never", color: "#e4533c" }, name: "title" });
  const tools: [string, string, string, string, string][] = [
    ["Figma", "F", "Design and prototypes", "#ff7262", "#a259ff"],
    ["Notion", "N", "Notes, plans, everything", "#4a4a4a", "#111111"],
    ["Linear", "L", "Shipping on a schedule", "#7c83ff", "#3b40c4"],
    ["Raycast", "R", "Launcher and snippets", "#ff6b6b", "#c4161c"],
  ];
  const rh = u * 16, gap = u * 2.6;
  let y = k.below(t, u * 5);
  for (const [name, letter, desc, c1, c2] of tools) {
    k.rect(m, y, k.cw, rh, "#ffffff", { rx: u * 3, shadow: softShadow(k, 0.7), name: `${name} row` });
    const s = u * 11, ix = m + u * 2.5, iy = y + (rh - s) / 2;
    k.rect(ix, iy, s, s, linear(135, c1, c2), { rx: u * 2.2, name: `${name} tile` });
    k.text(letter, ix, iy + (s - u * 6.5 * 1.2) / 2, { size: u * 6.5, font: k.pair.display, color: "#ffffff", width: s, align: "center" });
    const tx = ix + s + u * 4;
    const nm = k.text(name, tx, y + rh / 2 - u * 4.9, { size: u * 4, font: k.pair.body, weight: 700, color: pal.ink });
    k.body(desc, tx, k.below(nm, u * 0.6), { size: u * 3, color: pal.muted });
    icon(k, CHEVRON, w - m - u * 7, y + rh / 2 - u * 1.6, u * 3.2, "transparent", { stroke: "#9a9a96", strokeWidth: u * 0.4, name: "chevron" });
    y += rh + gap;
  }
  return k.build();
}

/* Behind the scenes — taped print on dark espresso, handwritten caption */
function btsCandid(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "modern");
  const { m, u, pal } = k;
  k.bg(linear(180, "#30221b", "#1b120e"));
  k.glow(w / 2, h * 0.58, u * 62, pal.accent, 0.12);
  const e = k.eyebrow("Behind the scenes", 0, h * 0.07, { size: u * 2.8, width: w, align: "center", color: pal.accent });
  const t = k.head("The shoot before the shoot", m, k.below(e, u * 2), { size: u * 10, width: k.cw, align: "center", color: "#f6eadb", name: "title" });
  const px = m + u * 3, pw = w - px * 2, py = k.below(t, u * 7), pad = u * 4;
  const phH = (pw - pad * 2) * 1.1, prH = phH + pad + u * 16;
  k.rect(px, py, pw, prH, "#fbf6ee", { shadow: softShadow(k, 2.2), name: "print" });
  k.photo("wedding4", px + pad, py + pad, pw - pad * 2, phH, { name: "shoot photo" });
  k.text("take 14, golden hour in Sintra", px + pad, py + pad + phH + u * 4, { size: u * 6, font: "Caveat", weight: 700, color: "#3a2a22", width: pw - pad * 2, align: "center", name: "caption" });
  k.rect(px - u * 3, py - u * 2.5, u * 20, u * 5.5, "#e6d6bb", { rotation: -14, opacity: 88, name: "tape" });
  k.rect(w - px - u * 17, py - u * 2.5, u * 20, u * 5.5, "#e6d6bb", { rotation: 12, opacity: 88, name: "tape" });
  k.pill("Full story on the blog", w / 2, h - m - u * 2.8 * 2.44 - u * 2, { size: u * 2.8, anchor: "center", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Ask me anything — peach gradient, question-sticker card, avatar */
function amaCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "bubblegum", "rounded");
  const { m, u, pal } = k;
  k.bg(linear(165, "#ff9ec4", "#ffd36e"));
  k.blob(w * 0.94, h * 0.08, u * 26, "#ffffff", 3, { opacity: 30 });
  k.blob(w * 0.06, h * 0.93, u * 30, "#ffffff", 8, { opacity: 30 });
  const t = k.head("Ask me anything", m, h * 0.15, { size: u * 12, width: k.cw, align: "center", color: pal.ink, name: "title" });
  const cx = m + u * 2, cw = w - cx * 2, cy = k.below(t, u * 18), r = u * 12, pad = u * 6;
  k.rect(cx, cy, cw, u * 10, "#ffffff", { rx: u * 4, shadow: softShadow(k, 1.6, "#8a2d55"), name: "sticker" });
  const card = k.objs[k.objs.length - 1];
  avatar(k, "fashion2", w / 2, cy, r, u * 1.2, { focusY: 0.2 });
  const s = k.body("about design, Lisbon or my 5 AM routine", cx + pad, cy + r + u * 5, { size: u * 3.4, width: cw - pad * 2, align: "center", color: pal.muted });
  const fy = k.below(s, u * 5), fh = u * 20;
  k.rect(cx + pad, fy, cw - pad * 2, fh, "#f7eef3", { rx: u * 3, name: "answer field" });
  k.body("What's your favourite café in Lisbon?", cx + pad + u * 4, fy + (fh - u * 3.4 * 1.2 * 2) / 2, { size: u * 3.4, width: cw - pad * 2 - u * 8, color: "#7a5d76" });
  card.h = Math.round(fy + fh + pad - cy);
  const p = k.pill("Send me a question", w / 2, cy + card.h + u * 8, { size: u * 3.4, anchor: "center", bg: pal.ink, color: "#ffffff" });
  k.body("Answering the best ten on Friday", 0, k.below(p.box, u * 4), { size: u * 3.4, width: w, align: "center", color: pal.ink, weight: 600 });
  return k.build();
}

export const PERSONAL_TEMPLATES: Template[] = [
  { id: "per-vlog", name: "Vlog thumbnail", presetId: "yt", tags: ["youtube", "vlog", "thumbnail", "travel", "face"], palette: ["#ffd84d", "#241a33", "#e5482a"], build: vlogThumb },
  { id: "per-howto", name: "Before & after tutorial", presetId: "yt", tags: ["youtube", "tutorial", "how to", "before after", "photo edit"], palette: ["#133d3e", "#f2b880", "#ffffff"], build: tutorialThumb },
  { id: "per-worth", name: "Worth-it review", presetId: "yt", tags: ["youtube", "review", "product", "rating"], palette: ["#f6efe6", "#b8442c", "#e9b44c"], build: reviewThumb },
  { id: "per-top5", name: "Top-5 travel list", presetId: "yt", tags: ["youtube", "listicle", "number", "travel"], palette: ["#14223b", "#ffd166", "#ffffff"], build: listThumb },
  { id: "per-bloghead", name: "Essay header", presetId: "link", tags: ["blog", "header", "author", "essay", "diary"], palette: ["#ece4d6", "#1d1d1b", "#a84f2a"], build: blogHeader },
  { id: "per-pull", name: "Pull-quote card", presetId: "sq", tags: ["quote", "serif", "script", "mindful"], palette: ["#eef1ea", "#3f6b4f", "#c9a96e"], build: pullQuote },
  { id: "per-pod", name: "Podcast show cover", presetId: "sq", tags: ["podcast", "cover", "portrait", "artwork"], palette: ["#b8441a", "#5e1f08", "#ffffff"], build: podCover },
  { id: "per-ep", name: "Guest episode", presetId: "sq", tags: ["podcast", "guest", "episode", "interview"], palette: ["#1f1a55", "#ffcc4d", "#ff6b9a"], build: podEpisode },
  { id: "per-live", name: "Stream states trio", presetId: "link", tags: ["twitch", "overlay", "live", "stream"], palette: ["#0d0d14", "#7b5cff", "#ff4d6d"], build: streamScreens },
  { id: "per-panels", name: "Channel panels", presetId: "link", tags: ["twitch", "panels", "buttons", "stream"], palette: ["#f3efff", "#5b3df5", "#ff5f9e"], build: panelRow },
  { id: "per-covers", name: "Highlight covers", presetId: "sq", tags: ["instagram", "highlights", "story", "covers"], palette: ["#f6efe6", "#2b211c", "#e9b44c"], build: highlightCovers },
  { id: "per-mono", name: "Monogram seal", presetId: "logo", tags: ["logo", "initials", "monogram", "personal brand"], palette: ["#173a33", "#d9b26a", "#f3ead7"], build: monogram },
  { id: "per-kit", name: "Media kit cover", presetId: "portrait", tags: ["media kit", "cover", "creator", "fashion"], palette: ["#111111", "#e63946", "#ffffff"], build: kitCover },
  { id: "per-stats", name: "Reach stats", presetId: "portrait", tags: ["media kit", "stats", "followers", "audience"], palette: ["#fbf4f1", "#9c5662", "#d8b48a"], build: kitStats },
  { id: "per-links", name: "Link-in-bio page", presetId: "story", tags: ["linktree", "bio", "links", "buttons"], palette: ["#d9ccff", "#ffd9e8", "#241b4b"], build: linkpage },
  { id: "per-tap", name: "Tap contact card", presetId: "link", tags: ["card", "qr", "nfc", "contact", "personal brand"], palette: ["#e9eef5", "#1f2846", "#8fb0ff"], build: tapCard },
  { id: "per-course", name: "Course card", presetId: "portrait", tags: ["course", "curriculum", "enroll", "workshop"], palette: ["#eaf4ff", "#2459c4", "#ffd166"], build: coursePromo },
  { id: "per-ebook", name: "Guide book", presetId: "portrait", tags: ["ebook", "guide", "book", "download"], palette: ["#f3efe2", "#5d6b2f", "#d98e48"], build: ebookCover },
  { id: "per-check", name: "Reset checklist", presetId: "portrait", tags: ["checklist", "habits", "goals", "planner", "download"], palette: ["#e9f8f1", "#0f7f57", "#ffcf5c"], build: checklistMagnet },
  { id: "per-host", name: "Host intro", presetId: "link", tags: ["webinar", "host", "bio", "about", "resume"], palette: ["#fdf1ec", "#e4533c", "#12343b"], build: hostSlide },
  { id: "per-keynote", name: "Speaker sheet", presetId: "portrait", tags: ["speaking", "keynote", "bio", "event"], palette: ["#1b1226", "#ff7aa8", "#ffffff"], build: speakerSheet },
  { id: "per-client", name: "Kind-words card", presetId: "sq", tags: ["testimonial", "quote", "client", "review"], palette: ["#b24f29", "#fff8f1", "#e39b2d"], build: clientQuote },
  { id: "per-result", name: "Big-result card", presetId: "link", tags: ["case study", "metric", "results", "chart"], palette: ["#13261f", "#b8e05a", "#eef3e8"], build: resultsCard },
  { id: "per-hi", name: "Hello, I'm…", presetId: "portrait", tags: ["about me", "intro", "facts", "photo"], palette: ["#f9e8e4", "#a63d61", "#f2b5a7"], build: aboutMe },
  { id: "per-day", name: "Day in my life", presetId: "portrait", tags: ["routine", "timeline", "day", "planner"], palette: ["#fff6ec", "#e5482a", "#ffb627"], build: dayTimeline },
  { id: "per-desk", name: "My setup", presetId: "link", tags: ["setup", "desk", "gear", "workspace"], palette: ["#16161c", "#c6ff3d", "#ffffff"], build: deskSetup },
  { id: "per-book", name: "Reading note", presetId: "portrait", tags: ["book", "reading", "quote", "journal"], palette: ["#e8f1f5", "#1a6390", "#f2a541"], build: readingNow },
  { id: "per-tools", name: "Tool stack", presetId: "sq", tags: ["tools", "apps", "stack", "productivity"], palette: ["#f4f4f2", "#111111", "#e4533c"], build: toolStack },
  { id: "per-bts", name: "Taped print", presetId: "story", tags: ["behind scenes", "photo", "wedding", "polaroid"], palette: ["#30221b", "#fbf6ee", "#d9a066"], build: btsCandid },
  { id: "per-ama", name: "Question box", presetId: "story", tags: ["ama", "questions", "sticker", "q&a"], palette: ["#ff9ec4", "#ffd36e", "#2d1530"], build: amaCard },
];
