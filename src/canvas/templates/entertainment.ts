// Entertainment — movie one-sheets, album sleeves, book covers, game art,
// comics, TV and podcast covers (tasks/plan-2026-11-05-templates.md).
// Kit-built: page-space coords, measured type, real photos, shapes as
// illustration.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { FontPair, Kit, Paint, Palette, ShapeOpts } from "./kit/index";
import type { Template } from "./index";

// ---------- local helpers ----------

const P = (
  id: string, bg: string, surface: string, ink: string, muted: string,
  accent: string, accent2: string, onAccent: string, dark = false,
): Palette => ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

const F = (id: string, display: string, displayWeight: number, body: string, bodyWeight = 400, strongWeight = 600, tracking = 0.14): FontPair =>
  ({ id, display, displayWeight, body, bodyWeight, strongWeight, tracking });

const r1 = (n: number) => Math.round(n * 10) / 10;

/** deterministic 0–1 random stream */
function rng(seed: number) {
  let s = (seed * 7919) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** move an object so its bottom edge sits at page-space y */
function pinBottom(k: Kit, o: VecObject, y: number) {
  o.y += Math.round(y - k.below(o));
}

/** polygon / polyline through PAGE-space points */
function poly(k: Kit, pts: [number, number][], fill: Paint, o: ShapeOpts & { open?: boolean } = {}) {
  const { open, ...so } = o;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
  const d = pts.map(([px, py], i) => `${i ? "L" : "M"}${r1(px - x)} ${r1(py - y)}`).join(" ") + (open ? "" : " Z");
  return k.path(x, y, w, h, d, fill, { name: "shape", ...so });
}

/** separate straight strokes (page space) as one path */
function strokes(k: Kit, segs: [number, number, number, number][], color: string, width: number, o: ShapeOpts = {}) {
  const xs = segs.flatMap((s) => [s[0], s[2]]), ys = segs.flatMap((s) => [s[1], s[3]]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
  const d = segs.map(([a, b, c, e]) => `M${r1(a - x)} ${r1(b - y)} L${r1(c - x)} ${r1(e - y)}`).join(" ");
  return k.path(x, y, w, h, d, "none", { name: "lines", stroke: color, strokeWidth: width, ...o });
}

/** silhouette band from `top` to the page bottom; smooth hills or sharp peaks */
function ridge(k: Kit, top: number, n: number, fill: Paint, seed: number, o: { smooth?: boolean; depth?: number; name?: string } = {}) {
  const r = rng(seed), w = k.w, H = k.h - top, depth = o.depth ?? 0.5;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const peak = i % 2 === 0;
    pts.push([(i / n) * w, peak ? r() * H * depth * 0.4 : H * depth * (0.55 + r() * 0.45)]);
  }
  let d = `M0 ${r1(H)} L0 ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    d += o.smooth ? ` C${r1((x0 + x1) / 2)} ${r1(y0)} ${r1((x0 + x1) / 2)} ${r1(y1)} ${r1(x1)} ${r1(y1)}` : ` L${r1(x1)} ${r1(y1)}`;
  }
  d += ` L${r1(w)} ${r1(H)} Z`;
  return k.path(0, top, w, H, d, fill, { name: o.name ?? "ridge" });
}

/** film-strip sprocket column (one rect + live grid repeat) */
function sprockets(k: Kit, x: number, color: string) {
  const { u } = k;
  const step = u * 6, rows = Math.floor((k.h - u * 4) / step);
  const s = k.rect(x, (k.h - rows * step) / 2 + u, u * 2.6, u * 3.6, color, { rx: u * 0.6, name: "sprockets" });
  (s as VecObject & { repeat?: unknown }).repeat = { mode: "grid", cols: 1, rows, gapX: 0, gapY: step - u * 3.6 };
  return s;
}

const ghostD = (w: number, h: number) => {
  const r = w / 2, c = 0.5523 * r;
  let d = `M0 ${r1(h)} L0 ${r1(r)} C0 ${r1(r - c)} ${r1(r - c)} 0 ${r1(r)} 0 C${r1(r + c)} 0 ${r1(w)} ${r1(r - c)} ${r1(w)} ${r1(r)} L${r1(w)} ${r1(h)}`;
  for (let i = 0; i < 3; i++) {
    const x0 = w - (i * w) / 3, x1 = x0 - w / 3;
    d += ` C${r1(x0 - w / 9)} ${r1(h * 0.86)} ${r1(x1 + w / 9)} ${r1(h * 0.86)} ${r1(x1)} ${r1(h)}`;
  }
  return d + " Z";
};

const almondD = (w: number, h: number) =>
  `M0 ${r1(h / 2)} C${r1(w * 0.3)} ${r1(-h * 0.15)} ${r1(w * 0.7)} ${r1(-h * 0.15)} ${r1(w)} ${r1(h / 2)} C${r1(w * 0.7)} ${r1(h * 1.15)} ${r1(w * 0.3)} ${r1(h * 1.15)} 0 ${r1(h / 2)} Z`;

const canopyD = (w: number, h: number) => {
  let d = `M0 ${r1(h)} C0 ${r1(h * 0.35)} ${r1(w * 0.22)} 0 ${r1(w / 2)} 0 C${r1(w * 0.78)} 0 ${r1(w)} ${r1(h * 0.35)} ${r1(w)} ${r1(h)}`;
  for (let i = 0; i < 4; i++) {
    const x0 = w - (i * w) / 4, x1 = x0 - w / 4;
    d += ` C${r1(x0 - w / 12)} ${r1(h * 0.8)} ${r1(x1 + w / 12)} ${r1(h * 0.8)} ${r1(x1)} ${r1(h)}`;
  }
  return d + " Z";
};

const crownD = (w: number, h: number) =>
  `M0 ${r1(h)} L0 ${r1(h * 0.28)} L${r1(w * 0.25)} ${r1(h * 0.6)} L${r1(w * 0.5)} 0 L${r1(w * 0.75)} ${r1(h * 0.6)} L${r1(w)} ${r1(h * 0.28)} L${r1(w)} ${r1(h)} Z`;

// ---------- movies ----------

/* Action one-sheet — burning city, orange grade, glowing condensed title */
function movieAction(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("ember", "#0b0705", "#1a100b", "#fff4e6", "#c9b4a3", "#ff7a1a", "#ffc23d", "#0b0705", true), "impact");
  const { m, u, pal } = k;
  k.bg();
  k.photo("city3", 0, 0, w, h * 0.8, { name: "city at night", focusY: 0.55 });
  k.rect(0, 0, w, h * 0.8, linear(180, ["#3a1405", 0, 0.2], ["#ff5a1a", 0.6, 0.28], ["#0b0705", 1, 0.6]), { name: "ember grade" });
  k.glow(w / 2, h * 0.36, w * 0.55, "#ff6a1a", 0.45);
  k.scrim(0, h * 0.42, w, h * 0.58, pal.bg, "bottom", 1);
  k.scrim(0, 0, w, h * 0.2, pal.bg, "top", 0.75);
  k.eyebrow("From the director of Night Line", 0, m * 0.7, { size: u * 2.2, width: w, align: "center", color: "#f3e3d3" });
  const tag = k.eyebrow("He came back for the city that burned him", 0, h * 0.58, { size: u * 2.2, width: w, align: "center", color: pal.accent2 });
  const t = k.fit("IRON HARBOR", m, k.below(tag, u * 1.2), u * 22, {
    size: u * 22, width: w - m * 2, align: "center", font: k.pair.display, color: pal.ink, name: "title",
    shadow: { color: "#ff5a1a", dx: 0, dy: 0, blur: Math.round(u * 3), opacity: 0.5 },
  });
  k.pill("IN CINEMAS & IMAX  ·  JULY 4", w / 2, k.below(t, u * 2.2), { size: u * 2.2, anchor: "center", bg: pal.accent, color: pal.onAccent });
  const credits = k.body(
    "Harbor Pictures presents a Damien Kano film   Idris Vale   Mira Sol   Iron Harbor   music by Glass Tides   edited by June Okafor   written and directed by Damien Kano",
    m, 0, { size: u * 1.9, width: w - m * 2, align: "center", upper: true, tracking: 0.04, color: pal.muted },
  );
  pinBottom(k, credits, h - m * 0.7);
  return k.build();
}

/* Romance one-sheet — golden shore, serif + script title */
function movieRomance(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("dusk", "#2a1714", "#3b221d", "#fff6ee", "#f0d6c8", "#ffb38a", "#f6d7b0", "#2a1714", true), "elegant");
  const { m, u, pal } = k;
  k.bg();
  k.photo("beach3", 0, 0, w, h, { name: "golden shore" });
  k.rect(0, 0, w, h * 0.6, linear(180, [pal.bg, 0, 0.95], [pal.bg, 0.62, 0.82], [pal.bg, 1, 0]), { name: "dusk scrim" });
  k.scrim(0, h * 0.68, w, h * 0.32, pal.bg, "bottom", 0.95);
  const e = k.eyebrow("Ana Reyes      Theo Marsh", 0, m, { size: u * 2.3, width: w, align: "center", color: "#f6e7da" });
  const t1 = k.head("The Summer", 0, k.below(e, u * 5), { size: u * 11, width: w, align: "center", color: pal.ink, name: "title" });
  const t2 = k.text("we stayed", 0, k.below(t1, -u * 2.5), { size: u * 13, font: "Dancing Script", weight: 700, color: pal.accent, width: w, align: "center", name: "script" });
  k.body("Some tides bring you home.", 0, k.below(t2, u * 1.2), { size: u * 2.8, width: w, align: "center", color: "#f6e7da" });
  const p = k.pill("IN CINEMAS JUNE 14", w / 2, h - m - u * 6, { size: u * 2.3, anchor: "center", bg: "#fff6ee", color: pal.bg });
  k.eyebrow("A film by Sara Kim", 0, k.top(p.box) - u * 5, { size: u * 2.3, width: w, align: "center", color: "#f6e7da" });
  return k.build();
}

/* Horror one-sheet — eyes in the dark, missed-call card, red condensed title */
function movieHorror(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("void", "#060607", "#17171b", "#f2ede4", "#9a96a0", "#e01e2b", "#ff5a5a", "#ffffff", true), "condensed");
  const { m, u, pal } = k;
  k.bg(linear(180, "#09090b", "#1a0608", "#060607"));
  k.glow(w / 2, h * 0.42, w * 0.62, "#b3121b", 0.5);
  // notification card
  const cw = w * 0.6, x0 = (w - cw) / 2;
  k.rect(x0, m, cw, u * 11, pal.surface, { rx: u * 3, shadow: softShadow(k, 1.2), name: "missed call card" });
  k.circle(x0 + u * 5.5, m + u * 5.5, u * 3.2, pal.accent, { name: "call icon" });
  k.circle(x0 + u * 5.5, m + u * 5.5, u * 1.2, "#ffffff", { name: "call dot" });
  const n1 = k.text("1 missed call", x0 + u * 11, m + u * 2.2, { size: u * 3, font: k.pair.body, weight: 700, color: pal.ink });
  k.text("Unknown number  ·  3:07 AM", x0 + u * 11, k.below(n1, u * 0.3), { size: u * 2.2, font: k.pair.body, color: pal.muted });
  // eyes
  const ey = h * 0.42, ew = w * 0.2, eh = ew * 0.46;
  for (const s of [-1, 1]) {
    const ex = w / 2 + s * w * 0.14;
    k.path(ex - ew / 2, ey - eh / 2, ew, eh, almondD(ew, eh), linear(180, "#f6efe0", "#b9ab94"), { name: "eye", shadow: { color: "#ff2a2a", dx: 0, dy: 0, blur: Math.round(u * 3), opacity: 0.6 } });
    k.circle(ex, ey, eh * 0.4, "#b3121b", { name: "iris", stroke: "#5c0a0f", strokeWidth: Math.max(1, u * 0.4) });
    k.circle(ex, ey, eh * 0.16, "#060607", { name: "pupil" });
    k.circle(ex + eh * 0.14, ey - eh * 0.14, eh * 0.07, "#ffffff", { name: "glint" });
  }
  k.ellipse(-w * 0.2, h * 0.52, w * 0.9, h * 0.14, radial("#3a3a44", 0.5, 0), { name: "fog" });
  k.ellipse(w * 0.35, h * 0.56, w * 0.9, h * 0.12, radial("#3a3a44", 0.4, 0), { name: "fog" });
  const t = k.fit("DON'T ANSWER", m, h * 0.62, u * 22, { size: u * 22, width: w - m * 2, align: "center", font: k.pair.display, color: pal.accent, name: "title" });
  k.body("Some calls bill by the soul.", 0, k.below(t, u * 0.8), { size: u * 3, width: w, align: "center", color: "#d8d2c8" });
  k.hr(w / 2 - u * 6, h - m - u * 7, u * 12, pal.accent, Math.max(1, u * 0.3));
  k.eyebrow("Only in theaters  ·  October 31", 0, h - m - u * 4, { size: u * 2.2, width: w, align: "center", color: pal.accent2 });
  return k.build();
}

/* Comedy one-sheet — illustrated ghost on a sun, confetti, bold friendly type */
function movieComedy(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("pop", "#ffd23f", "#fff3b8", "#1d1a2e", "#4a3d1a", "#c8104f", "#2ec4b6", "#ffffff"), "friendly");
  const { m, u, pal } = k;
  k.bg();
  k.dots(m, m, 6, 5, u * 3, u * 0.5, pal.ink, { opacity: 18 });
  k.dots(w - m - u * 15.5, h * 0.5, 6, 5, u * 3, u * 0.5, pal.ink, { opacity: 18 });
  const cy = h * 0.34;
  k.circle(w / 2, cy, w * 0.31, pal.accent2, { name: "teal sun" });
  k.circle(w / 2, cy, w * 0.36, "none", { stroke: pal.ink, strokeWidth: Math.max(1, u * 0.3), dash: [4, 4], opacity: 35, name: "orbit" });
  const gw = w * 0.32, gh = gw * 1.22, gx = w / 2 - gw / 2, gy = cy - gh * 0.48;
  k.path(gx, gy, gw, gh, ghostD(gw, gh), "#ffffff", { name: "ghost", shadow: softShadow(k, 1.5, "#0e5e57") });
  k.ellipse(gx + gw * 0.3 - u * 2, gy + gh * 0.3, u * 4, u * 5.5, pal.ink, { name: "eye" });
  k.ellipse(gx + gw * 0.7 - u * 2, gy + gh * 0.3, u * 4, u * 5.5, pal.ink, { name: "eye" });
  k.ellipse(gx + gw / 2 - u * 2.2, gy + gh * 0.5, u * 4.4, u * 5.6, pal.ink, { name: "mouth" });
  k.circle(gx + gw * 0.18, gy + gh * 0.46, u * 2.4, "#ff8fb1", { opacity: 75, name: "cheek" });
  k.circle(gx + gw * 0.82, gy + gh * 0.46, u * 2.4, "#ff8fb1", { opacity: 75, name: "cheek" });
  const conf: [number, number, string, number][] = [
    [0.14, 0.24, pal.accent, 24], [0.84, 0.12, "#ffffff", -28], [0.1, 0.44, "#ffffff", 40],
    [0.9, 0.36, pal.accent, -14], [0.24, 0.08, pal.accent2, 62], [0.78, 0.5, pal.accent2, 18],
  ];
  for (const [fx, fy, c, rot] of conf) k.rect(w * fx, h * fy, u * 5, u * 1.6, c, { rx: u * 0.8, rotation: rot, name: "confetti" });
  k.star(w * 0.72, h * 0.06, u * 5, u * 5, "#ffffff", 4, 0.4, { name: "sparkle" });
  k.star(w * 0.2, h * 0.52, u * 4, u * 4, pal.ink, 4, 0.4, { name: "sparkle" });
  const t = k.head("My Roommate Is a Ghost", m, h * 0.66, { size: u * 9.5, width: w - m * 2, align: "center", accent: { word: "Ghost", color: pal.accent }, name: "title" });
  k.body("Rent's due. So is he.", 0, k.below(t, u * 1.2), { size: u * 3.2, width: w, align: "center", color: pal.ink, weight: 500 });
  const by = h - u * 11;
  k.rect(0, by, w, u * 11, pal.ink, { name: "date bar" });
  k.eyebrow("In theaters May 2", m, by + u * 3.9, { size: u * 2.6, color: pal.bg });
  k.pill("PG-13", w - m, by + u * 2.6, { size: u * 2.6, anchor: "right", bg: pal.ink, color: pal.bg, stroke: pal.bg, strokeWidth: Math.max(1, u * 0.3), rx: u * 0.8 });
  return k.build();
}

/* Sci-fi one-sheet — ringed planet over a skyline */
function movieScifi(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("deep", "#060818", "#121633", "#ffffff", "#aab3dc", "#ffb36b", "#7f8cff", "#060818", true), "tech");
  const { m, u, pal } = k;
  k.bg(linear(180, "#04051a", "#1a1550", "#4b1f6e"));
  const r = rng(5);
  for (let i = 0; i < 46; i++) k.circle(r() * w, r() * h * 0.62, u * (0.15 + r() * 0.35), "#ffffff", { opacity: Math.round(35 + r() * 60), name: "star" });
  const cx = w / 2, cy = h * 0.32, R = w * 0.25;
  k.glow(cx, cy, R * 1.8, "#ff7a59", 0.32);
  k.circle(cx, cy, R, linear(150, "#ffd08a", "#ff6f61", "#6a2c91"), { name: "planet", shadow: softShadow(k, 1.6, "#ff6f61") });
  k.ellipse(cx - R * 1.7, cy - R * 0.26, R * 3.4, R * 0.52, "none", { stroke: "#ffd9b8", strokeWidth: Math.max(1, u * 0.7), rotation: -12, opacity: 85, name: "ring" });
  k.ellipse(cx - R * 1.9, cy - R * 0.32, R * 3.8, R * 0.64, "none", { stroke: "#ffd9b8", strokeWidth: Math.max(1, u * 0.25), rotation: -12, opacity: 45, name: "outer ring" });
  // skyline
  const top = h * 0.56, H = h * 0.2;
  let d = `M0 ${r1(H)}`, x = 0;
  const rs = rng(17);
  while (x < w) {
    const bw = u * (3.5 + rs() * 6), bt = H * (0.2 + rs() * 0.7);
    const x2 = Math.min(w, x + bw);
    d += ` L${r1(x)} ${r1(bt)} L${r1(x2)} ${r1(bt)}`;
    x = x2;
  }
  d += ` L${r1(w)} ${r1(H)} Z`;
  k.path(0, top, w, H, d, pal.bg, { name: "skyline" });
  k.rect(w * 0.62, top - H * 0.2, u * 1.2, H * 0.6, pal.bg, { name: "spire" });
  k.rect(0, top + H - 1, w, h - top - H + 1, pal.bg, { name: "ground" });
  k.eyebrow("A June Okafor film", 0, m * 0.8, { size: u * 2.2, width: w, align: "center", color: pal.muted });
  const t = k.fit("FARLIGHT", m, h * 0.79, u * 14, { size: u * 13, width: w - m * 2, align: "center", font: k.pair.display, weight: 800, color: pal.ink, tracking: 0.08, name: "title" });
  const s = k.body("The last city left the map.", 0, k.below(t, u * 1), { size: u * 2.8, width: w, align: "center", color: pal.muted });
  k.eyebrow("December 19  ·  IMAX 3D", 0, k.below(s, u * 2.4), { size: u * 2.2, width: w, align: "center", color: pal.accent });
  return k.build();
}

// ---------- album sleeves ----------

/* Neon pop LP — full-bleed paint texture, huge title */
function albumNeonPop(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("voltage", "#1a0012", "#2a0620", "#ffffff", "#ffd0e4", "#ffe14d", "#ff2e88", "#1a0012", true), F("voltage", "Bricolage Grotesque", 800, "Outfit", 400, 600, 0.18));
  const { m, u, pal } = k;
  k.bg();
  k.photo("texture3", 0, 0, w, h, { name: "neon paint", zoom: 1.15 });
  k.scrim(0, h * 0.4, w, h * 0.6, pal.bg, "bottom", 0.9);
  k.scrim(0, 0, w, h * 0.25, pal.bg, "top", 0.6);
  k.rect(u * 3.5, u * 3.5, w - u * 7, h - u * 7, "none", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.3), opacity: 70, name: "frame" });
  k.eyebrow("Mira Sol", m, m, { size: u * 2.6, color: "#ffffff" });
  k.text("LP  ·  2026", w - m, m, { size: u * 2.6, font: k.pair.body, weight: 600, color: "#ffffff", align: "right", tracking: 0.18 });
  const t = k.fit("VOLTAGE", m - u * 0.6, h * 0.6, u * 22, { size: u * 24, width: w - m * 2 + u, font: k.pair.display, weight: 800, color: "#ffffff", tracking: -0.03, name: "title" });
  const s = k.body("12 tracks  ·  out Friday", m, k.below(t, u * 1.2), { size: u * 2.6, color: "#ffffff", weight: 500 });
  k.pill("NEW ALBUM", w - m, k.top(s) - u * 0.8, { size: u * 2.6, anchor: "right", bg: pal.accent, color: pal.onAccent });
  return k.build();
}

/* Xerox rock LP — paper, misregistered photo, tape, heavy title */
function albumRock(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("xerox", "#ecebe6", "#ffffff", "#111111", "#4a4a48", "#d62828", "#111111", "#ffffff"), "heavy");
  const { m, u, pal } = k;
  k.bg();
  k.dots(u * 2, u * 2, 48, 48, w / 48, u * 0.12, "#111111", { opacity: 14, name: "grain" });
  const ph = h * 0.52;
  k.rect(m + u * 1.8, m + u * 1.8, w - m * 2, ph, pal.accent, { name: "misprint" });
  const photo = k.photo("concert2", m, m, w - m * 2, ph, { name: "band on stage" });
  k.rect(m - u * 4, m - u * 1, u * 14, u * 3.6, "#f1e4bf", { rotation: -32, opacity: 88, name: "tape" });
  k.rect(w - m - u * 10, m - u * 1, u * 14, u * 3.6, "#f1e4bf", { rotation: 30, opacity: 88, name: "tape" });
  const t = k.fit("FEEDBACK", m, k.below(photo, u * 5), u * 18, { size: u * 18, width: w - m * 2, font: k.pair.display, color: pal.ink, tracking: -0.02, name: "title" });
  const p = k.pill("STATIC BLOOM", m, k.below(t, u * 1.6), { size: u * 2.6, bg: pal.accent, color: "#ffffff", rx: 0 });
  k.text("DEBUT LP  ·  10 TRACKS", w - m, k.top(p.box) + (p.h - u * 2.6 * 1.2) / 2, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink, align: "right", tracking: 0.08 });
  return k.build();
}

/* Rap mixtape — night city with green wash, stacked condensed title, sticker */
function albumMixtape(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("concrete", "#0b0f0c", "#161d18", "#ffffff", "#c3cec6", "#9dff4a", "#ffd23f", "#0b0f0c", true), F("graf", "League Gothic", 400, "Inter", 400, 700, 0.18));
  const { m, u, pal } = k;
  k.bg();
  k.photo("city2", 0, 0, w, h, { name: "city at night", zoom: 1.15 });
  k.rect(0, 0, w, h, "#0b2a14", { opacity: 40, name: "green wash" });
  k.scrim(0, h * 0.25, w, h * 0.75, "#050805", "bottom", 0.96);
  k.scrim(0, 0, w, h * 0.22, "#050805", "top", 0.55);
  k.head("KANO", m, m - u * 1.5, { size: u * 10, color: "#ffffff", tracking: 0.06, name: "artist" });
  k.badge(w - m - u * 9, m + u * 7, u * 9, "VOL.\n2", { size: u * 4.4, bg: pal.accent, color: pal.onAccent });
  const t1 = k.head("CONCRETE", m, h * 0.38, { size: u * 21, color: "#ffffff", name: "title a" });
  const t2 = k.head("PSALMS", m, k.below(t1, -u * 4), { size: u * 21, color: pal.accent, name: "title b" });
  k.body("The mixtape  ·  14 cuts  ·  out now", m, k.below(t2, u * 1.4), { size: u * 2.6, color: "#e6efe8", weight: 600 });
  const bx = w - m - u * 17, by = h - m - u * 7;
  k.rect(bx, by, u * 17, u * 7, "#ffffff", { name: "advisory box" });
  k.rect(bx + u * 0.6, by + u * 0.6, u * 15.8, u * 5.8, "#111111", { name: "advisory inner" });
  k.text("EXPLICIT", bx, by + u * 2, { size: u * 2.5, font: k.pair.body, weight: 800, color: "#ffffff", width: u * 17, align: "center", tracking: 0.12 });
  return k.build();
}

/* Jazz LP — Blue Note style: toned club photo, gold rule, serif title */
function albumJazz(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("bluehour", "#0f1e3a", "#17294d", "#f3ead8", "#aebad0", "#e0a948", "#3f6ad8", "#0f1e3a", true), "classic");
  const { m, u, pal } = k;
  k.bg();
  const ph = h * 0.56;
  k.photo("restaurant2", 0, 0, w, ph, { name: "club room" });
  k.rect(0, 0, w, ph, linear(180, ["#0f1e3a", 0, 0.35], ["#0f1e3a", 1, 0.7]), { name: "blue tone" });
  k.rect(0, ph, w, u * 1.4, pal.accent, { name: "gold rule" });
  k.rect(0, ph + u * 1.4, w * 0.38, u * 1.4, pal.ink, { name: "cream rule" });
  k.badge(w - m - u * 10, ph + u * 0.7, u * 10, "LIVE", { size: u * 4.4, bg: pal.accent, color: pal.onAccent, shadow: softShadow(k, 1) });
  const e = k.eyebrow("Blue Hour Quartet", m, ph + u * 8, { size: u * 2.4, color: pal.accent });
  const t = k.head("Last Set", m, k.below(e, u * 0.8), { size: u * 16, color: pal.ink, name: "title" });
  k.body("Recorded live at The Lantern  ·  8 tracks", m, k.below(t, u * 0.6), { size: u * 2.4, color: pal.muted });
  return k.build();
}

/* Classical LP — cream, music staff through a ringed disc, Bodoni numerals */
function albumClassical(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("score", "#f3ede1", "#fbf7ef", "#1c1a15", "#5d5546", "#7d5d24", "#1f3a34", "#ffffff"), "fashion");
  const { m, u, pal } = k;
  k.bg();
  const cx = w * 0.7, cy = h * 0.32, R = w * 0.2;
  for (let i = 0; i < 5; i++) k.hr(0, cy - u * 8 + i * u * 4, w, pal.ink, Math.max(1, u * 0.15), { opacity: 22, name: "staff line" });
  for (let i = 3; i >= 1; i--) k.circle(cx, cy, R + i * u * 3.6, "none", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.22), opacity: 95 - i * 20, name: "ring" });
  k.circle(cx, cy, R, linear(135, "#2b4a42", "#16302a"), { name: "disc", shadow: softShadow(k, 1.2) });
  k.circle(cx, cy, u * 2.2, pal.bg, { name: "spindle" });
  k.circle(cx - R * 0.74, cy + R * 0.74, u * 5, "#c99a45", { name: "gold note" });
  const e = k.eyebrow("Nord Philharmonic", m, h * 0.5, { size: u * 2.4, color: pal.accent });
  const t1 = k.head("Symphony", m, k.below(e, u * 1.5), { size: u * 8, color: pal.ink });
  const t2 = k.head("No. 9", m, k.below(t1, -u * 1.5), { size: u * 20, color: pal.ink, accent: { word: "9", color: pal.accent }, name: "title" });
  k.body("Ludwig van Beethoven  ·  Elena Varga, conductor", m, k.below(t2, u * 1), { size: u * 2.4, color: pal.muted });
  return k.build();
}

// ---------- book covers ----------

/* Thriller — rainy night street, author on top, yellow-stripe title */
function bookThriller(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("nightbus", "#0a0d14", "#141a26", "#ffffff", "#b8c0cf", "#ffc629", "#5c76b8", "#0a0d14", true), F("bus", "Barlow Condensed", 800, "Inter", 400, 600, 0.2));
  const { m, u, pal } = k;
  k.bg();
  k.photo("city2", 0, 0, w, h, { name: "night street", focusX: 0.6 });
  k.scrim(0, 0, w, h * 0.36, pal.bg, "top", 0.92);
  k.scrim(0, h * 0.36, w, h * 0.64, pal.bg, "bottom", 0.97);
  const e = k.eyebrow("The no.1 bestseller", 0, m, { size: u * 2.3, width: w, align: "center", color: pal.accent });
  k.head("D. OSEI", 0, k.below(e, u * 1.4), { size: u * 9, width: w, align: "center", tracking: 0.12, color: "#ffffff", name: "author" });
  const t1 = k.head("THE NIGHT", m, h * 0.43, { size: u * 16, width: w - m * 2, align: "center", color: "#ffffff", name: "title a" });
  const t2 = k.head("BUS", m, k.below(t1, -u * 3), { size: u * 28, width: w - m * 2, align: "center", color: pal.accent, name: "title b" });
  k.rect(0, k.below(t2, u * 1), w, u * 0.8, pal.accent, { opacity: 85, name: "stripe" });
  const q = k.body("“Relentless. I missed my stop.”", m, k.below(t2, u * 4.5), { size: u * 3, width: w - m * 2, align: "center", color: "#ffffff" });
  k.body("The Harbor Review", m, k.below(q, u * 0.6), { size: u * 2.3, width: w - m * 2, align: "center", color: pal.muted });
  return k.build();
}

/* Romance novel — pastel rain, umbrella illustration, serif + script title */
function bookRomance(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("rain", "#f7e6e4", "#fff8f6", "#3a2030", "#6e4d5b", "#c2456e", "#7fa7c9", "#ffffff"), "modern");
  const { m, u, pal } = k;
  k.bg(linear(180, "#f6dde4", "#fbefe9"));
  k.blob(w * 0.18, h * 0.14, w * 0.26, "#f2c2cf", 3, { opacity: 70 });
  k.blob(w * 0.86, h * 0.42, w * 0.22, "#cfe0f0", 7, { opacity: 80 });
  const r = rng(11);
  for (let i = 0; i < 34; i++) k.rect(u * 3 + r() * (w - u * 6), u * 3 + r() * h * 0.5, u * 0.5, u * 4.5, pal.accent2, { rotation: 14, rx: u * 0.25, opacity: Math.round(45 + r() * 35), name: "rain" });
  const uw = w * 0.6, uh = uw * 0.42, ux = (w - uw) / 2, uy = h * 0.13;
  const hw = u * 6, hh = u * 32;
  k.path(w / 2 - hw, uy + uh * 0.6, hw, hh, `M${r1(hw)} 0 L${r1(hw)} ${r1(hh - u * 3)} C${r1(hw)} ${r1(hh + u * 0.6)} 0 ${r1(hh + u * 0.6)} 0 ${r1(hh - u * 3)}`, "none", { stroke: pal.ink, strokeWidth: u * 0.9, name: "handle" });
  k.path(ux, uy, uw, uh, canopyD(uw, uh), linear(90, "#c2456e", "#ee7d9a"), { name: "umbrella", shadow: softShadow(k, 1, "#7a1f3d") });
  strokes(k, [[w / 2, uy, ux + uw / 4, uy + uh], [w / 2, uy, ux + uw * 0.75, uy + uh], [w / 2, uy, w / 2, uy + uh]], shade(pal.accent, -0.3), Math.max(1, u * 0.3), { opacity: 45, name: "ribs" });
  k.circle(w / 2, uy - u * 0.6, u * 1.1, pal.ink, { name: "tip" });
  const pud = k.ellipse(w / 2 - u * 16, uy + uh * 0.6 + hh + u * 1.5, u * 32, u * 3, pal.accent2, { opacity: 35, name: "puddle" });
  const t1 = k.head("One Rainy", m, k.below(pud, u * 4), { size: u * 14, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  const t2 = k.text("August", m, k.below(t1, -u * 3), { size: u * 15, font: "Pacifico", color: pal.accent, width: w - m * 2, align: "center", name: "script" });
  k.body("a novel", m, k.below(t2, u * 1.5), { size: u * 2.8, width: w - m * 2, align: "center", color: pal.muted });
  k.eyebrow("Hana Theo", 0, h - m - u * 3, { size: u * 2.8, width: w, align: "center", color: pal.ink, tracking: 0.32 });
  return k.build();
}

/* Fantasy — ember sky, glowing crown, jagged peaks, Cinzel */
function bookFantasy(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("throne", "#0d0f22", "#1a1c35", "#f6e7c1", "#c7b791", "#e8b04a", "#ff6a2b", "#0d0f22", true), "royal");
  const { m, u, pal } = k;
  k.bg(linear(180, "#0b0d20", "#22143a", "#5a1f1c"));
  k.glow(w / 2, h * 0.62, w * 0.7, "#ff6a2b", 0.5);
  const r = rng(7);
  for (let i = 0; i < 26; i++) k.circle(r() * w, h * 0.3 + r() * h * 0.45, u * (0.3 + r() * 0.7), r() > 0.5 ? "#ffb347" : "#ff6a2b", { opacity: Math.round(40 + r() * 50), name: "ember" });
  const CW = w * 0.46, CH = CW * 0.6, cx0 = (w - CW) / 2, cy0 = h * 0.37;
  k.glow(w / 2, cy0 + CH * 0.5, CW * 0.85, "#ffb347", 0.35);
  k.path(cx0, cy0, CW, CH, crownD(CW, CH), linear(180, "#ffe7a3", "#e0a240", "#a8621c"), { name: "crown", shadow: { color: "#ff6a2b", dx: 0, dy: 0, blur: Math.round(u * 4), opacity: 0.6 } });
  k.rect(cx0, cy0 + CH * 0.78, CW, CH * 0.22, linear(180, "#c98a2f", "#7a4012"), { name: "crown band" });
  for (const [fx, c] of [[0.22, "#3fb5a3"], [0.5, "#e8343a"], [0.78, "#3fb5a3"]] as const) k.circle(cx0 + CW * fx, cy0 + CH * 0.89, u * 1.6, c, { name: "gem" });
  for (const [px, py] of [[0, 0.28], [0.5, 0], [1, 0.28]]) k.circle(cx0 + CW * px, cy0 + CH * py, u * 1.8, "#ffe7a3", { name: "crown tip" });
  ridge(k, h * 0.6, 8, "#2a1530", 3, { depth: 0.55, name: "far peaks" });
  ridge(k, h * 0.72, 6, "#0c0b18", 9, { depth: 0.6, name: "near peaks" });
  k.rect(0, h * 0.9, w, h * 0.1, "#0c0b18", { name: "ground" });
  const e = k.eyebrow("Book one of the Ashen Crown", 0, m, { size: u * 2.2, width: w, align: "center", color: pal.accent });
  k.head("The Ember Throne", m, k.below(e, u * 2.5), { size: u * 10, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  const a = k.head("S. KIM", 0, h - m - u * 8.4, { size: u * 7, width: w, align: "center", tracking: 0.2, color: pal.ink, name: "author" });
  k.body("The epic new fantasy from the author of Saltglass", m, k.above(a, u * 2.2 * 1.25, u * 1.2), { size: u * 2.2, width: w - m * 2, align: "center", color: pal.muted });
  return k.build();
}

/* Sci-fi novel — abstract orb photo, coordinates, tracked Orbitron title */
function bookScifi(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("signal", "#0d1630", "#16224a", "#ffffff", "#b9c6e6", "#ff8a4c", "#a6c0d9", "#0d1630", true), F("signal", "Orbitron", 800, "Inter", 400, 600, 0.3));
  const { m, u, pal } = k;
  k.bg();
  const oy = h * 0.4;
  k.photo("texture1", 0, 0, w, h * 0.84, { name: "orb", focusY: 0.42 });
  k.scrim(0, h * 0.54, w, h * 0.3, pal.bg, "bottom", 1);
  k.scrim(0, 0, w, h * 0.16, pal.bg, "top", 0.7);
  k.rect(0, h * 0.84 - 1, w, h * 0.16 + 1, pal.bg, { name: "panel" });
  k.circle(w / 2, oy, w * 0.3, "none", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.25), dash: [3, 5], opacity: 70, name: "orbit" });
  strokes(k, [[w / 2, oy - w * 0.36, w / 2, oy - w * 0.25], [w / 2 + w * 0.25, oy, w / 2 + w * 0.36, oy]], "#ffffff", Math.max(1, u * 0.3), { opacity: 80, name: "crosshair" });
  k.eyebrow("J. Beck", 0, m * 0.7, { size: u * 3, width: w, align: "center", color: "#ffffff", tracking: 0.4 });
  const t = k.fit("SIGNAL LOSS", m, h * 0.7, u * 22, { size: u * 11, width: w - m * 2, align: "center", font: k.pair.display, weight: 800, color: pal.ink, tracking: 0.06, name: "title" });
  k.body("Eleven light-years out, the silence starts talking back.", m, k.below(t, u * 2.2), { size: u * 2.6, width: w - m * 2, align: "center", color: pal.muted });
  k.eyebrow("A novel", 0, h - m * 0.7 - u * 2.6, { size: u * 2.2, width: w, align: "center", color: pal.accent });
  return k.build();
}

/* Horror novel — forest road at dusk, distant light, Cormorant title */
function bookHorror(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("hollow", "#0a1111", "#142020", "#efe9df", "#a7b0aa", "#c8312b", "#e8b64c", "#ffffff", true), "luxe");
  const { m, u, pal } = k;
  k.bg();
  k.photo("nature4", 0, 0, w, h, { name: "forest road" });
  k.rect(0, 0, w, h, pal.bg, { opacity: 30, name: "shade" });
  k.scrim(0, 0, w, h * 0.38, pal.bg, "top", 0.92);
  k.scrim(0, h * 0.5, w, h * 0.5, pal.bg, "bottom", 0.97);
  k.glow(w / 2, h * 0.5, u * 9, pal.accent2, 0.75);
  k.rect(w / 2 - u * 0.9, h * 0.5 - u * 1.2, u * 1.8, u * 2.4, "#ffe2a0", { name: "window", rx: u * 0.2 });
  k.text("N. RUE", 0, m, { size: u * 3.4, font: k.pair.body, weight: 600, color: pal.ink, width: w, align: "center", tracking: 0.5, name: "author" });
  const t = k.head("The Hollow House", m, h * 0.6, { size: u * 13, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  k.hr(w / 2 - u * 5, k.below(t, u * 2.5), u * 10, pal.accent, Math.max(1, u * 0.35));
  k.body("Every door in it opens inward.", m, k.below(t, u * 5.5), { size: u * 2.6, width: w - m * 2, align: "center", color: pal.muted });
  k.eyebrow("A novel", 0, h - m - u * 2, { size: u * 2.2, width: w, align: "center", color: pal.ink });
  return k.build();
}

// ---------- games ----------

const VG = F("vanguard", "Oxanium", 800, "Inter", 400, 700, 0.2);

/* Game key art — moonlit skyline, HUD brackets, platform strip */
function gameCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("vanguard", "#070b1c", "#0f1630", "#ffffff", "#a9b7d9", "#3de0ff", "#ff3d7f", "#070b1c", true), VG);
  const { m, u, pal } = k;
  k.bg();
  k.photo("city1", 0, 0, w, h * 0.86, { name: "moonlit skyline", focusY: 0.4 });
  k.rect(0, 0, w, h * 0.86, linear(180, ["#070b1c", 0, 0.2], ["#1a2a7a", 0.45, 0.25], ["#070b1c", 1, 0.5]), { name: "cool grade" });
  k.scrim(0, h * 0.5, w, h * 0.36, pal.bg, "bottom", 0.96);
  k.scrim(0, 0, w, h * 0.2, pal.bg, "top", 0.6);
  const i = u * 3.5, L = u * 9, sw = Math.max(1, u * 0.45);
  for (const [cx, cy, sx, sy] of [[i, i, 1, 1], [w - i, i, -1, 1], [i, h - u * 14, 1, -1], [w - i, h - u * 14, -1, -1]]) {
    poly(k, [[cx, cy + L * sy], [cx, cy], [cx + L * sx, cy]], "none", { open: true, stroke: pal.accent, strokeWidth: sw, name: "hud corner" });
  }
  k.eyebrow("Season of the Iron Moon", 0, m, { size: u * 2.3, width: w, align: "center", color: pal.accent });
  const t1 = k.fit("STARFALL", m, h * 0.55, u * 16, { size: u * 15, width: w - m * 2, align: "center", font: k.pair.display, weight: 800, color: "#ffffff", name: "title a", shadow: { color: pal.accent, dx: 0, dy: 0, blur: Math.round(u * 3), opacity: 0.5 } });
  const t2 = k.fit("VANGUARD", m, k.below(t1, -u * 1), u * 9, { size: u * 8, width: w - m * 2, align: "center", font: k.pair.display, weight: 800, color: pal.accent, tracking: 0.32, name: "title b" });
  k.pill("PRE-ORDER NOW", w / 2, k.below(t2, u * 3), { size: u * 2.4, anchor: "center", bg: pal.accent2, color: pal.bg, rx: u * 0.6 });
  k.rect(0, h - u * 11, w, u * 11, pal.accent, { name: "platform strip" });
  k.text("PS5   ·   XBOX SERIES X|S   ·   PC          FEB 20", 0, h - u * 7.1, { size: u * 2.4, font: k.pair.body, weight: 800, color: pal.bg, width: w, align: "center", tracking: 0.1 });
  return k.build();
}

/* Game disc face — silver disc with rainbow sheen, hub, rating box */
function discFace(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("disc", "#101217", "#1b1e25", "#ffffff", "#9aa3b2", "#3de0ff", "#ff3d7f", "#101217", true), VG);
  const { u, pal } = k;
  k.bg(linear(135, "#1a1d26", "#0b0c10"));
  const cx = w / 2, cy = h / 2, R = w * 0.41;
  k.glow(cx, cy, R * 1.35, pal.accent, 0.16);
  k.circle(cx, cy, R, linear(135, "#f4f6fa", "#b8c0cc", "#eef1f6", "#9ea7b5", "#e7ebf1"), { name: "disc", shadow: softShadow(k, 1.8) });
  k.circle(cx, cy, R * 0.99, linear(60, ["#ff8ad8", 0, 0], ["#8ad8ff", 0.42, 0.32], ["#fff59a", 0.55, 0.28], ["#ff8ad8", 1, 0]), { name: "sheen" });
  k.circle(cx, cy, R * 0.34, "#d5dbe3", { stroke: "#9ea7b5", strokeWidth: Math.max(1, u * 0.3), name: "label ring" });
  k.circle(cx, cy, R * 0.2, "#c3cad4", { stroke: "#aab2be", strokeWidth: Math.max(1, u * 0.2), name: "hub" });
  k.circle(cx, cy, R * 0.1, pal.bg, { name: "hole" });
  const t = k.text("STARFALL", cx - R * 0.65, cy - R * 0.74, { size: u * 7.5, font: k.pair.display, weight: 800, color: "#101217", width: R * 1.3, align: "center", name: "title" });
  k.text("VANGUARD", cx - R * 0.65, k.below(t, -u * 0.6), { size: u * 3.4, font: k.pair.display, weight: 800, color: "#1d2a55", width: R * 1.3, align: "center", tracking: 0.3 });
  const by = cy + R * 0.48;
  const rb = k.rect(cx - R * 0.62, by, u * 7, u * 9, "#101217", { rx: u * 0.8, name: "rating box" });
  k.text("T", k.left(rb), by + u * 0.6, { size: u * 5.4, font: k.pair.display, weight: 800, color: "#ffffff", width: u * 7, align: "center" });
  k.text("TEEN", k.left(rb), by + u * 6.4, { size: u * 1.9, font: k.pair.body, weight: 700, color: "#ffffff", width: u * 7, align: "center" });
  k.text("DISC 1", cx, by + u * 1.2, { size: u * 2.4, font: k.pair.body, weight: 700, color: "#101217", align: "center", tracking: 0.2 });
  k.text("PS5", cx + R * 0.62, by + u * 1.2, { size: u * 3.4, font: k.pair.display, weight: 800, color: "#101217", align: "right" });
  return k.build();
}

/* Launch poster — synthwave sun, perspective grid, neon type */
function gamePoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("synth", "#0d0221", "#1b0838", "#ffffff", "#e4ccff", "#ff3dbe", "#ffd23f", "#0d0221", true), F("synth", "Monoton", 400, "Sora", 400, 600, 0.22));
  const { m, u, pal } = k;
  k.bg(linear(180, "#0d0221", "#2a0a4a", "#5b1466"));
  const r = rng(23);
  for (let i = 0; i < 36; i++) k.circle(r() * w, r() * h * 0.45, u * (0.15 + r() * 0.3), "#ffffff", { opacity: Math.round(35 + r() * 55), name: "star" });
  const hz = h * 0.62, R = w * 0.3, cx = w / 2, cy = hz - R * 0.25;
  k.glow(cx, cy, R * 1.7, pal.accent, 0.4);
  k.circle(cx, cy, R, linear(180, "#ffe45c", "#ff7a3d", "#ff2f9a"), { name: "sun" });
  for (let i = 0; i < 6; i++) {
    const y = cy + R * 0.1 + i * R * 0.16, hh = u * (0.6 + i * 0.45);
    const dy = Math.abs(y + hh / 2 - cy), half = Math.sqrt(Math.max(0, R * R - dy * dy)) + u;
    if (y + hh > hz) break;
    k.rect(cx - half, y, half * 2, hh, "#43105a", { name: "sun stripe" });
  }
  k.rect(0, hz, w, h - hz, "#12002a", { name: "floor" });
  const segs: [number, number, number, number][] = [];
  const fh = h - hz;
  for (let i = 1; i <= 9; i++) {
    const y = hz + fh * (i / 9) ** 2;
    segs.push([0, y, w, y]);
  }
  for (let j = -9; j <= 9; j++) {
    const xb = cx + j * w * 0.16;
    let ex = xb, ey = h;
    if (xb < 0 || xb > w) {
      const edge = xb < 0 ? 0 : w;
      const t = (edge - cx) / (xb - cx);
      ex = edge;
      ey = hz + fh * t;
    }
    segs.push([cx, hz, ex, ey]);
  }
  strokes(k, segs, pal.accent, Math.max(1, u * 0.3), { opacity: 70, name: "grid" });
  k.rect(0, hz - u * 0.3, w, u * 0.6, "#ff9ce6", { name: "horizon" });
  const e = k.eyebrow("Pre-order the Chrome Pack", 0, m, { size: u * 2.3, width: w, align: "center", color: "#ffffff" });
  k.fit("NEON DRIFT", m, k.below(e, u * 3), u * 14, { size: u * 11, width: w - m * 2, align: "center", font: k.pair.display, color: "#ffe9ff", name: "title", shadow: { color: pal.accent, dx: 0, dy: 0, blur: Math.round(u * 2.5), opacity: 0.9 } });
  const p = k.pill("OUT FEB 20", w / 2, hz + fh * 0.36, { size: u * 3.6, anchor: "center", bg: pal.accent2, color: pal.bg, weight: 700 });
  k.text("PS5  ·  XBOX SERIES X|S  ·  PC", 0, k.top(p.box) + p.h + u * 3.5, { size: u * 2.3, font: k.pair.body, weight: 600, color: "#ffffff", width: w, align: "center", tracking: 0.12 });
  return k.build();
}

// ---------- comics ----------

const COMIC = F("comic", "Bangers", 400, "Comic Neue", 700, 700, 0.06);

/* Comic cover — masthead, starburst, halftone, comet hero */
function comicCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("comic", "#ffd23f", "#ffffff", "#111111", "#3a3020", "#e63946", "#1d4ed8", "#ffffff"), COMIC);
  const { m, u, pal } = k;
  const sw = Math.max(1, u * 0.7);
  k.bg();
  k.dots(0, h * 0.2, 28, 30, w / 27, u * 0.9, "#f0a500", { opacity: 55, name: "halftone" });
  const hx = w * 0.42, hy = h * 0.56;
  k.star(hx - w * 0.5, hy - w * 0.5, w, w, "#ff8a1a", 18, 0.66, { name: "burst" });
  k.star(hx - w * 0.36, hy - w * 0.36, w * 0.72, w * 0.72, "#ffe27a", 14, 0.7, { name: "inner burst" });
  // comet tail: wedges from the head to the top-right
  const tx = w * 1.02, ty = h * 0.2;
  const ang = Math.atan2(ty - hy, tx - hx), nx = -Math.sin(ang), ny = Math.cos(ang);
  for (const [wd, c] of [[u * 10, "#ffffff"], [u * 6, "#8fd3ff"]] as const) {
    poly(k, [[hx + nx * wd, hy + ny * wd], [tx + nx * u, ty + ny * u], [tx - nx * u, ty - ny * u], [hx - nx * wd, hy - ny * wd]], linear(45, [c, 0, 1], [c, 1, 0]), { name: "tail" });
  }
  k.circle(hx, hy, u * 11, "#ffffff", { stroke: pal.ink, strokeWidth: sw, name: "comet head" });
  k.circle(hx, hy, u * 7.5, pal.accent2, { stroke: pal.ink, strokeWidth: sw, name: "emblem" });
  k.text("C", hx - u * 7.5, hy - u * 5.2, { size: u * 9, font: k.pair.display, color: "#ffffff", width: u * 15, align: "center", name: "emblem letter" });
  // masthead
  const mh = h * 0.2;
  k.rect(0, 0, w, mh, pal.accent, { name: "masthead" });
  k.rect(0, mh, w, u * 0.8, pal.ink, { name: "masthead rule" });
  const ib = k.rect(w - m - u * 13, m * 0.6, u * 13, u * 13, "#ffffff", { stroke: pal.ink, strokeWidth: sw, name: "issue box" });
  const no = k.text("No.1", k.left(ib), k.top(ib) + u * 1.6, { size: u * 5.4, font: k.pair.display, color: pal.ink, width: u * 13, align: "center" });
  k.text("$3.99", k.left(ib), k.below(no, u * 0.2), { size: u * 2.2, font: k.pair.body, weight: 700, color: pal.ink, width: u * 13, align: "center" });
  k.fit("CAPTAIN COMET", m * 0.6, mh / 2 - u * 6.5, u * 13, { size: u * 12, width: w - m * 0.6 - u * 17 - m, font: k.pair.display, color: "#ffffff", tracking: 0.02, name: "title", shadow: { color: pal.ink, dx: Math.round(u * 0.7), dy: Math.round(u * 0.7), blur: 0, opacity: 1 } });
  // caption + burst badge
  const cb = k.rect(m * 0.6, h * 0.8, w * 0.5, u * 10, "#ffffff", { stroke: pal.ink, strokeWidth: sw, name: "caption box" });
  k.text("THE ORIGIN — RETOLD!", k.left(cb) + u * 2.5, k.top(cb) + u * 2.8, { size: u * 3.6, font: k.pair.body, weight: 700, color: pal.ink, name: "caption" });
  const bx = w - m - u * 11, by = h * 0.83;
  k.star(bx - u * 12, by - u * 12, u * 24, u * 24, "#ffffff", 12, 0.78, { stroke: pal.ink, strokeWidth: sw, name: "badge burst" });
  k.text("FIRST\nISSUE!", bx - u * 8, by - u * 4.6, { size: u * 3.6, font: k.pair.display, color: "#c8102e", width: u * 16, align: "center" });
  k.text("ALL-NEW  ·  32 PAGES  ·  NOVEMBER 2026", m * 0.6, h - m * 0.6 - u * 2.6, { size: u * 2.2, font: k.pair.body, weight: 700, color: pal.ink });
  return k.build();
}

/* Comic strip — three panels: caption + shout, KRAKOOM burst, quiet beat */
function comicPanels(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("strip", "#111111", "#ffffff", "#111111", "#3a3a3a", "#e63946", "#1d4ed8", "#ffffff", true), COMIC);
  const { u, pal } = k;
  const m = u * 4, g = u * 2.4, sw = Math.max(1, u * 0.8);
  k.bg("#111111");
  const pw = (w - m * 2 - g * 2) / 3, ph = h - m * 2;
  const px = (i: number) => m + i * (pw + g);
  // panel 1 — sky, skyline, speech bubble
  k.rect(px(0), m, pw, ph, linear(180, "#7cc8ff", "#e3f4ff"), { stroke: "#000000", strokeWidth: sw, name: "panel 1" });
  const r = rng(31);
  let x = px(0) + sw;
  while (x < px(0) + pw - sw) {
    const bw = u * (4 + r() * 5), bh = ph * (0.12 + r() * 0.2);
    const x2 = Math.min(px(0) + pw - sw, x + bw);
    k.rect(x, m + ph - sw / 2 - bh, x2 - x, bh, "#2b4a8f", { name: "building" });
    x = x2 + u * 0.5;
  }
  const cap = k.rect(px(0) + sw, m + sw, pw - sw * 2, u * 9, "#ffe27a", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.5), name: "caption box" });
  k.text("MEANWHILE, ON PIER 9…", k.left(cap), k.top(cap) + u * 2.6, { size: u * 3.2, font: k.pair.body, weight: 700, color: pal.ink, width: pw - sw * 2, align: "center" });
  const b1x = px(0) + pw / 2, b1y = m + ph * 0.5;
  poly(k, [[b1x - u * 5, b1y + u * 7], [b1x - u * 10, b1y + u * 16], [b1x + u * 2, b1y + u * 7]], "#ffffff", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.5), name: "bubble tail" });
  k.ellipse(b1x - pw * 0.42, b1y - u * 9, pw * 0.84, u * 18, "#ffffff", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.5), name: "speech bubble" });
  k.text("LOOK OUT!", b1x - pw * 0.3, b1y - u * 4.2, { size: u * 7, font: k.pair.display, color: pal.ink, width: pw * 0.6, align: "center" });
  // panel 2 — burst
  k.rect(px(1), m, pw, ph, pal.accent, { stroke: "#000000", strokeWidth: sw, name: "panel 2" });
  const c2 = px(1) + pw / 2, s2 = Math.min(pw, ph) * 0.92;
  k.star(c2 - s2 / 2, m + ph / 2 - s2 / 2, s2, s2, "#ffd23f", 16, 0.62, { stroke: "#000000", strokeWidth: Math.max(1, u * 0.5), name: "sfx burst" });
  k.text("KRAKOOM!", px(1), m + ph / 2 - u * 6.5, { size: u * 10, font: k.pair.display, color: pal.ink, width: pw, align: "center", name: "sfx" });
  // panel 3 — halftone night, thought bubble
  k.rect(px(2), m, pw, ph, pal.accent2, { stroke: "#000000", strokeWidth: sw, name: "panel 3" });
  k.dots(px(2) + u * 2, m + u * 2, 12, 15, (pw - u * 4) / 12, u * 0.8, "#4f7cf0", { opacity: 80, name: "halftone" });
  const c3 = px(2) + pw / 2;
  k.circle(c3 + pw * 0.22, m + ph * 0.78, u * 3, "#ffffff", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.4), name: "thought dot" });
  k.circle(c3 + pw * 0.12, m + ph * 0.66, u * 4.4, "#ffffff", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.4), name: "thought dot" });
  k.ellipse(c3 - pw * 0.42, m + ph * 0.18, pw * 0.84, ph * 0.4, "#ffffff", { stroke: "#000000", strokeWidth: Math.max(1, u * 0.5), name: "thought bubble" });
  k.text("Is it… over?", c3 - pw * 0.32, m + ph * 0.38 - u * 3, { size: u * 5, font: k.pair.display, color: pal.ink, width: pw * 0.64, align: "center" });
  return k.build();
}

/* Manga volume — paper, moon photo in a circle, red volume band */
function mangaCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("manga", "#f4f1ea", "#ffffff", "#141414", "#55524c", "#d62828", "#141414", "#ffffff"), "impact");
  const { m, u, pal } = k;
  k.bg();
  k.dots(m * 0.6, m * 0.6, 14, 14, u * 3, u * 0.55, pal.ink, { opacity: 22, name: "screentone" });
  const R = w * 0.35, cx = w * 0.42, cy = h * 0.36;
  k.circle(cx + u * 2, cy + u * 2, R, pal.ink, { name: "moon shadow" });
  k.photo("city1", cx - R, cy - R, R * 2, R * 2, { shape: "circle", name: "moon over the city", focusX: 0.5, focusY: 0.5 });
  const bw = u * 13, bx = w - m * 0.6 - bw;
  k.rect(bx, 0, bw, h * 0.64, pal.accent, { name: "volume band" });
  const v = k.text("VOL.", bx, h * 0.64 - u * 20,{ size: u * 3, font: k.pair.body, weight: 700, color: "#ffffff", width: bw, align: "center", tracking: 0.2 });
  k.text("03", bx, k.below(v, u * 0.2), { size: u * 11, font: k.pair.display, color: "#ffffff", width: bw, align: "center" });
  strokes(k, [[m * 0.6, h * 0.71, w - m * 0.6, h * 0.71]], pal.ink, Math.max(1, u * 0.35), { name: "rule" });
  const t = k.fit("MOONSHADOW", m * 0.6, h * 0.73, u * 17,{ size: u * 17, width: w - m * 1.2, font: k.pair.display, color: pal.ink, name: "title" });
  k.body("Story & art by Rei Aono", m * 0.6, k.below(t, u * 1.4), { size: u * 3, color: pal.ink, weight: 600 });
  k.text("THE HIT MOONLIT MYSTERY", m * 0.6, h - m * 0.6 - u * 2.6, { size: u * 2.3, font: k.pair.body, weight: 600, color: shade(pal.accent, -0.15), tracking: 0.16 });
  return k.build();
}

/* Anime key visual — dusk gradient, shooting stars, hills with two figures */
function animePoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("dusk", "#141a45", "#1f2660", "#ffffff", "#d9d3f5", "#ffc7a1", "#ff8fb1", "#141a45", true), "grotesk");
  const { m, u, pal } = k;
  k.bg(linear(180, "#141a45", "#4b3a8c", "#c46fa8", "#ffb59a"));
  const r = rng(41);
  for (let i = 0; i < 40; i++) k.circle(r() * w, r() * h * 0.45, u * (0.15 + r() * 0.3), "#ffffff", { opacity: Math.round(40 + r() * 55), name: "star" });
  for (const [fx, fy] of [[0.2, 0.12], [0.55, 0.3], [0.12, 0.38]]) k.star(w * fx, h * fy, u * 3, u * 3, "#ffffff", 4, 0.35, { name: "twinkle" });
  for (const [fx, fy, len] of [[0.18, 0.18, 24], [0.48, 0.08, 30], [0.08, 0.3, 18]]) {
    k.rect(w * fx, h * fy, u * len, u * 0.45, linear(90, ["#ffffff", 0, 0], ["#ffffff", 1, 0.95]), { rotation: 28, rx: u * 0.2, name: "shooting star" });
  }
  k.glow(w * 0.76, h * 0.2, w * 0.24, "#fff4e0", 0.5);
  k.circle(w * 0.76, h * 0.2, w * 0.1, "#fff4e0", { name: "moon" });
  ridge(k, h * 0.56, 4, "#7a4a96", 12, { smooth: true, depth: 0.32, name: "far hills" });
  ridge(k, h * 0.62, 5, "#3a2a6b", 29, { smooth: true, depth: 0.25, name: "mid hills" });
  const fy = h * 0.69;
  k.path(0, fy, w, h - fy, `M0 ${r1(h - fy)} L0 ${r1(u * 6)} C${r1(w * 0.3)} ${r1(-u * 2)} ${r1(w * 0.6)} ${r1(-u * 2)} ${r1(w)} ${r1(u * 8)} L${r1(w)} ${r1(h - fy)} Z`, pal.bg, { name: "near hill" });
  for (const [dx, hh] of [[-u * 2.6, u * 7.2], [u * 2.6, u * 6.4]]) {
    const fx = w * 0.42 + dx;
    k.circle(fx, fy - hh - u * 1.2, u * 1.5, pal.bg, { name: "figure head" });
    k.rect(fx - u * 1.5, fy - hh, u * 3, hh + u * 1.5, pal.bg, { rx: u * 1.2, name: "figure body" });
  }
  const e = k.eyebrow("An original anime series", 0, h * 0.76, { size: u * 2.3, width: w, align: "center", color: pal.accent });
  const t = k.head("The Night Stars Fell", m, k.below(e, u * 1.5), { size: u * 8, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  k.body("12 episodes  ·  streaming April 4", 0, k.below(t, u * 1.5), { size: u * 2.6, width: w, align: "center", color: pal.muted });
  return k.build();
}

// ---------- TV ----------

/* Series poster — harbor skyline, cast billing, network bug */
function tvPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("harbor", "#0c1418", "#16222a", "#f4efe6", "#a9b6bd", "#f2b705", "#5fa8c9", "#0c1418", true), "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.photo("city4", 0, 0, w, h * 0.74, { name: "harbor skyline" });
  k.scrim(0, h * 0.3, w, h * 0.44, pal.bg, "bottom", 1);
  k.scrim(0, 0, w, h * 0.2, pal.bg, "top", 0.8);
  k.eyebrow("June Okafor      Sara Kim      Theo Marsh", 0, m * 0.8, { size: u * 2.2, width: w, align: "center", color: "#ffffff" });
  const e = k.eyebrow("New season  ·  Fridays", 0, h * 0.5,{ size: u * 2.2, width: w, align: "center", color: pal.accent });
  const t = k.head("A Harbor Story", m, k.below(e, u * 1.5), { size: u * 12, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  k.body("Every family keeps its secrets below the waterline.", m, k.below(t, u * 1.5), { size: u * 2.8, width: w - m * 2, align: "center", color: pal.muted });
  k.hr(m, h - m - u * 8, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 25 });
  k.text("ALL EPISODES STREAMING", m, h - m - u * 3.6, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.ink, tracking: 0.14 });
  k.pill("NORD+", w - m, h - m - u * 5, { size: u * 2.6, anchor: "right", bg: pal.accent, color: pal.bg, weight: 800, rx: u * 0.8 });
  return k.build();
}

/* Episode title card (YouTube) — black panel, gold sigil, bridge photo */
function titleCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("slate", "#0b0b0d", "#16161a", "#f5f1e6", "#a9a397", "#c9a24b", "#7a2e2e", "#0b0b0d", true), "elegant");
  const { m, u, pal } = k;
  k.bg();
  k.photo("city3", w * 0.42, 0, w * 0.58, h, { name: "night bridge" });
  k.scrim(w * 0.42, 0, w * 0.32, h, pal.bg, "left", 1);
  k.scrim(w * 0.42, h * 0.6, w * 0.58, h * 0.4, pal.bg, "bottom", 0.6);
  k.circle(m + u * 5, m + u * 5, u * 5, "none", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.4), name: "sigil ring" });
  k.text("H", m, m + u * 1.4, { size: u * 6, font: k.pair.display, weight: 700, color: pal.accent, width: u * 10, align: "center", name: "sigil" });
  k.text("HARBOR", m + u * 13, m + u * 3, { size: u * 3.6, font: k.pair.display, weight: 700, color: pal.ink, tracking: 0.3, name: "wordmark" });
  const e = k.eyebrow("Season 2  ·  Episode 4", m, h * 0.34,{ size: u * 3, color: pal.accent });
  const t = k.head("The Tide Keeps Receipts", m, k.below(e, u * 2), { size: u * 13, width: w * 0.55, color: pal.ink, name: "title" });
  const pb = k.circle(m + u * 4, k.below(t, u * 7), u * 4, pal.accent, { name: "play button" });
  k.polygon(k.left(pb) + u * 2.6, k.top(pb) + u * 2.2, u * 3.6, u * 3.6, pal.bg, 3, { rotation: 90, name: "play icon" });
  k.body("Streaming now  ·  52 min", m + u * 11, k.top(pb) + u * 2.3, { size: u * 2.8, color: pal.ink, weight: 600 });
  return k.build();
}

/* End credits — film-strip edges, gold roles, serif names */
function endCredits(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("credits", "#08090c", "#121318", "#ece7dc", "#8f8b83", "#c9a24b", "#5c6675", "#08090c", true), "luxe");
  const { m, u, pal } = k;
  k.bg();
  k.glow(w / 2, h * 0.08, w * 0.7, pal.accent, 0.12);
  k.rect(0, 0, u * 7, h, "#121318", { name: "film edge" });
  k.rect(w - u * 7, 0, u * 7, h, "#121318", { name: "film edge" });
  sprockets(k, u * 2.2, "#2a2c33");
  sprockets(k, w - u * 4.8, "#2a2c33");
  k.circle(w / 2, m + u * 4.5, u * 4.5, "none", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.3), name: "sigil ring" });
  k.text("H", 0, m + u * 1.3, { size: u * 5.4, font: k.pair.display, weight: 600, color: pal.accent, width: w, align: "center", name: "sigil" });
  const head = k.head("Harbor", 0, m + u * 10.5,{ size: u * 6.5, width: w, align: "center", color: pal.ink, tracking: 0.12, name: "title" });
  let prev: VecObject = k.eyebrow("A Nord Pictures production", 0, k.below(head, u * 0.6), { size: u * 2.2, width: w, align: "center", color: pal.muted });
  const rows: [string, string][] = [
    ["Directed by", "June Okafor"], ["Written by", "Sara Kim"], ["Starring", "Theo Marsh  ·  Ana Reyes"],
    ["Original score", "Glass Tides"], ["Director of photography", "Idris Vale"], ["Edited by", "Mira Sol"],
  ];
  prev = k.hr(w / 2 - u * 4, k.below(prev, u * 5), u * 8, pal.accent, Math.max(1, u * 0.2));
  for (const [role, name] of rows) {
    const rl = k.eyebrow(role, 0, k.below(prev, u * 3.6), { size: u * 2.2, width: w, align: "center", color: pal.accent });
    prev = k.head(name, m, k.below(rl, u * 0.7), { size: u * 4.6, width: w - m * 2, align: "center", color: pal.ink });
  }
  k.body("© 2026 Nord Pictures. All rights reserved.", 0, h - m * 0.8 - u * 2.4, { size: u * 2, width: w, align: "center", color: pal.muted });
  return k.build();
}

// ---------- podcasts ----------

/* True crime — typewriter title, red-toned portrait, redacted lines */
function podcastCrime(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("case", "#0e0e10", "#19191d", "#efe9dd", "#a29d94", "#ff4a4a", "#e8d9b0", "#ffffff", true), F("case", "Special Elite", 400, "Inter", 400, 700, 0.22));
  const { m, u, pal } = k;
  k.bg();
  const px = w * 0.44;
  k.photo("nature1", px, 0, w - px, h, { name: "dark forest", focusX: 0.55 });
  k.rect(px, 0, w - px, h, "#b3121b", { opacity: 30, name: "red tone" });
  k.scrim(px, 0, w * 0.32, h, pal.bg, "left", 1);
  k.scrim(px, h * 0.65, w - px, h * 0.35, pal.bg, "bottom", 0.75);
  const e = k.eyebrow("A true crime podcast", m, m, { size: u * 2.4, color: pal.accent });
  const t = k.fit("COLD-CASE FILES", m, k.below(e, u * 3), u * 26, { size: u * 10, width: w * 0.5, font: k.pair.display, color: pal.ink, name: "title" });
  const tag = k.rect(m, k.below(t, u * 4), u * 30, u * 7, "none", { stroke: pal.accent2, strokeWidth: Math.max(1, u * 0.3), dash: [4, 3], name: "case tag" });
  k.text("CASE NO. 0412-B", m, k.top(tag) + u * 2, { size: u * 2.6, font: k.pair.display, color: pal.accent2, width: u * 30, align: "center" });
  const ep = k.body("Ep. 12 — The Harbor Tapes", m, k.below(tag, u * 6), { size: u * 2.8, color: pal.ink, weight: 600 });
  for (const [i, fw] of [[0, 0.34], [1, 0.26], [2, 0.3]] as const) k.rect(m, k.below(ep, u * 2.4 + i * u * 3), w * fw, u * 1.6, "#2b2b31", { name: "redacted line" });
  k.body("New episodes every Thursday", m, h - m - u * 3.4, { size: u * 2.4, color: pal.muted });
  return k.build();
}

/* Comedy podcast — sunburst, illustrated mic, HA!s, chunky type */
function podcastComedy(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("giggle", "#ffd23f", "#fff3b8", "#1d1330", "#4d3e2a", "#ff4f8b", "#5b3df5", "#ffffff"), F("giggle", "Lilita One", 400, "Outfit", 500, 700, 0.14));
  const { m, u, pal } = k;
  k.bg();
  const cx = w / 2, cy = h * 0.36;
  k.star(cx - w * 0.44, cy - w * 0.44, w * 0.88, w * 0.88, "#ffe27a", 18, 0.78, { name: "sunburst" });
  k.circle(cx, cy, w * 0.27, pal.accent, { name: "pink sun" });
  // microphone
  const mw = w * 0.15, mh = w * 0.22, mx = cx - mw / 2, my = cy - mh * 0.72;
  k.path(cx - mw * 0.85, my + mh * 0.38, mw * 1.7, mh * 0.9, `M0 0 C0 ${r1(mh * 0.75)} ${r1(mw * 1.7)} ${r1(mh * 0.75)} ${r1(mw * 1.7)} 0`, "none", { stroke: pal.ink, strokeWidth: u * 1.2, name: "mic cradle" });
  k.rect(cx - u * 0.8, my + mh * 0.95, u * 1.6, mh * 0.42, pal.ink, { name: "mic stem" });
  k.rect(cx - u * 7, my + mh * 1.35, u * 14, u * 2.2, pal.ink, { rx: u * 1.1, name: "mic base" });
  k.rect(mx, my, mw, mh, pal.ink, { rx: mw / 2, name: "mic body", shadow: softShadow(k, 1, "#7a1f3d") });
  k.dots(mx + mw * 0.2, my + mh * 0.12, 4, 4, mw * 0.18, u * 0.6, "#ffd23f", { opacity: 75, name: "grille" });
  k.rect(mx, my + mh * 0.58, mw, u * 2.4, pal.accent2, { name: "mic band" });
  k.text("HA!", w * 0.12, h * 0.16, { size: u * 6, font: k.pair.display, color: pal.ink, rotation: -14 });
  k.text("HA HA!", w * 0.66, h * 0.5, { size: u * 6, font: k.pair.display, color: pal.ink, rotation: 10 });
  const t = k.head("The Giggle Circuit", m, h * 0.66, { size: u * 11, width: w - m * 2, align: "center", color: pal.ink, name: "title" });
  const p = k.pill("NEW EPISODES EVERY FRIDAY", w / 2, k.below(t, u * 2), { size: u * 2.6, anchor: "center", bg: pal.ink, color: pal.bg });
  k.body("with Dee Amari & Marco Bell", 0, k.top(p.box) + p.h + u * 2, { size: u * 2.6, width: w, align: "center", color: pal.ink, weight: 600 });
  return k.build();
}

/* News podcast — clean steel, round coffee photo, waveform */
function podcastNews(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "clean");
  const { m, u, pal } = k;
  k.bg();
  const R = w * 0.31, cx = w * 0.82, cy = h * 0.72;
  k.circle(cx, cy, R + u * 3, "none", { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.3), opacity: 35, name: "ring" });
  k.photo("coffee3", cx - R, cy - R, R * 2, R * 2, { shape: "circle", name: "morning coffee", shadow: softShadow(k, 1.2) });
  k.circle(cx - R * 0.78, cy - R * 0.78, u * 6, pal.accent2, { name: "sun" });
  const p = k.pill("DAILY  ·  6 AM", m, m, { size: u * 2.4, bg: pal.accent, color: "#ffffff" });
  const t = k.head("The Morning Wire", m, k.below(p.box, u * 4), { size: u * 12, width: w * 0.56, color: pal.ink, accent: { word: "Wire", color: pal.accent }, name: "title" });
  k.body("The news in 22 minutes. Zero shouting.", m, k.below(t, u * 2.5), { size: u * 3, width: w * 0.4, color: pal.muted });
  const r = rng(53);
  const bars = 16, bw = u * 1.2, gap = u * 1.1, base = h - m - u * 8;
  for (let i = 0; i < bars; i++) {
    const bh = u * (1.5 + r() * 6);
    k.rect(m + i * (bw + gap), base - bh / 2, bw, bh, i < 6 ? pal.accent : shade(pal.accent, 0.6), { rx: bw / 2, name: "wave bar" });
  }
  k.body("Apple Podcasts  ·  Spotify  ·  YouTube", m, h - m - u * 3, { size: u * 2.4, color: pal.ink, weight: 700 });
  return k.build();
}

/* Sports podcast — green-washed crowd, slanted lime band, heavy title */
function podcastSports(w: number, h: number): VecObject[] {
  const k = kit(w, h, P("pitch", "#06251b", "#0b3d2e", "#ffffff", "#c4e3d3", "#b8ff3d", "#ffffff", "#06251b", true), "heavy");
  const { m, u, pal } = k;
  k.bg();
  k.photo("concert3", 0, 0, w, h, { name: "celebrating fans" });
  k.rect(0, 0, w, h, pal.bg, { opacity: 55, name: "green wash" });
  k.scrim(0, h * 0.3, w, h * 0.7, pal.bg, "bottom", 0.95);
  k.eyebrow("The sports podcast  ·  Mondays", m, m, { size: u * 2.4, color: "#ffffff" });
  k.pill("EP. 200", w - m, m - u * 1, { size: u * 2.4, anchor: "right", bg: "#ffffff", color: pal.bg });
  const bh = u * 24, s = u * 5, by = h * 0.5;
  k.path(0, by, w, bh, `M0 ${r1(s)} L${r1(w)} 0 L${r1(w)} ${r1(bh - s)} L0 ${r1(bh)} Z`, pal.accent, { name: "lime band", shadow: softShadow(k, 1.2) });
  k.fit("EXTRA TIME", m, by + s + u * 0.6, bh - s * 2 - u, { size: u * 12, width: w - m * 2, align: "center", font: k.pair.display, color: pal.bg, name: "title" });
  const q = k.body("Finals preview with Coach Dara Lee", m, by + bh + u * 5, { size: u * 3, width: w - m * 2, align: "center", color: "#ffffff", weight: 600 });
  k.body("Listen wherever you get your podcasts", m, k.below(q, u * 1.2), { size: u * 2.4, width: w - m * 2, align: "center", color: pal.muted });
  return k.build();
}

/* Business podcast — sand, arch host photo, bar chart, serif title */
function podcastBusiness(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "modern");
  const { m, u, pal } = k;
  k.bg();
  const ax = w * 0.52, aw = w - ax - m, ah = h * 0.64;
  k.circle(ax + aw * 0.86, m + u * 3, u * 9, pal.accent2, { opacity: 85, name: "sun" });
  const arch = k.photo("portrait4", ax, m, aw, ah, { shape: "arch", name: "host portrait", focusY: 0.35 });
  k.body("with Nadia Brooks", ax, k.below(arch, u * 2), { size: u * 2.6, width: aw, align: "center", color: pal.muted });
  const e = k.eyebrow("A business podcast", m, m + u * 1, { size: u * 2.4, color: shade(pal.accent2, -0.15) });
  const t = k.head("The Ledger", m, k.below(e, u * 2.5), { size: u * 14, width: w * 0.38, color: pal.ink, name: "title" });
  k.body("Money, pricing and the people behind the numbers.", m, k.below(t, u * 2.5), { size: u * 2.6, width: w * 0.36, color: pal.muted });
  const base = h * 0.8, bw = u * 4.4, gap = u * 2.2;
  [0.3, 0.45, 0.4, 0.62, 0.9].forEach((f, i) => {
    const bh = u * 16 * f;
    k.rect(m + i * (bw + gap), base - bh, bw, bh, i === 4 ? pal.accent2 : pal.ink, { opacity: i === 4 ? 100 : 85, name: "bar" });
  });
  k.hr(m, base, u * 31, pal.ink, Math.max(1, u * 0.2));
  k.hr(m, h - m - u * 6.5, w - m * 2, pal.ink, Math.max(1, u * 0.15), { opacity: 30 });
  k.text("EP. 45 — Pricing, live", m, h - m - u * 3.4, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink });
  k.text("Every Tuesday", w - m, h - m - u * 3.4, { size: u * 2.6, font: k.pair.body, weight: 400, color: pal.ink, align: "right" });
  return k.build();
}

export const ENTERTAINMENT_TEMPLATES: Template[] = [
  { id: "ent-boom", name: "Iron Harbor action poster", presetId: "portrait", tags: ["movie", "poster", "action", "city", "cinematic"], palette: ["#0b0705", "#ff7a1a", "#ffc23d"], build: movieAction },
  { id: "ent-tide", name: "Summer romance poster", presetId: "portrait", tags: ["movie", "poster", "romance", "beach", "script"], palette: ["#2a1714", "#ffb38a", "#fff6ee"], build: movieRomance },
  { id: "ent-eyes", name: "Don't Answer horror poster", presetId: "portrait", tags: ["movie", "poster", "horror", "eyes", "dark"], palette: ["#060607", "#e01e2b", "#f2ede4"], build: movieHorror },
  { id: "ent-ghost", name: "Ghost roommate comedy", presetId: "portrait", tags: ["movie", "poster", "comedy", "illustration", "bright"], palette: ["#ffd23f", "#2ec4b6", "#c8104f"], build: movieComedy },
  { id: "ent-far", name: "Farlight sci-fi poster", presetId: "portrait", tags: ["movie", "poster", "scifi", "planet", "space"], palette: ["#04051a", "#ff6f61", "#ffd08a"], build: movieScifi },
  { id: "ent-neonpop", name: "Voltage pop album", presetId: "sq", tags: ["album", "cover", "pop", "neon", "music"], palette: ["#1a0012", "#ff2e88", "#ffe14d"], build: albumNeonPop },
  { id: "ent-rawk", name: "Feedback rock album", presetId: "sq", tags: ["album", "cover", "rock", "band", "xerox"], palette: ["#ecebe6", "#111111", "#d62828"], build: albumRock },
  { id: "ent-graf", name: "Concrete mixtape", presetId: "sq", tags: ["album", "mixtape", "hiphop", "rap", "city"], palette: ["#0b0f0c", "#9dff4a", "#ffffff"], build: albumMixtape },
  { id: "ent-blue", name: "Last Set jazz album", presetId: "sq", tags: ["album", "cover", "jazz", "live", "blue"], palette: ["#0f1e3a", "#e0a948", "#f3ead8"], build: albumJazz },
  { id: "ent-maestro", name: "Symphony No. 9 album", presetId: "sq", tags: ["album", "cover", "classical", "orchestra", "elegant"], palette: ["#f3ede1", "#1f3a34", "#7d5d24"], build: albumClassical },
  { id: "ent-bus", name: "Night Bus thriller cover", presetId: "a5", tags: ["book", "cover", "thriller", "night", "city"], palette: ["#0a0d14", "#ffc629", "#ffffff"], build: bookThriller },
  { id: "ent-august", name: "Rainy August novel cover", presetId: "a5", tags: ["book", "cover", "romance", "pastel", "illustration"], palette: ["#f6dde4", "#c2456e", "#7fa7c9"], build: bookRomance },
  { id: "ent-throne", name: "Ember Throne fantasy cover", presetId: "a5", tags: ["book", "cover", "fantasy", "crown", "epic"], palette: ["#0b0d20", "#e8b04a", "#ff6a2b"], build: bookFantasy },
  { id: "ent-signal", name: "Signal Loss sci-fi cover", presetId: "a5", tags: ["book", "cover", "scifi", "space", "minimal"], palette: ["#0d1630", "#a6c0d9", "#ff8a4c"], build: bookScifi },
  { id: "ent-hollow", name: "Hollow House horror cover", presetId: "a5", tags: ["book", "cover", "horror", "forest", "dark"], palette: ["#0a1111", "#efe9df", "#c8312b"], build: bookHorror },
  { id: "ent-vanguard", name: "Starfall game key art", presetId: "portrait", tags: ["game", "cover", "key art", "gaming", "launch"], palette: ["#070b1c", "#3de0ff", "#ff3d7f"], build: gameCover },
  { id: "ent-disc", name: "Game disc label", presetId: "sq", tags: ["game", "disc", "label", "gaming", "silver"], palette: ["#101217", "#c3cad4", "#3de0ff"], build: discFace },
  { id: "ent-launch", name: "Neon Drift launch poster", presetId: "portrait", tags: ["game", "poster", "synthwave", "retro", "neon"], palette: ["#0d0221", "#ff3dbe", "#ffd23f"], build: gamePoster },
  { id: "ent-comet", name: "Captain Comet comic cover", presetId: "portrait", tags: ["comic", "cover", "superhero", "halftone", "pop art"], palette: ["#ffd23f", "#e63946", "#1d4ed8"], build: comicCover },
  { id: "ent-pow", name: "Three-panel comic strip", presetId: "link", tags: ["comic", "strip", "panels", "speech bubble", "fun"], palette: ["#111111", "#e63946", "#ffd23f"], build: comicPanels },
  { id: "ent-tsuki", name: "Moonshadow manga volume", presetId: "a5", tags: ["manga", "cover", "japanese", "moon", "ink"], palette: ["#f4f1ea", "#141414", "#d62828"], build: mangaCover },
  { id: "ent-hoshi", name: "Night Stars anime poster", presetId: "portrait", tags: ["anime", "poster", "sky", "stars", "dusk"], palette: ["#141a45", "#c46fa8", "#ffc7a1"], build: animePoster },
  { id: "ent-harbor", name: "Harbor Story series poster", presetId: "portrait", tags: ["tv", "series", "poster", "drama", "streaming"], palette: ["#0c1418", "#f2b705", "#f4efe6"], build: tvPoster },
  { id: "ent-s2e4", name: "Episode title thumbnail", presetId: "yt", tags: ["tv", "youtube", "thumbnail", "episode", "title card"], palette: ["#0b0b0d", "#c9a24b", "#f5f1e6"], build: titleCard },
  { id: "ent-roll", name: "End credits roll", presetId: "portrait", tags: ["tv", "film", "credits", "names", "cinema"], palette: ["#08090c", "#c9a24b", "#ece7dc"], build: endCredits },
  { id: "ent-case", name: "Cold-Case Files podcast", presetId: "sq", tags: ["podcast", "cover", "true crime", "dark", "typewriter"], palette: ["#0e0e10", "#ff4a4a", "#efe9dd"], build: podcastCrime },
  { id: "ent-giggle", name: "Giggle Circuit podcast", presetId: "sq", tags: ["podcast", "cover", "comedy", "mic", "bright"], palette: ["#ffd23f", "#ff4f8b", "#1d1330"], build: podcastComedy },
  { id: "ent-wire", name: "Morning Wire podcast", presetId: "sq", tags: ["podcast", "cover", "news", "daily", "clean"], palette: ["#f1f4f8", "#2f4a94", "#e76f51"], build: podcastNews },
  { id: "ent-extra", name: "Extra Time sports podcast", presetId: "sq", tags: ["podcast", "cover", "sports", "football", "bold"], palette: ["#06251b", "#b8ff3d", "#ffffff"], build: podcastSports },
  { id: "ent-ledger", name: "The Ledger business podcast", presetId: "sq", tags: ["podcast", "cover", "business", "finance", "interview"], palette: ["#ece4d6", "#1d1d1b", "#a84f2a"], build: podcastBusiness },
];
