// E-commerce templates — premium DTC look (tasks/plan-2026-11-05-templates.md).
// Product spotlights, drops, price drops, bundles, shipping, reviews, lookbooks.
// Page-space kit, measured type, real photos (see classic.ts for the patterns).
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Palette, TextOpts } from "./kit/index";
import type { Template } from "./index";

type K = ReturnType<typeof kit>;
type PillOpts = Parameters<K["pill"]>[3];

// ---------- local helpers ----------

/** measured height of a text block, without adding it to the page */
function hOf(k: K, s: string, o: TextOpts): number {
  return kit(k.w, k.h, k.pal, k.pair).text(s, 0, 0, o).h;
}

/** a row of pills centred on cx */
function pillRow(k: K, labels: string[], cx: number, y: number, o: PillOpts, gap: number) {
  const probe = kit(k.w, k.h, k.pal, k.pair);
  const ws = labels.map((l) => probe.pill(l, 0, 0, o).w);
  let x = cx - (ws.reduce((a, b) => a + b, 0) + gap * (labels.length - 1)) / 2;
  return labels.map((l, i) => {
    const r = k.pill(l, x, y, o);
    x += ws[i] + gap;
    return r;
  });
}

/** five rating stars */
function stars(k: K, x: number, y: number, s: number, color: string, gap = s * 0.25) {
  for (let i = 0; i < 5; i++) k.star(x + i * (s + gap), y, s, s, color, 5, 0.45, { name: `star ${i + 1}` });
}

/** a struck-through old price */
function oldPrice(k: K, str: string, x: number, y: number, o: TextOpts) {
  const t = k.text(str, x, y, { name: "old price", ...o });
  k.hr(k.left(t) - o.size * 0.05, k.top(t) + t.h * 0.52, t.w + o.size * 0.1, o.color, Math.max(1, o.size * 0.07), { name: "strike" });
  return t;
}

/** tick inside a filled circle */
function tick(k: K, cx: number, cy: number, r: number, bg: string, fg: string) {
  k.circle(cx, cy, r, bg, { name: "tick disc" });
  const s = r * 2;
  k.path(cx - r, cy - r, s, s, `M${(s * 0.3).toFixed(1)} ${(s * 0.52).toFixed(1)} L${(s * 0.44).toFixed(1)} ${(s * 0.66).toFixed(1)} L${(s * 0.71).toFixed(1)} ${(s * 0.36).toFixed(1)}`, "none", {
    name: "tick", stroke: fg, strokeWidth: Math.max(1, r * 0.2),
  });
}

/** simple line icons built from shapes, drawn in a s × s box centred on cx, cy */
function icon(k: K, kind: "truck" | "return" | "box", cx: number, cy: number, s: number, color: string, cut: string) {
  if (kind === "truck") {
    k.rect(cx - s * 0.5, cy - s * 0.3, s * 0.6, s * 0.44, color, { rx: s * 0.05, name: "truck body" });
    k.rect(cx + s * 0.14, cy - s * 0.12, s * 0.36, s * 0.26, color, { rx: s * 0.07, name: "truck cab" });
    k.circle(cx - s * 0.28, cy + s * 0.2, s * 0.12, color, { stroke: cut, strokeWidth: s * 0.05, name: "wheel" });
    k.circle(cx + s * 0.3, cy + s * 0.2, s * 0.12, color, { stroke: cut, strokeWidth: s * 0.05, name: "wheel" });
  } else if (kind === "box") {
    k.rect(cx - s * 0.42, cy - s * 0.34, s * 0.84, s * 0.68, color, { rx: s * 0.06, name: "parcel" });
    k.rect(cx - s * 0.42, cy - s * 0.12, s * 0.84, s * 0.05, cut, { name: "parcel lid" });
    k.rect(cx - s * 0.07, cy - s * 0.34, s * 0.14, s * 0.27, cut, { name: "parcel tape" });
  } else {
    k.circle(cx, cy, s * 0.36, "none", { stroke: color, strokeWidth: s * 0.11, name: "return ring" });
    k.polygon(cx - s * 0.5, cy - s * 0.2, s * 0.3, s * 0.26, color, 3, { name: "return arrow", rotation: 180 });
  }
}

const pal = (id: string, bg: string, surface: string, ink: string, muted: string, accent: string, accent2: string, onAccent: string, dark = false): Palette =>
  ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

const EMBER = pal("ember", "#0d0b0a", "#1a1614", "#fbf6f1", "#b9aca1", "#ff7a3d", "#ffd0b0", "#140b06", true);
const FLASH = pal("flash", "#c92a1e", "#e0453a", "#ffffff", "#ffe1dc", "#ffe08a", "#2a0b08", "#9e1119", true);
const STONE = pal("stone", "#e7e4de", "#f6f4f0", "#1d1c1a", "#5c5953", "#1d1c1a", "#8f6039", "#f6f4f0");
const ATELIER = pal("atelier", "#f2f0ec", "#ffffff", "#141414", "#5f5c57", "#a8452a", "#d9d4cc", "#ffffff");
const CLAY = pal("clay", "#f4ebe3", "#fffaf6", "#3a2620", "#735e55", "#9a432f", "#ecc7b3", "#ffffff");

// ---------- templates ----------

/* Launch — full-bleed high-top, ember scrim, stacked display name */
function launch(w: number, h: number): VecObject[] {
  const k = kit(w, h, EMBER, "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("sneakers3", 0, 0, w, h, { focusY: 0.4, name: "high-top photo" });
  k.scrim(0, h * 0.36, w, h * 0.64, p.bg, "bottom", 0.97);
  k.scrim(0, 0, w, h * 0.22, p.bg, "top", 0.6);
  k.eyebrow("Studio Run · Drop 07", m, m, { size: u * 2.3, color: p.ink });
  k.pill("Just dropped", w - m, m - u * 1.2, { size: u * 2.2, anchor: "right", bg: p.accent, color: p.onAccent });
  const cta = k.pill("Shop the drop", m, h - m - u * 6.6, { size: u * 2.6, bg: p.ink, color: p.bg });
  k.text("$128", w - m, h - m - u * 6.2, { size: u * 5, font: k.pair.display, weight: 700, color: p.ink, align: "right", name: "price" });
  const body = "Hand-dyed canvas, recycled rubber sole. One colourway, one run of 500 pairs.";
  const bo: TextOpts = { size: u * 2.8, font: k.pair.body, weight: 400, color: p.muted, width: w * 0.6 };
  const by = k.top(cta.box) - u * 5 - hOf(k, body, bo);
  const head = "Sunset\nHigh-Top";
  const ho: TextOpts = { size: u * 12.5, font: k.pair.display, weight: 700, color: p.ink, accent: { word: "Sunset", color: p.accent }, name: "headline" };
  k.text(head, m - u * 0.4, by - u * 2.5 - hOf(k, head, ho), ho);
  k.text(body, m, by, bo);
  return k.build();
}

/* Product card — photo left, serif name, ticked benefits, price + bag */
function descCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  const pw = Math.round(w * 0.45);
  k.photo("beauty1", 0, 0, pw, h, { focusX: 0.55, focusY: 0.5, name: "cream tube photo" });
  k.pill("Vegan · fragrance-free", m * 0.8, m * 0.8, { size: u * 2.8, bg: "#ffffff", color: p.ink });
  const x = pw + u * 9, cw = w - x - m;
  const ey = k.eyebrow("Barrier Repair · 50 ml", x, h * 0.15, { size: u * 3 });
  const hd = k.head("Cloud Cream", x - u * 0.4, k.below(ey, u * 1), { size: u * 16, name: "product name" });
  let y = k.below(hd, u * 3);
  for (const b of ["Ceramides rebuild the skin barrier", "Sinks in fast, never greasy", "Safe for sensitive skin"]) {
    tick(k, x + u * 2, y + u * 2.5, u * 2, p.accent, "#ffffff");
    const t = k.body(b, x + u * 6, y, { size: u * 3.6, color: p.ink, width: cw - u * 6 });
    y = k.below(t, u * 1.8);
  }
  const py = y + u * 5;
  const pr = k.head("$38", x, py, { size: u * 9, name: "price" });
  k.pill("Add to bag", w - m, py + (pr.h - u * 8.2) / 2, { size: u * 3.4, anchor: "right", bg: p.ink, color: "#ffffff", padX: u * 6 });
  return k.build();
}

/* Size guide — sneaker banner, clean conversion table card */
function sizeGuide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "clean");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.3;
  k.photo("sneakers2", m, m, w - m * 2, ph, { shape: "round", rx: u * 3, focusY: 0.56, zoom: 1.25, name: "sneaker photo" });
  k.pill("Runs true to size", w - m - u * 2.5, m + u * 2.5, { size: u * 2.3, anchor: "right", bg: p.ink, color: "#ffffff" });
  const ey = k.eyebrow("Fit guide · Court Low", m, m + ph + u * 5, { size: u * 2.3, color: p.muted });
  const hd = k.head("Find your size", m, k.below(ey, u * 1), { size: u * 8.4, name: "headline" });
  const cols = ["US", "UK", "EU", "CM"];
  const rows = [["7", "6", "40", "25"], ["8", "7", "41", "26"], ["9", "8", "42.5", "27"], ["10", "9", "44", "28"], ["11", "10", "45", "29"]];
  const ty = k.below(hd, u * 4), rh = u * 7, tw = w - m * 2, cw = tw / cols.length;
  k.rect(m, ty, tw, rh * (rows.length + 1), "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 0.6), name: "table card" });
  k.rect(m, ty, tw, rh, p.ink, { rx: u * 2.4, name: "table head" });
  k.rect(m, ty + rh / 2, tw, rh / 2, p.ink, { name: "table head base" });
  cols.forEach((c, i) => k.text(c, m + cw * i, ty + rh / 2 - u * 1.5, { size: u * 2.4, font: k.pair.body, weight: 700, color: "#ffffff", width: cw, align: "center", tracking: 0.12, name: `col ${c}` }));
  rows.forEach((r, ri) => {
    const ry = ty + rh * (ri + 1);
    if (ri % 2 === 1) k.rect(m, ry, tw, rh, "#f2f2ef", { name: `stripe ${ri + 1}` });
    r.forEach((v, ci) => k.text(v, m + cw * ci, ry + rh / 2 - u * 1.95, { size: u * 3.2, font: k.pair.body, weight: ci === 0 ? 800 : 500, color: ci === 0 ? p.ink : p.muted, width: cw, align: "center", name: `cell ${ri + 1}.${ci + 1}` }));
  });
  k.body("Between sizes? Go half a size up — the knit relaxes with wear.", m, ty + rh * (rows.length + 1) + u * 4, { size: u * 2.6, width: w - m * 2 });
  return k.build();
}

/* How-to — blush ritual, circle photo, numbered steps */
function howTo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "editorial");
  const { m, u, pal: p } = k;
  k.bg();
  k.blob(w - m - u * 16, m + u * 20, u * 26, p.accent2, 3, { opacity: 55 });
  const d = u * 36;
  k.photo("beauty3", w - m - d, m + u * 2, d, d, { shape: "circle", focusX: 0.32, focusY: 0.45, zoom: 1.25, name: "serum photo" });
  const ey = k.eyebrow("The 3-step ritual", m, m + u * 4, { size: u * 2.4 });
  const hd = k.head("How to layer your serum", m, k.below(ey, u * 2), { size: u * 7.2, width: w - m * 2 - d - u * 6, name: "headline" });
  let y = Math.max(k.below(hd), m + u * 2 + d) + u * 7;
  const steps: [string, string][] = [
    ["Cleanse", "Massage the gel cleanser into damp skin, then rinse."],
    ["Treat", "Press three drops of Serum No. 5 into dry skin."],
    ["Seal", "Lock it in with a pea-sized dab of barrier cream."],
  ];
  steps.forEach(([t, s], i) => {
    k.circle(m + u * 4, y + u * 4, u * 4, p.accent, { name: `step ${i + 1} disc` });
    k.text(String(i + 1), m, y + u * 1.4, { size: u * 4.2, font: k.pair.display, weight: 600, color: "#ffffff", width: u * 8, align: "center", name: `step ${i + 1} no` });
    const tt = k.head(t, m + u * 12, y, { size: u * 4.4, name: `step ${i + 1}` });
    const st = k.body(s, m + u * 12, k.below(tt, u * 0.6), { size: u * 2.8, width: w - m * 2 - u * 12 });
    y = k.below(st, u * 3.2);
    if (i < steps.length - 1) k.hr(m + u * 12, y, w - m * 2 - u * 12, p.ink, Math.max(1, u * 0.12), { opacity: 18 });
    y += u * 3.2;
  });
  k.hr(m, h - m - u * 5.5, w - m * 2, p.ink, Math.max(1, u * 0.15), { opacity: 30 });
  k.body("Serum No. 5  ·  $42", m, h - m - u * 3.2, { size: u * 2.6, color: p.ink, weight: 600 });
  k.body("maisonclair.com", w - m, h - m - u * 3.2, { size: u * 2.6, color: p.ink, align: "right" });
  return k.build();
}

/* Review — deep teal, gold stars, serif quote, reviewer row */
function reviewHi(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "classic");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#14403f", "#0b2324"));
  k.glow(w * 0.9, h * 0.05, w * 0.55, p.accent, 0.16);
  stars(k, m, m + u * 1, u * 5, p.accent);
  k.body("4.9 average  ·  2,318 reviews", w - m, m + u * 2, { size: u * 2.4, align: "right", color: p.muted });
  const ry = h - m - u * 9;
  const qS = "“Third winter, zero pilling. I just ordered a second one in oat.”";
  const qO: TextOpts = { size: u * 8.4, font: k.pair.display, weight: k.pair.displayWeight, width: w - m * 2, color: p.ink, accent: { word: "zero pilling.", color: p.accent }, name: "quote" };
  const qTop = m + u * 7, qBot = ry - u * 5;
  k.text(qS, m, qTop + (qBot - qTop - hOf(k, qS, qO)) / 2, qO);
  k.hr(m, ry - u * 5, w - m * 2, p.ink, Math.max(1, u * 0.15), { opacity: 25 });
  k.photo("portrait3", m, ry, u * 9, u * 9, { shape: "circle", focusY: 0.3, zoom: 1.4, name: "reviewer photo" });
  const n = k.body("Maya R.", m + u * 12, ry + u * 0.8, { size: u * 2.9, color: p.ink, weight: 700 });
  k.body("Verified buyer · Merino Crew", m + u * 12, k.below(n, u * 0.5), { size: u * 2.4, color: p.muted });
  k.pill("Read reviews", w - m, ry + u * 1.6, { size: u * 2.5, anchor: "right", bg: p.accent, color: p.onAccent });
  return k.build();
}

/* Shipping — sky gradient, headline left, three perk rows with icons */
function shipInfo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "friendly");
  const { m, u, pal: p } = k;
  k.bg(linear(115, "#eef5ff", "#d6e6ff"));
  k.glow(w * 0.08, h * 0.95, h * 0.7, "#ffffff", 0.7);
  const lw = w * 0.38;
  const hdS = "Shipping's on us.";
  const hdO: TextOpts = { size: u * 11.5, font: k.pair.display, weight: 700, color: p.ink, width: lw, accent: { word: "on us.", color: p.accent }, name: "headline" };
  const bdS = "Every order over $50 ships free — and returns are free too.";
  const bdO: TextOpts = { size: u * 3.6, font: k.pair.body, color: p.muted, width: lw };
  const total = u * 3.6 + u * 2 + hOf(k, hdS, hdO) + u * 2.5 + hOf(k, bdS, bdO) + u * 5 + u * 8.5;
  const ey = k.eyebrow("Ships from Portland, OR", m, (h - total) / 2, { size: u * 3 });
  const hd = k.text(hdS, m, k.below(ey, u * 2), hdO);
  const bd = k.text(bdS, m, k.below(hd, u * 2.5), bdO);
  k.pill("Start shopping", m, k.below(bd, u * 5), { size: u * 3.4, bg: p.accent, color: "#ffffff" });
  const x = m + lw + u * 8, rw = w - m - x, rh = u * 24, gap = u * 3.5;
  const perks: ["truck" | "return" | "box", string, string][] = [
    ["truck", "Free shipping over $50", "Tracked, carbon-neutral, 2–4 days"],
    ["return", "Free 30-day returns", "Prepaid label in every box"],
    ["box", "Ships within 24 hours", "Packed by hand in our studio"],
  ];
  let y = (h - (rh * 3 + gap * 2)) / 2;
  for (const [ic, t, s] of perks) {
    k.rect(x, y, rw, rh, "#ffffff", { rx: u * 3, shadow: softShadow(k, 0.6, "#1a3a7a"), name: `${ic} card` });
    k.circle(x + u * 13, y + rh / 2, u * 8, "#e3edff", { name: "icon disc" });
    icon(k, ic, x + u * 13, y + rh / 2, u * 8.5, p.accent, "#e3edff");
    const tt = k.text(t, x + u * 27, y + rh / 2 - u * 5.8, { size: u * 4.4, font: k.pair.display, weight: 700, color: p.ink, name: t });
    k.body(s, x + u * 27, k.below(tt, u * 0.6), { size: u * 3.2 });
    y += rh + gap;
  }
  return k.build();
}

/* Comparison — dark, headline left, lime highlighted column */
function rivalTable(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "tech");
  const { m, u, pal: p } = k;
  k.bg(linear(135, "#15151c", "#0a0a0d"));
  const x0 = w * 0.42, tw = w - m - x0, lc = u * 28, cw = (tw - lc) / 3;
  k.ellipse(x0 + lc - u * 10, h * 0.1, cw + u * 20, h * 0.8, radial(p.accent, 0.14, 0), { name: "glow" });
  const lw = x0 - m - u * 8;
  const ey = k.eyebrow("Aura Buds Pro", m, h * 0.16, { size: u * 3 });
  const hd = k.head("Same price. Different league.", m, k.below(ey, u * 2), { size: u * 8, width: lw, color: p.ink, name: "headline" });
  const bd = k.body("Independent lab tests, March 2026.", m, k.below(hd, u * 2.5), { size: u * 3.4, width: lw });
  k.pill("Compare all specs", m, k.below(bd, u * 5), { size: u * 3.2, bg: "transparent", color: p.accent, stroke: p.accent, strokeWidth: Math.max(1, u * 0.3) });
  const rows: [string, string, string, string][] = [
    ["Battery", "40 h", "30 h", "24 h"], ["Weight", "4.1 g", "5.4 g", "5.8 g"], ["Noise cancel", "42 dB", "35 dB", "30 dB"], ["Warranty", "3 years", "1 year", "1 year"],
  ];
  const hh = u * 10, rh = u * 12, th = hh + rh * rows.length, ty = (h - th) / 2;
  rows.forEach((_, i) => k.hr(x0, ty + hh + rh * (i + 1), tw, "#2a2a33", Math.max(1, u * 0.2), { name: `rule ${i + 1}` }));
  k.rect(x0 + lc, ty - u * 3, cw, th + u * 6, p.accent, { rx: u * 3, name: "aura column", shadow: { color: p.accent, dx: 0, dy: 0, blur: Math.round(u * 5), opacity: 0.3 } });
  ["AURA", "BRAND S", "BRAND B"].forEach((c, i) => k.text(c, x0 + lc + cw * i, ty + hh / 2 - u * 1.8, {
    size: u * 2.9, font: k.pair.body, weight: 700, tracking: 0.1, width: cw, align: "center", color: i === 0 ? p.onAccent : p.muted, name: `col ${i + 1}`,
  }));
  rows.forEach((r, ri) => {
    const ry = ty + hh + rh * ri + rh / 2 - u * 2.3;
    k.text(r[0], x0, ry + u * 0.3, { size: u * 3.3, font: k.pair.body, weight: 400, color: p.muted, name: `feature ${ri + 1}` });
    r.slice(1).forEach((v, ci) => k.text(v, x0 + lc + cw * ci, ry, {
      size: u * 3.7, font: ci === 0 ? k.pair.display : k.pair.body, weight: ci === 0 ? 700 : 400, color: ci === 0 ? p.onAccent : p.ink, width: cw, align: "center", name: `value ${ri + 1}.${ci + 1}`,
    }));
  });
  return k.build();
}

/* Flash sale — red gradient, giant %, countdown tiles */
function flash24(w: number, h: number): VecObject[] {
  const k = kit(w, h, FLASH, "impact");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#d8331f", "#a3121c"));
  k.glow(w * 0.95, h * 0.02, w * 0.5, "#ffb199", 0.35);
  k.circle(w * 0.98, h * 0.98, w * 0.42, "none", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.3), opacity: 22, name: "ring" });
  k.eyebrow("Flash sale · today only", m, m, { size: u * 2.6, color: "#ffffff" });
  const big = k.head("30%", m - u * 1, m + u * 4, { size: u * 34, color: "#ffffff", name: "discount" });
  const off = k.head("OFF EVERYTHING", m, k.below(big, -u * 4.5), { size: u * 9, color: p.accent, tracking: 0.02, name: "off" });
  const ty = k.below(off, u * 6), s = u * 15, gap = u * 5.5;
  [["23", "Hours"], ["59", "Minutes"], ["59", "Seconds"]].forEach(([n, l], i) => {
    const x = m + i * (s + gap);
    k.rect(x, ty, s, s, "#ffffff", { rx: u * 2, shadow: softShadow(k, 0.8, "#4a0006"), name: `${l} tile` });
    k.text(n, x, ty + s / 2 - u * 5.6, { size: u * 9, font: k.pair.display, color: p.onAccent, width: s, align: "center", name: `${l} count` });
    k.text(l, x, ty + s + u * 1.8, { size: u * 2.2, font: k.pair.body, weight: 600, color: "#ffffff", upper: true, tracking: 0.14, width: s, align: "center", name: `${l} label` });
    if (i < 2) k.text(":", x + s, ty + s / 2 - u * 5.6, { size: u * 9, font: k.pair.display, color: "#ffffff", width: gap, align: "center", name: "colon" });
  });
  const cta = k.pill("Shop the sale", m, h - m - u * 6.6, { size: u * 2.7, bg: "#ffffff", color: p.onAccent });
  k.text("Code  MIDNIGHT30", w - m, k.top(cta.box) + (cta.h - u * 3.3) / 2, { size: u * 2.7, font: k.pair.body, weight: 600, color: "#ffffff", align: "right", tracking: 0.06, name: "code" });
  return k.build();
}

/* Bundle — stone, product photo, save badge, strike price */
function bundle(w: number, h: number): VecObject[] {
  const k = kit(w, h, STONE, "luxe");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.54;
  k.photo("beauty2", 0, 0, w, ph, { focusY: 0.62, zoom: 1.05, name: "routine set photo" });
  k.badge(w - m - u * 9.5, m + u * 9.5, u * 9.5, "SAVE\n22%", { size: u * 3.4, bg: p.accent2, color: "#ffffff", font: k.pair.body, weight: 700, shadow: softShadow(k, 0.8) });
  const ey = k.eyebrow("The Evening Routine", m, ph + u * 6, { size: u * 2.3, color: shade(p.accent2, -0.2) });
  const hd = k.head("Three steps,\none ritual.", m, k.below(ey, u * 1.6), { size: u * 7.6, width: w * 0.58, name: "headline" });
  k.body("Gel cleanser, night serum and balm — boxed together.", m, k.below(hd, u * 2), { size: u * 2.6, width: w * 0.5 });
  const op = oldPrice(k, "$126", w - m, ph + u * 9, { size: u * 3.2, font: k.pair.body, weight: 500, color: p.muted, align: "right" });
  const np = k.head("$98", w - m, k.below(op, u * 0.5), { size: u * 10, align: "right", name: "price" });
  k.pill("Shop the set", w - m, k.below(np, u * 2.5), { size: u * 2.5, anchor: "right", bg: p.ink, color: p.bg });
  return k.build();
}

/* Lookbook — sand, Bodoni title, three-photo editorial grid */
function lookbook(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "fashion");
  const { m, u, pal: p } = k;
  k.bg();
  k.eyebrow("FW25 Lookbook", m, m, { size: u * 2.2, color: p.muted });
  k.body("Maison Noor", w - m, m - u * 0.2, { size: u * 2.4, color: p.ink, weight: 600, align: "right" });
  const hd = k.head("The Quiet Collection", m - u * 0.3, m + u * 3.6, { size: u * 7.6, name: "headline", accent: { word: "Quiet", color: p.accent2 } });
  const top = k.below(hd, u * 3.2), gap = u * 1.6;
  const gh = h - m - u * 6.5 - top, lw = (w - m * 2 - gap) * 0.56, rw = w - m * 2 - gap - lw, sh = (gh - gap) / 2;
  k.photo("fashion2", m, top, lw, gh, { focusY: 0.35, name: "look 01" });
  k.photo("fashion1", m + lw + gap, top, rw, sh, { focusY: 0.28, name: "look 02" });
  k.photo("fashion3", m + lw + gap, top + sh + gap, rw, sh, { focusX: 0.62, focusY: 0.3, name: "look 03" });
  const tag = { size: u * 2, bg: "#ffffff", color: p.ink, padX: u * 2, padY: u * 1.1 };
  k.pill("Look 01", m + u * 2, top + gh - u * 6.5, tag);
  k.pill("Look 02", m + lw + gap + u * 2, top + sh - u * 6.5, tag);
  k.pill("Look 03", m + lw + gap + u * 2, top + gh - u * 6.5, tag);
  k.body("Shop the edit", m, h - m - u * 3.2, { size: u * 2.6, color: p.ink, weight: 600 });
  k.body("maisonnoor.com", w - m, h - m - u * 3.2, { size: u * 2.6, color: p.muted, align: "right" });
  return k.build();
}

/* Detail — olive, macro circle with dashed ring, numbered callouts */
function macroDetail(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  const r = u * 27, cx = w - m - r, cy = m + r;
  k.circle(cx, cy, r + u * 2.6, "none", { stroke: p.accent, strokeWidth: Math.max(1, u * 0.3), dash: [u * 1, u * 1.2], name: "ring" });
  k.photo("sneakers4", cx - r, cy - r, r * 2, r * 2, { shape: "circle", zoom: 2.3, focusX: 0.42, focusY: 0.4, name: "mesh macro" });
  const colW = cx - r - m - u * 6;
  k.eyebrow("Detail 02 · Field Runner", m, m, { size: u * 2.3 });
  let y = m + u * 11;
  for (const [n, t, s] of [["01", "Recycled mesh", "Eleven bottles per pair"], ["02", "Bonded toe cap", "No glue, no peeling"], ["03", "Cork footbed", "Moulds to you in a week"]]) {
    const nn = k.head(n, m, y, { size: u * 4, color: p.accent, name: `callout ${n}` });
    const tt = k.body(t, m, k.below(nn, u * 0.4), { size: u * 2.8, color: p.ink, weight: 700, width: colW });
    const ss = k.body(s, m, k.below(tt, u * 0.3), { size: u * 2.4, width: colW });
    y = k.below(ss, u * 4);
  }
  const hd = k.head("Built stitch by stitch.", m, cy + r + u * 8, { size: u * 7.4, width: w - m * 2, name: "headline" });
  k.body("Twelve stitches per inch, hand-finished in Porto. Repaired free, for life.", m, k.below(hd, u * 1.6), { size: u * 2.8, width: w * 0.7 });
  return k.build();
}

/* Unboxing — rose, arch photo, kit contents list */
function unboxing(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  k.circle(w * 0.12, m + u * 30, w * 0.36, p.accent2, { opacity: 22, name: "sun" });
  const aw = w * 0.46, ah = h * 0.5;
  k.photo("beauty4", m, m, aw, ah, { shape: "arch", focusX: 0.4, focusY: 0.35, name: "kit photo" });
  const x = m + aw + u * 5.5, cw = w - m - x;
  const ey = k.eyebrow("What's inside", x, m + u * 14, { size: u * 2.3 });
  const hd = k.head("The Glow Kit", x, k.below(ey, u * 1.4), { size: u * 9.4, width: cw, name: "headline" });
  const bd = k.body("Four full-size essentials for a calmer, brighter routine.", x, k.below(hd, u * 2), { size: u * 2.7, width: cw });
  const pr = k.head("$84", x, k.below(bd, u * 4), { size: u * 6, color: p.accent, name: "price" });
  k.pill("Shop the kit", x, k.below(pr, u * 2), { size: u * 2.5, bg: p.ink, color: "#ffffff" });
  let y = m + ah + u * 8;
  const items: [string, string][] = [["Gentle Gel Cleanser", "150 ml"], ["Niacinamide Serum", "30 ml"], ["Barrier Cream", "50 ml"], ["Bamboo headband", "1 pc"]];
  items.forEach(([n, s], i) => {
    k.head(`0${i + 1}`, m, y, { size: u * 3.6, color: p.accent, name: `item ${i + 1} no` });
    k.body(n, m + u * 9, y + u * 0.6, { size: u * 3, color: p.ink, weight: 600 });
    k.body(s, w - m, y + u * 0.6, { size: u * 2.6, align: "right" });
    y += u * 6.6;
    k.hr(m, y, w - m * 2, p.ink, Math.max(1, u * 0.12), { opacity: 18 });
    y += u * 2.6;
  });
  return k.build();
}

/* Restock — mint text column, full-height dress photo, colour swatches */
function restock(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "elegant");
  const { m, u, pal: p } = k;
  k.bg();
  const px = w * 0.5;
  k.photo("fashion4", px, 0, w - px, h, { focusX: 0.5, focusY: 0.35, name: "slip dress photo" });
  const cw = px - m - u * 5;
  const tag = k.pill("Back in stock", m, m, { size: u * 2.3, bg: p.accent, color: "#ffffff" });
  const hd = k.head("The Slip Dress is back.", m, k.below(tag.box, u * 5), { size: u * 8, width: cw, name: "headline", accent: { word: "back.", color: p.accent } });
  const bd = k.body("Sold out twice this summer. Now restocked in all four colours.", m, k.below(hd, u * 2.5), { size: u * 2.8, width: cw });
  const sy = k.below(bd, u * 6) + u * 3;
  ["#2f6b4a", "#e3d6c3", "#1d1d1d", "#a33a3a"].forEach((c, i) => {
    const cx = m + u * 3 + i * u * 8.5;
    if (i === 0) k.circle(cx, sy, u * 4.1, "none", { stroke: p.ink, strokeWidth: Math.max(1, u * 0.25), name: "selected ring" });
    k.circle(cx, sy, u * 3, c, { name: `swatch ${i + 1}`, stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.3) });
  });
  k.body("Moss · Sand · Ink · Cherry", m, sy + u * 6, { size: u * 2.4, color: p.ink, weight: 600 });
  const cta = k.pill("Notify me", m, h - m - u * 6.4, { size: u * 2.6, bg: p.ink, color: "#ffffff", padX: u * 4 });
  k.head("$165", k.right(cta.box, u * 4), k.top(cta.box) + (cta.h - u * 5.6) / 2, { size: u * 4.6, name: "price" });
  return k.build();
}

/* Gift guide — espresso, gold accent, 2 × 2 product tiles */
function giftGuide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "editorial");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w * 0.5, 0, w * 0.6, p.accent, 0.16);
  const ey = k.eyebrow("The holiday edit", 0, m, { size: u * 2.4, width: w, align: "center" });
  const hd = k.head("Gifts under $100", 0, k.below(ey, u * 1.4), { size: u * 9.6, width: w, align: "center", color: p.ink, accent: { word: "$100", color: p.accent }, name: "headline" });
  const gy = k.below(hd, u * 5), gap = u * 3, tw = (w - m * 2 - gap) / 2, ph = u * 30;
  const items: [string, string, string][] = [
    ["coffee1", "Pour-over set", "$64"], ["flowers3", "Market bouquet", "$58"], ["beauty3", "Night serum", "$42"], ["bakery4", "Rose layer cake", "$72"],
  ];
  items.forEach(([key, n, pr], i) => {
    const x = m + (i % 2) * (tw + gap), y = gy + Math.floor(i / 2) * (ph + u * 10.5);
    k.photo(key, x, y, tw, ph, { shape: "round", rx: u * 2, focusY: key === "bakery4" ? 0.6 : 0.5, name: n });
    k.head(n, x, y + ph + u * 2, { size: u * 3.6, color: p.ink, name: `${n} name` });
    k.text(pr, x + tw, y + ph + u * 2.3, { size: u * 3, font: k.pair.body, weight: 600, color: p.accent, align: "right", name: `${n} price` });
  });
  k.body("Free gift wrap  ·  order by December 18", 0, h - m - u * 2.8, { size: u * 2.6, width: w, align: "center" });
  return k.build();
}

/* Warranty — steel gradient, scalloped seal, centred promise */
function warranty(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "heavy");
  const { m, u, pal: p } = k;
  k.bg(linear(165, "#f4f6fa", "#dde4ef"));
  const cx = w / 2, cy = m + u * 21, R = u * 18;
  k.glow(cx, cy, R * 2, p.accent, 0.12);
  k.star(cx - R * 1.1, cy - R * 1.1, R * 2.2, R * 2.2, p.accent, 24, 0.9, { name: "seal", shadow: softShadow(k, 1.2, "#1b2a5c") });
  k.circle(cx, cy, R * 0.8, "none", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.3), dash: [u * 0.8, u * 0.8], opacity: 70, name: "seal ring" });
  const nO: TextOpts = { size: u * 12, font: k.pair.display, color: "#ffffff", width: R * 2, align: "center", name: "years" };
  const nH = hOf(k, "2", nO);
  const n = k.text("2", cx - R, cy - (nH + u * 2.6) / 2 - u * 0.6, nO);
  k.eyebrow("Year warranty", cx - R, k.below(n, -u * 1.2), { size: u * 2.2, color: "#ffffff", width: R * 2, align: "center" });
  const hd = k.head("Built to last. Backed for two years.", m, cy + R * 1.1 + u * 7, { size: u * 6.4, width: w - m * 2, align: "center", name: "headline", accent: { word: "two years.", color: p.accent } });
  k.body("If it breaks in normal use, we repair or replace it. No receipt, no runaround.", m + u * 8, k.below(hd, u * 2.5), { size: u * 2.8, width: w - m * 2 - u * 16, align: "center", color: shade(p.muted, -0.2) });
  pillRow(k, ["Free repairs", "Free returns", "Real humans"], w / 2, h - m - u * 6, { size: u * 2.4, bg: "#ffffff", color: p.ink, stroke: shade(p.accent, 0.6), strokeWidth: Math.max(1, u * 0.2) }, u * 2);
  return k.build();
}

/* Shop the look — full-bleed bouquet, product hotspots, floating card */
function shopPost(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "friendly");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("flowers2", 0, 0, w, h, { focusY: 0.4, name: "bouquet photo" });
  k.scrim(0, h * 0.55, w, h * 0.45, "#2a1520", "bottom", 0.5);
  const spot = (x: number, y: number, label: string) => {
    k.circle(x, y, u * 3.2, "#ffffff", { opacity: 40, name: "hotspot halo" });
    k.circle(x, y, u * 1.5, "#ffffff", { name: "hotspot", shadow: softShadow(k, 0.5) });
    k.pill(label, x + u * 4.5, y - u * 3.4, { size: u * 2.7, bg: "#ffffff", color: p.ink, shadow: softShadow(k, 0.6) });
  };
  spot(w * 0.36, h * 0.24, "Peony Cloud  ·  $68");
  spot(w * 0.52, h * 0.5, "Linen wrap  ·  $12");
  const ch = u * 21, cy = h - m - ch;
  k.rect(m, cy, w - m * 2, ch, "#ffffff", { rx: u * 3, shadow: softShadow(k, 1.2), name: "product card" });
  const ey = k.eyebrow("Shop the bouquet", m + u * 5, cy + u * 4.5, { size: u * 2.3 });
  k.head("Peony Cloud", m + u * 5, k.below(ey, u * 1), { size: u * 6.4, name: "product name" });
  k.pill("Shop now", w - m - u * 5, cy + (ch - u * 6.6) / 2, { size: u * 2.7, anchor: "right", bg: p.accent, color: "#ffffff" });
  return k.build();
}

/* Low stock — coral, round product photo, stock meter */
function lowStock(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "clean");
  const { m, u, pal: p } = k;
  k.bg();
  const px = w * 0.5;
  k.photo("beauty3", px, m, w - px - m, h - m * 2, { shape: "round", rx: u * 3, focusX: 0.28, focusY: 0.55, zoom: 1.7, name: "serum photo" });
  const cw = px - m - u * 5;
  const ey = k.eyebrow("Low stock alert", m, m + u * 1, { size: u * 2.4, color: shade(p.accent, -0.25) });
  const hd = k.head("Only 3 left.", m, k.below(ey, u * 2), { size: u * 10.5, width: cw, name: "headline", accent: { word: "3", color: p.accent } });
  k.body("Night Renewal Serum sold out in nine days last time. This is the final batch of the year.", m, k.below(hd, u * 2.5), { size: u * 2.8, width: cw });
  const my = h * 0.62;
  k.body("3 of 250 left", m, my, { size: u * 2.4, color: p.ink, weight: 700 });
  k.body("Selling fast", m + cw, my, { size: u * 2.4, align: "right" });
  k.rect(m, my + u * 4.6, cw, u * 1.6, "#f4d5ca", { rx: u * 0.8, name: "stock track" });
  k.rect(m, my + u * 4.6, u * 4, u * 1.6, p.accent, { rx: u * 0.8, name: "stock level" });
  const cta = k.pill("Claim yours", m, h - m - u * 6.6, { size: u * 2.7, bg: p.ink, color: "#ffffff", padX: u * 4 });
  k.head("$42", m + cw, k.top(cta.box) + (cta.h - u * 6.8) / 2, { size: u * 5.6, align: "right", name: "price" });
  return k.build();
}

/* Video cover — dark, sneaker wall, lime play button, Anton title */
function videoThumb(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "impact");
  const { m, u, pal: p } = k;
  k.bg();
  const px = w * 0.42;
  k.photo("sneakers1", px, 0, w - px, h, { focusX: 0.5, focusY: 0.5, name: "sneaker wall photo" });
  k.scrim(px - 1, 0, (w - px) * 0.4, h, p.bg, "left", 1);
  const pcx = px + (w - px) * 0.56, pcy = h / 2, r = u * 9;
  k.circle(pcx, pcy, r * 1.35, "#ffffff", { opacity: 25, name: "play halo" });
  k.circle(pcx, pcy, r, p.accent, { shadow: softShadow(k, 1.4), name: "play button" });
  k.polygon(pcx - r * 0.38, pcy - r * 0.42, r * 0.84, r * 0.84, p.bg, 3, { rotation: 90, name: "play arrow" });
  const tag = k.pill("Lab tested", m, m, { size: u * 2.6, bg: p.accent, color: p.onAccent });
  const hd = k.head("12 runners.\n300 miles.\n1 winner.", m, k.below(tag.box, u * 4), { size: u * 14, width: px - m - u * 2, color: "#ffffff", accent: { word: "1 winner.", color: p.accent }, name: "title" });
  k.body("Our honest review of 2026's best daily trainers.", m, k.below(hd, u * 2.5), { size: u * 3.4, width: px - m - u * 4 });
  k.pill("14:32", w - m, h - m - u * 5, { size: u * 2.6, anchor: "right", bg: "#000000", color: "#ffffff", rx: u * 1, padX: u * 1.6, padY: u * 1 });
  return k.build();
}

/* Shades — cream, serif title, five gradient arches */
function swatches(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  const ey = k.eyebrow("Lip & Cheek Tint", m, m, { size: u * 2.3 });
  const hd = k.head("One tint, five moods.", m, k.below(ey, u * 1.4), { size: u * 9.4, width: w - m * 2, name: "headline", accent: { word: "five moods.", color: p.accent } });
  const shades: [string, string][] = [["Fig", "#7a3b4a"], ["Clay", "#b8644a"], ["Rosewood", "#a8555f"], ["Coral", "#e27b62"], ["Berry", "#8c2f4f"]];
  const gap = u * 2.4, aw = (w - m * 2 - gap * 4) / 5, ay = k.below(hd, u * 5), ah = u * 40;
  shades.forEach(([n, c], i) => {
    const x = m + i * (aw + gap);
    k.arch(x, ay, aw, ah, linear(180, shade(c, 0.25), c), { shadow: softShadow(k, 0.7, c), name: `${n} swatch` });
    k.body(n, x, ay + ah + u * 2.2, { size: u * 2.7, color: p.ink, weight: 700, width: aw, align: "center" });
    k.body(`No. 0${i + 1}`, x, ay + ah + u * 6, { size: u * 2.1, width: aw, align: "center" });
  });
  k.hr(m, h - m - u * 8.5, w - m * 2, p.ink, Math.max(1, u * 0.15), { opacity: 25 });
  k.body("Lip & Cheek Tint  ·  $24", m, h - m - u * 4.4, { size: u * 2.7, color: p.ink, weight: 600 });
  k.pill("Find your shade", w - m, h - m - u * 5.6, { size: u * 2.4, anchor: "right", bg: p.ink, color: "#ffffff" });
  return k.build();
}

/* Best seller — bakery photo, navy starburst, cream band */
function bestSeller(w: number, h: number): VecObject[] {
  const k = kit(w, h, "tangerine", "vintage");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.68;
  k.photo("bakery2", 0, 0, w, ph, { focusX: 0.55, focusY: 0.55, name: "loaf photo" });
  const R = u * 11, bx = m + R, by = m + R;
  k.star(bx - R, by - R, R * 2, R * 2, p.accent2, 18, 0.84, { name: "burst", shadow: softShadow(k, 0.8) });
  const tO: TextOpts = { size: u * 5.2, font: k.pair.display, color: "#ffffff", width: R * 2, align: "center", name: "no 1" };
  const t = k.text("No.1", bx - R, by - (hOf(k, "No.1", tO) + u * 2.8) / 2 - u * 0.4, tO);
  k.text("Best seller", bx - R, k.below(t, -u * 0.4), { size: u * 2.1, font: k.pair.body, weight: 600, color: "#ffffff", width: R * 2, align: "center", name: "best seller" });
  const ey = k.eyebrow("12,000 loaves sold", m, ph + u * 5.5, { size: u * 2.3, color: shade(p.accent, -0.22) });
  const hd = k.head("Brown Butter Loaf", m, k.below(ey, u * 1.4), { size: u * 7, width: w - m * 2 - u * 16, name: "headline" });
  k.body("Baked every morning, shipped the same day.", m, k.below(hd, u * 1.4), { size: u * 2.7, width: w - m * 2 - u * 18 });
  k.head("$14", w - m, k.top(hd), { size: u * 7, align: "right", color: p.accent, name: "price" });
  return k.build();
}

/* Organic — sage, blob-framed moss photo, three ticked proofs */
function ecoHi(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "editorial");
  const { m, u, pal: p } = k;
  k.bg();
  const r = u * 22, cx = w - m - u * 17, cy = m + u * 24;
  k.blob(cx + u * 2, cy + u * 1.5, r * 1.06, p.accent2, 11, { opacity: 70 });
  k.photo("nature2", cx - r, cy - r, r * 2, r * 2, { shape: "blob", name: "moss photo" });
  const ey = k.eyebrow("Certified organic", m, m + u * 2, { size: u * 2.4 });
  const hd = k.head("100% organic. 0% compromise.", m, k.below(ey, u * 2), { size: u * 6.8, width: u * 44, name: "headline", accent: { word: "0% compromise.", color: p.accent } });
  k.body("Better for your skin, the soil and the people who grow it.", m, k.below(hd, u * 2.5), { size: u * 2.7, width: u * 40 });
  const py = cy + r + u * 12;
  k.hr(m, py, w - m * 2, p.ink, Math.max(1, u * 0.15), { opacity: 20 });
  const colW = (w - m * 2 - u * 4) / 3;
  [["GOTS cotton", "Certified from seed"], ["Plastic-free", "Mailers and tags"], ["Carbon neutral", "Every delivery"]].forEach(([t, s], i) => {
    const x = m + i * (colW + u * 2);
    tick(k, x + u * 2.4, py + u * 6.4, u * 2.4, p.accent, "#ffffff");
    const tt = k.body(t, x + u * 6.8, py + u * 4, { size: u * 2.7, color: p.ink, weight: 700 });
    k.body(s, x + u * 6.8, k.below(tt, u * 0.4), { size: u * 2.3 });
  });
  k.pill("Shop organic", m, h - m - u * 6.4, { size: u * 2.6, bg: p.accent, color: "#ffffff" });
  return k.build();
}

/* FAQ — lavender, Syne headline, four question cards */
function faq(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w, 0, w * 0.6, p.accent2, 0.35);
  const ey = k.eyebrow("Help centre · Lumen Home", m, m, { size: u * 2.3 });
  const hd = k.head("Questions, answered.", m, k.below(ey, u * 1.6), { size: u * 8.6, width: w - m * 2, name: "headline", accent: { word: "answered.", color: p.accent } });
  const qa: [string, string][] = [
    ["How long does shipping take?", "2–4 business days, tracked from our Portland studio."],
    ["Can I return it?", "Yes — 30 days, prepaid label in the box."],
    ["Is the linen machine-washable?", "Cold, gentle cycle. It softens every wash."],
    ["Do you ship internationally?", "To 38 countries, duties included at checkout."],
  ];
  let y = k.below(hd, u * 5);
  const pad = u * 3.6, cw = w - m * 2, tx = m + pad + u * 8, tw = cw - pad * 2 - u * 8 - u * 7;
  qa.forEach(([q, a], i) => {
    const qO: TextOpts = { size: u * 3.1, font: k.pair.body, weight: 700, color: p.ink, width: tw };
    const aO: TextOpts = { size: u * 2.6, font: k.pair.body, weight: 400, color: p.muted, width: tw };
    const ch = pad * 2 + hOf(k, q, qO) + u * 1 + hOf(k, a, aO);
    k.rect(m, y, cw, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 0.5, "#2a1d7a"), name: `card ${i + 1}` });
    k.text(`0${i + 1}`, m + pad, y + pad, { size: u * 3.1, font: k.pair.display, weight: 700, color: p.accent, name: `no ${i + 1}` });
    const qt = k.text(q, tx, y + pad, qO);
    k.text(a, tx, k.below(qt, u * 1), aO);
    k.circle(m + cw - pad - u * 2.6, y + pad + u * 2.2, u * 2.6, "#efeaff", { name: "plus disc" });
    k.text("+", m + cw - pad - u * 5.2, y + pad - u * 0.2, { size: u * 3.6, font: k.pair.body, weight: 400, color: p.accent, width: u * 5.2, align: "center", name: "plus" });
    y += ch + u * 2.2;
  });
  k.body("Still stuck? hello@lumenhome.co — we reply within a day.", 0, h - m - u * 2.8, { size: u * 2.5, width: w, align: "center" });
  return k.build();
}

/* Loyalty — royal gradient, member card, points meter */
function loyaltyPts(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "tech");
  const { m, u, pal: p } = k;
  k.bg(linear(155, "#261f5e", "#100c2c"));
  k.glow(w * 0.92, h * 0.12, w * 0.45, p.accent2, 0.3);
  k.glow(w * 0.05, h * 0.98, w * 0.45, p.accent, 0.16);
  const ey = k.eyebrow("Petal Club rewards", m, m, { size: u * 2.4 });
  const hd = k.head("Earn as you shop.", m, k.below(ey, u * 1.8), { size: u * 7.4, width: w - m * 2, name: "headline" });
  const cy = k.below(hd, u * 6), ch = u * 32, ink = "#1a1240";
  k.rect(m, cy, w - m * 2, ch, linear(120, "#ff9cbc", "#ffd166"), { rx: u * 3.5, shadow: softShadow(k, 1.5, "#000000"), name: "member card" });
  k.text("PETAL CLUB", m + u * 5, cy + u * 5, { size: u * 2.4, font: k.pair.body, weight: 700, color: ink, tracking: 0.2, name: "card brand" });
  k.text("Gold member", w - m - u * 5, cy + u * 5, { size: u * 2.4, font: k.pair.body, weight: 600, color: ink, align: "right", name: "tier" });
  k.text("1,240 pts", m + u * 5, cy + ch / 2 - u * 6, { size: u * 9, font: k.pair.display, weight: 700, color: ink, name: "points" });
  k.text("Maya Rao  ·  member since 2023", m + u * 5, cy + ch - u * 8, { size: u * 2.4, font: k.pair.body, weight: 500, color: ink, name: "member" });
  const my = cy + ch + u * 6;
  k.body("1,240 / 2,000", m, my, { size: u * 2.5, color: p.ink, weight: 600 });
  k.body("$20 off at 2,000", w - m, my, { size: u * 2.5, align: "right", color: p.accent, weight: 600 });
  const tw = w - m * 2;
  k.rect(m, my + u * 5, tw, u * 1.6, "#3a3370", { rx: u * 0.8, name: "meter track" });
  k.rect(m, my + u * 5, tw * 0.62, u * 1.6, linear(90, p.accent2, p.accent), { rx: u * 0.8, name: "meter" });
  k.pill("Join free", m, h - m - u * 6.2, { size: u * 2.5, bg: p.accent, color: p.onAccent });
  k.body("Early access to every drop", w - m, h - m - u * 4.6, { size: u * 2.5, align: "right" });
  return k.build();
}

/* Cart reminder — warm sunset, product card left, nudge copy right */
function cartNudge(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  k.blob(m + w * 0.17, h * 0.55, h * 0.5, p.accent2, 7, { opacity: 30 });
  const cw = w * 0.34, ch = h - m * 2;
  k.rect(m, m, cw, ch, "#ffffff", { rx: u * 4, shadow: softShadow(k, 1.2), name: "item card" });
  const iw = cw - u * 6, ih = ch * 0.66;
  k.photo("sneakers2", m + u * 3, m + u * 3, iw, ih, { shape: "round", rx: u * 2.5, focusY: 0.56, zoom: 1.35, name: "sneaker photo" });
  const nm = k.body("Court Low · Chalk", m + u * 3, m + u * 3 + ih + u * 3, { size: u * 3.8, color: p.ink, weight: 700 });
  k.body("Size 9 · qty 1", m + u * 3, k.below(nm, u * 0.8), { size: u * 3.2 });
  k.text("$140", m + cw - u * 3, k.top(nm), { size: u * 3.8, font: k.pair.body, weight: 700, color: p.ink, align: "right", name: "price" });
  const x = m + cw + u * 9, tw = w - m - x;
  const ey = k.eyebrow("Still thinking it over?", x, h * 0.15, { size: u * 3, color: shade(p.accent, -0.35) });
  const hd = k.head("You left something behind.", x, k.below(ey, u * 1.8), { size: u * 11.5, width: tw, name: "headline", accent: { word: "behind.", color: p.accent } });
  const bd = k.body("We've saved your bag for 24 hours. Check out now and shipping is on us.", x, k.below(hd, u * 2.5), { size: u * 3.6, width: tw });
  k.pill("Return to cart", x, k.below(bd, u * 5), { size: u * 3.4, bg: p.ink, color: "#ffffff" });
  return k.build();
}

/* Giveaway — berry gradient, starburst photo, confetti, entry steps */
function giveaway(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "rounded");
  const { m, u, pal: p } = k;
  k.bg(linear(165, "#5a1846", "#2c0a22"));
  const bits: [number, number, number, string, number][] = [
    [0.1, 0.12, 1.4, p.accent2, 20], [0.86, 0.1, 1.8, p.accent, -15], [0.16, 0.42, 1.2, "#ffffff", 40], [0.9, 0.4, 1.4, p.accent2, 10],
    [0.08, 0.7, 1.6, p.accent, -30], [0.94, 0.66, 1.2, "#ffffff", 25], [0.24, 0.22, 1, p.accent, 60], [0.76, 0.26, 1.1, "#ffffff", -40],
  ];
  bits.forEach(([fx, fy, s, c, rot], i) => k.rect(w * fx, h * fy, u * s * 2.6, u * s, c, { rx: u * s * 0.4, rotation: rot, opacity: 85, name: `confetti ${i + 1}` }));
  const cx = w / 2, cy = m + u * 21, R = u * 21;
  k.star(cx - R, cy - R, R * 2, R * 2, p.accent2, 16, 0.84, { name: "burst" });
  k.photo("flowers3", cx - u * 16, cy - u * 16, u * 32, u * 32, { shape: "circle", stroke: "#ffffff", strokeWidth: u * 0.8, focusY: 0.38, zoom: 1.2, name: "bundle photo" });
  const ey = k.eyebrow("Giveaway · ends Sunday", 0, cy + R + u * 4, { size: u * 2.4, color: p.accent2, width: w, align: "center" });
  const hd = k.head("Win the weekend bundle", m, k.below(ey, u * 1.6), { size: u * 7.2, width: w - m * 2, align: "center", color: p.ink, accent: { word: "weekend", color: p.accent }, name: "headline" });
  k.body("Fresh flowers, a pastry box and a $200 gift card.", m, k.below(hd, u * 1.8), { size: u * 2.8, width: w - m * 2, align: "center" });
  pillRow(k, ["1  Follow", "2  Tag a friend", "3  Share"], w / 2, h - m - u * 5.8, { size: u * 2.4, bg: "#ffffff", color: "#3b0d2e" }, u * 1.8);
  return k.build();
}

/* Pre-order — atelier B&W photo, calendar card, Bodoni name */
function preorder(w: number, h: number): VecObject[] {
  const k = kit(w, h, ATELIER, "fashion");
  const { m, u, pal: p } = k;
  k.bg();
  const pw = w * 0.46;
  k.photo("fashion3", 0, 0, pw, h, { focusX: 0.62, focusY: 0.35, name: "blazer photo" });
  const x = pw + u * 6, cw = w - m - x;
  const cs = u * 18, bandH = u * 5.6;
  k.rect(x, m, cs, cs * 1.1, "#ffffff", { rx: u * 2, shadow: softShadow(k, 0.8), name: "calendar" });
  k.rect(x, m, cs, bandH, p.accent, { rx: u * 2, name: "calendar band" });
  k.rect(x, m + bandH / 2, cs, bandH / 2, p.accent, { name: "calendar band base" });
  k.text("DEC", x, m + bandH / 2 - u * 1.4, { size: u * 2.3, font: k.pair.body, weight: 700, color: "#ffffff", tracking: 0.24, width: cs, align: "center", name: "month" });
  k.text("12", x, m + bandH + u * 1.4, { size: u * 9.4, font: k.pair.display, weight: 600, color: p.ink, width: cs, align: "center", name: "day" });
  const ey = k.eyebrow("Pre-order · run of 200", x, m + cs * 1.1 + u * 6, { size: u * 2.2 });
  const hd = k.head("The Atelier Blazer", x, k.below(ey, u * 1.6), { size: u * 8, width: cw, name: "headline" });
  k.body("Hand-finished in Lisbon from Italian wool. Ships December 12.", x, k.below(hd, u * 2.4), { size: u * 2.7, width: cw });
  const cta = k.pill("Reserve with $50", x, h - m - u * 6.4, { size: u * 2.5, bg: p.ink, color: "#ffffff" });
  k.head("$420", w - m, k.top(cta.box) + (cta.h - u * 6) / 2, { size: u * 5, align: "right", name: "price" });
  return k.build();
}

/* Subscription — full-bleed lattes, cream card, offer badge */
function subBox(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "classic");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("coffee3", 0, 0, w, h, { focusY: 0.35, name: "latte photo" });
  k.badge(w - m - u * 10, m + u * 10, u * 10, "15%\nOFF", { size: u * 4.4, bg: p.accent2, color: p.ink, shadow: softShadow(k, 1) });
  const cx = m, cw = w * 0.64, pad = u * 5.5;
  const hS = "Fresh beans, every month.", bS = "Pause or skip anytime, and keep 15% off for life.";
  const hO: TextOpts = { size: u * 6.8, font: k.pair.display, weight: k.pair.displayWeight, color: p.ink, width: cw - pad * 2, name: "headline" };
  const bO: TextOpts = { size: u * 2.8, font: k.pair.body, weight: k.pair.bodyWeight, color: p.muted, width: cw - pad * 2 };
  const ch = pad * 2 + u * 2.8 + u * 1.6 + hOf(k, hS, hO) + u * 2 + hOf(k, bS, bO) + u * 4.5 + u * 6.4, cyy = h - m - ch;
  k.rect(cx, cyy, cw, ch, p.surface, { rx: u * 3, shadow: softShadow(k, 1.6), name: "offer card" });
  const ey = k.eyebrow("Subscribe & save", cx + pad, cyy + pad, { size: u * 2.3 });
  const hd = k.text(hS, cx + pad, k.below(ey, u * 1.6), hO);
  const bd = k.text(bS, cx + pad, k.below(hd, u * 2), bO);
  k.pill("Start for $18/mo", cx + pad, k.below(bd, u * 4.5), { size: u * 2.7, bg: p.accent, color: "#ffffff" });
  return k.build();
}

/* Ingredients — clay, arch rose photo, numbered ingredient rows */
function ingredients(w: number, h: number): VecObject[] {
  const k = kit(w, h, CLAY, "elegant");
  const { m, u, pal: p } = k;
  k.bg();
  const aw = u * 38, ah = u * 50;
  k.photo("flowers1", w - m - aw, m, aw, ah, { shape: "arch", focusY: 0.45, name: "rose photo" });
  const cw = w - m * 2 - aw - u * 5;
  const ey = k.eyebrow("Rose & Oat Body Oil", m, m + u * 2, { size: u * 2.3 });
  const hd = k.head("Four things. Nothing to google.", m, k.below(ey, u * 2), { size: u * 6.6, width: cw, name: "headline", accent: { word: "Nothing to google.", color: p.accent } });
  k.body("Cold-pressed in small batches. Vegan, cruelty-free, 98% natural origin.", m, k.below(hd, u * 2.5), { size: u * 2.6, width: cw });
  let y = m + ah + u * 5;
  const items: [string, string][] = [
    ["Rosehip oil", "Brightens and evens tone"], ["Colloidal oat", "Calms dry, itchy skin"], ["Jojoba", "Balances without clogging"], ["Vitamin E", "Protects the moisture barrier"],
  ];
  items.forEach(([n, s], i) => {
    k.circle(m + u * 3.6, y + u * 3.8, u * 3.6, p.accent2, { name: `no ${i + 1} disc` });
    k.text(String(i + 1), m, y + u * 1.6, { size: u * 3.2, font: k.pair.display, weight: 700, color: p.ink, width: u * 7.2, align: "center", name: `no ${i + 1}` });
    const t = k.body(n, m + u * 11, y + u * 0.4, { size: u * 3.1, color: p.ink, weight: 600 });
    k.body(s, m + u * 11, k.below(t, u * 0.4), { size: u * 2.5 });
    y += u * 9.2;
    if (i < items.length - 1) k.hr(m + u * 11, y, w - m * 2 - u * 11, p.ink, Math.max(1, u * 0.12), { opacity: 15 });
    y += u * 2;
  });
  const cta = k.pill("Shop the oil", w - m, h - m - u * 6.2, { size: u * 2.5, anchor: "right", bg: p.ink, color: "#ffffff" });
  k.body("$36  ·  100 ml", m, k.top(cta.box) + (cta.h - u * 3.6) / 2, { size: u * 2.8, color: p.ink, weight: 600 });
  return k.build();
}

/* Packaging — olive, kraft mailer drawn from shapes, three stats */
function ecoPack(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "friendly");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#f5f1e4", "#e9e3cd"));
  const bw = u * 52, bh = u * 32, bx = w / 2 - bw / 2, by = h * 0.25, fh = u * 8;
  k.circle(w / 2, by + bh * 0.35, u * 38, p.surface, { name: "halo" });
  k.path(bx, by - fh, bw, fh, `M0 ${fh} L${u * 5} 0 L${bw - u * 5} 0 L${bw} ${fh} Z`, "#a87c50", { name: "box lid" });
  k.rect(bx, by, bw, bh, linear(180, "#cfa274", "#c08f60"), { rx: u * 1.2, shadow: softShadow(k, 1.2, "#5a3d1e"), name: "mailer box" });
  k.rect(bx + bw / 2 - u * 3, by, u * 6, bh, "#e3c398", { name: "paper tape" });
  k.rect(bx + u * 5, by + bh - u * 13, u * 15, u * 8.5, "#fffdf6", { rx: u * 0.8, name: "label" });
  [0, 1, 2].forEach((i) => k.hr(bx + u * 7, by + bh - u * (10.5 - i * 1.8), u * (i === 2 ? 6 : 11), "#a89572", u * 0.5, { name: "label line" }));
  const leaf = (x: number, y: number, s: number, rot: number, c: string) =>
    k.path(x, y, s, s, `M0 ${s} C0 ${(s * 0.35).toFixed(1)} ${(s * 0.35).toFixed(1)} 0 ${s} 0 C${s} ${(s * 0.65).toFixed(1)} ${(s * 0.65).toFixed(1)} ${s} 0 ${s} Z`, c, { rotation: rot, name: "leaf" });
  leaf(bx - u * 13, by + bh - u * 15, u * 12, -12, p.accent);
  leaf(bx - u * 7, by + bh - u * 8, u * 8, 35, shade(p.accent, 0.25));
  k.badge(bx + bw - u * 2, by - u * 4, u * 8.5, "100%\nrecyclable", { size: u * 2.2, bg: p.accent, color: "#ffffff", font: k.pair.body, weight: 700, shadow: softShadow(k, 0.8) });
  const ey = k.eyebrow("Our packaging promise", 0, by + bh + u * 9, { size: u * 2.3, width: w, align: "center" });
  const hd = k.head("Ships plastic-free.", 0, k.below(ey, u * 1.4), { size: u * 8.6, width: w, align: "center", name: "headline" });
  k.body("Every order arrives in a recycled mailer you can toss in the paper bin.", m + u * 8, k.below(hd, u * 1.8), { size: u * 2.8, width: w - m * 2 - u * 16, align: "center" });
  const sy = h - m - u * 12, colW = (w - m * 2) / 3;
  [["0 g", "plastic per order"], ["100%", "recycled mailer"], ["1 tree", "planted per order"]].forEach(([n, l], i) => {
    const x = m + i * colW;
    const nn = k.head(n, x, sy, { size: u * 5.6, width: colW, align: "center", color: p.accent, name: `stat ${i + 1}` });
    k.body(l, x, k.below(nn, u * 0.4), { size: u * 2.4, width: colW, align: "center", color: shade(p.muted, -0.2) });
    if (i > 0) k.rect(x, sy + u * 1, Math.max(1, u * 0.15), u * 9, p.ink, { opacity: 20, name: "divider" });
  });
  return k.build();
}

/* Community grid — noir, Bebas header, 3 × 2 photo mosaic with stat tile */
function photoGrid(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "condensed");
  const { m, u, pal: p } = k;
  k.bg();
  const ey = k.eyebrow("From our community", m, m, { size: u * 2.3 });
  k.body("@luigis.slice", w - m, m - u * 0.2, { size: u * 2.5, align: "right", color: p.muted });
  const hd = k.head("Your slices, our feed", m, k.below(ey, u * 1.2), { size: u * 10, color: p.ink, name: "headline" });
  const top = k.below(hd, u * 3), gap = u * 1.3, bottom = h - m - u * 6.5;
  const tw = (w - m * 2 - gap * 2) / 3, th = (bottom - top - gap) / 2;
  const tiles = ["pizza1", "pizza3", "", "pizza4", "bakery3", "pizza2"];
  tiles.forEach((key, i) => {
    const x = m + (i % 3) * (tw + gap), y = top + Math.floor(i / 3) * (th + gap);
    if (key) {
      k.photo(key, x, y, tw, th, { shape: "round", rx: u * 1.5, name: `fan photo ${i + 1}` });
      return;
    }
    k.rect(x, y, tw, th, p.accent, { rx: u * 1.5, name: "stat tile" });
    const n = k.head("12K", x, y + th / 2 - u * 8.5, { size: u * 11, width: tw, align: "center", color: "#111111", name: "stat" });
    k.body("tagged photos", x, k.below(n, -u * 0.6), { size: u * 2.4, width: tw, align: "center", color: "#111111", weight: 600 });
  });
  k.body("Tag #SlicePlease to get featured", m, h - m - u * 3.2, { size: u * 2.6, color: p.ink, weight: 600 });
  k.body("Order online", w - m, h - m - u * 3.2, { size: u * 2.6, color: p.ink, weight: 600, align: "right" });
  return k.build();
}

export const ECOMMERCE_TEMPLATES: Template[] = [
  { id: "eco-launch", name: "Sneaker drop launch", presetId: "sq", tags: ["launch", "new arrival", "drop", "sneakers", "product"], palette: ["#0d0b0a", "#ff7a3d", "#fbf6f1"], build: launch },
  { id: "eco-desc", name: "Product benefits card", presetId: "link", tags: ["product", "description", "benefits", "price", "skincare"], palette: ["#eef1ea", "#3f6b4f", "#1f2d24"], build: descCard },
  { id: "eco-size", name: "Sneaker size guide", presetId: "portrait", tags: ["size", "chart", "fit", "table", "shoes"], palette: ["#f4f4f2", "#111111", "#ffffff"], build: sizeGuide },
  { id: "eco-howto", name: "Skincare how-to steps", presetId: "portrait", tags: ["how to", "steps", "routine", "beauty"], palette: ["#f9e8e4", "#a63d61", "#3a1f2b"], build: howTo },
  { id: "eco-review", name: "Five-star review", presetId: "sq", tags: ["review", "stars", "testimonial", "quote"], palette: ["#14403f", "#f2b880", "#f1ece2"], build: reviewHi },
  { id: "eco-ship", name: "Free shipping perks", presetId: "link", tags: ["shipping", "returns", "free shipping", "banner"], palette: ["#eaf4ff", "#2459c4", "#10243e"], build: shipInfo },
  { id: "eco-rivals", name: "Us vs them table", presetId: "link", tags: ["comparison", "table", "vs", "specs"], palette: ["#0b0b0f", "#c6ff3d", "#ffffff"], build: rivalTable },
  { id: "eco-flash", name: "Flash sale countdown", presetId: "sq", tags: ["flash sale", "price drop", "countdown", "discount"], palette: ["#d8331f", "#ffe08a", "#ffffff"], build: flash24 },
  { id: "eco-bundle", name: "Routine bundle offer", presetId: "sq", tags: ["bundle", "set", "save", "skincare"], palette: ["#e7e4de", "#8f6039", "#1d1c1a"], build: bundle },
  { id: "eco-lookbook", name: "Editorial lookbook", presetId: "sq", tags: ["lookbook", "collection", "fashion", "shop the look"], palette: ["#ece4d6", "#a84f2a", "#1d1d1b"], build: lookbook },
  { id: "eco-macro", name: "Craft detail close-up", presetId: "sq", tags: ["detail", "quality", "macro", "materials"], palette: ["#f3efe2", "#5d6b2f", "#2f3320"], build: macroDetail },
  { id: "eco-unbox", name: "What's in the kit", presetId: "portrait", tags: ["unboxing", "contents", "kit", "beauty"], palette: ["#fbf4f1", "#9c5662", "#3b2a2a"], build: unboxing },
  { id: "eco-restock", name: "Back in stock", presetId: "sq", tags: ["restock", "notify", "colours", "fashion"], palette: ["#e9f8f1", "#0f7f57", "#12352a"], build: restock },
  { id: "eco-gifts", name: "Holiday gift guide", presetId: "portrait", tags: ["gifts", "gift guide", "holiday", "grid"], palette: ["#2a1d17", "#d9a066", "#f6eadb"], build: giftGuide },
  { id: "eco-warranty", name: "Two-year warranty", presetId: "sq", tags: ["warranty", "guarantee", "trust", "seal"], palette: ["#f1f4f8", "#2f4a94", "#172133"], build: warranty },
  { id: "eco-shop", name: "Shoppable photo post", presetId: "sq", tags: ["shop the look", "product tags", "flowers", "post"], palette: ["#f9e8e4", "#a63d61", "#ffffff"], build: shopPost },
  { id: "eco-low", name: "Low stock alert", presetId: "sq", tags: ["urgency", "low stock", "scarcity", "beauty"], palette: ["#fdf1ec", "#e4533c", "#12343b"], build: lowStock },
  { id: "eco-video", name: "Product review video cover", presetId: "yt", tags: ["video", "thumbnail", "review", "sneakers"], palette: ["#0b0b0f", "#c6ff3d", "#ffffff"], build: videoThumb },
  { id: "eco-swatches", name: "Shade range", presetId: "sq", tags: ["colours", "shades", "variants", "swatches"], palette: ["#f6efe6", "#b8442c", "#2b211c"], build: swatches },
  { id: "eco-best", name: "Best seller spotlight", presetId: "sq", tags: ["best seller", "bakery", "spotlight", "product"], palette: ["#fff7ee", "#c75a00", "#1e3a5f"], build: bestSeller },
  { id: "eco-eco", name: "Organic promise", presetId: "sq", tags: ["eco", "organic", "sustainable", "values"], palette: ["#eef1ea", "#3f6b4f", "#c9a96e"], build: ecoHi },
  { id: "eco-faq", name: "Shop FAQ", presetId: "portrait", tags: ["faq", "questions", "help", "support"], palette: ["#efeaff", "#5b3df5", "#241b4b"], build: faq },
  { id: "eco-points", name: "Rewards points card", presetId: "sq", tags: ["loyalty", "points", "rewards", "membership"], palette: ["#261f5e", "#ffcc4d", "#ff6b9a"], build: loyaltyPts },
  { id: "eco-cart", name: "Abandoned cart nudge", presetId: "link", tags: ["cart", "abandoned", "email", "reminder"], palette: ["#fff4e8", "#e5482a", "#241a33"], build: cartNudge },
  { id: "eco-win", name: "Bundle giveaway", presetId: "sq", tags: ["giveaway", "contest", "win", "flowers"], palette: ["#5a1846", "#ffd36e", "#ff7aa8"], build: giveaway },
  { id: "eco-pre", name: "Pre-order launch date", presetId: "sq", tags: ["pre-order", "launch", "calendar", "fashion"], palette: ["#f2f0ec", "#a8452a", "#141414"], build: preorder },
  { id: "eco-sub", name: "Coffee subscription", presetId: "sq", tags: ["subscription", "coffee", "save", "monthly"], palette: ["#f6efe6", "#b8442c", "#e9b44c"], build: subBox },
  { id: "eco-inside", name: "Ingredient list", presetId: "portrait", tags: ["ingredients", "clean beauty", "natural", "list"], palette: ["#f4ebe3", "#9a432f", "#3a2620"], build: ingredients },
  { id: "eco-pack", name: "Plastic-free packaging", presetId: "portrait", tags: ["packaging", "sustainable", "recyclable", "shipping"], palette: ["#f3efe2", "#5d6b2f", "#2f3320"], build: ecoPack },
  { id: "eco-grid", name: "Community photo grid", presetId: "sq", tags: ["ugc", "community", "grid", "pizza"], palette: ["#111111", "#e63946", "#f5f2ec"], build: photoGrid },
];
