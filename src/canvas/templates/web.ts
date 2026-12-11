// Web templates — landing heroes, link previews / OG images, UI kit sheets,
// legal pages and banners (tasks/plan-2026-11-05-templates.md). Built with
// the template kit: page space, measured type, real photos.
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { Kit, Palette } from "./kit/index";
import type { Template } from "./index";

// ---------- local helpers ----------

const P = (
  id: string, bg: string, surface: string, ink: string, muted: string,
  accent: string, accent2: string, onAccent: string, dark = false,
): Palette => ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

/** live grid repeat on any object (max 20 × 20) */
function rep<T extends VecObject>(o: T, cols: number, rows: number, gapX: number, gapY: number): T {
  (o as T & { repeat?: unknown }).repeat = { mode: "grid", cols, rows, gapX: Math.round(gapX * 10) / 10, gapY: Math.round(gapY * 10) / 10 };
  return o;
}

/** scale a path drawn on a 24-unit grid to `s` px (absolute M/L/C/Z only) */
const sc = (d: string, s: number) => d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round(((parseFloat(n) * s) / 24) * 10) / 10));

const ICONS = {
  home: "M3 11 L12 3.5 L21 11 M5.5 9 L5.5 20.5 L18.5 20.5 L18.5 9 M10 20.5 L10 14.5 L14 14.5 L14 20.5",
  mail: "M3 5.5 L21 5.5 L21 18.5 L3 18.5 Z M3.5 6 L12 13 L20.5 6",
  heart: "M12 20 C12 20 3 14.5 3 8.6 C3 5.6 5.4 3.6 8 3.6 C9.8 3.6 11.2 4.6 12 6 C12.8 4.6 14.2 3.6 16 3.6 C18.6 3.6 21 5.6 21 8.6 C21 14.5 12 20 12 20 Z",
  bolt: "M13 2.5 L4.5 13.5 L11.5 13.5 L10.5 21.5 L19.5 10 L12.5 10 Z",
  hand: "M12 7 L12 12 L15.5 14",
  lens: "M15.5 15.5 L21 21",
  check: "M6.5 12.5 L10.2 16 L17.5 8.5",
  pin: "M12 21 C12 21 5 14.5 5 9.5 C5 5.6 8.1 3 12 3 C15.9 3 19 5.6 19 9.5 C19 14.5 12 21 12 21 Z",
  arrow: "M5 12 L19 12 M13 6 L19 12 L13 18",
  out: "M7 17 L17 7 M9 7 L17 7 L17 15",
} as const;

/** outline icon on a 24 grid, stroked */
function icon(k: Kit, d: string, x: number, y: number, s: number, color: string, sw = s / 12, name = "icon"): VecObject {
  return k.path(x, y, s, s, sc(d, s), "transparent", { stroke: color, strokeWidth: sw, name });
}

/** circle with a check mark */
function checkDot(k: Kit, x: number, y: number, s: number, bg: string, fg: string): void {
  k.circle(x + s / 2, y + s / 2, s / 2, bg, { name: "check bg" });
  icon(k, ICONS.check, x, y, s, fg, s / 10, "check");
}

/** rounded skeleton line (stands in for UI copy inside mockups) */
function bar(k: Kit, x: number, y: number, w: number, color: string, t = k.u * 1.1): VecObject {
  return k.rect(x, y, w, t, color, { rx: t / 2, name: "line" });
}

/** app window card with traffic lights; returns the content top */
function windowCard(k: Kit, x: number, y: number, w: number, h: number, o: { fill?: string; line?: string; rx?: number; shadow?: number; shadowColor?: string } = {}): number {
  const { u } = k;
  const barH = u * 4.4;
  k.rect(x, y, w, h, o.fill ?? "#ffffff", { rx: o.rx ?? u * 1.6, name: "app window", shadow: softShadow(k, o.shadow ?? 2.4, o.shadowColor ?? "#0b1020"), stroke: o.line ?? "#e6e9f0", strokeWidth: Math.max(1, u * 0.12) });
  ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => k.circle(x + u * 2.6 + i * u * 2.2, y + barH / 2, u * 0.65, c, { name: "window dot" }));
  k.hr(x, y + barH, w, o.line ?? "#e6e9f0", Math.max(1, u * 0.12), { name: "window bar" });
  return y + barH;
}

/** deterministic pseudo-random */
function rng(seed: number) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

// ---------- 1 · SaaS landing hero (HD) ----------
function heroSplit(w: number, h: number): VecObject[] {
  const pal = P("fieldkit", "#f6f8fc", "#ffffff", "#0a2540", "#425466", "#635bff", "#00d4ff", "#ffffff");
  const k = kit(w, h, pal, "clean");
  const { m, u } = k;
  k.bg(linear(180, "#ffffff", "#eef2fb"));
  k.glow(w * 0.8, h * 0.55, u * 62, "#635bff", 0.22);
  k.glow(w * 0.98, h * 0.15, u * 40, "#00d4ff", 0.2);
  // nav
  const ny = u * 5;
  k.rect(m, ny, u * 3.6, u * 3.6, linear(135, "#635bff", "#00d4ff"), { rx: u, name: "brand mark" });
  k.text("Fieldkit", m + u * 5, ny + u * 0.3, { size: u * 2.4, font: k.pair.display, weight: 800, color: pal.ink, name: "brand" });
  k.body("Product        Pricing        Docs        Changelog", w / 2, ny + u * 0.5, { size: u * 2, color: pal.muted, align: "center", name: "nav" });
  const cta = k.pill("Start free", w - m, ny - u * 0.4, { size: u * 2, anchor: "right", bg: pal.ink, color: "#ffffff" });
  k.body("Sign in", w - m - cta.w - u * 3, ny + u * 0.5, { size: u * 2, color: pal.ink, weight: 600, align: "right" });
  // copy
  const colW = w * 0.4;
  const tag = k.pill("New  ·  Timelines are here  →", m, h * 0.25, { size: u * 2, bg: "#ebe9ff", color: "#4b3fd1", weight: 600 });
  const t = k.head("Ship calm projects, together.", m, k.top(tag.box) + tag.h + u * 3, { size: u * 8.6, width: colW, accent: { word: "calm", color: pal.accent }, name: "headline" });
  const d = k.body("Boards, docs and time tracking in one quiet tab. Built for teams of five to five hundred.", m, k.below(t, u * 2.6), { size: u * 2.6, width: w * 0.34 });
  const b1 = k.pill("Start for free  →", m, k.below(d, u * 4.4), { size: u * 2.2, bg: pal.ink, color: "#ffffff", padX: u * 3, padY: u * 1.6, shadow: softShadow(k, 1, "#0a2540") });
  k.pill("Book a demo", m + b1.w + u * 1.6, k.top(b1.box), { size: u * 2.2, bg: "#ffffff", color: pal.ink, stroke: "#d5dbe7", strokeWidth: 2, padX: u * 3, padY: u * 1.6 });
  const sy = k.below(b1.box, u * 4.4);
  for (let i = 0; i < 5; i++) k.star(m + i * u * 2.6, sy, u * 2.2, u * 2.2, "#f5b301", 5, 0.5, { name: "star" });
  k.body("4.9 from 1,200 reviews on G2", m + u * 14, sy - u * 0.1, { size: u * 2, color: pal.muted });
  // product window (bleeds off the right / bottom)
  const wx = w * 0.53, wy = h * 0.2, ww = w * 0.56, wh = h * 0.86;
  const top = windowCard(k, wx, wy, ww, wh, { shadow: 3 });
  const sbW = u * 20;
  k.rect(wx + Math.max(1, u * 0.12), top + 1, sbW, wh, "#f7f9fc", { name: "sidebar" });
  k.rect(wx + u * 1.6, top + u * 2.4, sbW - u * 3.2, u * 3.6, "#ebe9ff", { rx: u * 0.8, name: "active item" });
  for (let i = 0; i < 6; i++) {
    const iy = top + u * 3.6 + i * u * 4.6;
    k.rect(wx + u * 3, iy, u * 1.4, u * 1.4, i === 0 ? pal.accent : "#c9d1e0", { rx: u * 0.4, name: "nav icon" });
    bar(k, wx + u * 5.6, iy + u * 0.15, sbW * (i === 0 ? 0.5 : 0.36 + (i % 3) * 0.1), i === 0 ? "#8f86f5" : "#d5dbe7");
  }
  const mx = wx + sbW + u * 3;
  const tt = k.text("Q4 Launch", mx, top + u * 2.4, { size: u * 2.4, font: k.pair.display, weight: 800, color: pal.ink, name: "board title" });
  const colGap = u * 1.6, cw = (w - m - mx - colGap * 2) / 3;
  const cols: [string, string, number][] = [["To do", "#f59e0b", 3], ["In progress", "#635bff", 2], ["Done", "#10b981", 3]];
  cols.forEach(([label, c, n], ci) => {
    const cx = mx + ci * (cw + colGap);
    const ly = k.below(tt, u * 2.4);
    k.circle(cx + u * 0.6, ly + u * 1.3, u * 0.6, c, { name: "status dot" });
    k.text(label, cx + u * 2, ly, { size: u * 2, font: k.pair.body, weight: 600, color: pal.muted, name: "column" });
    for (let r = 0; r < n; r++) {
      const cy = ly + u * 4.4 + r * u * 12.6;
      k.rect(cx, cy, cw, u * 11, "#ffffff", { rx: u * 1, stroke: "#e3e7ef", strokeWidth: Math.max(1, u * 0.12), name: "task card", shadow: softShadow(k, 0.3) });
      k.rect(cx + u * 1.4, cy + u * 1.4, u * 5.4, u * 1.6, shade(c, 0.8), { rx: u * 0.8, name: "tag" });
      bar(k, cx + u * 1.4, cy + u * 4.4, cw * (0.7 - (r % 2) * 0.15), "#c3cad8");
      bar(k, cx + u * 1.4, cy + u * 6.6, cw * 0.45, "#e1e5ee");
      k.circle(cx + cw - u * 2.6, cy + u * 8.4, u * 1.2, linear(135, ["#635bff", "#00d4ff", "#ff7ab6"][(ci + r) % 3], "#0a2540"), { name: "avatar" });
    }
  });
  // floating progress card
  const fx = w * 0.465, fy = h * 0.7, fw = u * 30, fh = u * 12;
  k.rect(fx, fy, fw, fh, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 2.6, "#0a2540"), name: "sprint card" });
  const st = k.text("Sprint 14", fx + u * 2.4, fy + u * 2, { size: u * 2.4, font: k.pair.display, weight: 800, color: pal.ink });
  k.text("82%", fx + fw - u * 2.4, fy + u * 2, { size: u * 2.4, font: k.pair.display, weight: 800, color: "#4b3fd1", align: "right" });
  const py = k.below(st, u * 1.4);
  k.rect(fx + u * 2.4, py, fw - u * 4.8, u * 1.2, "#eceefa", { rx: u * 0.6, name: "progress track" });
  k.rect(fx + u * 2.4, py, (fw - u * 4.8) * 0.82, u * 1.2, linear(90, "#635bff", "#00d4ff"), { rx: u * 0.6, name: "progress" });
  k.body("18 of 22 tasks shipped", fx + u * 2.4, py + u * 2.6, { size: u * 2, color: pal.muted });
  return k.build();
}

// ---------- 2 · Pattern pack (square) ----------
function patternTile(w: number, h: number): VecObject[] {
  const pal = P("grid", "#0a0a0f", "#12131a", "#ffffff", "#a3a6b8", "#8b7bff", "#67e8f9", "#0a0a0f", true);
  const k = kit(w, h, pal, "tech");
  const { m, u } = k;
  k.bg();
  const gap = w / 20;
  k.dots(gap / 2 - u * 0.25, gap / 2 - u * 0.25, 20, 20, gap, u * 0.25, "#262838");
  k.glow(w * 0.5, h * 0.22, u * 48, "#7c5cff", 0.4);
  k.ellipse(w * 0.85 - u * 30, h * 0.08 - u * 30, u * 60, u * 60, radial("#22d3ee", 0.25, 0), { name: "glow" });
  const ey = k.eyebrow("Background pack  ·  24 tiles", 0, m, { size: u * 2.2, width: w, align: "center", color: pal.accent2 });
  const t = k.head("Patterns that tile forever.", m, k.below(ey, u * 2.4), { size: u * 6.8, width: w - m * 2, align: "center", color: "#ffffff", name: "headline" });
  const d = k.body("Seamless SVG dots, grids and rings for landing pages, decks and docs.", w * 0.18, k.below(t, u * 2.4), { size: u * 2.6, width: w * 0.64, align: "center" });
  const g = u * 3, s = (w - m * 2 - g * 2) / 3, ty = k.below(d, u * 5.5);
  const labels = ["Dots", "Grid", "Rings"];
  for (let i = 0; i < 3; i++) {
    const tx = m + i * (s + g);
    k.rect(tx, ty, s, s, linear(160, "#171826", "#0f1018"), { rx: u * 2.4, stroke: "#2a2c3d", strokeWidth: Math.max(1, u * 0.18), shadow: softShadow(k, 1.4), name: `${labels[i]} tile` });
    const pad = u * 4, inner = s - pad * 2;
    if (i === 0) {
      const n = 7, r = u * 0.9, gg = (inner - r * 2) / (n - 1);
      k.dots(tx + pad, ty + pad, n, n, gg, r, pal.accent, { name: "dot pattern" });
    } else if (i === 1) {
      const n = 7, th = Math.max(1, u * 0.22), gg = inner / (n - 1);
      rep(k.rect(tx + pad, ty + pad, th, inner, "#67e8f9", { name: "grid v", opacity: 70 }), n, 1, gg - th, 0);
      rep(k.rect(tx + pad, ty + pad, inner, th, "#67e8f9", { name: "grid h", opacity: 70 }), 1, n, 0, gg - th);
    } else {
      const cx = tx + s / 2, cy = ty + s / 2;
      for (let r = 1; r <= 5; r++) k.circle(cx, cy, (inner / 2) * (r / 5), "transparent", { stroke: r === 5 ? "#ff7ab6" : "#c084fc", strokeWidth: Math.max(1, u * 0.3), opacity: 40 + r * 12, name: "ring" });
    }
    k.text(labels[i], tx + s / 2, ty + s + u * 2.2, { size: u * 2.4, font: k.pair.body, weight: 600, color: "#ffffff", align: "center", name: "tile label" });
  }
  k.pill("Get the pack — free  →", w / 2, h - m - u * 6.4, { size: u * 2.4, anchor: "center", bg: "#ffffff", color: "#0a0a0f", padX: u * 3.4, padY: u * 1.6, shadow: softShadow(k, 1.2, "#7c5cff") });
  return k.build();
}

// ---------- 3 · Icon set (square) ----------
function iconSet(w: number, h: number): VecObject[] {
  const pal = P("linea", "#f6f5f2", "#ffffff", "#16161d", "#5d5d6b", "#c2361b", "#ffd2c4", "#ffffff");
  const k = kit(w, h, pal, "friendly");
  const { m, u } = k;
  k.bg();
  k.glow(w, 0, u * 50, "#ffb59e", 0.4);
  const ey = k.eyebrow("Linea icons  ·  v2.0", m, m, { size: u * 2.2 });
  const t = k.head("240 icons. One steady stroke.", m, k.below(ey, u * 2), { size: u * 7.2, width: w * 0.8, accent: { word: "One steady stroke.", color: pal.accent }, name: "headline" });
  const d = k.body("2px outline on a 24px grid — SVG, Figma and React.", m, k.below(t, u * 2.2), { size: u * 2.6 });
  const g = u * 2.4, tw = (w - m * 2 - g * 2) / 3, y0 = k.below(d, u * 5), th = (h - m - y0 - g) / 2;
  const set: [string, string][] = [["Home", ICONS.home], ["Inbox", ICONS.mail], ["Saved", ICONS.heart], ["Search", ""], ["Clock", ""], ["Boost", ICONS.bolt]];
  set.forEach(([label, d0], i) => {
    const tx = m + (i % 3) * (tw + g), ty = y0 + Math.floor(i / 3) * (th + g);
    const hi = i === 1;
    k.rect(tx, ty, tw, th, hi ? pal.ink : "#ffffff", { rx: u * 2.4, shadow: softShadow(k, hi ? 1.6 : 0.6), name: `${label} tile` });
    const s = u * 9, ix = tx + (tw - s) / 2, iy = ty + th * 0.42 - s / 2, col = hi ? "#ff8a6b" : pal.ink, sw = s / 13;
    if (label === "Search") {
      k.circle(ix + (s * 10.5) / 24, iy + (s * 10.5) / 24, (s * 6.5) / 24, "transparent", { stroke: col, strokeWidth: sw, name: "lens" });
      icon(k, ICONS.lens, ix, iy, s, col, sw, "handle");
    } else if (label === "Clock") {
      k.circle(ix + s / 2, iy + s / 2, (s * 9) / 24, "transparent", { stroke: col, strokeWidth: sw, name: "clock face" });
      icon(k, ICONS.hand, ix, iy, s, col, sw, "clock hands");
    } else icon(k, d0, ix, iy, s, col, sw, `${label} icon`);
    k.text(label, tx + tw / 2, ty + th * 0.72, { size: u * 2.2, font: k.pair.body, weight: 600, color: hi ? "#ffffff" : pal.muted, align: "center", name: "icon label" });
  });
  return k.build();
}

// ---------- 4 · Button states (link) ----------
function buttonLab(w: number, h: number): VecObject[] {
  const pal = P("halo", "#0d0d12", "#ffffff", "#f5f3ff", "#a9a7bd", "#a78bfa", "#6d4aff", "#ffffff", true);
  const k = kit(w, h, pal, "grotesk");
  const { m, u } = k;
  k.bg(linear(135, "#0d0d12", "#17122a"));
  k.glow(w * 0.12, h * 0.1, u * 50, "#6d4aff", 0.3);
  const colW = w * 0.36;
  const ey = k.eyebrow("Halo UI  ·  Components", m, h * 0.15, { size: u * 2.2 });
  const t = k.head("Buttons, done right.", m, k.below(ey, u * 2.4), { size: u * 9.6, width: colW, color: "#ffffff", name: "headline" });
  const d = k.body("Six states, three sizes, one token file. Copy straight into Figma or React.", m, k.below(t, u * 2.6), { size: u * 2.8, width: colW * 0.95 });
  let tx = m;
  for (const tag of ["Figma", "React", "Tokens"]) {
    const p = k.pill(tag, tx, k.below(d, u * 4), { size: u * 2.3, bg: "#221d38", color: "#ddd6fe", weight: 600 });
    tx += p.w + u * 1.4;
  }
  // component card
  const cx = w * 0.44, cy = m, cw = w - m - cx, ch = h - m * 2, pad = u * 5;
  k.rect(cx, cy, cw, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 2.4, "#000000"), name: "component sheet" });
  const ct = k.text("Button / Medium", cx + pad, cy + pad - u * 1, { size: u * 2.6, font: "Inter", weight: 700, color: "#15121f", name: "sheet title" });
  k.text("6 states", cx + cw - pad, cy + pad - u * 0.8, { size: u * 2, font: "JetBrains Mono", weight: 500, color: "#5d5a6e", align: "right" });
  k.hr(cx + pad, k.below(ct, u * 2.4), cw - pad * 2, "#ecebf2", Math.max(1, u * 0.18));
  const gy = k.below(ct, u * 5), cellW = (cw - pad * 2 - u * 4) / 2, cellH = (cy + ch - pad + u * 1 - gy) / 3;
  const states: { cap: string; label: string; bg: string; fg: string; stroke?: string; glow?: boolean }[] = [
    { cap: "default", label: "Get started", bg: "#6d4aff", fg: "#ffffff" },
    { cap: "hover", label: "Get started", bg: "#5a36f0", fg: "#ffffff", glow: true },
    { cap: "secondary", label: "Learn more", bg: "#ffffff", fg: "#15121f", stroke: "#d6d4e0" },
    { cap: "ghost", label: "View docs", bg: "#f1edff", fg: "#4a2bd6" },
    { cap: "loading", label: "Saving…", bg: "#6d4aff", fg: "#ffffff" },
    { cap: "disabled", label: "Get started", bg: "#ececf1", fg: "#666474" },
  ];
  states.forEach((s, i) => {
    const x = cx + pad + (i % 2) * (cellW + u * 4), y = gy + Math.floor(i / 2) * cellH;
    const cap = k.text(s.cap, x, y, { size: u * 2, font: "JetBrains Mono", weight: 500, color: "#5d5a6e", name: "state" });
    const by = k.below(cap, u * 1.4);
    const b = k.pill(s.label, x, by, {
      size: u * 2.6, font: "Inter", weight: 600, bg: s.bg, color: s.fg, rx: u * 1.2, padX: s.cap === "loading" ? u * 5.4 : u * 3, padY: u * 1.5,
      stroke: s.stroke, strokeWidth: s.stroke ? Math.max(1, u * 0.2) : undefined, minW: cellW * 0.78,
      shadow: s.glow ? softShadow(k, 1.6, "#6d4aff") : undefined,
    });
    if (s.cap === "loading") {
      const sx = k.left(b.label) - u * 2.4, sy = by + b.h / 2;
      k.circle(sx, sy, u * 1.1, "transparent", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.35), opacity: 35, name: "spinner track" });
      k.path(sx - u * 1.1, sy - u * 1.1, u * 2.2, u * 2.2, `M${(u * 1.1).toFixed(1)} 0 C${(u * 1.7).toFixed(1)} 0 ${(u * 2.2).toFixed(1)} ${(u * 0.5).toFixed(1)} ${(u * 2.2).toFixed(1)} ${(u * 1.1).toFixed(1)}`, "transparent", { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.35), name: "spinner" });
    }
  });
  return k.build();
}

// ---------- 5 · Contact form (portrait) ----------
function contactForm(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg("#f4efe8");
  k.photo("office4", 0, 0, w, h * 0.5, { name: "studio team photo", focusY: 0.4 });
  k.scrim(0, 0, w, h * 0.5, "#17110d", "top", 0.9);
  const ey = k.eyebrow("Contact  ·  Northwind Studio", m, m, { size: u * 2.2, color: "#f3d3a8" });
  k.head("Tell us about your project.", m, k.below(ey, u * 2), { size: u * 7, width: w * 0.78, color: "#ffffff", name: "headline" });
  const cy = h * 0.4, ch = h - m - u * 5 - cy;
  k.rect(m, cy, w - m * 2, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 2.4, "#3b2a1a"), name: "form card" });
  const pad = u * 5, x0 = m + pad, iw = w - m * 2 - pad * 2, half = (iw - u * 3) / 2;
  const field = (label: string, value: string, x: number, y: number, fw: number, fh = u * 6.6) => {
    const l = k.text(label, x, y, { size: u * 2, font: k.pair.body, weight: 600, color: pal.ink, name: `${label} label` });
    const box = k.rect(x, k.below(l, u * 1), fw, fh, "#f8f5f0", { rx: u * 1.2, stroke: "#e4dccf", strokeWidth: Math.max(1, u * 0.15), name: `${label} field` });
    k.text(value, x + u * 2, k.top(box) + u * 1.8, { size: u * 2.4, font: k.pair.body, color: pal.ink, width: fw - u * 4, name: `${label} value` });
    return box;
  };
  const f1 = field("Full name", "Ada Lovelace", x0, cy + pad, half);
  field("Work email", "ada@lumen.co", x0 + half + u * 3, cy + pad, half);
  const bl = k.text("Budget", x0, k.below(f1, u * 3.4), { size: u * 2, font: k.pair.body, weight: 600, color: pal.ink, name: "budget label" });
  let bx = x0;
  let chip = null as null | { box: VecObject; h: number };
  for (const [i, b] of ["Under $10k", "$10–25k", "$25–50k", "$50k+"].entries()) {
    const p = k.pill(b, bx, k.below(bl, u * 1.2), { size: u * 2.2, bg: i === 1 ? pal.accent : "#f8f5f0", color: i === 1 ? "#ffffff" : pal.ink, stroke: i === 1 ? undefined : "#e4dccf", strokeWidth: i === 1 ? undefined : Math.max(1, u * 0.15), weight: 500 });
    bx += p.w + u * 1.4;
    chip = p;
  }
  const msgY = k.below(chip!.box, u * 3.4);
  const f3 = field("Message", "We're launching a new product in March and need a site that feels as calm as the app.", x0, msgY, iw, u * 13);
  k.pill("Send message  →", x0, k.below(f3, u * 3.4), { size: u * 2.4, bg: pal.ink, color: "#ffffff", minW: iw, rx: u * 1.4, padY: u * 1.8 });
  k.body("Replies within one business day  ·  hello@northwind.studio", 0, cy + ch + u * 2.2, { size: u * 2.1, width: w, align: "center" });
  return k.build();
}

// ---------- 6 · 404 page (link) ----------
function notFound(w: number, h: number): VecObject[] {
  const pal = P("orbit", "#070814", "#121430", "#ffffff", "#a7acc9", "#ff8a4c", "#ffd2b0", "#1a0d05", true);
  const k = kit(w, h, pal, "tech");
  const { m, u } = k;
  k.bg(linear(160, "#0b0d22", "#05060f"));
  const r = rng(7);
  for (let i = 0; i < 46; i++) {
    const x = r() * w, y = r() * h, s = u * (0.12 + r() * 0.3);
    if (x < w * 0.46) continue;
    k.circle(x, y, s, "#ffffff", { opacity: Math.round(30 + r() * 60), name: "star" });
  }
  const cx = w * 0.735, cy = h * 0.5, pr = u * 12.5;
  k.glow(cx, cy, pr * 3, "#ff6a2c", 0.35);
  const big = u * 30;
  k.text("4", cx - pr * 1.25, cy - big * 0.62, { size: big, font: k.pair.display, weight: 800, color: "#ffffff", align: "right", name: "four left" });
  k.text("4", cx + pr * 1.25, cy - big * 0.62, { size: big, font: k.pair.display, weight: 800, color: "#ffffff", name: "four right" });
  k.circle(cx, cy, pr, linear(150, "#ffc08a", "#f0642e", "#7a1f3d"), { name: "planet", shadow: { color: "#ff6a2c", dx: 0, dy: 0, blur: Math.round(u * 5), opacity: 0.5 } });
  k.circle(cx - pr * 0.35, cy - pr * 0.2, pr * 0.16, "#ffffff", { opacity: 18, name: "crater" });
  k.circle(cx + pr * 0.3, cy + pr * 0.35, pr * 0.1, "#ffffff", { opacity: 14, name: "crater" });
  k.ellipse(cx - pr * 1.7, cy - pr * 0.32, pr * 3.4, pr * 0.64, "transparent", { stroke: "#ffd2b0", strokeWidth: Math.max(1, u * 0.45), rotation: -14, opacity: 85, name: "ring" });
  k.circle(cx + pr * 1.9, cy - pr * 1.6, pr * 0.22, linear(135, "#e0e4ff", "#8b93c9"), { name: "moon" });
  const colW = w * 0.4;
  const ey = k.eyebrow("Error 404", m, h * 0.18, { size: u * 2.2 });
  const t = k.head("Lost in space.", m, k.below(ey, u * 2.2), { size: u * 9.4, width: colW, color: "#ffffff", name: "headline" });
  const d = k.body("The page you're looking for drifted out of orbit. Let's get you back home.", m, k.below(t, u * 2.6), { size: u * 2.8, width: w * 0.36 });
  const b = k.pill("Back to home", m, k.below(d, u * 5), { size: u * 2.4, bg: pal.accent, color: "#1a0d05", padX: u * 3, padY: u * 1.6 });
  k.pill("Report a link", m + b.w + u * 1.6, k.top(b.box), { size: u * 2.4, bg: "#0b0d22", color: "#ffffff", stroke: "#3a3e66", strokeWidth: Math.max(1, u * 0.25), padX: u * 3, padY: u * 1.6 });
  return k.build();
}

// ---------- 7 · Coming soon (link) ----------
function comingSoon(w: number, h: number): VecObject[] {
  const pal = P("crumb", "#f7f1e8", "#ffffff", "#2b211c", "#6a5b50", "#b8442c", "#e9b44c", "#ffffff");
  const k = kit(w, h, pal, "classic");
  const { m, u } = k;
  k.bg();
  const px = w * 0.56;
  k.photo("bakery3", px, 0, w - px, h, { name: "cake display photo", focusX: 0.5 });
  k.badge(px, h * 0.24, u * 8.5, "Opens\nDec 1", { size: u * 3, bg: pal.accent2, color: pal.ink, shadow: softShadow(k, 1) });
  const colW = px - m * 2 - u * 6;
  const ey = k.eyebrow("Crumb & Co.  ·  New website", m, h * 0.1, { size: u * 2.2 });
  const t = k.head("Something sweet is proofing.", m, k.below(ey, u * 2.2), { size: u * 9.4, width: colW, accent: { word: "proofing.", font: "Caveat", color: pal.accent, weight: 700 }, name: "headline" });
  const d = k.body("Online orders, weekly menus and pickup slots — launching this winter.", m, k.below(t, u * 2.6), { size: u * 2.8, width: colW * 0.92 });
  const by = k.below(d, u * 4.6), bw = u * 11.6, bg = u * 1.8;
  ([["26", "days"], ["08", "hours"], ["42", "min"], ["17", "sec"]] as const).forEach(([n, l], i) => {
    const bx = m + i * (bw + bg);
    k.rect(bx, by, bw, bw, i === 0 ? pal.accent : pal.ink, { rx: u * 1.6, name: `${l} block`, shadow: softShadow(k, 0.6) });
    k.text(n, bx + bw / 2, by + u * 1.4, { size: u * 5.2, font: k.pair.display, color: "#ffffff", align: "center", name: `${l} count` });
    k.text(l, bx + bw / 2, by + bw - u * 3.6, { size: u * 1.9, font: k.pair.body, weight: 600, color: i === 0 ? "#ffe9df" : "#e9d9c0", align: "center", name: `${l} label` });
  });
  const ey2 = by + bw + u * 4.4, fw = bw * 4 + bg * 3;
  k.rect(m, ey2, fw, u * 7.6, "#ffffff", { rx: u * 3.8, stroke: "#e6d9c6", strokeWidth: Math.max(1, u * 0.2), name: "email field", shadow: softShadow(k, 0.5) });
  k.body("you@email.com", m + u * 3, ey2 + u * 2.4, { size: u * 2.4, color: pal.muted });
  k.pill("Notify me", m + fw - u * 1, ey2 + u * 1, { size: u * 2.2, anchor: "right", bg: pal.ink, color: "#ffffff", padY: u * 1.45 });
  return k.build();
}

// ---------- 8 · Maintenance / status (link) ----------
function maintenance(w: number, h: number): VecObject[] {
  const pal = P("status", "#eef4ff", "#ffffff", "#10243e", "#4f617a", "#2459c4", "#ffd166", "#ffffff");
  const k = kit(w, h, pal, "rounded");
  const { m, u } = k;
  k.bg(linear(160, "#e6efff", "#f9fbff"));
  k.glow(w * 0.75, h * 0.5, u * 60, "#9ec1ff", 0.35);
  // gear badge
  const gs = u * 10;
  k.rect(m, m + u * 2, gs, gs, linear(135, "#2f6bea", "#1a3f9c"), { rx: u * 2.6, name: "badge", shadow: softShadow(k, 1.2, "#1a3f9c") });
  const gear = k.rect(m + gs / 2 - u * 0.75, m + u * 2 + gs / 2 - u * 3.5, u * 1.5, u * 1.6, "#ffffff", { rx: u * 0.3, name: "gear tooth" });
  (gear as VecObject & { repeat?: unknown }).repeat = { mode: "radial", count: 8, radius: Math.round(u * 2.7), rotate: true };
  k.circle(m + gs / 2, m + u * 2 + gs / 2, u * 2.6, "#ffffff", { name: "gear" });
  k.circle(m + gs / 2, m + u * 2 + gs / 2, u * 1.1, "#2459c4", { name: "gear hole" });
  const colW = w * 0.4;
  const t = k.head("We're tuning things up.", m, m + gs + u * 5, { size: u * 9, width: colW, name: "headline" });
  const d = k.body("Scheduled maintenance until 18:00 UTC. Your data is safe and nothing is lost.", m, k.below(t, u * 2.6), { size: u * 2.8, width: w * 0.37 });
  k.pill("View status page  →", m, k.below(d, u * 4.4), { size: u * 2.4, bg: pal.ink, color: "#ffffff", padX: u * 3, padY: u * 1.6 });
  // status card
  const pad = u * 4.4, ch = pad * 2 + u * 3.5 + u * 3 + u * 8.6 * 4 + u * 2.4 + u * 2.6 + u * 1.4 + u * 8;
  const cx = w * 0.53, cy = (h - ch) / 2, cw = w - m - cx;
  k.rect(cx, cy, cw, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 2.2, "#1a3f9c"), name: "status card" });
  const ct = k.text("System status", cx + pad, cy + pad, { size: u * 2.8, font: k.pair.display, weight: 700, color: pal.ink });
  k.pill("Maintenance", cx + cw - pad, cy + pad - u * 0.3, { size: u * 2, anchor: "right", bg: "#fff1cc", color: "#7a4d00" });
  const rows: [string, string, string][] = [["API", "Operational", "#0f7a4f"], ["Dashboard", "Maintenance", "#8a5300"], ["Webhooks", "Operational", "#0f7a4f"], ["Billing", "Operational", "#0f7a4f"]];
  let ry = k.below(ct, u * 3);
  for (const [name, state, c] of rows) {
    k.hr(cx + pad, ry, cw - pad * 2, "#e8edf5", Math.max(1, u * 0.15));
    k.text(name, cx + pad, ry + u * 2.6, { size: u * 2.6, font: k.pair.body, weight: 500, color: pal.ink });
    const s = k.text(state, cx + cw - pad, ry + u * 2.8, { size: u * 2.4, font: k.pair.body, weight: 600, color: c, align: "right" });
    k.circle(k.left(s) - u * 1.6, ry + u * 4.3, u * 0.7, c === "#0f7a4f" ? "#22c55e" : "#f59e0b", { name: "status dot" });
    ry += u * 8.6;
  }
  k.hr(cx + pad, ry, cw - pad * 2, "#e8edf5", Math.max(1, u * 0.15));
  const ul = k.text("Uptime · 60 days", cx + pad, ry + u * 2.4, { size: u * 2, font: k.pair.body, color: pal.muted });
  k.text("99.98%", cx + cw - pad, ry + u * 2.4, { size: u * 2, font: k.pair.body, weight: 700, color: pal.ink, align: "right" });
  const n = 60, bw = (cw - pad * 2) / n, by = k.below(ul, u * 1.4);
  for (let part = 0; part < 3; part++) rep(k.rect(cx + pad + part * 20 * bw, by, bw * 0.7, u * 8, "#34c77b", { rx: bw * 0.3, name: "uptime bars" }), 20, 1, bw * 0.3, 0);
  k.rect(cx + pad + 41 * bw, by, bw * 0.7, u * 8, "#f5a524", { rx: bw * 0.3, name: "incident bar" });
  return k.build();
}

// ---------- 9 · Privacy policy (A4) ----------
function privacyDoc(w: number, h: number): VecObject[] {
  const pal = P("legal", "#ffffff", "#f5f7fb", "#14213d", "#4a5568", "#1f57c9", "#e8f0fe", "#ffffff");
  const k = kit(w, h, pal, "modern");
  const { m, u } = k;
  k.bg();
  const bandH = u * 31;
  k.rect(0, 0, w, bandH, linear(135, "#e9f0ff", "#f7f9ff"), { name: "header band" });
  k.glow(w * 0.9, 0, u * 30, "#8fb2ff", 0.35);
  k.circle(m + u * 1.6, m * 0.7 + u * 1.6, u * 1.6, linear(135, "#2f6fed", "#7aa7ff"), { name: "brand mark" });
  k.text("Northwind", m + u * 4.4, m * 0.7 + u * 0.3, { size: u * 2.4, font: k.pair.body, weight: 700, color: pal.ink, name: "brand" });
  k.text("Legal center", w - m, m * 0.7 + u * 0.4, { size: u * 2, font: k.pair.body, color: pal.muted, align: "right" });
  const ey = k.eyebrow("Legal  ·  Policy", m, u * 13, { size: u * 2 });
  const t = k.head("Privacy Policy", m, k.below(ey, u * 1), { size: u * 8, name: "headline" });
  k.pill("Last updated March 4, 2026", w - m, k.top(t) + u * 3, { size: u * 2, anchor: "right", bg: "#ffffff", color: pal.ink, stroke: "#d9e2f3", strokeWidth: 1, weight: 500 });
  // sidebar
  const sy = bandH + u * 6;
  k.text("On this page", m, sy, { size: u * 2, font: k.pair.body, weight: 700, color: pal.muted, upper: true, tracking: 0.12 });
  const toc = ["What we collect", "How we use it", "Sharing", "Your choices", "Contact"];
  toc.forEach((s, i) => {
    const y = sy + u * 5 + i * u * 4.4;
    if (i === 0) k.rect(m - u * 1.6, y - u * 0.2, u * 0.4, u * 3, pal.accent, { rx: u * 0.2, name: "active marker" });
    k.text(s, m, y, { size: u * 2, font: k.pair.body, weight: i === 0 ? 700 : 400, color: i === 0 ? pal.accent : pal.muted, name: "toc item" });
  });
  // content
  const x = m + u * 26, cw = w - m - x;
  const cbText = "In short: we collect only what we need to run Northwind, we never sell your data, and you can export or delete it at any time.";
  const probe = kit(w, h, pal, "modern").body(cbText, 0, 0, { size: u * 2.1, width: cw - u * 6, weight: 500 });
  k.rect(x, sy - u * 0.6, cw, probe.h + u * 4.4, "#eef4ff", { rx: u * 1.2, name: "summary callout" });
  k.rect(x, sy - u * 0.6, u * 0.5, probe.h + u * 4.4, pal.accent, { name: "callout rule" });
  const cb = k.body(cbText, x + u * 3.4, sy + u * 1.6, { size: u * 2.1, width: cw - u * 6, color: pal.ink, weight: 500 });
  const secs: [string, string][] = [
    ["1. What we collect", "Account details you give us, files you create, and basic usage data such as device type and pages visited. We do not track you across other sites."],
    ["2. How we use it", "To run and improve the product, keep your account secure, and answer support requests. Usage data is aggregated and anonymised after 30 days."],
    ["3. Sharing", "Only with processors that help us operate Northwind — hosting, payments and email — under strict data-processing agreements."],
    ["4. Your choices", "Export or delete your data from Settings at any time. Marketing email is opt-in and every message has a one-click unsubscribe."],
  ];
  let y = k.below(cb, u * 6);
  for (const [hd, p] of secs) {
    const s = k.head(hd, x, y, { size: u * 3.2, name: "section heading" });
    const b = k.body(p, x, k.below(s, u * 1.2), { size: u * 2, width: cw });
    y = k.below(b, u * 4.4);
  }
  k.hr(m, h - m - u * 4, w - m * 2, "#e3e8f2", Math.max(1, u * 0.15));
  k.body("© 2026 Northwind Labs  ·  privacy@northwind.co", m, h - m - u * 2.2, { size: u * 1.9 });
  return k.build();
}

// ---------- 10 · Terms of service (A4) ----------
function termsDoc(w: number, h: number): VecObject[] {
  const pal = P("terms", "#f5f0e6", "#fffcf6", "#1d1b16", "#5c5549", "#9a4a24", "#e8d9bf", "#ffffff");
  const k = kit(w, h, pal, "vintage");
  const { m, u } = k;
  k.bg();
  k.glow(w / 2, 0, u * 40, "#ecd7b0", 0.6);
  const ey = k.eyebrow("Effective January 1, 2026", 0, m, { size: u * 2, width: w, align: "center" });
  const t = k.head("Terms of Service", 0, k.below(ey, u * 1.6), { size: u * 8.4, width: w, align: "center", name: "headline" });
  const d = k.body("Plain-language terms for using Loam. Five clauses, about four minutes.", w * 0.15, k.below(t, u * 1.6), { size: u * 2.2, width: w * 0.7, align: "center" });
  const oy = k.below(d, u * 3.6);
  k.hr(w / 2 - u * 6, oy, u * 12, pal.accent, Math.max(1, u * 0.3));
  k.polygon(w / 2 - u * 0.9, oy - u * 0.75, u * 1.8, u * 1.8, pal.accent, 4, { name: "ornament" });
  const clauses: [string, string][] = [
    ["Your account", "You're responsible for activity on your account. Keep your password private and tell us right away if something looks wrong."],
    ["Your content", "You own what you make. You give us permission to host and display it only so the service can work for you."],
    ["Fair use", "No spam, scraping or attempts to break the service. We may pause accounts that put other customers at risk."],
    ["Payments", "Plans renew monthly or yearly until cancelled. Cancel any time; you keep access until the end of the period."],
    ["Changes", "If these terms change in a meaningful way, we'll email you at least 30 days before the new version applies."],
  ];
  let y = oy + u * 5.4;
  const tx = m + u * 11, tw = w - m - tx;
  clauses.forEach(([hd, p], i) => {
    k.text(String(i + 1).padStart(2, "0"), m, y - u * 0.8, { size: u * 4.4, font: k.pair.display, color: pal.accent, name: "clause number" });
    const s = k.text(hd, tx, y, { size: u * 2.6, font: k.pair.body, weight: 700, color: pal.ink, name: "clause heading" });
    const b = k.body(p, tx, k.below(s, u * 0.8), { size: u * 2, width: tw });
    y = k.below(b, u * 3.6);
  });
  // accept panel
  const ph = u * 11, py = h - m - ph;
  k.rect(m, py, w - m * 2, ph, "#fffcf6", { rx: u * 1.6, shadow: softShadow(k, 1.2, "#5c3b1e"), stroke: "#e6d8bf", strokeWidth: 1, name: "accept panel" });
  const cs = u * 3;
  k.rect(m + u * 3, py + (ph - cs) / 2, cs, cs, pal.accent, { rx: u * 0.7, name: "checkbox" });
  icon(k, ICONS.check, m + u * 3, py + (ph - cs) / 2, cs, "#ffffff", cs / 9, "tick");
  k.text("I agree to the Terms", m + u * 7.6, py + ph / 2 - u * 1.5, { size: u * 2.2, font: k.pair.body, weight: 600, color: pal.ink });
  const acc = k.pill("Accept", w - m - u * 3, py + (ph - u * 6) / 2, { size: u * 2.2, anchor: "right", bg: pal.ink, color: "#ffffff", padY: u * 1.6, padX: u * 3 });
  k.pill("Decline", w - m - u * 3 - acc.w - u * 1.4, py + (ph - u * 6) / 2, { size: u * 2.2, anchor: "right", bg: "#fffcf6", color: pal.ink, stroke: "#d8c8ab", strokeWidth: 1, padY: u * 1.6, padX: u * 3 });
  return k.build();
}

// ---------- 11 · FAQ accordion (portrait) ----------
function faqPage(w: number, h: number): VecObject[] {
  const pal = P("help", "#f3efff", "#ffffff", "#211a45", "#5d5784", "#5b3df5", "#ff9ec7", "#ffffff");
  const k = kit(w, h, pal, "friendly");
  const { m, u } = k;
  k.bg(linear(180, "#efe9ff", "#fbfaff"));
  k.glow(w * 0.15, h * 0.05, u * 40, "#c9b8ff", 0.5);
  k.glow(w * 0.9, h * 0.12, u * 30, "#ffc2dc", 0.45);
  const ey = k.eyebrow("Help center", 0, m, { size: u * 2.2, width: w, align: "center" });
  const t = k.head("Questions? Answered.", m, k.below(ey, u * 1.8), { size: u * 7.6, width: w - m * 2, align: "center", accent: { word: "Answered.", color: pal.accent }, name: "headline" });
  const sy = k.below(t, u * 4), sh = u * 7.4;
  k.rect(m, sy, w - m * 2, sh, "#ffffff", { rx: sh / 2, shadow: softShadow(k, 1.2, "#3b2a99"), stroke: "#e2dbff", strokeWidth: Math.max(1, u * 0.15), name: "search bar" });
  k.circle(m + u * 4.4, sy + sh / 2 - u * 0.3, u * 1.2, "transparent", { stroke: pal.muted, strokeWidth: u * 0.3, name: "lens" });
  k.path(m + u * 5.2, sy + sh / 2 + u * 0.5, u * 1.2, u * 1.2, `M0 0 L${(u * 1.2).toFixed(1)} ${(u * 1.2).toFixed(1)}`, "transparent", { stroke: pal.muted, strokeWidth: u * 0.3, name: "lens handle" });
  k.body("Search 120 articles…", m + u * 8, sy + sh / 2 - u * 1.6, { size: u * 2.4 });
  k.pill("→", w - m - u * 1.2, sy + u * 1, { size: u * 2.4, anchor: "right", bg: pal.accent, color: "#ffffff", padX: u * 1.8, padY: u * 1.3, weight: 700 });
  // open item
  const pad = u * 4, x = m, cw = w - m * 2;
  let y = sy + sh + u * 4.4;
  const q1 = "Can I switch plans later?";
  const a1 = "Yes — upgrade or downgrade any time from Settings → Billing. We prorate the difference to the day, so you never pay twice.";
  const pr = kit(w, h, pal, "friendly");
  const qh = pr.text(q1, 0, 0, { size: u * 2.8, font: k.pair.body, weight: 600, color: "#000000" }).h;
  const ah = pr.body(a1, 0, 0, { size: u * 2.3, width: cw - pad * 2 - u * 6 }).h;
  const oh = pad * 2 + qh + u * 1.6 + ah;
  k.rect(x, y, cw, oh, "#ffffff", { rx: u * 2, shadow: softShadow(k, 1.6, "#3b2a99"), name: "open item" });
  k.rect(x, y + u * 2.4, u * 0.5, oh - u * 4.8, pal.accent, { rx: u * 0.25, name: "open marker" });
  const qq = k.text(q1, x + pad, y + pad, { size: u * 2.8, font: k.pair.body, weight: 600, color: pal.ink, name: "question" });
  k.circle(x + cw - pad - u * 1.8, y + pad + qh / 2, u * 1.8, pal.accent, { name: "toggle" });
  k.rect(x + cw - pad - u * 2.6, y + pad + qh / 2 - u * 0.2, u * 1.6, u * 0.4, "#ffffff", { rx: u * 0.2, name: "minus" });
  k.body(a1, x + pad, k.below(qq, u * 1.6), { size: u * 2.3, width: cw - pad * 2 - u * 6 });
  y += oh + u * 2;
  const rest = ["Do you offer a free trial?", "How does team billing work?", "Is my data encrypted?", "Can I export my files?"];
  const rh = u * 8.4;
  for (const q of rest) {
    k.rect(x, y, cw, rh, "#ffffff", { rx: u * 2, stroke: "#e4ddff", strokeWidth: Math.max(1, u * 0.15), name: "faq row" });
    k.text(q, x + pad, y + (rh - qh) / 2, { size: u * 2.8, font: k.pair.body, weight: 500, color: pal.ink, name: "question" });
    const pc = x + cw - pad - u * 1.8, pcy = y + rh / 2;
    k.circle(pc, pcy, u * 1.8, "#efeaff", { name: "toggle" });
    k.rect(pc - u * 0.8, pcy - u * 0.2, u * 1.6, u * 0.4, pal.accent, { rx: u * 0.2, name: "plus h" });
    k.rect(pc - u * 0.2, pcy - u * 0.8, u * 0.4, u * 1.6, pal.accent, { rx: u * 0.2, name: "plus v" });
    y += rh + u * 1.6;
  }
  const s = k.body("Still stuck?", w / 2 - u * 1, y + u * 5, { size: u * 2.4, align: "right", color: pal.ink });
  k.pill("Chat with support  →", w / 2 + u * 1, k.top(s) - u * 1.4, { size: u * 2.4, bg: pal.ink, color: "#ffffff", padY: u * 1.4 });
  return k.build();
}

// ---------- 12 · Testimonial slider (link) ----------
function quoteSlider(w: number, h: number): VecObject[] {
  const pal = P("quote", "#0f172a", "#1e1b4b", "#f8fafc", "#b6bed8", "#fbbf24", "#a78bfa", "#0f172a", true);
  const k = kit(w, h, pal, "modern");
  const { m, u } = k;
  k.bg(linear(120, "#0f172a", "#231d5c"));
  k.glow(w * 0.85, h * 0.1, u * 50, "#7c3aed", 0.35);
  const pw = w * 0.31;
  k.rect(m + u * 2.4, m + u * 2.4, pw, h - m * 2, linear(135, "#a78bfa", "#f472b6"), { rx: u * 3, opacity: 85, name: "photo accent" });
  k.photo("portrait3", m, m, pw, h - m * 2, { shape: "round", rx: u * 3, focusY: 0.3, shadow: softShadow(k, 2.4), name: "customer portrait" });
  const x0 = m + pw + u * 9, cw = w - m - x0;
  for (let i = 0; i < 5; i++) k.star(x0 + i * u * 3.8, m + u * 4, u * 3, u * 3, pal.accent, 5, 0.48, { name: "star" });
  const q = k.head("“Vectorline turned our three-day design handoff into a twenty-minute review.”", x0, m + u * 11, { size: u * 7, width: cw, color: "#ffffff", name: "quote" });
  const n = k.text("Maya Chen", x0, k.below(q, u * 5), { size: u * 2.8, font: k.pair.body, weight: 700, color: "#ffffff", name: "name" });
  k.body("Head of Design, Lumen", x0, k.below(n, u * 0.6), { size: u * 2.4 });
  // controls
  const cy = h - m - u * 6;
  k.rect(x0, cy + u * 2.6, u * 4.4, u * 1.2, pal.accent, { rx: u * 0.6, name: "dot active" });
  rep(k.circle(x0 + u * 6.2, cy + u * 3.2, u * 0.6, "#5b5f8a", { name: "dots" }), 3, 1, u * 1.4, 0);
  const ar = u * 3;
  k.circle(w - m - ar * 3 - u * 1.6, cy + u * 3.2, ar, "transparent", { stroke: "#5b5f8a", strokeWidth: Math.max(1, u * 0.25), name: "prev" });
  icon(k, "M19 12 L5 12 M11 6 L5 12 L11 18", w - m - ar * 4 - u * 1.6 + ar * 0.4, cy + u * 3.2 - ar * 0.6, ar * 1.2, "#e2e6f5", ar * 0.12, "prev arrow");
  k.circle(w - m - ar, cy + u * 3.2, ar, "#ffffff", { name: "next" });
  icon(k, ICONS.arrow, w - m - ar * 1.6, cy + u * 3.2 - ar * 0.6, ar * 1.2, "#0f172a", ar * 0.12, "next arrow");
  return k.build();
}

// ---------- 13 · Logo wall (X header) ----------
function logoWall(w: number, h: number): VecObject[] {
  const pal = P("wall", "#fbfbfd", "#ffffff", "#111827", "#5b6170", "#4f46e5", "#22d3ee", "#ffffff");
  const k = kit(w, h, pal, "clean");
  const { m, u } = k;
  k.bg(linear(120, "#ffffff", "#f1f2fb"));
  k.glow(0, h, u * 70, "#c7d2fe", 0.6);
  k.glow(w * 0.7, 0, u * 50, "#cffafe", 0.5);
  const colW = w * 0.3;
  const ey = k.eyebrow("Customers", m, h * 0.15, { size: u * 3 });
  const t = k.head("Trusted by 4,000+ product teams.", m, k.below(ey, u * 2.4), { size: u * 9, width: colW, name: "headline" });
  k.body("From two-person startups to public companies.", m, k.below(t, u * 3), { size: u * 3.8, width: colW });
  const gx = w * 0.37, gw = w - m - gx, g = u * 2.4, cw = (gw - g * 3) / 4, ch = (h - m * 2 - g) / 2;
  type Logo = { name: string; font: string; weight: number; upper?: boolean; tracking?: number; mark?: (cx: number, cy: number, s: number) => void };
  const ink = "#1f2433";
  const logos: Logo[] = [
    { name: "Lumen", font: "Plus Jakarta Sans", weight: 800, mark: (x, y, s) => { k.polygon(x - s / 2, y - s / 2, s, s, linear(135, "#4f46e5", "#22d3ee"), 6, { name: "lumen mark" }); } },
    { name: "northwind", font: "Fraunces", weight: 600 },
    { name: "ORBIT", font: "JetBrains Mono", weight: 700, tracking: 0.2, mark: (x, y, s) => { k.circle(x, y, s / 2, "transparent", { stroke: ink, strokeWidth: s * 0.16, name: "orbit mark" }); k.circle(x + s * 0.3, y - s * 0.3, s * 0.14, "#f97316", { name: "orbit moon" }); } },
    { name: "Fieldkit", font: "Plus Jakarta Sans", weight: 700, mark: (x, y, s) => { k.rect(x - s / 2, y - s / 2, s, s, ink, { rx: s * 0.28, name: "fieldkit mark" }); k.rect(x - s * 0.18, y - s * 0.18, s * 0.36, s * 0.36, "#ffffff", { rx: s * 0.08, name: "fieldkit cut" }); } },
    { name: "Sable & Co", font: "Fraunces", weight: 500 },
    { name: "kappa", font: "Plus Jakarta Sans", weight: 800, mark: (x, y, s) => { k.star(x - s / 2, y - s / 2, s, s, "#f43f5e", 4, 0.42, { name: "kappa mark" }); } },
    { name: "HALDEN", font: "JetBrains Mono", weight: 500, tracking: 0.32 },
    { name: "Brightline", font: "Plus Jakarta Sans", weight: 700, mark: (x, y, s) => { k.rect(x - s / 2, y - s / 2, s * 0.38, s, "#0ea5e9", { rx: s * 0.1, name: "bright bar" }); k.rect(x + s * 0.06, y - s * 0.2, s * 0.38, s * 0.7, ink, { rx: s * 0.1, name: "line bar" }); } },
  ];
  logos.forEach((l, i) => {
    const x = gx + (i % 4) * (cw + g), y = m + Math.floor(i / 4) * (ch + g);
    k.rect(x, y, cw, ch, "#ffffff", { rx: u * 3, stroke: "#e9eaf3", strokeWidth: Math.max(1, u * 0.2), shadow: softShadow(k, 0.5, "#4f46e5"), name: `${l.name} cell` });
    const s = u * 5, gapM = u * 1.6, size = u * 5.2;
    const t0 = k.text(l.name, x + cw / 2 + (l.mark ? (s + gapM) / 2 : 0), y + ch / 2 - size * 0.62, { size, font: l.font, weight: l.weight, color: ink, align: "center", tracking: l.tracking, name: `${l.name} wordmark` });
    l.mark?.(k.left(t0) - gapM - s / 2, y + ch / 2, s);
  });
  return k.build();
}

// ---------- 14 · Pricing tiers (HD) ----------
function pricing(w: number, h: number): VecObject[] {
  const pal = P("tiers", "#f7f8fc", "#ffffff", "#0f1222", "#565d72", "#5b3df5", "#ffd166", "#ffffff");
  const k = kit(w, h, pal, "editorial");
  const { m, u } = k;
  k.bg(linear(180, "#f1efff", "#f9fafc"));
  k.glow(w / 2, h * 0.05, u * 70, "#c9bfff", 0.45);
  const ey = k.eyebrow("Pricing", 0, m * 0.9, { size: u * 2, width: w, align: "center" });
  const t = k.head("Simple plans that scale with you.", 0, k.below(ey, u * 1.6), { size: u * 6, width: w, align: "center", name: "headline" });
  // billing toggle
  const ty = k.below(t, u * 2.6), tw = u * 34, th = u * 5.6;
  k.rect(w / 2 - tw / 2, ty, tw, th, "#ffffff", { rx: th / 2, stroke: "#e2e0f0", strokeWidth: Math.max(1, u * 0.12), name: "toggle" });
  k.pill("Monthly", w / 2 - tw / 2 + u * 0.6, ty + u * 0.6, { size: u * 2, bg: pal.ink, color: "#ffffff", minW: tw / 2 - u * 0.6, padY: u * 1.05 });
  k.text("Yearly  −20%", w / 2 + tw / 4, ty + th / 2 - u * 1.2, { size: u * 2, font: k.pair.body, weight: 600, color: pal.muted, align: "center" });
  const cw = u * 45, g = u * 3, x0 = (w - cw * 3 - g * 2) / 2, cy = ty + th + u * 6, ch = h - m * 0.7 - cy;
  const plans = [
    { name: "Starter", price: "$0", sub: "For solo makers trying things out.", feats: ["3 projects", "Basic templates", "PNG + SVG export", "Community support"], cta: "Start free" },
    { name: "Pro", price: "$24", sub: "For freelancers who ship every week.", feats: ["Unlimited projects", "Brand kit + fonts", "PDF + print export", "Priority support"], cta: "Start 14-day trial" },
    { name: "Team", price: "$79", sub: "For studios that share one library.", feats: ["Everything in Pro", "10 seats included", "Shared libraries", "SSO + audit log"], cta: "Talk to sales" },
  ];
  plans.forEach((p, i) => {
    const pop = i === 1;
    const x = x0 + i * (cw + g), y = pop ? cy - u * 2.4 : cy, hh = pop ? ch + u * 2.4 : ch, pad = u * 4;
    const fg = pop ? "#ffffff" : pal.ink, mute = pop ? "#d4ccff" : pal.muted;
    k.rect(x, y, cw, hh, pop ? linear(160, "#3b1fd1", "#1b1260") : "#ffffff", { rx: u * 2.6, shadow: softShadow(k, pop ? 3 : 1, pop ? "#3b1fd1" : "#1b1260"), stroke: pop ? undefined : "#e6e4f2", strokeWidth: pop ? undefined : Math.max(1, u * 0.12), name: `${p.name} card` });
    if (pop) k.pill("Most popular", x + cw - pad, y + pad - u * 0.6, { size: u * 1.9, anchor: "right", bg: pal.accent2, color: pal.ink });
    const nm = k.text(p.name, x + pad, y + pad, { size: u * 2.2, font: k.pair.body, weight: 700, color: pop ? "#ffd166" : pal.accent, upper: true, tracking: 0.14, name: "plan" });
    const pr = k.head(p.price, x + pad, k.below(nm, u * 1.6), { size: u * 7.4, color: fg, name: "price" });
    k.text("/ month", k.right(pr, u * 1.2), k.top(pr) + pr.h - u * 4.6, { size: u * 2.2, font: k.pair.body, color: mute });
    const sb = k.text(p.sub, x + pad, k.below(pr, u * 0.8), { size: u * 2.2, font: k.pair.body, color: mute, width: cw - pad * 2 });
    const hy = k.below(sb, u * 2.6);
    k.hr(x + pad, hy, cw - pad * 2, pop ? "#4b3aa8" : "#ecebf4", Math.max(1, u * 0.12));
    p.feats.forEach((f, j) => {
      const fy = hy + u * 3 + j * u * 4.6;
      checkDot(k, x + pad, fy, u * 2.6, pop ? "#4f3be0" : "#efebff", pop ? "#ffffff" : pal.accent);
      k.text(f, x + pad + u * 4, fy + u * 0.05, { size: u * 2.2, font: k.pair.body, color: fg, name: "feature" });
    });
    k.pill(p.cta, x + pad, y + hh - pad - u * 5.6, { size: u * 2.2, bg: pop ? "#ffffff" : i === 0 ? "#f1efff" : pal.ink, color: pop || i === 0 ? pal.ink : "#ffffff", minW: cw - pad * 2, rx: u * 1.4, padY: u * 1.6 });
  });
  return k.build();
}

// ---------- 15 · Team (link) ----------
function teamRow(w: number, h: number): VecObject[] {
  const pal = P("team", "#f6f1ea", "#ffffff", "#2a1f1a", "#6b5d52", "#a3441f", "#e9c9a8", "#ffffff");
  const k = kit(w, h, pal, "elegant");
  const { m, u } = k;
  k.bg();
  k.blob(w * 0.04, h * 0.95, u * 26, "#efd9c2", 3, { name: "blob" });
  const colW = w * 0.3;
  const ey = k.eyebrow("Meet the team", m, h * 0.17, { size: u * 2.2 });
  const t = k.head("Small team, big care.", m, k.below(ey, u * 2), { size: u * 7, width: colW, name: "headline" });
  const d = k.body("Twelve designers and engineers across four time zones.", m, k.below(t, u * 2.4), { size: u * 2.5, width: colW });
  k.pill("We're hiring · 3 roles  →", m, k.below(d, u * 4.4), { size: u * 2.2, bg: pal.ink, color: "#ffffff", padY: u * 1.5 });
  const people: [string, string, string, number][] = [
    ["portrait1", "Priya Nair", "Design lead", 0.3],
    ["fashion1", "Sam Okoro", "Founder", 0.2],
    ["portrait2", "Lena Sato", "Engineering", 0.3],
    ["portrait4", "Inés Duarte", "Brand", 0.3],
  ];
  const ax = w * 0.4, g = u * 2.2, aw = (w - m - ax - g * 3) / 4, ah = u * 58;
  people.forEach(([key, name, role, fy], i) => {
    const x = ax + i * (aw + g), y = m + (i % 2 ? u * 6 : 0);
    k.photo(key, x, y, aw, ah, { shape: "arch", focusY: fy, name: `${name} photo` });
    const n = k.text(name, x + aw / 2, y + ah + u * 2.4, { size: u * 2.6, font: k.pair.display, weight: 700, color: pal.ink, align: "center", name: "name" });
    k.text(role, x + aw / 2, k.below(n, u * 0.4), { size: u * 2, font: k.pair.body, weight: 600, color: pal.accent, align: "center", upper: true, tracking: 0.12, name: "role" });
  });
  return k.build();
}

// ---------- 16 · Portfolio mosaic (HD) ----------
function workGrid(w: number, h: number): VecObject[] {
  const pal = P("halden", "#0e0e0e", "#1a1a1a", "#f5f2ec", "#aaa397", "#ff6a3d", "#f5f2ec", "#0e0e0e", true);
  const k = kit(w, h, pal, "grotesk");
  const { m, u } = k;
  k.bg();
  k.glow(0, h, u * 60, "#ff6a3d", 0.18);
  k.text("Studio Halden", m, m, { size: u * 2.4, font: k.pair.display, weight: 700, color: "#ffffff", name: "brand" });
  const colW = w * 0.3;
  const ey = k.eyebrow("Portfolio  ·  2021—26", m, h * 0.3, { size: u * 2 });
  const t = k.head("Selected work.", m, k.below(ey, u * 2), { size: u * 9.4, width: colW, color: "#ffffff", name: "headline" });
  const d = k.body("Interiors, architecture and identity for people who care about the details.", m, k.below(t, u * 2.6), { size: u * 2.4, width: colW * 0.9 });
  k.pill("View all 48 projects  →", m, k.below(d, u * 4.6), { size: u * 2.2, bg: pal.accent, color: "#0e0e0e", padX: u * 3, padY: u * 1.6 });
  k.circle(m + u * 0.8, h - m - u * 1.2, u * 0.8, "#4ade80", { name: "status dot" });
  k.body("Open for commissions — spring 2027", m + u * 2.8, h - m - u * 2.4, { size: u * 2, color: "#d6d0c4" });
  // mosaic
  const X0 = w * 0.38, X1 = w - m, Y0 = m, Y1 = h - m, W = X1 - X0, H = Y1 - Y0, g = u * 1.6;
  const tiles: [string, number, number, number, number, string][] = [
    ["interior1", X0, Y0, W * 0.6 - g / 2, H * 0.58 - g / 2, "Aalto House  ·  Interior"],
    ["house4", X0 + W * 0.6 + g / 2, Y0, W * 0.4 - g / 2, H * 0.58 - g / 2, "Nightfall  ·  Architecture"],
    ["workspace4", X0, Y0 + H * 0.58 + g / 2, W * 0.38 - g / 2, H * 0.42 - g / 2, "Desk Co.  ·  Brand"],
    ["city3", X0 + W * 0.38 + g / 2, Y0 + H * 0.58 + g / 2, W * 0.62 - g / 2, H * 0.42 - g / 2, "Harbor Lights  ·  Campaign"],
  ];
  for (const [key, x, y, tw, th, cap] of tiles) {
    k.photo(key, x, y, tw, th, { shape: "round", rx: u * 1.6, name: cap.split("  ·")[0] });
    k.pill(cap, x + u * 2, y + th - u * 2 - u * 4.6, { size: u * 1.9, bg: "#ffffff", color: "#141414", padY: u * 1.1, weight: 600 });
  }
  return k.build();
}

// ---------- 17 · Blog cards (link) ----------
function journalGrid(w: number, h: number): VecObject[] {
  const pal = P("journal", "#faf8f4", "#ffffff", "#1f1b16", "#6b6358", "#a34a26", "#e8d9bf", "#ffffff");
  const k = kit(w, h, pal, "fashion");
  const { m, u } = k;
  k.bg();
  const t = k.head("The Journal", m, m - u * 1.4, { size: u * 7.4, name: "headline" });
  k.text("All posts  →", w - m, k.top(t) + u * 2.4, { size: u * 2.4, font: k.pair.body, weight: 600, color: pal.accent, align: "right" });
  k.body("Essays on design, tools and calm work.", m, k.below(t, u * 0.6), { size: u * 2.4 });
  const posts: [string, string, string, string, number][] = [
    ["workspace2", "Design", "Why we stopped chasing pixel perfection", "Mar 4  ·  6 min read", 0.5],
    ["coffee3", "Rituals", "The case for a slow, analog morning", "Feb 26  ·  4 min read", 0.5],
    ["travel1", "Field trip", "Notes from a remote month in Norway", "Feb 12  ·  9 min read", 0.5],
  ];
  const g = u * 3.6, cw = (w - m * 2 - g * 2) / 3, y0 = k.below(t, u * 7.6), ch = h - m - y0;
  posts.forEach(([key, cat, title, meta, fy], i) => {
    const x = m + i * (cw + g), pad = u * 2;
    k.rect(x, y0, cw, ch, "#ffffff", { rx: u * 2, shadow: softShadow(k, 1, "#3a2a1a"), name: "post card" });
    const ph = ch * 0.5;
    k.photo(key, x + pad * 0.7, y0 + pad * 0.7, cw - pad * 1.4, ph, { shape: "round", rx: u * 1.4, focusY: fy, name: `${cat} cover` });
    const c = k.text(cat, x + pad, y0 + pad * 0.7 + ph + u * 2.4, { size: u * 1.9, font: k.pair.body, weight: 700, color: pal.accent, upper: true, tracking: 0.18, name: "category" });
    k.text(title, x + pad, k.below(c, u * 1), { size: u * 3.8, font: k.pair.display, weight: 600, color: pal.ink, width: cw - pad * 2, name: "post title" });
    k.text(meta, x + pad, y0 + ch - pad - u * 2.4, { size: u * 1.9, font: k.pair.body, color: pal.muted, name: "meta" });
  });
  return k.build();
}

// ---------- 18 · Contact + map (link) ----------
function contactSplit(w: number, h: number): VecObject[] {
  const pal = P("visit", "#eef0e8", "#ffffff", "#17261f", "#55635b", "#0f7f57", "#ffcf5c", "#ffffff");
  const k = kit(w, h, pal, "rounded");
  const { m, u } = k;
  k.bg("#e9ede4");
  // map
  k.blob(w * 0.62, h * 0.18, u * 16, "#cfe5c4", 4, { name: "park" });
  k.blob(w * 0.9, h * 0.78, u * 20, "#cfe5c4", 9, { name: "park" });
  k.path(w * 0.42, h * 0.6, w * 0.6, h * 0.5, `M0 ${h * 0.3} C${w * 0.15} ${h * 0.1} ${w * 0.3} ${h * 0.35} ${w * 0.6} ${h * 0.05} L${w * 0.6} ${h * 0.5} L0 ${h * 0.5} Z`, "#bcdcf0", { name: "canal" });
  const road = (x: number, y: number, len: number, rot: number, major = false) =>
    k.rect(x, y, len, major ? u * 3 : u * 1.8, major ? "#ffe3a3" : "#ffffff", { rotation: rot, name: major ? "avenue" : "street", stroke: major ? "#f2cf7c" : "#dde2d6", strokeWidth: 1 });
  for (let i = 0; i < 5; i++) road(w * 0.35, h * (0.1 + i * 0.2), w * 0.7, 0);
  for (let i = 0; i < 6; i++) road(w * (0.4 + i * 0.11) - h * 0.6, h * 0.5, h * 1.3, 90);
  road(w * 0.36, h * 0.48, w * 0.8, -24, true);
  const px = w * 0.73, py = h * 0.4;
  k.circle(px, py + u * 6, u * 9, pal.accent, { opacity: 12, name: "pulse" });
  k.circle(px, py + u * 6, u * 5, pal.accent, { opacity: 22, name: "pulse" });
  k.path(px - u * 3, py - u * 2, u * 6, u * 8, sc("M12 32 C12 32 0 20 0 12 C0 5.4 5.4 0 12 0 C18.6 0 24 5.4 24 12 C24 20 12 32 12 32 Z", u * 6), linear(180, "#16a46f", "#0b6a47"), { name: "pin", shadow: softShadow(k, 1.2, "#0b3b29") });
  k.circle(px, py + u * 1.1, u * 1.2, "#ffffff", { name: "pin dot" });
  k.pill("Northwind Studio", px + u * 4, py - u * 1.4, { size: u * 2.1, bg: "#ffffff", color: pal.ink, shadow: softShadow(k, 0.8) });
  // card
  const cx = m, cy = m, cw = w * 0.4, pad = u * 5;
  const cardAt = k.objs.length;
  const ey = k.eyebrow("Visit us", cx + pad, cy + pad, { size: u * 2.3 });
  const t = k.head("Come say hello.", cx + pad, k.below(ey, u * 1.4), { size: u * 7.4, width: cw - pad * 2, name: "headline" });
  const rows: [string, string][] = [["pin", "48 Canal Street, Amsterdam"], ["clock", "Mon–Fri  ·  9:00–18:00"], ["mail", "hello@northwind.studio"]];
  let y = k.below(t, u * 4.4);
  for (const [ic, label] of rows) {
    const s = u * 5.6;
    k.rect(cx + pad, y, s, s, "#e6f4ec", { rx: u * 1.2, name: `${ic} chip` });
    const is = s * 0.6, ix = cx + pad + (s - is) / 2, iy = y + (s - is) / 2;
    if (ic === "clock") {
      k.circle(ix + is / 2, iy + is / 2, is * 0.38, "transparent", { stroke: pal.accent, strokeWidth: is / 11, name: "clock" });
      icon(k, ICONS.hand, ix, iy, is, pal.accent, is / 11, "clock hands");
    } else icon(k, ic === "pin" ? ICONS.pin : ICONS.mail, ix, iy, is, pal.accent, is / 11, `${ic} icon`);
    k.text(label, cx + pad + s + u * 2, y + s / 2 - u * 1.6, { size: u * 2.6, font: k.pair.body, color: pal.ink, name: "detail" });
    y += s + u * 2.4;
  }
  const gd = k.pill("Get directions  →", cx + pad, y + u * 2.4, { size: u * 2.3, bg: pal.accent, color: "#ffffff", padY: u * 1.5 });
  // card sized to its content, slipped in under it
  k.rect(cx, cy, cw, k.below(gd.box, pad) - cy, "#ffffff", { rx: u * 2.6, shadow: softShadow(k, 2.4, "#17261f"), name: "contact card" });
  k.objs.splice(cardAt, 0, k.objs.pop()!);
  return k.build();
}

// ---------- 19 · Our story timeline (link) ----------
function storySplit(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { m, u, pal } = k;
  k.bg();
  k.circle(w * 0.95, h * 0.05, u * 24, pal.accent2, { opacity: 30, name: "sun" });
  const pw = w * 0.3;
  k.photo("office1", m, m, pw, h - m, { shape: "arch", focusX: 0.45, name: "team photo" });
  const x0 = m + pw + u * 8, cw = w - m - x0;
  const ey = k.eyebrow("Our story", x0, m + u * 4, { size: u * 2.2 });
  const t = k.head("From a garage bench to forty people.", x0, k.below(ey, u * 2), { size: u * 7.8, width: cw, accent: { word: "forty people.", color: pal.accent }, name: "headline" });
  const ry = Math.max(k.below(t, u * 9), h * 0.6);
  k.hr(x0, ry, cw, pal.ink, Math.max(1, u * 0.25), { opacity: 25 });
  const steps: [string, string][] = [["2019", "First prototype on a garage bench"], ["2021", "Seed round and our first hire"], ["2023", "10,000 customers in 40 countries"], ["2026", "Forty people, four cities"]];
  const sw = cw / 4;
  steps.forEach(([yr, txt], i) => {
    const x = x0 + i * sw, last = i === steps.length - 1;
    k.circle(x + u * 1.3, ry, u * 1.3, last ? pal.accent : pal.bg, { stroke: pal.accent, strokeWidth: Math.max(1, u * 0.4), name: "milestone" });
    const y = k.text(yr, x, ry + u * 3.4, { size: u * 4.6, font: k.pair.display, color: last ? pal.accent : pal.ink, name: "year" });
    k.body(txt, x, k.below(y, u * 0.6), { size: u * 2.4, width: sw - u * 3 });
  });
  return k.build();
}

// ---------- 20 · Services list (link) ----------
function servicesMenu(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "condensed");
  const { m, u, pal } = k;
  k.bg(linear(135, "#10201a", "#0b1712"));
  k.glow(w * 0.1, h * 0.9, u * 50, "#b8e05a", 0.14);
  const colW = w * 0.32;
  const ey = k.eyebrow("Services", m, h * 0.2, { size: u * 2.2 });
  const t = k.head("What we do best.", m, k.below(ey, u * 1.6), { size: u * 13, width: colW, color: "#ffffff", name: "headline" });
  const d = k.body("A small senior team for brands that want fewer, better things.", m, k.below(t, u * 2), { size: u * 2.5, width: colW });
  k.pill("Start a project  →", m, k.below(d, u * 4.4), { size: u * 2.3, bg: pal.accent, color: "#10201a", padY: u * 1.5, padX: u * 2.8 });
  const x0 = w * 0.44, cw = w - m - x0, rh = (h - m * 2) / 4;
  const rows: [string, string][] = [["Brand identity", "Naming, logo systems and guidelines"], ["Websites", "Design and build in Next.js and Framer"], ["Product design", "Flows, prototypes and design systems"], ["Campaigns", "Launch films, social and print"]];
  rows.forEach(([ttl, desc], i) => {
    const y = m + i * rh, hi = i === 1;
    if (hi) k.rect(x0 - u * 2.4, y + u * 0.6, cw + u * 2.4, rh - u * 1.2, "#1b3328", { rx: u * 2, name: "hover row" });
    else if (i > 0 && i !== 2) k.hr(x0, y, cw, "#2a4236", Math.max(1, u * 0.15));
    const mid = y + rh / 2;
    k.text(`0${i + 1}`, x0, mid - u * 2.6, { size: u * 3, font: k.pair.display, color: pal.accent, name: "number" });
    const tt = k.text(ttl, x0 + u * 7, mid - u * 4.4, { size: u * 5.6, font: k.pair.display, color: "#ffffff", name: "service" });
    k.body(desc, x0 + u * 7, k.below(tt, u * 0.2), { size: u * 2.1 });
    const ac = w - m - u * 3.6;
    k.circle(ac, mid, u * 3.2, hi ? pal.accent : "transparent", { stroke: hi ? undefined : "#3d5a4c", strokeWidth: hi ? 0 : Math.max(1, u * 0.2), name: "arrow button" });
    icon(k, ICONS.out, ac - u * 1.5, mid - u * 1.5, u * 3, hi ? "#10201a" : "#cfe3d6", u * 0.32, "arrow");
  });
  return k.build();
}

// ---------- 21 · Product demo thumbnail (YouTube) ----------
function saasDemo(w: number, h: number): VecObject[] {
  const pal = P("pulse", "#0b1e3f", "#ffffff", "#ffffff", "#c7d7fe", "#38bdf8", "#facc15", "#0b1e3f", true);
  const k = kit(w, h, pal, "heavy");
  const { m, u } = k;
  k.bg(linear(135, "#0a1a3a", "#1d4ed8"));
  k.glow(w * 0.9, h * 0.1, u * 50, "#38bdf8", 0.4);
  k.dots(m, h - m - u * 12, 8, 4, u * 3, u * 0.3, "#5b86ef", { opacity: 70 });
  const ey = k.pill("NEW  ·  PULSE 3.0", m, m, { size: u * 2.4, bg: "#facc15", color: "#0b1e3f", font: k.pair.body, weight: 700 });
  const t = k.head("Pulse 3.0\nin 5 minutes", m, k.below(ey.box, u * 3), { size: u * 10.4, width: w * 0.47, color: "#ffffff", accent: { word: "5 minutes", color: "#facc15" }, name: "headline" });
  k.body("Dashboards, alerts and AI weekly briefs.", m, k.below(t, u * 2.4), { size: u * 3.4, width: w * 0.44, color: "#dbe6ff" });
  // dashboard card
  const cx = w * 0.53, cy = h * 0.16, cw = w * 0.52, ch = h * 0.72;
  k.rect(cx, cy, cw, ch, "#ffffff", { rx: u * 2.4, shadow: softShadow(k, 3, "#020617"), name: "dashboard" });
  const pad = u * 4;
  const l = k.text("Revenue", cx + pad, cy + pad, { size: u * 2.4, font: k.pair.body, weight: 600, color: "#55627a" });
  const v = k.text("$84.2k", cx + pad, k.below(l, u * 0.6), { size: u * 6, font: k.pair.display, color: "#0b1e3f" });
  k.pill("+18%", k.right(v, u * 2), k.top(v) + u * 1.6, { size: u * 2.2, bg: "#dcfce7", color: "#14532d", weight: 700 });
  const gx = cx + pad, gy = k.below(v, u * 3), gw = w - m - gx, gh = cy + ch - pad - gy;
  const pts = [0.75, 0.62, 0.68, 0.48, 0.52, 0.34, 0.4, 0.2, 0.12];
  const xy = pts.map((p, i) => [(gw * i) / (pts.length - 1), gh * p]);
  let line = `M0 ${xy[0][1].toFixed(1)}`;
  for (let i = 1; i < xy.length; i++) {
    const [x1, y1] = xy[i - 1], [x2, y2] = xy[i], mx = (x1 + x2) / 2;
    line += ` C${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  for (let i = 1; i < 4; i++) k.hr(gx, gy + (gh * i) / 4, gw, "#eef2f8", Math.max(1, u * 0.15));
  k.path(gx, gy, gw, gh, `${line} L${gw.toFixed(1)} ${gh.toFixed(1)} L0 ${gh.toFixed(1)} Z`, linear(180, ["#38bdf8", 0, 0.35], ["#38bdf8", 1, 0]), { name: "area" });
  k.path(gx, gy, gw, gh, line, "transparent", { stroke: "#2563eb", strokeWidth: u * 0.6, name: "trend line" });
  // play button
  const pr = u * 7.4, pcx = cx + cw * 0.36, pcy = cy + ch * 0.6;
  k.circle(pcx, pcy, pr, "#ff0033", { name: "play button", shadow: softShadow(k, 2.4, "#7f0019") });
  k.path(pcx - pr * 0.3, pcy - pr * 0.42, pr * 0.78, pr * 0.84, `M0 0 L${(pr * 0.78).toFixed(1)} ${(pr * 0.42).toFixed(1)} L0 ${(pr * 0.84).toFixed(1)} Z`, "#ffffff", { name: "play" });
  k.pill("5:12", w - m, h - m - u * 5.4, { size: u * 2.6, anchor: "right", bg: "#020617", color: "#ffffff", rx: u * 0.8, padY: u * 1, padX: u * 1.4 });
  return k.build();
}

// ---------- 22 · Agency landing (HD) ----------
function agencyFront(w: number, h: number): VecObject[] {
  const pal = P("rue", "#0a0c10", "#16181d", "#f5f1e8", "#c9c2b3", "#d4af6a", "#f5f1e8", "#0a0c10", true);
  const k = kit(w, h, pal, "luxe");
  const { m, u } = k;
  k.bg();
  k.photo("city2", w * 0.3, 0, w * 0.7, h, { name: "night skyline", focusX: 0.7 });
  k.scrim(w * 0.3, 0, w * 0.45, h, "#07080b", "left", 1);
  k.scrim(0, h * 0.7, w, h * 0.3, "#07080b", "bottom", 0.8);
  k.scrim(0, 0, w, h * 0.2, "#07080b", "top", 0.7);
  k.text("RUE®", m, m * 0.8, { size: u * 3.6, font: k.pair.display, weight: 700, color: "#ffffff", tracking: 0.1, name: "brand" });
  k.body("Work        Studio        Journal        Contact", w - m, m * 0.8 + u * 1, { size: u * 2, color: "#e8e2d6", align: "right", weight: 500 });
  const ey = k.eyebrow("Independent brand studio", m, h * 0.27, { size: u * 2 });
  const t = k.head("Brands with a point of view.", m, k.below(ey, u * 2), { size: u * 12, width: w * 0.55, color: "#ffffff", accent: { word: "point of view.", color: pal.accent }, name: "headline" });
  const d = k.body("Identity, websites and art direction for founders who would rather be remembered than liked.", m, k.below(t, u * 3), { size: u * 2.4, width: w * 0.36, color: "#d9d3c7" });
  const b = k.pill("See our work  →", m, k.below(d, u * 4.4), { size: u * 2.2, bg: pal.accent, color: "#0a0c10", padX: u * 3, padY: u * 1.6 });
  k.text("Start a project", m + b.w + u * 3.4, k.top(b.box) + u * 1.6, { size: u * 2.2, font: k.pair.body, weight: 600, color: "#ffffff" });
  const by = h - m - u * 2.4;
  k.hr(m, by - u * 3, w - m * 2, "#ffffff", Math.max(1, u * 0.1), { opacity: 25 });
  k.body("Identity   ·   Web   ·   Art direction   ·   Motion", m, by, { size: u * 2, color: "#e8e2d6" });
  k.body("Lisbon — New York", w - m, by, { size: u * 2, color: "#e8e2d6", align: "right" });
  return k.build();
}

// ---------- 23 · Shop front (link) ----------
function shopFront(w: number, h: number): VecObject[] {
  const pal = P("loam", "#f3ebe0", "#fffaf3", "#3b2416", "#6e5a4a", "#a4532c", "#e7c9a5", "#ffffff");
  const k = kit(w, h, pal, "elegant");
  const { m, u } = k;
  k.bg();
  k.circle(w * 0.98, h * 0.02, u * 30, pal.accent2, { opacity: 45, name: "sun" });
  const pw = w * 0.34;
  k.photo("coffee4", m, m, pw, h - m, { shape: "arch", focusY: 0.55, name: "stoneware mug" });
  k.badge(m + pw - u * 1, m + u * 22, u * 7.4, "20%\noff", { size: u * 3.4, bg: pal.accent, color: "#ffffff", shadow: softShadow(k, 1) });
  const x0 = m + pw + u * 10, cw = w - m - x0;
  const ey = k.eyebrow("New  ·  The autumn edit", x0, h * 0.2, { size: u * 2.2 });
  const t = k.head("Goods for slow mornings.", x0, k.below(ey, u * 2), { size: u * 8.4, width: cw, accent: { word: "slow", color: pal.accent }, name: "headline" });
  const d = k.body("Hand-thrown stoneware, washed linen and refills that last. Made in small batches in Porto.", x0, k.below(t, u * 2.4), { size: u * 2.8, width: cw * 0.86 });
  const b = k.pill("Shop the edit  →", x0, k.below(d, u * 4.4), { size: u * 2.4, bg: pal.ink, color: "#ffffff", padX: u * 3, padY: u * 1.6 });
  k.body("Free shipping over $60", k.right(b.box, u * 3), k.top(b.box) + u * 1.6, { size: u * 2.2, color: pal.ink, weight: 600 });
  k.hr(x0, h - m - u * 5, cw, pal.ink, Math.max(1, u * 0.15), { opacity: 20 });
  k.body("loam.store  ·  @loam.goods", x0, h - m - u * 2.6, { size: u * 2.1 });
  return k.build();
}

// ---------- 24 · Newsletter header (X header) ----------
function newsletterHead(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.dots(w * 0.47, m, 6, 10, u * 4, u * 0.4, pal.accent2, { opacity: 80 });
  const px = w * 0.56, pw = w - m - px, ph = h - m * 2;
  k.rect(px + u * 4, m + u * 4, pw, ph - u * 4, pal.accent2, { rx: u * 4, opacity: 70, name: "photo accent" });
  k.photo("workspace3", px, m, pw, ph - u * 4, { shape: "round", rx: u * 4, name: "writing desk" });
  const cx = px - u * 8, cy = h - m - u * 22;
  k.rect(cx, cy, u * 64, u * 18, "#fffaf3", { rx: u * 3, shadow: softShadow(k, 1.6, "#3a2414"), name: "issue card" });
  const ie = k.eyebrow("Issue 142  ·  Sunday", cx + u * 4, cy + u * 3.4, { size: u * 2.4 });
  k.head("The art of the unhurried inbox", cx + u * 4, k.below(ie, u * 1), { size: u * 4, width: u * 56, name: "issue title" });
  const ey = k.eyebrow("A Sunday newsletter", m, h * 0.17, { size: u * 2.8 });
  const t = k.head("Fieldnotes", m, k.below(ey, u * 1.4), { size: u * 17, color: pal.ink, name: "masthead" });
  const d = k.body("Essays on calm work, good tools and slower thinking.", m, k.below(t, u * 1.4), { size: u * 3.6, width: w * 0.36 });
  const b = k.pill("Subscribe free", m, k.below(d, u * 4.4), { size: u * 3, bg: pal.accent, color: "#ffffff", padX: u * 3.4, padY: u * 1.8 });
  k.body("Join 38,000 readers", k.right(b.box, u * 3), k.top(b.box) + u * 1.8, { size: u * 3, color: pal.ink, weight: 600 });
  return k.build();
}

// ---------- 25 · Restaurant (link) ----------
function tableFront(w: number, h: number): VecObject[] {
  const k = kit(w, h, "espresso", "luxe");
  const { m, u, pal } = k;
  k.bg();
  k.photo("restaurant1", w * 0.25, 0, w * 0.75, h, { name: "dining room", focusX: 0.6 });
  k.scrim(w * 0.25, 0, w * 0.45, h, "#140c07", "left", 1);
  k.rect(0, 0, w * 0.25 + 1, h, "#140c07", { name: "panel" });
  k.scrim(0, h * 0.75, w, h * 0.25, "#140c07", "bottom", 0.7);
  k.path(m, m, u * 3, u * 4, sc("M12 1 C14 6 19 9 19 15 C19 19.5 15.9 23 12 23 C8.1 23 5 19.5 5 15 C5 11.5 7.5 9.5 8.5 7 C10 9 10.5 10.5 10.5 12 C12.5 9.5 13 5 12 1 Z", u * 4), linear(180, "#f4b26a", "#d9622b"), { name: "flame" });
  k.text("EMBER", m + u * 4.4, m + u * 0.2, { size: u * 3.4, font: k.pair.display, weight: 700, color: "#ffffff", tracking: 0.28, name: "brand" });
  const ey = k.eyebrow("Wood-fired kitchen  ·  Since 2014", m, h * 0.3, { size: u * 2.1 });
  const t = k.head("Wood-fired, every night.", m, k.below(ey, u * 1.6), { size: u * 10, width: w * 0.5, color: "#ffffff", accent: { word: "every night.", color: pal.accent }, name: "headline" });
  const d = k.body("Tue–Sun  ·  5–11 pm  ·  214 Mercer Street, New York", m, k.below(t, u * 2.6), { size: u * 2.4, color: "#e9dccb" });
  const b = k.pill("Book a table", m, k.below(d, u * 4.4), { size: u * 2.3, bg: pal.accent, color: "#1c1008", padX: u * 3, padY: u * 1.6 });
  k.pill("View the menu", m + b.w + u * 1.6, k.top(b.box), { size: u * 2.3, bg: "#140c07", color: "#f6eadb", stroke: "#8a7560", strokeWidth: Math.max(1, u * 0.2), padX: u * 3, padY: u * 1.6 });
  const rx = w - m - u * 28, ry = h - m - u * 9;
  k.rect(rx, ry, u * 28, u * 9, "#140c07", { rx: u * 1.6, opacity: 85, name: "rating card" });
  k.star(rx + u * 2.4, ry + u * 2.6, u * 3.6, u * 3.6, pal.accent, 5, 0.48, { name: "star" });
  const r1 = k.text("4.8 rating", rx + u * 7.6, ry + u * 1.6, { size: u * 2.4, font: k.pair.body, weight: 700, color: "#ffffff" });
  k.text("2,100 guest reviews", rx + u * 7.6, k.below(r1, u * 0.2), { size: u * 1.9, font: k.pair.body, color: "#d9c9b3" });
  return k.build();
}

// ---------- 26 · Real estate landing (HD) ----------
function listingsFront(w: number, h: number): VecObject[] {
  const pal = P("hale", "#0c2a22", "#ffffff", "#ffffff", "#dfe9e4", "#d8b36a", "#0c2a22", "#0c2a22", true);
  const k = kit(w, h, pal, "classic");
  const { m, u } = k;
  k.bg();
  k.photo("house3", 0, 0, w, h, { name: "villa with pool", focusX: 0.6 });
  k.scrim(0, 0, w * 0.75, h, "#0a231c", "left", 0.97);
  k.rect(0, 0, w * 0.3, h, "#0a231c", { opacity: 55, name: "shade" });
  k.scrim(0, 0, w, h * 0.2, "#0a231c", "top", 0.85);
  k.text("Hale Estates", m, m * 0.8, { size: u * 3.2, font: k.pair.display, color: "#ffffff", name: "brand" });
  const li = k.pill("List your home", w - m, m * 0.8 - u * 0.4, { size: u * 2, anchor: "right", bg: "#ffffff", color: "#0c2a22" });
  k.body("Buy        Rent        Sell        Agents", w - m - li.w - u * 4, m * 0.8 + u * 0.6, { size: u * 2, color: "#ffffff", align: "right", weight: 500 });
  const ey = k.eyebrow("Lisbon  ·  Porto  ·  Algarve", m, h * 0.25, { size: u * 2 });
  const t = k.head("Find the quiet street.", m, k.below(ey, u * 1.8), { size: u * 10, width: w * 0.42, accent: { word: "quiet", color: pal.accent }, name: "headline" });
  const d = k.body("2,400 vetted homes, real photos and agents who pick up the phone.", m, k.below(t, u * 2.4), { size: u * 2.4, width: w * 0.32 });
  // search card
  const sy = k.below(d, u * 5), sw = w * 0.56, sh = u * 10;
  k.rect(m, sy, sw, sh, "#ffffff", { rx: u * 1.8, shadow: softShadow(k, 2.4, "#04120d"), name: "search card" });
  const segs: [string, string][] = [["Location", "Cascais, Lisbon"], ["Type", "Villa"], ["Budget", "€400k – €900k"]];
  const btnW = u * 16, segW = (sw - btnW - u * 2) / 3;
  segs.forEach(([lab, val], i) => {
    const x = m + u * 3 + i * segW;
    if (i) k.rect(x - u * 1.6, sy + u * 2.4, Math.max(1, u * 0.12), sh - u * 4.8, "#e1e7e4", { name: "divider" });
    const l = k.text(lab, x, sy + u * 2, { size: u * 1.9, font: k.pair.body, weight: 700, color: "#5d6e67", upper: true, tracking: 0.12 });
    k.text(val, x, k.below(l, u * 0.6), { size: u * 2.4, font: k.pair.body, weight: 600, color: "#0c2a22" });
  });
  k.pill("Search", m + sw - u * 1.4, sy + u * 1.4, { size: u * 2.3, anchor: "right", bg: "#0c2a22", color: "#ffffff", rx: u * 1.2, minW: btnW - u * 1.4, padY: (sh - u * 2.8 - u * 2.3 * 1.2) / 2 });
  // listing card
  const cw = u * 42, ch = u * 36, cx = w - m - cw, cy = h - m - ch;
  k.rect(cx, cy, cw, ch, "#ffffff", { rx: u * 2, shadow: softShadow(k, 2.6, "#04120d"), name: "listing card" });
  k.photo("interior2", cx + u * 1.4, cy + u * 1.4, cw - u * 2.8, ch * 0.58, { shape: "round", rx: u * 1.4, name: "living room" });
  k.pill("New listing", cx + u * 3, cy + u * 3, { size: u * 1.9, bg: "#ffffff", color: "#0c2a22" });
  const n = k.text("Casa Lumen, Cascais", cx + u * 3, cy + ch * 0.58 + u * 3.6, { size: u * 2.6, font: k.pair.display, color: "#0c2a22" });
  k.text("€640,000  ·  3 bd  ·  2 ba  ·  180 m²", cx + u * 3, k.below(n, u * 0.8), { size: u * 2, font: k.pair.body, color: "#4d5e57" });
  return k.build();
}

// ---------- 27 · Gym (link) ----------
function gymFront(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "impact");
  const { m, u, pal } = k;
  k.bg();
  const px = w * 0.46;
  k.photo("fitness4", px, 0, w - px, h, { name: "barbell lift", focusY: 0.35 });
  k.scrim(px, 0, w * 0.3, h, pal.bg, "left", 1);
  k.glow(w * 0.25, h * 0.5, u * 50, "#c6ff3d", 0.1);
  const ey = k.eyebrow("Pulse  ·  Strength club", m, m + u * 2, { size: u * 2.2 });
  const t = k.head("STRONG LOOKS GOOD ON YOU", m, k.below(ey, u * 2), { size: u * 12.4, width: w * 0.5, color: "#ffffff", accent: { word: "GOOD", color: pal.accent }, name: "headline" });
  const d = k.body("Coached classes, open gym and recovery — 6 am to 11 pm, every day.", m, k.below(t, u * 2.4), { size: u * 2.5, width: w * 0.42, color: "#c9c9d4" });
  k.pill("Start your free week  →", m, k.below(d, u * 4), { size: u * 2.4, bg: pal.accent, color: "#0b0b0f", padX: u * 3, padY: u * 1.6 });
  let cx = m;
  for (const c of ["HIIT 06:30", "Strength 12:00", "Mobility 18:30"]) {
    const p = k.pill(c, cx, h - m - u * 4.8, { size: u * 2, bg: "#1c1c24", color: "#ffffff", stroke: "#33333f", strokeWidth: 1, weight: 600 });
    cx += p.w + u * 1.4;
  }
  return k.build();
}

// ---------- 28 · Online school (link) ----------
function campusFront(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "friendly");
  const { m, u, pal } = k;
  k.bg(linear(160, "#eaf4ff", "#f8fbff"));
  const px = w * 0.53, pw = w - m - px, ph = h - m * 2;
  k.rect(px - u * 3, m - u * 3, pw, ph, pal.accent2, { rx: u * 3, name: "photo accent" });
  k.photo("office2", px, m, pw, ph, { shape: "round", rx: u * 3, name: "learners photo", focusX: 0.5 });
  // rating chip
  const rc = k.pill("4.9  ·  2,300 learners", w - m - u * 2.4, m + u * 2.4, { size: u * 2, anchor: "right", bg: "#ffffff", color: pal.ink, padX: u * 2, shadow: softShadow(k, 0.8) });
  k.star(k.left(rc.box) - u * 0.2 - u * 3, m + u * 2.4 + (rc.h - u * 2.6) / 2, u * 2.6, u * 2.6, "#f5a524", 5, 0.48, { name: "star" });
  // cohort card
  const cx = px - u * 6, cy = h - m - u * 15, cw = u * 40;
  k.rect(cx, cy, cw, u * 12.4, "#ffffff", { rx: u * 2, shadow: softShadow(k, 1.8, "#10243e"), name: "cohort card" });
  const cl = k.text("Next cohort starts", cx + u * 2.6, cy + u * 2.2, { size: u * 2, font: k.pair.body, color: pal.muted });
  k.text("January 12", cx + u * 2.6, k.below(cl, u * 0.4), { size: u * 3.2, font: k.pair.display, weight: 700, color: pal.ink });
  ["#2459c4", "#f59e0b", "#0f7f57"].forEach((c, i) => k.circle(cx + cw - u * 10.4 + i * u * 3, cy + u * 6.2, u * 2, c, { stroke: "#ffffff", strokeWidth: Math.max(1, u * 0.4), name: "avatar" }));
  const colW = w * 0.4;
  const ey = k.eyebrow("Campus  ·  Live online courses", m, h * 0.16, { size: u * 2.1 });
  const t = k.head("Learn with live humans.", m, k.below(ey, u * 2), { size: u * 8.4, width: colW, accent: { word: "live humans.", color: pal.accent }, name: "headline" });
  const d = k.body("Small cohorts, real mentors and career help — not another video library.", m, k.below(t, u * 2.6), { size: u * 2.6, width: colW * 0.95 });
  const b = k.pill("Explore courses", m, k.below(d, u * 4.6), { size: u * 2.3, bg: pal.accent, color: "#ffffff", padX: u * 3, padY: u * 1.6 });
  k.pill("Talk to an advisor", m + b.w + u * 1.6, k.top(b.box), { size: u * 2.3, bg: "#ffffff", color: pal.ink, stroke: "#c8d6ea", strokeWidth: Math.max(1, u * 0.2), padX: u * 3, padY: u * 1.6 });
  return k.build();
}

// ---------- 29 · Nonprofit banner (X header) ----------
function causeBanner(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "modern");
  const { m, u, pal } = k;
  k.bg();
  const px = w * 0.5;
  k.photo("travel4", px, 0, w - px, h, { name: "lake and forest", focusY: 0.5 });
  k.scrim(px, 0, w * 0.28, h, pal.bg, "left", 1);
  k.glow(w * 0.1, h * 0.1, u * 60, "#67c5b3", 0.18);
  const ey = k.eyebrow("Harbor Fund  ·  Clean water", m, h * 0.14, { size: u * 3 });
  const t = k.head("Small gifts, compounded.", m, k.below(ey, u * 2), { size: u * 15, width: w * 0.5, color: "#ffffff", accent: { word: "compounded.", color: pal.accent }, name: "headline" });
  const d = k.body("92¢ of every $1 goes straight to the work.", m, k.below(t, u * 2), { size: u * 4, color: "#cfdcd8" });
  const py = k.below(d, u * 8);
  const r = k.text("$184,200 raised", m, py, { size: u * 4, font: k.pair.body, weight: 700, color: "#ffffff" });
  k.text("of $250,000", k.right(r, u * 2), py + u * 0.4, { size: u * 3.6, font: k.pair.body, color: "#cfdcd8" });
  const bw = w * 0.32, by = k.below(r, u * 2);
  k.rect(m, by, bw, u * 2, "#24504f", { rx: u, name: "progress track" });
  k.rect(m, by, bw * 0.74, u * 2, linear(90, "#67c5b3", pal.accent), { rx: u, name: "progress" });
  k.pill("Donate now", m + bw + u * 5, py - u * 0.4, { size: u * 3.6, bg: pal.accent, color: "#0f2e2f", padX: u * 4, padY: u * 2 });
  return k.build();
}

// ---------- 30 · Festival (link) ----------
function festivalFront(w: number, h: number): VecObject[] {
  const pal = P("volt", "#150826", "#241040", "#ffffff", "#d8ccef", "#d9f99d", "#a855f7", "#150826", true);
  const k = kit(w, h, pal, "condensed");
  const { m, u } = k;
  k.bg();
  k.photo("concert4", 0, 0, w, h, { name: "festival crowd", focusY: 0.4 });
  k.rect(0, 0, w, h, linear(90, "#150826", "#2b0d52"), { opacity: 45, name: "tint" });
  k.scrim(0, h * 0.35, w, h * 0.65, "#150826", "bottom", 0.96);
  k.scrim(0, 0, w, h * 0.25, "#150826", "top", 0.7);
  k.eyebrow("Riverside Park  ·  July 17–19, 2026", m, m, { size: u * 2.3, color: "#ffffff" });
  k.pill("Early bird −30%", w - m, m - u * 1.2, { size: u * 2.3, anchor: "right", bg: pal.accent, color: "#150826" });
  const t = k.head("VOLT", m - u * 0.6, h - m - u * 38, { size: u * 34, color: "#ffffff", name: "title" });
  const x0 = k.right(t, u * 6), cw = w - m - x0;
  const s = k.head("Three days of loud.", x0, h * 0.44, { size: u * 9.4, width: cw, color: pal.accent, name: "tagline" });
  const l = k.body("GLASS TIDES  ·  MIRA SOL  ·  KANO  ·  NOVA ROSE  ·  + 40 more", x0, k.below(s, u * 1.6), { size: u * 2.6, width: cw, color: "#ffffff", weight: 600 });
  k.pill("Get tickets  →", x0, k.below(l, u * 3.6), { size: u * 2.4, bg: pal.accent, color: "#150826", padX: u * 3, padY: u * 1.5 });
  k.glow(w * 0.2, h * 0.75, u * 40, "#a855f7", 0.3);
  return k.build();
}

export const WEB_TEMPLATES: Template[] = [
  { id: "web-hero", name: "SaaS landing hero", presetId: "hd", tags: ["hero", "saas", "landing", "cta", "product"], palette: ["#f6f8fc", "#0a2540", "#635bff"], build: heroSplit },
  { id: "web-dots", name: "Pattern pack", presetId: "sq", tags: ["pattern", "background", "tile", "dark", "gradient"], palette: ["#0a0a0f", "#8b7bff", "#67e8f9"], build: patternTile },
  { id: "web-icons", name: "Icon set showcase", presetId: "sq", tags: ["icons", "set", "ui", "design system"], palette: ["#f6f5f2", "#16161d", "#e5482a"], build: iconSet },
  { id: "web-btn", name: "Button states", presetId: "link", tags: ["button", "cta", "states", "components", "ui kit"], palette: ["#0d0d12", "#6d4aff", "#ffffff"], build: buttonLab },
  { id: "web-form", name: "Contact form", presetId: "portrait", tags: ["form", "contact", "fields", "studio"], palette: ["#f4efe8", "#2b211c", "#b8442c"], build: contactForm },
  { id: "web-404", name: "Lost in space 404", presetId: "link", tags: ["404", "error", "space", "funny"], palette: ["#070814", "#ff8a4c", "#ffffff"], build: notFound },
  { id: "web-soon", name: "Coming soon", presetId: "link", tags: ["coming soon", "countdown", "email", "bakery", "launch"], palette: ["#f7f1e8", "#2b211c", "#b8442c"], build: comingSoon },
  { id: "web-wrench", name: "Maintenance status", presetId: "link", tags: ["maintenance", "status", "uptime", "eta"], palette: ["#eef4ff", "#10243e", "#2459c4"], build: maintenance },
  { id: "web-privacy", name: "Privacy policy", presetId: "a4", tags: ["privacy", "policy", "legal", "document"], palette: ["#ffffff", "#14213d", "#2f6fed"], build: privacyDoc },
  { id: "web-terms", name: "Terms of service", presetId: "a4", tags: ["terms", "clauses", "legal", "document"], palette: ["#f5f0e6", "#1d1b16", "#9a4a24"], build: termsDoc },
  { id: "web-faq", name: "FAQ accordion", presetId: "portrait", tags: ["faq", "accordion", "help", "support"], palette: ["#f3efff", "#211a45", "#5b3df5"], build: faqPage },
  { id: "web-quotes", name: "Testimonial slider", presetId: "link", tags: ["testimonials", "review", "slider", "quote"], palette: ["#0f172a", "#fbbf24", "#a78bfa"], build: quoteSlider },
  { id: "web-wall", name: "Customer logo wall", presetId: "xhead", tags: ["logos", "clients", "trust", "banner"], palette: ["#fbfbfd", "#111827", "#4f46e5"], build: logoWall },
  { id: "web-tiers", name: "Pricing plans", presetId: "hd", tags: ["pricing", "tiers", "plans", "saas"], palette: ["#f7f8fc", "#0f1222", "#5b3df5"], build: pricing },
  { id: "web-faces", name: "Meet the team", presetId: "link", tags: ["team", "about", "people", "photos"], palette: ["#f6f1ea", "#2a1f1a", "#c0562f"], build: teamRow },
  { id: "web-work", name: "Portfolio mosaic", presetId: "hd", tags: ["portfolio", "grid", "work", "studio", "dark"], palette: ["#0e0e0e", "#f5f2ec", "#ff6a3d"], build: workGrid },
  { id: "web-notes", name: "Blog cards", presetId: "link", tags: ["blog", "posts", "cards", "journal"], palette: ["#faf8f4", "#1f1b16", "#a34a26"], build: journalGrid },
  { id: "web-visit", name: "Visit us map", presetId: "link", tags: ["contact", "map", "location", "address"], palette: ["#eef0e8", "#17261f", "#0f7f57"], build: contactSplit },
  { id: "web-story", name: "Our story timeline", presetId: "link", tags: ["about", "story", "timeline", "company"], palette: ["#f3efe2", "#2f3320", "#5d6b2f"], build: storySplit },
  { id: "web-menu", name: "Services list", presetId: "link", tags: ["services", "list", "agency", "dark"], palette: ["#10201a", "#eef3e8", "#b8e05a"], build: servicesMenu },
  { id: "web-saas", name: "Product demo thumbnail", presetId: "yt", tags: ["saas", "demo", "video", "dashboard", "launch"], palette: ["#0b1e3f", "#1d4ed8", "#facc15"], build: saasDemo },
  { id: "web-agency", name: "Agency landing", presetId: "hd", tags: ["homepage", "agency", "hero", "city", "dark"], palette: ["#0a0c10", "#f5f1e8", "#d4af6a"], build: agencyFront },
  { id: "web-shop", name: "Shop front", presetId: "link", tags: ["homepage", "shop", "products", "sale"], palette: ["#f3ebe0", "#3b2416", "#a4532c"], build: shopFront },
  { id: "web-journal", name: "Newsletter header", presetId: "xhead", tags: ["newsletter", "blog", "editorial", "header"], palette: ["#f6efe6", "#2b211c", "#b8442c"], build: newsletterHead },
  { id: "web-table", name: "Restaurant site", presetId: "link", tags: ["homepage", "restaurant", "booking", "dark"], palette: ["#2a1d17", "#f6eadb", "#d9a066"], build: tableFront },
  { id: "web-keys", name: "Real estate landing", presetId: "hd", tags: ["homepage", "real estate", "search", "listing"], palette: ["#0c2a22", "#ffffff", "#d8b36a"], build: listingsFront },
  { id: "web-pulse", name: "Gym landing", presetId: "link", tags: ["homepage", "fitness", "gym", "classes"], palette: ["#0b0b0f", "#ffffff", "#c6ff3d"], build: gymFront },
  { id: "web-campus", name: "Online course", presetId: "link", tags: ["homepage", "education", "courses", "cohort"], palette: ["#eaf4ff", "#10243e", "#2459c4"], build: campusFront },
  { id: "web-cause", name: "Charity banner", presetId: "xhead", tags: ["nonprofit", "donate", "fundraiser", "banner"], palette: ["#0f2e2f", "#f1ece2", "#f2b880"], build: causeBanner },
  { id: "web-stage", name: "Festival site", presetId: "link", tags: ["homepage", "event", "festival", "lineup", "tickets"], palette: ["#150826", "#ffffff", "#d9f99d"], build: festivalFront },
];

