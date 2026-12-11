// Social templates — Instagram squares / portraits / stories, link previews,
// X header and FB cover. Built on the template kit (page space, measured
// type, real photos); see classic.ts for the reference patterns.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Kit, Palette } from "./kit/index";
import type { Template } from "./index";

// ---------- local helpers ----------

const r1 = (n: number) => Math.round(n * 10) / 10;

/** custom palette (same shape as the kit's) */
const pal = (id: string, bg: string, surface: string, ink: string, muted: string, accent: string, accent2: string, onAccent: string, dark = false): Palette =>
  ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

/** opening quote mark “ drawn from shapes (no glyph metrics to fight); returns its bottom y */
function quoteMark(k: Kit, x: number, y: number, size: number, color: string): number {
  const r = size * 0.22;
  for (const dx of [0, r * 2.5]) {
    k.path(x + dx, y, r * 2, r * 2.2, `M0 ${r1(r * 2.2)} C0 ${r1(r)} ${r1(r * 0.7)} ${r1(r * 0.25)} ${r1(r * 1.9)} 0 L${r1(r * 2)} ${r1(r * 0.45)} C${r1(r * 1.2)} ${r1(r * 0.75)} ${r1(r * 0.9)} ${r1(r * 1.4)} ${r1(r)} ${r1(r * 2.2)} Z`, color, { name: "quote tail" });
    k.circle(x + dx + r, y + r * 2.2, r, color, { name: "quote dot" });
  }
  return y + r * 3.2;
}

/** round play button with a triangle */
function playButton(k: Kit, cx: number, cy: number, r: number, bg: string, fg: string, opacity = 100) {
  k.circle(cx, cy, r, bg, { name: "play button", opacity, shadow: softShadow(k, 1) });
  const s = r * 0.8;
  k.path(cx - s * 0.32, cy - s / 2, s * 0.86, s, `M0 0 L${r1(s * 0.86)} ${r1(s / 2)} L0 ${r1(s)} Z`, fg, { name: "play icon" });
}

/** row of star shapes; returns the right edge */
function starRow(k: Kit, x: number, y: number, s: number, color: string, n = 5, gap = s * 0.28): number {
  for (let i = 0; i < n; i++) k.star(x + i * (s + gap), y, s, s, color, 5, 0.48, { name: `star ${i + 1}` });
  return x + n * (s + gap) - gap;
}

/** check mark stroke inside an s × s box */
function tick(k: Kit, x: number, y: number, s: number, color: string, sw: number) {
  k.path(x, y, s, s, `M${r1(s * 0.2)} ${r1(s * 0.52)} L${r1(s * 0.42)} ${r1(s * 0.74)} L${r1(s * 0.82)} ${r1(s * 0.3)}`, "none", { stroke: color, strokeWidth: sw, name: "check" });
}

/** deterministic 0..1 sequence */
function seeded(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

// ---------- custom palettes ----------

const SLATE = pal("slate", "#0d1620", "#16222e", "#ffffff", "#c9d2dc", "#f5b54a", "#7fb8d6", "#0d1620", true);
const KRAFT = pal("kraft", "#dcc09a", "#fffdf8", "#2f2418", "#4f3d2a", "#8a321d", "#f2c14e", "#ffffff");
const ORANGE = pal("orange", "#ff6b35", "#fff3e6", "#1a1a1a", "#3a2416", "#1a1a1a", "#ffd9c2", "#fff3e6");
const INK = pal("ink", "#101418", "#1b222a", "#ffffff", "#9aa4b2", "#ff6b4a", "#ffd166", "#101418", true);
const HONEY = pal("honey", "#fdf3d7", "#fffaf0", "#2b1d0e", "#6b5435", "#b45309", "#f2b134", "#ffffff");
const REEL = pal("reel", "#0c0c0e", "#1a1a1d", "#ffffff", "#d6d6dc", "#ff5a5f", "#ffd166", "#1a0a0b", true);
const RUST = "#8f3d1c";
const PAPER = pal("paper", "#f7f5f0", "#ffffff", "#1c1917", "#5c5650", "#15803d", "#bbf7d0", "#ffffff");

// ---------- templates ----------

/* 1 — Creator quote card: cream paper, avatar byline, shape quote mark, accent word */
function quoteStopScroll(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal: p } = k;
  k.bg();
  k.circle(w - u * 4, u * 4, u * 24, p.accent2, { name: "sun", opacity: 30 });
  const av = k.photo("portrait1", m, m, u * 11, u * 11, { shape: "circle", focusY: 0.3, name: "author photo" });
  const nm = k.text("Lena Ortiz", k.right(av, u * 3), m + u * 1.4, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.ink });
  k.body("Brand strategist · @lena.builds", k.right(av, u * 3), k.below(nm, u * 0.4), { size: u * 2.6 });
  const qb = quoteMark(k, m, h * 0.3, u * 10, p.accent);
  k.head("Your audience will never pay for your potential. They pay for proof.", m, qb + u * 3, { size: u * 8.2, width: k.cw, accent: { word: "proof.", color: p.accent }, name: "quote" });
  k.hr(m, h - m - u * 6, k.cw, p.ink, Math.max(1, u * 0.15), { opacity: 25 });
  k.body("Save this for your next pricing call", m, h - m - u * 3.4, { size: u * 2.6, color: p.ink, weight: 600 });
  k.text("→", w - m, h - m - u * 3.9, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.accent, align: "right" });
  return k.build();
}

/* 2 — Carousel cover: sage, big headline, swipe blob, page dots */
function carouselSlide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "friendly");
  const { m, u, pal: p } = k;
  k.bg();
  k.blob(w + u * 2, h + u * 4, u * 38, p.accent, 4, { name: "swipe blob" });
  const ey = k.eyebrow("Brand systems · part 1", m, m, { size: u * 2.6 });
  k.text("01 / 10", w - m, m, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.muted, align: "right" });
  const t = k.head("5 habits of brands that grow on autopilot", m, k.below(ey, u * 8), { size: u * 12.5, width: k.cw, accent: { word: "autopilot", color: p.accent }, name: "headline" });
  k.body("A field guide for small teams: no agency, no big budget, just better defaults.", m, k.below(t, u * 4), { size: u * 3.4, width: k.cw * 0.62 });
  k.text("Swipe  →", w - m - u * 2, h - m - u * 8, { size: u * 3.4, font: k.pair.body, weight: 700, color: p.onAccent, align: "right", name: "swipe" });
  for (let i = 0; i < 10; i++) k.circle(m + u * 1 + i * u * 3.2, h - m - u * 1.6, u * (i === 0 ? 1 : 0.7), p.accent, { name: `page dot ${i + 1}`, opacity: i === 0 ? 100 : 30 });
  return k.build();
}

/* 3 — Breaking news link preview: noir, city photo, red tag, ticker bar */
function breakingNews(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "clean");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("city2", w * 0.5, 0, w * 0.5, h, { focusX: 0.6, name: "city photo" });
  k.scrim(w * 0.5, 0, w * 0.3, h, p.bg, "left", 1);
  const tag = k.pill("BREAKING", m, m, { size: u * 2.8, bg: shade(p.accent, -0.15), color: "#ffffff", tracking: 0.12, rx: u * 0.8 });
  k.text("LIVE · 14:32 GMT", m + tag.w + u * 3, m + (tag.h - u * 2.8 * 1.2) / 2, { size: u * 2.8, font: k.pair.body, weight: 700, color: p.muted, tracking: 0.08 });
  const hd = k.head("Central bank holds rates, signals one cut this year", m, k.below(tag.box, u * 5), { size: u * 9, width: w * 0.5, color: p.ink, name: "headline" });
  k.body("Markets rally as the chair cites cooling inflation and steady jobs data.", m, k.below(hd, u * 3), { size: u * 3.2, width: w * 0.42 });
  const ty = h - u * 10;
  k.rect(0, ty, w, u * 10, p.surface, { name: "ticker" });
  k.rect(0, ty, w, Math.max(2, u * 0.4), p.accent, { name: "ticker rule" });
  const mk = k.pill("MARKETS", m, ty + u * 1.7, { size: u * 2.8, bg: "#ffffff", color: p.bg, rx: u * 0.8 });
  k.text("S&P 500 +1.2%   ·   NASDAQ +1.8%   ·   DOW +0.9%", m + mk.w + u * 3, ty + u * 1.7 + (mk.h - u * 2.8 * 1.2) / 2, { size: u * 2.8, font: k.pair.body, weight: 600, color: p.ink });
  return k.build();
}

/* 4 — Thought-leader post: navy, portrait fading into a gold-ruled pull quote */
function thoughtLeader(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("portrait2", 0, 0, w, h * 0.54, { focusY: 0.28, name: "speaker portrait" });
  k.scrim(0, h * 0.2, w, h * 0.34 + 2, p.bg, "bottom", 1);
  k.pill("Leadership notes", m, m, { size: u * 2.6, bg: "#ffffff", color: p.bg });
  const r = k.hr(m, h * 0.5, u * 9, p.accent, Math.max(2, u * 0.5));
  const q = k.head("“I stopped pitching features and started selling Tuesdays back.”", m, k.below(r, u * 4), { size: u * 7, width: k.cw, accent: { word: "Tuesdays back.", color: p.accent }, name: "pull quote" });
  k.body("How one discovery question cut our sales cycle from six weeks to eleven days.", m, k.below(q, u * 3), { size: u * 3.2, width: k.cw * 0.88 });
  k.hr(m, h - m - u * 7, k.cw, p.ink, Math.max(1, u * 0.12), { opacity: 20 });
  k.text("Maya Chen · VP Sales, Northwind", m, h - m - u * 3.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.ink });
  k.text("8 MIN READ", w - m, h - m - u * 3.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.accent, align: "right", tracking: 0.12 });
  return k.build();
}

/* 5 — FB concert cover: crowd photo under a plum wash, lime date */
function concertCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "impact");
  const { u, pal: p } = k;
  const mx = u * 10;
  k.bg();
  k.photo("concert4", 0, 0, w, h, { focusY: 0.45, name: "crowd photo" });
  k.rect(0, 0, w, h, linear(90, ["#16061f", 0, 0.95], ["#16061f", 0.55, 0.72], ["#16061f", 1, 0.3]), { name: "plum wash" });
  k.glow(w * 0.1, h * 0.1, h * 0.9, p.accent2, 0.35);
  const ey = k.eyebrow("Harbor Stage presents", mx, h * 0.22, { size: u * 4.6, color: "#ffffff" });
  const t = k.head("NEON HARBOR LIVE", mx, k.below(ey, u * 1.5), { size: u * 24, color: "#ffffff", accent: { word: "LIVE", color: p.accent }, name: "title" });
  k.body("GLASS TIDES  ·  MIRA SOL  ·  DJ KANO", mx, k.below(t, u * 1), { size: u * 4.6, color: "#ffffff", weight: 600, tracking: 0.06 });
  const mo = k.text("AUG", w - mx, h * 0.22, { size: u * 4.6, font: k.pair.body, weight: 700, color: "#ffffff", align: "right", tracking: 0.2 });
  const d = k.head("24", w - mx, k.below(mo, u * 1), { size: u * 24, color: p.accent, align: "right", name: "date" });
  k.pill("Tickets from $35", w - mx, k.below(d, u * 1.5), { size: u * 4.6, anchor: "right", bg: p.accent, color: p.onAccent });
  return k.build();
}

/* 6 — Story poll: blush, two arch looks, VS badge */
function storyPoll(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "elegant");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w * 0.92, h * 0.08, w * 0.55, p.accent2, 0.7);
  k.glow(w * 0.05, h * 0.92, w * 0.5, p.accent2, 0.5);
  const ey = k.eyebrow("This or that", 0, h * 0.1, { size: u * 2.8, width: w, align: "center" });
  const t = k.head("Which look wins Friday?", m, k.below(ey, u * 2.5), { size: u * 10, width: k.cw, align: "center", name: "question" });
  const gap = u * 4, pw = (k.cw - gap) / 2, ph = h * 0.4, py = k.below(t, u * 7);
  k.photo("fashion2", m, py, pw, ph, { shape: "arch", focusY: 0.3, name: "look A" });
  k.photo("fashion3", m + pw + gap, py, pw, ph, { shape: "arch", focusY: 0.3, name: "look B" });
  k.badge(w / 2, py + ph * 0.55, u * 6.5, "VS", { size: u * 3.4, bg: p.accent, color: p.onAccent, shadow: softShadow(k, 1) });
  k.pill("A · Linen slip", m + pw / 2, py + ph + u * 3.5, { size: u * 3.4, anchor: "center", bg: p.surface, color: p.ink, shadow: softShadow(k, 0.6) });
  k.pill("B · Cotton midi", m + pw * 1.5 + gap, py + ph + u * 3.5, { size: u * 3.4, anchor: "center", bg: p.surface, color: p.ink, shadow: softShadow(k, 0.6) });
  k.pill("Vote in the poll  ↓", w / 2, h * 0.82, { size: u * 3.4, anchor: "center", bg: p.accent, color: p.onAccent });
  return k.build();
}

/* 7 — Just listed: olive, rounded house photo, price + specs */
function justListed(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.56;
  k.photo("house3", m, m, k.cw, ph, { shape: "round", rx: u * 2.4, name: "house photo" });
  k.pill("JUST LISTED", m + u * 3, m + u * 3, { size: u * 2.6, bg: p.accent, color: p.onAccent, tracking: 0.14 });
  const pr = k.head("$685,000", m, m + ph + u * 4, { size: u * 9.5, color: p.ink, name: "price" });
  k.text("14 Maple Court\nAustin, TX", w - m - k.cw * 0.45, m + ph + u * 5, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.ink, width: k.cw * 0.45, align: "right" });
  k.body("4 bd  ·  3 ba  ·  2,140 sq ft  ·  pool", m, k.below(pr, u * 0.5), { size: u * 3.2 });
  k.hr(m, h - m - u * 5.4, k.cw, p.ink, Math.max(1, u * 0.12), { opacity: 25 });
  k.text("Open house · Sat 1–4 PM", m, h - m - u * 2.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.accent });
  k.text("@hollis.realty", w - m, h - m - u * 2.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.muted, align: "right" });
  return k.build();
}

/* 8 — Motivational Monday link preview: mountain photo, script + serif */
function motivational(w: number, h: number): VecObject[] {
  const k = kit(w, h, SLATE, "elegant");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("travel1", 0, 0, w, h, { focusY: 0.55, name: "mountain photo" });
  k.scrim(0, 0, w * 0.75, h, p.bg, "left", 0.96);
  const s = k.text("Monday", m, m, { size: u * 12, font: "Dancing Script", weight: 700, color: p.accent, name: "script" });
  const t = k.head("Start before you feel ready.", m, k.below(s, u * 0.5), { size: u * 12, width: w * 0.56, color: p.ink, name: "quote" });
  k.body("Read that again. Then go do the thing.", m, k.below(t, u * 3), { size: u * 3.6, color: p.muted, width: w * 0.45 });
  k.eyebrow("Motivational Monday · @fieldnotes", m, h - m - u * 3, { size: u * 2.6, color: p.ink });
  return k.build();
}

/* 9 — Coming-soon story: skincare still life, frosted top, countdown tiles */
function teaserBlur(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "fashion");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("beauty2", 0, 0, w, h, { name: "skincare photo" });
  k.scrim(0, 0, w, h * 0.46, "#f4f4f2", "top", 0.94);
  const ey = k.eyebrow("Lumen Skin · new drop", 0, h * 0.09, { size: u * 2.8, width: w, align: "center", color: p.ink });
  const t = k.head("Something new is coming", m, k.below(ey, u * 3), { size: u * 11, width: k.cw, align: "center", color: p.ink, name: "headline" });
  k.pill("09 · 15 · 2026", w / 2, k.below(t, u * 4), { size: u * 3.2, anchor: "center", bg: p.ink, color: "#ffffff", tracking: 0.12 });
  const tw = u * 22, gap = u * 4, tx = (w - tw * 3 - gap * 2) / 2, ty = h * 0.76;
  [["03", "days"], ["14", "hours"], ["22", "mins"]].forEach(([n, l], i) => {
    const x = tx + i * (tw + gap);
    k.rect(x, ty, tw, tw, "#ffffff", { rx: u * 2.4, opacity: 92, shadow: softShadow(k, 1.2), name: `${l} tile` });
    const nn = k.head(n, x, ty + u * 3, { size: u * 11, width: tw, align: "center", color: p.ink });
    k.eyebrow(l, x, k.below(nn, u * 0.5), { size: u * 2.8, width: tw, align: "center", color: p.muted });
  });
  return k.build();
}

/* 10 — Customer repost: kraft desk, taped polaroid, stars + review */
function ugcRepost(w: number, h: number): VecObject[] {
  const k = kit(w, h, KRAFT, "friendly");
  const { m, u, pal: p } = k;
  k.bg(linear(160, shade(p.bg, 0.12), shade(p.bg, -0.06)));
  const cw = w * 0.46, inset = u * 2.6, phH = cw * 1.2, ch = inset + phH + u * 11, cy = (h - ch) / 2;
  k.rect(m, cy, cw, ch, p.surface, { name: "polaroid", shadow: softShadow(k, 1.4, "#4a3215") });
  k.photo("fashion4", m + inset, cy + inset, cw - inset * 2, phH, { focusY: 0.3, name: "customer photo" });
  k.text("brunch, take two", m + inset, cy + inset + phH + u * 2.6, { size: u * 6, font: "Caveat", weight: 600, color: p.ink, width: cw - inset * 2, align: "center", name: "caption" });
  k.rect(m - u * 2, cy - u * 2, u * 13, u * 4, "#f3ead7", { rotation: -24, opacity: 85, name: "tape a" });
  k.rect(m + cw - u * 11, cy - u * 2, u * 13, u * 4, "#f3ead7", { rotation: 24, opacity: 85, name: "tape b" });
  const x = m + cw + u * 6, colW = w - m - x;
  const ey = k.eyebrow("Customer love", x, cy + u * 4, { size: u * 2.6 });
  starRow(k, x, k.below(ey, u * 3), u * 4, "#e0a400");
  const q = k.head("“Fits like it was made for me.”", x, k.below(ey, u * 10), { size: u * 6, width: colW, color: p.ink, name: "review" });
  k.body("@june.wears in the Sora linen dress", x, k.below(q, u * 2.5), { size: u * 3.2, width: colW });
  k.pill("Tag us to be featured", x, cy + ch - u * 4 - u * 3.2 * 2.5, { size: u * 2.6, bg: p.ink, color: p.surface });
  return k.build();
}

/* 11 — Link in bio: tangerine, headline, shadowed photo card, ink pill */
function linkInBio(w: number, h: number): VecObject[] {
  const k = kit(w, h, ORANGE, "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  k.circle(w * 0.95, h * 0.04, u * 22, "#ff8a5c", { name: "sun" });
  const ey = k.eyebrow("New on the blog", m, m, { size: u * 2.8, color: p.ink });
  const t = k.head("The 20-minute reset your feed needs", m, k.below(ey, u * 3), { size: u * 9.4, width: k.cw, color: p.ink, name: "headline" });
  const py = k.below(t, u * 5), ph = h - m - u * 13 - py;
  k.photo("workspace3", m, py, k.cw, ph, { shape: "round", rx: u * 2.4, shadow: softShadow(k, 1.5, "#7a2a0c"), name: "desk photo" });
  const pl = k.pill("Link in bio  ↓", m, h - m - u * 7.2, { size: u * 3.2, bg: p.ink, color: p.surface });
  k.text("5 tiny edits · one calmer grid", w - m, k.top(pl.box) + (pl.h - u * 3.2 * 1.2) / 2, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.ink, align: "right" });
  return k.build();
}

/* 12 — Stat card: mint, giant percentage, comparison bars */
function infographicStat(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "clean");
  const { m, u, pal: p } = k;
  k.bg();
  k.dots(w - m - u * 15, m + u * 0.6, 5, 5, u * 3.6, u * 0.5, p.accent, { opacity: 35 });
  const ey = k.eyebrow("Consumer trust report · 2026", m, m, { size: u * 2.6 });
  const big = k.head("85%", m - u * 0.8, k.below(ey, u * 3), { size: u * 24, color: p.accent, name: "stat" });
  const cl = k.head("of shoppers read reviews before they buy.", m, k.below(big, -u * 1), { size: u * 5.6, width: k.cw, color: p.ink, name: "claim" });
  let y = k.below(cl, u * 6);
  const rows: [string, number][] = [["Read reviews first", 85], ["Trust a friend's tip", 72], ["Trust brand ads", 19]];
  for (const [label, v] of rows) {
    const l = k.text(label, m, y, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.ink });
    k.text(`${v}%`, w - m, y, { size: u * 2.6, font: k.pair.body, weight: 700, color: v > 50 ? p.accent : p.muted, align: "right" });
    const by = k.below(l, u * 1);
    k.rect(m, by, k.cw, u * 1.4, shade(p.accent, 0.82), { rx: u * 0.7, name: "bar track" });
    k.rect(m, by, k.cw * (v / 100), u * 1.4, v > 50 ? p.accent : p.muted, { rx: u * 0.7, name: "bar fill" });
    y = by + u * 4.6;
  }
  return k.build();
}

/* 13 — Behind the scenes: espresso, three photo strips, script accent */
function btsCollage(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  const ey = k.eyebrow("Behind the scenes · ep 12", m, m, { size: u * 2.6 });
  const t = k.head("A day in the studio", m, k.below(ey, u * 2), { size: u * 7.6, width: k.cw, color: p.ink, accent: { word: "studio", font: "Caveat", color: p.accent, weight: 700 }, name: "title" });
  const gap = u * 2.4, fw = (k.cw - gap * 2) / 3, fy = k.below(t, u * 5), fh = h - m - u * 15 - fy;
  const strips: [string, string, number][] = [["workspace2", "Moodboard", 0.5], ["fashion3", "On set", 0.35], ["beauty4", "Final edit", 0.5]];
  strips.forEach(([key, label, fx], i) => {
    const x = m + i * (fw + gap);
    k.photo(key, x, fy, fw, fh, { shape: "round", rx: u * 1.6, focusX: fx, name: label });
    const n = k.text(`0${i + 1}`, x, fy + fh + u * 2.4, { size: u * 3, font: k.pair.body, weight: 600, color: p.accent });
    k.text(label, k.right(n, u * 1.6), fy + fh + u * 2.4, { size: u * 3, font: k.pair.body, weight: 600, color: p.ink });
  });
  k.hr(m, h - m - u * 5.4, k.cw, p.ink, Math.max(1, u * 0.12), { opacity: 25 });
  k.text("@studio.sol", m, h - m - u * 2.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.muted });
  k.text("Swipe for the full day  →", w - m, h - m - u * 2.8, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.ink, align: "right" });
  return k.build();
}

/* 14 — Weekly roundup: ink board, 2×2 photo grid with label pills */
function roundup(w: number, h: number): VecObject[] {
  const k = kit(w, h, INK, "heavy");
  const { m, u, pal: p } = k;
  k.bg();
  const t = k.head("This week", m, m, { size: u * 8, color: p.ink, name: "title" });
  k.pill("WEEK 44", w - m, m + u * 1.6, { size: u * 2.6, anchor: "right", bg: p.accent, color: p.onAccent, tracking: 0.1 });
  const gap = u * 2, gy = k.below(t, u * 3.5), cw = (k.cw - gap) / 2, ch = (h - m - u * 8 - gy - gap) / 2;
  const cells: [string, string, number][] = [["travel2", "Lake days", 0.5], ["food3", "Sunday brunch", 0.5], ["coffee2", "Slow coffee", 0.5], ["beauty3", "New serum", 0.5]];
  cells.forEach(([key, label, fy], i) => {
    const x = m + (i % 2) * (cw + gap), y = gy + Math.floor(i / 2) * (ch + gap);
    k.photo(key, x, y, cw, ch, { shape: "round", rx: u * 2, focusY: fy, name: label });
    k.pill(`${i + 1}  ${label}`, x + u * 2, y + u * 2, { size: u * 2.6, bg: "#ffffff", color: p.bg });
  });
  k.text("Which one did you save? Tell us below  ↓", m, h - m - u * 3.4, { size: u * 3, font: k.pair.body, weight: 600, color: p.ink });
  return k.build();
}

/* 15 — X header: teal panel fading into a lake photo, serif title, pills */
function socialHeader(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "editorial");
  const { u, pal: p } = k;
  const mx = u * 16;
  k.bg();
  k.photo("travel2", w * 0.48, 0, w * 0.52, h, { focusY: 0.5, name: "lake photo" });
  k.scrim(w * 0.48, 0, w * 0.24, h, p.bg, "left", 1);
  k.glow(mx, h * 0.1, h * 0.8, p.accent2, 0.18);
  const ey = k.eyebrow("New videos every Tuesday", mx, h * 0.17, { size: u * 4 });
  const t = k.head("Field Notes", mx, k.below(ey, u * 1.5), { size: u * 25, color: p.ink, name: "title" });
  const b = k.body("Slow travel, quiet places and the gear that gets me there.", mx, k.below(t, u * 1), { size: u * 4.4, width: w * 0.4 });
  const s = k.pill("Subscribe", mx, k.below(b, u * 5), { size: u * 4, bg: p.accent, color: p.onAccent });
  k.pill("@fieldnotes", mx + s.w + u * 3, k.below(b, u * 5), { size: u * 4, bg: "transparent", color: p.ink, stroke: p.muted, strokeWidth: Math.max(1, u * 0.3) });
  return k.build();
}

/* 16 — Meme: tweet-style caption over a photo */
function meme(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "rounded");
  const { m, u, pal: p } = k;
  k.bg(p.surface);
  const ar = u * 5;
  k.circle(m + ar, m + ar, ar, linear(135, p.accent, "#7c5cff"), { name: "avatar" });
  k.text("DT", m + ar, m + ar - u * 3.2 * 0.6, { size: u * 3.2, font: k.pair.body, weight: 700, color: "#ffffff", align: "center", name: "initials" });
  const nm = k.text("Design Twitter", m + ar * 2 + u * 3, m + u * 0.8, { size: u * 3.2, font: k.pair.display, weight: 700, color: p.ink });
  k.body("@designtwt · 2h", m + ar * 2 + u * 3, k.below(nm, u * 0.2), { size: u * 3.2 });
  const cap = k.text("Me: I'll just check one metric.\n4 hours later:", m, m + ar * 2 + u * 4, { size: u * 5.4, font: k.pair.body, weight: 500, color: p.ink, width: k.cw, name: "caption" });
  const py = k.below(cap, u * 4), ph = h - m - u * 8 - py;
  k.photo("workspace1", m, py, k.cw, ph, { shape: "round", rx: u * 2.4, name: "laptop photo" });
  k.text("12.4K likes  ·  3,120 reposts  ·  860 replies", m, h - m - u * 3.8, { size: u * 3.2, font: k.pair.body, color: p.muted });
  return k.build();
}

/* 17 — Flash sale: hot yellow gradient, burst, countdown tiles */
function flashSale(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "impact");
  const { m, u, pal: p } = k;
  const ink = "#1a1206";
  k.bg(linear(160, "#ffd84d", "#ffb020"));
  const bx = w - m - u * 15, by = h * 0.3, br = u * 16;
  k.star(bx - br, by - br, br * 2, br * 2, p.accent, 18, 0.84, { name: "burst", shadow: softShadow(k, 1) });
  k.text("50%\nOFF", bx - br, by - u * 9 * 1.2, { size: u * 9, font: k.pair.display, color: "#ffffff", width: br * 2, align: "center", name: "burst text" });
  const ey = k.eyebrow("48 hours only", m, m + u * 2, { size: u * 2.8, color: ink });
  const t = k.head("FLASH\nSALE", m, k.below(ey, u * 2), { size: u * 18, color: ink, name: "headline" });
  const ty = k.below(t, u * 4), tw = u * 15, gap = u * 2;
  [["04", "HRS"], ["12", "MIN"], ["33", "SEC"]].forEach(([n, l], i) => {
    const x = m + i * (tw + gap);
    k.rect(x, ty, tw, tw, ink, { rx: u * 1.6, name: `${l} tile` });
    const nn = k.head(n, x, ty + u * 1.6, { size: u * 9, width: tw, align: "center", color: "#ffd84d" });
    k.text(l, x, k.below(nn, -u * 0.6), { size: u * 2.8, font: k.pair.body, weight: 600, color: "#ffffff", width: tw, align: "center", tracking: 0.14 });
  });
  k.pill("SHOP NOW  →", w - m, ty + (tw - u * 2.8 * 2.44) / 2, { size: u * 2.8, anchor: "right", bg: "#c81e3a", color: "#ffffff", tracking: 0.1 });
  k.text("No code needed · free shipping over $50", m, h - m - u * 3.4, { size: u * 2.8, font: k.pair.body, weight: 600, color: ink });
  return k.build();
}

/* 18 — Podcast audiogram: berry gradient, guest circle, waveform, play */
function audiogram(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "tech");
  const { m, u, pal: p } = k;
  k.bg(linear(160, shade(p.bg, 0.06), shade(p.bg, -0.4)));
  k.glow(w * 0.88, h * 0.12, w * 0.5, p.accent, 0.35);
  const ep = k.pill("EP 45", m, m, { size: u * 2.6, bg: p.accent2, color: p.onAccent, tracking: 0.08 });
  k.text("The Slow Hour", w - m, m + (ep.h - u * 2.6 * 1.2) / 2, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.ink, align: "right" });
  const t = k.head("Why slow mornings win", m, k.below(ep.box, u * 5), { size: u * 7.2, width: k.cw, color: p.ink, name: "title" });
  const av = k.photo("portrait3", m, k.below(t, u * 5), u * 17, u * 17, { shape: "circle", focusY: 0.3, stroke: p.accent, strokeWidth: u * 0.6, name: "guest photo" });
  const gx = k.right(av, u * 4);
  const gn = k.text("with Dr. Amara Osei", gx, k.top(av) + u * 4.5, { size: u * 3.6, font: k.pair.body, weight: 600, color: p.ink });
  k.text("Sleep scientist · 38 min", gx, k.below(gn, u * 0.8), { size: u * 2.6, font: k.pair.body, color: p.muted });
  const n = 36, bw = k.cw / n, cy = k.below(av, u * 11), rnd = seeded(7);
  for (let i = 0; i < n; i++) {
    const bh = u * (2 + 10 * Math.abs(Math.sin(i * 0.55)) * (0.55 + rnd() * 0.45));
    k.rect(m + i * bw + bw * 0.2, cy - bh / 2, bw * 0.6, bh, i < n * 0.4 ? p.accent : p.ink, { rx: bw * 0.3, opacity: i < n * 0.4 ? 100 : 28, name: `wave ${i + 1}` });
  }
  const pr = u * 5;
  playButton(k, m + pr, h - m - pr, pr, p.accent, p.onAccent);
  k.text("12:04 / 38:10", m + pr * 2 + u * 3, h - m - pr - u * 2.6 * 0.6, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.muted });
  k.text("Listen wherever you get podcasts", w - m, h - m - pr - u * 2.6 * 0.6, { size: u * 2.6, font: k.pair.body, color: p.ink, align: "right" });
  return k.build();
}

/* 19 — Did-you-know: honey cream, honeycomb cluster, big serif fact */
function factCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, HONEY, "vintage");
  const { m, u, pal: p } = k;
  k.bg();
  const hx = u * 13, hy = hx * 0.87;
  const cells: [number, number, string, number][] = [[0, 0, p.accent2, 100], [1, 0.5, p.accent2, 60], [0, 1, "#f6d58a", 100], [1, 1.5, p.accent2, 100], [2, 1, "#f6d58a", 70], [2, 0, p.accent2, 35]];
  for (const [c, r, col, op] of cells) k.polygon(w - m - hx * 3 + c * hx * 0.78 + u * 4, m + r * hy * 1.02 - u * 2, hx, hy, col, 6, { opacity: op, name: "honeycomb" });
  const ey = k.eyebrow("Did you know?", m, h * 0.34, { size: u * 2.8 });
  const t = k.head("Honey never spoils.", m, k.below(ey, u * 2.5), { size: u * 11, width: k.cw, accent: { word: "never", color: p.accent }, name: "fact" });
  k.body("Archaeologists found 3,000-year-old honey in Egyptian tombs, and it was still perfectly edible.", m, k.below(t, u * 3.5), { size: u * 3.4, width: k.cw * 0.86 });
  const pl = k.pill("New fact every Friday", m, h - m - u * 6.4, { size: u * 2.8, bg: p.ink, color: p.surface });
  k.text("@curious.daily", w - m, k.top(pl.box) + (pl.h - u * 2.8 * 1.2) / 2, { size: u * 2.8, font: k.pair.body, weight: 600, color: p.ink, align: "right" });
  return k.build();
}

/* 20 — Testimonial Tuesday: lavender glow, floating review card */
function testimonialTuesday(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w * 0.05, h * 0.92, w * 0.6, p.accent2, 0.45);
  k.glow(w * 0.95, h * 0.06, w * 0.5, p.accent, 0.16);
  const ey = k.eyebrow("Testimonial Tuesday", 0, h * 0.09, { size: u * 2.8, width: w, align: "center" });
  const top = k.below(ey, u * 5);
  const card = k.rect(m, top, k.cw, 1, p.surface, { rx: u * 3, shadow: softShadow(k, 1.6, "#3b2b8f"), name: "review card" });
  const sw = u * 4.4, sg = u * 1.2;
  starRow(k, w / 2 - (sw * 5 + sg * 4) / 2, top + u * 7, sw, "#f5b301", 5, sg);
  const q = k.head("“Booked in two taps. The reminders alone are worth it.”", m + u * 7, top + u * 7 + sw + u * 5, { size: u * 8.4, width: k.cw - u * 14, align: "center", color: p.ink, name: "review" });
  const av = k.photo("portrait1", w / 2 - u * 7, k.below(q, u * 6), u * 14, u * 14, { shape: "circle", focusY: 0.3, name: "customer photo" });
  const nm = k.text("Priya Natarajan", 0, k.below(av, u * 2.4), { size: u * 3.4, font: k.pair.body, weight: 700, color: p.ink, width: w, align: "center" });
  const rl = k.body("Verified client · Austin, TX", 0, k.below(nm, u * 0.6), { size: u * 2.8, width: w, align: "center" });
  card.h = Math.round(k.below(rl, u * 7) - top);
  k.text("Rated 4.9 / 5 from 2,300 reviews", 0, top + card.h + u * 5, { size: u * 2.8, font: k.pair.body, weight: 700, color: p.ink, width: w, align: "center" });
  return k.build();
}

/* 21 — Quiz: coral, 2×2 colour cards with big letters */
function quizGrid(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "friendly");
  const { m, u, pal: p } = k;
  k.bg();
  const ey = k.eyebrow("Quiz time", m, m, { size: u * 2.6, color: "#c4432c" });
  const t = k.head("Which planner are you?", m, k.below(ey, u * 2), { size: u * 8, width: k.cw, accent: { word: "planner", color: "#c4432c" }, name: "question" });
  const gap = u * 2.4, gy = k.below(t, u * 4), cw = (k.cw - gap) / 2, ch = (h - m - u * 8 - gy - gap) / 2;
  const cards: [string, string, string, string][] = [["A", "Minimal", "#c4432c", "#ffffff"], ["B", "Maximal", "#1f7a6f", "#ffffff"], ["C", "Chaotic", p.ink, "#ffffff"], ["D", "Analog", "#f4b942", p.ink]];
  cards.forEach(([l, label, bg, fg], i) => {
    const x = m + (i % 2) * (cw + gap), y = gy + Math.floor(i / 2) * (ch + gap);
    k.rect(x, y, cw, ch, bg, { rx: u * 2.4, shadow: softShadow(k, 0.7), name: `option ${l}` });
    k.circle(x + cw - u * 4, y + u * 4, u * 9, "#ffffff", { opacity: 14, name: "shine" });
    k.head(l, x + u * 3.5, y + u * 2, { size: u * 8, color: fg });
    k.text(label, x + u * 3.5, y + ch - u * 3.2 - u * 3.2 * 1.2, { size: u * 3.2, font: k.pair.body, weight: 700, color: fg });
  });
  k.text("Vote A–D in the comments  ↓", m, h - m - u * 3.8, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.ink });
  return k.build();
}

/* 22 — Blog announcement link preview: desk photo half, serif title, numbered takeaways */
function blogAnnounce(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("workspace4", 0, 0, w * 0.44, h, { focusX: 0.45, name: "desk photo" });
  const x = w * 0.44 + u * 8, cw = w - m - x;
  const ey = k.eyebrow("New post · 6 min read", x, m, { size: u * 3, color: RUST });
  const t = k.head("The calm grid", x, k.below(ey, u * 1.5), { size: u * 15, width: cw, accent: { word: "calm", color: RUST }, name: "title" });
  let y = k.below(t, u * 2.5);
  ["One palette, three roles", "Type scale before colour", "Margins are features"].forEach((s, i) => {
    k.text(`0${i + 1}`, x, y, { size: u * 4.4, font: k.pair.body, weight: 700, color: RUST });
    const li = k.text(s, x + u * 9, y, { size: u * 4.4, font: k.pair.body, color: p.ink, width: cw - u * 9 });
    y = k.below(li, u * 2);
    if (i < 2) k.hr(x, y, cw, p.ink, 1, { opacity: 18 });
    y += u * 2;
  });
  k.pill("Read on the blog  →", x, h - m - u * 8, { size: u * 3, bg: p.ink, color: p.surface });
  return k.build();
}

/* 23 — Reel cover: full-bleed room, play button, condensed title */
function reelCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, REEL, "condensed");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("interior1", 0, 0, w, h, { focusX: 0.42, name: "living room" });
  k.scrim(0, 0, w, h * 0.28, p.bg, "top", 0.75);
  k.scrim(0, h * 0.4, w, h * 0.6, p.bg, "bottom", 0.97);
  k.pill("HOME DIARIES · EP 07", m, h * 0.07, { size: u * 2.8, bg: p.accent, color: p.onAccent, tracking: 0.12 });
  playButton(k, w / 2, h * 0.38, u * 9, "#ffffff", p.bg, 92);
  const t = k.head("I redesigned my living room in a weekend", m, h * 0.56, { size: u * 13, width: k.cw, color: p.ink, accent: { word: "weekend", color: p.accent }, name: "title" });
  k.body("$480 budget · before and after inside", m, k.below(t, u * 2.5), { size: u * 3.6, color: p.muted, width: k.cw });
  return k.build();
}

/* 24 — X poll: latte vs cappuccino split, OR badge */
function twitterPoll(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("coffee1", 0, 0, w / 2, h, { focusY: 0.55, name: "latte" });
  k.photo("coffee4", w / 2, 0, w / 2, h, { focusY: 0.5, name: "cappuccino" });
  k.scrim(0, h * 0.4, w, h * 0.6, "#1a120d", "bottom", 0.94);
  k.scrim(0, 0, w, h * 0.42, "#1a120d", "top", 0.9);
  k.rect(w / 2 - 1, h * 0.3, 2, h * 0.7, p.ink, { opacity: 60, name: "divider" });
  k.head("Latte or cappuccino?", 0, m, { size: u * 9, width: w, align: "center", color: "#ffffff", name: "question" });
  k.badge(w / 2, h * 0.55, u * 8, "OR", { size: u * 4, bg: p.ink, color: p.bg, shadow: softShadow(k, 1) });
  const a = k.head("Latte", m, h - m - u * 14, { size: u * 8, color: "#ffffff" });
  k.body("Reply 1 · silky and slow", m, k.below(a, u * 0.5), { size: u * 3.6, color: "#eadfce" });
  const b = k.head("Cappuccino", w - m, h - m - u * 14, { size: u * 8, color: "#ffffff", align: "right" });
  k.body("Reply 2 · foam forever", w - m, k.below(b, u * 0.5), { size: u * 3.6, color: "#eadfce", align: "right" });
  return k.build();
}

/* 25 — Holiday story: evergreen gradient, gold star flake, script + Cinzel */
function holidayCorp(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "royal");
  const { m, u, pal: p } = k;
  const gold = p.accent2;
  k.bg(linear(180, "#17402f", "#0a1912"));
  k.glow(w / 2, h * 0.3, w * 0.75, gold, 0.22);
  const fr = u * 15;
  k.star(w / 2 - fr, h * 0.3 - fr, fr * 2, fr * 2, gold, 8, 0.3, { name: "flake" });
  k.circle(w / 2, h * 0.3, fr * 0.18, "#17402f", { name: "flake core" });
  const rnd = seeded(11);
  for (let i = 0; i < 14; i++) {
    const sx = m + rnd() * (w - m * 2), sy = h * 0.06 + rnd() * h * 0.88, s = u * (1.4 + rnd() * 2.2);
    if (sy > h * 0.38 && sy < h * 0.8) continue;
    k.star(sx - s / 2, sy - s / 2, s, s, gold, 4, 0.3, { opacity: 55 + Math.round(rnd() * 40), name: "sparkle" });
  }
  const s = k.text("Happy", 0, h * 0.42, { size: u * 13, font: "Dancing Script", weight: 700, color: gold, width: w, align: "center", name: "script" });
  const t = k.head("HOLIDAYS", 0, k.below(s, -u * 2), { size: u * 12, width: w, align: "center", color: p.ink, tracking: 0.06, name: "greeting" });
  const r = k.hr(w / 2 - u * 6, k.below(t, u * 4), u * 12, gold, Math.max(2, u * 0.35));
  k.body("Thank you for a remarkable year. Our studio rests Dec 24 – Jan 2.", m + u * 6, k.below(r, u * 4), { size: u * 3.4, width: k.cw - u * 12, align: "center", color: p.muted });
  k.eyebrow("Hale & Co. · haleandco.com", 0, h * 0.78, { size: u * 2.8, width: w, align: "center", color: gold });
  return k.build();
}

/* 26 — Webinar promo: steel, arch speaker over a gradient blob, register pill */
function webinarPromo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "clean");
  const { m, u, pal: p } = k;
  k.bg();
  const ax = w * 0.5, ay = h * 0.4, aw = w - m - ax, ah = h - m - ay;
  k.blob(ax + aw * 0.82, ay + aw * 0.12, aw * 0.5, linear(135, p.accent, shade(p.accent, 0.4)), 7, { name: "blob" });
  k.photo("portrait4", ax, ay, aw, ah, { shape: "arch", focusY: 0.25, name: "speaker photo" });
  const tag = k.pill("LIVE WEBINAR", m, m, { size: u * 2.6, bg: p.accent2, color: p.ink, tracking: 0.14 });
  const t = k.head("Price without panic", m, k.below(tag.box, u * 4), { size: u * 10, width: k.cw * 0.8, accent: { word: "panic", color: p.accent }, name: "title" });
  k.body("How to raise prices without losing your best clients.", m, k.below(t, u * 3), { size: u * 3.4, width: k.cw * 0.42 });
  const colW = ax - m - u * 4;
  const reg = k.pill("Register free  →", m, h - m - u * 7, { size: u * 2.6, bg: p.accent, color: p.onAccent });
  const when = k.text("Thu, June 12\n2 PM ET · 45 min", m, k.top(reg.box) - u * 14, { size: u * 3.4, font: k.pair.body, weight: 700, color: p.ink, width: colW });
  k.hr(m, k.top(when) - u * 3, u * 8, p.accent, Math.max(2, u * 0.4));
  const sp = k.text("Dana Whitfield", m, k.top(when) - u * 16, { size: u * 3.4, font: k.pair.body, weight: 700, color: p.ink, width: colW });
  k.body("Founder, Northwind Pricing", m, k.below(sp, u * 0.6), { size: u * 2.6, width: colW });
  return k.build();
}

/* 27 — Shop the look: rose, full-height fashion photo, price list column */
function shopLook(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "fashion");
  const { m, u, pal: p } = k;
  k.bg();
  const px = w * 0.44;
  k.photo("fashion1", px, 0, w - px, h, { focusX: 0.5, focusY: 0.35, name: "look photo" });
  // shoppable hotspots on the outfit
  ([[0.66, 0.5], [0.86, 0.84]] as const).forEach(([fx, fy]) => {
    k.circle(w * fx, h * fy, u * 3.6, "#ffffff", { opacity: 35, name: "hotspot halo" });
    k.circle(w * fx, h * fy, u * 1.6, "#ffffff", { name: "hotspot", shadow: softShadow(k, 0.6) });
      });
  const colW = px - m - u * 5;
  const ey = k.eyebrow("Shop the look", m, m, { size: u * 2.6 });
  const t = k.head("The linen edit", m, k.below(ey, u * 3), { size: u * 9, width: colW, color: p.ink, name: "title" });
  let y = k.below(t, u * 6);
  for (const [name, price] of [["Linen blazer", "$148"], ["Pleat trouser", "$98"], ["Leather loafer", "$172"]]) {
    k.hr(m, y, colW, p.ink, 1, { opacity: 25 });
    const n = k.text(name, m, y + u * 2.4, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.ink });
    k.text(price, m + colW, y + u * 2.4, { size: u * 3.2, font: k.pair.body, weight: 600, color: p.accent, align: "right" });
    y = k.below(n, u * 2.4);
  }
  k.hr(m, y, colW, p.ink, 1, { opacity: 25 });
  k.body("Free 30-day returns", m, y + u * 2.4, { size: u * 2.6, width: colW });
  k.pill("Shop all · link in bio", m, h - m - u * 7, { size: u * 2.6, bg: p.ink, color: "#ffffff" });
  return k.build();
}

/* 28 — Thread header link preview: electric black, giant lime numeral, lesson chips */
function threadHeader(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w * 0.12, h * 0.55, h * 0.8, p.accent2, 0.3);
  k.dots(w - m - u * 26, m + u * 0.8, 8, 4, u * 3.4, u * 0.4, "#ffffff", { opacity: 20 });
  const ey = k.eyebrow("A thread · 1/6", m, m, { size: u * 2.8 });
  const num = k.head("5", m - u * 1, k.below(ey), { size: u * 52, color: p.accent, name: "number" });
  const tx = k.right(num, u * 6);
  k.head("lessons I learned from failing my first startup", tx, k.top(num) + num.h * 0.2, { size: u * 9.5, width: w - m - tx, color: p.ink, name: "title" });
  let x = m;
  const cy = h - m - u * 8.4;
  for (const c of ["Ship ugly", "Charge early", "Kill darlings", "Write it down", "Rest"]) {
    const pl = k.pill(c, x, cy, { size: u * 3.4, bg: "transparent", color: p.ink, stroke: "#4a4a58", strokeWidth: Math.max(1, u * 0.3), weight: 600 });
    x += pl.w + u * 1.6;
  }
  return k.build();
}

/* 29 — Milestone 10K: royal gradient, confetti, Pacifico accent */
function milestone(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "heavy");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#2b2468", "#110d30"));
  k.ellipse(w * 0.1, h * 0.12, w * 0.8, h * 0.7, radial(p.accent, 0.22, 0), { name: "glow" });
  const rnd = seeded(29);
  const cols = [p.accent, p.accent2, "#7ad7f0", "#ffffff"];
  for (let i = 0; i < 46; i++) {
    const x = m * 0.6 + rnd() * (w - m * 1.2), y = m * 0.6 + rnd() * (h - m * 1.2);
    const rot = Math.round(rnd() * 180 - 90), c = cols[i % cols.length], round = rnd() > 0.7;
    if (x > w * 0.08 && x < w * 0.92 && y > h * 0.16) continue;
    if (round) k.circle(x, y, u * 0.8, c, { name: "confetti" });
    else k.rect(x, y, u * 2.8, u * 1, c, { rotation: rot, rx: u * 0.3, name: "confetti" });
  }
  const ey = k.eyebrow("We just hit", 0, h * 0.22, { size: u * 3.4, width: w, align: "center", color: p.ink });
  const big = k.head("10K", 0, k.below(ey, u * 1), { size: u * 30, width: w, align: "center", color: p.accent, name: "number" });
  const sc = k.text("followers", 0, k.below(big, -u * 3), { size: u * 10, font: "Pacifico", color: p.accent2, width: w, align: "center", name: "script" });
  const b = k.body("Every save, share and 2 am comment got us here. The best is next.", m + u * 8, k.below(sc, u * 4), { size: u * 3.4, width: k.cw - u * 16, align: "center" });
  k.pill("@studio.sol", w / 2, k.below(b, u * 4), { size: u * 3.4, anchor: "center", bg: "transparent", color: p.ink, stroke: p.muted, strokeWidth: Math.max(1, u * 0.25) });
  return k.build();
}

/* 30 — Profile audit checklist: paper, white rows with check circles */
function auditChecklist(w: number, h: number): VecObject[] {
  const k = kit(w, h, PAPER, "clean");
  const { m, u, pal: p } = k;
  k.bg();
  k.blob(w - u * 6, u * 8, u * 22, p.accent2, 3, { name: "blob", opacity: 80 });
  const ey = k.eyebrow("Profile audit · save this", m, m, { size: u * 2.6 });
  const t = k.head("Is your profile optimized?", m, k.below(ey, u * 2.5), { size: u * 8.6, width: k.cw * 0.92, accent: { word: "optimized?", color: p.accent }, name: "title" });
  const rows = ["Clear photo + keyword in your name", "A link hub that actually converts", "Pinned post under 30 days old", "Highlights with matching covers", "Contact button tested this week"];
  const rh = u * 11, gap = u * 2.4;
  let y = k.below(t, u * 5);
  rows.forEach((r, i) => {
    const done = i < 3;
    k.rect(m, y, k.cw, rh, p.surface, { rx: u * 2, shadow: softShadow(k, 0.5), name: `row ${i + 1}` });
    const cr = u * 2.8, cx = m + u * 3 + cr, cy = y + rh / 2;
    if (done) {
      k.circle(cx, cy, cr, p.accent, { name: "done" });
      tick(k, cx - cr, cy - cr, cr * 2, "#ffffff", Math.max(2, u * 0.55));
    } else k.circle(cx, cy, cr, "transparent", { stroke: p.muted, strokeWidth: Math.max(1, u * 0.3), name: "todo" });
    k.text(r, cx + cr + u * 3, cy - u * 3.2 * 0.6, { size: u * 3.2, font: k.pair.body, weight: 600, color: done ? p.ink : p.muted, width: k.cw - u * 16 });
    y += rh + gap;
  });
  k.pill("Score 5/5? Send this to a friend", m, h - m - u * 7.4, { size: u * 2.6, bg: p.accent, color: p.onAccent });
  return k.build();
}

export const SOCIAL_TEMPLATES: Template[] = [
  { id: "soc-quote", name: "Stop-the-scroll quote", presetId: "sq", tags: ["quote", "instagram", "creator", "serif", "minimal"], palette: ["#f6efe6", "#2b211c", "#b8442c"], build: quoteStopScroll },
  { id: "soc-carousel", name: "Carousel cover slide", presetId: "portrait", tags: ["carousel", "education", "swipe", "instagram"], palette: ["#eef1ea", "#1f2d24", "#3f6b4f"], build: carouselSlide },
  { id: "soc-breaking", name: "Breaking news alert", presetId: "link", tags: ["news", "x", "twitter", "urgent", "dark", "link preview"], palette: ["#111111", "#e63946", "#f5f2ec"], build: breakingNews },
  { id: "soc-thought", name: "Thought-leader post", presetId: "portrait", tags: ["linkedin", "quote", "professional", "portrait"], palette: ["#0f1424", "#d4af6a", "#f4efe3"], build: thoughtLeader },
  { id: "soc-concert", name: "Concert cover", presetId: "fbcover", tags: ["facebook", "cover", "music", "event", "concert"], palette: ["#16061f", "#c6ff3d", "#8f7bff"], build: concertCover },
  { id: "soc-poll", name: "Story poll this-or-that", presetId: "story", tags: ["story", "poll", "fashion", "this or that", "interactive"], palette: ["#f9e8e4", "#a63d61", "#3a1f2b"], build: storyPoll },
  { id: "soc-listed", name: "Just listed", presetId: "sq", tags: ["real estate", "property", "house", "sale"], palette: ["#f3efe2", "#5d6b2f", "#2f3320"], build: justListed },
  { id: "soc-monday", name: "Motivational Monday", presetId: "link", tags: ["quote", "mountain", "monday", "motivation", "travel"], palette: ["#0d1620", "#f5b54a", "#ffffff"], build: motivational },
  { id: "soc-teaser", name: "Coming-soon teaser", presetId: "story", tags: ["launch", "coming soon", "beauty", "skincare", "countdown"], palette: ["#f4f4f2", "#111111", "#d9d9d4"], build: teaserBlur },
  { id: "soc-ugc", name: "Customer repost", presetId: "sq", tags: ["polaroid", "review", "customer", "ugc", "fashion"], palette: ["#dcc09a", "#fffdf8", "#a8432a"], build: ugcRepost },
  { id: "soc-linkbio", name: "Link-in-bio promo", presetId: "portrait", tags: ["blog", "link in bio", "promo", "workspace"], palette: ["#ff6b35", "#1a1a1a", "#fff3e6"], build: linkInBio },
  { id: "soc-stat", name: "Stat infographic", presetId: "sq", tags: ["data", "statistic", "infographic", "chart"], palette: ["#e9f8f1", "#0f7f57", "#12352a"], build: infographicStat },
  { id: "soc-bts", name: "Behind the scenes", presetId: "sq", tags: ["behind the scenes", "bts", "studio", "collage"], palette: ["#2a1d17", "#d9a066", "#f6eadb"], build: btsCollage },
  { id: "soc-roundup", name: "Weekly roundup", presetId: "sq", tags: ["recap", "grid", "week", "photo dump"], palette: ["#101418", "#ff6b4a", "#ffffff"], build: roundup },
  { id: "soc-header", name: "Channel header", presetId: "xhead", tags: ["x", "twitter", "header", "banner", "travel"], palette: ["#0f2e2f", "#f2b880", "#f1ece2"], build: socialHeader },
  { id: "soc-meme", name: "Tweet meme", presetId: "sq", tags: ["meme", "funny", "tweet", "relatable"], palette: ["#ffffff", "#10243e", "#2459c4"], build: meme },
  { id: "soc-flash", name: "Flash sale countdown", presetId: "sq", tags: ["sale", "countdown", "yellow", "discount"], palette: ["#ffd84d", "#1a1206", "#e5482a"], build: flashSale },
  { id: "soc-audiogram", name: "Podcast audiogram", presetId: "sq", tags: ["podcast", "waveform", "audio", "episode"], palette: ["#3b0d2e", "#ff7aa8", "#ffd36e"], build: audiogram },
  { id: "soc-fact", name: "Did-you-know card", presetId: "sq", tags: ["fact", "trivia", "education", "honey"], palette: ["#fdf3d7", "#b45309", "#2b1d0e"], build: factCard },
  { id: "soc-proof", name: "Testimonial Tuesday", presetId: "portrait", tags: ["review", "testimonial", "stars", "social proof"], palette: ["#efeaff", "#5b3df5", "#241b4b"], build: testimonialTuesday },
  { id: "soc-quiz", name: "Which-are-you quiz", presetId: "sq", tags: ["quiz", "grid", "interactive", "engagement"], palette: ["#fdf1ec", "#c4432c", "#1f7a6f"], build: quizGrid },
  { id: "soc-blog", name: "Blog announcement", presetId: "link", tags: ["blog", "article", "takeaways", "link preview"], palette: ["#ece4d6", "#a84f2a", "#1d1d1b"], build: blogAnnounce },
  { id: "soc-reel", name: "Reel cover", presetId: "story", tags: ["reel", "cover", "home", "interior", "vertical"], palette: ["#0c0c0e", "#ff5a5f", "#ffffff"], build: reelCover },
  { id: "soc-vote", name: "Coffee poll duel", presetId: "link", tags: ["poll", "coffee", "latte", "vote", "x"], palette: ["#1a120d", "#f6eadb", "#d9a066"], build: twitterPoll },
  { id: "soc-holiday", name: "Holiday greeting story", presetId: "story", tags: ["holiday", "christmas", "greeting", "corporate"], palette: ["#17402f", "#f2c14e", "#eef3e8"], build: holidayCorp },
  { id: "soc-webinar", name: "Webinar promo", presetId: "portrait", tags: ["webinar", "speaker", "register", "event"], palette: ["#f1f4f8", "#2f4a94", "#e76f51"], build: webinarPromo },
  { id: "soc-shoplook", name: "Shop-the-look", presetId: "portrait", tags: ["fashion", "prices", "shop", "outfit"], palette: ["#fbf4f1", "#9c5662", "#3b2a2a"], build: shopLook },
  { id: "soc-thread", name: "Thread header", presetId: "link", tags: ["thread", "x", "lessons", "startup"], palette: ["#0b0b0f", "#c6ff3d", "#8f7bff"], build: threadHeader },
  { id: "soc-10k", name: "Milestone 10K", presetId: "sq", tags: ["celebration", "confetti", "followers", "milestone"], palette: ["#16123a", "#ffcc4d", "#ff6b9a"], build: milestone },
  { id: "soc-audit", name: "Profile audit", presetId: "portrait", tags: ["checklist", "audit", "instagram", "tips"], palette: ["#f7f5f0", "#15803d", "#1c1917"], build: auditChecklist },
];
