// Classic starters — the reference templates for the kit (every other
// category follows these patterns). Page space, measured type, real photos.
import type { VecObject } from "../types";
import { kit, linear, softShadow } from "./kit/index";
import type { Template } from "./index";

/* Event flyer — cream editorial, arch photo, rotated offer badge */
function flyer(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.circle(w * 0.92, h * 0.06, w * 0.32, pal.accent2, { name: "sun", opacity: 35 });
  const ph = h * 0.4;
  k.photo("coffee2", m, m, w - m * 2, ph, { shape: "arch", name: "cafe photo" });
  k.badge(w - m - u * 9, m + ph - u * 6, u * 11, "20%\nOFF", { size: u * 5.6, bg: pal.accent, color: pal.onAccent, rotation: -12, shadow: softShadow(k, 0.8) });
  const ey = k.eyebrow("You're invited", 0, m + ph + u * 6, { size: u * 2.6, width: w, align: "center" });
  const t = k.head("Grand Opening", m, k.below(ey, u * 1.5), { size: u * 11.5, width: w - m * 2, align: "center", color: pal.ink, name: "headline" });
  const d = k.pill("SAT · OCT 18 · 10 AM", w / 2, k.below(t, u * 2.5), { size: u * 2.8, anchor: "center", bg: pal.ink, color: pal.bg });
  k.body("Fresh coffee, live music and 20% off everything on opening day. Bring a friend.", m + u * 4, k.top(d.box) + d.h + u * 4, { size: u * 3.1, width: w - m * 2 - u * 8, align: "center" });
  k.hr(m, h - m - u * 6, w - m * 2, pal.ink, Math.max(1, u * 0.18), { opacity: 25 });
  k.body("42 Main Street  ·  hello@shop.com  ·  @shop", 0, h - m - u * 3.6, { size: u * 2.5, width: w, align: "center", color: pal.ink, weight: 600 });
  return k.build();
}

/* Gig poster — full-bleed crowd, dark scrim, giant stacked type */
function poster(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "impact");
  const { m, u, pal } = k;
  k.bg();
  k.photo("concert1", 0, 0, w, h, { name: "crowd photo" });
  k.scrim(0, h * 0.28, w, h * 0.72, "#07070a", "bottom", 0.96);
  k.scrim(0, 0, w, h * 0.25, "#07070a", "top", 0.55);
  k.eyebrow("Harbor Stage presents", m, m, { size: u * 2.4, color: "#ffffff" });
  k.pill("AUG 24", w - m, m - u * 1.2, { size: u * 2.6, anchor: "right", bg: pal.accent, color: pal.onAccent });
  const a = k.head("NOISE", m - u * 0.6, h * 0.34, { size: u * 30, color: "#ffffff", name: "title a" });
  const b = k.head("FEST", m - u * 0.6, k.below(a, -u * 6), { size: u * 30, color: pal.accent, name: "title b" });
  const l = k.body("GLASS TIDES  ·  MIRA SOL  ·  DJ KANO", m, k.below(b, u * 1), { size: u * 3, color: "#ffffff", weight: 600, tracking: 0.06, width: w - m * 2 });
  k.hr(m, k.below(l, u * 3), w - m * 2, "#ffffff", Math.max(1, u * 0.15), { opacity: 35 });
  k.body("Doors 8 PM  ·  Harbor Stage, Pier 9", m, h - m - u * 3.4, { size: u * 2.8, color: "#d4d4dc" });
  k.text("TICKETS AT THE DOOR", w - m, h - m - u * 3.4, { size: u * 2.8, font: k.pair.body, weight: 700, color: pal.accent, align: "right", tracking: 0.08 });
  return k.build();
}

/* Social square — calm studio post, serif headline with accent word */
function square(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "modern");
  const { m, u, pal } = k;
  k.bg();
  k.photo("workspace1", w * 0.5, m, w * 0.5 - m, h * 0.52, { shape: "round", rx: u * 3, name: "studio photo" });
  k.eyebrow("Studio notes · 01", m, m + u * 1, { size: u * 2.2, color: pal.muted });
  k.circle(m + u * 3, m + u * 12, u * 3, pal.accent2, { name: "dot" });
  k.head("Less, but better.", m, h * 0.6, { size: u * 13, width: w - m * 2, accent: { word: "better.", color: pal.accent2 }, name: "headline" });
  k.hr(m, h - m - u * 5.5, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 30 });
  k.body("@studio — new work every Thursday", m, h - m - u * 3.2, { size: u * 2.6, color: pal.ink, weight: 600 });
  k.text("→", w - m, h - m - u * 4, { size: u * 4, font: k.pair.body, color: pal.ink, align: "right" });
  return k.build();
}

/* Story — full-bleed coffee, script + display title, swipe pill */
function story(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "elegant");
  const { u, pal } = k;
  k.bg();
  k.photo("coffee1", 0, 0, w, h, { name: "coffee photo" });
  k.scrim(0, 0, w, h * 0.45, "#1a120d", "top", 0.85);
  k.scrim(0, h * 0.7, w, h * 0.3, "#1a120d", "bottom", 0.8);
  k.eyebrow("Daily journal", 0, h * 0.08, { size: u * 2.8, width: w, align: "center", color: "#f6eadb" });
  const s = k.text("morning", 0, h * 0.12, { size: u * 13, font: "Dancing Script", weight: 700, color: pal.accent, width: w, align: "center", name: "script" });
  k.head("RITUALS", 0, k.below(s, -u * 3), { size: u * 17, width: w, align: "center", color: "#ffffff", tracking: 0.06, name: "title" });
  k.pill("Swipe up  ↑", w / 2, h - h * 0.1, { size: u * 3.4, anchor: "center", bg: "#ffffff", color: "#2a1d17" });
  return k.build();
}

/* Business card — midnight + gold, monogram, tracked role */
function bizcard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "luxe");
  const { u, pal } = k;
  const m = u * 10;
  k.bg(linear(135, "#141a2e", "#0c1020"));
  k.glow(w * 0.95, h * 0.05, h * 0.9, pal.accent, 0.22);
  k.circle(m + u * 9, h / 2, u * 9, "transparent", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.5), name: "monogram ring" });
  k.text("AO", m + u * 9, h / 2 - u * 6, { size: u * 11, font: k.pair.display, weight: 600, color: pal.accent, align: "center", name: "monogram" });
  const x = m + u * 24;
  k.rect(x - u * 3, m, Math.max(1, u * 0.4), h - m * 2, pal.accent, { name: "divider", opacity: 50 });
  const n = k.head("Ada Okafor", x, h / 2 - u * 17, { size: u * 11, color: pal.ink, name: "name" });
  const r = k.eyebrow("Print designer", x, k.below(n, u * 1.5), { size: u * 4, color: pal.accent });
  const c = k.body("ada@studio.com", x, k.below(r, u * 6), { size: u * 4.4, color: pal.muted });
  k.body("+1 555 0100  ·  adaokafor.studio", x, k.below(c, u * 1), { size: u * 4.4, color: pal.muted });
  return k.build();
}

/* Logo master — mark built from simple geometry + tracked wordmark */
function logo(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "tech");
  const { u, pal } = k;
  k.bg("#fafaf8");
  const cx = w / 2, cy = h * 0.42, r = u * 17;
  k.glow(cx, cy, r * 2.2, "#7c5cff", 0.18);
  k.circle(cx, cy, r, linear(135, "#7c5cff", "#00c2ff"), { name: "mark", shadow: softShadow(k, 1.4, "#3b2bb3") });
  k.circle(cx + r * 0.32, cy - r * 0.32, r * 0.42, "#ffffff", { name: "mark cut", opacity: 92 });
  k.text("VECTORLINE", 0, cy + r + u * 9, { size: u * 7.5, font: k.pair.display, weight: 700, color: pal.ink, width: w, align: "center", tracking: 0.12, name: "wordmark" });
  k.text("DESIGN STUDIO", 0, cy + r + u * 19, { size: u * 2.4, font: k.pair.body, weight: 600, color: pal.muted, width: w, align: "center", tracking: 0.5, name: "tagline" });
  return k.build();
}

export const CLASSIC_TEMPLATES: Template[] = [
  { id: "flyer", name: "Grand opening flyer", presetId: "flyer", category: "Classic", tags: ["flyer", "event", "cafe", "opening"], build: flyer },
  { id: "poster", name: "Gig poster", presetId: "portrait", category: "Classic", tags: ["poster", "music", "concert"], build: poster },
  { id: "square", name: "Studio post", presetId: "sq", category: "Classic", tags: ["square", "social", "minimal"], build: square },
  { id: "story", name: "Morning story", presetId: "story", category: "Classic", tags: ["story", "coffee", "lifestyle"], build: story },
  { id: "bizcard", name: "Gold business card", presetId: "bizcard", category: "Classic", tags: ["card", "luxury"], build: bizcard },
  { id: "logo", name: "Logo master", presetId: "logo", category: "Classic", tags: ["logo", "brand"], build: logo },
];
