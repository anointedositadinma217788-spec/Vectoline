// Visual check of the kit v2 components: node --import ./bench/loader.mjs bench/tpl/kit-demo.ts <out.png>
import { writeFile } from "node:fs/promises";
import { buildMeasured, renderPng } from "./render.ts";
import { kit, ICONS, type IconName } from "../../src/canvas/templates/kit/index.ts";

const out = process.argv[2] ?? "kit-demo.png";
const W = 1080, H = 1700;

function demo(w: number, h: number) {
  const k = kit(w, h, "cream", "editorial");
  const { m, u, pal } = k;
  k.bg();
  k.eyebrow("Kit v2 components", m, m, { size: u * 2.4 });
  // icons grid
  const names = Object.keys(ICONS) as IconName[];
  names.forEach((n, i) => {
    const col = i % 8, row = Math.floor(i / 8);
    k.icon(n, m + col * u * 10.5, m + u * 6 + row * u * 10, u * 6, pal.ink);
  });
  let y = m + u * 38;
  k.stars(m, y, u * 4, "#f2a900", { rating: 4 });
  k.quoteMark(m + u * 40, y - u, u * 6, pal.accent);
  k.barcode(w - m - u * 22, y, u * 22, u * 6, pal.ink);
  y += u * 10;
  const c = k.chips(["Vegan", "Gluten-free", "Spicy", "Chef's pick", "New", "Seasonal", "Low sugar"], m, y, u * 60, { size: u * 2.6, stroke: pal.ink, strokeWidth: 1 });
  y += c.h + u * 6;
  // panel sized to content + centred block
  const t1 = k.head("A card that fits", m + u * 4, y + u * 3, { size: u * 6 });
  const t2 = k.body("The panel is drawn after measuring, then slipped behind its text.", m + u * 4, k.below(t1, u * 1.5), { size: u * 2.8, width: u * 50 });
  k.panel([t1, t2], u * 4, pal.surface, { shadow: { color: "#000000", dx: 0, dy: 8, blur: 24, opacity: 0.12 } });
  k.sticker(w - m - u * 12, y + u * 9, u * 11, "NEW\nIN", { size: u * 4.4, bg: pal.accent, color: "#ffffff" });
  y = k.below(t2, u * 12);
  k.roundTop(m, y, w - m * 2, u * 10, u * 3, pal.ink);
  k.text("roundTop() tab", m + u * 4, y + u * 3, { size: u * 3, font: k.pair.body, weight: 600, color: "#ffffff" });
  // a block centred vertically in the bottom band
  const band = k.rect(0, h - u * 26, w, u * 26, pal.accent2, { name: "band" });
  void band;
  const a = k.head("Centred block", 0, 0, { size: u * 6, width: w, align: "center" });
  const b = k.body("built at y = 0, then centerY() into the band", 0, k.below(a, u), { size: u * 2.8, width: w, align: "center", color: pal.ink });
  k.centerY([a, b], h - u * 26, h);
  return k.build();
}

const objs = await buildMeasured(demo, W, H);
await writeFile(out, await renderPng(objs, W, H, 700));
console.log(out);
