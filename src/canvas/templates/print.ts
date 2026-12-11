// Print — posters, menus, cards, labels, tickets and stationery built on the
// template kit (tasks/plan-2026-11-05-templates.md). Page space, measured
// type, real photos; real print formats wherever the topic is print.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Kit, Palette } from "./kit/index";
import type { Template } from "./index";

/* ---------- local helpers ---------- */

/** one-off palette (same shape as the kit's catalog palettes) */
const P = (bg: string, surface: string, ink: string, muted: string, accent: string, accent2: string, onAccent: string, dark = false): Palette =>
  ({ id: "print", bg, surface, ink, muted, accent, accent2, onAccent, dark });

/** EAN-style barcode from a fixed bar/space rhythm */
function barcode(k: Kit, x: number, y: number, w: number, h: number, color: string): void {
  const rhythm = [1, 1, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 1, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 1, 2, 2, 1, 1];
  const unit = w / rhythm.reduce((a, b) => a + b, 0);
  let cx = x;
  rhythm.forEach((n, i) => {
    if (i % 2 === 0) k.rect(cx, y, n * unit, h, color, { name: "barcode bar" });
    cx += n * unit;
  });
}

/** dotted menu leader between two x positions (one live-repeat object) */
function leader(k: Kit, x1: number, x2: number, y: number, color: string): void {
  const gap = k.u * 1.1, r = Math.max(0.7, k.u * 0.17);
  const cols = Math.floor((x2 - x1) / gap);
  if (cols > 1) k.dots(x1, y - r, cols, 1, gap, r, color, { name: "leader", opacity: 55 });
}

/** four-point sparkle centred on (x, y) */
function sparkle(k: Kit, x: number, y: number, s: number, color: string, opacity = 100): void {
  k.star(x - s / 2, y - s / 2, s, s, color, 4, 0.3, { name: "sparkle", opacity });
}

/** point on a cubic Bézier */
function bez(t: number, p0: number[], p1: number[], p2: number[], p3: number[]): number[] {
  const mt = 1 - t;
  return [0, 1].map((i) => mt ** 3 * p0[i] + 3 * mt * mt * t * p1[i] + 3 * mt * t * t * p2[i] + t ** 3 * p3[i]);
}

/** leafy sprig: a curved stem with alternating leaves (page-space box) */
function sprig(k: Kit, x: number, y: number, w: number, h: number, stem: string, leaf: string, leaf2: string): void {
  const p0 = [w * 0.5, h], p1 = [w * 0.32, h * 0.62], p2 = [w * 0.72, h * 0.34], p3 = [w * 0.48, 0];
  k.path(x, y, w, h, `M${p0[0]} ${p0[1]} C${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]}`, "transparent", { name: "stem", stroke: stem, strokeWidth: Math.max(1, k.u * 0.45) });
  const lw = w * 0.42, lh = w * 0.16;
  for (let i = 0; i < 7; i++) {
    const t = 0.14 + i * 0.12;
    const [px, py] = bez(t, p0, p1, p2, p3);
    const side = i % 2 ? 1 : -1;
    k.ellipse(x + px + (side > 0 ? 0 : -lw), y + py - lh / 2, lw, lh, i % 3 === 1 ? leaf2 : leaf, { name: "leaf", rotation: side * -32, opacity: 92 });
  }
  k.ellipse(x + p3[0] - lh * 0.45, y - lh * 0.5, lh * 0.9, lw * 0.75, leaf, { name: "bud" });
}

/* ---------- 01 · Film poster: night harbour, ember glow, credit block ---------- */
function posterDrama(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "condensed");
  const { m, u } = k;
  const ember = "#ef7a3a", paper = "#f2ede3";
  k.bg("#0b0c10");
  k.photo("city3", 0, 0, w, h * 0.8, { name: "night harbour photo", focusX: 0.6 });
  k.rect(0, 0, w, h * 0.8, "#0b0c10", { name: "tint", opacity: 25 });
  k.glow(w * 0.7, h * 0.3, w * 0.6, "#e0651f", 0.3);
  k.scrim(0, h * 0.32, w, h * 0.49, "#0b0c10", "bottom", 1);
  k.scrim(0, 0, w, h * 0.22, "#0b0c10", "top", 0.8);
  const ey = k.eyebrow("A June Okafor film", 0, m, { size: u * 2.4, width: w, align: "center", color: paper, tracking: 0.42 });
  k.body("“Haunting, patient, unforgettable.”  — The Harbor Review", 0, k.below(ey, u * 1.8), { size: u * 2.4, width: w, align: "center", color: "#bdb7ad" });
  const a = k.head("THE LAST", 0, h * 0.45, { size: u * 9, width: w, align: "center", color: paper, tracking: 0.42, name: "title a" });
  const b = k.fit("LIGHTHOUSE", m * 0.7, k.below(a, -u * 1.4), u * 28, { size: u * 26, width: w - m * 1.4, align: "center", font: k.pair.display, color: paper, name: "title b" });
  k.body("Some lights are kept on for a reason.", 0, k.below(b, u * 0.6), { size: u * 3.2, width: w, align: "center", color: ember, weight: 500 });
  k.head("IN CINEMAS NOVEMBER 14", 0, h - m - u * 21, { size: u * 5.4, width: w, align: "center", color: paper, tracking: 0.14, name: "release" });
  k.hr(m, h - m - u * 12.5, w - m * 2, paper, Math.max(1, u * 0.12), { opacity: 25 });
  const cr = k.text("STARRING AMARA DIALLO   RUBEN BECK   SORA KIM     DIRECTED BY JUNE OKAFOR", m, h - m - u * 10.5, { size: u * 2.4, font: k.pair.display, color: "#9b958c", width: w - m * 2, align: "center", tracking: 0.1, name: "credits" });
  k.pill("12A  ·  118 MIN  ·  HARBOR PICTURES", w / 2, k.below(cr, u * 2.2), { size: u * 2, anchor: "center", bg: "transparent", color: "#bdb7ad", stroke: "#6b665e", strokeWidth: Math.max(1, u * 0.12), rx: u * 0.6, padY: u * 0.9 });
  return k.build();
}

/* ---------- 02 · Gig poster: cut-paper shapes, giant stacked band name ---------- */
function posterGig(w: number, h: number): VecObject[] {
  const pal = P("#efe6d4", "#fffaf0", "#16182a", "#4a4a5c", "#1d3a8f", "#e2a72e", "#ffffff");
  const k = kit(w, h, pal, "heavy");
  const { m, u } = k;
  const red = "#b8321f";
  k.bg();
  k.rect(m, h * 0.08, w * 0.56, h * 0.3, pal.accent, { name: "blue cut", shadow: softShadow(k, 0.5) });
  k.dots(m + u * 5, h * 0.08 + u * 5, 7, 6, u * 3.4, u * 0.55, pal.bg, { opacity: 55 });
  k.circle(w * 0.64, h * 0.22, w * 0.24, red, { name: "red sun", shadow: softShadow(k, 0.5) });
  const sw = w * 0.36, sr = sw / 2;
  k.path(m + w * 0.33, h * 0.38 - sr, sw, sr, `M0 ${sr} A${sr} ${sr} 0 0 1 ${sw} ${sr} Z`, pal.accent2, { name: "mustard half" });
  const s = u * 22;
  k.star(w - m - s, h * 0.38 - s * 0.7, s, s, "#16182a", 16, 0.8, { name: "starburst" });
  k.text("ALL\nAGES", w - m - s, h * 0.38 - s * 0.2 - u * 3.2, { size: u * 2.7, font: k.pair.body, weight: 700, color: "#ffffff", width: s, align: "center", tracking: 0.1 });
  k.eyebrow("Harbor Stage presents", m, u * 4, { size: u * 2.2, color: pal.ink });
  k.eyebrow("Fri 11 Oct", w - m, u * 4, { size: u * 2.2, color: pal.ink, align: "right" });
  const a = k.fit("PAPER", m - u * 0.5, h * 0.415, u * 28, { size: u * 22, width: w - m * 2, font: k.pair.display, color: pal.ink, name: "title a" });
  const b = k.text("SUNS", m - u * 0.5, k.below(a, -a.fontSize * 0.16), { size: a.fontSize, font: k.pair.display, color: pal.ink, name: "title b" });
  const sup = k.body("with Glass Tides & Mira Sol", m, k.below(b, u * 1.5), { size: u * 3.6, color: pal.ink, weight: 600 });
  const ry = k.below(sup, u * 4);
  k.hr(m, ry, w - m * 2, pal.ink, Math.max(1, u * 0.3));
  const cols: [string, string][] = [["Date", "Fri Oct 11"], ["Doors", "8 PM"], ["Tickets", "$28 adv"]];
  cols.forEach(([l, v], i) => {
    const x = m + ((w - m * 2) / 3) * i;
    const lb = k.eyebrow(l, x, ry + u * 3, { size: u * 1.9, color: pal.muted });
    k.head(v, x, k.below(lb, u * 0.8), { size: u * 4.2, color: pal.ink });
  });
  k.text("harborstage.com", m, h - m - u * 1.5, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.accent });
  k.text("Pier 9, Harbor Road", w - m, h - m - u * 1.5, { size: u * 2.6, font: k.pair.body, color: pal.muted, align: "right" });
  return k.build();
}

/* ---------- 03 · Art print: lake photo, framed quote ---------- */
function posterVista(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "elegant");
  const { m, u, pal } = k;
  k.bg("#f5f2eb");
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { name: "frame line", stroke: pal.ink, strokeWidth: Math.max(1, u * 0.15), opacity: 35 });
  const ph = k.photo("travel2", m, m, w - m * 2, h * 0.58, { name: "mountain lake photo", focusX: 0.5 });
  const ey = k.eyebrow("Wander print  ·  No. 07", 0, k.below(ph, u * 6.5), { size: u * 2, width: w, align: "center", color: pal.accent });
  const q = k.head("“The mountains are calling, and I must go.”", m + u * 4, k.below(ey, u * 2.5), { size: u * 6.6, width: w - m * 2 - u * 8, align: "center", accent: { word: "calling,", color: pal.accent }, name: "quote" });
  k.body("John Muir, 1873", 0, k.below(q, u * 3), { size: u * 2.4, width: w, align: "center", color: pal.muted, upper: true, tracking: 0.22 });
  k.hr(m, h - m - u * 4.5, w - m * 2, pal.ink, Math.max(1, u * 0.12), { opacity: 30 });
  k.body("MORAINE LAKE  ·  ALBERTA", m, h - m - u * 2.4, { size: u * 1.9, color: pal.ink, weight: 600, tracking: 0.18 });
  k.body("51.3217° N  116.1860° W", w - m, h - m - u * 2.4, { size: u * 1.9, color: pal.muted, align: "right", tracking: 0.1 });
  return k.build();
}

/* ---------- 04 · Protest placard: wall of type, red rule ---------- */
function posterProtest(w: number, h: number): VecObject[] {
  const pal = P("#efe9dc", "#fffaf0", "#111111", "#3d3a33", "#c62f26", "#111111", "#ffffff");
  const k = kit(w, h, pal, "impact");
  const { m, u } = k;
  k.bg();
  k.rect(0, 0, w, u * 9, pal.ink, { name: "top bar" });
  k.eyebrow("Renters Union  ·  City-wide march", m, u * 3.3, { size: u * 2.2, color: pal.bg });
  k.eyebrow("No. 03", w - m, u * 3.3, { size: u * 2.2, color: pal.bg, align: "right" });
  const a = k.fit("HOUSING", m - u * 0.5, u * 15, u * 34, { size: u * 30, width: w - m * 2, font: k.pair.display, color: pal.ink, name: "line a" });
  const fs = a.fontSize;
  const b = k.text("IS A", m - u * 0.5, k.below(a, -fs * 0.18), { size: fs, font: k.pair.display, color: pal.accent, name: "line b" });
  const c = k.text("RIGHT.", m - u * 0.5, k.below(b, -fs * 0.18), { size: fs, font: k.pair.display, color: pal.ink, name: "line c" });
  const dx = k.right(b, u * 7), dg = u * 3.2;
  k.dots(dx, k.top(b) + fs * 0.22, Math.max(2, Math.floor((w - m - dx) / dg)), 6, dg, u * 0.75, pal.ink, { name: "halftone", opacity: 85 });
  const rule = k.rect(m, k.below(c, u * 2), w - m * 2, u * 1.4, pal.accent, { name: "red rule" });
  const d = k.head("SAT 12 APRIL  ·  12 PM  ·  CITY HALL STEPS", m, k.below(rule, u * 4), { size: u * 5, width: w - m * 2, color: pal.ink });
  k.body("Bring a friend. Bring a sign. Bring your neighbours. Rents are up 38% in three years — wages are not.", m, k.below(d, u * 2), { size: u * 2.8, width: w * 0.62, color: pal.muted });
  k.rect(0, h - u * 11, w, u * 11, pal.ink, { name: "bottom bar" });
  k.text("#RENTJUSTICE", m, h - u * 7.6, { size: u * 3.6, font: k.pair.display, color: pal.bg, tracking: 0.06 });
  k.text("rentersunion.org", w - m, h - u * 7, { size: u * 2.6, font: k.pair.body, weight: 600, color: pal.bg, align: "right" });
  return k.build();
}

/* ---------- 05 · Clearance flyer: showroom photo, price badge, footer bar ---------- */
function posterSale(w: number, h: number): VecObject[] {
  const pal = P("#f5efe6", "#ffffff", "#1c1a15", "#5d564b", "#c63c1b", "#f2b705", "#ffffff");
  const k = kit(w, h, pal, "clean");
  const { m, u } = k;
  k.bg();
  k.photo("interior4", 0, 0, w, h * 0.5, { name: "showroom photo", focusX: 0.45 });
  k.badge(w - m - u * 11, m + u * 11, u * 13.5, "UP TO\n-70%", { size: u * 5.4, bg: pal.accent, color: "#ffffff", shadow: softShadow(k, 1.2), font: k.pair.display, weight: 800 });
  const ey = k.eyebrow("Nordhus Home  ·  Warehouse sale", m, h * 0.5 + u * 6, { size: u * 2.2, color: pal.accent });
  const t = k.head("Everything\nmust go.", m, k.below(ey, u * 2), { size: u * 11, width: w - m * 2, color: pal.ink, name: "headline" });
  const b = k.body("Floor models, open-box sofas and last-season lighting. Final sale — no returns.", m, k.below(t, u * 2.5), { size: u * 2.8, width: w - m * 2 - u * 6, color: pal.muted });
  const p1 = k.pill("Sofas from $399", m, k.below(b, u * 4), { size: u * 2.4, bg: "transparent", color: pal.ink, stroke: pal.ink, strokeWidth: Math.max(1, u * 0.25) });
  k.pill("Lamps from $29", m + p1.w + u * 2, k.below(b, u * 4), { size: u * 2.4, bg: "transparent", color: pal.ink, stroke: pal.ink, strokeWidth: Math.max(1, u * 0.25) });
  k.rect(0, h - u * 11, w, u * 11, pal.ink, { name: "footer bar" });
  k.text("THIS WEEKEND ONLY  ·  9–9 DAILY", m, h - u * 7, { size: u * 2.4, font: k.pair.body, weight: 800, color: pal.accent2, tracking: 0.04 });
  k.text("18 Dock Road", w - m, h - u * 7, { size: u * 2.4, font: k.pair.body, color: "#e9e3d8", align: "right" });
  return k.build();
}

/* ---------- 06 · Magazine cover: interiors masthead, cover lines, barcode ---------- */
function magCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "fashion");
  const { m, u } = k;
  const ink = "#1b1915";
  k.bg("#e9e2d6");
  k.photo("interior2", 0, 0, w, h, { name: "living room cover photo", focusX: 0.4 });
  k.scrim(0, 0, w, h * 0.32, "#f4efe7", "top", 0.85);
  k.scrim(0, h * 0.46, w, h * 0.54, "#15120e", "bottom", 0.96);
  const mh = k.fit("HEARTH", m * 0.5, u * 4, u * 22, { size: u * 24, width: w - m, align: "center", font: k.pair.display, weight: 600, color: ink, tracking: 0.06, name: "masthead" });
  k.body("AUTUMN 2026", m, k.below(mh, u * 0.5), { size: u * 1.9, color: ink, weight: 600, tracking: 0.24 });
  k.body("ISSUE 18  ·  $14", w - m, k.below(mh, u * 0.5), { size: u * 1.9, color: ink, weight: 600, tracking: 0.24, align: "right" });
  const ey = k.eyebrow("The quiet luxury issue", m, h * 0.68, { size: u * 2.2, color: "#f3dcae" });
  const t = k.head("Rooms that breathe", m, k.below(ey, u * 1.5), { size: u * 8.4, width: w * 0.64, color: "#ffffff", name: "cover line" });
  k.body("42 slow addresses  ·  The linen edit  ·  Inside a Lisbon loft", m, k.below(t, u * 2), { size: u * 2.5, width: w * 0.52, color: "#ece6dc" });
  const bw = u * 14, bh = u * 10, bx = w - m - bw, by = h - m - bh;
  k.rect(bx, by, bw, bh, "#ffffff", { name: "barcode label", rx: u * 0.5 });
  barcode(k, bx + u * 1.5, by + u * 1.5, bw - u * 3, bh - u * 3, "#111111");
  return k.build();
}

/* ---------- 07 · Feature spread: left page story, right page photo ---------- */
function magSpread(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg("#fbf8f2");
  k.photo("bakery2", w / 2, 0, w / 2, h, { name: "baker photo", focusY: 0.45 });
  k.rect(w / 2 - u * 3, 0, u * 6, h, linear(90, ["#000000", 0, 0], ["#000000", 0.5, 0.14], ["#000000", 1, 0]), { name: "gutter shade" });
  const colW = w / 2 - m * 2;
  const ey = k.eyebrow("The bread issue  ·  Feature", m, m, { size: u * 2.2, color: pal.accent });
  const t = k.head("Twelve strangers, one kitchen.", m, k.below(ey, u * 2.2), { size: u * 9, width: colW, color: pal.ink, name: "headline" });
  const sf = k.body("At a dawn workshop in Porto, a baker teaches the oldest syllabus there is.", m, k.below(t, u * 2.4), { size: u * 3.2, width: colW, color: pal.ink, weight: 500 });
  k.hr(m, k.below(sf, u * 3.5), u * 8, pal.accent, Math.max(1, u * 0.35));
  const py = k.below(sf, u * 7.5);
  const dc = k.text("T", m, py - u * 1.4, { size: u * 11.5, font: k.pair.display, weight: 600, color: pal.accent, name: "drop cap" });
  const p1 = k.body("he workshop smelled of yeast and cedar. By noon, twelve strangers moved like one kitchen — folding, waiting, folding again.", k.right(dc, u * 1.2), py, { size: u * 2.6, width: colW - dc.w - u * 1.2, color: pal.ink });
  k.body("“Flour, water, patience,” says Ana Ribeiro. “The whole lesson fits in a sentence. It takes a lifetime to learn.”", m, Math.max(k.below(p1, u * 2), k.below(dc, u * 1)), { size: u * 2.6, width: colW, color: pal.ink });
  k.body("24  ·  FIELDNOTES  ·  NOV 2026", m, h - m * 0.8, { size: u * 1.9, color: pal.muted, tracking: 0.14, weight: 600 });
  k.pill("Ana Ribeiro shapes the first loaves at 5 AM", w - m, h - m - u * 4, { size: u * 1.9, anchor: "right", bg: "#fbf8f2", color: pal.ink, weight: 500, rx: u * 0.6 });
  return k.build();
}

/* ---------- 08 · Novel cover: misted forest road, serif title ---------- */
function bookFiction(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "luxe");
  const { m, u, pal } = k;
  const cream = "#f1eadc";
  k.bg("#121a26");
  k.photo("nature4", 0, 0, w, h, { name: "forest road photo", focusX: 0.5 });
  k.rect(0, 0, w, h, linear(180, ["#1d2c42", 0, 0.5], ["#0b111b", 1, 0.9]), { name: "blue wash" });
  k.glow(w * 0.25, h * 0.5, w * 0.6, "#c9d3de", 0.16);
  k.glow(w * 0.85, h * 0.58, w * 0.5, "#c9d3de", 0.12);
  k.body("“Haunting and luminous — I read it in one night.”", m, m, { size: u * 2.4, width: w - m * 2, align: "center", color: "#c9d3de" });
  k.body("ISABEL MARR", 0, m + u * 7, { size: u * 2, width: w, align: "center", color: "#9aa6b6", tracking: 0.3 });
  const ey = k.eyebrow("A novel", 0, h * 0.48, { size: u * 2.4, width: w, align: "center", color: pal.accent });
  const t = k.head("The Ferryman’s Daughter", m, k.below(ey, u * 2), { size: u * 12.5, width: w - m * 2, align: "center", color: cream, name: "title" });
  k.hr(w / 2 - u * 6, k.below(t, u * 4), u * 12, pal.accent, Math.max(1, u * 0.3));
  k.text("AMARA OSEI", 0, h - m - u * 4.5, { size: u * 3.6, font: k.pair.body, weight: 600, color: cream, width: w, align: "center", tracking: 0.36 });
  return k.build();
}

/* ---------- 09 · Business book: mustard, stacked title, 25-minute clock ---------- */
function bookNonfic(w: number, h: number): VecObject[] {
  const pal = P("#f2b705", "#ffd84d", "#111111", "#2e2610", "#111111", "#ffffff", "#f2b705");
  const k = kit(w, h, pal, "heavy");
  const { m, u } = k;
  k.bg(linear(180, "#f5c11d", "#efb000"));
  const t = k.head("STOP\nMEETING\nLIKE THIS", m, m, { size: u * 12.6, width: w - m * 2, color: pal.ink, name: "title" });
  k.body("A field guide to 25-minute meetings that end early.", m, k.below(t, u * 2.5), { size: u * 3.4, width: w * 0.6, color: pal.muted, weight: 500 });
  const r = w * 0.24, cx = w * 0.7, cy = h * 0.67;
  k.circle(cx, cy, r, "#111111", { name: "clock", shadow: softShadow(k, 1.2) });
  const a = (150 * Math.PI) / 180, rr = r * 0.86;
  k.path(cx - rr, cy - rr, rr * 2, rr * 2, `M${rr} ${rr} L${rr} 0 A${rr} ${rr} 0 0 1 ${(rr + rr * Math.sin(a)).toFixed(1)} ${(rr - rr * Math.cos(a)).toFixed(1)} Z`, "#f5c11d", { name: "25 minutes" });
  k.circle(cx, cy, u * 2, "#ffffff", { name: "clock pin" });
  k.rect(0, h - u * 17, w, u * 17, "#111111", { name: "author band" });
  k.pill("NEW EDITION", w - m, h - u * 11.6, { size: u * 2, anchor: "right", bg: "#f5c11d", color: "#111111" });
  k.text("JONAS BECK", m, h - u * 12.5, { size: u * 4.6, font: k.pair.display, color: "#f5c11d", tracking: 0.04 });
  k.text("Author of The Async Team", m, h - u * 6.6, { size: u * 2.2, font: k.pair.body, color: "#e8e2cf" });
  return k.build();
}

/* ---------- 10 · Bookmark: navy ribbon, punch hole, book-stack illustration ---------- */
function bookmark(w: number, h: number): VecObject[] {
  const gold = "#e8b64c";
  const pal = P("#1f3a5f", "#27466f", "#f3ede0", "#b9c6d8", gold, gold, "#1f3a5f", true);
  const k = kit(w, h, pal, "elegant");
  const { u } = k;
  k.bg(linear(180, "#24426b", "#152a46"));
  k.rect(u * 5, u * 5, w - u * 10, h - u * 10, "transparent", { name: "stitch", stroke: gold, strokeWidth: Math.max(1, u * 0.3), dash: [u * 1.6, u * 1.2], opacity: 60, rx: u * 3 });
  k.circle(w / 2, u * 17, u * 7.5, "transparent", { name: "eyelet", stroke: gold, strokeWidth: u * 0.8 });
  k.circle(w / 2, u * 17, u * 5.5, "#f3ede0", { name: "punch hole" });
  sparkle(k, w / 2, h * 0.2, u * 12, gold);
  sparkle(k, w / 2 - u * 14, h * 0.22, u * 5, gold, 70);
  sparkle(k, w / 2 + u * 13, h * 0.18, u * 4, gold, 60);
  const ey = k.eyebrow("Note to self", 0, h * 0.3, { size: u * 3, width: w, align: "center", color: pal.muted });
  const t = k.head("Read slowly.", 0, k.below(ey, u * 2), { size: u * 14, width: w, align: "center", color: pal.ink, accent: { word: "slowly.", font: "Dancing Script", color: gold }, name: "motto" });
  k.body("The good parts are hiding in the margins.", u * 14, k.below(t, u * 3), { size: u * 4.4, width: w - u * 28, align: "center", color: pal.muted });
  // book stack
  const books: [number, string][] = [[0.62, "#d4a259"], [0.5, "#f3ede0"], [0.7, "#a9475a"], [0.56, "#6f8fb8"]];
  let by = h * 0.78;
  books.forEach(([bw, col], i) => {
    const bh = u * 7;
    const x = w / 2 - (w * bw) / 2 + (i % 2 ? u * 3 : -u * 2);
    k.rect(x, by - bh, w * bw, bh, col, { name: "book", rx: u * 1.2, shadow: softShadow(k, 0.5) });
    k.rect(x + w * bw * 0.12, by - bh * 0.62, w * bw * 0.22, bh * 0.24, shade(col, -0.25), { name: "book band", rx: u * 0.4, opacity: 60 });
    by -= bh + u * 0.6;
  });
  const f = k.eyebrow("The Quiet Build  ·  Booksellers", 0, h - u * 18, { size: u * 2.8, width: w, align: "center", color: gold });
  k.body("Open late on Thursdays  ·  14 Rua das Flores", 0, k.below(f, u * 1.6), { size: u * 2.8, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 11 · Postcard: golden-hour coast, script + giant place name ---------- */
function postcard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "impact");
  const { u, m } = k;
  k.bg("#2a160c");
  k.photo("beach3", 0, 0, w, h, { name: "golden hour coast", focusY: 0.55 });
  k.rect(0, 0, w, h, "#2a160c", { name: "warm tint", opacity: 30 });
  k.scrim(0, 0, w, h * 0.55, "#24130a", "top", 0.7);
  k.scrim(0, h * 0.35, w, h * 0.65, "#24130a", "bottom", 0.8);
  const s = k.text("Greetings from the", 0, h * 0.2, { size: u * 8, font: "Pacifico", color: "#ffe2b3", width: w, align: "center", name: "script" });
  const t = k.fit("ALGARVE", m, k.below(s, -u * 1), u * 38, { size: u * 38, width: w - m * 2, align: "center", font: k.pair.display, color: "#ffffff", tracking: 0.04, shadow: { color: "#000000", dx: 0, dy: Math.round(u * 0.8), blur: Math.round(u * 2.5), opacity: 0.35 }, name: "place" });
  k.body("PORTUGAL  ·  SUMMER 2026  ·  WISH YOU WERE HERE", 0, k.below(t, u * 2), { size: u * 2.6, width: w, align: "center", color: "#ffffff", weight: 600, tracking: 0.18 });
  const sw = u * 15, sh = u * 18, sx = w - m - sw, sy = m * 0.7;
  k.rect(sx, sy, sw, sh, "#fff6ea", { name: "stamp", rx: u * 0.6, stroke: "#c75a00", strokeWidth: Math.max(1, u * 0.3), dash: [u * 0.9, u * 0.7], shadow: softShadow(k, 0.8) });
  k.circle(sx + sw / 2, sy + sh * 0.42, sw * 0.3, "#f2a541", { name: "stamp sun" });
  k.text("€1,20", sx, sy + sh - u * 4.6, { size: u * 2.6, font: k.pair.body, weight: 700, color: "#7a3300", width: sw, align: "center" });
  return k.build();
}

/* ---------- 12 · Birthday card: arch cake photo, script greeting, confetti ---------- */
function cardBirthday(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "friendly");
  const { m, u, pal } = k;
  k.bg();
  k.photo("bakery4", w * 0.5, h * 0.2, w * 0.5 - m, h * 0.8 - m, { shape: "arch", name: "birthday cake photo", zoom: 1.1, focusY: 0.78 });
  const conf: [number, number, number, string][] = [[0.1, 0.12, 1.6, pal.accent], [0.22, 0.2, 1, "#f2a541"], [0.34, 0.1, 1.3, pal.accent2], [0.14, 0.26, 0.9, "#7fb7a6"], [0.4, 0.24, 1.1, pal.accent], [0.28, 0.82, 1.2, "#7fb7a6"], [0.1, 0.9, 1.4, pal.accent2], [0.42, 0.9, 0.9, "#f2a541"], [0.6, 0.08, 1.4, "#7fb7a6"], [0.74, 0.12, 1, pal.accent], [0.86, 0.07, 1.5, pal.accent2], [0.66, 0.16, 0.9, "#f2a541"]];
  conf.forEach(([x, y, r, c], i) => {
    if (i % 2) k.rect(w * x, h * y, u * r * 2.6, u * r * 1.1, c, { name: "confetti", rx: u * 0.4, rotation: (i * 37) % 90 - 45 });
    else k.circle(w * x, h * y, u * r, c, { name: "confetti" });
  });
  const colW = w * 0.5 - m - u * 4;
  const ey = k.eyebrow("For Maya  ·  30 today", m, h * 0.32, { size: u * 2.4, color: pal.muted });
  const s = k.text("Happy", m - u * 0.5, k.below(ey, u * 1), { size: u * 11, font: "Pacifico", color: pal.accent, name: "script" });
  const t = k.fit("Birthday!", m, k.below(s, -u * 1), u * 12, { size: u * 9.5, width: colW, font: k.pair.display, weight: 700, color: pal.ink, name: "headline" });
  const b = k.body("Cake at four, candles at five past. Love, the whole studio.", m, k.below(t, u * 2.5), { size: u * 2.8, width: colW, color: pal.muted });
  k.pill("Make a wish", m, k.below(b, u * 4), { size: u * 2.6, bg: pal.ink, color: pal.bg });
  return k.build();
}

/* ---------- 13 · Thank-you card: roses in an arch, serif + handwritten sign-off ---------- */
function cardThanks(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "classic");
  const { m, u, pal } = k;
  k.bg("#fbf4f1");
  k.circle(w * 0.74, m + h * 0.08, w * 0.16, pal.accent2, { name: "sun", opacity: 35 });
  const ph = k.photo("flowers2", w * 0.2, m + u * 2, w * 0.6, h * 0.46, { shape: "arch", name: "rose bouquet" });
  const ey = k.eyebrow("With gratitude", 0, k.below(ph, u * 6), { size: u * 2.4, width: w, align: "center", color: pal.accent });
  const t = k.head("Thank you", 0, k.below(ey, u * 1.5), { size: u * 15, width: w, align: "center", color: pal.ink, name: "headline" });
  const b = k.body("for the late nights, the kind notes and the flowers on my desk.", m + u * 6, k.below(t, u * 2), { size: u * 3.2, width: w - m * 2 - u * 12, align: "center", color: pal.muted });
  k.text("— Nora", 0, k.below(b, u * 3), { size: u * 6.4, font: "Caveat", weight: 600, color: pal.accent, width: w, align: "center", name: "signature" });
  return k.build();
}

/* ---------- 14 · Congrats card: night gradient, sparkles, script line ---------- */
function cardCongrats(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "grotesk");
  const { m, u, pal } = k;
  k.bg(linear(160, "#2a2170", "#0f0b2e"));
  k.glow(w * 0.85, h * 0.12, w * 0.55, "#ff6b9a", 0.3);
  k.glow(w * 0.05, h * 0.95, w * 0.5, "#8b97e0", 0.28);
  const sp: [number, number, number, string, number][] = [[0.78, 0.2, 9, pal.accent, 100], [0.88, 0.32, 4, "#ffffff", 80], [0.68, 0.12, 3.5, pal.accent2, 90], [0.14, 0.14, 5, "#ffffff", 70], [0.9, 0.82, 6, pal.accent, 90], [0.8, 0.9, 3, "#ffffff", 70]];
  sp.forEach(([x, y, s, c, o]) => sparkle(k, w * x, h * y, u * s, c, o));
  const ey = k.eyebrow("New role  ·  new city", m, h * 0.3, { size: u * 2.6, color: pal.accent });
  const t = k.head("Congrats,", m, k.below(ey, u * 2), { size: u * 15, color: "#ffffff", name: "headline" });
  const s = k.text("you did it.", m, k.below(t, -u * 2), { size: u * 13, font: "Dancing Script", weight: 700, color: pal.accent, name: "script" });
  k.body("From all of us at Northwind — we’re so proud of you, Lena.", m, k.below(s, u * 3), { size: u * 3, width: w * 0.62, color: "#cfcaf0" });
  return k.build();
}

/* ---------- 15 · Sympathy card: pale arch, drawn sprig, quiet serif ---------- */
function cardSympathy(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "modern");
  const { m, u, pal } = k;
  k.bg("#eef1ea");
  const ar = k.arch(w * 0.18, m + u * 2, w * 0.64, h * 0.5, "#dde5d7", { name: "arch" });
  sprig(k, w * 0.34, m + h * 0.11, w * 0.32, h * 0.34, "#6f8a72", "#8fa592", "#b7c7b4");
  k.circle(w * 0.64, m + h * 0.22, u * 1.8, "#c99a8e", { name: "berry" });
  k.circle(w * 0.675, m + h * 0.25, u * 1.3, "#c99a8e", { name: "berry" });
  const t = k.head("Thinking of you", 0, k.below(ar, u * 8), { size: u * 12, width: w, align: "center", color: pal.ink, name: "headline" });
  const b = k.body("Holding you close in thought, and here whenever you need us.", m + u * 4, k.below(t, u * 3), { size: u * 3.4, width: w - m * 2 - u * 8, align: "center", color: pal.muted });
  k.eyebrow("With love, the Okafors", 0, h - m - u * 3, { size: u * 2.2, width: w, align: "center", color: pal.accent });
  k.hr(w / 2 - u * 4, k.below(b, u * 6), u * 8, pal.accent, Math.max(1, u * 0.25), { opacity: 60 });
  return k.build();
}

/* ---------- 16 · Rack card: lake photo, wave, feature list, CTA ---------- */
function rackCard(w: number, h: number): VecObject[] {
  const pal = P("#f6f0e3", "#ffffff", "#0f3d47", "#4c6a70", "#a8461a", "#0f3d47", "#ffffff");
  const k = kit(w, h, pal, "tech");
  const { m, u } = k;
  k.bg();
  k.photo("travel4", 0, 0, w, h * 0.5, { name: "lake photo", focusX: 0.45 });
  k.scrim(0, 0, w, h * 0.18, "#0b2a31", "top", 0.8);
  k.eyebrow("Harbour Kayak Co.", m, m, { size: u * 2.6, color: "#ffffff" });
  k.eyebrow("Est. 2014", w - m, m, { size: u * 2.6, color: "#ffffff", align: "right" });
  k.wave(h * 0.48, u * 3, pal.bg, { waves: 2 });
  k.badge(w - m - u * 11, h * 0.46, u * 12, "FROM\n$45", { size: u * 4.4, bg: pal.accent, color: "#ffffff", shadow: softShadow(k, 1.2) });
  const ey = k.eyebrow("Guided tours  ·  Lake Harbour", m, h * 0.54, { size: u * 2.6, color: pal.accent });
  const t = k.head("Paddle the quiet coast", m, k.below(ey, u * 2), { size: u * 8, width: w - m * 2, color: pal.ink, name: "headline" });
  const b = k.body("Two-hour guided paddles through sheltered coves, sea caves and seal colonies. No experience needed.", m, k.below(t, u * 3), { size: u * 3.2, width: w - m * 2, color: pal.muted });
  let y = k.below(b, u * 4);
  for (const f of ["Sunrise & sunset departures", "All gear and dry bags included", "Kids 8+ welcome with an adult"]) {
    k.circle(m + u * 1.6, y + u * 2.1, u * 1.6, pal.accent, { name: "bullet" });
    const l = k.body(f, m + u * 6, y, { size: u * 3.2, color: pal.ink, weight: 500 });
    y = k.below(l, u * 1.6);
  }
  k.pill("Book at harbourkayak.co", w / 2, h - m - u * 15, { size: u * 3.4, anchor: "center", bg: pal.ink, color: "#ffffff", minW: w - m * 2 });
  k.body("Pier 4, Harbour Road  ·  Open daily 6 am – 8 pm", 0, h - m - u * 4, { size: u * 2.6, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 17 · Door hanger: knob hole, crescent moon, night gradient ---------- */
function doorHanger(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "elegant");
  const { m, u, pal } = k;
  const door = "#e9e4da";
  k.bg(linear(180, "#1d2547", "#0b0f1f"));
  const hy = h * 0.13, hr = w * 0.15;
  k.rect(w / 2 - u * 0.6, 0, u * 1.2, hy - hr + 2, door, { name: "slit" });
  k.circle(w / 2, hy, hr + u * 2, "transparent", { name: "hole ring", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.3), opacity: 60 });
  k.circle(w / 2, hy, hr, door, { name: "door knob hole" });
  const R = u * 13, rr = R * 1.3, my = h * 0.36;
  k.path(w / 2 - R, my - R, R * 2, R * 2, `M${R} 0 A${R} ${R} 0 1 0 ${R} ${R * 2} A${rr} ${rr} 0 0 1 ${R} 0 Z`, pal.accent, { name: "moon" });
  k.glow(w / 2 - R * 0.4, my, R * 2.6, pal.accent, 0.14);
  sparkle(k, w / 2 + u * 11, my - u * 9, u * 5, "#ffffff", 85);
  sparkle(k, w / 2 + u * 17, my + u * 4, u * 3, pal.accent, 80);
  sparkle(k, w / 2 - u * 22, my - u * 14, u * 3.5, "#ffffff", 60);
  const t = k.head("Do not\ndisturb", 0, h * 0.5, { size: u * 14, width: w, align: "center", color: "#f4efe3", name: "headline" });
  k.hr(w / 2 - u * 5, k.below(t, u * 4), u * 10, pal.accent, Math.max(1, u * 0.3));
  k.body("Dreaming in room 214.\nPlease come back after 10 am.", m, k.below(t, u * 8), { size: u * 3.6, width: w - m * 2, align: "center", color: pal.muted });
  k.eyebrow("The Harbor Hotel", 0, h - m - u * 4, { size: u * 2.8, width: w, align: "center", color: pal.accent });
  return k.build();
}

/* ---------- 18 · Table tent: salmon photo, price badge, pairing line ---------- */
function tableTent(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { m, u, pal } = k;
  const bg = "#f6f1e4";
  k.bg(bg);
  k.photo("food2", 0, 0, w, h * 0.52, { name: "salmon dish", focusY: 0.55 });
  k.wave(h * 0.5, u * 2, bg, { waves: 1 });
  k.pill("Tonight only", m, m, { size: u * 2.4, bg: "#ffffff", color: pal.ink, shadow: softShadow(k, 0.6) });
  k.badge(w - m - u * 10, h * 0.49, u * 10.5, "$28", { size: u * 7, bg: pal.accent, color: "#ffffff", shadow: softShadow(k, 1) });
  const ey = k.eyebrow("Tonight’s special", m, h * 0.57, { size: u * 2.4, color: pal.accent });
  const t = k.head("Seared salmon, salsa verde", m, k.below(ey, u * 1.8), { size: u * 8.6, width: w - m * 2 - u * 4, color: pal.ink, name: "dish" });
  const b = k.body("Crushed new potatoes, charred lemon and dill butter.", m, k.below(t, u * 2), { size: u * 3, width: w - m * 2, color: pal.muted });
  const ry = k.below(b, u * 4);
  k.hr(m, ry, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 25 });
  k.body("Pair it with a glass of Albariño", m, ry + u * 2.5, { size: u * 3, color: pal.ink, weight: 500 });
  k.head("$9", w - m, ry + u * 2, { size: u * 4, color: pal.accent, align: "right" });
  k.eyebrow("Harborside Kitchen", 0, h - m - u * 2, { size: u * 2.2, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 19 · Coaster: cream disc on dark bar top, cocktail glyph ---------- */
function coaster(w: number, h: number): VecObject[] {
  const pal = P("#2a1d17", "#f3e6d3", "#2a1d17", "#6e5642", "#b8692e", "#8fb59a", "#ffffff");
  const k = kit(w, h, pal, "vintage");
  const { u } = k;
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.44;
  k.bg(linear(135, "#3a2a20", "#1b120d"));
  k.circle(cx, cy, R, pal.surface, { name: "coaster", shadow: softShadow(k, 1.6) });
  k.circle(cx, cy, R * 0.9, "transparent", { name: "ring", stroke: pal.accent, strokeWidth: u * 0.5 });
  k.circle(cx, cy, R * 0.86, "transparent", { name: "inner ring", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.15), dash: [u * 0.8, u * 0.8] });
  // cocktail glass
  const gy = cy - R * 0.56, gw = u * 13;
  k.path(cx - gw / 2, gy, gw, gw * 0.62, `M0 0 L${gw} 0 L${gw / 2} ${(gw * 0.62).toFixed(1)} Z`, pal.accent, { name: "glass bowl" });
  k.rect(cx - u * 0.4, gy + gw * 0.6, u * 0.8, u * 6, pal.accent, { name: "glass stem" });
  k.rect(cx - u * 3.2, gy + gw * 0.6 + u * 6, u * 6.4, u * 0.9, pal.accent, { name: "glass foot", rx: u * 0.4 });
  k.circle(cx + gw * 0.22, gy - u * 0.6, u * 1.5, "#6f8f4e", { name: "olive" });
  const ey = k.eyebrow("Est. 2016", 0, cy - R * 0.14, { size: u * 2.4, width: w, align: "center", color: "#8f4d1c" });
  const t = k.head("Copper Bar", 0, k.below(ey, u * 1), { size: u * 10.5, width: w, align: "center", color: pal.ink, name: "house name" });
  k.body("Cocktails  ·  vinyl  ·  late nights", 0, k.below(t, u * 1.5), { size: u * 2.8, width: w, align: "center", color: pal.muted, weight: 600 });
  k.eyebrow("9 Harbor Street", 0, cy + R * 0.58, { size: u * 2, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 20 · Sticker: die-cut blob, chunky slogan ---------- */
function stickerPop(w: number, h: number): VecObject[] {
  const pal = P("#dfe9f5", "#ffffff", "#1f1a3a", "#4f4a6b", "#d6246e", "#ffd23f", "#ffffff");
  const k = kit(w, h, pal, "rounded");
  const { m, u } = k;
  k.bg();
  k.dots(m, m, 12, 12, (w - m * 2) / 11.5, u * 0.45, "#c3d3e8", { name: "dot grid" });
  const cx = w / 2, cy = h * 0.45;
  k.blob(cx, cy, w * 0.37, "#ffffff", 4, { name: "die cut", shadow: softShadow(k, 1.6, "#24305a") });
  k.blob(cx, cy, w * 0.33, pal.accent, 4, { name: "sticker" });
  k.text("STAY\nWEIRD", 0, cy - u * 15, { size: u * 14, font: k.pair.display, weight: 800, color: "#ffffff", width: w, align: "center", name: "slogan" });
  k.star(cx + w * 0.2, cy - w * 0.25, u * 11, u * 11, pal.accent2, 5, 0.45, { name: "star" });
  k.star(cx - w * 0.29, cy + w * 0.14, u * 7, u * 7, pal.accent2, 5, 0.45, { name: "star small" });
  const ey = k.eyebrow("Sticker Club  ·  Drop 07", 0, h - m - u * 7, { size: u * 2.6, width: w, align: "center", color: pal.ink });
  k.body("Vinyl, waterproof, 3 in die-cut", 0, k.below(ey, u * 1.2), { size: u * 2.6, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 21 · Honey wrap label: honeycomb, centre panel, barcode ---------- */
function jarLabel(w: number, h: number): VecObject[] {
  const pal = P("#f3e1b6", "#fff7e4", "#3a2610", "#6b5230", "#a8650c", "#3a2610", "#fff7e4");
  const k = kit(w, h, pal, "vintage");
  const { m, u } = k;
  k.bg(linear(180, "#f6e6c0", "#efd8a3"));
  // honeycomb (outline hexes) on both wings
  const hx = u * 9, hy = hx * 0.87;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      if (r === 3 && c === 2) continue;
      const x = m * 0.6 + c * hx * 1.5;
      const y = m * 0.4 + r * hy + (c % 2 ? hy / 2 : 0);
      k.polygon(x, y, hx, hy, "transparent", 6, { name: "comb", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.25), opacity: 45 });
      k.polygon(w - x - hx, y, hx, hy, "transparent", 6, { name: "comb", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.25), opacity: 45 });
    }
  }
  const pw = w * 0.42, px = (w - pw) / 2, py = m * 0.6, ph = h - m * 1.2;
  k.rect(px, py, pw, ph, pal.surface, { name: "panel", rx: u * 3, stroke: pal.accent, strokeWidth: Math.max(1, u * 0.3), shadow: softShadow(k, 0.8) });
  const ey = k.eyebrow("Raw  ·  unfiltered  ·  local", px, py + u * 8, { size: u * 2, width: pw, align: "center", color: "#8a5208" });
  const t = k.head("Wildflower\nHoney", px, k.below(ey, u * 2), { size: u * 11, width: pw, align: "center", color: pal.ink, accent: { word: "Honey", color: pal.accent }, name: "product" });
  const b = k.body("Gathered by our bees from Cotswold hedgerows and meadows.", px + u * 6, k.below(t, u * 2), { size: u * 2.5, width: pw - u * 12, align: "center", color: pal.muted });
  k.hr(w / 2 - u * 5, k.below(b, u * 3), u * 10, pal.accent, Math.max(1, u * 0.3));
  k.eyebrow("Net wt 340 g  ·  12 oz", px, k.below(b, u * 5.5), { size: u * 2, width: pw, align: "center", color: pal.ink });
  const lab = "#7f4a06";
  // left wing: ingredients
  const lw = px - m * 1.6;
  const l1 = k.eyebrow("Ingredients", m, h * 0.46, { size: u * 2.4, color: lab });
  const l2 = k.body("100% raw honey.\nNothing else, ever.", m, k.below(l1, u * 1.4), { size: u * 3.2, width: lw, color: pal.ink });
  const l3 = k.body("May crystallise naturally — warm gently to restore.", m, k.below(l2, u * 2.4), { size: u * 2.4, width: lw, color: pal.muted });
  k.eyebrow("Best before 05 · 2028", m, k.below(l3, u * 3), { size: u * 2, color: pal.ink });
  // right wing: maker + barcode
  const rx = px + pw + m * 0.8, rw = w - rx - m;
  const r1 = k.eyebrow("Hollow Oak Apiary", rx, h * 0.46, { size: u * 2.4, color: lab });
  k.body("Small-batch beekeepers since 1987, Gloucestershire.", rx, k.below(r1, u * 1.4), { size: u * 3.2, width: rw, color: pal.ink });
  k.rect(rx, h - m - u * 15, rw * 0.72, u * 15, "#ffffff", { name: "barcode label", rx: u * 0.6 });
  barcode(k, rx + u * 2, h - m - u * 13, rw * 0.72 - u * 4, u * 8, pal.ink);
  k.text("BATCH 042", rx + u * 2, h - m - u * 4.4, { size: u * 2, font: k.pair.body, weight: 600, color: pal.ink, tracking: 0.12 });
  return k.build();
}

/* ---------- 22 · Hang tag: string + eyelet, product spec, size chips ---------- */
function hangTag(w: number, h: number): VecObject[] {
  const pal = P("#e3ddd2", "#fbf7ef", "#23211c", "#625c52", "#9a3b1f", "#5d6b2f", "#ffffff");
  const k = kit(w, h, pal, "grotesk");
  const { u } = k;
  k.bg(linear(180, "#e7e1d6", "#d6cebf"));
  const tx = w * 0.13, ty = h * 0.13, tw = w * 0.74, th = h * 0.82;
  k.rect(tx, ty, tw, th, pal.surface, { name: "tag", rx: u * 3, shadow: softShadow(k, 1.4) });
  const ex = w / 2, ey0 = ty + u * 8;
  k.path(ex - u * 10, 0, u * 12, ey0, `M${u * 10} ${ey0} C${u * 2} ${ey0 * 0.6} ${u * 12} ${ey0 * 0.3} ${u * 3} 0`, "transparent", { name: "string", stroke: "#8a7a5c", strokeWidth: Math.max(1, u * 0.5) });
  k.circle(ex, ey0, u * 3.4, "transparent", { name: "eyelet", stroke: "#b49a63", strokeWidth: u * 0.9 });
  k.circle(ex, ey0, u * 2.4, "#ddd5c6", { name: "hole" });
  const x = tx + u * 8, cw = tw - u * 16;
  const br = k.eyebrow("Field & Forge", x, ey0 + u * 9, { size: u * 2.4, color: pal.accent });
  const t = k.head("Waxed Field Jacket", x, k.below(br, u * 2), { size: u * 8, width: cw, color: pal.ink, name: "product" });
  const s = k.body("Organic cotton canvas, beeswax finish, brass hardware. Made in Porto.", x, k.below(t, u * 2.5), { size: u * 2.8, width: cw, color: pal.muted });
  const zy = k.below(s, u * 4.5);
  const zl = k.eyebrow("Size", x, zy, { size: u * 2, color: pal.muted });
  ["S", "M", "L", "XL"].forEach((z, i) => {
    const on = z === "M", bx = x + i * u * 9.5, by = k.below(zl, u * 1.5);
    k.rect(bx, by, u * 7.5, u * 7.5, on ? pal.ink : "transparent", { name: `size ${z}`, rx: u * 1, stroke: pal.ink, strokeWidth: Math.max(1, u * 0.25) });
    k.text(z, bx, by + u * 2.1, { size: u * 2.6, font: k.pair.body, weight: 600, color: on ? "#ffffff" : pal.ink, width: u * 7.5, align: "center" });
  });
  const cl = k.eyebrow("Colour  ·  Olive", x, k.below(zl, u * 12), { size: u * 2, color: pal.muted });
  ["#5d6b2f", "#2f3b4a", "#a0522d"].forEach((c, i) => {
    const sx = x + u * 3.2 + i * u * 9.5, sy = k.below(cl, u * 4.2);
    if (i === 0) k.circle(sx, sy, u * 3.4, "transparent", { name: "swatch ring", stroke: pal.ink, strokeWidth: Math.max(1, u * 0.25) });
    k.circle(sx, sy, u * 2.4, c, { name: "colour swatch" });
  });
  k.hr(x, ty + th - u * 22, cw, pal.ink, Math.max(1, u * 0.2), { dash: [u * 1, u * 0.8], opacity: 40 });
  const pr = k.head("$248", x, ty + th - u * 18.5, { size: u * 9, color: pal.ink, name: "price" });
  k.body("Free repairs for life", x, k.below(pr, u * 0.4), { size: u * 2.4, color: pal.accent2, weight: 600, name: "promise" });
  barcode(k, tx + tw - u * 8 - u * 17, ty + th - u * 17, u * 17, u * 7, pal.ink);
  k.text("FF-0217-M", tx + tw - u * 8, ty + th - u * 8.6, { size: u * 2, font: k.pair.body, weight: 600, color: pal.ink, align: "right", tracking: 0.08 });
  return k.build();
}

/* ---------- 23 · Loyalty punch card: latte photo, ten stamps ---------- */
function punchCard(w: number, h: number): VecObject[] {
  const pal = P("#fff8ec", "#ffffff", "#3d2b12", "#6e5940", "#b4552d", "#f2b705", "#ffffff");
  const k = kit(w, h, pal, "friendly");
  const { u } = k;
  k.bg();
  const pw = w * 0.34;
  k.photo("coffee3", 0, 0, pw, h, { name: "latte photo" });
  const x = pw + u * 7, cw = w - x - u * 7;
  const ey = k.eyebrow("Copper Cup Coffee", x, u * 8, { size: u * 3.8, color: pal.accent, tracking: 0.12 });
  const t = k.head("Your 10th cup is on us", x, k.below(ey, u * 1.5), { size: u * 9, width: cw, color: pal.ink, name: "headline" });
  const r = u * 5.4, gap = (cw - r * 2) / 4;
  const y0 = k.below(t, u * 6);
  for (let i = 0; i < 10; i++) {
    const cx = x + r + gap * (i % 5), cy = y0 + r + Math.floor(i / 5) * (r * 2 + u * 4);
    if (i < 6) {
      k.circle(cx, cy, r, pal.accent, { name: `stamp ${i + 1}` });
      sparkle(k, cx, cy, r * 1.2, "#ffffff", 95);
    } else if (i === 9) {
      k.circle(cx, cy, r, pal.accent2, { name: "free cup" });
      k.star(cx - r * 0.55, cy - r * 0.55, r * 1.1, r * 1.1, pal.ink, 5, 0.45, { name: "free star" });
    } else {
      k.circle(cx, cy, r, "transparent", { name: `stamp ${i + 1}`, stroke: pal.muted, strokeWidth: Math.max(1, u * 0.4), dash: [u * 1, u * 0.9] });
    }
  }
  k.body("12 Quay Street  ·  coppercup.co", x, h - u * 10, { size: u * 3.8, color: pal.muted });
  return k.build();
}

/* ---------- 24 · Gift certificate: dining-room photo, gilt frame, value seal ---------- */
function giftCert(w: number, h: number): VecObject[] {
  const gold = "#d4af37";
  const pal = P("#123524", "#18432e", "#f3ecd9", "#b9c7b4", gold, gold, "#123524", true);
  const k = kit(w, h, pal, "classic");
  const { u } = k;
  k.bg(linear(135, "#16402b", "#0d2a1c"));
  const pw = w * 0.36;
  k.photo("restaurant1", 0, 0, pw, h, { name: "dining room photo" });
  const fx = pw + u * 3.5;
  k.rect(fx, u * 3.5, w - fx - u * 3.5, h - u * 7, "transparent", { name: "gilt frame", stroke: gold, strokeWidth: Math.max(1, u * 0.35) });
  k.rect(fx + u * 1.3, u * 4.8, w - fx - u * 6.1, h - u * 9.6, "transparent", { name: "inner frame", stroke: gold, strokeWidth: Math.max(1, u * 0.12), opacity: 60 });
  const x = fx + u * 8, cw = w - x - u * 36;
  const ey = k.eyebrow("Gift certificate", x, u * 13, { size: u * 2.4, color: gold });
  const t = k.head("Dinner for two", x, k.below(ey, u * 1.8), { size: u * 11, width: cw + u * 10, color: pal.ink, name: "headline" });
  k.body("Three courses and a bottle from the cellar, with our compliments.", x, k.below(t, u * 2), { size: u * 2.8, width: cw, color: pal.muted });
  k.badge(w - u * 24, h * 0.36, u * 13, "$150", { size: u * 7.5, bg: gold, color: "#123524", shadow: softShadow(k, 1.2) });
  const fy = h * 0.7;
  const half = (w - x - u * 12) / 2;
  (["To", "From"] as const).forEach((l, i) => {
    const lx = x + i * (half + u * 4);
    k.eyebrow(l, lx, fy, { size: u * 2, color: gold });
    k.hr(lx, fy + u * 7, half - u * 4, pal.ink, Math.max(1, u * 0.12), { opacity: 45 });
  });
  k.body("No. 0042  ·  Valid 12 months  ·  Harborside Table, 9 Quay Road", x, h - u * 12, { size: u * 2.1, color: pal.muted, tracking: 0.04 });
  return k.build();
}

/* ---------- 25 · Bistro menu: circle photo header, leaders, three courses ---------- */
function bistroMenu(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg("#faf6ee");
  const pr = u * 13;
  k.circle(w - m - pr + u * 3, m + pr - u * 2, pr + u * 2.5, pal.accent2, { name: "photo ring", opacity: 45 });
  k.photo("food4", w - m - pr * 2 + u * 3, m - u * 2, pr * 2, pr * 2, { shape: "circle", name: "plated dish" });
  const ey = k.eyebrow("Dinner  ·  Tue–Sun from 6 pm", m, m, { size: u * 2, color: pal.accent });
  const t = k.head("Harborside", m, k.below(ey, u * 1), { size: u * 10, color: pal.ink, name: "house" });
  k.body("Seasonal plates from the coast, cooked over oak.", m, k.below(t, u * 0.5), { size: u * 2.4, width: w * 0.5, color: pal.muted });
  const menu: [string, [string, string, string][]][] = [
    ["Small plates", [["Charred leeks", "Romesco, toasted hazelnut", "14"], ["Burrata", "Blood orange, fennel pollen", "16"], ["Oysters ×6", "Shallot mignonette", "21"]]],
    ["Mains", [["Truffle tagliatelle", "Hand-cut pasta, parmesan, brown butter", "28"], ["Whole sea bream", "Salsa verde, crushed potatoes", "34"]]],
    ["Sweet", [["Olive oil cake", "Crème fraîche, poached pear", "12"], ["Dark chocolate pot", "Sea salt, shortbread", "11"]]],
  ];
  let y = m + u * 31;
  for (const [sec, items] of menu) {
    const s = k.eyebrow(sec, m, y, { size: u * 2, color: pal.accent });
    k.hr(k.right(s, u * 2), y + s.h / 2, w - m * 2 - s.w - u * 2, pal.ink, Math.max(1, u * 0.12), { opacity: 25 });
    y = k.below(s, u * 2.2);
    for (const [name, desc, price] of items) {
      const n = k.head(name, m, y, { size: u * 2.8, color: pal.ink });
      const p = k.head(price, w - m, y, { size: u * 2.8, color: pal.ink, align: "right" });
      leader(k, k.right(n, u * 1.5), k.left(p) - u * 1.5, y + n.h * 0.7, pal.muted);
      const d = k.body(desc, m, k.below(n, u * 0.2), { size: u * 2, width: w - m * 2 - u * 10, color: pal.muted });
      y = k.below(d, u * 2.2);
    }
    y += u * 1.5;
  }
  k.hr(m, h - m - u * 5, w - m * 2, pal.ink, Math.max(1, u * 0.12), { opacity: 30 });
  k.body("Please tell us about any allergies  ·  12.5% service is optional  ·  9 Quay Road", 0, h - m - u * 2.8, { size: u * 1.9, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 26 · Playbill: theatre curtains, spotlight, cast ---------- */
function playbill(w: number, h: number): VecObject[] {
  const gold = "#d9b26a";
  const pal = P("#4a0f1c", "#5c1a24", "#f6ead8", "#dcc2b2", gold, gold, "#4a0f1c", true);
  const k = kit(w, h, pal, "royal");
  const { m, u } = k;
  k.bg(linear(180, "#5a1322", "#2a0710"));
  k.ellipse(w * 0.1, h * 0.12, w * 0.8, h * 0.6, radial("#ffcf8a", 0.22, 0), { name: "spotlight" });
  const cw = w * 0.17;
  k.path(0, 0, cw, h, `M0 0 L${cw} 0 C${cw * 0.55} ${h * 0.3} ${cw * 0.2} ${h * 0.6} ${cw * 0.55} ${h} L0 ${h} Z`, linear(90, "#2a0710", "#7a1a2c"), { name: "curtain left" });
  k.path(w - cw, 0, cw, h, `M${cw} 0 L0 0 C${cw * 0.45} ${h * 0.3} ${cw * 0.8} ${h * 0.6} ${cw * 0.45} ${h} L${cw} ${h} Z`, linear(270, "#2a0710", "#7a1a2c"), { name: "curtain right" });
  const n = 6, sw = w / n, dep = u * 6;
  let d = `M0 0 L${w} 0 L${w} ${dep}`;
  for (let i = n - 1; i >= 0; i--) d += ` Q${(sw * i + sw / 2).toFixed(1)} ${(dep * 2.6).toFixed(1)} ${(sw * i).toFixed(1)} ${dep}`;
  k.path(0, 0, w, dep * 2, d + " Z", "#2a0710", { name: "valance" });
  const ey = k.eyebrow("The Old Theatre presents", 0, h * 0.17, { size: u * 2.2, width: w, align: "center", color: gold });
  const t = k.head("The Glass\nRoom", 0, k.below(ey, u * 3), { size: u * 12, width: w, align: "center", color: pal.ink, name: "title" });
  const by = k.body("A new play by Sara Kim", 0, k.below(t, u * 2), { size: u * 3, width: w, align: "center", color: pal.muted });
  const oy = k.below(by, u * 5);
  k.hr(w / 2 - u * 16, oy + u * 1.2, u * 12, gold, Math.max(1, u * 0.2));
  k.polygon(w / 2 - u * 1.6, oy, u * 3.2, u * 2.6, gold, 4, { name: "ornament" });
  k.hr(w / 2 + u * 4, oy + u * 1.2, u * 12, gold, Math.max(1, u * 0.2));
  const wl = k.eyebrow("Starring", 0, oy + u * 6, { size: u * 2, width: w, align: "center", color: gold });
  const cast = k.body("Amara Diallo  ·  Jonas Beck\nNia Rue  ·  Theo Vale", 0, k.below(wl, u * 1.5), { size: u * 3, width: w, align: "center", color: pal.ink, weight: 500 });
  k.pill("14 – 29 March 2026", w / 2, k.below(cast, u * 5), { size: u * 2.6, anchor: "center", bg: "transparent", color: gold, stroke: gold, strokeWidth: Math.max(1, u * 0.25) });
  k.body("theoldtheatre.org  ·  Box office 020 7946 0321", 0, h - m - u * 2, { size: u * 2, width: w, align: "center", color: pal.muted });
  return k.build();
}

/* ---------- 27 · Wedding invitation: double gilt border, script ampersand ---------- */
const VOWS = P("#fbf8f1", "#ffffff", "#2b2620", "#665c4f", "#94742f", "#d8c3a0", "#ffffff");
function formalInvite(w: number, h: number): VecObject[] {
  const k = kit(w, h, VOWS, "luxe");
  const { m, u, pal } = k;
  k.bg(linear(180, "#fcfaf4", "#f5efe2"));
  k.rect(u * 4, u * 4, w - u * 8, h - u * 8, "transparent", { name: "border", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.3) });
  k.rect(u * 5.4, u * 5.4, w - u * 10.8, h - u * 10.8, "transparent", { name: "inner border", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.12), opacity: 60 });
  const my = m + u * 9;
  k.circle(w / 2, my, u * 8, "transparent", { name: "monogram ring", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.25) });
  k.text("H T", 0, my - u * 4.2, { size: u * 6.4, font: k.pair.display, weight: 600, color: pal.accent, width: w, align: "center", name: "monogram" });
  const pre = k.eyebrow("Together with their families", 0, my + u * 16, { size: u * 2, width: w, align: "center", color: pal.muted });
  const nm = k.head("Hana\n& Theo", 0, k.below(pre, u * 4), { size: u * 15.5, width: w, align: "center", color: pal.ink, accent: { word: "&", font: "Dancing Script", color: pal.accent }, name: "couple" });
  const req = k.body("request the pleasure of your company at their wedding", m + u * 6, k.below(nm, u * 3.5), { size: u * 3, width: w - m * 2 - u * 12, align: "center", color: pal.muted });
  k.hr(w / 2 - u * 6, k.below(req, u * 5), u * 12, pal.accent, Math.max(1, u * 0.25));
  const dt = k.eyebrow("Saturday  ·  14 June 2026  ·  half past four", 0, k.below(req, u * 9.5), { size: u * 2.2, width: w, align: "center", color: pal.ink });
  k.body("Rosehill Gardens, Sintra\nDinner and dancing to follow", 0, k.below(dt, u * 2.5), { size: u * 3, width: w, align: "center", color: pal.muted });
  k.eyebrow("Kindly reply by 1 May", 0, h - m - u * 3, { size: u * 2, width: w, align: "center", color: "#7c5f22" });
  return k.build();
}

/* ---------- 28 · RSVP card: matching gilt suite, tick boxes ---------- */
function rsvpCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, VOWS, "luxe");
  const { u, pal } = k;
  k.bg(linear(180, "#fcfaf4", "#f5efe2"));
  k.rect(u * 3.5, u * 3.5, w - u * 7, h - u * 7, "transparent", { name: "border", stroke: pal.accent, strokeWidth: Math.max(1, u * 0.5) });
  const x0 = u * 11, dv = w * 0.4;
  const t = k.text("R.S.V.P.", x0, h * 0.3, { size: u * 13, font: k.pair.display, weight: 600, color: pal.accent, name: "rsvp" });
  k.text("Kindly reply by\nthe first of May", x0, k.below(t, u * 2), { size: u * 4.4, font: k.pair.body, color: pal.muted });
  k.rect(dv, u * 12, Math.max(1, u * 0.4), h - u * 24, pal.accent, { name: "divider", opacity: 50 });
  const x = dv + u * 9, rw = w - x - u * 11;
  const nl = k.text("NAME", x, u * 13, { size: u * 3.8, font: k.pair.body, weight: 600, color: pal.muted, tracking: 0.2 });
  k.hr(x, k.below(nl, u * 6), rw, pal.ink, Math.max(1, u * 0.3), { opacity: 45 });
  let y = k.below(nl, u * 11);
  for (const o of ["Joyfully accepts", "Regretfully declines"]) {
    k.rect(x, y + u * 0.6, u * 4.4, u * 4.4, "transparent", { name: "tick box", stroke: pal.ink, strokeWidth: Math.max(1, u * 0.35), rx: u * 0.8 });
    const l = k.text(o, x + u * 8, y, { size: u * 4.6, font: k.pair.body, color: pal.ink, name: o });
    y = k.below(l, u * 2.5);
  }
  const g = k.text("NUMBER ATTENDING", x, y + u * 3, { size: u * 3.8, font: k.pair.body, weight: 600, color: pal.muted, tracking: 0.2 });
  k.hr(k.right(g, u * 3), k.below(g, -u * 1.2), w - k.right(g, u * 3) - u * 11, pal.ink, Math.max(1, u * 0.3), { opacity: 45 });
  return k.build();
}

/* ---------- 29 · Save the date: couple in a field, script + date rule ---------- */
function saveDate(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "modern");
  const { u } = k;
  const gold = "#e9cf9a";
  k.bg("#14100c");
  k.photo("wedding4", 0, 0, w, h, { name: "couple in a field", focusY: 0.95 });
  k.scrim(0, 0, w, h * 0.66, "#14100c", "top", 0.92);
  k.scrim(0, h * 0.8, w, h * 0.2, "#14100c", "bottom", 0.35);
  const s = k.text("Save the date", 0, h * 0.09, { size: u * 11, font: "Dancing Script", weight: 700, color: "#ffffff", width: w, align: "center", name: "script" });
  const t = k.head("Hana & Theo", 0, k.below(s, u * 1), { size: u * 9, width: w, align: "center", color: "#ffffff", name: "names" });
  const dy = k.below(t, u * 4);
  const d = k.text("06 · 14 · 2026", w / 2, dy, { size: u * 4, font: k.pair.body, weight: 700, color: gold, align: "center", tracking: 0.2, name: "date" });
  k.hr(u * 16, dy + d.h / 2, k.left(d) - u * 20, gold, Math.max(1, u * 0.15), { opacity: 70 });
  k.hr(k.right(d, u * 4), dy + d.h / 2, w - k.right(d, u * 4) - u * 16, gold, Math.max(1, u * 0.15), { opacity: 70 });
  k.body("Sintra, Portugal  ·  invitation to follow", 0, k.below(d, u * 3), { size: u * 2.8, width: w, align: "center", color: "#e6dfd3" });
  return k.build();
}

/* ---------- 30 · Newlywed thanks: photo pair, script thank-you ---------- */
function newlywedThanks(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "fashion");
  const { m, u, pal } = k;
  k.bg("#fbf5f0");
  const ph = k.photo("wedding2", m, m, w - m * 2, h * 0.5, { shape: "round", rx: u * 2, name: "wedding portrait", focusY: 0.35 });
  const d = w * 0.3;
  k.photo("wedding1", w - m - d + u * 3, k.below(ph) - d * 0.62, d, d, { shape: "circle", name: "bride portrait", stroke: "#fbf5f0", strokeWidth: u * 1.4, shadow: softShadow(k, 1) });
  const s = k.text("Thank you", m, k.below(ph, u * 7), { size: u * 12, font: "Dancing Script", weight: 700, color: pal.accent, name: "script" });
  const t = k.head("for celebrating with us", m, k.below(s, u * 0.5), { size: u * 5.6, width: w - m * 2, color: pal.ink, name: "headline" });
  const b = k.body("Your love, laughter and questionable dance moves made our day. We’ll treasure it always.", m, k.below(t, u * 2.5), { size: u * 2.8, width: w - m * 2 - u * 8, color: pal.muted });
  k.eyebrow("Mr & Mrs Okafor  ·  14.06.26", m, k.below(b, u * 4), { size: u * 2.2, color: pal.accent });
  return k.build();
}

export const PRINT_TEMPLATES: Template[] = [
  { id: "prt-noir", name: "Noir film poster", presetId: "poster", tags: ["movie", "film", "drama", "poster", "cinema"], palette: ["#0b0c10", "#ef7a3a", "#f2ede3"], build: posterDrama },
  { id: "prt-gig", name: "Cut-paper gig poster", presetId: "poster", tags: ["concert", "band", "gig", "poster", "music"], palette: ["#efe6d4", "#1d3a8f", "#b8321f"], build: posterGig },
  { id: "prt-vista", name: "Mountain quote print", presetId: "a3", tags: ["art print", "quote", "landscape", "wall art"], palette: ["#f5f2eb", "#3f6b4f", "#1f2d24"], build: posterVista },
  { id: "prt-march", name: "March placard", presetId: "poster", tags: ["protest", "march", "activism", "bold", "poster"], palette: ["#efe9dc", "#111111", "#c62f26"], build: posterProtest },
  { id: "prt-clear", name: "Clearance sale flyer", presetId: "flyer", tags: ["sale", "clearance", "furniture", "flyer", "store"], palette: ["#f5efe6", "#c63c1b", "#1c1a15"], build: posterSale },
  { id: "prt-mag", name: "Interiors magazine cover", presetId: "a4", tags: ["magazine", "cover", "interior", "home", "editorial"], palette: ["#e9e2d6", "#1b1915", "#e8c99a"], build: magCover },
  { id: "prt-spread", name: "Magazine feature spread", presetId: "yt", tags: ["magazine", "spread", "editorial", "bakery", "article"], palette: ["#fbf8f2", "#b8442c", "#2b211c"], build: magSpread },
  { id: "prt-fog", name: "Misty novel cover", presetId: "a5", tags: ["book", "cover", "fiction", "novel"], palette: ["#121a26", "#d4af6a", "#f1eadc"], build: bookFiction },
  { id: "prt-bold", name: "Bold business book", presetId: "a5", tags: ["book", "cover", "nonfiction", "business"], palette: ["#f2b705", "#111111", "#ffffff"], build: bookNonfic },
  { id: "prt-mark", name: "Bookshop bookmark", presetId: "story", tags: ["bookmark", "books", "reading", "bookshop"], palette: ["#1f3a5f", "#e8b64c", "#f3ede0"], build: bookmark },
  { id: "prt-wish", name: "Greetings postcard", presetId: "link", tags: ["postcard", "travel", "beach", "greetings"], palette: ["#2a160c", "#ffe2b3", "#ffffff"], build: postcard },
  { id: "prt-candles", name: "Birthday cake card", presetId: "sq", tags: ["birthday", "card", "cake", "celebration"], palette: ["#f9e8e4", "#a63d61", "#3a1f2b"], build: cardBirthday },
  { id: "prt-bloom", name: "Roses thank-you card", presetId: "a5", tags: ["thank you", "card", "flowers", "gratitude"], palette: ["#fbf4f1", "#9c5662", "#3b2a2a"], build: cardThanks },
  { id: "prt-star", name: "Sparkle congrats card", presetId: "sq", tags: ["congrats", "card", "celebration", "new job"], palette: ["#2a2170", "#ffcc4d", "#ff6b9a"], build: cardCongrats },
  { id: "prt-gentle", name: "Gentle sympathy card", presetId: "flyer", tags: ["sympathy", "condolence", "card", "botanical"], palette: ["#eef1ea", "#3f6b4f", "#1f2d24"], build: cardSympathy },
  { id: "prt-kayak", name: "Kayak tour rack card", presetId: "story", tags: ["rack card", "tour", "travel", "outdoor"], palette: ["#f6f0e3", "#0f3d47", "#b9521a"], build: rackCard },
  { id: "prt-knob", name: "Hotel door hanger", presetId: "story", tags: ["door hanger", "hotel", "do not disturb", "hospitality"], palette: ["#1d2547", "#d4af6a", "#e9e4da"], build: doorHanger },
  { id: "prt-special", name: "Table tent special", presetId: "flyer", tags: ["table tent", "restaurant", "special", "food"], palette: ["#f6f1e4", "#5d6b2f", "#2f3320"], build: tableTent },
  { id: "prt-ring", name: "Cocktail bar coaster", presetId: "sq", tags: ["coaster", "bar", "cocktail", "logo"], palette: ["#2a1d17", "#f3e6d3", "#b8692e"], build: coaster },
  { id: "prt-weird", name: "Die-cut sticker", presetId: "sq", tags: ["sticker", "die cut", "fun", "merch"], palette: ["#dfe9f5", "#d6246e", "#ffd23f"], build: stickerPop },
  { id: "prt-honey", name: "Honey jar label", presetId: "yt", tags: ["label", "honey", "packaging", "product"], palette: ["#f3e1b6", "#a8650c", "#3a2610"], build: jarLabel },
  { id: "prt-tag", name: "Clothing hang tag", presetId: "a5", tags: ["hang tag", "price tag", "retail", "fashion"], palette: ["#e3ddd2", "#23211c", "#9a3b1f"], build: hangTag },
  { id: "prt-punch", name: "Coffee loyalty card", presetId: "bizcard", tags: ["loyalty", "punch card", "coffee", "cafe"], palette: ["#fff8ec", "#b4552d", "#3d2b12"], build: punchCard },
  { id: "prt-gift", name: "Restaurant gift certificate", presetId: "link", tags: ["gift", "certificate", "voucher", "restaurant"], palette: ["#123524", "#d4af37", "#f3ecd9"], build: giftCert },
  { id: "prt-bistro", name: "Bistro dinner menu", presetId: "letter", tags: ["menu", "restaurant", "dinner", "food"], palette: ["#faf6ee", "#b8442c", "#2b211c"], build: bistroMenu },
  { id: "prt-stage", name: "Theatre playbill", presetId: "a4", tags: ["theater", "playbill", "program", "cast"], palette: ["#4a0f1c", "#d9b26a", "#f6ead8"], build: playbill },
  { id: "prt-vows", name: "Gilt wedding invitation", presetId: "flyer", tags: ["invitation", "wedding", "formal", "gold"], palette: ["#fbf8f1", "#94742f", "#2b2620"], build: formalInvite },
  { id: "prt-reply", name: "Wedding RSVP card", presetId: "bizcard", tags: ["rsvp", "reply", "wedding", "card"], palette: ["#fbf8f1", "#94742f", "#2b2620"], build: rsvpCard },
  { id: "prt-jun14", name: "Save the date photo card", presetId: "sq", tags: ["save the date", "wedding", "photo", "announcement"], palette: ["#14100c", "#e9cf9a", "#ffffff"], build: saveDate },
  { id: "prt-mr", name: "Just-married thank-you", presetId: "a5", tags: ["wedding", "thank you", "photos", "card"], palette: ["#fbf5f0", "#9c5662", "#3b2a2a"], build: newlywedThanks },
];
