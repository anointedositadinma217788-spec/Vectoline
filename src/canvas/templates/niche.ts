// Niche — local small-business templates (restaurants, real estate, clinics,
// law firms, trades, salons, gyms & yoga, travel, pet care, weddings).
// Built on the template kit (tasks/plan-2026-11-05-templates.md): page-space
// coordinates, measured type, curated photos.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Kit, Palette, ShapeOpts, TextOpts } from "./kit/index";
import type { Template } from "./index";

// ---------- local helpers ----------

const pal = (
  id: string, bg: string, surface: string, ink: string, muted: string,
  accent: string, accent2: string, onAccent: string, dark = false,
): Palette => ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

/** hairline that scales with the page */
const hair = (k: Kit, f = 1) => Math.max(1, k.u * 0.18 * f);

/** move a built object so its bottom edge sits at page-space y */
function setBottom(k: Kit, o: VecObject, y: number): VecObject {
  o.y = Math.round(y - o.h - k.h / 2);
  return o;
}

/** measure a text block without adding it to the page */
const measure = (k: Kit, s: string, o: TextOpts) => kit(k.w, k.h, k.pal, k.pair).text(s, 0, 0, o);

/** paw print from ellipses (one group) — s = pad width */
function paw(k: Kit, cx: number, cy: number, s: number, fill: string, o: ShapeOpts = {}) {
  const g = { ...o, groupId: o.groupId ?? `paw${Math.round(cx)}x${Math.round(cy)}` };
  k.ellipse(cx - s * 0.5, cy - s * 0.12, s, s * 0.8, fill, { name: "paw pad", ...g });
  const toe = (dx: number, dy: number, rot: number) =>
    k.ellipse(cx + dx * s - s * 0.17, cy + dy * s - s * 0.21, s * 0.34, s * 0.42, fill, { name: "paw toe", ...g, rotation: rot + (o.rotation ?? 0) });
  toe(-0.56, -0.3, -24);
  toe(-0.2, -0.62, -8);
  toe(0.2, -0.62, 8);
  toe(0.56, -0.3, 24);
}

/** medical plus as one path */
function plus(k: Kit, cx: number, cy: number, s: number, fill: string, o: ShapeOpts = {}) {
  const t = s * 0.34, a = (s - t) / 2, b = a + t;
  const d = `M${a} 0 L${b} 0 L${b} ${a} L${s} ${a} L${s} ${b} L${b} ${b} L${b} ${s} L${a} ${s} L${a} ${b} L0 ${b} L0 ${a} L${a} ${a} Z`;
  return k.path(cx - s / 2, cy - s / 2, s, s, d, fill, { name: "plus", ...o });
}

/** diagonal hazard stripes inside a band */
function hazard(k: Kit, x: number, y: number, w: number, hb: number, fill: string) {
  const sw = hb * 0.85;
  const c = (v: number) => Math.round(Math.max(0, Math.min(w, v)) * 10) / 10;
  let d = "";
  for (let s = 0; s < w + hb; s += sw * 2) {
    d += `M${c(s)} 0 L${c(s + sw)} 0 L${c(s + sw - hb)} ${hb} L${c(s - hb)} ${hb} Z `;
  }
  return k.path(x, y, w, hb, d.trim(), fill, { name: "hazard stripes" });
}

/** round badge whose label is tilted (the disc stays upright so contrast is measurable) */
function tiltBadge(k: Kit, cx: number, cy: number, r: number, label: string, o: { size: number; bg: string; color: string; font: string; weight: number; rotation: number }) {
  const groupId = `badge${Math.round(cx)}x${Math.round(cy)}`;
  k.circle(cx, cy, r, o.bg, { name: "badge", groupId, shadow: softShadow(k) });
  const t = measure(k, label, { size: o.size, font: o.font, weight: o.weight, color: o.color, width: r * 1.6, align: "center" });
  k.text(label, cx - r * 0.8, cy - t.h / 2, { size: o.size, font: o.font, weight: o.weight, color: o.color, width: r * 1.6, align: "center", rotation: o.rotation, groupId, name: label.replace(/\n/g, " ") });
}

/** deterministic barcode */
function barcode(k: Kit, x: number, y: number, w: number, h: number, fill: string) {
  const pattern = [1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 1, 3, 1, 2];
  const total = pattern.reduce((a, b) => a + b, 0) * 1.6;
  const unit = w / total;
  let cx = x;
  const groupId = `bar${Math.round(x)}`;
  pattern.forEach((p, i) => {
    if (i % 2 === 0) k.rect(cx, y, p * unit, h, fill, { name: "bar", groupId });
    cx += p * unit * 1.6;
  });
}

/** leafy sprig: a curved stem with paired leaves */
function sprig(k: Kit, cx: number, y: number, len: number, fill: string, flip = false) {
  const groupId = `sprig${Math.round(cx)}${flip ? "f" : ""}`;
  const dir = flip ? -1 : 1;
  const sw = Math.max(1, k.u * 0.35);
  k.path(cx - len / 2, y, len, len * 0.2, `M0 ${len * 0.15} Q${len / 2} ${-len * 0.05} ${len} ${len * 0.15}`, "transparent", { name: "stem", stroke: fill, strokeWidth: sw, groupId });
  for (let i = 1; i <= 4; i++) {
    const t = i / 5, lx = cx - len / 2 + len * t, ly = y + len * 0.15 - Math.sin(Math.PI * t) * len * 0.1;
    const lw = len * 0.13, lh = len * 0.055;
    k.ellipse(lx - lw / 2, ly - lh * 1.4, lw, lh, fill, { name: "leaf", rotation: -30 * dir, groupId });
    k.ellipse(lx - lw / 2, ly + lh * 0.4, lw, lh, fill, { name: "leaf", rotation: 30 * dir, groupId, opacity: 80 });
  }
}

// ---------- restaurants ----------

/* Tasting menu — dark & gold, plated dish in a ring, centred courses */
function fineDining(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("ardoise", "#12110f", "#1c1a17", "#f2ede0", "#aaa293", "#c9a24b", "#6b5a35", "#12110f", true), "luxe");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#1b1916", "#0d0c0a"));
  k.glow(w / 2, m + u * 14, u * 46, p.accent, 0.14);
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { name: "gold frame", stroke: p.accent, strokeWidth: hair(k), opacity: 70 });
  const r = u * 13;
  k.photo("food2", w / 2 - r, m, r * 2, r * 2, { shape: "circle", name: "signature dish", stroke: p.accent, strokeWidth: u * 0.45 });
  const ey = k.eyebrow("Autumn tasting menu", 0, m + r * 2 + u * 5, { size: u * 2.2, width: w, align: "center" });
  const t = k.head("Maison Ardoise", 0, k.below(ey, u * 1), { size: u * 8.4, width: w, align: "center", name: "restaurant" });
  const courses: [string, string][] = [
    ["Cured sea trout", "fennel  ·  buttermilk  ·  dill"],
    ["Hand-dived scallop", "brown butter  ·  hazelnut"],
    ["Aged duck breast", "blackberry  ·  celeriac"],
    ["Dark chocolate", "sea salt  ·  olive oil"],
  ];
  let y = k.below(t, u * 4.5);
  courses.forEach(([dish, notes], i) => {
    if (i) {
      k.polygon(w / 2 - u * 0.9, y, u * 1.8, u * 1.8, p.accent, 4, { name: "diamond" });
      y += u * 4;
    }
    const d = k.head(dish, 0, y, { size: u * 4.4, width: w, align: "center", name: `course ${i + 1}` });
    const n = k.body(notes, 0, k.below(d, u * 0.4), { size: u * 2.3, width: w, align: "center", name: `notes ${i + 1}` });
    y = k.below(n, u * 3);
  });
  k.eyebrow("Four courses  ·  $145  ·  wine pairing $85", 0, h - m - u * 2.6, { size: u * 2, width: w, align: "center", color: p.muted });
  return k.build();
}

/* Pizza combo — full-bleed pie, huge stacked offer, price badge */
function fastFood(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("rossi", "#1a0f0c", "#2a1a14", "#ffffff", "#f1dccb", "#ffb627", "#e5482a", "#1a0f0c", true), "impact");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("pizza1", 0, 0, w, h, { name: "pepperoni pizza", focusY: 0.35 });
  k.scrim(0, h * 0.3, w, h * 0.7, "#140a07", "bottom", 0.96);
  k.scrim(0, 0, w, h * 0.22, "#140a07", "top", 0.7);
  k.eyebrow("Rossi's Pizzeria", m, m, { size: u * 2.6, color: "#ffffff" });
  k.text("SINCE 1987", w - m, m, { size: u * 2.6, font: k.pair.body, weight: 600, color: p.accent, align: "right", tracking: 0.16 });
  k.badge(w - m - u * 11, h * 0.3, u * 12, "ONLY\n$19.99", { size: u * 4.6, bg: p.accent2, color: "#ffffff", rotation: 10, shadow: softShadow(k, 1.2) });
  const a = k.head("TWO LARGE", m, h * 0.45, { size: u * 13, color: "#ffffff", name: "offer a" });
  const b = k.head("PIZZAS", m - u * 0.4, k.below(a, -u * 4), { size: u * 23, color: p.accent, name: "offer b" });
  k.body("Any toppings  +  garlic knots  +  2L soda", m, k.below(b, -u * 1), { size: u * 3.2, color: "#ffffff", weight: 600 });
  const pl = k.pill("ORDER AT ROSSIS.PIZZA", m, h - m - u * 6.4, { size: u * 2.8, bg: p.accent, color: p.onAccent, tracking: 0.06 });
  k.body("Tue – Thu only", w - m, k.top(pl.box) + u * 1.6, { size: u * 2.6, color: p.muted, align: "right" });
  return k.build();
}

/* Café specials — espresso board, cup in a circle, script + serif title */
function cafeBoard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "classic");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#30221a", "#1d140f"));
  const r = w * 0.29;
  k.circle(w * 0.84, h * 0.2, r + u * 2.2, "transparent", { name: "ring", stroke: p.accent, strokeWidth: hair(k, 1.4), opacity: 55 });
  k.photo("coffee3", w * 0.84 - r, h * 0.2 - r, r * 2, r * 2, { shape: "circle", name: "latte art" });
  k.eyebrow("Fern & Co.  ·  Coffee house", m, m, { size: u * 2.3 });
  const s = k.text("today's", m, h * 0.17, { size: u * 10, font: "Caveat", weight: 700, color: p.accent, name: "script" });
  const t = k.head("Specials", m, k.below(s, -u * 2.5), { size: u * 12, color: p.ink, name: "title" });
  k.body("Brewed slow, baked at dawn.", m, k.below(t, u * 0.5), { size: u * 3, color: p.muted });
  const items: [string, string, string][] = [
    ["Cardamom flat white", "double shot  ·  oat or whole milk", "4.80"],
    ["Maple cold brew", "18-hour steep  ·  maple cream", "5.20"],
    ["Cinnamon knot", "baked every morning at six", "4.50"],
    ["Avocado sourdough", "chili crisp  ·  soft egg", "11.00"],
  ];
  let y = h * 0.5;
  k.hr(m, y, w - m * 2, p.accent, hair(k), { opacity: 45 });
  y += u * 3.4;
  items.forEach(([name, desc, price], i) => {
    const n = k.head(name, m, y, { size: u * 4, name: `item ${i + 1}` });
    k.head(price, w - m, y, { size: u * 4, color: p.accent, align: "right", name: `price ${i + 1}` });
    const d = k.body(desc, m, k.below(n, u * 0.2), { size: u * 2.5, color: p.muted });
    y = k.below(d, u * 2.4);
    if (i < items.length - 1) k.hr(m, y - u * 1.2, w - m * 2, p.ink, hair(k, 0.8), { opacity: 14, dash: [u * 0.6, u * 0.6] });
    y += u * 1.2;
  });
  k.body("Open daily 7 – 4  ·  12 Fern Street  ·  @fernandco", 0, h - m - u * 1.4, { size: u * 2.4, width: w, align: "center", color: p.ink, weight: 600 });
  return k.build();
}

// ---------- real estate ----------

/* Just listed — rounded hero photo, floating spec card */
function listingCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.56;
  k.photo("house3", m, m, w - m * 2, ph, { shape: "round", rx: u * 3, name: "listing photo", focusY: 0.55 });
  k.pill("JUST LISTED", m + u * 3, m + u * 3, { size: u * 2.2, bg: "#ffffff", color: p.accent, tracking: 0.16 });
  const cx = m + u * 5, cy = m + ph - u * 9, cw = w - m * 2 - u * 10, ch = h - m - cy;
  k.rect(cx, cy, cw, ch, p.surface, { name: "spec card", rx: u * 2.4, shadow: softShadow(k, 1.4) });
  const pad = u * 4.5;
  const pr = k.head("$1,249,000", cx + pad, cy + pad - u, { size: u * 8.5, name: "price" });
  k.eyebrow("For sale", cx + cw - pad, cy + pad + u * 2.4, { size: u * 2.1, align: "right" });
  const ad = k.body("28 Willow Creek Lane, Brookhaven", cx + pad, k.below(pr, u * 0.2), { size: u * 3, color: p.muted });
  const ry = k.below(ad, u * 3);
  k.hr(cx + pad, ry, cw - pad * 2, p.ink, hair(k), { opacity: 15 });
  const specs: [string, string][] = [["5", "Bedrooms"], ["4", "Bathrooms"], ["3,850", "Square feet"]];
  const colW = (cw - pad * 2) / 3;
  specs.forEach(([v, l], i) => {
    const x = cx + pad + colW * i;
    if (i) k.rect(x - u * 0.1, ry + u * 3.5, Math.max(1, u * 0.2), u * 8, p.ink, { name: "divider", opacity: 15 });
    const vv = k.head(v, x, ry + u * 2.8, { size: u * 5.2, width: colW, align: "center", color: p.accent, name: l });
    k.eyebrow(l, x, k.below(vv, u * 0.2), { size: u * 1.9, width: colW, align: "center", color: p.muted });
  });
  return k.build();
}

/* Open house — photo with a wave edge, navy & gold details, agent strip */
function agentFlyer(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("harbor", "#1b2f4a", "#24395a", "#ffffff", "#b9c6d8", "#e8c97a", "#c93a2e", "#1b2f4a", true), "elegant");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("house1", 0, 0, w, h * 0.56, { name: "home exterior", focusY: 0.6 });
  k.wave(h * 0.53, u * 2.4, p.bg, { waves: 1 });
  k.pill("OPEN HOUSE", m, m, { size: u * 2.6, bg: p.accent, color: p.onAccent, tracking: 0.2 });
  const t = k.head("Sunday, 1 – 4 PM", m, h * 0.59, { size: u * 8.5, color: "#ffffff", name: "when" });
  const a = k.body("28 Willow Lane, Brookhaven  ·  coffee & pastries on us", m, k.below(t, u * 1), { size: u * 3, color: p.muted, width: w - m * 2 });
  const sy = k.below(a, u * 5);
  const specs: [string, string][] = [["4", "Bedrooms"], ["3", "Bathrooms"], ["$865K", "Offered at"]];
  const colW = (w - m * 2) / 3;
  specs.forEach(([v, l], i) => {
    const x = m + colW * i;
    if (i) k.rect(x - u * 3, sy + u * 1, Math.max(1, u * 0.2), u * 8.5, p.accent, { name: "divider", opacity: 40 });
    const vv = k.head(v, x, sy, { size: u * 6, color: p.accent, name: l });
    k.eyebrow(l, x, k.below(vv, u * 0.3), { size: u * 2, color: p.muted });
  });
  const ay = h - m - u * 10;
  k.hr(m, ay - u * 3.5, w - m * 2, "#ffffff", hair(k), { opacity: 20 });
  k.photo("portrait4", m, ay, u * 10, u * 10, { shape: "circle", name: "agent", stroke: p.accent, strokeWidth: u * 0.35 });
  const n = k.body("Mara Voss", m + u * 14, ay + u * 1.4, { size: u * 3.2, color: "#ffffff", weight: 600 });
  k.body("Hale Estates  ·  (555) 010-4400", m + u * 14, k.below(n, u * 0.4), { size: u * 2.6, color: p.muted });
  return k.build();
}

/* Just sold — split banner, big serif SOLD on pine */
function soldCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("pine", "#123f31", "#1a4d3d", "#ffffff", "#bfd3c9", "#e8b64c", "#f6efe0", "#123f31", true), "vintage");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#16503e", "#0d3227"));
  const pw = w * 0.54;
  k.photo("house4", 0, 0, pw, h, { name: "sold home", focusX: 0.55 });
  k.pill("HALE ESTATES", m, m, { size: u * 2.8, bg: "#ffffff", color: p.bg, tracking: 0.18 });
  k.glow(w, 0, h * 0.8, p.accent, 0.16);
  const x = pw + u * 8, cw = w - x - m;
  const e = k.eyebrow("Just sold  ·  28 Willow Lane", x, m + u * 1, { size: u * 2.8 });
  const s = k.fit("SOLD", x - u * 0.8, k.below(e, u * 0.2), u * 40, { size: u * 30, font: k.pair.display, weight: k.pair.displayWeight, width: cw + u * 0.8, color: "#ffffff", name: "sold" });
  const b = k.body("Above asking in just six days.", x, k.below(s, -u * 0.6), { size: u * 5, color: "#ffffff", width: cw, name: "result" });
  k.hr(x, k.below(b, u * 3.4), u * 10, p.accent, hair(k, 2.4));
  const c = k.body("Thinking of selling? Let's talk.", x, h - m - u * 9.4, { size: u * 3.4, color: p.muted });
  k.body("Mara Voss  ·  (555) 010-4400", x, k.below(c, u * 0.8), { size: u * 3.4, color: p.accent, weight: 600 });
  return k.build();
}

// ---------- clinics ----------

/* Physio clinic — arch photo, stat column, headline with accent word */
function anatomy(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "friendly");
  const { m, u, pal: p } = k;
  k.bg();
  const ax = w * 0.45, aw = w - m - ax, ah = h * 0.55;
  k.blob(ax + aw * 0.5, m + ah * 0.6, aw * 0.62, shade(p.accent, 0.82), 4, { name: "soft blob" });
  k.photo("yoga2", ax, m, aw, ah, { shape: "arch", name: "stretching patient", focusY: 0.45 });
  k.circle(m + u * 3.4, m + u * 3.4, u * 3.4, p.accent, { name: "logo disc" });
  plus(k, m + u * 3.4, m + u * 3.4, u * 3.4, "#ffffff");
  k.body("Northside Physio", m + u * 8.6, m + u * 1.4, { size: u * 2.9, color: p.ink, weight: 700 });
  const st = k.head("98%", m, h * 0.19, { size: u * 11, color: p.accent, name: "stat" });
  const sb = k.body("of patients are back to their sport within eight weeks", m, k.below(st, u * 0.2), { size: u * 2.8, width: ax - m - u * 6 });
  let y = k.below(sb, u * 4.5);
  for (const s of ["Sports injuries", "Back & neck pain", "Post-surgery rehab"]) {
    const t = k.body(s, m + u * 4, y, { size: u * 2.8, color: p.ink, weight: 600 });
    k.circle(m + u * 1, y + t.h / 2, u * 0.9, p.accent2, { name: "bullet" });
    y = k.below(t, u * 1.6);
  }
  const hd = k.head("Move freely again.", m, m + ah + u * 5, { size: u * 9.4, width: w - m * 2, accent: { word: "freely", color: p.accent }, name: "headline" });
  const pl = k.pill("Book a free assessment", m, Math.max(k.below(hd, u * 4), h - m - u * 7.4), { size: u * 3, bg: p.accent, color: p.onAccent });
  k.body("(555) 448-2100", w - m, k.top(pl.box) + u * 1.8, { size: u * 3, color: p.ink, weight: 700, align: "right" });
  return k.build();
}

/* Family clinic brochure — photo hero with headline, three service cards */
function careBrochure(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "clean");
  const { m, u, pal: p } = k;
  k.bg("#ffffff");
  const ph = h * 0.4;
  const px = w * 0.5;
  k.rect(0, 0, w, ph, linear(135, "#2459c4", "#132c66"), { name: "hero panel" });
  k.glow(px * 0.2, ph, ph * 0.9, "#5b8cff", 0.35);
  k.photo("portrait1", px, 0, w - px, ph, { name: "smiling patient", focusY: 0.4 });
  const hd = k.head("Care that knows your name.", m, 0, { size: u * 6.2, color: "#ffffff", width: px - m - u * 4, name: "headline" });
  setBottom(k, hd, ph - u * 5);
  const lr = u * 2.6;
  k.circle(m + lr, m + lr, lr, "#ffffff", { name: "logo disc", shadow: softShadow(k, 0.6) });
  plus(k, m + lr, m + lr, lr * 1.1, p.accent);
  k.text("Brookside Clinic", m + lr * 2 + u * 1.6, m + lr - u * 1.5, { size: u * 2.5, font: k.pair.body, weight: 700, color: "#ffffff", name: "clinic name" });
  const intro = k.body("From newborn check-ups to managing a chronic condition, our doctors see the whole family — usually on the same day you call.", m, ph + u * 5, { size: u * 2.4, width: w - m * 2, color: p.ink });
  const cards: [string, string][] = [
    ["Check-ups", "Annual physicals, screenings and wellness plans for every age."],
    ["Vaccines", "Childhood schedules, travel shots and the yearly flu jab."],
    ["Telehealth", "Video visits for quick questions, refills and results."],
  ];
  const gap = u * 2.4, cw = (w - m * 2 - gap * 2) / 3, cy = k.below(intro, u * 5), ch = u * 27;
  cards.forEach(([t, d], i) => {
    const x = m + (cw + gap) * i;
    k.rect(x, cy, cw, ch, "#f3f8ff", { name: `${t} card`, rx: u * 2, stroke: shade(p.accent, 0.75), strokeWidth: hair(k) });
    k.circle(x + u * 2.5 + u * 3, cy + u * 2.5 + u * 3, u * 3, p.accent, { name: "icon" });
    k.text(String(i + 1), x + u * 5.5, cy + u * 3.3, { size: u * 3, font: k.pair.display, weight: 800, color: "#ffffff", align: "center" });
    const tt = k.head(t, x + u * 2.5, cy + u * 11, { size: u * 2.8, name: t });
    k.body(d, x + u * 2.5, k.below(tt, u * 0.8), { size: u * 1.9, width: cw - u * 5, color: p.muted });
  });
  const hy = cy + ch + u * 6;
  const hl = k.eyebrow("Opening hours", m, hy, { size: u * 2 });
  const hours: [string, string][] = [["Mon – Fri", "8 AM – 7 PM"], ["Saturday", "9 AM – 2 PM"], ["Sunday", "Telehealth only"]];
  let y = k.below(hl, u * 1.6);
  for (const [d, t] of hours) {
    k.body(d, m, y, { size: u * 2.2, color: p.ink, weight: 600 });
    const tt = k.body(t, m + u * 20, y, { size: u * 2.2, color: p.muted });
    y = k.below(tt, u * 0.8);
  }
  const bx = w / 2 + u * 2;
  const bl = k.eyebrow("Book a visit", bx, hy, { size: u * 2 });
  const ph1 = k.head("(555) 302-1188", bx, k.below(bl, u * 1.2), { size: u * 4.4, color: p.ink, name: "phone" });
  k.body("brooksideclinic.com", bx, k.below(ph1, u * 0.4), { size: u * 2.2, color: p.muted });
  const fy = h - u * 9;
  k.rect(0, fy, w, h - fy, linear(90, p.accent, "#1b3f86"), { name: "footer band" });
  k.body("Same-day appointments  ·  Most insurance accepted", 0, fy + u * 3, { size: u * 2.2, width: w, align: "center", color: "#ffffff", weight: 600 });
  return k.build();
}

/* Prescription pad — clean letterhead, Rx mark, ruled writing area */
function rxPad(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "classic");
  const { m, u, pal: p } = k;
  const teal = "#1f7a72";
  k.bg("#ffffff");
  k.rect(0, 0, w, u * 1.4, linear(90, p.accent, teal), { name: "top band" });
  k.ellipse(w * 0.35, h * 0.45, w * 0.9, w * 0.9, radial("#7fa6d9", 0.14, 0), { name: "soft tint" });
  k.circle(m + u * 4.5, m + u * 4.5, u * 4.5, linear(135, p.accent, teal), { name: "logo disc" });
  plus(k, m + u * 4.5, m + u * 4.5, u * 4.2, "#ffffff");
  const n = k.head("Dr. Hannah Lee, MD", m + u * 12, m - u * 0.2, { size: u * 4.8, name: "doctor" });
  k.body("Family medicine  ·  Lic. 55-21907", m + u * 12, k.below(n, u * 0.2), { size: u * 2.3 });
  const c1 = k.body("(555) 302-1188", w - m, m + u * 0.6, { size: u * 2.3, color: p.ink, align: "right", weight: 600 });
  k.body("brooksideclinic.com", w - m, k.below(c1, u * 0.6), { size: u * 2.3, align: "right" });
  let y = m + u * 13;
  k.hr(m, y, w - m * 2, p.ink, hair(k), { opacity: 25 });
  y += u * 4;
  const field = (label: string, x: number, fw: number, fy: number) => {
    k.eyebrow(label, x, fy, { size: u * 1.9, color: p.muted });
    k.hr(x, fy + u * 7, fw, p.ink, hair(k), { opacity: 30 });
  };
  field("Patient name", m, w * 0.52, y);
  field("Date", m + w * 0.58, w - m * 2 - w * 0.58, y);
  y += u * 11;
  field("Address", m, w - m * 2, y);
  y += u * 12;
  const rx = k.head("Rx", m, y, { size: u * 11, color: p.accent, name: "rx" });
  let ly = k.below(rx, u * 2);
  const end = h - m - u * 17;
  while (ly < end) {
    k.hr(m, ly, w - m * 2, p.ink, hair(k), { opacity: 12, name: "writing line" });
    ly += u * 7;
  }
  const sy = h - m - u * 10;
  k.hr(w * 0.52, sy, w - m - w * 0.52, p.ink, hair(k), { opacity: 45 });
  k.eyebrow("Signature", w * 0.52, sy + u * 1.4, { size: u * 1.9, color: p.muted });
  const rf = k.eyebrow("Refills", m, sy - u * 2.6, { size: u * 1.9, color: p.muted });
  ["0", "1", "2", "3"].forEach((r, i) => {
    const x = k.right(rf, u * 3 + i * u * 6);
    k.circle(x + u * 2, sy - u * 1.4, u * 2, "transparent", { stroke: p.accent, strokeWidth: hair(k, 1.2), name: "refill box" });
    k.text(r, x + u * 2, sy - u * 2.8, { size: u * 2, font: k.pair.body, weight: 600, color: p.ink, align: "center" });
  });
  k.body("Brookside Family Clinic  ·  410 Harbor Avenue, Suite 2", 0, h - m - u * 2, { size: u * 2, width: w, align: "center" });
  return k.build();
}

// ---------- legal ----------

/* Law firm letterhead — monogram, gold rule, real letter body, script signature */
function counselLetter(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("counsel", "#fbfaf7", "#ffffff", "#24201b", "#5f574d", "#8d6a2c", "#d8c49a", "#ffffff"), "royal");
  const { m, u, pal: p } = k;
  k.bg();
  k.rect(0, 0, u * 1.3, h, linear(180, "#c09a52", "#7d5c24"), { name: "gold edge" });
  const mg = u * 9;
  k.rect(m, m, mg, mg, "transparent", { name: "monogram box", stroke: p.accent, strokeWidth: hair(k, 1.4) });
  k.text("HR", m + mg / 2, m + mg / 2 - u * 2.6, { size: u * 3.6, font: k.pair.display, weight: 600, color: p.accent, align: "center", name: "monogram" });
  const f = k.head("Hale & Rowan LLP", m + mg + u * 3, m + u * 0.8, { size: u * 3.6, name: "firm" });
  k.eyebrow("Attorneys at law", m + mg + u * 3, k.below(f, u * 0.4), { size: u * 1.9 });
  let cy = m + u * 0.2;
  for (const line of ["200 Court Street, Suite 900", "Boston, MA 02108", "(617) 555-0142"]) {
    const t = k.body(line, w - m, cy, { size: u * 1.9, align: "right" });
    cy = k.below(t, u * 0.3);
  }
  let y = m + mg + u * 4;
  k.hr(m, y, w - m * 2, p.accent, hair(k, 1.2), { opacity: 70 });
  const body = { size: u * 2.2, color: p.ink, width: w - m * 2 };
  const date = k.body("October 30, 2026", m, y + u * 6, body);
  const to = k.body("Ms. Clara Bennett\n14 Juniper Road\nCambridge, MA 02139", m, k.below(date, u * 4), body);
  const re = k.body("Re: Engagement and retainer agreement", m, k.below(to, u * 4), { ...body, weight: 700 });
  const d1 = k.body("Dear Ms. Bennett,", m, k.below(re, u * 4), body);
  const p1 = k.body("Thank you for choosing Hale & Rowan. This letter confirms the scope of our engagement on your estate plan, our hourly rates, and a retainer of $3,500, held in our client trust account and applied to our first invoices.", m, k.below(d1, u * 2.4), body);
  const p1b = k.body("Eleanor Hale will lead the matter, with support from associate James Okoro. You will receive a written update at each stage, and you may reach either of us directly at any time.", m, k.below(p1, u * 2.4), body);
  const p2 = k.body("Please review the enclosed agreement, sign where indicated and return it at your convenience. We look forward to working with you.", m, k.below(p1b, u * 2.4), body);
  const s = k.body("Sincerely,", m, k.below(p2, u * 4), body);
  const sig = k.text("Eleanor Hale", m, k.below(s, u * 0.8), { size: u * 6, font: "Dancing Script", weight: 600, color: p.ink, name: "signature" });
  k.body("Eleanor Hale, Partner", m, k.below(sig, u * 0.2), { ...body, color: p.muted });
  y = h - m - u * 4;
  k.hr(m, y, w - m * 2, p.accent, hair(k), { opacity: 50 });
  k.eyebrow("halerowan.com  ·  Boston  ·  New York", 0, y + u * 1.6, { size: u * 1.9, width: w, align: "center", color: p.muted });
  return k.build();
}

/* Know your rights — navy poster, headline + three numbered cards, hotline */
function rightsPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("rights", "#16213a", "#1f2d4d", "#ffffff", "#b6c0d4", "#f2c14e", "#e4533c", "#16213a", true), "heavy");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#1d2b4a", "#0f1729"));
  k.glow(w * 0.92, h * 0.04, w * 0.6, p.accent, 0.16);
  const e = k.eyebrow("Rowan Legal Aid  ·  Free & confidential", m, m, { size: u * 2.4 });
  const t = k.head("Know your rights.", m, k.below(e, u * 2.4), { size: u * 12.5, color: "#ffffff", width: w - m * 2, accent: { word: "rights.", color: p.accent }, name: "headline" });
  const b = k.body("If you are stopped by police, remember:", m, k.below(t, u * 1.6), { size: u * 3.2, color: p.muted });
  const points = ["You have the right to remain silent.", "You can ask to speak to a lawyer.", "You do not have to consent to a search."];
  let y = k.below(b, u * 4);
  const ch = u * 12.5;
  points.forEach((s, i) => {
    k.rect(m, y, w - m * 2, ch, "#22325a", { name: `point ${i + 1}`, rx: u * 2, shadow: softShadow(k, 0.8) });
    const n = k.head(`0${i + 1}`, m + u * 4, 0, { size: u * 5.4, color: p.accent, name: `n${i + 1}` });
    n.y = Math.round(y + (ch - n.h) / 2 - h / 2);
    const st = measure(k, s, { size: u * 3.4, font: k.pair.body, weight: 600, color: "#ffffff", width: w - m * 2 - u * 20 });
    k.body(s, m + u * 16, y + (ch - st.h) / 2, { size: u * 3.4, color: "#ffffff", weight: 600, width: w - m * 2 - u * 20 });
    y += ch + u * 2.4;
  });
  const pl = k.pill("CALL (555) 014-2200", m, h - m - u * 8.2, { size: u * 3.6, bg: p.accent, color: p.onAccent, font: k.pair.display, weight: 400, tracking: 0.02 });
  k.body("24/7 hotline\nin 12 languages", w - m - u * 30, k.top(pl.box) + u * 0.6, { size: u * 2.6, color: p.muted, align: "right", width: u * 30 });
  return k.build();
}

/* Law firm brochure — dark photo hero, 2×2 practice grid, footer band */
function practiceBrochure(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("law", "#f4f1ea", "#ffffff", "#1d2433", "#565b66", "#8a6d2f", "#d6be86", "#ffffff"), "editorial");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.47;
  k.photo("office4", 0, 0, w, ph, { name: "attorneys meeting", focusY: 0.45 });
  k.scrim(0, 0, w, ph, "#111725", "bottom", 0.92);
  k.scrim(0, 0, w, ph * 0.3, "#111725", "top", 0.6);
  k.eyebrow("Rowan & Pierce  ·  Attorneys", m, m, { size: u * 2.4, color: "#ffffff" });
  const hd = k.head("Counsel you can count on.", m, 0, { size: u * 8.6, color: "#ffffff", width: w * 0.78, name: "headline" });
  setBottom(k, hd, ph - u * 6);
  k.rect(m, ph - u * 3.2, u * 12, u * 0.6, p.accent2, { name: "gold bar" });
  const areas: [string, string][] = [
    ["Family law", "Divorce, custody and support, handled with care."],
    ["Estate planning", "Wills, trusts and powers of attorney."],
    ["Business disputes", "Contracts, partnerships and recovery."],
    ["Real estate", "Closings, leases and title questions."],
  ];
  const gap = u * 6, colW = (w - m * 2 - gap) / 2;
  const fy = h - u * 13;
  const rowH = (fy - (ph + u * 7) - u * 4) / 2;
  areas.forEach(([t, d], i) => {
    const x = m + (colW + gap) * (i % 2), y = ph + u * 7 + rowH * Math.floor(i / 2);
    k.hr(x, y, u * 5, p.accent, hair(k, 2.2));
    const tt = k.head(t, x, y + u * 2.4, { size: u * 4.2, name: t });
    k.body(d, x, k.below(tt, u * 0.8), { size: u * 2.6, width: colW });
  });
  k.rect(0, fy, w, h - fy, p.ink, { name: "footer band" });
  k.body("Free first consultation", m, fy + u * 4.6, { size: u * 2.8, color: "#ffffff", weight: 600 });
  k.body("(555) 019-3300  ·  rowanpierce.law", w - m, fy + u * 4.6, { size: u * 2.8, color: p.accent2, align: "right" });
  return k.build();
}

// ---------- construction ----------

/* Hard hat sign — safety yellow, hazard stripes, warning triangle */
function siteSign(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("site", "#ffcf1f", "#ffe066", "#111111", "#2e2800", "#111111", "#ffffff", "#ffcf1f"), "condensed");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#ffd83f", "#ffc20e"));
  const hb = u * 8;
  k.rect(0, 0, w, hb, "#ffcf1f", { name: "band top" });
  hazard(k, 0, 0, w, hb, "#111111");
  hazard(k, 0, h - hb, w, hb, "#111111");
  const tw = u * 26, th = u * 23, ty = hb + u * 7;
  k.path(w / 2 - tw / 2, ty, tw, th, `M${tw / 2} 0 L${tw} ${th} L0 ${th} Z`, "#111111", { name: "warning triangle", shadow: softShadow(k, 0.6) });
  k.text("!", 0, ty + th * 0.32, { size: u * 13, font: k.pair.display, color: "#ffcf1f", width: w, align: "center", name: "exclamation" });
  const t = k.head("HARD HAT AREA", m, ty + th + u * 4, { size: u * 15.5, width: w - m * 2, align: "center", color: p.ink, tracking: 0.02, name: "headline" });
  k.body("Protective headgear must be worn beyond this point at all times.", m + u * 8, k.below(t, u * 0.6), { size: u * 3.2, width: w - m * 2 - u * 16, align: "center", color: p.ink, weight: 600 });
  k.pill("KESSLER BUILD CO.  ·  SITE 14", w / 2, h - hb - u * 12, { size: u * 2.6, anchor: "center", bg: "#111111", color: "#ffcf1f", tracking: 0.14 });
  return k.build();
}

/* Leasing teaser — interior photo, dark side scrim, serif name */
function siteComing(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("loft", "#14161a", "#1f2228", "#ffffff", "#cfd2d8", "#ff8a4c", "#f2c14e", "#14161a", true), "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("interior1", w * 0.25, 0, w * 0.75, h, { name: "loft interior", focusX: 0.6 });
  k.rect(0, 0, w * 0.25 + 2, h, "#121418", { name: "panel" });
  k.scrim(w * 0.25, 0, w * 0.45, h, "#121418", "left", 1);
  k.eyebrow("Now leasing  ·  Spring 2027", m, m + u * 1, { size: u * 3 });
  const t = k.head("The Foundry Lofts", m, m + u * 7, { size: u * 13.5, width: w * 0.5, color: "#ffffff", name: "headline" });
  const b = k.body("Studios to three-bed lofts in a restored 1920s textile mill. From $2,150 a month.", m, k.below(t, u * 2.4), { size: u * 3.6, width: w * 0.42, color: p.muted });
  k.pill("Join the waitlist  →", m, k.below(b, u * 4.4), { size: u * 3.4, bg: p.accent, color: p.onAccent });
  k.body("foundrylofts.com", w - m, h - m - u * 3, { size: u * 3, color: "#ffffff", weight: 600, align: "right" });
  return k.build();
}

/* Builder card — charcoal + gold block, roof chevron mark */
function builderCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("build", "#1c1a17", "#26231f", "#f4efe6", "#bfb4a3", "#e8b64c", "#ffffff", "#1c1a17", true), "condensed");
  const { u, pal: p } = k;
  k.bg(linear(135, "#2a2622", "#131110"));
  const bw = w * 0.33;
  k.rect(0, 0, bw, h, linear(160, "#f2c661", "#d4951f"), { name: "gold block" });
  const cw = bw * 0.5, ch = cw * 0.7, cx = bw / 2 - cw / 2, cy = h * 0.3;
  k.path(cx, cy, cw, ch, `M0 ${ch * 0.62} L${cw / 2} 0 L${cw} ${ch * 0.62} L${cw} ${ch} L${cw / 2} ${ch * 0.38} L0 ${ch} Z`, "#1c1a17", { name: "roof mark" });
  k.text("KB", 0, cy + ch + u * 2, { size: u * 9, font: k.pair.display, color: "#1c1a17", width: bw, align: "center", tracking: 0.1, name: "initials" });
  const x = bw + u * 7, m = u * 9;
  const n = k.head("KESSLER BUILD CO.", x, m, { size: u * 10, color: p.ink, tracking: 0.04, name: "company" });
  const r = k.eyebrow("General contractor", x, k.below(n, u * 0.4), { size: u * 3.7, color: p.accent });
  k.hr(x, k.below(r, u * 4), u * 10, p.accent, Math.max(1, u * 0.5));
  const c1 = k.body("Dan Kessler  ·  (555) 018-4422", x, h - m - u * 10.5, { size: u * 3.8, color: p.ink });
  k.body("kesslerbuild.com  ·  Lic. #448213", x, k.below(c1, u * 1.4), { size: u * 3.8, color: p.muted });
  return k.build();
}

// ---------- salon & spa ----------

/* Salon price list — Bodoni, arch portrait, two-column price list */
function salonMenu(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "fashion");
  const { m, u, pal: p } = k;
  k.bg();
  const aw = w * 0.4, ah = h * 0.46;
  k.blob(m + aw * 0.95, m + ah * 0.25, aw * 0.42, p.accent2, 7, { name: "blush blob", opacity: 55 });
  k.photo("portrait2", m, m, aw, ah, { shape: "arch", name: "stylist portrait", focusY: 0.3 });
  const x = m + aw + u * 7, cw = w - m - x;
  const e = k.eyebrow("Price list  ·  2026", x, m + u * 10, { size: u * 2.3, color: shade(p.accent, -0.2) });
  const t = k.head("Lumière\nHair Studio", x, k.below(e, u * 1.6), { size: u * 8.4, width: cw, name: "salon" });
  k.body("Cuts, colour and care by appointment, Tuesday to Saturday.", x, k.below(t, u * 2), { size: u * 2.8, width: cw });
  const sections: [string, [string, string][]][] = [
    ["Cut & style", [["Women's cut", "$65"], ["Men's cut", "$40"], ["Blow-dry", "$35"], ["Updo", "$85"]]],
    ["Colour", [["Root touch-up", "$85"], ["Balayage", "$180"], ["Gloss", "$45"], ["Highlights", "$150"]]],
  ];
  const gap = u * 7, colW = (w - m * 2 - gap) / 2, top = m + ah + u * 7;
  sections.forEach(([title, rows], c) => {
    const cx = m + (colW + gap) * c;
    const st = k.eyebrow(title, cx, top, { size: u * 2.3 });
    let y = k.below(st, u * 2.4);
    rows.forEach(([n, pr]) => {
      const nn = k.body(n, cx, y, { size: u * 3, color: p.ink });
      k.head(pr, cx + colW, y - u * 0.2, { size: u * 3.2, align: "right", name: `${n} price` });
      y = k.below(nn, u * 1.4);
      k.hr(cx, y, colW, p.ink, hair(k), { opacity: 14 });
      y += u * 1.8;
    });
  });
  k.body("Book at lumierehair.co  ·  (555) 310-2201", 0, h - m - u * 1.6, { size: u * 2.5, width: w, align: "center", color: p.accent, weight: 600 });
  return k.build();
}

/* Spa gift voucher — sage, arch bouquet, script + large serif word */
function spaVoucher(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("spa", "#e6ece7", "#f6f8f5", "#24382d", "#4f6155", "#4f6e5b", "#c9a96e", "#ffffff"), "luxe");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#edf2ee", "#dde5df"));
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { name: "dashed border", stroke: p.accent, strokeWidth: hair(k, 1.2), dash: [u * 1.2, u * 0.9], opacity: 60 });
  const aw = w * 0.4;
  k.photo("flowers3", m, m, aw, h - m * 2, { shape: "arch", name: "bouquet", focusY: 0.55 });
  const x = m + aw + u * 7, cw = w - m - x;
  const s = k.text("a gift of", x, m + u * 3, { size: u * 6.2, font: "Dancing Script", weight: 600, color: p.accent, name: "script" });
  const t = k.head("Calm", x - u * 0.6, k.below(s, -u * 2.4), { size: u * 17, color: p.ink, name: "title" });
  const b = k.body("A 90-minute signature massage with warm stones and aromatherapy.", x, k.below(t, u * 0.8), { size: u * 2.8, width: cw });
  const v = k.pill("$120 VALUE", x, k.below(b, u * 3.4), { size: u * 2.3, bg: p.accent, color: p.onAccent, tracking: 0.16 });
  let y = k.top(v.box) + v.h + u * 6;
  for (const f of ["For", "From"]) {
    k.eyebrow(f, x, y, { size: u * 2, color: p.muted });
    k.hr(x + u * 10, y + u * 2.6, cw - u * 10, p.ink, hair(k), { opacity: 35 });
    y += u * 7;
  }
  k.eyebrow("Willow & Stone Spa", x, h - m - u * 2, { size: u * 1.9, color: p.muted });
  return k.build();
}

/* Lash promo — dark berry, photo top, huge 50% with pink accent */
function salonPromo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "grotesk");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.6;
  k.photo("portrait3", 0, 0, w, ph, { name: "lash model", focusY: 0.35 });
  k.scrim(0, ph * 0.45, w, ph * 0.55 + 2, p.bg, "bottom", 1);
  k.scrim(0, 0, w, h * 0.16, "#200716", "top", 0.6);
  k.text("LASH BAR", m, m, { size: u * 3.2, font: k.pair.display, weight: 700, color: "#ffffff", tracking: 0.2, name: "brand" });
  tiltBadge(k, w - m - u * 9, m + u * 12, u * 10, "NEW\nCLIENTS", { size: u * 3, bg: p.accent2, color: p.bg, font: k.pair.body, weight: 700, rotation: -10 });
  const t = k.head("50% off", m - u * 0.5, ph - u * 6, { size: u * 21, color: "#ffffff", accent: { word: "off", color: p.accent }, name: "offer" });
  const b = k.body("Classic lash extensions, this week only. Full set in 90 minutes.", m, k.below(t, u * 0.4), { size: u * 3.2, width: w * 0.7, color: p.muted });
  const pl = k.pill("Book now  →", m, Math.max(k.below(b, u * 4), h - m - u * 7.6), { size: u * 3.2, bg: p.accent, color: p.onAccent });
  k.body("@lashbar.co", w - m, k.top(pl.box) + u * 1.9, { size: u * 3, color: "#ffffff", weight: 600, align: "right" });
  return k.build();
}

// ---------- fitness & yoga ----------

/* Gym join poster — full-bleed lifter, condensed stack, lime accent */
function gymPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "condensed");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("fitness4", 0, 0, w, h, { name: "barbell lift", focusY: 0.35 });
  k.scrim(0, h * 0.28, w, h * 0.72, "#0b0b0f", "bottom", 0.97);
  k.scrim(0, 0, w, h * 0.2, "#0b0b0f", "top", 0.7);
  k.text("IRON YARD", m, m, { size: u * 5, font: k.pair.display, color: "#ffffff", tracking: 0.08, name: "wordmark" });
  k.eyebrow("Open 24 / 7", w - m, m + u * 1.2, { size: u * 2.4, align: "right" });
  const a = k.head("STRONGER", m - u * 0.5, h * 0.42, { size: u * 22, color: "#ffffff", name: "line a" });
  const b = k.head("EVERY DAY", m - u * 0.5, k.below(a, -u * 5.4), { size: u * 22, color: p.accent, name: "line b" });
  k.body("First week free. No contracts, no joining fee.", m, k.below(b, -u * 1.6), { size: u * 3.2, color: "#ffffff", weight: 600 });
  const pl = k.pill("JOIN TODAY", m, h - m - u * 7, { size: u * 3, bg: p.accent, color: p.onAccent, tracking: 0.12 });
  k.body("ironyard.fit", w - m, k.top(pl.box) + u * 1.8, { size: u * 3, color: p.muted, align: "right" });
  return k.build();
}

/* Yoga class schedule — outdoor photo header, calm table rows */
function classGrid(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "modern");
  const { m, u, pal: p } = k;
  k.bg();
  const ph = h * 0.33;
  k.photo("yoga3", 0, 0, w, ph, { name: "outdoor yoga", focusY: 0.55 });
  k.scrim(0, 0, w, ph, "#1d2410", "bottom", 0.88);
  const hd = k.head("This week on the mat", m, 0, { size: u * 8.4, color: "#ffffff", width: w - m * 2, name: "headline" });
  setBottom(k, hd, ph - u * 4);
  const ey = k.eyebrow("Prana Yoga Studio", m, 0, { size: u * 2.4, color: "#f0d9a8" });
  setBottom(k, ey, k.top(hd) - u * 0.8);
  const rows: [string, string, string][] = [
    ["MON", "Sunrise Vinyasa", "7:00 AM  ·  Maya"],
    ["TUE", "Slow Flow", "6:30 PM  ·  Theo"],
    ["WED", "Yin & Breath", "7:30 PM  ·  Ana"],
    ["THU", "Power Hour", "6:00 AM  ·  Maya"],
    ["FRI", "Candlelight Flow", "8:00 PM  ·  Ana"],
    ["SAT", "Community Class", "10:00 AM  ·  All"],
  ];
  const top = ph + u * 4, rh = u * 9.6, end = h - m - u * 9;
  const step = Math.min(rh + u * 1.2, (end - top) / rows.length);
  rows.forEach(([d, c, t], i) => {
    const y = top + step * i;
    k.rect(m, y, w - m * 2, rh, i % 2 ? "transparent" : p.surface, { name: `row ${d}`, rx: u * 2 });
    const dl = measure(k, d, { size: u * 2.4, font: k.pair.body, weight: 700, color: p.accent, upper: true, tracking: 0.14 });
    k.eyebrow(d, m + u * 3, y + (rh - dl.h) / 2, { size: u * 2.4 });
    const cn = measure(k, c, { size: u * 4.4, font: k.pair.display, color: p.ink });
    k.head(c, m + u * 14, y + (rh - cn.h) / 2, { size: u * 4.4, name: c });
    const tl = measure(k, t, { size: u * 2.6, font: k.pair.body, color: p.muted });
    k.body(t, w - m - u * 3, y + (rh - tl.h) / 2, { size: u * 2.6, align: "right" });
  });
  const pl = k.pill("Book in the Prana app", m, h - m - u * 6.4, { size: u * 2.8, bg: p.accent, color: p.onAccent });
  k.body("pranayoga.studio", w - m, k.top(pl.box) + u * 1.6, { size: u * 2.8, color: p.ink, weight: 600, align: "right" });
  return k.build();
}

/* Gym membership card — deep green gradient, lime glow, barcode */
function memberPass(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "tech");
  const { u, pal: p } = k;
  const m = u * 9;
  k.bg(linear(135, "#20402f", "#0b1611"));
  k.glow(w * 0.95, h * 0.05, h * 0.85, p.accent, 0.22);
  k.text("IRON YARD", m, m, { size: u * 6, font: k.pair.display, weight: 700, color: "#ffffff", tracking: 0.06, name: "wordmark" });
  k.pill("MEMBER", w - m, m - u * 0.4, { size: u * 3.7, anchor: "right", bg: p.accent, color: p.onAccent, tracking: 0.14, padY: u * 1.4 });
  const n = k.head("Jordan Reyes", m, h * 0.46, { size: u * 7, color: "#ffffff", name: "member name" });
  k.body("No. 0041 2290  ·  since 2024", m, k.below(n, u * 1), { size: u * 3.8, color: p.muted });
  barcode(k, w - m - w * 0.3, h - m - u * 11, w * 0.3, u * 11, "#ffffff");
  k.body("All clubs  ·  24/7", m, h - m - u * 4.6, { size: u * 3.8, color: p.accent });
  return k.build();
}

// ---------- travel ----------

/* Island escape — full-bleed lagoon, script + giant name, white offer card */
function travelPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("lagoon", "#e9f6f7", "#ffffff", "#0d2f38", "#4b6a72", "#0f7c8c", "#ff6f59", "#ffffff"), "impact");
  const { m, u, pal: p } = k;
  k.bg();
  k.photo("beach4", 0, 0, w, h, { name: "tropical beach", focusX: 0.5 });
  k.scrim(0, 0, w, h * 0.55, "#06303a", "top", 0.8);
  k.eyebrow("Bluewave Travel presents", 0, m, { size: u * 2.4, width: w, align: "center", color: "#ffffff" });
  const s = k.text("escape to", 0, m + u * 6, { size: u * 7.4, font: "Pacifico", color: "#ffffff", width: w, align: "center", name: "script" });
  k.head("PALAWAN", 0, k.below(s, u * 0.4), { size: u * 24, width: w, align: "center", color: "#ffffff", tracking: 0.04, name: "destination" });
  const ch = u * 22, cy = h - m - ch;
  k.rect(m, cy, w - m * 2, ch, "#ffffff", { name: "offer card", rx: u * 2.4, shadow: softShadow(k, 1.6, "#06303a") });
  const pad = u * 4.5;
  const e = k.eyebrow("All-inclusive  ·  7 nights", m + pad, cy + pad - u * 0.4, { size: u * 2.2, color: p.accent });
  const pr = k.head("FROM $1,290", m + pad, k.below(e, u * 0.6), { size: u * 7, color: p.ink, name: "price" });
  k.body("Flights, beach villa & island hopping", m + pad, k.below(pr, u * 0.2), { size: u * 2.6, color: p.muted });
  const pl = measure(k, "Book by May 31", { size: u * 2.8, font: k.pair.body, weight: 600, color: "#000000" });
  k.pill("Book by May 31", w - m - pad, cy + ch / 2 - (pl.h + u * 2.8 * 1.24) / 2, { size: u * 2.8, anchor: "right", bg: p.accent2, color: p.ink });
  return k.build();
}

/* Travel packages — three photo cards with prices, "most popular" pill */
function travelTiers(w: number, h: number): VecObject[] {
  const k = kit(w, h, "ocean", "editorial");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#eef5f8", "#ffffff"));
  k.glow(w, 0, w * 0.6, p.accent2, 0.22);
  const e = k.eyebrow("Bluewave Travel  ·  2027 collection", m, m, { size: u * 2.1 });
  const t = k.head("Three ways to escape", m, k.below(e, u * 1.2), { size: u * 7.6, width: w - m * 2, accent: { word: "escape", color: p.accent }, name: "headline" });
  const b = k.body("Hand-picked trips with flights, stays and a local host included. Pick a pace and we handle the rest.", m, k.below(t, u * 1), { size: u * 2.3, width: w * 0.78 });
  const trips: [string, string, string, string, string][] = [
    ["beach2", "Lagoon & reef", "Island hopping, Fiji", "5 nights  ·  snorkel tours  ·  flights included", "$1,890"],
    ["travel2", "Peaks & pines", "Lake Louise, Canada", "6 nights  ·  guided hikes  ·  lakeside lodge", "$2,340"],
    ["travel3", "Wildflower lakes", "Dolomites, Italy", "7 nights  ·  cable cars  ·  mountain huts", "$2,780"],
  ];
  const top = k.below(b, u * 5), fy = h - m - u * 5, gap = u * 3.4;
  const ch = (fy - top - gap * 3) / 3;
  trips.forEach(([key, name, place, desc, price], i) => {
    const y = top + (ch + gap) * i;
    k.rect(m, y, w - m * 2, ch, "#ffffff", { name: `${name} card`, rx: u * 2, shadow: softShadow(k, 0.9, "#0e2a3a") });
    const pw = (w - m * 2) * 0.36, pad = u * 2;
    k.photo(key, m + pad, y + pad, pw, ch - pad * 2, { shape: "round", rx: u * 1.4, name: name });
    const x = m + pad * 2 + pw + u * 1.4, cw = w - m - pad - x;
    const pe = k.eyebrow(place, x, y + pad + u * 1, { size: u * 1.9 });
    const pn = k.head(name, x, k.below(pe, u * 0.6), { size: u * 4, name });
    k.body(desc, x, k.below(pn, u * 0.6), { size: u * 2, width: cw });
    const pr = k.head(price, x + cw, 0, { size: u * 4, color: p.accent, align: "right", name: `${name} price` });
    setBottom(k, pr, y + ch - pad - u * 0.4);
    const fr = k.body("per person from", x, 0, { size: u * 2, color: p.muted });
    setBottom(k, fr, y + ch - pad - u * 1.2);
    if (i === 1) k.pill("MOST POPULAR", w - m - u * 3, y - u * 2, { size: u * 1.9, anchor: "right", bg: p.accent2, color: p.ink, tracking: 0.14 });
  });
  k.body("bluewave.travel  ·  (555) 410-7700  ·  Prices per person, twin share", 0, h - m - u * 2.2, { size: u * 1.9, width: w, align: "center" });
  return k.build();
}

/* Travel advisor card — navy, illustrated globe with dashed orbit */
function globeCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("atlas", "#0e2f4a", "#143a5a", "#ffffff", "#b3cadb", "#f2a541", "#7fb3d5", "#0e2f4a", true), "modern");
  const { u, pal: p } = k;
  const m = u * 9;
  k.bg(linear(135, "#133d60", "#0a2236"));
  const gx = w * 0.8, gy = h * 0.52, r = h * 0.34;
  k.glow(gx, gy, r * 1.8, p.accent2, 0.25);
  k.circle(gx, gy, r, linear(135, "#8cc4e6", "#2a6894"), { name: "globe", shadow: softShadow(k, 1) });
  for (const f of [0.38, 0.75]) k.ellipse(gx - r * f, gy - r, r * 2 * f, r * 2, "transparent", { name: "meridian", stroke: "#ffffff", strokeWidth: hair(k, 1.4), opacity: 40 });
  k.ellipse(gx - r, gy - r * 0.32, r * 2, r * 0.64, "transparent", { name: "parallel", stroke: "#ffffff", strokeWidth: hair(k, 1.4), opacity: 40 });
  k.ellipse(gx - r * 1.45, gy - r * 0.5, r * 2.9, r, "transparent", { name: "orbit", stroke: p.accent, strokeWidth: hair(k, 1.6), dash: [u * 1.4, u * 1.2], rotation: -18 });
  k.circle(gx - r * 1.2, gy + r * 0.35, u * 2.2, p.accent, { name: "plane dot" });
  const n = k.head("Lena Ortiz", m, m + u * 2, { size: u * 11, color: "#ffffff", name: "name" });
  k.eyebrow("Travel advisor", m, k.below(n, u * 1), { size: u * 3.7 });
  const c1 = k.body("lena@bluewave.travel", m, h - m - u * 11, { size: u * 3.9, color: p.muted });
  k.body("(555) 410-7700", m, k.below(c1, u * 1.4), { size: u * 3.9, color: p.muted });
  return k.build();
}

// ---------- pet care ----------

/* Dog grooming flyer — peach blob, paw illustration, script accent word */
function groomFlyer(w: number, h: number): VecObject[] {
  const k = kit(w, h, "tangerine", "rounded");
  const { m, u, pal: p } = k;
  k.bg();
  const deep = shade(p.accent, -0.15);
  k.eyebrow("Pampered Paws  ·  Dog grooming", 0, m, { size: u * 2.4, width: w, align: "center", color: deep });
  const cy = h * 0.31;
  k.blob(w / 2, cy, w * 0.3, linear(135, "#ffd9b0", "#ffc48a"), 5, { name: "peach blob" });
  for (const [bx, by, br] of [[0.24, 0.17, 3.4], [0.78, 0.44, 2.4], [0.72, 0.13, 1.8], [0.27, 0.47, 2]] as const)
    k.circle(w * bx, h * by, u * br, "#ffffff", { name: "bubble", stroke: p.accent2, strokeWidth: hair(k, 1.2), opacity: 70 });
  paw(k, w / 2, cy + u * 3, u * 19, p.accent, { shadow: softShadow(k, 0.8) });
  paw(k, m + u * 4, h * 0.56, u * 5, p.accent, { opacity: 18, rotation: -20 });
  paw(k, w - m - u * 4, h * 0.11, u * 5, p.accent, { opacity: 18, rotation: 20 });
  tiltBadge(k, w * 0.78, h * 0.26, u * 9.5, "20% OFF\nfirst visit", { size: u * 2.8, bg: p.accent2, color: "#ffffff", font: k.pair.body, weight: 700, rotation: 12 });
  const t = k.head("Fresh. Fluffy. Fabulous.", m, h * 0.575, { size: u * 8.6, width: w - m * 2, align: "center", accent: { word: "Fluffy.", color: p.accent, font: "Pacifico", weight: 400 }, name: "headline" });
  const b = k.body("Bath, haircut, nail trim and a fresh bandana, from $45.", m, k.below(t, u * 1.6), { size: u * 3, width: w - m * 2, align: "center" });
  const pl = k.pill("Book: (555) 201-7788", w / 2, k.below(b, u * 4), { size: u * 3.2, anchor: "center", bg: deep, color: p.onAccent });
  k.body("18 Elm Street  ·  Tuesday – Saturday", 0, k.top(pl.box) + pl.h + u * 2.2, { size: u * 2.6, width: w, align: "center", color: p.ink });
  return k.build();
}

/* Grooming price list — deep teal, size columns, paw watermark */
function groomMenu(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "clean");
  const { m, u, pal: p } = k;
  k.bg(linear(160, "#13393a", "#0b2324"));
  paw(k, w - m - u * 7, h * 0.245, u * 9, p.accent2, { opacity: 30, rotation: 14 });
  const e = k.eyebrow("Pampered Paws", m, m, { size: u * 2.4 });
  const t = k.head("Grooming menu", m, k.below(e, u * 1), { size: u * 10, color: p.ink, name: "headline" });
  k.body("Prices by size. Every groom includes a warm bath, blow-dry and ear clean.", m, k.below(t, u * 1), { size: u * 2.8, width: w * 0.7 });
  const top = h * 0.32, px = m, pw = w - m * 2;
  const rows: [string, string, string, string][] = [
    ["Bath & brush", "$35", "$45", "$60"],
    ["Full groom", "$55", "$70", "$90"],
    ["Puppy intro", "$30", "$40", "$50"],
    ["De-shed treatment", "$25", "$35", "$45"],
    ["Nail trim", "$15", "$15", "$20"],
    ["Teeth brushing", "$10", "$10", "$12"],
  ];
  const ph = h - m - u * 12 - top;
  k.rect(px, top, pw, ph, p.surface, { name: "menu panel", rx: u * 2.6, shadow: softShadow(k, 1.2) });
  const nameW = pw * 0.4, colW = (pw - nameW - u * 4) / 3, c0 = px + u * 4 + nameW;
  const sizes: [string, string][] = [["Small", "up to 20 lb"], ["Medium", "21 – 50 lb"], ["Large", "51 lb +"]];
  sizes.forEach(([s, l], i) => {
    const x = c0 + colW * i;
    const sn = k.head(s, x, top + u * 4, { size: u * 3, width: colW, align: "center", color: p.accent2, name: s });
    k.body(l, x, k.below(sn, u * 0.3), { size: u * 2, width: colW, align: "center" });
  });
  const ry = top + u * 13, rh = (ph - u * 16) / rows.length;
  k.hr(px + u * 4, ry - u * 1, pw - u * 8, p.ink, hair(k), { opacity: 20 });
  rows.forEach(([n, a, b, c], r) => {
    const y = ry + rh * r + (rh - u * 3.4 * 1.2) / 2;
    k.body(n, px + u * 4, y, { size: u * 3.1, color: p.ink, weight: 600 });
    [a, b, c].forEach((v, i) => k.head(v, c0 + colW * i, y, { size: u * 3.1, width: colW, align: "center", color: p.accent, name: `${n} ${i}` }));
    if (r < rows.length - 1) k.hr(px + u * 4, ry + rh * (r + 1), pw - u * 8, p.ink, hair(k, 0.8), { opacity: 10 });
  });
  k.body("Book: (555) 201-7788  ·  pamperedpaws.co", 0, h - m - u * 4.6, { size: u * 2.6, width: w, align: "center", color: p.ink, weight: 600 });
  return k.build();
}

/* Pet sitter card — coral, paw disc, friendly type */
function pawCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "friendly");
  const { u, pal: p } = k;
  const m = u * 9;
  k.bg();
  const pw = w * 0.36;
  k.rect(0, 0, pw, h, linear(150, p.accent, "#c43a25"), { name: "coral panel" });
  k.dots(u * 4, u * 4, 6, 3, u * 4, u * 0.6, "#ffffff", { name: "dot grid", opacity: 30 });
  k.circle(pw / 2, h * 0.56, u * 15, "#ffffff", { name: "paw disc", shadow: softShadow(k, 0.8, "#7a1d10") });
  paw(k, pw / 2, h * 0.56 + u * 1.6, u * 13, p.accent);
  const x = pw + u * 8;
  const n = k.head("Happy Tails", x, h * 0.2, { size: u * 11, name: "business" });
  const e = k.eyebrow("Pet sitting & dog walks", x, k.below(n, u * 0.6), { size: u * 3.7, color: shade(p.accent2, -0.35) });
  k.hr(x, k.below(e, u * 4), u * 10, p.accent, Math.max(1, u * 0.5));
  const c1 = k.body("Walks  ·  Drop-ins  ·  Overnights", x, h - m - u * 12, { size: u * 3.8, color: p.ink });
  k.body("(555) 330-9123  ·  happytails.pet", x, k.below(c1, u * 1.4), { size: u * 3.8 });
  return k.build();
}

// ---------- weddings ----------

/* Emerald invitation — gradient green, gold double frame, arch florals */
function emeraldVows(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("emerald", "#0f3d2e", "#14503c", "#f5f1e6", "#cdd9cf", "#d4af37", "#f5f1e6", "#0f3d2e", true), "royal");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#15523d", "#0a2a1f"));
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { name: "outer frame", stroke: p.accent, strokeWidth: hair(k, 1.4) });
  k.rect(u * 4.4, u * 4.4, w - u * 8.8, h - u * 8.8, "transparent", { name: "inner frame", stroke: p.accent, strokeWidth: hair(k), opacity: 50 });
  const aw = w * 0.52, ah = h * 0.36;
  k.photo("flowers4", w / 2 - aw / 2, m + u * 2, aw, ah, { shape: "arch", name: "floral arch", stroke: p.accent, strokeWidth: u * 0.4 });
  const s = k.text("Together with their families", 0, m + u * 2 + ah + u * 5, { size: u * 5, font: "Dancing Script", weight: 600, color: p.accent, width: w, align: "center", name: "script" });
  const n = k.head("Amara & Theo", m, k.below(s, u * 2), { size: u * 8.6, width: w - m * 2, align: "center", color: p.ink, name: "names" });
  const b = k.body("request the pleasure of your company at the celebration of their marriage", m + u * 5, k.below(n, u * 2), { size: u * 2.7, width: w - m * 2 - u * 10, align: "center", color: p.muted });
  const hy = k.below(b, u * 4.4);
  k.hr(w / 2 - u * 6, hy, u * 12, p.accent, hair(k, 1.2));
  const d = k.eyebrow("Saturday  ·  June 13  ·  2027", 0, hy + u * 4.4, { size: u * 2.6, width: w, align: "center" });
  k.body("Four o'clock in the afternoon\nThe Glasshouse, Hudson Valley", m, k.below(d, u * 2), { size: u * 2.8, width: w - m * 2, align: "center", color: p.ink });
  k.eyebrow("Reception to follow  ·  RSVP by May 1", 0, h - m - u * 2.4, { size: u * 1.9, width: w, align: "center", color: p.muted });
  return k.build();
}

/* Ceremony program — ivory, rose bouquet circle, timeline */
function ceremonyOrder(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "elegant");
  const { m, u, pal: p } = k;
  k.bg(linear(180, "#fbf4f1", "#f6ebe6"));
  const r = u * 11;
  k.circle(w / 2, m + r, r + u * 1.6, "transparent", { name: "ring", stroke: p.accent2, strokeWidth: hair(k, 1.4) });
  k.photo("flowers2", w / 2 - r, m, r * 2, r * 2, { shape: "circle", name: "bouquet" });
  const e = k.eyebrow("The wedding of", 0, m + r * 2 + u * 4, { size: u * 2.3, width: w, align: "center" });
  const n = k.head("Amara & Theo", 0, k.below(e, u * 1), { size: u * 9, width: w, align: "center", accent: { word: "&", color: p.accent2 }, name: "names" });
  const d = k.body("June 13, 2027  ·  The Glasshouse, Hudson Valley", 0, k.below(n, u * 1), { size: u * 2.6, width: w, align: "center" });
  const oy = k.below(d, u * 5);
  k.hr(m, oy + u * 1.4, w * 0.3 - m, p.accent2, hair(k));
  k.hr(w * 0.7, oy + u * 1.4, w * 0.3 - m, p.accent2, hair(k));
  k.eyebrow("Order of ceremony", 0, oy, { size: u * 2.3, width: w, align: "center", color: p.ink });
  const items: [string, string, string][] = [
    ["4:00", "Processional", "Canon in D, string quartet"],
    ["4:10", "Welcome", "Officiant Rev. Grace Hall"],
    ["4:20", "Readings", "Jonah Reed & Priya Shah"],
    ["4:35", "Vows & rings", "Written by the couple"],
    ["4:50", "Recessional", "Signed, Sealed, Delivered"],
  ];
  const lx = w * 0.36, top = oy + u * 7, end = h - m - u * 8;
  const step = (end - top) / items.length;
  k.rect(lx - u * 0.1, top + u * 2, Math.max(1, u * 0.2), step * (items.length - 1), p.accent2, { name: "timeline" });
  items.forEach(([t, ev, sub], i) => {
    const y = top + step * i;
    k.circle(lx, y + u * 2, u * 1.1, p.accent, { name: "dot" });
    k.head(t, m, y, { size: u * 3.6, width: lx - m - u * 5, align: "right", color: p.accent, name: `time ${t}` });
    const et = k.body(ev, lx + u * 5, y + u * 0.2, { size: u * 3.2, color: p.ink, weight: 600 });
    k.body(sub, lx + u * 5, k.below(et, u * 0.4), { size: u * 2.4 });
  });
  k.body("Please join us for cocktails on the terrace", 0, h - m - u * 2.6, { size: u * 2.5, width: w, align: "center", color: p.ink });
  return k.build();
}

/* Wedding dinner menu — light paper, green sprigs, two-column courses */
function feastMenu(w: number, h: number): VecObject[] {
  const k = kit(w, h, pal("feast", "#faf6ee", "#ffffff", "#1f3a2e", "#5b6a60", "#765822", "#7d9a83", "#ffffff"), "modern");
  const { m, u, pal: p } = k;
  k.bg();
  k.glow(w / 2, h * 0.12, w * 0.6, "#e9dcc0", 0.6);
  sprig(k, w / 2, m - u * 0.5, u * 26, p.accent2);
  const s = k.text("Amara & Theo", 0, m + u * 6, { size: u * 7.6, font: "Dancing Script", weight: 600, color: p.ink, width: w, align: "center", name: "script names" });
  const e = k.eyebrow("Wedding dinner  ·  June 13, 2027", 0, k.below(s, u * 0.6), { size: u * 2.1, width: w, align: "center" });
  const courses: [string, string, string][] = [
    ["To begin", "Burrata & heirloom tomato", "basil oil, grilled sourdough"],
    ["The main", "Herb-roasted chicken", "or wild mushroom risotto"],
    ["To finish", "Lemon olive-oil cake", "whipped crème fraîche, berries"],
  ];
  const lx = m, lw = w * 0.26, rx = m + lw + u * 3, rw = w - m - rx;
  const top = k.below(e, u * 8), end = h - m - u * 16;
  const step = (end - top) / courses.length;
  courses.forEach(([label, dish, note], i) => {
    const y = top + step * i;
    k.hr(m, y, w - m * 2, p.ink, hair(k), { opacity: 18 });
    const dd = measure(k, dish, { size: u * 5, font: k.pair.display, color: p.ink, width: rw });
    const yy = y + (step - dd.h - u * 4.2) / 2;
    k.eyebrow(label, lx, yy + u * 1.4, { size: u * 2, width: lw });
    const d = k.head(dish, rx, yy, { size: u * 5, width: rw, name: `course ${i + 1}` });
    k.body(note, rx, k.below(d, u * 0.6), { size: u * 2.5, width: rw });
  });
  k.hr(m, end, w - m * 2, p.ink, hair(k), { opacity: 18 });
  sprig(k, w / 2, h - m - u * 10, u * 18, p.accent2, true);
  k.body("Coffee, cake & dancing to follow", 0, h - m - u * 3, { size: u * 2.4, width: w, align: "center", color: p.ink });
  return k.build();
}

export const NICHE_TEMPLATES: Template[] = [
  { id: "nic-tasting", name: "Tasting menu", presetId: "a5", tags: ["restaurant", "fine dining", "menu", "dark", "gold"], build: fineDining },
  { id: "nic-smash", name: "Pizza combo deal", presetId: "portrait", tags: ["fast food", "pizza", "deal", "restaurant", "bold"], build: fastFood },
  { id: "nic-chalk", name: "Café specials board", presetId: "portrait", tags: ["cafe", "coffee", "menu", "specials"], build: cafeBoard },
  { id: "nic-estate", name: "Just listed post", presetId: "sq", tags: ["real estate", "listing", "house", "price"], build: listingCard },
  { id: "nic-tour", name: "Open house flyer", presetId: "portrait", tags: ["real estate", "open house", "agent", "house"], build: agentFlyer },
  { id: "nic-sold", name: "Just sold banner", presetId: "link", tags: ["real estate", "sold", "agent", "house"], build: soldCard },
  { id: "nic-plate", name: "Physio clinic poster", presetId: "portrait", tags: ["medical", "physiotherapy", "clinic", "health"], build: anatomy },
  { id: "nic-care", name: "Family clinic brochure", presetId: "a4", tags: ["medical", "clinic", "brochure", "doctor"], build: careBrochure },
  { id: "nic-rx", name: "Prescription pad", presetId: "portrait", tags: ["medical", "prescription", "doctor", "letterhead"], build: rxPad },
  { id: "nic-retain", name: "Law firm letterhead", presetId: "letter", tags: ["legal", "letter", "attorney", "letterhead"], build: counselLetter },
  { id: "nic-rights", name: "Know your rights poster", presetId: "portrait", tags: ["legal", "rights", "nonprofit", "poster"], build: rightsPoster },
  { id: "nic-counsel", name: "Law firm brochure", presetId: "portrait", tags: ["legal", "brochure", "attorneys", "law firm"], build: practiceBrochure },
  { id: "nic-hat", name: "Hard hat safety sign", presetId: "sq", tags: ["construction", "safety", "sign", "warning"], build: siteSign },
  { id: "nic-crane", name: "Lofts leasing teaser", presetId: "link", tags: ["construction", "leasing", "apartments", "real estate"], build: siteComing },
  { id: "nic-beam", name: "Builder business card", presetId: "bizcard", tags: ["construction", "card", "contractor", "trade"], build: builderCard },
  { id: "nic-glow", name: "Salon price list", presetId: "portrait", tags: ["salon", "hair", "menu", "prices"], build: salonMenu },
  { id: "nic-ritual", name: "Spa gift voucher", presetId: "sq", tags: ["spa", "gift", "voucher", "massage"], build: spaVoucher },
  { id: "nic-lash", name: "Lash studio promo", presetId: "portrait", tags: ["salon", "lashes", "beauty", "promo"], build: salonPromo },
  { id: "nic-iron", name: "Gym join poster", presetId: "portrait", tags: ["gym", "fitness", "poster", "join"], build: gymPoster },
  { id: "nic-week", name: "Yoga class schedule", presetId: "portrait", tags: ["yoga", "fitness", "schedule", "classes"], build: classGrid },
  { id: "nic-pass", name: "Gym membership card", presetId: "bizcard", tags: ["gym", "fitness", "member", "card"], build: memberPass },
  { id: "nic-isle", name: "Island escape poster", presetId: "portrait", tags: ["travel", "beach", "poster", "holiday"], build: travelPoster },
  { id: "nic-packs", name: "Travel packages brochure", presetId: "a4", tags: ["travel", "brochure", "packages", "agency"], build: travelTiers },
  { id: "nic-atlas", name: "Travel advisor card", presetId: "bizcard", tags: ["travel", "card", "globe", "agent"], build: globeCard },
  { id: "nic-pup", name: "Dog grooming flyer", presetId: "portrait", tags: ["pets", "grooming", "dog", "flyer"], build: groomFlyer },
  { id: "nic-claws", name: "Grooming price list", presetId: "portrait", tags: ["pets", "grooming", "menu", "prices"], build: groomMenu },
  { id: "nic-paw", name: "Pet sitter card", presetId: "bizcard", tags: ["pets", "card", "dog walking", "pet sitting"], build: pawCard },
  { id: "nic-emerald", name: "Emerald wedding invite", presetId: "a5", tags: ["wedding", "invitation", "emerald", "gold"], build: emeraldVows },
  { id: "nic-order", name: "Ceremony program", presetId: "portrait", tags: ["wedding", "program", "timeline", "ceremony"], build: ceremonyOrder },
  { id: "nic-feast", name: "Wedding dinner menu", presetId: "a5", tags: ["wedding", "menu", "dinner", "botanical"], build: feastMenu },
];
