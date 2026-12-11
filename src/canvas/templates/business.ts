// Business — cards, letterheads, invoices, decks, reports, hiring and team
// documents, rebuilt on the template kit (tasks/plan-2026-11-05-templates.md).
// Page space, measured type, real photos; documents keep real structure
// (header, sections, tables built from rects + text).
import type { VecObject } from "../types";
import { kit, linear, radial, shade, softShadow } from "./kit/index";
import type { FontPair, Paint } from "./kit/index";
import type { Template } from "./index";

type K = ReturnType<typeof kit>;
const r1 = (n: number) => Math.round(n * 10) / 10;

// ---------- local helpers (candidates for the kit) ----------

/** move one object so its bottom edge sits at page-y `y` */
function pinBottom<T extends VecObject>(k: K, o: T, y: number): T {
  o.y += Math.round(y - k.below(o));
  return o;
}

/** shift several stacked objects together so the last one ends at page-y `y` */
function pinStack(k: K, objs: VecObject[], y: number): void {
  const d = Math.round(y - k.below(objs[objs.length - 1]));
  for (const o of objs) o.y += d;
}

/** simple brand mark: rounded square + offset dot */
function mark(k: K, x: number, y: number, s: number, fill: Paint, cut: string): void {
  k.rect(x, y, s, s, fill, { rx: s * 0.3, name: "logo mark" });
  k.circle(x + s * 0.68, y + s * 0.32, s * 0.16, cut, { name: "logo mark dot" });
}

/** deterministic QR-like code (21 × 21 modules, three finder squares) */
function qrD(size: number, seed: number): string {
  const n = 21, c = size / n;
  let s = seed;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const sq = (i: number, j: number, wi = 1, hj = 1) => `M${r1(i * c)} ${r1(j * c)}h${r1(wi * c)}v${r1(hj * c)}h${r1(-wi * c)}Z`;
  let d = "";
  const finder = (i: number, j: number) => {
    d += sq(i, j, 7, 1) + sq(i, j + 6, 7, 1) + sq(i, j + 1, 1, 5) + sq(i + 6, j + 1, 1, 5) + sq(i + 2, j + 2, 3, 3);
  };
  finder(0, 0);
  finder(n - 7, 0);
  finder(0, n - 7);
  const inF = (i: number, j: number) => (i < 8 && j < 8) || (i >= n - 8 && j < 8) || (i < 8 && j >= n - 8);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!inF(i, j) && rnd() < 0.48) d += sq(i, j);
  return d;
}

/** barcode bars (odd count → starts and ends with a bar) */
function barcodeD(w: number, h: number, seed: number): string {
  let s = seed;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const widths = Array.from({ length: 57 }, () => 1 + Math.floor(rnd() * 3));
  const sc = w / widths.reduce((a, b) => a + b, 0);
  let x = 0, d = "";
  widths.forEach((bw, i) => {
    if (i % 2 === 0) d += `M${r1(x)} 0h${r1(bw * sc)}v${r1(h)}h${r1(-bw * sc)}Z`;
    x += bw * sc;
  });
  return d;
}

/** clip a polygon to lo ≤ x ≤ hi */
function clipX(poly: number[][], lo: number, hi: number): number[][] {
  const cut = (pts: number[][], keep: (p: number[]) => boolean, xv: number) => {
    const out: number[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ia = keep(a), ib = keep(b);
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (xv - a[0]) / (b[0] - a[0]);
        out.push([xv, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  return cut(cut(poly, (p) => p[0] >= lo, lo), (p) => p[0] <= hi, hi);
}

/** 45° hazard stripes clipped to a w × h box */
function stripesD(w: number, h: number, period: number): string {
  let d = "";
  for (let x = -h; x < w; x += period) {
    const c = clipX([[x, h], [x + period / 2, h], [x + period / 2 + h, 0], [x + h, 0]], 0, w);
    if (c.length >= 3) d += `M${c.map((p) => `${r1(p[0])} ${r1(p[1])}`).join(" L")} Z `;
  }
  return d.trim();
}

// ---------- templates ----------

/* Minimal card — warm white, serif name, dark monogram panel */
function cardMinimal(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "classic");
  const { u } = k;
  const m = u * 9;
  k.bg("#fbfaf7");
  const pw = w * 0.34, px = w - pw, pcx = px + pw / 2;
  k.rect(px, 0, pw, h, linear(160, "#2b3840", "#11181d"), { name: "brand panel" });
  k.circle(w, 0, pw * 0.75, "#ffffff", { name: "panel arc", opacity: 6 });
  const mono = k.text("JB", pcx, h / 2 - u * 12, { size: u * 13, font: k.pair.display, color: "#f4efe6", align: "center", name: "monogram" });
  k.hr(pcx - u * 4, k.below(mono, u * 1.5), u * 8, "#c9a96e", Math.max(1, u * 0.45));
  k.text("BECK STUDIO", pcx, k.below(mono, u * 4.5), { size: u * 3.8, font: k.pair.body, weight: 600, color: "#cdbf9f", align: "center", tracking: 0.18, name: "studio" });
  const n = k.head("Jonas Beck", m, m - u * 1, { size: u * 9, color: "#151515", name: "name" });
  k.eyebrow("Architect", m, k.below(n, u * 1), { size: u * 3.8, color: "#8a5a2b", name: "role" });
  const c = k.body("jonas@beck.studio\n+41 79 555 01 20\nSeefeldstrasse 12, Zürich", m, 0, { size: u * 4, color: "#4b4b4b", name: "contact" });
  pinBottom(k, c, h - m);
  return k.build();
}

/* Creative card — deep teal, QR panel, amber eyebrow */
function cardQr(w: number, h: number): VecObject[] {
  const k = kit(w, h, "teal", "grotesk");
  const { u, pal } = k;
  const m = u * 9;
  k.bg(linear(135, "#0f2e2f", "#17504b"));
  k.glow(w * 0.1, h, h * 0.9, pal.accent2, 0.22);
  const s = h * 0.6, px = w - m - s, py = m;
  k.rect(px, py, s, s, "#f6f1e7", { rx: u * 2.5, name: "qr card", shadow: softShadow(k, 0.8) });
  const pad = u * 3;
  k.path(px + pad, py + pad, s - pad * 2, s - pad * 2, qrD(s - pad * 2, 7), "#0f2e2f", { name: "qr code" });
  k.text("SCAN FOR PORTFOLIO", px + s / 2, py + s + u * 3, { size: u * 3.8, font: k.pair.body, weight: 600, color: pal.accent, align: "center", tracking: 0.1, name: "qr hint" });
  const ey = k.eyebrow("Rue Studio", m, m, { size: u * 3.8 });
  const n = k.head("Nia Rue", m, k.below(ey, u * 1.5), { size: u * 10, color: pal.ink, name: "name" });
  k.body("Illustrator & muralist", m, k.below(n, u * 0.5), { size: u * 4.2, color: pal.muted });
  const c = k.body("nia@rue.studio\n@nia.draws", m, 0, { size: u * 4.2, color: pal.ink, name: "contact" });
  pinBottom(k, c, h - m);
  return k.build();
}

/* Letterhead — real letter: brand header, recipient, subject, body, signature, footer */
function letterhead(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "editorial");
  const { u, m, pal, cw } = k;
  const body = { size: u * 1.95, color: "#2a3446" };
  k.bg("#ffffff");
  k.rect(0, 0, w, u * 0.9, linear(90, pal.accent, "#6f8fe8"), { name: "top bar" });
  const ms = u * 5;
  mark(k, m, m, ms, linear(135, pal.accent, "#5f86e0"), "#ffffff");
  k.head("Northbeam", m + ms + u * 1.6, m + ms / 2 - u * 2.1, { size: u * 3.5, color: pal.ink, name: "wordmark" });
  k.body("44 Dock Street, Suite 9\nBoston, MA 02110\nnorthbeam.co", m, m - u * 0.4, { size: u * 1.85, width: cw, align: "right", color: pal.muted, name: "address" });
  const rule = k.hr(m, m + u * 10, cw, "#e1e6ee", 1);
  const date = k.body("November 5, 2026", m, k.below(rule, u * 5), { ...body, color: pal.muted });
  const to = k.body("Elena Alvarez\nDirector of Operations, Hale & Co.\n120 Market Street, Portland, OR 97204", m, k.below(date, u * 3), body);
  const subj = k.text("Re: Revised timeline for the checkout redesign", m, k.below(to, u * 4), { ...body, font: k.pair.body, weight: 700, color: pal.ink });
  let prev = k.body("Dear Ms. Alvarez,", m, k.below(subj, u * 3), body);
  const paras = [
    "Thank you for the thoughtful notes on our first draft. We have folded every comment into the revised plan attached, and the headline is good news: the redesign can launch two weeks earlier than we first proposed.",
    "The new timeline front-loads research with your store managers in November, moves usability testing into the first week of December, and leaves a full fortnight for QA before the January sales period.",
    "Nothing in the budget changes. If the plan works for your team, we can confirm kickoff dates on Thursday's call and send the statement of work the same afternoon.",
  ];
  for (const p of paras) prev = k.body(p, m, k.below(prev, u * 2), { ...body, width: cw });
  const close = k.body("Warm regards,", m, k.below(prev, u * 3), body);
  const sig = k.text("Daniel Osei", m, k.below(close, u * 0.8), { size: u * 4.6, font: "Dancing Script", weight: 700, color: pal.accent, name: "signature" });
  k.body("Daniel Osei, Partner", m, k.below(sig, u * 0.6), { ...body, weight: 600, color: pal.ink });
  const fy = h - m - u * 2.2;
  k.hr(m, fy - u * 2.5, cw, "#e1e6ee", 1);
  k.body("Northbeam LLP  ·  Strategy & design", m, fy, { size: u * 1.85, color: pal.muted });
  k.body("+1 617 555 0142", m, fy, { size: u * 1.85, color: pal.muted, width: cw, align: "center" });
  k.body("hello@northbeam.co", m, fy, { size: u * 1.85, color: pal.accent, width: cw, align: "right", weight: 600 });
  return k.build();
}

/* Email signature — white card, ringed headshot, contact rows, CTA */
function emailSig(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sky", "friendly");
  const { u, pal } = k;
  k.bg(linear(135, "#e4efff", "#f6f9ff"));
  k.dots(w - u * 34, u * 3.5, 10, 3, u * 3, u * 0.45, pal.accent, { opacity: 22 });
  const cx = u * 9, cy = u * 12, cW = w - u * 18, cH = h - u * 24;
  k.rect(cx, cy, cW, cH, "#ffffff", { rx: u * 3, name: "signature card", shadow: softShadow(k, 1.3, "#10243e") });
  const D = u * 38;
  const phx = cx + u * 9, phy = cy + (cH - D) / 2;
  k.circle(phx + D / 2, phy + D / 2, D / 2 + u * 1.4, linear(135, pal.accent, "#7aa7ff"), { name: "photo ring" });
  k.photo("portrait2", phx, phy, D, D, { shape: "circle", stroke: "#ffffff", strokeWidth: u * 1, name: "headshot", focusY: 0.3 });
  const dx = phx + D + u * 8;
  k.rect(dx, cy + u * 9, Math.max(1, u * 0.25), cH - u * 18, "#e2e8f2", { name: "divider" });
  const tx = dx + u * 8;
  const n = k.head("Sara Kim", tx, cy + u * 9.5, { size: u * 9.5, color: pal.ink, name: "name" });
  const r = k.body("Operations Lead  ·  Northbeam", tx, k.below(n, u * 0.6), { size: u * 3.4, color: pal.accent, weight: 600 });
  let y = k.below(r, u * 4.5);
  for (const [lab, val] of [["Email", "sara@northbeam.co"], ["Phone", "+1 (555) 014-2200"], ["Web", "northbeam.co"]]) {
    k.eyebrow(lab, tx, y + u * 0.9, { size: u * 2.2, color: pal.muted });
    const v = k.body(val, tx + u * 14, y, { size: u * 3.4, color: pal.ink });
    y = k.below(v, u * 1.4);
  }
  k.pill("Book a 20-min call  →", tx, y + u * 2.6, { size: u * 2.9, bg: pal.accent, color: "#ffffff" });
  return k.build();
}

/* Title slide — navy panel, night skyline, serif title with gold accent */
function titleSlide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "modern");
  const { u, m, pal } = k;
  const navy = "#0e1a2c", gold = "#e8b64c";
  k.bg(navy);
  k.photo("city4", w * 0.46, 0, w * 0.54, h, { focusX: 0.55, name: "skyline photo" });
  k.scrim(w * 0.46 - 2, 0, w * 0.26, h, navy, "left", 1);
  k.scrim(w * 0.46, h * 0.55, w * 0.54, h * 0.45, navy, "bottom", 0.7);
  k.glow(w * 0.08, h * 0.95, h * 0.55, gold, 0.1);
  mark(k, m, m, u * 3.6, gold, navy);
  k.text("NORTHBEAM", m + u * 5.4, m + u * 0.5, { size: u * 2, font: k.pair.body, weight: 700, color: "#f4efe3", tracking: 0.24 });
  const ey = k.eyebrow("Q3 2026  ·  Business review", m, h * 0.3, { size: u * 2, color: gold });
  const t = k.head("Growth, with receipts.", m, k.below(ey, u * 2), { size: u * 11.5, width: w * 0.5 - m, color: "#f6f1e7", accent: { word: "receipts.", color: gold }, name: "title" });
  k.body("Revenue, retention and what we ship next. Prepared for the board.", m, k.below(t, u * 3), { size: u * 2.4, width: w * 0.34, color: pal.muted });
  const fy = h - m - u * 2.4;
  k.hr(m, fy - u * 3, w * 0.38, gold, Math.max(1, u * 0.15), { opacity: 45 });
  k.body("Amara Diallo, CEO   ·   October 14, 2026   ·   Confidential", m, fy, { size: u * 2, color: "#c9cdd9" });
  return k.build();
}

/* Data slide — bar chart card + KPI stack */
function dataSlide(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "clean");
  const { u, m } = k;
  const ink = "#0f2033", muted = "#5a6b7f", green = "#177a4c";
  const sm = { size: u * 1.9, font: k.pair.body, color: muted };
  k.bg("#f5f7fa");
  const ey = k.eyebrow("Q3 results  ·  Revenue by segment", m, m, { size: u * 2, color: green });
  k.text("07", w - m, m, { ...sm, size: u * 2, weight: 700, align: "right" });
  const t = k.head("Enterprise carried the quarter", m, k.below(ey, u * 1.5), { size: u * 5.4, color: ink, name: "title" });
  const top = k.below(t, u * 4.5), bottom = h - m - u * 5;
  const cW = (w - m * 2) * 0.64, cH = bottom - top;
  k.rect(m, top, cW, cH, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 0.7, "#0f2033"), name: "chart card" });
  k.text("Quarterly revenue by segment, $M", m + u * 4, top + u * 3.5, { size: u * 2, font: k.pair.body, weight: 700, color: ink });
  const px0 = m + u * 9, px1 = m + cW - u * 4, py0 = top + u * 12, py1 = top + cH - u * 7;
  const max = 6;
  for (let v = 0; v <= max; v += 2) {
    const y = py1 - ((py1 - py0) * v) / max;
    k.hr(px0, y, px1 - px0, v === 0 ? "#c3ccd8" : "#e9edf3", Math.max(1, u * 0.12));
    k.text(`${v}`, px0 - u * 2, y - u * 1.2, { ...sm, align: "right" });
  }
  const segs: [string, number][] = [["SMB", 1.9], ["Mid-market", 2.8], ["Enterprise", 5.2], ["Partners", 1.4], ["Self-serve", 2.3]];
  const slot = (px1 - px0) / segs.length, bw = slot * 0.46;
  segs.forEach(([name, v], i) => {
    const hi = i === 2;
    const bx = px0 + slot * i + (slot - bw) / 2;
    const bh = ((py1 - py0) * v) / max;
    k.rect(bx, py1 - bh, bw, bh, hi ? linear(180, "#2fc47f", "#1d8f5a") : "#cdd8e6", { rx: u * 0.8, name: `${name} bar` });
    k.text(`$${v.toFixed(1)}M`, bx + bw / 2, py1 - bh - u * 3.6, { size: u * 2, font: k.pair.body, weight: 700, color: hi ? green : ink, align: "center" });
    k.text(name, bx + bw / 2, py1 + u * 1.8, { ...sm, align: "center" });
  });
  const kx = m + cW + u * 3, kw = w - m - kx, gap = u * 2.5, kh = (cH - gap * 2) / 3;
  const kpis: [string, string][] = [["+18%", "Net revenue, quarter over quarter"], ["118%", "Net revenue retention"], ["2.1%", "Monthly logo churn, down from 2.9%"]];
  kpis.forEach(([num, label], i) => {
    const ky = top + i * (kh + gap);
    k.rect(kx, ky, kw, kh, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 0.7, "#0f2033"), name: "kpi card" });
    k.rect(kx, ky + u * 3, u * 0.6, kh - u * 6, i === 0 ? "#2fc47f" : "#cdd8e6", { name: "kpi bar" });
    const n = k.head(num, kx + u * 4, ky + kh / 2 - u * 5.4, { size: u * 5.4, color: i === 0 ? green : ink });
    k.body(label, kx + u * 4, k.below(n, u * 0.3), { size: u * 1.9, color: muted, width: kw - u * 8 });
  });
  const fy = h - m - u * 2.2;
  k.text("Source: Northbeam finance, unaudited. Figures in USD.", m, fy, sm);
  k.text("Northbeam  ·  Board update", w - m, fy, { ...sm, align: "right" });
  return k.build();
}

/* Team newsletter — masthead, hero photo, CEO note + events card */
function newsletter(w: number, h: number): VecObject[] {
  const k = kit(w, h, "rose", "classic");
  const { u, m, cw } = k;
  const wine = "#7a1f2b", ink = "#2a1a1d", muted = "#6b5a5c", paper = "#fbf7f2";
  const meta = { size: u * 1.85, color: muted };
  k.bg(paper);
  const iss = k.body("Issue 18  ·  November 2026", m, m, meta);
  k.body("Northbeam internal", m, m, { ...meta, width: cw, align: "right" });
  const ra = k.hr(m, k.below(iss, u * 1.2), cw, ink, Math.max(1, u * 0.3));
  const mast = k.head("The Compass", m, k.below(ra, u * 1), { size: u * 9.5, width: cw, align: "center", color: ink, accent: { word: "Compass", color: wine }, name: "masthead" });
  const tag = k.body("News, notes and wins from the Northbeam team", m, k.below(mast, -u * 0.5), { size: u * 1.95, width: cw, align: "center", color: muted });
  const rb = k.hr(m, k.below(tag, u * 2), cw, ink, 1);
  k.hr(m, k.below(rb, u * 0.5), cw, ink, 1);
  const ph = k.photo("office2", m, k.below(rb, u * 3), cw, h * 0.27, { shape: "round", rx: u * 1.2, name: "offsite photo", focusY: 0.45 });
  k.pill("Team offsite  ·  Lisbon", m + u * 2.5, k.below(ph, -u * 6.5), { size: u * 1.85, bg: paper, color: ink });
  const hd = k.head("We shipped what we promised in January", m, k.below(ph, u * 3), { size: u * 4.2, width: cw, color: ink });
  const colTop = k.below(hd, u * 3);
  const lw = cw * 0.55, rx = m + lw + u * 4, rw = cw - lw - u * 4;
  const e1 = k.eyebrow("From the CEO", m, colTop, { size: u * 1.85, color: wine });
  const p1 = k.body("Ten months ago we promised a checkout that never makes a customer think twice. This week it went live for every store, two days early and with zero downtime.", m, k.below(e1, u * 1.2), { size: u * 1.95, color: ink, width: lw });
  const p2 = k.body("Thank you to the squads who carried it, and to support for the late-night beta calls. Next up: mobile parity, and a long weekend for all of us.", m, k.below(p1, u * 1.2), { size: u * 1.95, color: ink, width: lw });
  k.body("Amara Diallo, CEO", m, k.below(p2, u * 1.5), { size: u * 1.95, color: wine, weight: 700 });
  const card = k.rect(rx, colTop - u * 1.5, rw, 10, "#ffffff", { rx: u * 1.4, shadow: softShadow(k, 0.6), name: "events card" });
  const e2 = k.eyebrow("Coming up", rx + u * 2.5, colTop, { size: u * 1.85, color: wine });
  let y = k.below(e2, u * 1.8);
  const events: [string, string, string, string][] = [
    ["NOV", "14", "Town hall", "Q4 plan and open Q&A"],
    ["NOV", "21", "Lunch & learn", "Pricing experiments 101"],
    ["DEC", "05", "Ship party", "Rooftop, 6 pm, bring a friend"],
  ];
  const tx = rx + u * 11.5, tw = rw - u * 14;
  for (const [mo, day, title, sub] of events) {
    const chip = k.rect(rx + u * 2.5, y, u * 6.5, u * 7, wine, { rx: u * 1, name: "date chip" });
    k.text(`${mo}\n${day}`, rx + u * 2.5, y + u * 1.2, { size: u * 1.85, font: k.pair.body, weight: 700, color: "#ffffff", width: u * 6.5, align: "center" });
    const t = k.text(title, tx, y + u * 0.6, { size: u * 1.95, font: k.pair.body, weight: 700, color: ink, width: tw });
    const s = k.body(sub, tx, k.below(t, u * 0.2), { size: u * 1.85, color: muted, width: tw });
    y = Math.max(k.below(chip), k.below(s)) + u * 2;
  }
  card.h = Math.round(y + u * 0.5 - k.top(card));
  const fy = h - m - u * 2;
  const sy = fy - u * 16;
  k.rect(m, sy, cw, u * 12, linear(90, "#f3e6dc", "#f7eee6"), { rx: u * 1.4, name: "numbers strip" });
  const nums: [string, string][] = [["99.98%", "uptime in October"], ["41k", "shops on Northbeam"], ["12", "new teammates"]];
  nums.forEach(([n, l], i) => {
    const x = m + (cw / 3) * i;
    if (i) k.rect(x, sy + u * 2.5, 1, u * 7, wine, { opacity: 20, name: "strip rule" });
    const nt = k.head(n, x, sy + u * 1.8, { size: u * 3.4, color: wine, width: cw / 3, align: "center" });
    k.body(l, x, k.below(nt, u * 0.2), { size: u * 1.85, color: muted, width: cw / 3, align: "center" });
  });
  k.hr(m, fy - u * 2, cw, ink, 1, { opacity: 30 });
  k.body("Got a story for the next issue? compass@northbeam.co", m, fy, { size: u * 1.85, color: muted, width: cw, align: "center", accent: { word: "compass@northbeam.co", color: wine } });
  return k.build();
}

/* Meeting agenda — green header, meta card, zebra table, prep notes */
function agenda(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mint", "rounded");
  const { u, m, cw, pal } = k;
  const ink = pal.ink, muted = pal.muted, deep = "#0b6b49";
  k.bg("#ffffff");
  const hh = h * 0.23;
  k.rect(0, 0, w, hh, linear(135, "#0a5c3f", "#0f7f57"), { name: "header" });
  k.glow(w * 0.92, 0, hh * 1.1, "#5fe0a8", 0.25);
  k.dots(w - m - u * 16, m * 0.9, 6, 4, u * 3, u * 0.4, "#ffffff", { opacity: 30 });
  const ey = k.eyebrow("Meeting agenda", m, m, { size: u * 1.85, color: "#c9f3df" });
  k.head("Monday product sync", m, k.below(ey, u * 1.2), { size: u * 5.6, color: "#ffffff", width: cw * 0.75 });
  const my = hh - u * 6, mh = u * 12;
  const meta = k.rect(m, my, cw, mh, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 1, "#0a3d2a"), name: "meta card" });
  const cells: [string, string][] = [["Date", "Mon, Nov 10"], ["Time", "9:00 – 10:00"], ["Where", "Studio 4B"], ["Lead", "Amara Diallo"]];
  const cwid = cw / 4;
  cells.forEach(([l, v], i) => {
    const x = m + cwid * i + u * 2.5;
    if (i) k.rect(m + cwid * i, my + u * 2.5, 1, mh - u * 5, "#e3efe9", { name: "cell rule" });
    const lab = k.eyebrow(l, x, my + u * 3, { size: u * 1.85, color: muted });
    k.text(v, x, k.below(lab, u * 0.6), { size: u * 2.1, font: k.pair.body, weight: 600, color: ink, width: cwid - u * 4 });
  });
  const sec = k.eyebrow("Agenda", m, k.below(meta, u * 5), { size: u * 1.85, color: deep });
  const colTime = m + u * 2, colTopic = m + u * 12, colOwner = m + cw * 0.7, colMin = m + cw - u * 2;
  const hy = k.below(sec, u * 1.5);
  k.rect(m, hy, cw, u * 4.6, "#e9f8f1", { rx: u * 1, name: "table header" });
  const hl = { size: u * 1.85, color: deep, weight: 700 };
  k.eyebrow("Time", colTime, hy + u * 1.2, hl);
  k.eyebrow("Topic", colTopic, hy + u * 1.2, hl);
  k.eyebrow("Owner", colOwner, hy + u * 1.2, hl);
  k.eyebrow("Min", colMin, hy + u * 1.2, { ...hl, align: "right" });
  const rows: [string, string, string, string, number][] = [
    ["9:00", "Wins & numbers", "Pipeline, revenue and NPS since last week", "Amara", 10],
    ["9:10", "Checkout rebuild", "Beta feedback and the go / no-go for Dec 1", "Jonas", 15],
    ["9:25", "Mobile navigation", "Prototype review, step-two drop-off", "Mei", 15],
    ["9:40", "Hiring", "Two designer finalists, one offer out", "Sara", 10],
    ["9:50", "Risks & blockers", "Anything that could slip the Q4 plan", "All", 5],
    ["9:55", "Actions & owners", "Recap, owners and due dates", "Amara", 5],
  ];
  let y = hy + u * 4.6;
  const rh = u * 7.8;
  rows.forEach(([time, topic, desc, owner, min], i) => {
    if (i % 2) k.rect(m, y, cw, rh, "#f5fbf8", { name: "zebra" });
    k.text(time, colTime, y + u * 1.4, { size: u * 1.95, font: k.pair.body, weight: 600, color: deep });
    const tt = k.text(topic, colTopic, y + u * 1.4, { size: u * 1.95, font: k.pair.body, weight: 600, color: ink });
    k.body(desc, colTopic, k.below(tt, u * 0.2), { size: u * 1.85, color: muted, width: colOwner - colTopic - u * 2 });
    k.body(owner, colOwner, y + u * 1.4, { size: u * 1.95, color: ink });
    k.text(String(min), colMin, y + u * 1.4, { size: u * 1.95, font: k.pair.body, weight: 600, color: ink, align: "right" });
    y += rh;
  });
  k.hr(m, y, cw, "#d7ebe1", 1);
  const ny = y + u * 4;
  const box = k.rect(m, ny, cw, 10, "#f3faf6", { rx: u * 1.6, stroke: "#cfe9dc", strokeWidth: 1, name: "notes box" });
  const ne = k.eyebrow("Before we meet", m + u * 3, ny + u * 3, { size: u * 1.85, color: deep });
  const nt = k.body("•  Skim the beta feedback doc (10 min)\n•  Bring one number you're proud of\n•  Add blockers to #product-sync by Sunday", m + u * 3, k.below(ne, u * 1.2), { size: u * 1.95, color: ink });
  box.h = Math.round(k.below(nt, u * 3) - ny);
  k.body("Next sync: Monday, Nov 17  ·  Notes live in #product-sync", m, h - m - u * 2, { size: u * 1.85, color: muted, width: cw, align: "center" });
  return k.build();
}

/* Gantt — month grid, rounded phase bars, today line, milestone */
function gantt(w: number, h: number): VecObject[] {
  const k = kit(w, h, "lavender", "tech");
  const { u, m, pal } = k;
  k.bg("#fbfaff");
  const ey = k.eyebrow("Project timeline", m, m, { size: u * 2 });
  const t = k.head("Checkout rebuild, H1 2027", m, k.below(ey, u * 1.2), { size: u * 4.4, color: pal.ink });
  k.body("Owner: Jonas Beck", w - m, m, { size: u * 2, color: pal.muted, align: "right" });
  const gx0 = m + u * 26, gx1 = w - m, gy0 = k.below(t, u * 5);
  const months = ["Jan", "Feb", "Mar", "Apr", "May"];
  const mw = (gx1 - gx0) / months.length;
  const rows: [string, number, number, Paint, string, string][] = [
    ["Research", 0, 1.0, "#d9d0ff", pal.ink, "4 weeks"],
    ["Design", 0.7, 2.2, "#b3a3ff", pal.ink, "Mei + Leo"],
    ["Build", 1.6, 3.8, pal.accent, "#ffffff", "Squad B, 9 weeks"],
    ["QA & beta", 3.3, 4.3, "#3a23c4", "#ffffff", "40 stores"],
    ["Launch", 4.2, 5.0, linear(90, "#ff9ec7", "#ff7ab0"), pal.ink, "Go live"],
  ];
  const ry0 = gy0 + u * 4.5, rowH = (h - m - u * 10 - ry0) / rows.length, gridB = ry0 + rows.length * rowH;
  rows.forEach((_, i) => { if (i % 2 === 0) k.rect(m, ry0 + i * rowH, w - m * 2, rowH, "#f3f0ff", { rx: u * 1, name: "row band" }); });
  months.forEach((mo, i) => {
    k.text(mo, gx0 + i * mw + u * 1.5, gy0, { size: u * 2, font: k.pair.body, weight: 600, color: pal.muted });
  });
  for (let i = 0; i <= months.length; i++) k.rect(gx0 + i * mw, gy0 + u * 3.5, 1, gridB - gy0 - u * 3.5, "#e2dcfb", { name: "gridline" });
  const bh = u * 5.4;
  rows.forEach(([label, a, b, fill, ink, note], i) => {
    const y = ry0 + i * rowH;
    k.text(label, m + u * 2, y + rowH / 2 - u * 1.3, { size: u * 2.1, font: k.pair.body, weight: 700, color: pal.ink });
    const bx = gx0 + a * mw, bwid = (b - a) * mw;
    k.rect(bx, y + (rowH - bh) / 2, bwid, bh, fill, { rx: bh / 2, name: `${label} bar` });
    k.text(note, bx + u * 2.4, y + rowH / 2 - u * 1.15, { size: u * 1.9, font: k.pair.body, weight: 600, color: ink });
  });
  const today = gx0 + 1.3 * mw;
  k.rect(today - u * 0.18, gy0 + u * 3.5, u * 0.36, gridB - gy0 - u * 3.5, pal.accent2, { name: "today line" });
  k.pill("Today", today, gridB + u * 1.4, { size: u * 1.9, anchor: "center", bg: pal.accent2, color: pal.ink });
  const ms = u * 4.4, mx = gx0 + 3.8 * mw, myc = ry0 + 2 * rowH + rowH / 2;
  k.polygon(mx - ms / 2, myc - ms / 2, ms, ms, pal.accent2, 4, { stroke: "#ffffff", strokeWidth: u * 0.5, name: "milestone", shadow: softShadow(k, 0.5) });
  const fy = h - m - u * 2.2;
  k.polygon(m, fy + u * 0.2, u * 2.6, u * 2.6, pal.accent2, 4, { name: "legend milestone" });
  k.body("Milestone: beta cut, Apr 24", m + u * 4, fy, { size: u * 2, color: pal.ink });
  k.body("Updated Nov 5, 2026", w - m, fy, { size: u * 2, color: pal.muted, align: "right" });
  return k.build();
}

/* Org chart — lead card with photo, connectors, three squads, stats band */
function orgChart(w: number, h: number): VecObject[] {
  const k = kit(w, h, "ocean", "clean");
  const { u, m, cw, pal } = k;
  k.bg("#f3f7fa");
  const ey = k.eyebrow("Product org  ·  November 2026", m, m, { size: u * 1.85 });
  const t = k.head("Who does what", m, k.below(ey, u * 1.2), { size: u * 6.4, color: pal.ink });
  const sub = k.body("24 people across three squads. Reach any lead on #product.", m, k.below(t, u * 1), { size: u * 1.95, width: cw });
  const tw = u * 46, th = u * 13, tx = (w - tw) / 2, ty = k.below(sub, u * 7);
  k.rect(tx, ty, tw, th, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 1, "#0e2a3a"), name: "lead card" });
  const D = u * 9;
  k.photo("portrait4", tx + u * 2.2, ty + (th - D) / 2, D, D, { shape: "circle", name: "Amara headshot", focusY: 0.35 });
  const nm = k.text("Amara Diallo", tx + u * 13.5, ty + u * 3, { size: u * 2.3, font: k.pair.body, weight: 700, color: pal.ink });
  k.body("Chief Product Officer", tx + u * 13.5, k.below(nm, u * 0.4), { size: u * 1.95, color: pal.muted });
  const line = "#b8c9d6", lt = Math.max(1, u * 0.25), gap = u * 2.5;
  const colW = (cw - gap * 2) / 3;
  const cxs = [0, 1, 2].map((i) => m + i * (colW + gap) + colW / 2);
  k.rect(w / 2 - lt / 2, ty + th, lt, u * 5, line, { name: "connector" });
  const hy = ty + th + u * 5;
  k.rect(cxs[0], hy, cxs[2] - cxs[0], lt, line, { name: "connector" });
  cxs.forEach((c) => k.rect(c - lt / 2, hy, lt, u * 5, line, { name: "connector" }));
  const ly = hy + u * 5;
  const squads: [string, string, string, string, [string, string][]][] = [
    ["JB", "Jonas Beck", "Head of Design", "#6b4fd0", [["Mei Tan", "Product designer"], ["Leo Park", "Brand designer"], ["Ava Ruiz", "Design systems"]]],
    ["SK", "Sara Kim", "Engineering Manager", "#1a6390", [["Tom Adler", "Frontend"], ["Ines Duarte", "Backend"], ["Kofi Mensah", "Platform"]]],
    ["NR", "Nia Rue", "Research Lead", "#a8461a", [["Hana Ito", "UX researcher"], ["Omar Haddad", "Data analyst"], ["Lena Vogel", "Research ops"]]],
  ];
  let bottom = 0;
  squads.forEach(([ini, name, role, col, members], i) => {
    const x = m + i * (colW + gap);
    const lh = u * 20;
    k.rect(x, ly, colW, lh, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 0.8, "#0e2a3a"), name: `${name} card` });
    k.rect(x + u * 3, ly, colW - u * 6, u * 0.6, col, { name: "squad tab" });
    const ac = x + colW / 2, ar = u * 3.6;
    k.circle(ac, ly + u * 3.5 + ar, ar, linear(135, col, shade(col, -0.3)), { name: "avatar" });
    k.text(ini, ac, ly + u * 3.5 + ar - u * 1.4, { size: u * 2.3, font: k.pair.body, weight: 700, color: "#ffffff", align: "center" });
    const n = k.text(name, x, ly + u * 13.5, { size: u * 2.1, font: k.pair.body, weight: 700, color: pal.ink, width: colW, align: "center" });
    k.body(role, x, k.below(n, u * 0.3), { size: u * 1.85, color: pal.muted, width: colW, align: "center" });
    let y = ly + lh + u * 2;
    for (const [mn, mr] of members) {
      const rh = u * 8.6;
      k.rect(x, y, colW, rh, "#ffffff", { rx: u * 1.2, stroke: "#e1e9ef", strokeWidth: 1, name: "member" });
      k.rect(x, y + u * 2, u * 0.5, rh - u * 4, col, { name: "member tick" });
      const a = k.text(mn, x + u * 2.5, y + u * 2, { size: u * 1.95, font: k.pair.body, weight: 600, color: pal.ink });
      k.body(mr, x + u * 2.5, k.below(a, u * 0.2), { size: u * 1.85, color: pal.muted });
      y += rh + u * 1.8;
    }
    bottom = Math.max(bottom, y);
  });
  const sh = u * 11, sy = h - m - sh;
  k.rect(m, sy, cw, sh, linear(90, "#1a6390", "#164f73"), { rx: u * 1.6, name: "stats band" });
  const stats: [string, string][] = [["24", "people"], ["3", "squads"], ["4", "open roles"]];
  stats.forEach(([n, l], i) => {
    const x = m + (cw / 3) * i + u * 4;
    const nt = k.head(n, x, sy + sh / 2 - u * 2.6, { size: u * 4.2, color: "#ffffff" });
    k.body(l, k.right(nt, u * 1.5), sy + sh / 2 - u * 1.1, { size: u * 1.95, color: "#d3e6f2" });
  });
  return k.build();
}

/* Hiring post — rounded office photo, heavy role title, chips, CTA bar */
function hiring(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sunset", "heavy");
  const { u, m, cw, pal } = k;
  const red = "#c8381c";
  k.bg("#fff4e8");
  k.circle(w - m * 0.6, m * 1.6, u * 18, pal.accent2, { name: "sun", opacity: 90 });
  const ph = k.photo("office4", m, m, cw, h * 0.4, { shape: "round", rx: u * 3, name: "team photo", shadow: softShadow(k, 1) });
  k.pill("WE'RE HIRING", m + u * 3, m + u * 3, { size: u * 2.4, bg: red, color: "#ffffff", shadow: softShadow(k, 0.6) });
  const ey = k.eyebrow("Design team  ·  Northbeam", m, k.below(ph, u * 5), { size: u * 2.2, color: red });
  const t = k.head("Senior Product Designer", m, k.below(ey, u * 1.5), { size: u * 7.6, width: cw, color: pal.ink, name: "role" });
  let x = m;
  const cy = k.below(t, u * 3.5);
  for (const c of ["Remote · EU / US", "$140–170k", "Full-time"]) {
    const p = k.pill(c, x, cy, { size: u * 2.3, bg: "#ffffff", color: pal.ink, stroke: "#e6d6c4", strokeWidth: Math.max(1, u * 0.2) });
    x += p.w + u * 1.5;
  }
  k.body("Shape calm, useful software for 40,000 independent shops. You'll own checkout end to end with a small, kind team.", m, cy + u * 9, { size: u * 2.4, width: cw * 0.9, color: pal.muted });
  const bh = u * 9.5, by = h - m - bh;
  k.rect(m, by, cw, bh, linear(90, pal.ink, "#3a2b52"), { rx: u * 2, name: "cta bar" });
  k.text("Apply by November 30", m + u * 4, by + bh / 2 - u * 1.45, { size: u * 2.4, font: k.pair.body, weight: 700, color: "#ffffff" });
  k.text("northbeam.co/jobs  →", w - m - u * 4, by + bh / 2 - u * 1.45, { size: u * 2.4, font: k.pair.body, weight: 700, color: pal.accent2, align: "right" });
  return k.build();
}

/* Employee ID — lanyard, card with navy header, photo, barcode */
function employeeId(w: number, h: number): VecObject[] {
  const k = kit(w, h, "steel", "tech");
  const { u } = k;
  const navy = "#14254a", amber = "#ffb547", ink = "#141c2e", muted = "#56627a";
  k.bg(linear(160, "#e4e9f0", "#cbd5e2"));
  const cw = u * 54, ch = u * 88, cx = (w - cw) / 2, cy = u * 24;
  k.rect(w / 2 - u * 3.5, 0, u * 7, cy + u * 2, linear(180, "#1b3a8a", "#2a4fb0"), { name: "lanyard" });
  k.rect(w / 2 - u * 5, cy - u * 6, u * 10, u * 8, linear(90, "#9aa5b4", "#e9edf2", "#9aa5b4"), { rx: u * 1.5, name: "clip" });
  k.rect(cx, cy, cw, ch, "#ffffff", { rx: u * 3.5, shadow: softShadow(k, 2, "#0f1f4d"), name: "card" });
  const hh = ch * 0.3;
  k.rect(cx, cy, cw, hh, navy, { rx: u * 3.5, name: "card header" });
  k.rect(cx, cy + u * 4, cw, hh - u * 4, navy, { name: "card header base" });
  k.glow(cx + cw * 0.85, cy + hh * 0.2, hh * 0.9, "#3d7bff", 0.35);
  k.rect(w / 2 - u * 6, cy + u * 3, u * 12, u * 1.8, "#d7dee8", { rx: u * 0.9, name: "slot" });
  k.rect(cx, cy + hh, cw, u * 0.8, amber, { name: "amber stripe" });
  const ms = u * 3.6;
  const wm = k.text("NORTHBEAM", 0, cy + u * 8.5, { size: u * 2.2, font: k.pair.display, weight: 700, color: "#ffffff", tracking: 0.16, name: "wordmark" });
  const total = ms + u * 1.6 + wm.w;
  const mx = w / 2 - total / 2;
  wm.x += Math.round(mx + ms + u * 1.6 - k.left(wm));
  mark(k, mx, cy + u * 8.5 + (wm.h - ms) / 2, ms, amber, navy);
  const D = u * 26;
  k.photo("portrait3", w / 2 - D / 2, cy + hh - D / 2, D, D, { shape: "circle", stroke: "#ffffff", strokeWidth: u * 1.2, name: "badge photo", focusY: 0.35 });
  const n = k.head("Nia Osei", cx, cy + hh + D / 2 + u * 4, { size: u * 4.6, width: cw, align: "center", color: ink, name: "name" });
  const r = k.text("Product Design", cx, k.below(n, u * 0.8), { size: u * 2.4, font: k.pair.body, weight: 600, color: "#2f5bd3", width: cw, align: "center" });
  const gy = k.below(r, u * 4);
  const cols: [string, string][] = [["ID", "0417"], ["Since", "2023"], ["Access", "Level 2"]];
  const colw = (cw - u * 8) / 3;
  cols.forEach(([l, v], i) => {
    const x = cx + u * 4 + colw * i;
    if (i) k.rect(x, gy, 1, u * 7, "#e3e8ef", { name: "col rule" });
    const lab = k.text(l.toUpperCase(), x, gy, { size: u * 1.85, font: k.pair.body, weight: 600, color: muted, width: colw, align: "center", tracking: 0.12 });
    k.text(v, x, k.below(lab, u * 0.6), { size: u * 2.4, font: k.pair.body, weight: 700, color: ink, width: colw, align: "center" });
  });
  const bw = cw * 0.62, bh = u * 7, by = cy + ch - u * 15;
  k.path(w / 2 - bw / 2, by, bw, bh, barcodeD(bw, bh, 417), ink, { name: "barcode" });
  k.text("VALID THROUGH 12 / 2027", cx, by + bh + u * 1.5, { size: u * 1.85, font: k.pair.body, weight: 600, color: muted, width: cw, align: "center", tracking: 0.12 });
  return k.build();
}

/* Invoice — studio header, bill-to, amount panel, line-item table, totals */
function invoice(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "modern");
  const { u, m, cw, pal } = k;
  const ink = "#1d1d1b", muted = "#5f594f", rust = "#9a4524";
  const sm = { size: u * 1.85, color: muted };
  k.bg("#fdfcf9");
  const wm = k.head("Rue Studio", m, m, { size: u * 4.2, color: ink, name: "wordmark" });
  k.body("Rua das Flores 28, Lisbon\nhello@rue.studio  ·  rue.studio", m, k.below(wm, u * 0.6), sm);
  const it = k.head("Invoice", w - m, m - u * 1, { size: u * 7, color: ink, align: "right", accent: { word: "Invoice", color: rust } });
  k.body("No. 2026-1042", w - m, k.below(it, u * 0.2), { ...sm, align: "right" });
  const rule = k.hr(m, m + u * 14, cw, "#e2dccf", 1);
  const by = k.below(rule, u * 4);
  const c1 = k.eyebrow("Billed to", m, by, { size: u * 1.85, color: rust });
  k.body("Hale & Co.\nElena Alvarez\n120 Market St, Portland OR", m, k.below(c1, u * 1), { size: u * 1.95, color: ink });
  const x2 = m + cw * 0.36;
  const c2 = k.eyebrow("Issued", x2, by, { size: u * 1.85, color: rust });
  const d2 = k.body("Nov 5, 2026", x2, k.below(c2, u * 1), { size: u * 1.95, color: ink });
  const c3 = k.eyebrow("Due", x2, k.below(d2, u * 1.6), { size: u * 1.85, color: rust });
  k.body("Dec 5, 2026", x2, k.below(c3, u * 1), { size: u * 1.95, color: ink });
  const ax = m + cw * 0.62, aw = cw - cw * 0.62, ah = u * 14;
  k.rect(ax, by - u * 1, aw, ah, linear(135, pal.bg, "#f5efe4"), { rx: u * 1.4, name: "amount panel" });
  const ae = k.eyebrow("Amount due", ax + u * 3, by + u * 1.5, { size: u * 1.85, color: rust });
  k.head("$9,850.00", ax + u * 3, k.below(ae, u * 0.8), { size: u * 4.4, color: ink });
  const ty = by + ah + u * 4;
  const colQty = m + cw * 0.64, colRate = m + cw * 0.8, colAmt = m + cw - u * 2;
  k.rect(m, ty, cw, u * 4.8, ink, { rx: u * 0.8, name: "table header" });
  const hl = { size: u * 1.85, color: "#f7f2e9", weight: 700 };
  k.eyebrow("Description", m + u * 2, ty + u * 1.3, hl);
  k.eyebrow("Qty", colQty, ty + u * 1.3, { ...hl, align: "right" });
  k.eyebrow("Rate", colRate, ty + u * 1.3, { ...hl, align: "right" });
  k.eyebrow("Amount", colAmt, ty + u * 1.3, { ...hl, align: "right" });
  const items: [string, string, string, string, string][] = [
    ["Brand sprint", "Workshops, positioning and identity routes", "3", "$2,100", "$6,300"],
    ["Type system", "Licensing advice, scale and specimens", "1", "$1,800", "$1,800"],
    ["Checkout UI kit", "Figma components and all states", "1", "$1,150", "$1,150"],
    ["Handoff & docs", "Guidelines PDF and a 1-hour walkthrough", "1", "$600", "$600"],
  ];
  let y = ty + u * 4.8;
  const cell = { size: u * 1.95, font: k.pair.body, color: ink };
  for (const [name, desc, q, rate, amt] of items) {
    const n = k.text(name, m + u * 2, y + u * 1.6, { ...cell, weight: 700 });
    const d = k.body(desc, m + u * 2, k.below(n, u * 0.2), { ...sm, width: colQty - m - u * 10 });
    k.text(q, colQty, y + u * 1.6, { ...cell, align: "right" });
    k.text(rate, colRate, y + u * 1.6, { ...cell, align: "right" });
    k.text(amt, colAmt, y + u * 1.6, { ...cell, weight: 700, align: "right" });
    y = k.below(d, u * 1.6);
    k.hr(m, y, cw, "#e7e1d5", 1);
  }
  const tx = m + cw * 0.56, tw = cw - cw * 0.56;
  let ry = y + u * 3;
  for (const [l, v] of [["Subtotal", "$9,850.00"], ["VAT (reverse charge)", "$0.00"]]) {
    k.body(l, tx + u * 2, ry, { size: u * 1.95, color: muted });
    k.text(v, colAmt, ry, { ...cell, align: "right" });
    ry += u * 3.6;
  }
  const tb = k.rect(tx, ry + u * 0.5, tw, u * 6, ink, { rx: u * 1, name: "total bar" });
  k.text("Total due", tx + u * 2, k.top(tb) + u * 1.7, { ...cell, weight: 700, color: "#f7f2e9" });
  k.text("$9,850.00", colAmt, k.top(tb) + u * 1.7, { ...cell, weight: 700, color: "#f7f2e9", align: "right" });
  const pe = k.eyebrow("Payment", m, y + u * 3, { size: u * 1.85, color: rust });
  k.body("Bank transfer within 30 days\nIBAN PT50 0002 0123 1234 5678 9015 4\nReference INV-2026-1042", m, k.below(pe, u * 1), { size: u * 1.85, color: ink, width: cw * 0.5 });
  const fy = h - m - u * 2.2;
  k.hr(m, fy - u * 5, cw, "#e2dccf", 1);
  k.head("Thank you — it was a joy to work on this.", m, fy - u * 2.4, { size: u * 3, color: rust });
  k.body("Questions? hello@rue.studio", w - m, fy, { ...sm, align: "right" });
  return k.build();
}

/* Proposal cover — architecture photo fading into midnight, gold serif */
function proposal(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "luxe");
  const { u, m, cw, pal } = k;
  const bg = "#0f1424", cream = "#f4efe3";
  k.bg(bg);
  k.photo("house2", 0, 0, w, h * 0.56, { focusY: 0.4, name: "architecture photo" });
  k.scrim(0, h * 0.24, w, h * 0.32 + 1, bg, "bottom", 1);
  k.scrim(0, 0, w, h * 0.2, bg, "top", 0.95);
  k.eyebrow("Rue Studio", m, m, { size: u * 1.9, color: cream });
  k.eyebrow("Proposal No. 07", w - m, m, { size: u * 1.9, color: cream, align: "right" });
  const rule = k.hr(m, h * 0.56, u * 8, pal.accent, Math.max(1, u * 0.35));
  const ey = k.eyebrow("Project proposal", m, k.below(rule, u * 3), { size: u * 1.9 });
  const t = k.head("A calmer checkout for Hale & Co.", m, k.below(ey, u * 2), { size: u * 8.6, width: cw * 0.92, color: cream, accent: { word: "Hale & Co.", color: pal.accent }, name: "title" });
  k.body("Research, redesign and rollout of the online store, January to March 2027.", m, k.below(t, u * 2.5), { size: u * 2.2, width: cw * 0.78, color: pal.muted });
  const my = h - m - u * 7;
  k.hr(m, my - u * 3.5, cw, "#ffffff", 1, { opacity: 18 });
  const cols: [string, string][] = [["Prepared for", "Elena Alvarez, Hale & Co."], ["Prepared by", "Rue Studio, Lisbon"], ["Date", "November 5, 2026"]];
  const colw = cw / 3;
  cols.forEach(([l, v], i) => {
    const x = m + colw * i;
    const lab = k.eyebrow(l, x, my, { size: u * 1.85 });
    k.body(v, x, k.below(lab, u * 1), { size: u * 1.95, color: cream, width: colw - u * 3 });
  });
  return k.build();
}

/* Case study — headline stat, photo, floating result card, three-step story, quote */
function caseStudy(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "editorial");
  const { u, m, cw, pal } = k;
  const red = "#b83a26", teal = "#1f6f66";
  k.bg("#fdf1ec");
  const ey = k.eyebrow("Case study  ·  Retail", m, m, { size: u * 1.85, color: red });
  k.body("Hale & Co.  ×  Rue Studio", w - m, m, { size: u * 1.85, color: pal.muted, align: "right" });
  const t = k.head("How Hale & Co. lifted paid checkouts by 31%", m, k.below(ey, u * 1.5), { size: u * 5.2, width: cw, color: pal.ink, accent: { word: "31%", color: red }, name: "title" });
  const ph = k.photo("workspace3", m, k.below(t, u * 4), cw, h * 0.32, { shape: "round", rx: u * 2, name: "project photo" });
  const sw = u * 30, sh = u * 15, sx = w - m - sw - u * 3, sy = k.below(ph, -u * 7);
  k.rect(sx, sy, sw, sh, "#ffffff", { rx: u * 1.6, shadow: softShadow(k, 1.2, "#12343b"), name: "result card" });
  const big = k.head("+31%", sx + u * 3, sy + u * 2, { size: u * 6, color: red });
  k.body("paid conversion in 8 weeks", sx + u * 3, k.below(big, u * 0.2), { size: u * 1.85, color: pal.muted });
  const cy = k.below(ph, u * 12);
  const gap = u * 3, colw = (cw - gap * 2) / 3;
  const steps: [string, string, string][] = [
    ["01", "Challenge", "68% of carts were abandoned at the final address field, mostly on mobile."],
    ["02", "Approach", "One page, three questions, address lookup and Apple Pay above the fold."],
    ["03", "Result", "Paid conversion up 31%, support tickets about checkout down by half."],
  ];
  let colB = cy;
  steps.forEach(([n, title, body], i) => {
    const x = m + i * (colw + gap);
    const ne = k.eyebrow(n, x, cy, { size: u * 1.85, color: teal });
    k.hr(x + u * 4.5, cy + u * 1.1, colw - u * 4.5, teal, 1, { opacity: 40 });
    const ht = k.head(title, x, k.below(ne, u * 1.2), { size: u * 3.2, color: pal.ink });
    const b = k.body(body, x, k.below(ht, u * 0.8), { size: u * 2.1, color: pal.muted, width: colw });
    colB = Math.max(colB, k.below(b));
  });
  const band = k.rect(m, colB, cw, 10, linear(135, pal.ink, "#0b2228"), { rx: u * 2, name: "quote band" });
  const q = k.head("“We stopped losing people at the last field. It paid for itself in a month.”", m + u * 4, colB + u * 4, { size: u * 3.4, width: cw - u * 8, color: "#ffffff" });
  const qa = k.body("Elena Alvarez, Director of Operations, Hale & Co.", m + u * 4, k.below(q, u * 1.5), { size: u * 1.85, color: "#a9c4c9" });
  band.h = Math.round(k.below(qa, u * 4) - colB);
  pinStack(k, [band, q, qa], h - m);
  return k.build();
}

/* White paper cover — Bauhaus tile illustration, title pinned low */
function whitepaper(w: number, h: number): VecObject[] {
  const k = kit(w, h, "olive", "classic");
  const { u, m, cw, pal } = k;
  const olive = pal.accent, orange = pal.accent2, cream = "#fffdf6", dark = "#2f3320";
  k.bg(pal.bg);
  const gap = u * 1.2, ts = (h * 0.5 - m - gap) / 2, tx = w - m - ts * 2 - gap, ty = m;
  const t2x = tx + ts + gap, t2y = ty + ts + gap;
  k.rect(tx, ty, ts, ts, olive, { name: "tile olive" });
  k.path(tx, ty + ts / 2, ts, ts / 2, `M0 0 A${r1(ts / 2)} ${r1(ts / 2)} 0 0 0 ${r1(ts)} 0 Z`, cream, { name: "half circle" });
  k.rect(t2x, ty, ts, ts, cream, { name: "tile cream" });
  k.circle(t2x + ts / 2, ty + ts / 2, ts * 0.34, orange, { name: "sun" });
  k.rect(tx, t2y, ts, ts, orange, { name: "tile orange" });
  k.path(tx, t2y, ts, ts, `M0 0 L${r1(ts)} 0 A${r1(ts)} ${r1(ts)} 0 0 1 0 ${r1(ts)} Z`, olive, { name: "quarter circle" });
  k.rect(t2x, t2y, ts, ts, dark, { name: "tile dark" });
  k.dots(t2x + ts * 0.14, t2y + ts * 0.14, 5, 5, ts * 0.16, ts * 0.035, cream, { opacity: 80 });
  k.rect(m, m, u * 7, u * 7, dark, { rx: u * 1, name: "seal" });
  k.text("NB", m + u * 3.5, m + u * 1.6, { size: u * 3, font: k.pair.display, color: cream, align: "center" });
  k.body("Northbeam\nResearch", m, m + u * 9, { size: u * 2, color: dark, weight: 600 });
  const vol = k.eyebrow("White paper\nVol. 4  ·  2026", m, 0, { size: u * 1.85 });
  pinBottom(k, vol, ty + ts * 2 + gap);
  const t = k.head("Why checkout fails at the last field", m, 0, { size: u * 7.2, width: cw, color: pal.ink, name: "title" });
  const s = k.body("A study of 400 redlined checkout flows, and the five fixes that recover most lost orders.", m, k.below(t, u * 2.5), { size: u * 2.3, width: cw * 0.85, color: pal.muted });
  const fy = h - m - u * 7;
  pinStack(k, [t, s], fy - u * 9);
  k.hr(m, fy - u * 3.5, cw, dark, 1, { opacity: 30 });
  const cols: [string, string][] = [["Authors", "Nia Rue, Hana Ito"], ["Published", "October 2026"], ["Length", "32 pages, 18 min"]];
  cols.forEach(([l, v], i) => {
    const x = m + (cw / 3) * i;
    const lab = k.eyebrow(l, x, fy, { size: u * 1.85 });
    k.body(v, x, k.below(lab, u * 0.8), { size: u * 1.95, color: pal.ink });
  });
  return k.build();
}

/* Press release — wire header, headline, two columns (story | photo + quote), boilerplate */
function pressRelease(w: number, h: number): VecObject[] {
  const pair: FontPair = { id: "press", display: "Playfair Display", displayWeight: 700, body: "Inter", bodyWeight: 400, strongWeight: 600, tracking: 0.14 };
  const k = kit(w, h, "mono", pair);
  const { u, m, cw } = k;
  const red = "#c41e2f", ink = "#141414", muted = "#5c5c5c";
  k.bg("#ffffff");
  mark(k, m, m, u * 4, red, "#ffffff");
  k.head("Rue Studio", m + u * 5.5, m + u * 0.1, { size: u * 2.8, color: ink, name: "wordmark" });
  k.eyebrow("Press release", w - m, m + u * 1, { size: u * 1.85, color: red, align: "right" });
  const rule = k.hr(m, m + u * 7, cw, red, Math.max(2, u * 0.4));
  const fr = k.eyebrow("For immediate release", m, k.below(rule, u * 2.5), { size: u * 1.85, color: ink });
  k.body("November 4, 2026", w - m, k.top(fr), { size: u * 1.85, color: muted, align: "right" });
  const hd = k.head("Rue Studio launches a one-page checkout for independent shops", m, k.below(fr, u * 3), { size: u * 4.6, width: cw, color: ink, name: "headline" });
  const dek = k.body("Early trials with 12 retailers show paid conversion up 31% on average.", m, k.below(hd, u * 1.5), { size: u * 2.2, width: cw, color: muted });
  const top = k.below(dek, u * 4);
  const lw = cw * 0.57, rx = m + lw + u * 4, rw = cw - lw - u * 4;
  const body = { size: u * 1.9, color: "#2b2b2b", width: lw };
  let p = k.body("LISBON — Rue Studio today announced Checkout, a one-page buying flow built for independent shops. It replaces the usual five-step checkout with three questions and a single pay button.", m, top, { ...body, accent: { word: "LISBON —", color: ink, weight: 700 } });
  p = k.body("In an eight-week trial across 12 retailers, paid conversion rose 31% on average and mobile abandonment fell by a third. Checkout installs in minutes on Shopify and WooCommerce stores.", m, k.below(p, u * 1.6), body);
  p = k.body("Checkout is available today, free for shops under $10,000 in monthly sales and $29 a month after that.", m, k.below(p, u * 1.6), body);
  const ph = k.photo("workspace1", rx, top, rw, rw * 0.72, { shape: "round", rx: u * 1, name: "product photo" });
  const cap = k.body("Checkout runs on any Shopify or WooCommerce store.", rx, k.below(ph, u * 1), { size: u * 1.85, color: muted, width: rw });
  const qy = k.below(cap, u * 3.5);
  const q = k.head("“We deleted everything that wasn't the buy button.”", rx + u * 2.5, qy, { size: u * 2.5, width: rw - u * 2.5, color: ink });
  const at = k.body("Nia Rue, founder", rx + u * 2.5, k.below(q, u * 1), { size: u * 1.85, color: muted });
  k.rect(rx, qy, u * 0.5, k.below(at) - qy, red, { name: "quote bar" });
  const by = Math.max(k.below(p), k.below(at)) + u * 5;
  k.hr(m, by, cw, "#dddddd", 1);
  const ae = k.eyebrow("About Rue Studio", m, by + u * 3, { size: u * 1.85, color: ink });
  k.body("Rue Studio is an independent design practice in Lisbon, founded in 2019. It builds calm commerce tools used by more than 3,000 shops.", m, k.below(ae, u * 1), { size: u * 1.85, color: muted, width: lw });
  const me = k.eyebrow("Media contact", rx, by + u * 3, { size: u * 1.85, color: ink });
  k.body("Inês Costa\npress@rue.studio\n+351 21 555 0199", rx, k.below(me, u * 1), { size: u * 1.85, color: muted });
  k.body("###", m, h - m - u * 2, { size: u * 1.85, color: muted, width: cw, align: "center" });
  return k.build();
}

/* Tri-fold (outside spread) — services | visit | photo cover */
function trifold(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sand", "fashion");
  const { u } = k;
  const navy = "#1c2a44", camel = "#c19a6b", camelD = "#7f5f36", cream = "#f5efe6", muted = "#5d5a55";
  const pw = w / 3, pad = u * 7;
  k.bg(cream);
  // panel 1 — services
  const e1 = k.eyebrow("Services", pad, pad, { size: u * 1.9, color: camelD });
  const h1 = k.head("Made to measure", pad, k.below(e1, u * 1.5), { size: u * 6.2, width: pw - pad * 2, color: navy });
  const b1 = k.body("Every suit is cut by hand in our Dock Street atelier, fitted twice and finished in four weeks.", pad, k.below(h1, u * 1.5), { size: u * 2.4, width: pw - pad * 2, color: muted });
  let y = k.below(b1, u * 5);
  const services: [string, string, string][] = [
    ["Bespoke suit", "from $1,800", "Your pattern, three fittings"],
    ["Made to measure", "from $980", "Our block, adjusted to you"],
    ["Shirts", "from $160", "Twelve cloths, any collar"],
    ["Alterations", "from $40", "Hems, waists and sleeves"],
  ];
  for (const [name, price, note] of services) {
    k.hr(pad, y, pw - pad * 2, navy, 1, { opacity: 18 });
    const n = k.text(name, pad, y + u * 2.4, { size: u * 2.5, font: k.pair.body, weight: 700, color: navy });
    k.text(price, pw - pad, y + u * 2.4, { size: u * 2.5, font: k.pair.body, weight: 600, color: camelD, align: "right" });
    const s = k.body(note, pad, k.below(n, u * 0.4), { size: u * 2.1, color: muted });
    y = k.below(s, u * 2.4);
  }
  k.hr(pad, y, pw - pad * 2, navy, 1, { opacity: 18 });
  const fn = k.body("Fittings by appointment  ·  Gift cards available", pad, 0, { size: u * 1.9, color: camelD, weight: 600 });
  pinBottom(k, fn, h - pad);
  // panel 2 — visit
  k.rect(pw, 0, pw, h, linear(180, "#22324f", navy), { name: "visit panel" });
  const rc = pw * 1.5;
  k.circle(rc, pad + u * 7, u * 7, "transparent", { stroke: camel, strokeWidth: Math.max(1, u * 0.3), name: "monogram ring" });
  k.text("H&C", rc, pad + u * 7 - u * 1.9, { size: u * 2.6, font: k.pair.display, weight: 600, color: camel, align: "center" });
  const e2 = k.eyebrow("Visit the atelier", pw + pad, pad + u * 20, { size: u * 1.9, color: camel });
  const h2 = k.head("44 Dock Street", pw + pad, k.below(e2, u * 1.5), { size: u * 6.2, width: pw - pad * 2, color: cream });
  let hy = k.below(h2, u * 4);
  for (const [d, t] of [["Tue – Fri", "10:00 – 19:00"], ["Saturday", "10:00 – 17:00"], ["Sun – Mon", "Closed"]]) {
    k.hr(pw + pad, hy, pw - pad * 2, cream, 1, { opacity: 18 });
    k.body(d, pw + pad, hy + u * 2.2, { size: u * 2.4, color: "#c9c3b8" });
    const tt = k.body(t, pw * 2 - pad, hy + u * 2.2, { size: u * 2.4, color: cream, align: "right", weight: 600 });
    hy = k.below(tt, u * 2.2);
  }
  k.hr(pw + pad, hy, pw - pad * 2, cream, 1, { opacity: 18 });
  const bk = k.pill("Book a fitting", pw + pad, h - pad - u * 5.2, { size: u * 2.3, bg: camel, color: navy, rx: u * 0.6 });
  const ct = k.body("hello@haleandco.com\n+1 617 555 0188", pw + pad, 0, { size: u * 2.4, color: cream });
  pinBottom(k, ct, k.top(bk.box) - u * 4);
  // panel 3 — cover
  k.photo("fashion1", pw * 2, 0, pw, h, { focusY: 0.3, name: "tailoring photo" });
  k.scrim(pw * 2, h * 0.45, pw, h * 0.55, navy, "bottom", 0.95);
  k.scrim(pw * 2, 0, pw, h * 0.26, navy, "top", 0.9);
  k.text("HALE & CO.", pw * 2, pad, { size: u * 2.4, font: k.pair.display, weight: 600, color: cream, width: pw, align: "center", tracking: 0.3 });
  const ts = k.text("Bespoke  ·  Made to measure  ·  Alterations", pw * 2 + pad, 0, { size: u * 1.9, font: k.pair.body, weight: 600, color: "#e6cfae", width: pw - pad * 2, align: "center", tracking: 0.08 });
  pinBottom(k, ts, h - pad);
  const tt = k.head("Tailoring since 1987", pw * 2 + pad, 0, { size: u * 6.4, width: pw - pad * 2, align: "center", color: cream, name: "cover title" });
  pinBottom(k, tt, k.top(ts) - u * 2.5);
  k.rect(pw, 0, 1, h, "#000000", { opacity: 10, name: "fold" });
  k.rect(pw * 2, 0, 1, h, "#000000", { opacity: 10, name: "fold" });
  return k.build();
}

/* Annual report cover — violet gradient, arch photo, giant year, KPI row */
function annualReport(w: number, h: number): VecObject[] {
  const k = kit(w, h, "royal", "elegant");
  const { u, m, cw, pal } = k;
  const light = "#f6f3ff";
  k.bg(linear(160, "#1e1852", "#0f0b2c"));
  k.glow(w * 0.85, h * 0.25, w * 0.6, pal.accent2, 0.25);
  const ax = w * 0.44, aw = w - m - ax, ay = m + u * 4, ah = h * 0.5;
  k.photo("city3", ax, ay, aw, ah, { shape: "arch", focusX: 0.55, name: "city photo", shadow: softShadow(k, 1.4) });
  mark(k, m, m, u * 3.4, pal.accent, "#1e1852");
  k.text("NORTHBEAM GROUP", m + u * 5, m + u * 0.5, { size: u * 1.9, font: k.pair.body, weight: 600, color: light, tracking: 0.2 });
  const ey = k.eyebrow("Annual report", m, ay + ah * 0.42, { size: u * 2 });
  k.body("Building calm commerce, one shop at a time.", m, k.below(ey, u * 1.5), { size: u * 2.6, width: ax - m - u * 5, color: "#e6e1ff" });
  const yr = k.head("2025", m - u * 0.8, ay + ah + u * 2, { size: u * 26, color: light, accent: { word: "25", color: pal.accent }, name: "year" });
  const ky = k.below(yr, u * 1);
  k.hr(m, ky, cw, light, 1, { opacity: 20 });
  const kpis: [string, string][] = [["$48M", "Revenue"], ["+22%", "Year-on-year growth"], ["41k", "Shops served"]];
  kpis.forEach(([n, l], i) => {
    const x = m + (cw / 3) * i;
    const nt = k.head(n, x, ky + u * 2.5, { size: u * 4.4, color: light });
    k.body(l, x, k.below(nt, u * 0.2), { size: u * 1.9, color: pal.muted });
  });
  return k.build();
}

/* Certificate — double gold frame, Cinzel title, script name, seal */
function certificate(w: number, h: number): VecObject[] {
  const k = kit(w, h, "cream", "royal");
  const { u } = k;
  const gold = "#b8892f", ink = "#2b211c", muted = "#6a5a4c";
  k.bg(linear(135, "#fbf8f1", "#f3ecdd"));
  k.rect(u * 3, u * 3, w - u * 6, h - u * 6, "transparent", { stroke: gold, strokeWidth: Math.max(2, u * 0.5), name: "outer frame" });
  k.rect(u * 4.6, u * 4.6, w - u * 9.2, h - u * 9.2, "transparent", { stroke: gold, strokeWidth: 1, name: "inner frame", opacity: 70 });
  for (const [cx, cy] of [[u * 4.6, u * 4.6], [w - u * 4.6, u * 4.6], [u * 4.6, h - u * 4.6], [w - u * 4.6, h - u * 4.6]]) {
    k.polygon(cx - u * 1.4, cy - u * 1.4, u * 2.8, u * 2.8, gold, 4, { name: "corner" });
  }
  const ey = k.eyebrow("Northbeam Academy", 0, u * 10, { size: u * 2.3, width: w, align: "center", color: muted });
  const t = k.head("Certificate of Completion", 0, k.below(ey, u * 1.5), { size: u * 7.4, width: w, align: "center", color: ink });
  const c = k.body("This certifies that", 0, k.below(t, u * 2.5), { size: u * 2.8, width: w, align: "center", color: muted });
  const n = k.text("Amara Osei", 0, k.below(c, u * 0.5), { size: u * 16, font: "Dancing Script", weight: 700, color: "#9a3b26", width: w, align: "center", name: "recipient" });
  k.hr(w * 0.3, k.below(n, u * 0.2), w * 0.4, gold, 1);
  k.body("has completed Advanced Type Systems: 40 hours of study, with distinction.", w * 0.16, k.below(n, u * 2.6), { size: u * 2.8, width: w * 0.68, align: "center", color: muted });
  const sy = h - u * 18;
  const sigs: [number, string, string][] = [[w * 0.2, "Dr. Hana Ito", "Course Director"], [w * 0.8, "Daniel Osei", "Head of Academy"]];
  for (const [x, name, role] of sigs) {
    k.hr(x - u * 15, sy, u * 30, ink, 1, { opacity: 60 });
    const nn = k.text(name, x, sy + u * 1.5, { size: u * 2.8, font: k.pair.body, weight: 700, color: ink, align: "center" });
    k.body(role, x, k.below(nn, u * 0.2), { size: u * 2.3, color: muted, align: "center" });
  }
  const r = u * 10, scx = w / 2, scy = sy + u * 1;
  k.star(scx - r, scy - r, r * 2, r * 2, linear(135, "#e2b65a", gold), 24, 0.86, { name: "seal", shadow: softShadow(k, 0.6) });
  k.circle(scx, scy, r * 0.68, "transparent", { stroke: "#fbf3df", strokeWidth: 1, name: "seal ring" });
  k.text("2026", scx, scy - u * 1.75, { size: u * 2.6, font: k.pair.display, weight: 700, color: "#2b1d08", align: "center" });
  return k.build();
}

/* Name tag — classic red HELLO band, handwritten name */
function nameTag(w: number, h: number): VecObject[] {
  const k = kit(w, h, "coral", "rounded");
  const { u } = k;
  const red = "#c9302c";
  k.bg(linear(135, "#efe6e1", "#e2d6cf"));
  const cx = u * 10, cy = u * 8, cW = w - u * 20, cH = h - u * 16;
  k.rect(cx, cy, cW, cH, "#ffffff", { rx: u * 4, shadow: softShadow(k, 1.4, "#3a1f1a"), name: "tag" });
  const bh = cH * 0.4;
  k.rect(cx, cy, cW, bh, red, { rx: u * 4, name: "hello band" });
  k.rect(cx, cy + u * 5, cW, bh - u * 5, red, { name: "hello band base" });
  const hl = k.head("HELLO", cx, cy + u * 2.5, { size: u * 12.5, width: cW, align: "center", color: "#ffffff", tracking: 0.08 });
  k.body("my name is", cx, k.below(hl, -u * 1.6), { size: u * 4.4, width: cW, align: "center", color: "#ffffff", weight: 500 });
  const ny = cy + bh + u * 1;
  k.text("Amara", cx, ny, { size: u * 25, font: "Caveat", weight: 700, color: "#1d2b4f", width: cW, align: "center", name: "name" });
  k.body("Product Design  ·  Northbeam", cx, cy + cH - u * 6.5, { size: u * 2.6, width: cW, align: "center", color: "#6b5d58", weight: 500 });
  return k.build();
}

/* Safety poster — hazard bands, huge Bebas title, numbered rules, emergency box */
function safetyPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, "noir", "condensed");
  const { u, m, cw } = k;
  const yellow = "#ffc61a", black = "#151515";
  k.bg(black);
  const bandH = u * 6;
  k.rect(0, 0, w, bandH, yellow, { name: "hazard band" });
  k.path(0, 0, w, bandH, stripesD(w, bandH, u * 8), black, { name: "hazard stripes" });
  k.rect(0, h - bandH, w, bandH, yellow, { name: "hazard band" });
  k.path(0, h - bandH, w, bandH, stripesD(w, bandH, u * 8), black, { name: "hazard stripes" });
  const ey = k.eyebrow("Northbeam warehouse  ·  Bay 3", m, bandH + u * 6, { size: u * 2.2, color: yellow });
  const t = k.fit("SITE SAFETY", m, k.below(ey, u * 1), u * 24, { size: u * 19, width: cw, font: k.pair.display, color: "#ffffff", accent: { word: "SAFETY", color: yellow }, name: "title" });
  const sub = k.body("Three rules before you cross the yellow line.", m, k.below(t, u * 0.5), { size: u * 2.8, color: "#cfcfcf", width: cw });
  let y = k.below(sub, u * 6);
  const steps: [string, string][] = [
    ["Hard hat on", "Past this line, every time — even for a minute."],
    ["Hi-vis vest, zipped", "Forklifts run all day. Be seen from every side."],
    ["Report spills at once", "Cone it off, then call the shift lead on ext. 210."],
  ];
  const D = u * 10;
  steps.forEach(([title, desc], i) => {
    if (i) k.hr(m, y - u * 3, cw, "#ffffff", 1, { opacity: 15 });
    k.circle(m + D / 2, y + D / 2, D / 2, yellow, { name: "step dot" });
    k.text(String(i + 1), m + D / 2, y + D / 2 - u * 3.85, { size: u * 6.4, font: k.pair.display, color: black, align: "center" });
    const tt = k.text(title, m + D + u * 4, y + u * 0.8, { size: u * 3.6, font: k.pair.body, weight: 700, color: "#ffffff", width: cw - D - u * 4 });
    const dd = k.body(desc, m + D + u * 4, k.below(tt, u * 0.6), { size: u * 2.4, color: "#bdbdbd", width: cw - D - u * 4 });
    y = Math.max(y + D, k.below(dd)) + u * 6;
  });
  const eh = u * 12, eyy = h - bandH - u * 5 - eh;
  k.rect(m, eyy, cw, eh, linear(90, "#262011", black), { rx: u * 1.5, stroke: yellow, strokeWidth: Math.max(2, u * 0.4), name: "emergency box" });
  k.text("IN AN EMERGENCY", m + u * 4, eyy + eh / 2 - u * 3, { size: u * 5, font: k.pair.display, color: yellow });
  k.body("Call ext. 999 or press the red button by the loading door.", m + cw * 0.46, eyy + eh / 2 - u * 3, { size: u * 2.3, color: "#ffffff", width: cw * 0.5 });
  return k.build();
}

/* Values poster — berry gradient, three values with geometric icons */
function valuesPoster(w: number, h: number): VecObject[] {
  const k = kit(w, h, "berry", "friendly");
  const { u, m, cw, pal } = k;
  k.bg(linear(160, "#4a1139", "#270820"));
  k.glow(w * 0.92, h * 0.04, w * 0.6, pal.accent, 0.28);
  const ey = k.eyebrow("How we work at Northbeam", m, m, { size: u * 2.2, color: pal.accent2 });
  const t = k.head("Our values", m, k.below(ey, u * 1.5), { size: u * 13, color: pal.ink, accent: { word: "values", color: pal.accent }, name: "title" });
  const vals: [string, string][] = [
    ["Clarity", "Say the plain thing. Write it down. Decide in the open."],
    ["Craft", "Sweat the last four pixels. Ship when it's right, not when it's done."],
    ["Care", "Leave every customer, codebase and colleague better than you found them."],
  ];
  const ts = u * 13, tx = m + ts + u * 5, tw = cw - ts - u * 5;
  let y = k.below(t, u * 7);
  vals.forEach(([name, body], i) => {
    if (i) k.hr(m, y - u * 4, cw, "#ffffff", 1, { opacity: 14 });
    k.rect(m, y, ts, ts, "#5a1a4a", { rx: u * 3, name: "icon tile", stroke: "#7a2a63", strokeWidth: 1 });
    const c = m + ts / 2, cyy = y + ts / 2;
    if (i === 0) {
      k.circle(c, cyy, ts * 0.3, "transparent", { stroke: pal.accent, strokeWidth: u * 0.9, name: "icon ring" });
      k.circle(c, cyy, ts * 0.1, pal.accent2, { name: "icon dot" });
    } else if (i === 1) {
      k.polygon(c - ts * 0.3, cyy - ts * 0.3, ts * 0.6, ts * 0.6, pal.accent2, 4, { name: "icon diamond" });
      k.polygon(c - ts * 0.13, cyy - ts * 0.13, ts * 0.26, ts * 0.26, "#5a1a4a", 4, { name: "icon cut" });
    } else {
      k.blob(c, cyy, ts * 0.3, linear(135, pal.accent, "#ff4f8a"), 3, { name: "icon blob" });
    }
    const nt = k.head(name, tx, y + u * 0.6, { size: u * 4.6, color: pal.ink });
    const b = k.body(body, tx, k.below(nt, u * 0.6), { size: u * 2.5, color: "#e4c2d3", width: tw });
    y = Math.max(y + ts, k.below(b)) + u * 8;
  });
  const fy = h - m - u * 2.2;
  k.body("Northbeam  ·  Est. 2019  ·  24 people in 9 countries", m, fy, { size: u * 2, color: pal.muted });
  return k.build();
}

/* Training manual cover — orange eyebrow, office photo, edition badge, contents card */
function trainingCover(w: number, h: number): VecObject[] {
  const k = kit(w, h, "tangerine", "clean");
  const { u, m, cw, pal } = k;
  const orange = "#a84a00";
  k.bg("#fff7ee");
  const ey = k.eyebrow("Field guide  ·  Support team", m, m, { size: u * 1.85, color: orange });
  k.pill("v3.2", w - m, m - u * 0.8, { size: u * 1.85, anchor: "right", bg: pal.accent2, color: "#ffffff" });
  const t = k.head("Support playbook", m, k.below(ey, u * 1.5), { size: u * 7.4, width: cw, color: pal.ink, name: "title" });
  const b = k.body("Triage scripts, escalation paths and the 12 tickets you'll see every week.", m, k.below(t, u * 1.2), { size: u * 2.2, width: cw * 0.82, color: pal.muted });
  const ph = k.photo("office3", m, k.below(b, u * 4), cw, h * 0.31, { shape: "round", rx: u * 2, name: "support team photo" });
  k.badge(w - m - u * 8, k.below(ph) - u * 2, u * 8, "2026\nEDITION", { size: u * 1.9, bg: linear(135, "#2a4e7a", pal.accent2), color: "#ffffff", shadow: softShadow(k, 0.8), rotation: -8 });
  const cy = k.below(ph, u * 5);
  const card = k.rect(m, cy, cw, 10, "#ffffff", { rx: u * 1.8, shadow: softShadow(k, 0.8, "#2a1b0e"), name: "contents card" });
  const ce = k.eyebrow("Contents", m + u * 3.5, cy + u * 3, { size: u * 1.85, color: orange });
  let y = k.below(ce, u * 1.5);
  const toc: [string, string, string][] = [["01", "Triage the queue", "4"], ["02", "Escalate with context", "12"], ["03", "Follow up without nagging", "21"], ["04", "Close the loop", "28"], ["05", "Tickets you'll see weekly", "34"]];
  toc.forEach(([n, title, pg], i) => {
    if (i) k.hr(m + u * 3.5, y, cw - u * 7, "#f0e4d6", 1);
    k.text(n, m + u * 3.5, y + u * 1.8, { size: u * 2.1, font: k.pair.body, weight: 700, color: orange });
    const tt = k.text(title, m + u * 9, y + u * 1.8, { size: u * 2.1, font: k.pair.body, weight: 600, color: pal.ink });
    k.text(pg, w - m - u * 3.5, y + u * 1.8, { size: u * 2.1, font: k.pair.body, color: pal.muted, align: "right" });
    y = k.below(tt, u * 1.8);
  });
  card.h = Math.round(y + u * 2 - cy);
  k.body("Northbeam Customer Support  ·  Internal use", m, h - m - u * 2, { size: u * 1.85, color: pal.muted });
  return k.build();
}

/* Welcome aboard — blush, circle portrait, script accent, first-week checklist */
function onboarding(w: number, h: number): VecObject[] {
  const k = kit(w, h, "blush", "editorial");
  const { u, m, cw, pal } = k;
  k.bg(pal.bg);
  const D = u * 30, px = w - m - D, py = m + u * 2;
  k.blob(px + D / 2 + u * 3, py + D / 2 + u * 2, D * 0.6, pal.accent2, 5, { opacity: 70 });
  k.photo("portrait1", px, py, D, D, { shape: "circle", stroke: "#ffffff", strokeWidth: u * 1, name: "Amara photo", focusY: 0.3 });
  const tw = cw - D - u * 5;
  const ey = k.eyebrow("Welcome to Northbeam", m, m, { size: u * 2.2 });
  const t = k.head("Amara, you're one of us now.", m, k.below(ey, u * 1.5), { size: u * 7, width: tw, color: pal.ink, accent: { word: "one of us", font: "Caveat", color: pal.accent, weight: 700 }, name: "headline" });
  const s = k.body("Here's your first week. No pressure, just a gentle start.", m, k.below(t, u * 2), { size: u * 2.5, width: tw, color: pal.muted });
  const le = k.eyebrow("Your first week", m, Math.max(k.below(s), py + D) + u * 6, { size: u * 2, color: pal.muted });
  let y = k.below(le, u * 2);
  const tasks: [string, string, string][] = [
    ["Mon", "Laptop, accounts and coffee", "Meet Jonas, your onboarding buddy, at 10:00"],
    ["Tue", "Shadow two customer calls", "Listen in with the support team, no prep needed"],
    ["Wed", "Ship one tiny fix", "Any size counts — a typo is a great start"],
    ["Fri", "Demo day", "Share what you learned in three minutes"],
  ];
  tasks.forEach(([day, title, sub], i) => {
    const ch = u * 12.5;
    k.rect(m, y, cw, ch, "#ffffff", { rx: u * 2, shadow: softShadow(k, 0.6, "#3a1f2b"), name: "task card" });
    const bs = u * 4.2, bx = m + u * 3, byy = y + (ch - bs) / 2;
    if (i === 0) {
      k.rect(bx, byy, bs, bs, pal.accent, { rx: u * 1, name: "checked box" });
      k.path(bx + bs * 0.22, byy + bs * 0.28, bs * 0.56, bs * 0.44, `M0 ${r1(bs * 0.22)} L${r1(bs * 0.2)} ${r1(bs * 0.42)} L${r1(bs * 0.56)} 0`, "none", { stroke: "#ffffff", strokeWidth: u * 0.5, name: "check" });
    } else k.rect(bx, byy, bs, bs, "#ffffff", { rx: u * 1, stroke: pal.accent, strokeWidth: u * 0.3, name: "checkbox" });
    const tx = bx + bs + u * 3;
    k.eyebrow(day, tx, y + ch / 2 - u * 1.2, { size: u * 2, color: pal.accent });
    const tt = k.text(title, tx + u * 8, y + u * 2.8, { size: u * 2.8, font: k.pair.body, weight: 600, color: pal.ink });
    k.body(sub, tx + u * 8, k.below(tt, u * 0.4), { size: u * 2.2, color: pal.muted, width: m + cw - tx - u * 11 });
    y += ch + u * 2.4;
  });
  k.body("Questions any time: people@northbeam.co", m, h - m - u * 2.2, { size: u * 2, color: pal.muted, width: cw, align: "center" });
  return k.build();
}

/* Quarterly roadmap — dark, quarter rail, status-coded cards */
function roadmap(w: number, h: number): VecObject[] {
  const k = kit(w, h, "midnight", "impact");
  const { u, m, cw } = k;
  const blue = "#9db2ff", muted = "#aab3d0";
  k.bg(linear(135, "#141c2f", "#0a0e19"));
  k.glow(w * 0.85, 0, h * 0.8, "#6b8cff", 0.18);
  const ey = k.eyebrow("Product roadmap  ·  Northbeam", m, m, { size: u * 2, color: blue });
  const t = k.head("2027 ROADMAP", m, k.below(ey, u * 1), { size: u * 8.5, color: "#ffffff", accent: { word: "2027", color: blue }, name: "title" });
  const status: Record<string, string> = { Shipped: "#3ddc97", "In progress": "#ffc857", Planned: "#8e97b8" };
  let lx = w - m - u * 50;
  const ly = k.top(t) + u * 3.5;
  for (const [s, c] of Object.entries(status)) {
    k.circle(lx + u * 0.8, ly + u * 1.2, u * 0.8, c, { name: "legend dot" });
    const lt = k.body(s, lx + u * 2.4, ly, { size: u * 1.9, color: muted });
    lx = k.right(lt, u * 4);
  }
  const gap = u * 3, colW = (cw - gap * 3) / 4;
  const qy = k.below(t, u * 3.5);
  const railY = qy + u * 6.5;
  k.hr(m, railY, cw, "#2a3550", Math.max(2, u * 0.4));
  const qs: [string, string, string, string[], string, number][] = [
    ["Q1", "Jan – Mar", "Checkout rebuild", ["One-page flow", "Address lookup", "Apple & Google Pay"], "Shipped", 1],
    ["Q2", "Apr – Jun", "Mobile parity", ["Native-feel navigation", "Offline drafts", "Push receipts"], "In progress", 0.6],
    ["Q3", "Jul – Sep", "Teams & roles", ["Shared inboxes", "Granular permissions", "Audit log"], "Planned", 0.1],
    ["Q4", "Oct – Dec", "API & app store", ["Public REST API", "Partner apps", "Webhooks v2"], "Planned", 0],
  ];
  const cy = railY + u * 4, ch = h - m - cy;
  qs.forEach(([q, months, goal, bullets, st, done], i) => {
    const x = m + i * (colW + gap);
    const qt = k.head(q, x, qy, { size: u * 4, color: status[st] });
    k.body(months, k.right(qt, u * 1.5), qy + u * 1.3, { size: u * 1.9, color: muted });
    k.circle(x + u * 1.2, railY + u * 0.2, u * 1.2, status[st], { name: "rail dot", stroke: "#0f1524", strokeWidth: u * 0.4 });
    k.rect(x, cy, colW, ch, "#19223a", { rx: u * 2, stroke: "#26304d", strokeWidth: 1, name: "quarter card" });
    const gt = k.text(goal, x + u * 3, cy + u * 3.5, { size: u * 3.5, font: k.pair.body, weight: 600, color: "#ffffff", width: colW - u * 6 });
    let by = k.below(gt, u * 2);
    for (const b of bullets) {
      k.circle(x + u * 3.6, by + u * 1.6, u * 0.55, status[st], { name: "bullet" });
      const bt = k.body(b, x + u * 5.5, by, { size: u * 2.5, color: muted, width: colW - u * 8.5 });
      by = k.below(bt, u * 1.4);
    }
    const pg = cy + ch - u * 15;
    k.body("Progress", x + u * 3, pg, { size: u * 1.9, color: muted });
    k.text(`${Math.round(done * 100)}%`, x + colW - u * 3, pg, { size: u * 1.9, font: k.pair.body, weight: 600, color: "#ffffff", align: "right" });
    k.rect(x + u * 3, pg + u * 3.6, colW - u * 6, u * 1, "#2a3550", { rx: u * 0.5, name: "progress track" });
    if (done > 0) k.rect(x + u * 3, pg + u * 3.6, (colW - u * 6) * done, u * 1, status[st], { rx: u * 0.5, name: "progress" });
    k.pill(st, x + u * 3, cy + ch - u * 7, { size: u * 1.9, bg: status[st], color: "#0f1524" });
  });
  return k.build();
}

/* SWOT — four white cards, coloured letter tiles, bullet lists */
function swot(w: number, h: number): VecObject[] {
  const k = kit(w, h, "mono", "clean");
  const { u, m, cw, pal } = k;
  k.bg("#f3f3f0");
  const ey = k.eyebrow("Strategy review  ·  Q1 2027", m, m, { size: u * 2, color: pal.muted });
  k.eyebrow("Northbeam", w - m, m, { size: u * 2, color: pal.ink, align: "right" });
  const t = k.head("SWOT analysis", m, k.below(ey, u * 1.2), { size: u * 6.4, color: pal.ink, accent: { word: "SWOT", color: "#2459c4" } });
  const top = k.below(t, u * 4), gap = u * 2.5;
  const cW = (cw - gap) / 2, cH = (h - m - top - gap) / 2;
  const cells: [string, string, string, string[]][] = [
    ["S", "Strengths", "#2f7d4f", ["Loved brand, 4.8 average rating", "92% of shops renew yearly", "Small team, ships weekly"]],
    ["W", "Weaknesses", "#a34a22", ["Mobile checkout lags desktop", "Thin enterprise features", "One payments partner"]],
    ["O", "Opportunities", "#2459c4", ["Agencies asking for team plans", "EU growth after VAT change", "Partner app marketplace"]],
    ["T", "Threats", "#8e2c48", ["Two well-funded rivals", "Rising card fees", "Platform policy changes"]],
  ];
  cells.forEach(([l, title, col, items], i) => {
    const x = m + (i % 2) * (cW + gap), y = top + Math.floor(i / 2) * (cH + gap);
    k.rect(x, y, cW, cH, "#ffffff", { rx: u * 2, shadow: softShadow(k, 0.6), name: `${title} card` });
    const ts = u * 7.5, pad = u * 3.5;
    k.rect(x + pad, y + pad, ts, ts, linear(135, shade(col, 0.15), col), { rx: u * 1.6, name: "letter tile" });
    k.text(l, x + pad + ts / 2, y + pad + ts / 2 - u * 2.75, { size: u * 4.6, font: k.pair.display, weight: 800, color: "#ffffff", align: "center" });
    k.text(title, x + pad + ts + u * 2.5, y + pad + ts / 2 - u * 1.8, { size: u * 3, font: k.pair.display, weight: 800, color: pal.ink });
    let by = y + pad + ts + u * 3;
    for (const it of items) {
      k.circle(x + pad + u * 0.7, by + u * 1.45, u * 0.55, col, { name: "bullet" });
      const bt = k.body(it, x + pad + u * 3, by, { size: u * 2.2, color: "#3f3f3f", width: cW - pad * 2 - u * 3 });
      by = k.below(bt, u * 1.3);
    }
  });
  return k.build();
}

/* Meeting minutes — header, meta grid, summary, numbered decisions, action table */
function minutes(w: number, h: number): VecObject[] {
  const k = kit(w, h, "sage", "classic");
  const { u, m, cw, pal } = k;
  const ink = pal.ink, muted = pal.muted, green = pal.accent;
  k.bg("#ffffff");
  k.rect(0, 0, u * 1.2, h, linear(180, green, "#6f9a7c"), { name: "spine" });
  const ey = k.eyebrow("Meeting minutes", m, m, { size: u * 1.85 });
  k.body("Nov 4, 2026", w - m, m, { size: u * 1.85, color: muted, align: "right" });
  const t = k.head("Product leadership sync", m, k.below(ey, u * 1.2), { size: u * 4.8, width: cw, color: ink });
  const gy = k.below(t, u * 4), gh = u * 15;
  k.rect(m, gy, cw, gh, "#eef1ea", { rx: u * 1.4, name: "meta grid" });
  const meta: [string, string][] = [["Date & time", "Tue, Nov 4  ·  9:00 – 9:45"], ["Location", "Studio 4B + Zoom"], ["Attendees", "Amara, Jonas, Sara, Nia"], ["Note-taker", "Mei Tan"]];
  meta.forEach(([l, v], i) => {
    const x = m + u * 3 + (i % 2) * (cw / 2), y = gy + u * 2.6 + Math.floor(i / 2) * u * 6.4;
    const lab = k.eyebrow(l, x, y, { size: u * 1.85, color: muted });
    k.body(v, x, k.below(lab, u * 0.4), { size: u * 1.95, color: ink, weight: 600 });
  });
  const section = (label: string, y: number) => {
    const e = k.eyebrow(label, m, y, { size: u * 1.85 });
    k.hr(k.right(e, u * 2), y + u * 1.1, m + cw - k.right(e, u * 2), "#dfe5da", 1);
    return k.below(e, u * 1.4);
  };
  let y = section("Summary", gy + gh + u * 6);
  const sum = k.body("The pricing test won (+9% paid upgrades) and rolls out to all shops on Monday. Mobile navigation still loses 12% of people at step two; the team agreed to prototype a single-screen version before committing engineering time.", m, y, { size: u * 1.95, color: ink, width: cw });
  y = section("Decisions", k.below(sum, u * 6));
  const decisions = ["Ship the new pricing page to 100% of shops on Nov 10.", "Pause the mobile nav rebuild until the prototype is tested.", "Move the Q1 offsite to Lisbon, February 12–14."];
  decisions.forEach((d, i) => {
    const r = u * 1.5;
    k.circle(m + r, y + u * 1.2, r, green, { name: "decision dot" });
    k.text(String(i + 1), m + r, y + u * 1.2 - u * 1.1, { size: u * 1.85, font: k.pair.body, weight: 700, color: "#ffffff", align: "center" });
    const dt = k.body(d, m + u * 5, y, { size: u * 1.95, color: ink, width: cw - u * 5 });
    y = k.below(dt, u * 2);
  });
  y = section("Action items", y + u * 4);
  const cOwner = m, cAct = m + u * 12, cDue = m + cw * 0.66, cStat = m + cw;
  const hl = { size: u * 1.85, color: muted };
  k.eyebrow("Owner", cOwner, y, hl);
  k.eyebrow("Action", cAct, y, hl);
  k.eyebrow("Due", cDue, y, hl);
  k.eyebrow("Status", cStat, y, { ...hl, align: "right" });
  y += u * 3.6;
  const acts: [string, string, string, string][] = [
    ["Jonas", "Single-screen nav prototype", "Nov 7", "In progress"],
    ["Sara", "Pricing rollout plan + comms", "Nov 6", "Done"],
    ["Nia", "Five usability sessions on nav", "Nov 12", "Not started"],
    ["Amara", "Book Lisbon offsite venue", "Nov 14", "In progress"],
  ];
  const st: Record<string, [string, string]> = { Done: ["#dcefe2", "#245236"], "In progress": ["#f6ead2", "#6b4d12"], "Not started": ["#ececec", "#4a4a4a"] };
  for (const [o, a, d, s] of acts) {
    k.hr(m, y, cw, "#e6eae2", 1);
    const ry = y + u * 2.1;
    k.body(o, cOwner, ry, { size: u * 1.95, color: ink, weight: 600 });
    k.body(a, cAct, ry, { size: u * 1.95, color: ink, width: cDue - cAct - u * 2 });
    k.body(d, cDue, ry, { size: u * 1.95, color: muted });
    k.pill(s, cStat, ry - u * 0.6, { size: u * 1.85, anchor: "right", bg: st[s][0], color: st[s][1], padY: u * 0.6 });
    y += u * 7.2;
  }
  k.hr(m, y, cw, "#e6eae2", 1);
  k.body("Next meeting: Tuesday, Nov 11  ·  9:00  ·  Studio 4B", m, h - m - u * 2, { size: u * 1.85, color: muted, width: cw, align: "center", accent: { word: "Next meeting:", color: green, weight: 700 } });
  return k.build();
}

/* Holiday card — deep green, hanging baubles, script + display greeting */
function holidayCard(w: number, h: number): VecObject[] {
  const k = kit(w, h, "forest", "vintage");
  const { u, m } = k;
  const gold = "#e0b44c", cream = "#f3e9d2";
  k.bg(linear(160, "#14402f", "#0a2118"));
  k.glow(w / 2, h * 0.32, w * 0.55, gold, 0.12);
  const orns: [number, number, string, number][] = [[0.2, 0.14, "#c8323b", 6.5], [0.38, 0.24, gold, 5], [0.62, 0.18, cream, 5.5], [0.8, 0.28, "#c8323b", 7.5]];
  for (const [fx, fy, c, rr] of orns) {
    const x = w * fx, len = h * fy, r = u * rr;
    k.rect(x - 0.75, 0, 1.5, len, gold, { opacity: 70, name: "string" });
    k.rect(x - r * 0.28, len - r * 0.1, r * 0.56, r * 0.4, linear(90, "#a8822e", gold, "#a8822e"), { rx: r * 0.08, name: "cap" });
    k.circle(x, len + r * 1.2, r, linear(135, shade(c, 0.25), shade(c, -0.3)), { name: "bauble", shadow: softShadow(k, 0.8) });
    k.ellipse(x - r * 0.62, len + r * 0.55, r * 0.55, r * 0.4, radial("#ffffff", 0.6, 0), { name: "shine" });
  }
  for (const [sx, sy, s] of [[0.1, 0.42, 2.2], [0.9, 0.12, 1.8], [0.52, 0.08, 1.5], [0.88, 0.5, 2.6], [0.14, 0.86, 1.6]] as const) {
    k.star(w * sx - u * s, h * sy - u * s, u * s * 2, u * s * 2, gold, 5, 0.45, { name: "star", opacity: 85 });
  }
  const s = k.text("Season's", 0, h * 0.5, { size: u * 11, font: "Dancing Script", weight: 700, color: gold, width: w, align: "center", name: "script" });
  const g = k.fit("GREETINGS", m, k.below(s, -u * 2.5), u * 14, { size: u * 11.5, width: w - m * 2, font: k.pair.display, color: cream, align: "center", tracking: 0.06, name: "greeting" });
  const b = k.body("Thank you for a wonderful year together. Wishing you rest, warmth and a bright 2027.", w * 0.17, k.below(g, u * 2.5), { size: u * 2.8, width: w * 0.66, align: "center", color: "#d9d2bf" });
  k.hr(w / 2 - u * 5, k.below(b, u * 4), u * 10, gold, Math.max(1, u * 0.2));
  k.body("With love from everyone at Northbeam", 0, h - m - u * 2.4, { size: u * 2.4, width: w, align: "center", color: gold, weight: 600 });
  return k.build();
}

/* Brand book cover — dark ink, gradient mark, swatch row, type specimens */
function brandBook(w: number, h: number): VecObject[] {
  const k = kit(w, h, "electric", "grotesk");
  const { u, m, cw } = k;
  const bg = "#0f1220", muted = "#9aa3c7", white = "#f4f1ea";
  k.bg(bg);
  k.glow(w * 0.85, m + u * 14, u * 40, "#7a5cff", 0.22);
  const ms = u * 22;
  mark(k, w - m - ms, m + u * 4, ms, linear(135, "#4f7cff", "#a35cff"), bg);
  const ey = k.eyebrow("Northbeam  ·  Brand book v4.0", m, m, { size: u * 1.85, color: muted });
  const t = k.head("Brand guidelines", m, k.below(ey, u * 14), { size: u * 9.5, width: cw * 0.7, color: white, name: "title" });
  const sub = k.body("The rules that keep Northbeam recognisable: logo, colour, type and voice.", m, k.below(t, u * 2), { size: u * 2.2, width: cw * 0.7, color: muted });
  const ce = k.eyebrow("Colour", m, k.below(sub, u * 7), { size: u * 1.85, color: "#8fa7ff" });
  const gap = u * 1.8, sw = (cw - gap * 4) / 5, sh = u * 15, sy = k.below(ce, u * 2);
  const sws: [string, string][] = [["Ink", "#0F1220"], ["Signal", "#4F7CFF"], ["Iris", "#A35CFF"], ["Mint", "#3DDC97"], ["Paper", "#F4F1EA"]];
  sws.forEach(([n, hex], i) => {
    const x = m + i * (sw + gap);
    k.rect(x, sy, sw, sh, hex.toLowerCase(), { rx: u * 1.4, name: `${n} swatch`, stroke: i === 0 ? "#2c3352" : undefined, strokeWidth: i === 0 ? 1 : 0 });
    const nt = k.text(n, x, sy + sh + u * 1.5, { size: u * 1.95, font: k.pair.body, weight: 600, color: white });
    k.body(hex, x, k.below(nt, u * 0.2), { size: u * 1.85, color: muted });
  });
  const te = k.eyebrow("Type", m, sy + sh + u * 10, { size: u * 1.85, color: "#8fa7ff" });
  const ty = k.below(te, u * 2), tw = (cw - gap) / 2, th = u * 18;
  const specs: [string, string, string][] = [[k.pair.display, "Syne Bold", "Headlines and numbers"], [k.pair.body, "Inter", "Body, interface, captions"]];
  specs.forEach(([font, name, use], i) => {
    const x = m + i * (tw + gap);
    k.rect(x, ty, tw, th, "#181c2e", { rx: u * 1.6, stroke: "#252b45", strokeWidth: 1, name: "type card" });
    k.text("Aa", x + u * 3, ty + u * 2, { size: u * 8, font, weight: i ? 400 : 700, color: white });
    const nt = k.text(name, x + u * 3, ty + th - u * 7.2, { size: u * 1.95, font: k.pair.body, weight: 600, color: white });
    k.body(use, x + u * 3, k.below(nt, u * 0.2), { size: u * 1.85, color: muted });
  });
  const fy = h - m - u * 2;
  k.body("Logo · Colour · Type · Voice — in that order.", m, fy, { size: u * 1.85, color: muted });
  k.body("01", w - m, fy, { size: u * 1.85, color: muted, align: "right" });
  return k.build();
}

export const BUSINESS_TEMPLATES: Template[] = [
  { id: "biz-cardmin", name: "Minimal architect card", presetId: "bizcard", tags: ["card", "business card", "minimal", "contact", "monogram"], palette: ["#fbfaf7", "#11181d", "#c9a96e"], build: cardMinimal },
  { id: "biz-cardqr", name: "Creative card + QR", presetId: "bizcard", tags: ["card", "business card", "qr", "creative", "teal"], palette: ["#0f2e2f", "#f2b880", "#f6f1e7"], build: cardQr },
  { id: "biz-letter", name: "Corporate letterhead", presetId: "a4", tags: ["letter", "letterhead", "print", "formal", "stationery"], palette: ["#ffffff", "#2f4a94", "#172133"], build: letterhead },
  { id: "biz-sig", name: "Email signature", presetId: "link", tags: ["email", "signature", "contact", "headshot"], palette: ["#eaf4ff", "#2459c4", "#10243e"], build: emailSig },
  { id: "biz-title", name: "Business review title slide", presetId: "hd", tags: ["slides", "deck", "presentation", "title", "keynote"], palette: ["#0e1a2c", "#e8b64c", "#f6f1e7"], build: titleSlide },
  { id: "biz-data", name: "Revenue chart slide", presetId: "hd", tags: ["slides", "chart", "bar", "kpi", "data", "presentation"], palette: ["#f5f7fa", "#177a4c", "#0f2033"], build: dataSlide },
  { id: "biz-news", name: "Team newsletter", presetId: "a4", tags: ["newsletter", "internal", "company", "update"], palette: ["#fbf7f2", "#7a1f2b", "#2a1a1d"], build: newsletter },
  { id: "biz-agenda", name: "Meeting agenda", presetId: "a4", tags: ["agenda", "meeting", "table", "schedule"], palette: ["#ffffff", "#0f7f57", "#12352a"], build: agenda },
  { id: "biz-gantt", name: "Gantt timeline", presetId: "link", tags: ["gantt", "timeline", "plan", "project"], palette: ["#fbfaff", "#5b3df5", "#ff9ec7"], build: gantt },
  { id: "biz-org", name: "Org chart", presetId: "a4", tags: ["org chart", "team", "hierarchy", "people"], palette: ["#f3f7fa", "#1a6390", "#0e2a3a"], build: orgChart },
  { id: "biz-hire", name: "We're hiring post", presetId: "portrait", tags: ["hiring", "jobs", "recruiting", "careers"], palette: ["#fff4e8", "#c8381c", "#241a33"], build: hiring },
  { id: "biz-id", name: "Employee ID badge", presetId: "portrait", tags: ["badge", "id", "hr", "employee", "lanyard"], palette: ["#e4e9f0", "#14254a", "#ffb547"], build: employeeId },
  { id: "biz-invoice", name: "Studio invoice", presetId: "letter", tags: ["invoice", "billing", "totals", "freelance"], palette: ["#fdfcf9", "#9a4524", "#1d1d1b"], build: invoice },
  { id: "biz-proposal", name: "Project proposal cover", presetId: "a4", tags: ["proposal", "cover", "client", "pitch"], palette: ["#0f1424", "#d4af6a", "#f4efe3"], build: proposal },
  { id: "biz-case", name: "Case study one-pager", presetId: "a4", tags: ["case study", "results", "b2b", "one-pager"], palette: ["#fdf1ec", "#b83a26", "#12343b"], build: caseStudy },
  { id: "biz-paper", name: "White paper cover", presetId: "a4", tags: ["whitepaper", "research", "report", "cover"], palette: ["#f3efe2", "#5d6b2f", "#d98e48"], build: whitepaper },
  { id: "biz-press", name: "Press release", presetId: "letter", tags: ["press", "pr", "announcement", "media"], palette: ["#ffffff", "#c41e2f", "#141414"], build: pressRelease },
  { id: "biz-fold", name: "Tailor tri-fold brochure", presetId: "hd", tags: ["brochure", "tri-fold", "print", "fashion"], palette: ["#f5efe6", "#1c2a44", "#c19a6b"], build: trifold },
  { id: "biz-annual", name: "Annual report 2025", presetId: "a4", tags: ["annual", "report", "cover", "corporate"], palette: ["#1e1852", "#ffcc4d", "#ff6b9a"], build: annualReport },
  { id: "biz-cert", name: "Certificate of completion", presetId: "link", tags: ["certificate", "award", "course", "border"], palette: ["#fbf8f1", "#b8892f", "#2b211c"], build: certificate },
  { id: "biz-nametag", name: "Hello name tag", presetId: "link", tags: ["nametag", "hello", "event", "badge"], palette: ["#ffffff", "#c9302c", "#1d2b4f"], build: nameTag },
  { id: "biz-safety", name: "Site safety poster", presetId: "portrait", tags: ["safety", "warning", "poster", "warehouse"], palette: ["#151515", "#ffc61a", "#ffffff"], build: safetyPoster },
  { id: "biz-values", name: "Company values poster", presetId: "portrait", tags: ["values", "culture", "poster", "team"], palette: ["#3b0d2e", "#ff7aa8", "#ffd36e"], build: valuesPoster },
  { id: "biz-manual", name: "Training manual cover", presetId: "a4", tags: ["manual", "training", "guide", "playbook"], palette: ["#fff7ee", "#a84a00", "#1e3a5f"], build: trainingCover },
  { id: "biz-welcome", name: "Welcome aboard", presetId: "portrait", tags: ["onboarding", "welcome", "checklist", "hr"], palette: ["#f9e8e4", "#a63d61", "#3a1f2b"], build: onboarding },
  { id: "biz-road", name: "Quarterly roadmap", presetId: "link", tags: ["roadmap", "quarters", "plan", "product"], palette: ["#141c2f", "#9db2ff", "#3ddc97"], build: roadmap },
  { id: "biz-swot", name: "SWOT analysis", presetId: "sq", tags: ["swot", "strategy", "grid", "analysis"], palette: ["#f3f3f0", "#2f7d4f", "#2459c4"], build: swot },
  { id: "biz-minutes", name: "Meeting minutes", presetId: "a4", tags: ["minutes", "notes", "actions", "meeting"], palette: ["#ffffff", "#3f6b4f", "#1f2d24"], build: minutes },
  { id: "biz-holiday", name: "Company holiday card", presetId: "sq", tags: ["holiday", "card", "festive", "greetings"], palette: ["#14402f", "#e0b44c", "#c8323b"], build: holidayCard },
  { id: "biz-brand", name: "Brand guidelines cover", presetId: "a4", tags: ["brand", "guidelines", "swatches", "identity"], palette: ["#0f1220", "#4f7cff", "#a35cff"], build: brandBook },
];
