// Rasterises the Vectorline V-to-line symbol (src/ui/brand/Logo.tsx) into the
// favicon + PWA icons in public/. Run: node scripts/build-brand-icons.mjs
import sharp from "sharp";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MARK_PATH = "M7.5 10 L20.5 38.5 L30.5 14.5 C33 8.6 38.6 8.6 40.6 14.2";
const STOPS = [["0", "#7955e7"], ["0.2", "#d853b1"], ["0.42", "#f35f67"], ["0.62", "#f99648"], ["0.8", "#f2c94c"], ["1", "#32b98b"]];
const out = (f) => fileURLToPath(new URL(`../public/${f}`, import.meta.url));

/** pad = fraction of the tile kept clear around the 48-unit mark */
function svg({ size, pad, bg, radius = 0, stroke = 5.2 }) {
  const inner = 48 / (1 - pad * 2);
  const off = (inner - 48) / 2;
  const grad = `<linearGradient id="g" x1="7.5" y1="0" x2="40.6" y2="0" gradientUnits="userSpaceOnUse">${STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  const tile = bg ? `<rect x="${-off}" y="${-off}" width="${inner}" height="${inner}" rx="${radius * inner}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-off} ${-off + 0.6} ${inner} ${inner}"><defs>${grad}</defs>${tile}<path d="${MARK_PATH}" fill="none" stroke="url(#g)" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

const png = (s, f) => sharp(Buffer.from(s)).png().toFile(out(f));

// favicon.svg: transparent, scales crisply in the tab
writeFileSync(out("favicon.svg"), svg({ size: 48, pad: 0.02 }));
await png(svg({ size: 32, pad: 0.04, stroke: 6 }), "favicon-32.png");
await png(svg({ size: 192, pad: 0.12, bg: "#ffffff", radius: 0.22 }), "favicon-192.png");
await png(svg({ size: 512, pad: 0.12, bg: "#ffffff", radius: 0.22 }), "icon-512.png");
await png(svg({ size: 180, pad: 0.14, bg: "#ffffff" }), "apple-touch-icon.png");
// maskable: full-bleed tile, mark inside the 80% safe zone
await png(svg({ size: 192, pad: 0.22, bg: "#ffffff" }), "icon-192-maskable.png");
console.log("brand icons written");
