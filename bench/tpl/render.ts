// Offline template renderer (no dev server, no browser): build → real font
// metrics → text as outlines → photos inlined → PNG via sharp. Used to look
// at every template as a contact sheet while remodelling them.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { objectsToSVG } from "../../src/canvas/export.ts";
import { outlineTextsForExport } from "../../src/canvas/outline.ts";
import type { VecObject } from "../../src/canvas/types.ts";
import { facesOf, installMeasure, preloadFaces, unmeasured } from "./node-fonts.ts";

installMeasure();

const ROOT = join(import.meta.dirname, "..", "..");
const IMG_CACHE = join(ROOT, "node_modules", ".cache", "vl-photos");

/** Build twice: once to learn the faces, then with real metrics. */
export async function buildMeasured(build: (w: number, h: number) => VecObject[], w: number, h: number): Promise<VecObject[]> {
  const first = build(w, h);
  const miss = await preloadFaces(facesOf(first));
  if (miss.length) console.warn("missing faces:", miss.join(", "));
  unmeasured.clear();
  return build(w, h);
}

async function photoDataUrl(src: string, px: number): Promise<string | null> {
  const u = new URL(src);
  u.searchParams.set("w", String(px));
  u.searchParams.set("q", "72");
  u.searchParams.set("fm", "jpg");
  u.searchParams.delete("auto");
  const file = join(IMG_CACHE, `${u.pathname.replace(/\W/g, "")}-${px}.jpg`);
  try {
    let buf: Buffer;
    if (existsSync(file)) buf = await readFile(file);
    else {
      const r = await fetch(u.href);
      if (!r.ok) return null;
      buf = Buffer.from(await r.arrayBuffer());
      await mkdir(IMG_CACHE, { recursive: true });
      await writeFile(file, buf);
    }
    return `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Render objects (already measured) to a PNG `outW` px wide. */
export async function renderPng(objects: VecObject[], w: number, h: number, outW: number): Promise<Buffer> {
  const outlined = await outlineTextsForExport(objects);
  const scale = outW / w;
  const imgs = await Promise.all(
    outlined.map(async (o) => {
      if (o.kind !== "image") return o;
      const px = Math.min(1600, Math.max(200, Math.round(o.w * scale * 1.5 / 100) * 100));
      const data = await photoDataUrl(o.src, px);
      return data ? { ...o, src: data } : o;
    }),
  );
  const svg = objectsToSVG(imgs, { w, h });
  return sharp(Buffer.from(svg), { density: 72 * scale, limitInputPixels: false }).resize(outW).png().toBuffer();
}

/** Grid of labelled thumbnails. */
export async function contactSheet(tiles: { png: Buffer; label: string }[], cols: number, tileW: number, out: string): Promise<void> {
  const metas = await Promise.all(tiles.map((t) => sharp(t.png).metadata()));
  const rows = Math.ceil(tiles.length / cols);
  const labelH = 26, gap = 16;
  const rowH: number[] = [];
  for (let r = 0; r < rows; r++) {
    rowH.push(Math.max(...metas.slice(r * cols, r * cols + cols).map((m) => m.height ?? 0)) + labelH);
  }
  const W = cols * (tileW + gap) + gap, H = rowH.reduce((a, b) => a + b + gap, gap);
  const comps: sharp.OverlayOptions[] = [];
  let y = gap;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (i >= tiles.length) break;
      const x = gap + c * (tileW + gap);
      comps.push({ input: tiles[i].png, left: x, top: y });
      const esc = tiles[i].label.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      comps.push({
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="${labelH}"><text x="0" y="17" font-family="Arial" font-size="13" fill="#333">${esc}</text></svg>`),
        left: x, top: y + (metas[i].height ?? 0) + 4,
      });
    }
    y += rowH[r] + gap;
  }
  await sharp({ create: { width: W, height: H, channels: 3, background: "#e9e9e6" } }).composite(comps).png().toFile(out);
}
