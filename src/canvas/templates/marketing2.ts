// Marketing (part 2) — local-business, brand and creator promos rebuilt on
// the template kit (tasks/plan-2026-11-05-templates.md). Layout helpers are
// shared with marketing1.ts.
import type { VecObject } from "../types";
import { kit, linear, softShadow } from "./kit/index";
import type { Kit } from "./kit/index";
import type { Template } from "./index";
import { bottomY, centerY, nudge, tick, tone } from "./marketing1";

/** single line vertically centred on a band [y, y + bandH] */
function midText(k: Kit, str: string, x: number, y: number, bandH: number, o: Parameters<Kit["text"]>[3]) {
  const from = k.objs.length;
  const t = k.text(str, x, y, o);
  nudge(k, from, 0, (bandH - t.h) / 2);
  return t;
}

/** leaf (lens) shape, rotated */
function leaf(k: Kit, cx: number, cy: number, s: number, rot: number, color: string): VecObject {
  const w = s, h = s * 0.46;
  return k.path(cx - w / 2, cy - h / 2, w, h,
    `M0 ${h / 2} C${w * 0.3} ${-h * 0.15} ${w * 0.7} ${-h * 0.15} ${w} ${h / 2} C${w * 0.7} ${h * 1.15} ${w * 0.3} ${h * 1.15} 0 ${h / 2} Z`,
    color, { rotation: rot, name: "leaf" });
}

/* Open house — photo with wave edge, address, stat row, agent */
function openHouse(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "classic");
  const { m, u, pal } = k;
  k.bg();
  const ph = h * 0.48;
  k.photo("house3", 0, 0, w, ph + u * 4, { focusY: 0.55, name: "house photo" });
  k.wave(ph, u * 2.2, pal.bg, { waves: 1 });
  k.pill("OPEN HOUSE", m, u * 5, { size: u * 2.6, bg: pal.accent, color: "#ffffff", tracking: 0.14 });
  k.pill("$1,249,000", w - m, u * 5, { size: u * 2.6, anchor: "right", bg: "#ffffff", color: pal.ink });
  const ey = k.eyebrow("Sunday, May 18 · 1–4 PM", m, ph + u * 5, { size: u * 2.6 });
  const t = k.head("128 Linden Avenue", m, k.below(ey, u * 1.5), { size: u * 8.4, width: w - m * 2, name: "headline" });
  const b = k.body("Light-filled modern home with a pool, chef's kitchen and a quiet garden.", m, k.below(t, u * 1.5), { size: u * 2.6, width: w - m * 2 - u * 12 });
  const sy = k.below(b, u * 4), colW = (w - m * 2) / 3;
  [["4", "Bedrooms"], ["3.5", "Baths"], ["2,450", "Sq ft"]].forEach(([v, l], i) => {
    const x = m + i * colW + (i ? u * 4 : 0);
    if (i) k.rect(m + i * colW, sy + u * 1, Math.max(1, u * 0.2), u * 8.6, pal.ink, { opacity: 18, name: "divider" });
    const vt = k.head(v, x, sy, { size: u * 5.4, color: pal.ink });
    k.body(l, x, k.below(vt, u * 0.2), { size: u * 2.6 });
  });
  const fy = h - m - u * 7;
  k.hr(m, fy - u * 2.5, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 18 });
  k.photo("portrait4", m, fy, u * 7, u * 7, { shape: "circle", focusY: 0.3, name: "agent photo" });
  const from = k.objs.length;
  const n = k.text("Dana Cole", m + u * 9.5, 0, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink });
  k.body("Ridge Realty", m + u * 9.5, k.below(n, u * 0.2), { size: u * 2.6 });
  centerY(k, from, fy, fy + u * 7);
  midText(k, "(555) 014-2290", w - m, fy, u * 7, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.accent, align: "right" });
  return k.build();
}

/* Dish special — dark header type, pizza photo below, price badge */
function restaurantAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "vintage");
  const { m, u, pal } = k;
  k.bg();
  const py = h * 0.38;
  k.photo("pizza1", 0, py, w, h - py, { focusY: 0.5, name: "pizza photo" });
  k.scrim(0, py - 1, w, u * 22, pal.bg, "top", 1);
  k.scrim(0, h - u * 26, w, u * 26, "#140d09", "bottom", 0.85);
  const ey = k.eyebrow("Lucia Pizzeria · every Friday", 0, m, { size: u * 2.6, width: w, align: "center" });
  const t = k.head("Wood-fired Fridays", m, k.below(ey, u * 2), { size: u * 11, width: w - m * 2, align: "center", accent: { word: "Fridays", color: pal.accent }, name: "headline" });
  k.body("Any classic pie and a glass of house red, 5–10 PM.", m, k.below(t, u * 2), { size: u * 3, width: w - m * 2, align: "center" });
  k.badge(w - m - u * 8, py + u * 12, u * 10, "$18", { size: u * 6, bg: pal.accent, color: pal.onAccent, shadow: softShadow(k, 1.2) });
  k.pill("Order at luciapizza.com", w / 2, h - m - u * 8, { size: u * 3, anchor: "center", bg: "#ffffff", color: pal.bg });
  return k.build();
}

/* Fitness challenge — photo half, condensed stack, ticked perks */
function fitnessAd(w: number, h: number): VecObject[] {
  const P = tone("noir", { bg: "#0e0f0c", surface: "#1a1c17", accent: "#c6ff3d", onAccent: "#0e0f0c", muted: "#a9ad9f" });
  const k = kit(w, h, P, "impact");
  const { m, u } = k;
  k.bg();
  const px = Math.round(w * 0.5);
  k.photo("fitness4", 0, 0, px, h, { focusX: 0.42, name: "barbell photo" });
  k.rect(px, 0, u * 1, h, P.accent, { name: "accent bar" });
  const x0 = px + u * 7, cw = w - x0 - m;
  const from = k.objs.length;
  const ey = k.eyebrow("Ironclad Gym", x0, 0, { size: u * 2.6 });
  const t = k.fit("30-DAY\nSTRENGTH\nCHALLENGE", x0, k.below(ey, u * 2), h * 0.42, { size: u * 11, width: cw, font: k.pair.display, color: "#ffffff", accent: { word: "STRENGTH", color: P.accent }, name: "headline" });
  let y = k.below(t, u * 5);
  for (const line of ["Coached 3× a week", "Your own lift plan", "Starts June 2"]) {
    tick(k, x0 + u * 1.6, y + u * 1.7, u * 3, P.accent, u * 0.55);
    const l = k.body(line, x0 + u * 5, y, { size: u * 2.8, width: cw - u * 5, color: "#ffffff" });
    y = k.below(l, u * 2);
  }
  const p = k.pill("Join free  →", x0, y + u * 3, { size: u * 2.8 });
  k.body("ironclad.fit/30", x0, k.below(p.box, u * 2.5), { size: u * 2.6 });
  centerY(k, from, m, h - m);
  return k.build();
}

/* SaaS demo booking — copy left, scheduler card right */
function saasDemo(w: number, h: number): VecObject[] {
  const P = tone("midnight", { bg: "#0f172a", surface: "#1e293b", ink: "#f8fafc", muted: "#94a3b8", accent: "#8ab4ff", accent2: "#6ee7b7", onAccent: "#0f172a" });
  const k = kit(w, h, P, "clean");
  const { m, u } = k;
  k.bg(linear(120, "#131c38", "#0a1120"));
  k.glow(w * 0.78, h * 0.45, h * 0.85, P.accent, 0.2);
  const lw = w * 0.4;
  const from = k.objs.length;
  const ey = k.eyebrow("Pulse analytics", m, 0, { size: u * 2.2 });
  const t = k.head("See Pulse in 20 minutes.", m, k.below(ey, u * 2), { size: u * 8.6, width: lw, accent: { word: "20 minutes.", color: P.accent }, name: "headline" });
  const b = k.body("A live walkthrough with your own data. No slides, no pressure.", m, k.below(t, u * 2.5), { size: u * 2.6, width: lw });
  k.pill("Book a demo  →", m, k.below(b, u * 4), { size: u * 2.6 });
  centerY(k, from, m, h - m);
  const pad = u * 4.5, x0 = w * 0.52, cw = w - m - x0;
  const chipH = u * 7, gap = u * 2, chipW = (cw - pad * 2 - gap * 2) / 3;
  const ch = pad * 2 + u * 8 + u * 6 + u * 3.2 + u * 3 + chipH * 2 + gap + u * 4 + u * 6.4;
  const y0 = (h - ch) / 2;
  k.rect(x0, y0, cw, ch, P.surface, { rx: u * 2.4, stroke: "#2c3b58", strokeWidth: Math.max(1, u * 0.2), shadow: softShadow(k, 1.8), name: "scheduler card" });
  k.photo("portrait2", x0 + pad, y0 + pad, u * 8, u * 8, { shape: "circle", focusY: 0.25, zoom: 1.2, name: "host photo" });
  const hf = k.objs.length;
  const n = k.text("Alex Kim", x0 + pad + u * 11, 0, { size: u * 2.6, font: k.pair.body, weight: 700, color: P.ink });
  k.body("Solutions engineer · 20 min", x0 + pad + u * 11, k.below(n, u * 0.4), { size: u * 2.2 });
  centerY(k, hf, y0 + pad, y0 + pad + u * 8);
  const ly = y0 + pad + u * 8 + u * 3;
  k.hr(x0 + pad, ly, cw - pad * 2, "#ffffff", Math.max(1, u * 0.15), { opacity: 12 });
  const dy = ly + u * 3;
  midText(k, "Tue, June 10", x0 + pad, dy, u * 3.2, { size: u * 2.6, font: k.pair.body, weight: 700, color: P.ink });
  midText(k, "Pacific time", x0 + cw - pad, dy, u * 3.2, { size: u * 2.2, font: k.pair.body, color: P.muted, align: "right" });
  const gy = dy + u * 3.2 + u * 3;
  ["9:00", "10:30", "11:15", "13:00", "14:30", "16:00"].forEach((s, i) => {
    const cx = x0 + pad + (i % 3) * (chipW + gap), cy = gy + Math.floor(i / 3) * (chipH + gap);
    const on = i === 1;
    k.rect(cx, cy, chipW, chipH, on ? P.accent : "transparent", { rx: u * 1.4, stroke: on ? "none" : "#3a4a6b", strokeWidth: on ? 0 : Math.max(1, u * 0.2), name: "time slot" });
    midText(k, s, cx, cy, chipH, { size: u * 2.4, font: k.pair.body, weight: on ? 700 : 600, color: on ? P.onAccent : P.ink, width: chipW, align: "center" });
  });
  k.pill("Confirm 10:30 AM", x0 + pad, gy + chipH * 2 + gap + u * 4, { size: u * 2.4, minW: cw - pad * 2, bg: "#ffffff", color: P.bg, rx: u * 1.4 });
  k.pill("Free for teams under 10", x0 + cw + u * 1, y0 - u * 2, { size: u * 2.2, anchor: "right", bg: P.accent2, color: P.onAccent, shadow: softShadow(k, 0.8) });
  return k.build();
}

/* VIP club — gold membership card mockup, serif headline */
function vipClub(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "luxe");
  const { m, u, pal } = k;
  k.bg(linear(160, "#1b1636", "#0a0917"));
  k.glow(w / 2, h * 0.32, w * 0.55, pal.accent, 0.26);
  const cw = u * 60, ch = cw * 0.63, cx = (w - cw) / 2, cy = m + u * 4;
  k.rect(cx + u * 5, cy - u * 1, cw, ch, linear(135, "#3a3f5c", "#1d2036"), { rx: u * 3, rotation: 7, shadow: softShadow(k, 1.6), name: "back card" });
  k.rect(cx, cy, cw, ch, linear(135, "#f5dc98", "#c9973f", "#ecc977"), { rx: u * 3, shadow: softShadow(k, 2.2), name: "member card" });
  const ink = "#2a1f0a";
  k.text("AURUM CLUB", cx + u * 5, cy + u * 5, { size: u * 4.6, font: k.pair.display, weight: 700, color: ink, tracking: 0.12, name: "card brand" });
  k.rect(cx + u * 5, cy + ch * 0.42, u * 8, u * 6, linear(135, "#fff2c9", "#d9b25a"), { rx: u * 1.2, stroke: "#a37b2c", strokeWidth: Math.max(1, u * 0.2), name: "chip" });
  k.text("0427  1985  2210", cx + u * 5, cy + ch * 0.42 + u * 8.5, { size: u * 2.8, font: k.pair.body, weight: 600, color: ink, tracking: 0.1 });
  k.text("LENA ARDEN", cx + u * 5, cy + ch - u * 7, { size: u * 2.4, font: k.pair.body, weight: 600, color: ink, tracking: 0.2 });
  k.text("SINCE 2027", cx + cw - u * 5, cy + ch - u * 7, { size: u * 2.4, font: k.pair.body, weight: 600, color: ink, tracking: 0.2, align: "right" });
  const t = k.head("Members get more.", m, cy + ch + u * 8, { size: u * 8.4, width: w - m * 2, align: "center", color: "#ffffff", name: "headline" });
  const b = k.body("Early access, free returns and double points from your very first order.", w * 0.15, k.below(t, u * 1.5), { size: u * 2.8, width: w * 0.7, align: "center" });
  k.pill("Join the club", w / 2, k.below(b, u * 4), { size: u * 2.8, anchor: "center" });
  return k.build();
}

/* Autumn sale — warm gradient photo, arch portrait, leaves */
function seasonalSale(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.photo("texture4", 0, 0, w, h, { name: "warm gradient" });
  const aw = w * 0.5, ah = h * 0.46, ax = (w - aw) / 2, ay = m;
  k.arch(ax - u * 2, ay - u * 2, aw + u * 4, ah + u * 2, "transparent", { stroke: "#a3461b", strokeWidth: Math.max(1, u * 0.3), name: "arch outline" });
  k.photo("fashion1", ax, ay, aw, ah, { shape: "arch", focusY: 0.3, name: "coat photo" });
  leaf(k, ax - u * 3, ay + ah * 0.62, u * 13, -35, "#c8642b");
  leaf(k, ax + u * 3, ay + ah * 0.78, u * 9, 20, "#8a4b1f");
  leaf(k, ax + aw + u * 2, ay + ah * 0.3, u * 12, 40, "#d98e48");
  leaf(k, ax + aw - u * 2, ay + ah * 0.48, u * 8, -15, pal.accent);
  const t = k.head("Autumn Sale", 0, ay + ah + u * 5, { size: u * 13, width: w, align: "center", name: "headline" });
  const s = k.head("Up to 40% off", 0, k.below(t, u * 0.5), { size: u * 6, width: w, align: "center", color: "#9c3f16" });
  const b = k.body("Knitwear, boots and blankets · Oct 3–13", 0, k.below(s, u * 2), { size: u * 2.8, width: w, align: "center", color: pal.ink });
  k.pill("Shop the sale  →", w / 2, k.below(b, u * 4), { size: u * 2.8, anchor: "center", bg: pal.ink, color: "#ffffff" });
  return k.build();
}

/* Quiet brand moment — full-bleed product still life, tiny wordmark */
function brandMoment(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "luxe");
  const { m, u, pal } = k;
  k.bg();
  k.photo("beauty2", 0, 0, w, h, { focusY: 0.62, name: "skincare photo" });
  k.scrim(0, 0, w, h * 0.42, "#f1efeb", "top", 0.9);
  const wm = k.text("SOLÈNE", 0, m - u * 2, { size: u * 8, font: k.pair.display, weight: 600, color: pal.ink, width: w, align: "center", tracking: 0.3, name: "wordmark" });
  k.eyebrow("Skincare, made slowly", 0, k.below(wm, u * 1.5), { size: u * 2.4, width: w, align: "center", color: pal.muted });
  const bh = u * 9;
  k.rect(0, h - bh, w, bh, "#f1efeb", { opacity: 94, name: "footer band" });
  midText(k, "The Stone Ritual · now online", m, h - bh, bh, { size: u * 2.4, font: k.pair.body, weight: 600, color: pal.ink, tracking: 0.08 });
  midText(k, "solene.co", w - m, h - bh, bh, { size: u * 2.4, font: k.pair.body, color: pal.muted, align: "right", tracking: 0.08 });
  return k.build();
}

/* Creator collab — arch portrait, script "with", picks list, code */
function influencerAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "modern");
  const { m, u, pal } = k;
  k.bg();
  const aw = w * 0.52, ah = h * 0.6, ax = m, ay = m;
  k.circle(ax + aw * 0.92, ay + ah * 0.16, u * 15, pal.accent2, { opacity: 70, name: "sun" });
  k.photo("portrait4", ax, ay, aw, ah, { shape: "arch", focusY: 0.3, name: "creator photo" });
  const x0 = ax + aw + u * 6, cw = w - x0 - m;
  const from = k.objs.length;
  const ey = k.eyebrow("Creator collab", x0, 0, { size: u * 2.4, color: "#7d2846" });
  const s = k.text("with", x0, k.below(ey, u * 1), { size: u * 7, font: "Caveat", weight: 700, color: pal.accent, name: "script" });
  const n = k.head("Maya Lin", x0, k.below(s, -u * 1.5), { size: u * 7, width: cw, name: "creator name" });
  let y = k.below(n, u * 5);
  [["01", "Cloud cleanser"], ["02", "Vitamin C serum"], ["03", "Daily SPF 50"]].forEach(([num, l]) => {
    const nt = k.text(num, x0, y, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.accent, tracking: 0.1 });
    const lt = k.body(l, x0 + u * 6, y, { size: u * 2.6, color: pal.ink, width: cw - u * 6 });
    k.hr(x0, k.below(lt, u * 1.6), cw, pal.ink, Math.max(1, u * 0.15), { opacity: 15 });
    y = Math.max(k.below(nt), k.below(lt)) + u * 3.4;
  });
  centerY(k, from, ay, ay + ah);
  const fromB = k.objs.length;
  const t = k.head("Her 3-step morning glow kit.", m, 0, { size: u * 8.4, width: w - m * 2, accent: { word: "glow kit.", color: pal.accent }, name: "headline" });
  const ry = k.below(t, u * 4);
  const c = k.pill("Code MAYA15 · 15% off", m, ry, { size: u * 2.6, bg: "transparent", stroke: pal.ink, strokeWidth: Math.max(1, u * 0.25), color: pal.ink });
  k.pill("Shop the kit  →", k.right(c.box, u * 2.5), ry, { size: u * 2.6 });
  centerY(k, fromB, ay + ah, h - m);
  return k.build();
}

/* Donation appeal — aerial forest, progress bar, donate CTA */
function charityAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "elegant");
  const { m, u, pal } = k;
  k.bg();
  k.photo("nature3", 0, 0, w, h, { name: "forest photo" });
  k.rect(0, 0, w, h, "#08150e", { opacity: 22, name: "tint" });
  k.scrim(0, 0, w, h * 0.22, "#08150e", "top", 0.6);
  k.scrim(0, h * 0.18, w, h * 0.82, "#08150e", "bottom", 0.97);
  k.eyebrow("Canopy Fund · 2027 drive", m, m, { size: u * 2.4, color: "#ffffff" });
  const from = k.objs.length;
  const t = k.head("Every $1 plants\na tree.", m, 0, { size: u * 9, width: w - m * 2, color: "#ffffff", accent: { word: "$1", color: pal.accent }, name: "headline" });
  const b = k.body("Help us restore 100,000 trees across the Pacific Northwest this year.", m, k.below(t, u * 2), { size: u * 2.8, width: w - m * 2 - u * 10, color: "#d6e2d9" });
  const by = k.below(b, u * 5), bw = w - m * 2, bh = u * 1.8;
  k.rect(m, by, bw, bh, "#ffffff", { rx: bh / 2, opacity: 22, name: "progress track" });
  k.rect(m, by, bw * 0.684, bh, pal.accent, { rx: bh / 2, name: "progress" });
  const l = k.text("68,400 planted", m, by + bh + u * 1.6, { size: u * 2.6, font: k.pair.body, weight: 600, color: "#ffffff" });
  k.text("Goal 100,000", w - m, by + bh + u * 1.6, { size: u * 2.6, font: k.pair.body, color: "#d6e2d9", align: "right" });
  k.pill("Donate today  →", m, k.below(l, u * 4), { size: u * 2.8 });
  bottomY(k, from, h - m);
  return k.build();
}

/* Podcast episode — host portrait ring, title, waveform scrubber */
function podcastAd(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "grotesk");
  const { m, u, pal } = k;
  k.bg(linear(150, "#5a1745", "#25081d"));
  k.glow(w * 0.78, h * 0.3, w * 0.5, pal.accent, 0.3);
  const ey = k.eyebrow("The Bootstrapped Hour", m, m, { size: u * 2.4, color: pal.accent2 });
  k.pill("EP. 42", w - m, m - u * 1, { size: u * 2.4, anchor: "right", tracking: 0.1 });
  const r = u * 15, pcx = w - m - r - u * 2, pcy = k.below(ey, u * 8) + r;
  k.circle(pcx, pcy, r + u * 2.4, "transparent", { stroke: pal.accent, strokeWidth: u * 0.5, name: "ring" });
  k.photo("portrait2", pcx - r, pcy - r, r * 2, r * 2, { shape: "circle", focusY: 0.25, zoom: 1.15, name: "guest photo" });
  const tw = pcx - r - u * 6 - m;
  const t = k.head("How we hit $1M ARR with zero ads", m, k.below(ey, u * 7), { size: u * 6.6, width: tw, color: "#ffffff", accent: { word: "$1M ARR", color: pal.accent2 }, name: "headline" });
  k.body("with Jordan Lee, founder of Kitebird", m, k.below(t, u * 2.5), { size: u * 2.8, width: tw });
  const wy = h * 0.71, n = 46, gap = (w - m * 2) / n, bw = gap * 0.5;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(Math.sin(i * 0.9) * 0.6 + Math.sin(i * 0.37 + 1) * 0.4);
    const bh = u * (1.6 + a * 8);
    k.rect(m + i * gap, wy - bh / 2, bw, bh, i < n * 0.38 ? pal.accent : "#ffffff", { rx: bw / 2, opacity: i < n * 0.38 ? 100 : 35, name: "wave bar" });
  }
  k.text("18:04", m, wy + u * 7, { size: u * 2.4, font: k.pair.body, color: pal.muted });
  k.text("48:30", w - m, wy + u * 7, { size: u * 2.4, font: k.pair.body, color: pal.muted, align: "right" });
  const from = k.objs.length;
  const p = k.pill("Listen now  →", m, 0, { size: u * 2.8, bg: "#ffffff", color: pal.bg });
  midText(k, "Spotify · Apple · YouTube", k.right(p.box, u * 3), 0, p.h, { size: u * 2.6, font: k.pair.body, color: pal.muted });
  bottomY(k, from, h - m);
  return k.build();
}

export const MARKETING_2_TEMPLATES: Template[] = [
  { id: "mkt-openhouse", name: "Open house flyer", presetId: "portrait", tags: ["real estate", "open house", "house", "agent"], palette: ["#eef1ea", "#3f6b4f", "#1f2d24"], build: openHouse },
  { id: "mkt-restaurant", name: "Dish special ad", presetId: "portrait", tags: ["restaurant", "pizza", "food", "special"], palette: ["#2a1d17", "#d9a066", "#f6eadb"], build: restaurantAd },
  { id: "mkt-fitness", name: "Fitness challenge", presetId: "portrait", tags: ["fitness", "gym", "challenge", "split"], palette: ["#0e0f0c", "#c6ff3d", "#ffffff"], build: fitnessAd },
  { id: "mkt-saas", name: "SaaS demo booking", presetId: "link", tags: ["saas", "demo", "booking", "calendar"], palette: ["#0f172a", "#8ab4ff", "#6ee7b7"], build: saasDemo },
  { id: "mkt-vip", name: "VIP club card", presetId: "sq", tags: ["loyalty", "vip", "membership", "gold"], palette: ["#16123a", "#d4af6a", "#f4efe3"], build: vipClub },
  { id: "mkt-autumn", name: "Autumn sale", presetId: "portrait", tags: ["autumn", "sale", "fashion", "seasonal"], palette: ["#f3d9d9", "#9c3f16", "#2f3320"], build: seasonalSale },
  { id: "mkt-brand", name: "Quiet brand moment", presetId: "sq", tags: ["brand", "minimal", "skincare", "product"], palette: ["#f1efeb", "#1d1d1b", "#625c52"], build: brandMoment },
  { id: "mkt-creator", name: "Creator collab", presetId: "portrait", tags: ["influencer", "creator", "skincare", "code"], palette: ["#f9e8e4", "#a63d61", "#3a1f2b"], build: influencerAd },
  { id: "mkt-give", name: "Donation appeal", presetId: "sq", tags: ["charity", "donate", "nonprofit", "trees"], palette: ["#10201a", "#b8e05a", "#ffffff"], build: charityAd },
  { id: "mkt-episode", name: "Podcast episode drop", presetId: "sq", tags: ["podcast", "episode", "listen", "audio"], palette: ["#3b0d2e", "#ff7aa8", "#ffd36e"], build: podcastAd },
];
