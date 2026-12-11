// Events — invitations, posters, flyers and tickets built on the template kit
// (tasks/plan-2026-11-05-templates.md). Page space, measured type, real photos.
import { uid, type VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Kit, Palette, ShapeOpts, TextOpts } from "./kit/index";
import type { Template } from "./index";

type EventTemplate = Omit<Template, "category"> & { palette: string[] };

// ---------- local helpers ----------

/** scale an absolute M/L/C/Z path (x y pairs) authored in a 100-unit box */
function scalePath(d: string, sx: number, sy = sx): string {
  let i = 0;
  return d.replace(/-?\d*\.?\d+/g, (n) => String(Math.round(parseFloat(n) * (i++ % 2 ? sy : sx) * 10) / 10));
}

const HEART = "M50 88 C22 68 0 50 0 27 C0 11 12 0 27 0 C38 0 46 6 50 15 C54 6 62 0 73 0 C88 0 100 11 100 27 C100 50 78 68 50 88 Z";
const BAT = "M50 14 C47 8 43 6 38 9 C32 2 18 0 0 6 C10 10 14 18 12 28 C20 22 28 23 32 32 C38 26 44 27 50 40 C56 27 62 26 68 32 C72 23 80 22 88 28 C86 18 90 10 100 6 C82 0 68 2 62 9 C57 6 53 8 50 14 Z";

function heart(k: Kit, x: number, y: number, s: number, fill: string, o: ShapeOpts = {}) {
  return k.path(x, y, s, s * 0.88, scalePath(HEART, s / 100), fill, { name: "heart", ...o });
}

function bat(k: Kit, x: number, y: number, s: number, fill: string, o: ShapeOpts = {}) {
  return k.path(x, y, s, s * 0.4, scalePath(BAT, s / 100), fill, { name: "bat", ...o });
}

/** paw print: pad + four toes, centred on (cx, cy) */
function paw(k: Kit, cx: number, cy: number, s: number, fill: string, opacity = 100) {
  k.ellipse(cx - s * 0.42, cy - s * 0.12, s * 0.84, s * 0.7, fill, { name: "paw pad", opacity });
  for (const [dx, dy] of [[-0.56, -0.42], [-0.2, -0.7], [0.2, -0.7], [0.56, -0.42]]) {
    k.ellipse(cx + dx * s - s * 0.15, cy + dy * s - s * 0.19, s * 0.3, s * 0.38, fill, { name: "paw toe", opacity });
  }
}

/** a row of pills that wraps inside [x, x+maxW]; returns the bottom y */
function chips(k: Kit, labels: string[], x: number, y: number, maxW: number, o: Partial<TextOpts> & { size: number; bg?: string; stroke?: string; strokeWidth?: number }, gap = k.u * 1.4): number {
  let cx = x, cy = y, bottom = y;
  for (const label of labels) {
    const probe = kit(k.w, k.h, k.pal, k.pair).pill(label, 0, 0, o);
    if (cx > x && cx + probe.w > x + maxW) { cx = x; cy = bottom + gap; }
    const p = k.pill(label, cx, cy, o);
    cx += p.w + gap;
    bottom = Math.max(bottom, cy + p.h);
  }
  return bottom;
}

/** round sticker: an upright disc (so contrast and hit-testing stay exact)
 *  with centred, optionally tilted text — the kit badge rotates the disc too */
function sticker(k: Kit, cx: number, cy: number, r: number, lines: string, o: Partial<TextOpts> & { size: number; bg: string; color: string; rotation?: number }) {
  const groupId = uid();
  k.circle(cx, cy, r, o.bg, { name: "sticker", groupId, shadow: softShadow(k, 1) });
  const t = { font: k.pair.display, weight: k.pair.displayWeight, ...o, width: r * 1.6, align: "center" as const };
  const probe = kit(k.w, k.h, k.pal, k.pair).text(lines, 0, 0, t);
  return k.text(lines, cx - r * 0.8, cy - probe.h / 2, { ...t, groupId, name: "sticker text" });
}

/** firework: glow + many-pointed burst + hot core */
function burst(k: Kit, cx: number, cy: number, r: number, color: string) {
  k.glow(cx, cy, r * 1.5, color, 0.35);
  k.star(cx - r, cy - r, r * 2, r * 2, color, 18, 0.12, { name: "burst", opacity: 80 });
  k.star(cx - r * 0.55, cy - r * 0.55, r * 1.1, r * 1.1, "#ffffff", 12, 0.18, { name: "burst core", opacity: 70 });
}

// ---------- templates ----------

/* Music festival poster — full-bleed confetti crowd, giant stacked type, date rail */
function festMusic(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "impact");
  const { m, u, pal } = k;
  const ink = "#120a2e";
  k.bg(ink);
  k.photo("concert4", 0, 0, w, h * 0.74, { focusY: 0.3, name: "festival crowd" });
  k.scrim(0, h * 0.26, w, h * 0.48 + 2, ink, "bottom", 1);
  k.scrim(0, 0, w, h * 0.2, ink, "top", 0.75);
  k.glow(w * 0.92, h * 0.66, w * 0.5, pal.accent2, 0.3);
  k.eyebrow("Harbor Park presents", m, m, { size: u * 2.6, color: "#ffffff" });
  k.pill("3 DAYS · 40 ARTISTS", w - m, m - u * 1.1, { size: u * 2.6, anchor: "right", bg: pal.accent, color: ink });
  const a = k.head("VOLT", m - u * 0.8, h * 0.34, { size: u * 27, color: "#ffffff", name: "title a" });
  const b = k.head("FEST", m - u * 0.8, k.below(a, -u * 6.5), { size: u * 27, color: pal.accent, name: "title b" });
  const l1 = k.text("GLASS TIDES · MIRA SOL · KANO", m, k.below(b, u * 1.5), { size: u * 4.4, font: k.pair.body, weight: 700, color: "#ffffff", width: w - m * 2, name: "headliners" });
  k.body("Paper Suns · Lumen · Okra Club · Night Swim + 34 more", m, k.below(l1, u * 1), { size: u * 2.6, color: "#c9c3ea", width: w - m * 2 });
  const rh = u * 8.5;
  k.rect(m, h - m - rh, w - m * 2, rh, pal.accent, { rx: u * 1.5, name: "date rail" });
  k.text("AUG 22–24  ·  HARBOR PARK  ·  FROM $89", m, h - m - rh / 2 - u * 2, { size: u * 3.3, font: k.pair.body, weight: 700, color: ink, width: w - m * 2, align: "center", tracking: 0.04, name: "dates" });
  return k.build();
}

/* Charity gala — midnight + gold, floral centrepiece fading into the card, double frame */
function gala(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "luxe");
  const { m, u, pal } = k;
  const night = "#0d1120";
  k.bg(night);
  k.photo("flowers4", 0, 0, w, h * 0.5, { focusY: 0.55, name: "centrepiece" });
  k.scrim(0, h * 0.1, w, h * 0.4 + 2, night, "bottom", 1);
  k.scrim(0, 0, w, h * 0.12, night, "top", 0.5);
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.25), name: "gold frame" });
  k.rect(u * 4.4, u * 4.4, w - u * 8.8, h - u * 8.8, "transparent", { stroke: pal.accent, strokeWidth: 1, opacity: 55, name: "inner frame" });
  const ey = k.eyebrow("You are cordially invited to", 0, h * 0.46, { size: u * 2.2, width: w, align: "center", color: pal.accent });
  const t = k.head("The Winter Gala", m, k.below(ey, u * 1.6), { size: u * 12, width: w - m * 2, align: "center", color: "#f4efe3", accent: { word: "Winter", color: pal.accent }, name: "headline" });
  k.hr(w / 2 - u * 6, k.below(t, u * 2.6), u * 12, pal.accent);
  const d = k.body("An evening of dinner, strings and a live auction for the Riverside Children's Fund.", m + u * 3, k.below(t, u * 6), { size: u * 2.7, width: w - m * 2 - u * 6, align: "center", color: pal.muted });
  const when = k.text("SATURDAY · 14 DECEMBER · 7 PM", 0, k.below(d, u * 4.5), { size: u * 2.2, font: k.pair.body, weight: 600, color: "#f4efe3", tracking: 0.2, width: w, align: "center", name: "date" });
  k.body("The Meridian Hotel · Grand Ballroom · Black tie", 0, k.below(when, u * 1.4), { size: u * 2.2, width: w, align: "center", color: pal.muted });
  k.pill("RSVP BY 30 NOVEMBER", w / 2, h - m - u * 8, { size: u * 2.2, anchor: "center", bg: night, stroke: pal.accent, strokeWidth: 1, color: pal.accent, tracking: 0.2 });
  return k.build();
}

/* Sourdough workshop — olive + friendly type, rounded photo, rotated price badge */
function workshop(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "friendly");
  const { m, u, pal } = k;
  k.bg();
  k.blob(w * 0.96, h * 0.04, u * 24, pal.accent2, 3, { opacity: 22 });
  const ey = k.eyebrow("Hands-on workshop", m, m, { size: u * 2.4 });
  const t = k.head("Learn sourdough in one Saturday", m, k.below(ey, u * 1.8), { size: u * 8.4, width: w - m * 2 - u * 6, accent: { word: "sourdough", color: pal.accent }, name: "headline" });
  const py = k.below(t, u * 4);
  const fy = h - m - u * 8;
  k.photo("bakery2", m, py, w - m * 2, fy - u * 4 - py, { shape: "round", rx: u * 3, focusY: 0.45, name: "fresh loaf" });
  sticker(k, w - m - u * 5, py + u * 3, u * 9, "$65\nall in", { size: u * 3.4, bg: pal.accent, color: pal.onAccent, rotation: 10 });
  const d1 = k.text("Sat 12 April · 9 am – 3 pm", m, fy, { size: u * 2.8, font: k.pair.body, weight: 600, color: pal.ink, name: "date" });
  k.body("Crumb & Co. Bakery, 18 Mill Lane", m, k.below(d1, u * 0.8), { size: u * 2.4 });
  k.pill("Save a seat", w - m, fy + u * 0.4, { size: u * 2.8, anchor: "right", bg: pal.ink, color: pal.bg });
  return k.build();
}

/* Grand opening — split square: warm text panel + dining-room photo + sticker */
function grandOpen(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "clean");
  const { m, u, pal } = k;
  k.bg();
  const px = w * 0.52;
  k.photo("restaurant4", px, 0, w - px, h, { focusX: 0.4, name: "dining room" });
  const ey = k.eyebrow("Harbour Table · Dock St", m, m + u * 2, { size: u * 2.4 });
  const t = k.head("Grand Opening", m, k.below(ey, u * 2.5), { size: u * 9, width: px - m - u * 3, name: "headline" });
  k.hr(m, k.below(t, u * 3.5), u * 9, pal.accent, u * 0.6);
  k.body("Ribbon cutting at 10, free tastings until 2 and 20% off every table all weekend.", m, k.below(t, u * 7.5), { size: u * 2.8, width: px - m - u * 7 });
  const p = k.pill("Book a table", m, h - m - u * 6.5, { size: u * 2.8, bg: pal.ink, color: pal.bg });
  k.text("SAT 8 JUNE · 10 AM", m, k.top(p.box) - u * 7, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, tracking: 0.08, name: "date" });
  sticker(k, w - m - u * 8, h - m - u * 8, u * 11, "20%\nOFF", { size: u * 4.4, bg: pal.accent2, color: pal.ink, rotation: -10 });
  return k.build();
}

/* Halloween — moonlit night, bats and a carved pumpkin built from shapes */
const HALLOW: Palette = { id: "hallow", bg: "#140c22", surface: "#211634", ink: "#f3e5c3", muted: "#b9adc9", accent: "#f07a1f", accent2: "#7a4fd0", onAccent: "#140c22", dark: true };
function halloween(w: number, h: number): VecObject[] {
  const k = kit(w, h, HALLOW, "royal");
  const { m, u, pal } = k;
  k.bg(linear(180, "#24163d", "#0a0612"));
  const mx = w / 2, my = h * 0.25, mr = u * 21;
  k.glow(mx, my, mr * 2.2, "#f3e5c3", 0.3);
  k.circle(mx, my, mr, "#f3e5c3", { name: "moon" });
  k.circle(mx + mr * 0.35, my - mr * 0.3, mr * 0.18, "#e4d3ab", { name: "crater" });
  k.circle(mx - mr * 0.4, my + mr * 0.1, mr * 0.12, "#e4d3ab", { name: "crater" });
  bat(k, mx - mr * 1.3, my - mr * 0.9, u * 14, "#0a0612");
  bat(k, mx + mr * 0.4, my - mr * 0.25, u * 9, "#0a0612");
  bat(k, mx + mr * 1.05, my - mr * 1.1, u * 7, "#0a0612");
  // pumpkin
  const pc = my + mr * 0.95, ps = u * 13;
  k.rect(mx - ps * 0.08, pc - ps * 0.95, ps * 0.16, ps * 0.4, "#4d7a2a", { rx: ps * 0.05, name: "stem" });
  k.ellipse(mx - ps * 1.1, pc - ps * 0.7, ps * 1.3, ps * 1.4, shade(pal.accent, -0.12), { name: "pumpkin left" });
  k.ellipse(mx - ps * 0.2, pc - ps * 0.7, ps * 1.3, ps * 1.4, shade(pal.accent, -0.12), { name: "pumpkin right" });
  k.ellipse(mx - ps * 0.6, pc - ps * 0.74, ps * 1.2, ps * 1.48, pal.accent, { name: "pumpkin" });
  k.polygon(mx - ps * 0.5, pc - ps * 0.32, ps * 0.32, ps * 0.28, "#2a1404", 3, { name: "eye" });
  k.polygon(mx + ps * 0.18, pc - ps * 0.32, ps * 0.32, ps * 0.28, "#2a1404", 3, { name: "eye" });
  k.path(mx - ps * 0.55, pc + ps * 0.1, ps * 1.1, ps * 0.35, scalePath("M0 0 L20 30 L35 10 L50 32 L65 10 L80 30 L100 0 C80 40 20 40 0 0 Z", ps * 1.1 / 100, ps * 0.35 / 40), "#2a1404", { name: "grin" });
  const ey = k.eyebrow("Costume required · 18+", 0, h * 0.55, { size: u * 2.4, width: w, align: "center" });
  const t = k.head("The Haunted Cellar", m, k.below(ey, u * 1.8), { size: u * 8.6, width: w - m * 2, align: "center", accent: { word: "Haunted", color: pal.accent }, name: "headline" });
  const b = k.body("Spooky cocktails, a live DJ and a $200 bar tab for the best costume.", m + u * 4, k.below(t, u * 2.5), { size: u * 2.8, width: w - m * 2 - u * 8, align: "center" });
  k.text("FRIDAY 31 OCTOBER · 9 PM", 0, k.below(b, u * 3), { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, width: w, align: "center", tracking: 0.12, name: "date" });
  k.pill("hauntedcellar.com", w / 2, h - m - u * 6.5, { size: u * 2.8, anchor: "center", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Christmas party — deep red story, hanging baubles, script + serif title, cream card */
function xmasParty(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "elegant");
  const { m, u } = k;
  const gold = "#e8c97a", cream = "#fff4e6", red = "#7a1f2b";
  k.bg(linear(180, "#8e2433", "#4a0e18"));
  k.dots(u * 6, u * 6, 9, 17, w / 9, u * 0.5, "#ffffff", { opacity: 22 });
  const baubles: [number, number, number, string][] = [[0.22, 0.13, 6.5, gold], [0.5, 0.2, 9, cream], [0.78, 0.11, 5.5, "#3f7a55"]];
  for (const [fx, fy, r, c] of baubles) {
    const cx = w * fx, cy = h * fy;
    k.rect(cx - 1, 0, 2, cy - u * r, gold, { name: "string", opacity: 70 });
    k.rect(cx - u * 1.4, cy - u * r - u * 1.4, u * 2.8, u * 1.8, gold, { rx: u * 0.4, name: "cap" });
    k.circle(cx, cy, u * r, c, { name: "bauble", shadow: softShadow(k, 0.8) });
    k.circle(cx - u * r * 0.35, cy - u * r * 0.35, u * r * 0.22, "#ffffff", { name: "shine", opacity: 55 });
  }
  k.glow(w / 2, h * 0.4, w * 0.55, gold, 0.18);
  const s = k.text("Merry", 0, h * 0.3, { size: u * 18, font: "Dancing Script", weight: 700, color: gold, width: w, align: "center", name: "script" });
  const t = k.head("CHRISTMAS", 0, k.below(s, -u * 1.5), { size: u * 13, width: w, align: "center", color: cream, tracking: 0.04, name: "title" });
  const ey = k.eyebrow("The Nordwind office party", 0, k.below(t, u * 2.5), { size: u * 2.8, width: w, align: "center", color: gold });
  const cy = k.below(ey, u * 9);
  const card = k.rect(m, cy, w - m * 2, u * 40, cream, { rx: u * 3, name: "details card", shadow: softShadow(k, 1.4, "#2a0008") });
  const d = k.text("FRIDAY 19 DECEMBER", m, cy + u * 7, { size: u * 5, font: k.pair.display, weight: 700, color: red, width: w - m * 2, align: "center", name: "date" });
  const v = k.body("7 PM till late · The Glasshouse, 4 Quay St\nUgly sweaters very much encouraged", m + u * 5, k.below(d, u * 2), { size: u * 2.8, width: w - m * 2 - u * 10, align: "center", color: "#5a3b3f" });
  const p = k.pill("RSVP by 12 Dec", w / 2, k.below(v, u * 4), { size: u * 2.8, anchor: "center", bg: red, color: cream });
  card.h = Math.round(k.below(p.box, u * 7) - cy);
  k.body("Secret Santa · $25 limit", 0, h - m - u * 4, { size: u * 2.8, width: w, align: "center", color: cream });
  return k.build();
}

/* Wedding invitation — arch photo with gold outline, names with script ampersand */
function wedding(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "luxe");
  const { m, u, pal } = k;
  k.bg();
  const aw = w * 0.56, ax = (w - aw) / 2, ay = m + u * 1.5, ah = h * 0.44;
  k.arch(ax - u * 1.6, ay - u * 1.6, aw + u * 3.2, ah + u * 3.2, "transparent", { stroke: pal.accent2, strokeWidth: Math.max(1, u * 0.22), name: "arch outline" });
  const f = k.photo("wedding2", ax, ay, aw, ah, { shape: "arch", focusY: 0.3, name: "couple" });
  const ey = k.eyebrow("Together with their families", 0, k.below(f, u * 6), { size: u * 2.2, width: w, align: "center", color: pal.muted });
  const n = k.head("Amara & Jonas", m, k.below(ey, u * 1.6), { size: u * 10.5, width: w - m * 2, align: "center", accent: { word: "&", font: "Dancing Script", color: pal.accent2 }, name: "names" });
  const b = k.body("request the pleasure of your company\nat the celebration of their marriage", m, k.below(n, u * 2), { size: u * 2.6, width: w - m * 2, align: "center" });
  const d = k.eyebrow("Saturday · 14 June 2026", 0, k.below(b, u * 4), { size: u * 2.6, width: w, align: "center", color: pal.ink });
  k.body("Half past four · Rosehill Gardens, Napa", 0, k.below(d, u * 1.2), { size: u * 2.6, width: w, align: "center" });
  k.hr(w / 2 - u * 5, h - m - u * 7, u * 10, pal.accent2);
  k.body("Reception to follow · RSVP by 1 May", 0, h - m - u * 4, { size: u * 2.2, width: w, align: "center", color: pal.accent });
  return k.build();
}

/* Kids birthday — blue party square, confetti, balloons, giant name */
const PARTY: Palette = { id: "party", bg: "#2459c4", surface: "#ffffff", ink: "#ffffff", muted: "#dbe6ff", accent: "#ffd23f", accent2: "#ff6fa8", onAccent: "#1b2f6b", dark: true };
function birthday(w: number, h: number): VecObject[] {
  const k = kit(w, h, PARTY, "rounded");
  const { m, u, pal } = k;
  k.bg(linear(160, "#3a6fe0", "#1f4fb8"));
  const conf: [number, number, number, string, number][] = [
    [0.08, 0.06, 0, pal.accent, 24], [0.3, 0.04, 1, pal.accent2, 0], [0.52, 0.09, 0, "#7ee0c3", -30], [0.94, 0.08, 1, pal.accent, 0],
    [0.62, 0.9, 0, pal.accent2, 40], [0.88, 0.93, 1, "#7ee0c3", 0], [0.04, 0.55, 1, pal.accent2, 0], [0.56, 0.62, 0, "#ffffff", -20],
    [0.97, 0.5, 0, pal.accent, 60], [0.42, 0.95, 1, pal.accent, 0],
  ];
  for (const [fx, fy, kind, c, rot] of conf) {
    if (kind) k.circle(w * fx, h * fy, u * 1.1, c, { name: "confetti" });
    else k.rect(w * fx, h * fy, u * 3.4, u * 1.1, c, { rx: u * 0.4, rotation: rot, name: "confetti" });
  }
  const balloons: [number, number, string][] = [[0.79, 0.3, pal.accent2], [0.66, 0.42, pal.accent], [0.9, 0.46, "#7ee0c3"]];
  for (const [fx, fy, c] of balloons) {
    const bx = w * fx, by = h * fy, bw = u * 13, bh = u * 16;
    k.path(bx - u * 3, by + bh / 2, u * 6, h * 0.86 - by - bh / 2, scalePath("M50 0 C20 30 80 60 50 100", u * 6 / 100, (h * 0.86 - by - bh / 2) / 100), "none", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.25), opacity: 70, name: "string" });
    k.polygon(bx - u * 1.2, by + bh / 2 - u * 0.6, u * 2.4, u * 1.8, shade(c, -0.15), 3, { name: "knot" });
    k.ellipse(bx - bw / 2, by - bh / 2, bw, bh, c, { name: "balloon", shadow: softShadow(k, 0.7, "#0b2a6b") });
    k.ellipse(bx - bw * 0.3, by - bh * 0.32, bw * 0.18, bh * 0.24, "#ffffff", { name: "shine", opacity: 45 });
  }
  const ey = k.eyebrow("You're invited to", m, h * 0.17, { size: u * 2.6, color: "#ffffff" });
  const t = k.head("Milo's 7th Birthday", m, k.below(ey, u * 2), { size: u * 10.5, width: w * 0.5, color: "#ffffff", accent: { word: "7th", color: pal.accent }, name: "headline" });
  const b = k.body("Pizza, pool games and a giant piñata.", m, k.below(t, u * 3), { size: u * 3, width: w * 0.46, color: "#ffffff" });
  k.pill("SAT 15 JUNE · 3 PM", m, k.below(b, u * 4), { size: u * 3, bg: pal.accent, color: pal.onAccent });
  k.body("12 Beck Lane · RSVP to Sara, 555-0142", m, h - m - u * 3, { size: u * 2.6, color: "#ffffff" });
  return k.build();
}

/* Baby shower — blush, circle bouquet photo, script title */
function babyShower(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "classic");
  const { m, u, pal } = k;
  k.bg(linear(180, "#fbefeb", pal.bg));
  const cx = w / 2, cy = h * 0.27, r = u * 21;
  k.blob(cx + u * 4, cy + u * 2, r * 1.22, pal.accent2, 7, { opacity: 45 });
  k.photo("flowers2", cx - r, cy - r, r * 2, r * 2, { shape: "circle", stroke: "#ffffff", strokeWidth: u * 1.2, shadow: softShadow(k, 1), name: "bouquet" });
  k.circle(cx - r * 1.15, cy - r * 0.7, u * 1.6, pal.accent, { name: "dot", opacity: 70 });
  k.circle(cx + r * 1.2, cy + r * 0.85, u * 2.2, pal.accent2, { name: "dot" });
  const s = k.text("Oh baby!", 0, cy + r + u * 5, { size: u * 14, font: "Dancing Script", weight: 700, color: pal.accent, width: w, align: "center", name: "script" });
  const ey = k.eyebrow("A shower for Priya Shah", 0, k.below(s, u * 1), { size: u * 2.6, width: w, align: "center", color: pal.ink });
  const b = k.body("Join us for brunch, silly games and a mountain of tiny socks.", m + u * 8, k.below(ey, u * 2.5), { size: u * 3, width: w - m * 2 - u * 16, align: "center" });
  const d = k.text("SUNDAY 5 MAY · 2 PM", 0, k.below(b, u * 4), { size: u * 3, font: k.pair.body, weight: 700, color: pal.ink, width: w, align: "center", tracking: 0.12, name: "date" });
  k.body("12 Maple Court, Austin", 0, k.below(d, u * 1), { size: u * 2.6, width: w, align: "center" });
  k.pill("Registry · littlewonders.com/priya", w / 2, h - m - u * 6.5, { size: u * 2.6, anchor: "center", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Founders mixer — moody bar photo, teal scrim from the left, serif headline */
function mixer(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "modern");
  const { m, u, pal } = k;
  k.bg();
  k.photo("restaurant3", w * 0.25, 0, w * 0.75, h, { focusX: 0.6, name: "bar room" });
  k.scrim(w * 0.25, 0, w * 0.6, h, pal.bg, "left", 1);
  k.rect(0, 0, w, h, pal.bg, { opacity: 18, name: "tint" });
  const cw = w * 0.56;
  const ey = k.eyebrow("Founders mixer · No. 12", m, m + u * 2, { size: u * 2.4 });
  const t = k.head("No pitches, just people.", m, k.below(ey, u * 2.5), { size: u * 11, width: cw, accent: { word: "people.", color: pal.accent }, name: "headline" });
  k.body("Drinks, small plates and 80 founders from across the city.", m, k.below(t, u * 3), { size: u * 2.8, width: cw * 0.85 });
  const p = k.pill("Grab a spot · foundersmix.co", m, h - m - u * 6.4, { size: u * 2.8, bg: pal.accent, color: pal.onAccent });
  const v = k.body("The Copper Bar, 9 Front St", m, k.top(p.box) - u * 7, { size: u * 2.8, color: pal.muted });
  k.text("THU 12 JUNE · 6 PM", m, k.top(v) - u * 4.6, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, tracking: 0.1, name: "date" });
  return k.build();
}

/* Webinar — lavender gradient, browser card with live photo, host row */
function webinarOnline(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "friendly");
  const { m, u, pal } = k;
  k.bg(linear(180, "#e9e2ff", "#faf8ff"));
  k.glow(w * 0.95, h * 0.05, w * 0.5, pal.accent2, 0.35);
  const bx = m, by = m, bw = w - m * 2, bh = h * 0.43;
  k.rect(bx, by, bw, bh, "#ffffff", { rx: u * 2.4, name: "browser", shadow: softShadow(k, 1.6, "#3b2a8a") });
  [0, 1, 2].forEach((i) => k.circle(bx + u * 3 + i * u * 2.6, by + u * 2.6, u * 0.85, ["#ff6b6b", "#ffc145", "#3ccf7a"][i], { name: "window dot" }));
  k.photo("office2", bx + u * 1.6, by + u * 5.2, bw - u * 3.2, bh - u * 6.8, { shape: "round", rx: u * 1.4, focusY: 0.4, name: "team on call" });
  k.pill("LIVE · 6 PM CET", bx + u * 4, by + u * 8, { size: u * 2.4, bg: "#c62f3a", color: "#ffffff" });
  const ey = k.eyebrow("Free webinar · 45 minutes", m, k.below({ ...k.objs[0], y: by - h / 2, h: bh } as VecObject, u * 6), { size: u * 2.4 });
  const t = k.head("Pricing pages that convert", m, k.below(ey, u * 1.6), { size: u * 8.4, width: bw, accent: { word: "convert", color: pal.accent }, name: "headline" });
  k.body("A teardown of 12 real SaaS pricing pages, plus a worksheet to fix yours.", m, k.below(t, u * 2.4), { size: u * 3, width: bw * 0.86 });
  const ry = h - m - u * 9;
  k.photo("portrait1", m, ry, u * 9, u * 9, { shape: "circle", focusY: 0.3, name: "host" });
  const nm = k.text("Lena Park", m + u * 12, ry + u * 1, { size: u * 3, font: k.pair.body, weight: 700, color: pal.ink, name: "host name" });
  k.body("Growth lead, Fieldkit", m + u * 12, k.below(nm, u * 0.4), { size: u * 2.4 });
  k.pill("Register free", w - m, ry + u * 1.2, { size: u * 3, anchor: "right" });
  return k.build();
}

/* Charity 5K — coral, giant numerals, dashed route, details card */
function charityRun(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "condensed");
  const { m, u, pal } = k;
  k.bg();
  k.circle(w * 0.98, h * 0.02, u * 34, pal.accent, { opacity: 9, name: "sun" });
  const big = k.head("5K", m - u * 1.2, m - u * 4, { size: u * 50, color: pal.accent, name: "5K" });
  // finisher medal
  const mx = w - m - u * 15, my = m + u * 30, mr = u * 11;
  k.path(mx - u * 9, m - u * 2, u * 18, my - m + u * 2, scalePath("M0 0 L36 0 L64 100 L36 100 Z", u * 0.18, (my - m + u * 2) / 100), shade(pal.accent2, -0.15), { name: "ribbon" });
  k.path(mx - u * 9, m - u * 2, u * 18, my - m + u * 2, scalePath("M64 0 L100 0 L64 100 L36 100 Z", u * 0.18, (my - m + u * 2) / 100), pal.accent2, { name: "ribbon" });
  k.circle(mx, my, mr, "#f2b84b", { name: "medal", shadow: softShadow(k, 1) });
  k.circle(mx, my, mr * 0.78, "transparent", { stroke: "#d49a2e", strokeWidth: Math.max(1, u * 0.5), name: "medal rim" });
  k.star(mx - mr * 0.45, my - mr * 0.47, mr * 0.9, mr * 0.9, "#fff6dc", 5, 0.45, { name: "medal star" });
  const t = k.head("RUN FOR SCHOOL MEALS", m, k.below(big, -u * 6), { size: u * 11, width: w - m * 2, color: pal.ink, name: "headline" });
  const cy = k.below(t, u * 4), ch = u * 17;
  k.rect(m, cy, w - m * 2, ch, pal.surface, { rx: u * 2.4, name: "details card", shadow: softShadow(k, 1) });
  const d = k.text("Sun 6 Oct · 9 AM · Riverside Park", m, cy + u * 4, { size: u * 3.2, font: k.pair.body, weight: 700, color: pal.ink, width: w - m * 2, align: "center", name: "date" });
  k.body("$25 entry · every finisher gets a medal", m, k.below(d, u * 1.2), { size: u * 2.8, width: w - m * 2, align: "center" });
  // dashed route from start to finish
  const py = h - m - u * 7.5, ry = cy + ch + u * 5, rh = py - ry - u * 5;
  k.path(m + u * 1.5, ry, w - m * 2 - u * 3, rh, scalePath("M0 80 C18 0 38 100 58 45 C72 10 86 70 100 15", (w - m * 2 - u * 3) / 100, rh / 100), "none", { stroke: pal.accent2, strokeWidth: u * 0.6, dash: [u * 1.8, u * 1.4], name: "route" });
  k.circle(m + u * 1.5, ry + rh * 0.8, u * 1.5, pal.ink, { name: "start" });
  k.circle(w - m - u * 1.5, ry + rh * 0.15, u * 2, pal.accent, { name: "finish", stroke: pal.surface, strokeWidth: u * 0.6 });
  k.pill("Sign up at run4meals.org", w / 2, py, { size: u * 3.2, anchor: "center", bg: pal.ink, color: "#ffffff" });
  return k.build();
}

/* Gallery opening — framed painting on a warm wall, tracked title, info columns */
function artShow(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "modern");
  const { m, u, pal } = k;
  k.bg("#ece9e3");
  const fw = w * 0.64, fh = fw * 1.2, fx = (w - fw) / 2, fy = m + u * 3;
  k.rect(fx, fy, fw, fh, "#fbfaf7", { name: "mat", stroke: "#1a1a1a", strokeWidth: u * 0.8, shadow: softShadow(k, 1.6) });
  k.photo("texture3", fx + u * 6, fy + u * 6, fw - u * 12, fh - u * 12, { name: "painting" });
  k.circle(fx + fw + u * 3, fy + fh - u * 2, u * 1.3, "#e63946", { name: "red dot" });
  const t = k.head("Slow Light", 0, fy + fh + u * 5, { size: u * 16, width: w, align: "center", name: "title" });
  const ly = k.below(t, u * 5);
  k.hr(m, ly, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 40 });
  const cols: [string, string][] = [["Artist", "Nia Rue"], ["Dates", "4–28 October"], ["Opening", "Thu 3 Oct, 6 PM"]];
  const colW = (w - m * 2) / 3;
  cols.forEach(([lab, val], i) => {
    const lb = k.eyebrow(lab, m + colW * i, ly + u * 3, { size: u * 2.2, color: pal.muted });
    k.text(val, m + colW * i, k.below(lb, u * 1), { size: u * 3.2, font: k.pair.body, weight: 700, color: pal.ink, name: lab });
  });
  k.body("Gallery Nord · 21 Vester St, Copenhagen · Free entry", m, h - m - u * 2, { size: u * 2.2, color: pal.ink });
  return k.build();
}

/* Author signing — espresso, book mock-up from shapes, centred programme */
function bookSigning(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "vintage");
  const { m, u, pal } = k;
  k.bg(linear(180, "#35251c", "#1f150f"));
  const bw = u * 40, bh = u * 58, bx = (w - bw) / 2, by = m + u * 8;
  k.glow(w / 2, by + bh / 2, bw * 1.3, pal.accent, 0.28);
  k.rect(bx, by, bw, bh, "#f3ede0", { rx: u * 0.6, name: "book cover", shadow: { color: "#000000", dx: u * 1.2, dy: u * 2, blur: Math.round(u * 4), opacity: 0.45 } });
  k.rect(bx, by, bw, bh * 0.55, "#b4552d", { rx: u * 0.6, name: "cover band" });
  k.rect(bx, by, u * 1.6, bh, "#000000", { opacity: 14, name: "spine" });
  k.text("The Quiet Build", bx + u * 5, by + u * 7, { size: u * 6.4, font: k.pair.display, color: "#ffffff", width: bw - u * 9, name: "book title" });
  k.circle(bx + bw / 2, by + bh * 0.55, u * 2.4, pal.accent, { name: "seal" });
  k.text("AMARA OSEI", bx, by + bh - u * 7, { size: u * 2.2, font: k.pair.body, weight: 600, color: "#2a1d17", width: bw, align: "center", tracking: 0.2, name: "book author" });
  const ey = k.eyebrow("Meet the author", 0, by + bh + u * 7, { size: u * 2.2, width: w, align: "center" });
  const t = k.head("An evening with\nAmara Osei", m, k.below(ey, u * 1.6), { size: u * 7, width: w - m * 2, align: "center", color: pal.ink, name: "headline" });
  const b = k.body("Reading, Q&A and signed first editions.", m, k.below(t, u * 2), { size: u * 2.6, width: w - m * 2, align: "center" });
  const d = k.text("SAT 9 NOV · 4 PM · CHAPTER ONE BOOKS", 0, k.below(b, u * 3), { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.ink, width: w, align: "center", tracking: 0.12, name: "date" });
  k.pill("Free · reserve a seat", w / 2, Math.min(k.below(d, u * 6), h - m - u * 6), { size: u * 2.6, anchor: "center" });
  return k.build();
}

/* Coding bootcamp — dark story, lime glow, terminal card with syllabus */
function bootcamp(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "grotesk");
  const { m, u, pal } = k;
  k.bg();
  k.glow(w * 0.1, h * 0.12, w * 0.75, pal.accent2, 0.35);
  k.glow(w * 0.95, h * 0.85, w * 0.6, pal.accent, 0.16);
  k.dots(w - m - u * 22, h * 0.07, 6, 4, u * 4, u * 0.45, "#ffffff", { opacity: 30 });
  const ey = k.eyebrow("Northstack bootcamp", m, h * 0.08, { size: u * 2.6 });
  const t = k.head("Code your first app in 12 weeks", m, k.below(ey, u * 2.5), { size: u * 10.5, width: w - m * 2, color: "#ffffff", accent: { word: "12 weeks", color: pal.accent }, name: "headline" });
  const cy = k.below(t, u * 7), chh = u * 64;
  k.rect(m, cy, w - m * 2, chh, pal.surface, { rx: u * 2.4, stroke: "#2c2c38", strokeWidth: Math.max(1, u * 0.2), name: "terminal", shadow: softShadow(k, 2) });
  [0, 1, 2].forEach((i) => k.circle(m + u * 4 + i * u * 3, cy + u * 4, u * 1, ["#ff6b6b", "#ffc145", "#3ccf7a"][i], { name: "window dot" }));
  k.hr(m, cy + u * 8, w - m * 2, "#2c2c38", Math.max(1, u * 0.2));
  let ly = k.text("$ npx create-app my-portfolio", m + u * 5, cy + u * 13, { size: u * 3.4, font: k.pair.body, color: pal.muted, name: "prompt" });
  for (const line of ["+ HTML, CSS & JavaScript", "+ React, APIs & Git", "+ A 1:1 mentor every week", "+ Job support until you're hired"]) {
    ly = k.text(line, m + u * 5, k.below(ly, u * 5), { size: u * 3.4, font: k.pair.body, weight: 600, color: "#ffffff", name: "syllabus" });
  }
  const p = k.pill("Apply now", m, h - m - u * 8, { size: u * 3.2, bg: pal.accent, color: pal.onAccent });
  const n = k.text("Next cohort · 3 Feb 2027", m, k.top(p.box) - u * 12, { size: u * 3.2, font: k.pair.body, weight: 700, color: "#ffffff", name: "cohort" });
  k.body("Part-time · online · $4,900", m, k.below(n, u * 1), { size: u * 2.6 });
  return k.build();
}

/* Yoga retreat — full-bleed lawn practice, floating card with stats */
function yogaRetreat(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.photo("yoga3", 0, 0, w, h, { focusY: 0.4, name: "yoga on the lawn" });
  k.scrim(0, 0, w, h * 0.28, "#0c1f14", "top", 0.75);
  k.eyebrow("Big Sur · 17–19 October", 0, h * 0.06, { size: u * 2.8, width: w, align: "center", color: "#ffffff" });
  const cy = h * 0.56, ch = h - m - cy;
  k.rect(m, cy, w - m * 2, ch, pal.surface, { rx: u * 3.5, name: "card", shadow: softShadow(k, 1.8, "#0c1f14") });
  const ix = m + u * 7, iw = w - m * 2 - u * 14;
  const t = k.head("Three days to breathe", ix, cy + u * 8, { size: u * 9, width: iw, accent: { word: "breathe", color: pal.accent, font: "Caveat", weight: 700 }, name: "headline" });
  const b = k.body("Sunrise flow, forest walks, sound baths and slow meals on the coast.", ix, k.below(t, u * 2.5), { size: u * 3, width: iw });
  const sy = k.below(b, u * 5);
  k.hr(ix, sy, iw, pal.ink, Math.max(1, u * 0.15), { opacity: 20 });
  const stats = ["3 nights", "All levels", "From $480"];
  stats.forEach((s, i) => k.text(s, ix + (iw / 3) * i, sy + u * 3, { size: u * 3, font: k.pair.body, weight: 700, color: pal.ink, name: s }));
  k.pill("Reserve your mat", ix, cy + ch - u * 15, { size: u * 3, bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Food festival — giant type over a huge round dish, stickers */
function foodFest(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "heavy");
  const { m, u, pal } = k;
  k.bg();
  const cx = w / 2, cy = h * 0.74, r = w * 0.46;
  k.circle(cx, cy, r + u * 3.5, "transparent", { stroke: pal.accent2, strokeWidth: u * 0.8, dash: [u * 2, u * 1.5], name: "plate ring" });
  k.photo("food4", cx - r, cy - r, r * 2, r * 2, { shape: "circle", shadow: softShadow(k, 1.6), name: "dish" });
  const ey = k.eyebrow("Old Market Square · 19–20 July", 0, m, { size: u * 2.6, width: w, align: "center", color: shade(pal.accent, -0.25) });
  const t = k.head("TASTE OF THE CITY", m, k.below(ey, u * 2.5), { size: u * 13, width: w - m * 2, align: "center", accent: { word: "CITY", color: pal.accent }, name: "headline" });
  k.body("40 vendors · tacos, bao, gelato & natural wine", 0, k.below(t, u * 2.5), { size: u * 3.2, width: w, align: "center", color: pal.ink });
  sticker(k, w * 0.16, cy - r * 0.62, u * 10, "FREE\nENTRY", { size: u * 3.6, bg: shade(pal.accent, -0.2), color: "#ffffff", rotation: -12 });
  sticker(k, w * 0.86, cy - r * 0.5, u * 9, "11 AM\n–10 PM", { size: u * 3, bg: pal.accent2, color: pal.ink, rotation: 10 });
  k.pill("tasteofthecity.org", w / 2, h - m - u * 7, { size: u * 3.2, anchor: "center", bg: "#ffffff", color: pal.ink, shadow: softShadow(k, 1) });
  return k.build();
}

/* Rooftop cinema — marquee bulbs around a skyline screen, two-column title */
function movieNight(w: number, h: number): VecObject[] {
  const PAL: Palette = { id: "marquee", bg: "#121018", surface: "#1d1a26", ink: "#f7f1e3", muted: "#a9a3b8", accent: "#ffc94d", accent2: "#ff5d5d", onAccent: "#121018", dark: true };
  const k = kit(w, h, PAL, "impact");
  const { m, u, pal } = k;
  k.bg(linear(180, "#1a1626", pal.bg));
  const sx = m, sy = m + u * 5, sw = w - m * 2, sh = h * 0.44;
  k.glow(w / 2, sy + sh / 2, sw * 0.7, pal.accent, 0.14);
  k.rect(sx - u * 2.5, sy - u * 2.5, sw + u * 5, sh + u * 5, "#2a2433", { rx: u * 1.6, name: "marquee frame" });
  const n = 15, gap = (sw + u * 1) / (n - 1);
  k.dots(sx - u * 0.5 - u * 0.9, sy - u * 2.5 - u * 0.9 + u * 1.25, n, 1, gap, u * 0.9, pal.accent, { name: "bulbs top" });
  k.dots(sx - u * 0.5 - u * 0.9, sy + sh + u * 2.5 - u * 0.9 - u * 1.25, n, 1, gap, u * 0.9, pal.accent, { name: "bulbs bottom" });
  k.photo("city2", sx, sy, sw, sh, { focusY: 0.6, name: "skyline screen" });
  const ty = sy + sh + u * 9;
  const t = k.head("ROOFTOP\nCINEMA", m, ty, { size: u * 13, width: sw * 0.56, accent: { word: "CINEMA", color: pal.accent }, name: "title" });
  const rx = m + sw * 0.6, rw = sw * 0.4;
  const e = k.eyebrow("Now showing", rx, ty + u * 2, { size: u * 2.4, color: pal.accent2 });
  const f = k.text("The Grand Budapest Hotel", rx, k.below(e, u * 1.4), { size: u * 3.6, font: k.pair.body, weight: 700, color: pal.ink, width: rw, name: "film" });
  k.body("Fridays in July · 8:30 PM\nDeckchair + popcorn $12", rx, k.below(f, u * 1.6), { size: u * 2.8, width: rw, color: pal.muted });
  const fy = Math.max(k.below(t, u * 4), h - m - u * 6);
  k.hr(m, fy - u * 2.5, sw, pal.ink, Math.max(1, u * 0.15), { opacity: 20 });
  k.body("Level 9, Hale Building · 40 Union St", m, fy, { size: u * 2.8, color: pal.ink });
  k.pill("Book a deckchair", w - m, fy - u * 1.2, { size: u * 2.8, anchor: "right", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Job fair — office photo header, overlapping card, company chips */
function jobFair(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "clean");
  const { m, u, pal } = k;
  k.bg();
  k.photo("office4", 0, 0, w, h * 0.55, { focusY: 0.45, name: "team at work" });
  k.scrim(0, 0, w, h * 0.16, "#0f1726", "top", 0.6);
  k.eyebrow("Civic Hall · Thursday 16 Oct", m, m * 0.8, { size: u * 2.4, color: "#ffffff" });
  const cy = h * 0.46;
  const card = k.rect(m, cy, w - m * 2, h * 0.4, pal.surface, { rx: u * 2.6, name: "card", shadow: softShadow(k, 1.6, "#172133") });
  const ix = m + u * 5, iw = w - m * 2 - u * 10;
  const ey = k.eyebrow("Hiring event", ix, cy + u * 5, { size: u * 2.4, color: shade(pal.accent2, -0.3) });
  const t = k.head("Meet 30 teams hiring right now", ix, k.below(ey, u * 1.6), { size: u * 7.4, width: iw, accent: { word: "hiring", color: pal.accent }, name: "headline" });
  const b = k.body("Product, design, engineering and ops roles. Bring your CV and your questions.", ix, k.below(t, u * 2), { size: u * 2.8, width: iw });
  const cb = chips(k, ["Northbeam", "Fieldkit", "Hale & Co.", "+27 more"], ix, k.below(b, u * 3), iw, { size: u * 2.4, bg: "#e6ecf6", color: pal.ink });
  card.h = Math.round(cb + u * 5 - cy);
  const fy = h - m - u * 6.6;
  k.text("10 AM – 4 PM · Free entry", m, fy + u * 1.4, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.ink, name: "time" });
  k.pill("Register", w - m, fy, { size: u * 2.8, anchor: "right" });
  return k.build();
}

/* Adoption day — tangerine square, navy blob with paw, bold headline */
function petAdopt(w: number, h: number): VecObject[] {
  const k = kit(w, h, "tangerine", "rounded");
  const { m, u, pal } = k;
  k.bg();
  const bx = w * 0.86, by = h * 0.5;
  k.blob(bx, by, u * 36, pal.accent2, 5, { name: "blob" });
  paw(k, bx - u * 6, by + u * 2, u * 22, "#fff7ee", 92);
  for (const [fx, fy, s] of [[0.1, 0.92, 4.5], [0.2, 0.86, 4.5], [0.3, 0.93, 4.5], [0.4, 0.87, 4.5]] as [number, number, number][]) paw(k, w * fx, h * fy, u * s, pal.accent, 30);
  sticker(k, w * 0.6, h * 0.2, u * 9.5, "Fees\nwaived", { size: u * 3.2, bg: shade(pal.accent, -0.18), color: "#ffffff", rotation: -10 });
  const ey = k.eyebrow("Adoption day · Sat 21 Sep", m, m + u * 2, { size: u * 2.6, color: shade(pal.accent, -0.18) });
  const t = k.head("Adopt, don't shop.", m, k.below(ey, u * 2.5), { size: u * 10.5, width: w * 0.5, accent: { word: "don't shop.", color: pal.accent }, name: "headline" });
  const b = k.body("40+ dogs and cats looking for a sofa to call their own.", m, k.below(t, u * 3), { size: u * 3, width: w * 0.42 });
  k.pill("10 AM – 3 PM · Paws Rescue, 5 Elm Rd", m, k.below(b, u * 4), { size: u * 2.6, bg: pal.ink, color: pal.bg });
  return k.build();
}

/* Classic car show — retro striped sun, road to the horizon */
function carShow(w: number, h: number): VecObject[] {
  const PAL: Palette = { id: "retro", bg: "#14213d", surface: "#1c2c50", ink: "#f6efe0", muted: "#b6bfd4", accent: "#ffb627", accent2: "#e5482a", onAccent: "#14213d", dark: true };
  const k = kit(w, h, PAL, "condensed");
  const { m, u, pal } = k;
  k.bg();
  const sx = w * 0.27, sy = h * 0.62, sr = u * 34;
  k.glow(sx, sy, sr * 1.7, pal.accent, 0.2);
  k.circle(sx, sy, sr, linear(180, pal.accent, pal.accent2), { name: "sun" });
  for (let i = 0; i < 5; i++) {
    const yy = sy + sr * 0.05 + i * u * 4.4;
    k.rect(sx - sr - 2, yy, sr * 2 + 4, u * (0.8 + i * 0.45), pal.bg, { name: "sun stripe" });
  }
  const gy = h * 0.74;
  k.rect(0, gy, w, h - gy, "#0d172d", { name: "ground" });
  k.path(sx - u * 40, gy, u * 80, h - gy, scalePath("M46 0 L54 0 L100 100 L0 100 Z", u * 0.8, (h - gy) / 100), "#2a3a63", { name: "road" });
  k.path(sx - u * 1, gy + u * 1.5, u * 2, h - gy - u * 1.5, scalePath("M50 0 L50 100", u * 0.02, (h - gy - u * 1.5) / 100), "none", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.6), dash: [u * 3, u * 2.5], name: "centre line" });
  const x = w * 0.53, cw = w - x - m;
  const ey = k.eyebrow("Sunday 14 September", x, h * 0.11, { size: u * 3.2 });
  const t = k.head("Classic Car Show", x, k.below(ey, u * 1.5), { size: u * 22, width: cw, color: pal.ink, accent: { word: "Classic", color: pal.accent }, name: "headline" });
  const b = k.body("100+ vintage rides, live judging, food trucks and a swing band.", x, k.below(t, u * 2), { size: u * 3.6, width: cw });
  k.pill("FAIRGROUNDS · $10 · KIDS FREE", x, k.below(b, u * 4.5), { size: u * 3.2, bg: pal.accent, color: pal.onAccent, tracking: 0.08 });
  return k.build();
}

/* Runway invite — full-bleed white-dress editorial, Bodoni masthead */
function runway(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "fashion");
  const { m, u } = k;
  k.bg("#0b0b0b");
  k.photo("fashion3", 0, 0, w, h, { focusY: 0.35, name: "runway look" });
  k.scrim(0, h * 0.42, w, h * 0.58, "#0b0b0b", "bottom", 0.97);
  k.scrim(0, 0, w, h * 0.18, "#0b0b0b", "top", 0.6);
  k.eyebrow("Paris · FW26", m, m, { size: u * 2.6, color: "#ffffff" });
  k.text("No. 07", w - m, m, { size: u * 2.6, font: k.pair.body, weight: 600, color: "#ffffff", align: "right", tracking: 0.24, name: "issue" });
  const t = k.head("Atelier Noir", 0, h * 0.68, { size: u * 15, width: w, align: "center", color: "#ffffff", name: "house" });
  const ey = k.eyebrow("The runway show", 0, k.below(t, u * 1.5), { size: u * 2.6, width: w, align: "center", color: "#ff5a66" });
  k.hr(w / 2 - u * 6, k.below(ey, u * 4), u * 12, "#ffffff", Math.max(1, u * 0.15), { opacity: 60 });
  const d = k.text("28 SEPTEMBER · 8 PM · PALAIS ROYAL", 0, k.below(ey, u * 7.5), { size: u * 2.6, font: k.pair.body, weight: 600, color: "#ffffff", width: w, align: "center", tracking: 0.24, name: "date" });
  k.pill("BY INVITATION ONLY", w / 2, Math.max(k.below(d, u * 6), h - m - u * 9), { size: u * 2.6, anchor: "center", bg: "#0b0b0b", stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.15), color: "#ffffff", tracking: 0.24 });
  return k.build();
}

/* Tech summit — deep gradient, orbit rings, stat row */
function techSummit(w: number, h: number): VecObject[] {
  const PAL: Palette = { id: "summit", bg: "#060a18", surface: "#111a36", ink: "#ffffff", muted: "#9aa6c8", accent: "#38e1c6", accent2: "#8b7bff", onAccent: "#060a18", dark: true };
  const k = kit(w, h, PAL, "tech");
  const { m, u, pal } = k;
  k.bg(linear(160, "#060a18", "#101a3d"));
  k.glow(w * 0.85, h * 0.2, w * 0.6, pal.accent2, 0.4);
  k.glow(w * 0.05, h * 0.75, w * 0.5, pal.accent, 0.18);
  const ox = w * 0.68, oy = h * 0.2;
  [14, 24, 34, 44].forEach((r, i) => k.circle(ox, oy, u * r, "transparent", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.18), opacity: 30 - i * 5, name: "orbit" }));
  k.circle(ox, oy, u * 8, linear(135, pal.accent, pal.accent2), { name: "core", shadow: softShadow(k, 1.5, pal.accent2) });
  for (const [r, a, c] of [[24, -0.6, pal.accent], [34, 2.4, pal.accent2], [44, 0.9, pal.accent], [14, 3.8, "#ffffff"]] as [number, number, string][])
    k.circle(ox + Math.cos(a) * u * r, oy + Math.sin(a) * u * r, u * 1.4, c, { name: "node" });
  k.dots(w - m - u * 29, h * 0.6, 10, 4, u * 3.2, u * 0.35, "#ffffff", { opacity: 22 });
  k.eyebrow("Lisbon · 22–23 May 2027", m, m, { size: u * 2.6 });
  const t = k.head("Tech Summit 2027", m, h * 0.36, { size: u * 12, width: w * 0.8, color: "#ffffff", accent: { word: "2027", color: pal.accent }, name: "headline" });
  k.body("Two days of AI, robotics and the people shipping them.", m, k.below(t, u * 3), { size: u * 3.2, width: w * 0.7 });
  const sy = h - m - u * 26, colW = (w - m * 2) / 3;
  k.hr(m, sy, w - m * 2, "#ffffff", Math.max(1, u * 0.15), { opacity: 25 });
  [["120", "speakers"], ["2", "days"], ["40", "workshops"]].forEach(([n, l], i) => {
    const big = k.text(n, m + colW * i, sy + u * 3, { size: u * 7, font: k.pair.display, weight: 700, color: "#ffffff", name: `${l} count` });
    k.body(l, m + colW * i, k.below(big, u * 0.4), { size: u * 3.2 });
  });
  k.pill("Get your pass · from €390", m, h - m - u * 6.5, { size: u * 2.6, bg: pal.accent, color: pal.onAccent });
  k.text("techsummit.io", w - m, h - m - u * 5, { size: u * 2.6, font: k.pair.body, weight: 600, color: pal.muted, align: "right", name: "url" });
  return k.build();
}

/* Homebuyer seminar — house photo, serif headline, numbered agenda, footer bar */
function homebuyer(w: number, h: number): VecObject[] {
  const k = kit(w, h, "ocean", "editorial");
  const { m, u, pal } = k;
  k.bg();
  const f = k.photo("house1", m, m, w - m * 2, h * 0.32, { shape: "round", rx: u * 3, focusY: 0.55, name: "first home" });
  const ey = k.eyebrow("Free seminar · Ridge Realty", m, k.below(f, u * 5), { size: u * 2.4 });
  const t = k.head("Your first home, explained.", m, k.below(ey, u * 1.6), { size: u * 7.6, width: w - m * 2, accent: { word: "explained.", color: pal.accent }, name: "headline" });
  let y = k.below(t, u * 4);
  ["Down payments & first-buyer grants", "Rates, pre-approval & budgets", "Making an offer that sticks"].forEach((s, i) => {
    k.circle(m + u * 3, y + u * 3, u * 3, pal.accent2, { name: "step" });
    k.text(String(i + 1), m, y + u * 1.1, { size: u * 3.2, font: k.pair.display, weight: 600, color: pal.ink, width: u * 6, align: "center", name: "step number" });
    k.text(s, m + u * 9, y + u * 1.3, { size: u * 2.8, font: k.pair.body, weight: 600, color: pal.ink, width: w - m * 2 - u * 9, name: "agenda" });
    y += u * 8;
  });
  const bh = u * 11;
  k.rect(0, h - bh, w, bh, pal.accent, { name: "footer bar" });
  k.text("TUE 21 OCT · 7 PM · 22 OAK AVE · PIZZA ON US", 0, h - bh / 2 - u * 1.7, { size: u * 2.6, font: k.pair.body, weight: 700, color: "#ffffff", width: w, align: "center", tracking: 0.08, name: "details" });
  return k.build();
}

/* Singles night — berry, moody restaurant photo, hearts, script accent */
function speedDate(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "elegant");
  const { m, u, pal } = k;
  k.bg();
  k.photo("restaurant1", 0, 0, w, h * 0.56, { focusY: 0.5, name: "candlelit room" });
  k.rect(0, 0, w, h * 0.56, pal.bg, { opacity: 25, name: "tint" });
  k.scrim(0, h * 0.2, w, h * 0.36 + 2, pal.bg, "bottom", 1);
  heart(k, w - m - u * 24, h * 0.16, u * 24, pal.accent, { shadow: softShadow(k, 1.4, "#000000"), rotation: 8 });
  heart(k, w - m - u * 33, h * 0.27, u * 11, "transparent", { stroke: pal.accent2, strokeWidth: Math.max(1, u * 0.5), rotation: -12 });
  const ey = k.eyebrow("Singles night · ages 25–40", m, h * 0.47, { size: u * 2.6, color: pal.accent2 });
  const t = k.head("Find your match", m, k.below(ey, u * 2), { size: u * 11, width: w - m * 2, color: pal.ink, accent: { word: "match", font: "Dancing Script", color: pal.accent }, name: "headline" });
  const b = k.body("Twelve dates, five minutes each, one great story to tell.", m, k.below(t, u * 3), { size: u * 3, width: w * 0.62 });
  k.text("FRI 14 FEB · 8 PM · BAR LUMEN", m, k.below(b, u * 4), { size: u * 3, font: k.pair.body, weight: 600, color: pal.ink, tracking: 0.12, name: "date" });
  k.hr(m, h - m - u * 10, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 20 });
  k.pill("Tickets $20", m, h - m - u * 6.6, { size: u * 3, bg: pal.accent, color: pal.onAccent });
  k.text("barlumen.com", w - m, h - m - u * 5, { size: u * 3, font: k.pair.body, color: pal.muted, align: "right", name: "url" });
  return k.build();
}

/* Karaoke night — party photo under purple wash, neon script, song list */
function karaoke(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "grotesk");
  const { m, u, pal } = k;
  k.bg();
  k.photo("party3", 0, 0, w, h * 0.62, { focusY: 0.45, name: "party crowd" });
  k.rect(0, 0, w, h * 0.62, linear(180, ["#3a1170", 0, 0.55], ["#16123a", 1, 1]), { name: "purple wash" });
  k.glow(w * 0.5, h * 0.3, w * 0.6, pal.accent2, 0.3);
  k.eyebrow("Every Tuesday · 9 PM", 0, h * 0.07, { size: u * 2.8, width: w, align: "center", color: "#ffffff" });
  const s = k.text("Karaoke", 0, h * 0.26, { size: u * 22, font: "Pacifico", color: pal.accent2, width: w, align: "center", shadow: { color: pal.accent2, dx: 0, dy: 0, blur: Math.round(u * 3), opacity: 0.8 }, name: "neon script" });
  k.head("NIGHT", 0, k.below(s, -u * 2), { size: u * 12, width: w, align: "center", color: "#ffffff", tracking: 0.3, name: "title" });
  const cy = h * 0.6, ch = u * 46;
  k.rect(m, cy, w - m * 2, ch, pal.surface, { rx: u * 3, stroke: "#3a3370", strokeWidth: Math.max(1, u * 0.2), name: "song card", shadow: softShadow(k, 1.6) });
  const ey = k.eyebrow("Tonight's top requests", m + u * 6, cy + u * 6, { size: u * 2.6 });
  let y = k.below(ey, u * 4);
  [["01", "Dancing Queen", "ABBA"], ["02", "Mr. Brightside", "The Killers"], ["03", "Valerie", "Amy Winehouse"]].forEach(([n, song, by]) => {
    k.text(n, m + u * 6, y, { size: u * 3.4, font: k.pair.display, weight: 700, color: pal.accent2, name: "rank" });
    const st = k.text(song, m + u * 16, y, { size: u * 3.4, font: k.pair.body, weight: 600, color: "#ffffff", name: "song" });
    k.body(by, m + u * 16, k.below(st, u * 0.4), { size: u * 2.6 });
    y += u * 11;
  });
  k.pill("Book a private room · $8/hr", w / 2, h - m - u * 7, { size: u * 2.8, anchor: "center", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Pub quiz — yellow square, speech-bubble question mark, slab serif */
function trivia(w: number, h: number): VecObject[] {
  const PAL: Palette = { id: "quiz", bg: "#ffd23f", surface: "#ffe27a", ink: "#1c1a15", muted: "#4a4231", accent: "#1c1a15", accent2: "#e5482a", onAccent: "#ffd23f", dark: false };
  const k = kit(w, h, PAL, "vintage");
  const { m, u, pal } = k;
  k.bg();
  k.dots(m, h * 0.2, 6, 6, u * 3, u * 0.4, pal.ink, { opacity: 22 });
  const bx = w * 0.72, by = h * 0.29, br = u * 19;
  k.path(bx - br * 0.9, by + br * 0.35, br * 0.7, br * 0.85, scalePath("M60 0 L100 30 L0 100 Z", br * 0.7 / 100, br * 0.85 / 100), pal.ink, { name: "bubble tail" });
  k.circle(bx, by, br, pal.ink, { name: "bubble", shadow: softShadow(k, 1) });
  k.text("?", bx, by - u * 15, { size: u * 26, font: k.pair.display, color: pal.bg, align: "center", name: "question mark" });
  k.circle(bx + br * 0.95, by - br * 0.8, u * 4, pal.accent2, { name: "dot" });
  const ey = k.eyebrow("Every Wednesday · 7:30 PM", m, m + u * 2, { size: u * 2.6, color: pal.ink });
  const t = k.head("Pub Quiz Night", m, h * 0.43, { size: u * 11, width: w * 0.62, color: pal.ink, accent: { word: "Night", color: pal.accent2 }, name: "headline" });
  k.body("Six rounds, teams of four and a $200 bar tab for the winners.", m, k.below(t, u * 2), { size: u * 3, width: w * 0.66, color: pal.muted });
  void ey;
  const fy = h - m - u * 6;
  k.hr(m, fy - u * 3, w - m * 2, pal.ink, Math.max(1, u * 0.2), { opacity: 40 });
  k.text("The Fox & Firkin · 14 Hart St", m, fy + u * 1.2, { size: u * 3, font: k.pair.body, weight: 600, color: pal.ink, name: "venue" });
  k.pill("Free entry", w - m, fy, { size: u * 3, anchor: "right", bg: pal.ink, color: pal.bg });
  return k.build();
}

/* Farmers market — produce photo with wave edge, serif title, goods chips */
function farmers(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { m, u, pal } = k;
  k.bg();
  const ph = h * 0.52;
  k.photo("food3", 0, 0, w, ph, { focusY: 0.5, name: "fresh produce" });
  k.wave(ph - u * 3, u * 2.5, pal.bg, { waves: 2 });
  sticker(k, w - m - u * 9, ph - u * 8, u * 10, "Since\n1987", { size: u * 3.2, bg: pal.accent2, color: pal.ink, rotation: -8 });
  const ey = k.eyebrow("Every Saturday · 8 AM – 1 PM", m, ph + u * 6, { size: u * 2.6 });
  const t = k.head("Farmers Market", m, k.below(ey, u * 1.6), { size: u * 11.5, width: w - m * 2, accent: { word: "Market", color: pal.accent }, name: "headline" });
  const b = k.body("Sixty local growers, bakers and makers under the old plane trees.", m, k.below(t, u * 2), { size: u * 3.2, width: w * 0.7 });
  const cb = chips(k, ["Heirloom tomatoes", "Raw honey", "Cut flowers", "Sourdough", "Free-range eggs"], m, k.below(b, u * 5), w - m * 2, { size: u * 2.6, bg: pal.bg, stroke: pal.ink, strokeWidth: Math.max(1, u * 0.15), color: pal.ink, weight: 500 });
  const fy = Math.max(cb + u * 5, h - m - u * 4);
  k.hr(m, fy - u * 2.5, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 30 });
  k.body("Old Square · rain or shine", m, fy, { size: u * 2.6, color: pal.ink, weight: 600 });
  k.body("oldsquaremarket.org", w - m, fy, { size: u * 2.6, color: pal.accent, weight: 600, align: "right" });
  return k.build();
}

/* Craft fair — linen card with stitched border, blob bouquet, centred type */
function craftFair(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "vintage");
  const { m, u, pal } = k;
  k.bg();
  k.rect(u * 3.5, u * 3.5, w - u * 7, h - u * 7, "transparent", { rx: u * 3, stroke: pal.accent2, strokeWidth: Math.max(1, u * 0.35), dash: [u * 1.6, u * 1.1], name: "stitching" });
  k.blob(w * 0.3, h * 0.12, u * 9, "#c9a77a", 11, { opacity: 50 });
  k.blob(w * 0.75, h * 0.42, u * 7, pal.accent2, 4, { opacity: 30 });
  const pw = w * 0.7;
  const f = k.photo("flowers3", (w - pw) / 2, m + u * 6, pw, pw, { shape: "blob", focusY: 0.4, name: "bouquet" });
  const ey = k.eyebrow("60 local makers", 0, k.below(f, u * 5), { size: u * 2.4, width: w, align: "center", color: shade(pal.accent2, -0.15) });
  const t = k.head("Handmade Market", m, k.below(ey, u * 1.6), { size: u * 9.5, width: w - m * 2, align: "center", name: "headline" });
  const b = k.body("Pottery · print · fiber · woodwork · natural dye", m, k.below(t, u * 2), { size: u * 2.8, width: w - m * 2, align: "center" });
  const d = k.text("SUNDAY 10–4 · COMMUNITY HALL · $2", 0, k.below(b, u * 3.5), { size: u * 2.4, font: k.pair.body, weight: 600, color: pal.ink, width: w, align: "center", tracking: 0.12, name: "date" });
  k.pill("Kids' workshop at noon", w / 2, Math.min(k.below(d, u * 6), h - m - u * 6.5), { size: u * 2.4, anchor: "center", bg: pal.accent2, color: "#ffffff" });
  return k.build();
}

/* Fireworks — night sky with bursts over a skyline silhouette */
function fireworks(w: number, h: number): VecObject[] {
  const PAL: Palette = { id: "fourth", bg: "#060a1c", surface: "#0f1733", ink: "#ffffff", muted: "#a9b4d6", accent: "#ff4d6d", accent2: "#ffd166", onAccent: "#060a1c", dark: true };
  const k = kit(w, h, PAL, "heavy");
  const { m, u, pal } = k;
  k.bg(linear(180, "#0d1640", "#060a1c"));
  burst(k, w * 0.32, h * 0.2, u * 17, pal.accent);
  burst(k, w * 0.74, h * 0.14, u * 12, "#4cc9f0");
  burst(k, w * 0.66, h * 0.36, u * 10, pal.accent2);
  for (const [fx, fy] of [[0.1, 0.08], [0.9, 0.3], [0.15, 0.4], [0.5, 0.05], [0.95, 0.06], [0.45, 0.42]]) k.circle(w * fx, h * fy, u * 0.5, "#ffffff", { name: "spark", opacity: 80 });
  // skyline
  const sy = h * 0.44, heights = [40, 62, 30, 78, 50, 92, 36, 58, 70, 44, 84, 32, 56];
  const bw = w / heights.length;
  let d = `M0 ${h * 0.12}`;
  heights.forEach((hh, i) => { const top = (100 - hh) / 100 * h * 0.12; d += ` L${Math.round(i * bw)} ${Math.round(top)} L${Math.round((i + 1) * bw)} ${Math.round(top)}`; });
  d += ` L${w} ${Math.round(h * 0.12)} Z`;
  k.path(0, sy, w, h * 0.12, d, "#03050f", { name: "skyline" });
  k.rect(0, sy + h * 0.12 - 1, w, h - sy - h * 0.12 + 1, "#03050f", { name: "harbor" });
  const ey = k.eyebrow("Harbor Front · July 4th", m, h * 0.6, { size: u * 2.6, color: pal.accent2 });
  const t = k.head("Fireworks over the Harbor", m, k.below(ey, u * 2), { size: u * 8.6, width: w - m * 2, color: "#ffffff", accent: { word: "Harbor", color: pal.accent }, name: "headline" });
  k.body("Live band from 7, blanket zones open at 6. Bring the whole crew.", m, k.below(t, u * 2.5), { size: u * 3, width: w * 0.7 });
  k.pill("Show starts 9:30 PM", m, h - m - u * 6, { size: u * 3, bg: pal.accent2, color: pal.onAccent });
  k.text("Free", w - m, h - m - u * 4.6, { size: u * 3, font: k.pair.body, weight: 700, color: "#ffffff", align: "right", name: "price" });
  return k.build();
}

void radial;

export const EVENTS_TEMPLATES: EventTemplate[] = [
  { id: "evt-volt", name: "Volt fest poster", presetId: "poster", tags: ["festival", "music", "lineup", "concert", "poster"], palette: ["#120a2e", "#ffcc4d", "#8b7bff"], build: festMusic },
  { id: "evt-gala", name: "Winter gala invitation", presetId: "a5", tags: ["gala", "formal", "rsvp", "black tie", "invitation"], palette: ["#0d1120", "#d4af6a", "#f4efe3"], build: gala },
  { id: "evt-workshop", name: "Sourdough workshop", presetId: "flyer", tags: ["workshop", "class", "learn", "baking"], palette: ["#f3efe2", "#5d6b2f", "#d98e48"], build: workshop },
  { id: "evt-open", name: "Grand opening", presetId: "sq", tags: ["opening", "restaurant", "store", "launch"], palette: ["#f6efe6", "#b8442c", "#e9b44c"], build: grandOpen },
  { id: "evt-hell", name: "Halloween party", presetId: "flyer", tags: ["halloween", "spooky", "costume", "party"], palette: ["#140c22", "#f07a1f", "#f3e5c3"], build: halloween },
  { id: "evt-xmas", name: "Christmas party story", presetId: "story", tags: ["christmas", "party", "holiday", "office"], palette: ["#7a1f2b", "#e8c97a", "#fff4e6"], build: xmasParty },
  { id: "evt-wed", name: "Wedding invitation", presetId: "a5", tags: ["wedding", "invitation", "script", "elegant"], palette: ["#fbf4f1", "#9c5662", "#d8b48a"], build: wedding },
  { id: "evt-bday", name: "Kids birthday", presetId: "sq", tags: ["birthday", "kids", "confetti", "balloons", "party"], palette: ["#2459c4", "#ffd23f", "#ff6fa8"], build: birthday },
  { id: "evt-baby", name: "Baby shower", presetId: "portrait", tags: ["baby", "shower", "pastel", "flowers"], palette: ["#f9e8e4", "#a63d61", "#f2b5a7"], build: babyShower },
  { id: "evt-mixer", name: "Founders mixer", presetId: "sq", tags: ["networking", "cocktail", "meetup", "bar"], palette: ["#0f2e2f", "#f2b880", "#f1ece2"], build: mixer },
  { id: "evt-webinar", name: "Webinar invite", presetId: "portrait", tags: ["webinar", "online", "live", "saas"], palette: ["#efeaff", "#5b3df5", "#ff9ec7"], build: webinarOnline },
  { id: "evt-5k", name: "Charity 5K", presetId: "flyer", tags: ["run", "charity", "5k", "sports"], palette: ["#fdf1ec", "#e4533c", "#2a9d8f"], build: charityRun },
  { id: "evt-art", name: "Gallery opening", presetId: "poster", tags: ["art", "exhibition", "gallery", "minimal"], palette: ["#ece9e3", "#141414", "#e63946"], build: artShow },
  { id: "evt-book", name: "Author signing", presetId: "a5", tags: ["book", "author", "reading", "signing"], palette: ["#2a1d17", "#b4552d", "#d9a066"], build: bookSigning },
  { id: "evt-code", name: "Bootcamp story", presetId: "story", tags: ["coding", "bootcamp", "tech", "course"], palette: ["#0b0b0f", "#c6ff3d", "#8f7bff"], build: bootcamp },
  { id: "evt-zen", name: "Yoga retreat", presetId: "story", tags: ["yoga", "retreat", "wellness", "nature"], palette: ["#eef1ea", "#3f6b4f", "#c9a96e"], build: yogaRetreat },
  { id: "evt-taste", name: "Food festival poster", presetId: "poster", tags: ["food", "festival", "vendors", "market"], palette: ["#fff4e8", "#e5482a", "#ffb627"], build: foodFest },
  { id: "evt-cinema", name: "Rooftop cinema", presetId: "portrait", tags: ["film", "screening", "cinema", "rooftop"], palette: ["#121018", "#ffc94d", "#ff5d5d"], build: movieNight },
  { id: "evt-jobs", name: "Job fair", presetId: "flyer", tags: ["jobs", "fair", "hiring", "career"], palette: ["#f1f4f8", "#2f4a94", "#e76f51"], build: jobFair },
  { id: "evt-pup", name: "Adoption day", presetId: "sq", tags: ["pets", "adoption", "dogs", "rescue"], palette: ["#fff7ee", "#c75a00", "#1e3a5f"], build: petAdopt },
  { id: "evt-motors", name: "Classic car show", presetId: "link", tags: ["cars", "vintage", "show", "retro"], palette: ["#14213d", "#ffb627", "#e5482a"], build: carShow },
  { id: "evt-runway", name: "Runway invite", presetId: "story", tags: ["fashion", "runway", "luxury", "invitation"], palette: ["#0b0b0b", "#ffffff", "#e63946"], build: runway },
  { id: "evt-summit", name: "Tech summit poster", presetId: "poster", tags: ["tech", "conference", "summit", "ai"], palette: ["#060a18", "#38e1c6", "#8b7bff"], build: techSummit },
  { id: "evt-home", name: "Homebuyer seminar", presetId: "flyer", tags: ["real estate", "seminar", "house", "workshop"], palette: ["#e8f1f5", "#1a6390", "#f2a541"], build: homebuyer },
  { id: "evt-date", name: "Singles night", presetId: "portrait", tags: ["dating", "singles", "valentine", "hearts"], palette: ["#3b0d2e", "#ff7aa8", "#ffd36e"], build: speedDate },
  { id: "evt-mic", name: "Karaoke night", presetId: "story", tags: ["karaoke", "music", "neon", "party"], palette: ["#16123a", "#ff6b9a", "#ffcc4d"], build: karaoke },
  { id: "evt-quiz", name: "Pub quiz", presetId: "sq", tags: ["trivia", "quiz", "pub", "night"], palette: ["#ffd23f", "#1c1a15", "#e5482a"], build: trivia },
  { id: "evt-market", name: "Farmers market poster", presetId: "poster", tags: ["market", "fresh", "produce", "local"], palette: ["#f3efe2", "#5d6b2f", "#d98e48"], build: farmers },
  { id: "evt-craft", name: "Craft fair", presetId: "a5", tags: ["craft", "makers", "handmade", "market"], palette: ["#ece4d6", "#a84f2a", "#1d1d1b"], build: craftFair },
  { id: "evt-july", name: "July 4th fireworks", presetId: "portrait", tags: ["fireworks", "july", "night", "holiday"], palette: ["#060a1c", "#ff4d6d", "#ffd166"], build: fireworks },
];
