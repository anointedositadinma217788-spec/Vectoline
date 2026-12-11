// Marketing (part 1) — ads, banners and promos rebuilt on the template kit
// (tasks/plan-2026-11-05-templates.md). Page-space coordinates, measured
// type, real photos. The small layout helpers at the top are shared with
// marketing2.ts.
import type { VecObject } from "../types";
import { kit, linear, shade, softShadow, PALETTES } from "./kit/index";
import type { Kit, Palette, PaletteId } from "./kit/index";
import type { Template } from "./index";

// ---------- local helpers (candidates for the kit) ----------

/** a catalog palette with a few colours swapped */
export const tone = (base: PaletteId, o: Partial<Palette>): Palette => ({ ...PALETTES[base], ...o });

/** move every object added since `from` by (dx, dy) */
export function nudge(k: Kit, from: number, dx: number, dy: number): void {
  for (const o of k.objs.slice(from)) {
    o.x += Math.round(dx);
    o.y += Math.round(dy);
  }
}

function span(k: Kit, from: number): [number, number] {
  const os = k.objs.slice(from);
  return [Math.min(...os.map((o) => k.top(o))), Math.max(...os.map((o) => k.below(o)))];
}

/** centre everything added since `from` vertically between top and bottom */
export function centerY(k: Kit, from: number, top: number, bottom: number): void {
  const [t, b] = span(k, from);
  nudge(k, from, 0, (top + bottom) / 2 - (t + b) / 2);
}

/** move everything added since `from` so its bottom edge sits at `bottom` */
export function bottomY(k: Kit, from: number, bottom: number): void {
  nudge(k, from, 0, bottom - span(k, from)[1]);
}

/** stroked tick (✓) centred on cx, cy */
export function tick(k: Kit, cx: number, cy: number, s: number, color: string, sw = s * 0.16): VecObject {
  return k.path(cx - s / 2, cy - s / 2, s, s, `M${s * 0.12} ${s * 0.54} L${s * 0.4} ${s * 0.8} L${s * 0.88} ${s * 0.24}`, "transparent", { stroke: color, strokeWidth: sw, name: "check" });
}

/** stroked cross (✕) centred on cx, cy */
export function cross(k: Kit, cx: number, cy: number, s: number, color: string, sw = s * 0.14): VecObject {
  return k.path(cx - s / 2, cy - s / 2, s, s, `M${s * 0.2} ${s * 0.2} L${s * 0.8} ${s * 0.8} M${s * 0.8} ${s * 0.2} L${s * 0.2} ${s * 0.8}`, "transparent", { stroke: color, strokeWidth: sw, name: "cross" });
}

/** row of five stars, left edge at x, top at y; returns the row width */
export function stars(k: Kit, x: number, y: number, s: number, color: string, n = 5): number {
  const gap = s * 0.25;
  for (let i = 0; i < n; i++) k.star(x + i * (s + gap), y, s, s, color, 5, 0.45, { name: "rating star" });
  return n * s + (n - 1) * gap;
}

/** play-button triangle pointing right inside a w × h box */
export function playTri(k: Kit, x: number, y: number, s: number, color: string): VecObject {
  return k.path(x, y, s * 0.86, s, `M0 0 L${s * 0.86} ${s / 2} L0 ${s} Z`, color, { name: "play" });
}

/** pill vertically centred on a row of height rowH starting at y */
function rowPill(k: Kit, label: string, x: number, y: number, rowH: number, o: Parameters<Kit["pill"]>[3]) {
  const from = k.objs.length;
  const p = k.pill(label, x, y, o);
  nudge(k, from, 0, (rowH - p.h) / 2);
  return p;
}

/** single line of text vertically centred on a band [y, y + bandH] */
function midText(k: Kit, str: string, x: number, y: number, bandH: number, o: Parameters<Kit["text"]>[3]) {
  const from = k.objs.length;
  const t = k.text(str, x, y, o);
  nudge(k, from, 0, (bandH - t.h) / 2);
  return t;
}

// ---------- templates ----------

/* Before/after cleaning ad — split photo with slider handle, offer column */
function beforeAfter(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "clean");
  const { m, u, pal } = k;
  k.bg();
  const pw = Math.round(w * 0.5), half = pw / 2;
  k.photo("interior3", 0, 0, half, h, { name: "before photo", focusX: 0.3 });
  k.photo("interior4", half, 0, pw - half, h, { name: "after photo", focusX: 0.45 });
  k.rect(half - u * 0.3, 0, u * 0.6, h, "#ffffff", { name: "split line" });
  k.circle(half, h / 2, u * 4.2, "#ffffff", { name: "slider handle", shadow: softShadow(k, 0.8) });
  const a = u * 1.6;
  k.path(half - u * 2.6, h / 2 - a / 2, a * 0.7, a, `M${a * 0.7} 0 L0 ${a / 2} L${a * 0.7} ${a} Z`, pal.accent, { name: "arrow left" });
  k.path(half + u * 2.6 - a * 0.7, h / 2 - a / 2, a * 0.7, a, `M0 0 L${a * 0.7} ${a / 2} L0 ${a} Z`, pal.accent, { name: "arrow right" });
  k.pill("BEFORE", u * 4, u * 4, { size: u * 2.2, bg: "#ffffff", color: pal.ink, tracking: 0.12 });
  k.pill("AFTER", pw - u * 4, u * 4, { size: u * 2.2, bg: pal.accent, color: pal.onAccent, tracking: 0.12, anchor: "right" });
  const x0 = pw + m * 1.1, cw = w - x0 - m;
  const from = k.objs.length;
  const ey = k.eyebrow("Fresh Nest Cleaning", x0, 0, { size: u * 2.2 });
  const t = k.head("Spotless in 3 hours.", x0, k.below(ey, u * 2), { size: u * 8.4, width: cw, accent: { word: "3 hours.", color: pal.accent }, name: "headline" });
  const b = k.body("Vetted cleaners, plant-based products and a 100% happiness guarantee.", x0, k.below(t, u * 2.5), { size: u * 2.6, width: cw });
  const p = k.pill("Book your clean", x0, k.below(b, u * 4.5), { size: u * 2.6 });
  midText(k, "From $79 · first visit 20% off", k.right(p.box, u * 3), k.top(p.box), p.h, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.ink });
  centerY(k, from, m, h - m);
  return k.build();
}

/* Sneaker drop story — rounded product card on a glow, giant type */
function storyAd(w: number, h: number): VecObject[] {
  const P = tone("noir", { bg: "#121212", accent: "#ff6b1a", onAccent: "#121212" });
  const k = kit(w, h, P, "heavy");
  const { m, u } = k;
  k.bg(linear(180, "#1c1c1c", "#0a0a0a"));
  k.glow(w * 0.5, h * 0.36, w * 0.72, P.accent, 0.42);
  k.text("VOLT", m, m, { size: u * 4.4, font: k.pair.display, color: "#ffffff", tracking: 0.08, name: "wordmark" });
  rowPill(k, "DROP 07", w - m, m, u * 4.4 * 1.2, { size: u * 2.4, anchor: "right", bg: "transparent", stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.25), color: "#ffffff", tracking: 0.14 });
  const py = m + u * 11, ph = h * 0.5;
  k.photo("sneakers3", m, py, w - m * 2, ph, { shape: "round", rx: u * 4, focusX: 0.58, focusY: 0.42, name: "sneaker photo", shadow: softShadow(k, 1.6) });
  k.badge(w - m - u * 7, py + ph - u * 2, u * 10, "ONLY\n$129", { size: u * 3.8, bg: P.accent, color: "#121212", shadow: softShadow(k, 1) });
  const t = k.fit("THE ORANGE EDITION", m, py + ph + u * 11, u * 28, { size: u * 11, width: w - m * 2, font: k.pair.display, color: "#ffffff", accent: { word: "ORANGE", color: P.accent }, name: "headline" });
  k.body("Hand-finished canvas high-tops. 500 numbered pairs, gone when they're gone.", m, k.below(t, u * 2.5), { size: u * 3.2, width: w - m * 2 - u * 6, color: "#c4c4c4" });
  k.pill("Swipe up to shop", w / 2, h - m - u * 12, { size: u * 3.4, anchor: "center", bg: "#ffffff", color: "#121212" });
  return k.build();
}

/* SaaS leaderboard — copy left, floating product card right */
function leaderboard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "friendly");
  const { m, u, pal } = k;
  k.bg(linear(110, "#ffffff", pal.bg));
  k.glow(w * 0.78, h * 0.5, h * 0.8, pal.accent, 0.16);
  k.dots(w - m - u * 13, u * 4, 6, 4, u * 2.6, u * 0.35, pal.accent, { opacity: 30 });
  const cw = w * 0.42;
  const from = k.objs.length;
  k.circle(m + u * 2, u * 2, u * 2, linear(135, pal.accent, "#5aa2ff"), { name: "logo mark" });
  const wm = midText(k, "Quill", m + u * 5.4, 0, u * 4, { size: u * 3, font: k.pair.display, weight: 700, color: pal.ink, name: "wordmark" });
  const t = k.head("Docs that write themselves.", m, k.below(wm, u * 3.5), { size: u * 8.4, width: cw, accent: { word: "themselves.", color: pal.accent }, name: "headline" });
  const b = k.body("Quill turns meeting notes into polished specs, briefs and updates in seconds.", m, k.below(t, u * 2.5), { size: u * 2.6, width: cw });
  const p = k.pill("Start free trial", m, k.below(b, u * 4.5), { size: u * 2.6 });
  midText(k, "No card needed", k.right(p.box, u * 3), k.top(p.box), p.h, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.muted });
  centerY(k, from, m, h - m);
  // product card
  const x0 = w * 0.55, y0 = m + u * 2, cwid = w - m - x0, ch = h - m * 2 - u * 10;
  k.rect(x0, y0, cwid, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 1.6, "#1b3a7a"), name: "app card" });
  ["#ff6159", "#ffbd2e", "#28c941"].forEach((c, i) => k.circle(x0 + u * 4 + i * u * 2.6, y0 + u * 3.6, u * 0.75, c, { name: "window dot" }));
  const pad = u * 4.5;
  const ct = k.text("Q3 launch brief", x0 + pad, y0 + u * 8, { size: u * 3.4, font: k.pair.display, weight: 700, color: pal.ink, name: "doc title" });
  rowPill(k, "Draft", x0 + cwid - pad, k.top(ct), ct.h, { size: u * 2, anchor: "right", bg: pal.bg, color: pal.accent });
  const para = k.body("Goal: launch Quill for Teams to 2,000 workspaces by September 30, led by the onboarding revamp.", x0 + pad, k.below(ct, u * 2), { size: u * 2.2, width: cwid - pad * 2 });
  let y = k.below(para, u * 3);
  for (const f of [0.94, 0.8, 0.62]) {
    k.rect(x0 + pad, y, (cwid - pad * 2) * f, u * 1.2, "#e3ecf9", { rx: u * 0.6, name: "text line" });
    y += u * 2.8;
  }
  const ay = y + u * 1.5, ah = u * 7;
  k.rect(x0 + pad, ay, cwid - pad * 2, ah, pal.bg, { rx: u * 1.4, name: "ai note" });
  k.rect(x0 + pad, ay, u * 0.7, ah, pal.accent, { name: "ai bar" });
  k.star(x0 + pad + u * 2.6, ay + ah / 2 - u * 1.2, u * 2.4, u * 2.4, pal.accent, 4, 0.4, { name: "spark" });
  midText(k, "Summary drafted from 3 meetings", x0 + pad + u * 6.4, ay, ah, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.ink });
  y = ay + ah + u * 3.5;
  for (const f of [0.9, 0.72]) {
    k.rect(x0 + pad, y, (cwid - pad * 2) * f, u * 1.2, "#e3ecf9", { rx: u * 0.6, name: "text line" });
    y += u * 2.8;
  }
  // floating stat
  const sx = x0 - u * 7, sy = y0 + ch - u * 13, sw = u * 26, sh = u * 15;
  k.rect(sx, sy, sw, sh, "#ffffff", { rx: u * 2, shadow: softShadow(k, 1.4, "#1b3a7a"), name: "stat card" });
  const sv = k.text("6 hrs", sx + u * 3, sy + u * 2.4, { size: u * 5.4, font: k.pair.display, weight: 700, color: pal.accent, name: "stat" });
  k.body("saved per writer, weekly", sx + u * 3, k.below(sv, u * 0.6), { size: u * 2.2, color: pal.ink });
  return k.build();
}

/* Fintech display ad — city photo, floating rate card, wide grotesk */
function skyscraper(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "tech");
  const { m, u, pal } = k;
  k.bg(linear(180, pal.bg, shade(pal.bg, -0.4)));
  k.circle(m + u * 2, m + u * 2, u * 2, pal.accent2, { name: "logo mark" });
  midText(k, "harbor", m + u * 5.4, m, u * 4, { size: u * 3.2, font: k.pair.display, weight: 700, color: pal.ink, name: "wordmark" });
  midText(k, "Member FDIC", w - m, m, u * 4, { size: u * 2.2, font: k.pair.body, color: pal.muted, align: "right" });
  const py = m + u * 9, ph = h * 0.38;
  k.photo("city2", m, py, w - m * 2, ph, { shape: "round", rx: u * 3, focusY: 0.42, name: "skyline photo" });
  k.pill("+$1,284 earned this year", w - m - u * 3, py + u * 3, { size: u * 2.4, anchor: "right", bg: "#ffffff", color: pal.bg });
  const cw = u * 36, chh = u * 15, cx = m + u * 4, cy = py + ph - chh / 2;
  k.rect(cx, cy, cw, chh, pal.surface, { rx: u * 2, shadow: softShadow(k, 1.6), name: "rate card" });
  const l1 = k.body("Savings rate", cx + u * 3.4, cy + u * 2.8, { size: u * 2.4 });
  k.head("4.60% APY", cx + u * 3.4, k.below(l1, u * 1), { size: u * 5, color: pal.accent, name: "rate" });
  const t = k.head("Your savings, finally working.", m, cy + chh + u * 6, { size: u * 6, width: w - m * 2, accent: { word: "working.", color: pal.accent }, name: "headline" });
  const b = k.body("No fees, no minimums and instant transfers. Open an account in four minutes.", m, k.below(t, u * 2.5), { size: u * 2.8, width: w - m * 2 - u * 6 });
  const p = k.pill("Open an account", m, k.below(b, u * 4), { size: u * 2.8 });
  midText(k, "Rates may change", k.right(p.box, u * 3), k.top(p.box), p.h, { size: u * 2.2, font: k.pair.body, color: pal.muted });
  return k.build();
}

/* Newsletter email header — editorial serif, desk photo bleeding right */
function emailHeader(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg();
  const px = Math.round(w * 0.56);
  k.photo("workspace4", px, 0, w - px, h, { focusX: 0.55, name: "desk photo" });
  const cw = px - m * 2;
  const from = k.objs.length;
  const ey = k.eyebrow("Field Notes · Issue 48", m, 0, { size: u * 2.2 });
  const t = k.head("The Sunday Edit", m, k.below(ey, u * 2), { size: u * 11.5, width: cw, accent: { word: "Sunday", color: pal.accent }, name: "headline" });
  const b = k.body("Slow mornings, better desks and five tools we can't stop using.", m, k.below(t, u * 2.5), { size: u * 2.8, width: cw - u * 6 });
  const p = k.pill("Read the issue  →", m, k.below(b, u * 5), { size: u * 2.6, bg: pal.ink, color: pal.bg });
  midText(k, "8 min read", k.right(p.box, u * 3), k.top(p.box), p.h, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.muted });
  centerY(k, from, m, h - m);
  return k.build();
}

/* Abandoned-cart retargeting — product card, dashed coupon */
function retargeting(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "grotesk");
  const { m, u, pal } = k;
  k.bg();
  k.blob(w * 0.9, h * 0.08, u * 24, pal.accent, 3, { opacity: 14 });
  const ph = h * 0.48;
  k.photo("sneakers2", m, m, w - m * 2, ph, { shape: "round", rx: u * 3, zoom: 1.45, focusX: 0.52, focusY: 0.6, name: "sneaker photo", shadow: softShadow(k, 0.8) });
  k.pill("In your cart", m + u * 3, m + u * 3, { size: u * 2.4, bg: pal.ink, color: "#ffffff" });
  const t = k.head("Still thinking it over?", m, m + ph + u * 6, { size: u * 7.6, width: w - m * 2, accent: { word: "over?", color: pal.accent }, name: "headline" });
  const b = k.body("Your Aero Lows are still waiting. Take 20% off, today only.", m, k.below(t, u * 2), { size: u * 2.8, width: w - m * 2 });
  const ry = k.below(b, u * 5), cpw = u * 36, cph = u * 8.4;
  k.rect(m, ry, cpw, cph, pal.surface, { rx: u * 1.6, stroke: pal.accent, strokeWidth: Math.max(1, u * 0.35), dash: [3, 2], name: "coupon" });
  midText(k, "COMEBACK20", m, ry, cph, { size: u * 3.6, font: k.pair.body, weight: 700, color: shade(pal.accent, -0.25), width: cpw, align: "center", tracking: 0.12 });
  rowPill(k, "Finish checkout  →", w - m, ry, cph, { size: u * 2.8, anchor: "right", bg: pal.ink, color: "#ffffff" });
  return k.build();
}

/* Transit billboard — yellow block, giant condensed type, skyline */
function billboard(w: number, h: number): VecObject[] {
  const P: Palette = { id: "billboard", bg: "#ffd60a", surface: "#fff3b0", ink: "#111111", muted: "#3d3500", accent: "#111111", accent2: "#ffffff", onAccent: "#ffd60a", dark: false };
  const k = kit(w, h, P, "impact");
  const { m, u } = k;
  k.bg();
  const sx = Math.round(w * 0.58);
  k.photo("city4", sx, 0, w - sx, h, { focusX: 0.55, name: "skyline photo" });
  const from = k.objs.length;
  const ey = k.eyebrow("Lumen Line · new express rail", m, 0, { size: u * 2.8, color: P.ink });
  k.fit("Downtown in 12 minutes.", m, k.below(ey, u * 2.5), h * 0.62, { size: u * 19, width: sx - m * 2 - u * 10, font: k.pair.display, color: P.ink, upper: true, min: u * 10, name: "headline" });
  centerY(k, from, m, h - m - u * 12);
  k.badge(sx, h * 0.62, u * 11, "EVERY\n6 MIN", { size: u * 4.2, bg: P.ink, color: P.bg, shadow: softShadow(k, 1) });
  k.hr(m, h - m - u * 8, sx - m * 2, P.ink, Math.max(2, u * 0.3), { name: "footer rule" });
  k.text("Opens May 4", m, h - m - u * 4.2, { size: u * 3, font: k.pair.body, weight: 700, color: P.ink });
  k.text("lumenline.city", sx - m, h - m - u * 4.2, { size: u * 3, font: k.pair.body, weight: 600, color: P.ink, align: "right" });
  return k.build();
}

/* Luxury magazine ad — full-bleed B&W fashion, tracked serif masthead */
function magazineAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "fashion");
  const { m, u } = k;
  k.bg("#111111");
  k.photo("fashion3", 0, 0, w, h, { focusX: 0.6, focusY: 0.4, name: "fashion photo" });
  k.scrim(0, 0, w, h * 0.3, "#0d0d0d", "top", 0.8);
  k.scrim(0, h * 0.52, w, h * 0.48, "#0d0d0d", "bottom", 0.92);
  const brand = k.text("MAISON VÉRA", 0, m, { size: u * 7, font: k.pair.display, weight: 600, color: "#ffffff", width: w, align: "center", tracking: 0.18, name: "masthead" });
  k.eyebrow("Paris · since 1962", 0, k.below(brand, u * 1.5), { size: u * 2.2, width: w, align: "center", color: "#e8e2d8" });
  const from = k.objs.length;
  const t = k.head("The Linen Collection", 0, 0, { size: u * 6.6, width: w, align: "center", color: "#ffffff", name: "headline" });
  const s = k.eyebrow("Spring / Summer 2027", 0, k.below(t, u * 2), { size: u * 2.2, width: w, align: "center", color: "#e8e2d8" });
  const r = k.hr(w / 2 - u * 5, k.below(s, u * 4), u * 10, "#ffffff", Math.max(1, u * 0.2), { opacity: 60 });
  k.body("maisonvera.com", 0, k.below(r, u * 4), { size: u * 2.2, width: w, align: "center", color: "#ffffff", tracking: 0.1 });
  bottomY(k, from, h - m);
  return k.build();
}

/* YouTube thumbnail — face right, huge heavy type, play button */
function preroll(w: number, h: number): VecObject[] {
  const P = tone("noir", { bg: "#0e0e13", accent: "#ffd60a", onAccent: "#0e0e13" });
  const k = kit(w, h, P, "heavy");
  const { m, u } = k;
  k.bg(linear(135, "#1d1d26", "#0b0b10"));
  const px = Math.round(w * 0.5);
  k.photo("portrait3", px, 0, w - px, h, { focusX: 0.5, focusY: 0.3, name: "host photo" });
  k.scrim(px, 0, w * 0.18, h, "#0e0e13", "left", 1);
  k.glow(w * 0.2, h * 0.3, h * 0.6, P.accent, 0.14);
  const from = k.objs.length;
  const t = k.fit("I tried 7 AI apps for 30 days", m, 0, h * 0.6, { size: u * 13, width: w * 0.5, font: k.pair.display, color: "#ffffff", upper: true, accent: { word: "7 AI apps", color: P.accent }, name: "headline" });
  const by = k.below(t, u * 5), r = u * 5;
  k.circle(m + r, by + r, r, "#ff2d2d", { name: "play button", shadow: softShadow(k, 1, "#ff2d2d") });
  playTri(k, m + r * 0.8, by + r * 0.55, r * 0.9, "#ffffff");
  midText(k, "Honest results, day by day", m + r * 2 + u * 3, by, r * 2, { size: u * 3, font: k.pair.body, weight: 700, color: "#ffffff" });
  centerY(k, from, m, h - m);
  k.pill("12:48", w - u * 4, h - u * 10, { size: u * 2.6, anchor: "right", bg: "#000000", color: "#ffffff", rx: u * 0.8 });
  return k.build();
}

/* Promoted recipe pin — food photo, overlapping white card, time badge */
function pinRecipe(w: number, h: number): VecObject[] {
  const k = kit(w, h, tone("tangerine", { accent: "#a84b00" }), "classic");
  const { m, u, pal } = k;
  k.bg();
  const ph = h * 0.52;
  k.photo("food2", 0, 0, w, ph + u * 6, { focusY: 0.62, name: "salmon photo" });
  k.pill("Promoted · Greenpan Kitchen", m, u * 5, { size: u * 2.4, bg: "#ffffff", color: pal.ink });
  const cy0 = ph - u * 4, pad = u * 6;
  k.rect(m, cy0, w - m * 2, h - m * 0.7 - cy0, pal.surface, { rx: u * 3, shadow: softShadow(k, 1.4), name: "recipe card" });
  k.badge(w - m - u * 9, cy0, u * 8.5, "15\nMIN", { size: u * 3.8, bg: pal.accent2, color: "#ffffff", shadow: softShadow(k, 0.8) });
  const ey = k.eyebrow("Weeknight dinners", m + pad, cy0 + pad, { size: u * 2.4 });
  const t = k.head("Crispy salmon & salsa verde bowls", m + pad, k.below(ey, u * 2), { size: u * 6.6, width: w - m * 2 - pad * 2, name: "headline" });
  const b = k.body("Six ingredients, one pan. Ready before the rice is.", m + pad, k.below(t, u * 2), { size: u * 2.8, width: w - m * 2 - pad * 2 });
  const p = k.pill("Get the recipe", m + pad, k.below(b, u * 4), { size: u * 2.8 });
  const sw = stars(k, k.right(p.box, u * 4), k.top(p.box) + p.h / 2 - u * 1.3, u * 2.6, "#e9a23b");
  midText(k, "4.8 · 1,240 cooks", k.right(p.box, u * 4) + sw + u * 1.6, k.top(p.box), p.h, { size: u * 2.4, font: k.pair.body, weight: 600, color: pal.muted });
  return k.build();
}

/* Sponsored stat — giant number, claim, report card with photo */
function sponsored(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "clean");
  const { m, u, pal } = k;
  k.bg(linear(160, "#f7f9fc", "#dbe3ef"));
  k.glow(w * 0.78, h * 0.3, w * 0.5, pal.accent, 0.14);
  k.rect(m, m, u * 5, u * 5, linear(135, pal.accent, "#5b7bd8"), { rx: u * 1.2, name: "logo mark" });
  k.circle(m + u * 2.5, m + u * 2.5, u * 1.1, "#ffffff", { name: "logo dot" });
  midText(k, "Northwind Research", m + u * 7, m, u * 5, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink });
  midText(k, "Sponsored", w - m, m, u * 5, { size: u * 2.6, font: k.pair.body, color: shade(pal.muted, -0.2), align: "right" });
  const cardH = u * 22, cy0 = h - m - cardH;
  const from = k.objs.length;
  const s = k.head("73%", m - u * 0.8, 0, { size: u * 22, color: pal.accent, name: "stat" });
  k.head("of B2B buyers finish their research before they talk to sales.", m, k.below(s, u * 0.5), { size: u * 4.6, width: w * 0.78, name: "claim" });
  centerY(k, from, m + u * 7, cy0 - u * 2);
  k.rect(m, cy0, w - m * 2, cardH, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 1.4, "#172133"), name: "report card" });
  k.photo("office2", m + u * 2, cy0 + u * 2, u * 26, cardH - u * 4, { shape: "round", rx: u * 1.6, name: "team photo" });
  const tx = m + u * 32, fromC = k.objs.length;
  const ct = k.text("The 2027 B2B Buyer Report", tx, 0, { size: u * 3.4, font: k.pair.display, weight: 800, color: pal.ink, width: w - m - u * 3 - tx });
  const cs = k.body("1,200 buyers surveyed · 42 pages", tx, k.below(ct, u * 1), { size: u * 2.6 });
  k.pill("Download free  →", tx, k.below(cs, u * 2.5), { size: u * 2.6 });
  centerY(k, fromC, cy0, cy0 + cardH);
  return k.build();
}

/* Us-vs-them comparison — copy left, highlighted column table right */
function comparison(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "friendly");
  const { m, u, pal } = k;
  k.bg(linear(120, pal.bg, "#ffffff"));
  const lw = w * 0.36;
  const from = k.objs.length;
  const ey = k.eyebrow("Loop vs. the rest", m, 0, { size: u * 2.2 });
  const t = k.head("Why teams switch to Loop.", m, k.below(ey, u * 2), { size: u * 6.6, width: lw, accent: { word: "Loop.", color: pal.accent }, name: "headline" });
  const b = k.body("Everything your team needs in one place, at half the price.", m, k.below(t, u * 2.5), { size: u * 2.6, width: lw - u * 2 });
  k.pill("Compare plans  →", m, k.below(b, u * 4), { size: u * 2.6 });
  centerY(k, from, m, h - m);
  const tx = w * 0.46, tw = w - m - tx;
  const colW = tw * 0.24, c1 = tx + tw * 0.52 + colW / 2, c2 = tx + tw * 0.78 + colW / 2;
  const rows: [string, boolean | string, boolean | string][] = [
    ["Unlimited seats", true, false],
    ["AI meeting notes", true, false],
    ["SOC 2 Type II", true, true],
    ["Price per seat", "$8", "$19"],
  ];
  const headH = u * 10, rowH = u * 9.5, tableH = headH + rows.length * rowH, ty = (h - tableH) / 2;
  rows.forEach((_, i) => k.hr(tx, ty + headH + i * rowH, tw, pal.ink, Math.max(1, u * 0.15), { opacity: 12 }));
  k.rect(c1 - colW / 2, ty - u * 2, colW, tableH + u * 4, "#ffffff", { rx: u * 2.2, shadow: softShadow(k, 1.4, "#3b2bb3"), stroke: pal.accent, strokeWidth: Math.max(1, u * 0.35), name: "loop column" });
  midText(k, "Loop", c1, ty, headH, { size: u * 3.4, font: k.pair.display, weight: 700, color: pal.accent, align: "center" });
  midText(k, "Others", c2, ty, headH, { size: u * 2.6, font: k.pair.body, weight: 600, color: pal.muted, align: "center" });
  rows.forEach(([label, a, b2], i) => {
    const ry = ty + headH + i * rowH;
    midText(k, label, tx, ry, rowH, { size: u * 2.6, font: k.pair.body, weight: 600, color: pal.ink });
    const cell = (v: boolean | string, cx: number, win: boolean) => {
      if (v === true) tick(k, cx, ry + rowH / 2, u * 3.4, win ? pal.accent : pal.muted);
      else if (v === false) cross(k, cx, ry + rowH / 2, u * 2.8, "#b9b3d6");
      else midText(k, v, cx, ry, rowH, { size: u * 3.4, font: k.pair.display, weight: 700, color: win ? pal.ink : pal.muted, align: "center" });
    };
    cell(a, c1, true);
    cell(b2, c2, false);
  });
  return k.build();
}

/* Customer quote ad — round portrait, stars, big serif quote */
function testimonialAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "modern");
  const { m, u, pal } = k;
  k.bg();
  const from = k.objs.length;
  const r = u * 15;
  k.circle(w / 2, r, r * 1.3, pal.accent2, { opacity: 35, name: "halo" });
  k.photo("portrait1", w / 2 - r, 0, r * 2, r * 2, { shape: "circle", focusY: 0.32, zoom: 1.1, stroke: "#ffffff", strokeWidth: u * 0.8, name: "customer photo" });
  const sy = r * 2 + u * 6, sw = u * 3.6 * 5 + u * 0.9 * 4;
  stars(k, w / 2 - sw / 2, sy, u * 3.6, "#f5a623");
  const q = k.head("“It paid for itself in the very first week.”", m, sy + u * 8, { size: u * 9.4, width: w - m * 2, align: "center", accent: { word: "first week.", color: pal.accent }, name: "quote" });
  const n = k.text("Priya Raman", 0, k.below(q, u * 4), { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, width: w, align: "center" });
  k.body("Founder, Fern & Co.", 0, k.below(n, u * 0.6), { size: u * 2.8, width: w, align: "center" });
  centerY(k, from, m, h - m - u * 13);
  const fy = h - m - u * 7;
  k.hr(m, fy - u * 4, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 18 });
  midText(k, "Ledgerly · bookkeeping on autopilot", m, fy, u * 7, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink });
  rowPill(k, "Try it free", w - m, fy, u * 7, { size: u * 2.8, anchor: "right", bg: pal.ink, color: "#ffffff" });
  return k.build();
}

/* Feature close-up — product photo with annotated callouts */
function featureCallout(w: number, h: number): VecObject[] {
  const P = tone("mono", { bg: "#f2f2f2", accent: "#e2551b", accent2: "#111111" });
  const k = kit(w, h, P, "grotesk");
  const { m, u } = k;
  k.bg();
  k.photo("sneakers4", 0, 0, w, h, { name: "sneaker photo" });
  const callout = (dx: number, dy: number, lx: number, ly: number, label: string, right = false) => {
    k.path(Math.min(dx, lx), Math.min(dy, ly), Math.max(1, Math.abs(lx - dx)), Math.max(1, Math.abs(ly - dy)),
      `M${dx < lx ? 0 : Math.abs(lx - dx)} ${dy < ly ? 0 : Math.abs(ly - dy)} L${dx < lx ? Math.abs(lx - dx) : 0} ${dy < ly ? Math.abs(ly - dy) : 0}`,
      "transparent", { stroke: P.ink, strokeWidth: Math.max(1, u * 0.25), name: "callout line" });
    k.circle(dx, dy, u * 1.4, P.accent, { name: "callout dot", stroke: "#ffffff", strokeWidth: u * 0.5 });
    const from = k.objs.length;
    const p = k.pill(label, lx, ly, { size: u * 2.4, anchor: right ? "right" : "left", bg: "#ffffff", color: P.ink, shadow: softShadow(k, 0.6) });
    nudge(k, from, 0, -p.h / 2);
  };
  callout(w * 0.66, h * 0.2, w * 0.92, h * 0.08, "Recycled knit collar", true);
  callout(w * 0.31, h * 0.57, m, h * 0.7, "Grippy rubber toe");
  callout(w * 0.6, h * 0.62, w * 0.92, h * 0.76, "CloudFoam, 38% lighter", true);
  const ey = k.eyebrow("Stratus Runner 2", m, m, { size: u * 2.4, color: shade(P.accent, -0.3) });
  k.fit("Built for 10K mornings.", m, k.below(ey, u * 1.5), h * 0.22, { size: u * 6.4, width: w * 0.4, font: k.pair.display, weight: 700, color: P.ink, accent: { word: "10K", color: P.accent }, name: "headline" });
  const from = k.objs.length;
  k.pill("Pre-order · $148", m, 0, { size: u * 2.6, bg: P.ink, color: "#ffffff" });
  bottomY(k, from, h - m);
  return k.build();
}

/* Flash sale — red gradient, giant condensed %, countdown tiles */
function lto(w: number, h: number): VecObject[] {
  const P = tone("noir", { bg: "#c8102e", ink: "#ffffff", muted: "#ffd7d7", accent: "#ffd23f", onAccent: "#3a0610" });
  const k = kit(w, h, P, "condensed");
  const { m, u } = k;
  k.bg(linear(165, "#e3173a", "#9a0b22"));
  k.glow(w * 0.08, h * 0.9, w * 0.5, "#ff8a5c", 0.35);
  k.glow(w * 0.95, h * 0.95, w * 0.55, "#4a0010", 0.5);
  const from = k.objs.length;
  const ey = k.eyebrow("Flash sale · today only", 0, 0, { size: u * 2.8, width: w, align: "center", color: "#ffffff" });
  const big = k.head("40% OFF", 0, k.below(ey, u * 1), { size: u * 28, width: w, align: "center", color: "#ffffff", name: "headline" });
  const sub = k.head("Everything · ends at midnight", 0, k.below(big, -u * 2), { size: u * 6, width: w, align: "center", color: P.accent, upper: true, tracking: 0.04 });
  const tw = u * 15, gap = u * 6, ty = k.below(sub, u * 6);
  const x0 = w / 2 - (tw * 3 + gap * 2) / 2;
  [["05", "Hours"], ["42", "Minutes"], ["17", "Seconds"]].forEach(([n, l], i) => {
    const x = x0 + i * (tw + gap);
    k.rect(x, ty, tw, tw, "#ffffff", { rx: u * 2, shadow: softShadow(k, 1, "#4a0010"), name: "timer tile" });
    midText(k, n, x, ty, tw, { size: u * 8, font: k.pair.display, color: "#c8102e", width: tw, align: "center" });
    k.text(l, x, ty + tw + u * 1.6, { size: u * 2.4, font: k.pair.body, weight: 600, color: "#ffffff", width: tw, align: "center", upper: true, tracking: 0.12 });
    if (i < 2) midText(k, ":", x + tw, ty, tw, { size: u * 8, font: k.pair.display, color: "#ffffff", width: gap, align: "center" });
  });
  k.pill("Shop the sale  →", w / 2, ty + tw + u * 9, { size: u * 3, anchor: "center", bg: P.accent, color: P.onAccent });
  centerY(k, from, m, h - m);
  return k.build();
}

/* App install — headline, store buttons, phone mockup bleeding off */
function appInstall(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "tech");
  const { m, u, pal } = k;
  k.bg(linear(180, "#14301f", "#09140f"));
  k.glow(w / 2, h * 0.8, w * 0.62, pal.accent, 0.22);
  const ey = k.eyebrow("Stride · running app", 0, m, { size: u * 2.4, width: w, align: "center" });
  const t = k.head("Run further, together.", m, k.below(ey, u * 2), { size: u * 6.6, width: w - m * 2, align: "center", accent: { word: "together.", color: pal.accent }, name: "headline" });
  const b = k.body("Live routes, weekly club runs and coaching that adapts to you.", m + u * 8, k.below(t, u * 2), { size: u * 2.8, width: w - m * 2 - u * 16, align: "center" });
  const bw = u * 25, gap = u * 2.4, by = k.below(b, u * 4);
  k.pill("App Store", w / 2 - gap / 2 - bw, by, { size: u * 2.6, minW: bw, bg: "#ffffff", color: "#09140f" });
  k.pill("Google Play", w / 2 + gap / 2, by, { size: u * 2.6, minW: bw, bg: "transparent", stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.25), color: "#ffffff" });
  const pw = u * 46, px = (w - pw) / 2, py = by + u * 13, inset = u * 1.6;
  k.rect(px, py, pw, h - py + u * 30, "#050806", { rx: u * 7, stroke: "#2c4a3b", strokeWidth: u * 0.6, shadow: softShadow(k, 2), name: "phone" });
  k.photo("nature4", px + inset, py + inset, pw - inset * 2, h - py + u * 20, { shape: "round", rx: u * 5.6, focusY: 0.55, name: "trail photo" });
  k.rect(w / 2 - u * 6, py + inset + u * 1.6, u * 12, u * 3, "#050806", { rx: u * 1.5, name: "notch" });
  const sx = px + u * 4.5, sy = py + u * 9, sw = pw - u * 9, sh = u * 14;
  k.rect(sx, sy, sw, sh, "#0d1f17", { rx: u * 2.4, opacity: 92, name: "run card" });
  const v = k.text("5.24 km", sx + u * 3, sy + u * 2.6, { size: u * 5, font: k.pair.display, weight: 700, color: "#ffffff" });
  k.body("Morning loop · 27:41", sx + u * 3, k.below(v, u * 0.8), { size: u * 2.4, color: "#c8d6cd" });
  k.circle(sx + sw - u * 5, sy + sh / 2, u * 3, pal.accent, { name: "go button" });
  playTri(k, sx + sw - u * 5.8, sy + sh / 2 - u * 1.2, u * 2.4, pal.onAccent);
  const ry = sy + sh + u * 4, rw = pw - u * 12, rh = h - ry - u * 4;
  k.path(px + u * 6, ry, rw, rh,
    `M${rw * 0.1} ${rh} C${rw * 0.05} ${rh * 0.7} ${rw * 0.7} ${rh * 0.8} ${rw * 0.6} ${rh * 0.5} C${rw * 0.5} ${rh * 0.2} ${rw * 0.05} ${rh * 0.35} ${rw * 0.3} ${rh * 0.08} C${rw * 0.45} ${-rh * 0.05} ${rw * 0.85} ${rh * 0.1} ${rw * 0.9} 0`,
    "transparent", { stroke: pal.accent, strokeWidth: u * 0.9, name: "route" });
  k.circle(px + u * 6 + rw * 0.9, ry, u * 1.8, "#ffffff", { stroke: pal.accent, strokeWidth: u * 0.7, name: "route end" });
  return k.build();
}

/* Lead magnet — free guide copy, check list, book mockup */
function leadMagnet(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "editorial");
  const { m, u, pal } = k;
  k.bg(linear(160, "#241c58", "#100c29"));
  k.dots(w - m - u * 22, m, 8, 5, u * 2.8, u * 0.35, pal.accent2, { opacity: 35 });
  const ey = k.eyebrow("Free guide · 64 pages", m, m + u * 2, { size: u * 2.4 });
  const t = k.head("The 2027 Email Playbook", m, k.below(ey, u * 2), { size: u * 9, width: w - m * 2 - u * 8, accent: { word: "Playbook", color: pal.accent }, name: "headline" });
  const top = k.below(t, u * 6), bx = w * 0.56, bw = w - m - bx, bh = bw * 1.34;
  const by = top + (h - m - top - bh) / 2;
  k.rect(bx + u * 2.2, by + u * 1.6, bw, bh, "#efe9dc", { rx: u * 1, name: "pages", shadow: softShadow(k, 2, "#000000") });
  k.photo("texture1", bx, by, bw, bh, { shape: "round", rx: u * 1, name: "book cover" });
  k.rect(bx, by, u * 2.4, bh, "#000000", { opacity: 14, name: "spine" });
  k.eyebrow("Northwind", bx + u * 5, by + u * 5, { size: u * 2, color: "#1a1440" });
  k.text("Email\nPlaybook", bx + u * 5, by + bh * 0.52, { size: u * 6, font: k.pair.display, weight: 700, color: "#1a1440", width: bw - u * 8, name: "cover title" });
  k.text("2027 edition", bx + u * 5, by + bh - u * 7, { size: u * 2.4, font: k.pair.body, weight: 600, color: "#1a1440" });
  const lw = bx - m - u * 6;
  const from = k.objs.length;
  let y = 0;
  for (const line of ["38 tested email templates", "12 teardown case studies", "The exact send calendar we use"]) {
    k.circle(m + u * 2, y + u * 2, u * 2, pal.accent, { name: "check disc" });
    tick(k, m + u * 2, y + u * 2, u * 2.4, pal.onAccent, u * 0.5);
    const l = k.body(line, m + u * 6, y + u * 0.2, { size: u * 2.8, width: lw - u * 6, color: pal.ink });
    y = k.below(l, u * 3);
  }
  const p = k.pill("Download free  →", m, y + u * 3, { size: u * 2.8 });
  k.body("Join 48,000 marketers. No spam.", m, k.below(p.box, u * 2.5), { size: u * 2.4, width: lw });
  centerY(k, from, by, by + bh);
  return k.build();
}

/* BOGO — circular product photo, script accent, sticker badge */
function bogo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "bubblegum", "rounded");
  const { m, u, pal } = k;
  k.bg();
  k.dots(m, m + u * 26, 5, 5, u * 3.2, u * 0.45, pal.accent, { opacity: 30 });
  const r = w * 0.29, ccx = w - m - r + u * 3, ccy = m + r - u * 2;
  k.circle(ccx + u * 3, ccy + u * 3, r, pal.accent2, { name: "sun disc" });
  k.photo("sneakers1", ccx - r, ccy - r, r * 2, r * 2, { shape: "circle", zoom: 1.04, name: "sneakers photo" });
  k.badge(m + u * 12, m + u * 11, u * 11, "THIS\nWEEKEND", { size: u * 3.2, bg: pal.ink, color: "#ffffff", shadow: softShadow(k, 0.8) });
  const from = k.objs.length;
  const t = k.head("Buy one,\nget one free", m, 0, { size: u * 10, width: w - m * 2, accent: { word: "free", font: "Pacifico", weight: 400, color: pal.accent }, name: "headline" });
  const p = k.pill("Shop BOGO  →", m, k.below(t, u * 4), { size: u * 3, bg: pal.accent, color: "#ffffff" });
  midText(k, "Mix any two styles", k.right(p.box, u * 3), k.top(p.box), p.h, { size: u * 3, font: k.pair.body, weight: 600, color: pal.ink });
  bottomY(k, from, h - m);
  return k.build();
}

/* Free-shipping banner — copy left, dashed route with parcel and pin */
function freeShip(w: number, h: number): VecObject[] {
  const k = kit(w, h, "ocean", "heavy");
  const { m, u, pal } = k;
  k.bg(linear(115, "#ffffff", pal.bg));
  k.glow(w * 0.75, h * 0.5, h * 0.7, pal.accent, 0.12);
  const lw = w * 0.42;
  const from = k.objs.length;
  const ey = k.eyebrow("Northline Supply Co.", m, 0, { size: u * 2.2 });
  const t = k.head("Free shipping, coast to coast.", m, k.below(ey, u * 2), { size: u * 6.6, width: lw, accent: { word: "coast to coast.", color: pal.accent }, name: "headline" });
  const b = k.body("On every order over $50, delivered in 2–4 business days.", m, k.below(t, u * 2.5), { size: u * 2.6, width: lw });
  k.pill("Shop now  →", m, k.below(b, u * 4), { size: u * 2.6 });
  centerY(k, from, m, h - m);
  const rx0 = w * 0.54, rx1 = w - m - u * 6, ry0 = m + u * 10, ry1 = h - m - u * 10;
  const rw = rx1 - rx0, rh = ry1 - ry0;
  k.path(rx0, ry0, rw, rh, `M0 ${rh} C${rw * 0.35} ${rh} ${rw * 0.2} ${rh * 0.3} ${rw * 0.55} ${rh * 0.4} C${rw * 0.85} ${rh * 0.5} ${rw * 0.8} 0 ${rw} 0`, "transparent", { stroke: pal.accent, strokeWidth: u * 0.6, dash: [2, 2.2], name: "route" });
  const bs = u * 10;
  k.rect(rx0 - bs / 2, ry1 - bs / 2, bs, bs, pal.accent2, { rx: u * 1.2, shadow: softShadow(k, 1), name: "parcel" });
  k.rect(rx0 - u * 1.2, ry1 - bs / 2, u * 2.4, bs, "#ffffff", { opacity: 70, name: "tape" });
  const pr = u * 4;
  k.path(rx1 - pr * 0.7, ry0 - u * 0.6, pr * 1.4, pr * 1.6, `M0 0 L${pr * 1.4} 0 L${pr * 0.7} ${pr * 1.6} Z`, pal.accent, { name: "pin tip" });
  k.circle(rx1, ry0 - pr * 0.9, pr, pal.accent, { name: "pin", shadow: softShadow(k, 0.8) });
  k.circle(rx1, ry0 - pr * 0.9, pr * 0.4, "#ffffff", { name: "pin dot" });
  const cw = u * 32, ch = u * 9, ccx = rx0 + rw * 0.55 - cw / 2, ccy = ry0 + rh * 0.4 - ch / 2;
  k.rect(ccx, ccy, cw, ch, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 1.2, "#0e2a3a"), name: "eta card" });
  k.circle(ccx + u * 3.4, ccy + ch / 2, u * 1, "#22a06b", { name: "status dot" });
  midText(k, "Arrives Thu, Jun 12", ccx + u * 6, ccy, ch, { size: u * 2.4, font: k.pair.body, weight: 700, color: pal.ink });
  k.text("Portland, ME", rx0 + bs / 2 + u * 2.5, ry1 - u * 1.4, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.muted });
  k.text("San Diego, CA", rx1 - pr - u * 2, ry0 - pr - u * 1.4, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.muted, align: "right" });
  return k.build();
}

/* Conference ticket — photo header, detail grid, perforated stub */
function eventTicket(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "condensed");
  const { m, u, pal } = k;
  k.bg();
  k.glow(w * 0.5, 0, w * 0.8, pal.accent2, 0.35);
  const tx = m, ty = m * 0.8, tw = w - m * 2, th = h - ty * 2, rx = u * 3;
  k.rect(tx, ty, tw, th, pal.surface, { rx, shadow: softShadow(k, 2), name: "ticket" });
  const ph = th * 0.48;
  k.photo("concert4", tx, ty, tw, ph, { shape: "round", rx, focusY: 0.35, name: "crowd photo" });
  k.rect(tx, ty + ph - rx, tw, rx, pal.surface, { name: "photo edge" });
  k.scrim(tx, ty + ph * 0.35, tw, ph * 0.65 - rx + 1, pal.surface, "bottom", 1);
  const pad = u * 6;
  const from = k.objs.length;
  const ey = k.eyebrow("Admit one · Sept 18–19, 2027", tx + pad, 0, { size: u * 2.4 });
  k.head("GROWTH SUMMIT ’27", tx + pad, k.below(ey, u * 1), { size: u * 15, width: tw - pad * 2, color: "#ffffff", accent: { word: "’27", color: pal.accent }, name: "headline" });
  bottomY(k, from, ty + ph + u * 2);
  const gy = ty + ph + u * 7, colW = (tw - pad * 2) / 3;
  [["Date", "Sep 18–19"], ["Venue", "Pier 27, SF"], ["Pass", "All access"]].forEach(([l, v], i) => {
    const x = tx + pad + i * colW;
    const lt = k.eyebrow(l, x, gy, { size: u * 2.4, color: pal.muted });
    k.text(v, x, k.below(lt, u * 0.8), { size: u * 5, font: k.pair.display, color: "#ffffff" });
  });
  const py = ty + th - u * 30;
  k.hr(tx + u * 5, py, tw - u * 10, pal.muted, Math.max(1, u * 0.3), { dash: [2, 2.5], opacity: 60, name: "perforation" });
  k.circle(tx, py, u * 3, pal.bg, { name: "notch" });
  k.circle(tx + tw, py, u * 3, pal.bg, { name: "notch" });
  const bx = tx + pad, bby = py + u * 7, bh = u * 12;
  const bars = [3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1, 2];
  let x = bx;
  for (const [i, bw] of bars.entries()) {
    if (i % 2 === 0) k.rect(x, bby, bw * u * 0.55, bh, "#ffffff", { name: "barcode bar" });
    x += bw * u * 0.55 + u * 0.45;
  }
  k.body("#GS27-04812", bx, bby + bh + u * 1.6, { size: u * 2.4, color: pal.muted, tracking: 0.1 });
  rowPill(k, "$299", tx + tw - pad, bby, bh, { size: u * 3.4, anchor: "right", bg: pal.accent, color: pal.onAccent, font: k.pair.display, weight: 400 });
  return k.build();
}

export const MARKETING_1_TEMPLATES: Template[] = [
  { id: "mkt-beforeafter", name: "Before/after ad", presetId: "link", tags: ["facebook", "split", "cleaning", "before after", "cta"], palette: ["#e9f8f1", "#0f7f57", "#12352a"], build: beforeAfter },
  { id: "mkt-storyad", name: "Sneaker drop story", presetId: "story", tags: ["story", "sneakers", "drop", "swipe", "vertical"], palette: ["#121212", "#ff6b1a", "#ffffff"], build: storyAd },
  { id: "mkt-leaderboard", name: "SaaS banner", presetId: "link", tags: ["saas", "banner", "app", "product", "cta"], palette: ["#eaf4ff", "#2459c4", "#10243e"], build: leaderboard },
  { id: "mkt-skyscraper", name: "Fintech display ad", presetId: "portrait", tags: ["fintech", "savings", "display", "city"], palette: ["#0f2e2f", "#f2b880", "#f1ece2"], build: skyscraper },
  { id: "mkt-emailhead", name: "Newsletter header", presetId: "link", tags: ["email", "newsletter", "header", "editorial"], palette: ["#f6efe6", "#b8442c", "#2b211c"], build: emailHeader },
  { id: "mkt-retarget", name: "Cart reminder ad", presetId: "sq", tags: ["retargeting", "discount", "coupon", "cart"], palette: ["#fdf1ec", "#e4533c", "#12343b"], build: retargeting },
  { id: "mkt-billboard", name: "Transit billboard", presetId: "hd", tags: ["billboard", "outdoor", "bold", "city"], palette: ["#ffd60a", "#111111", "#ffffff"], build: billboard },
  { id: "mkt-magazine", name: "Magazine luxe ad", presetId: "a4", tags: ["luxury", "fashion", "serif", "print"], palette: ["#111111", "#ffffff", "#e8e2d8"], build: magazineAd },
  { id: "mkt-preroll", name: "Video thumbnail", presetId: "yt", tags: ["youtube", "thumbnail", "video", "bold"], palette: ["#0e0e13", "#ffd60a", "#ff2d2d"], build: preroll },
  { id: "mkt-pin", name: "Promoted recipe pin", presetId: "portrait", tags: ["pinterest", "recipe", "food", "vertical"], palette: ["#fff7ee", "#a84b00", "#1e3a5f"], build: pinRecipe },
  { id: "mkt-sponsored", name: "Sponsored stat", presetId: "sq", tags: ["linkedin", "b2b", "report", "stat"], palette: ["#f1f4f8", "#2f4a94", "#172133"], build: sponsored },
  { id: "mkt-compare", name: "Us-vs-them table", presetId: "link", tags: ["comparison", "table", "saas", "checkmarks"], palette: ["#efeaff", "#5b3df5", "#241b4b"], build: comparison },
  { id: "mkt-testimonial", name: "Customer quote ad", presetId: "portrait", tags: ["testimonial", "quote", "review", "stars"], palette: ["#fff4e8", "#e5482a", "#241a33"], build: testimonialAd },
  { id: "mkt-feature", name: "Feature callouts", presetId: "sq", tags: ["feature", "product", "sneakers", "callout"], palette: ["#f2f2f2", "#e2551b", "#111111"], build: featureCallout },
  { id: "mkt-lto", name: "Flash sale countdown", presetId: "sq", tags: ["sale", "urgent", "countdown", "red"], palette: ["#c8102e", "#ffd23f", "#ffffff"], build: lto },
  { id: "mkt-app", name: "App install", presetId: "portrait", tags: ["app", "phone", "download", "fitness"], palette: ["#10201a", "#b8e05a", "#eef3e8"], build: appInstall },
  { id: "mkt-lead", name: "Lead magnet guide", presetId: "portrait", tags: ["ebook", "free", "download", "lead magnet"], palette: ["#16123a", "#ffcc4d", "#f6f3ff"], build: leadMagnet },
  { id: "mkt-bogo", name: "BOGO sneakers", presetId: "sq", tags: ["bogo", "playful", "sale", "sneakers"], palette: ["#ffe3ef", "#d6246e", "#ffd23f"], build: bogo },
  { id: "mkt-ship", name: "Free-shipping banner", presetId: "link", tags: ["shipping", "delivery", "banner", "ecommerce"], palette: ["#e8f1f5", "#1a6390", "#f2a541"], build: freeShip },
  { id: "mkt-ticket", name: "Conference ticket", presetId: "portrait", tags: ["ticket", "conference", "event", "summit"], palette: ["#0b0b0f", "#c6ff3d", "#ffffff"], build: eventTicket },
];
