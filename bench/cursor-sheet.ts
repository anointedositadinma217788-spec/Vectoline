// Contact sheet of the canvas cursor set (src/canvas/cursors.ts): every cursor
// rasterised at 3× on light and dark tiles, with its name. Also proves each
// SVG parses. Run: node --import ./bench/loader.mjs bench/cursor-sheet.ts
// → bench/renders/cursors.png
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CURSOR, guideCursor, resizeCursor } from "../src/canvas/cursors.ts";

const entries: [string, string][] = [
  ...Object.entries(CURSOR),
  ["resize 0°", resizeCursor(0)],
  ["resize 45°", resizeCursor(45)],
  ["resize 90°", resizeCursor(90)],
  ["resize 30° (rotated)", resizeCursor(30)],
  ["guide x", guideCursor("x")],
  ["guide y", guideCursor("y")],
];

const svgOf = (css: string) => {
  const m = /^url\("data:image\/svg\+xml,([^"]+)"\) (\d+) (\d+), /.exec(css);
  if (!m) throw new Error("bad cursor value: " + css.slice(0, 60));
  return { svg: decodeURIComponent(m[1]), x: +m[2], y: +m[3] };
};

const S = 3, TILE = 32 * S, PADX = 150, COLS = 4;
const rows = Math.ceil(entries.length / COLS);
const cellW = TILE * 2 + PADX + 20, cellH = TILE + 16;
const W = cellW * COLS, H = cellH * rows + 10;
const composites: sharp.OverlayOptions[] = [];
let labels = "";
let bad = 0;
for (let i = 0; i < entries.length; i++) {
  const [name, css] = entries[i];
  const { svg, x, y } = svgOf(css);
  if (x < 0 || y < 0 || x > 31 || y > 31) { console.log("FAIL hotspot", name, x, y); bad++; }
  let png: Buffer;
  try {
    png = await sharp(Buffer.from(svg), { density: 72 * S }).resize(TILE, TILE).png().toBuffer();
  } catch (e) {
    console.log("FAIL svg", name, String(e));
    bad++;
    continue;
  }
  const cx = (i % COLS) * cellW + 10, cy = Math.floor(i / COLS) * cellH + 10;
  composites.push({ input: png, left: cx, top: cy }, { input: png, left: cx + TILE, top: cy });
  // hotspot marker (red dot) on the light tile
  labels += `<circle cx="${cx + x * S}" cy="${cy + y * S}" r="2.5" fill="#ff0000"/>`;
  labels += `<text x="${cx + TILE * 2 + 8}" y="${cy + TILE / 2 + 5}" font-family="Segoe UI, Arial" font-size="14" fill="#222">${name}</text>`;
}
let tiles = "";
for (let i = 0; i < entries.length; i++) {
  const cx = (i % COLS) * cellW + 10, cy = Math.floor(i / COLS) * cellH + 10;
  tiles += `<rect x="${cx}" y="${cy}" width="${TILE}" height="${TILE}" fill="#f4f5f7"/><rect x="${cx + TILE}" y="${cy}" width="${TILE}" height="${TILE}" fill="#1d2130"/>`;
}
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${tiles}</svg>`);
const over = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${labels}</svg>`);
mkdirSync(new URL("./renders/", import.meta.url), { recursive: true });
const out = new URL("./renders/cursors.png", import.meta.url);
await sharp(bg).composite([...composites, { input: over, left: 0, top: 0 }]).png().toFile(fileURLToPath(out));
console.log(`${entries.length} cursors → bench/renders/cursors.png${bad ? `  (${bad} FAILED)` : ""}`);
process.exit(bad ? 1 : 0);
