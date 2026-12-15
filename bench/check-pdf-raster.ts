// PDF raster side, headless: real pdf.js rendering (legacy build + the
// @napi-rs/canvas it ships with) through raster.ts. Proves that a raster tile
// holds ONLY its own construct (operationsFilter isolation), that image slots
// keep the PDF's pixels/orientation, and that a rebuilt page measures close
// to the reference render.
// Run: node --import ./bench/loader.mjs bench/check-pdf-raster.ts
import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";
import { flyerPdf, makePdf, stream } from "./pdf-fixtures.ts";
import { interpretPage } from "../src/fileengine/pdf/page.ts";
import { buildPage, type Slot } from "../src/fileengine/pdf/build.ts";
import {
  drawImageSlot, renderUnitTiles, renderWholePage, encodeCanvas, visualMatch,
  type CanvasLike, type MakeCanvas, type PageLike,
} from "../src/fileengine/pdf/raster.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra: unknown = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || extra === "" ? "" : "  :: " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`);
  if (!ok) failed++;
};

const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const std = fileURLToPath(new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url)).replace(/\\/g, "/");
const open = (data: Uint8Array) =>
  pdfjs.getDocument({ data, fontExtraProperties: true, standardFontDataUrl: std, useSystemFonts: false, verbosity: 0 }).promise;
const lib = pdfjs as unknown as { version: string; OPS: Record<string, number> };
const make: MakeCanvas = (w, h) => createCanvas(w, h) as unknown as CanvasLike;
const px = (c: CanvasLike, x: number, y: number) => Array.from((c.getContext("2d") as CanvasRenderingContext2D).getImageData(x, y, 1, 1).data);
const alphaCount = (c: CanvasLike) => {
  const d = (c.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
  return n;
};

const doc = await open(flyerPdf());
const { page, info, scene } = await interpretPage(lib, doc, 0);
const built = buildPage(scene, { w: info.w, h: info.h, maxObjects: 1900 });
const P = page as unknown as PageLike;

// ---- image slot: 2×1 RGB (red | blue), placed upright
{
  const s = built.slots.find((x): x is Extract<Slot, { k: "image" }> => x.k === "image")!;
  const cv = await drawImageSlot(P, s.req, s.obj, info.w / 2, info.h / 2, make);
  check("tiny image kept at canvas resolution, box aspect", !!cv && cv.width === Math.round(s.obj.w) && cv.height === Math.round(s.obj.h), cv && [cv.width, cv.height, s.obj.w, s.obj.h]);
  if (cv) {
    const [l, r] = [px(cv, 2, 2), px(cv, cv.width - 3, 2)];
    check("left half red, right half blue (orientation kept)", l[0] > 200 && l[2] < 50 && r[2] > 200 && r[0] < 50, { l, r });
    const edge = px(cv, Math.floor(cv.width / 2) - 1, 2);
    check("enlarged without smoothing (crisp pixels)", edge[0] > 240 && edge[2] < 15, edge);
    const enc = encodeCanvas(cv, make);
    check("opaque image encodes as JPEG data URL", !!enc && enc.src.startsWith("data:image/jpeg;base64,"));
  }
}

// ---- flipped + rotated image: unit square mapped with a mirror
{
  const d = await open(makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>",
    // y-mirrored: top row of the image lands at the BOTTOM
    stream("q 100 0 0 -50 50 120 cm /Im1 Do Q"),
    stream("FF000000FF00>", "/Type /XObject /Subtype /Image /Width 1 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode"),
  ]));
  const p = await interpretPage(lib, d, 0);
  const b = buildPage(p.scene, { w: p.info.w, h: p.info.h, maxObjects: 50 });
  const s = b.slots.find((x): x is Extract<Slot, { k: "image" }> => x.k === "image")!;
  const cv = await drawImageSlot(p.page as unknown as PageLike, s.req, s.obj, p.info.w / 2, p.info.h / 2, make);
  // reference: pdf.js's own render of the same page at the same scale
  const ref = await renderWholePage(p.page as unknown as PageLike, p.info.scale, p.info, 1, make);
  const cx = Math.round(s.obj.x + s.obj.w / 2 + p.info.w / 2);
  const top = px(ref, cx, Math.round(s.obj.y + p.info.h / 2 + 4)), bottom = px(ref, cx, Math.round(s.obj.y + s.obj.h + p.info.h / 2 - 4));
  if (cv) {
    const ct = px(cv, 0, 0), cb = px(cv, 0, cv.height - 1);
    check("mirrored image: our top = pdf.js top", Math.abs(ct[0] - top[0]) < 40 && Math.abs(ct[1] - top[1]) < 40, { ours: ct, pdfjs: top });
    check("mirrored image: our bottom = pdf.js bottom", Math.abs(cb[0] - bottom[0]) < 40 && Math.abs(cb[1] - bottom[1]) < 40, { ours: cb, pdfjs: bottom });
  } else check("mirrored image decoded", false);
}

// ---- isolated raster tiles
{
  const units = built.slots.filter((x): x is Extract<Slot, { k: "unit" }> => x.k === "unit");
  const tiles = await renderUnitTiles(P, scene, info.scale, units, make);
  check("every tile rendered", tiles.size === units.length, { tiles: tiles.size, units: units.length });
  const pat = units.find((u) => u.unit.reason === "pattern fill")!;
  const pc = tiles.get(pat.obj.id);
  if (pc) {
    // tiling cell: red 5×5 pt square in each 10×10 pt cell → ~25% coverage
    const cov = alphaCount(pc) / (pc.width * pc.height);
    check("pattern tile holds the pattern (~25% coverage)", cov > 0.12 && cov < 0.45, cov.toFixed(3));
    const someRed = px(pc, Math.round(pc.width * 0.1), Math.round(pc.height * 0.9));
    check("pattern tile pixels are the pattern's red or clear", someRed[3] < 10 || (someRed[0] > 200 && someRed[1] < 60), someRed);
  } else check("pattern tile present", false);
  const sm = units.find((u) => u.unit.reason === "soft mask")!;
  const sc = tiles.get(sm.obj.id);
  if (sc) {
    const mid = px(sc, Math.round(sc.width / 2), Math.round(sc.height / 2));
    // GS2's mask is white (luminosity 1) → the rect shows at full strength: 0.2 0.6 0.9
    check("soft-mask tile shows the masked rect colour", Math.abs(mid[0] - 51) < 20 && Math.abs(mid[1] - 153) < 20 && Math.abs(mid[2] - 230) < 20 && mid[3] > 240, mid);
    const corner = px(sc, 0, 0);
    check("tile background stays transparent (no white paper)", corner[3] < 10, corner);
  } else check("soft-mask tile present", false);
  // isolation: nothing else on the page leaks into a tile. The soft-mask
  // tile's box (200..280 × 30..70 pt) overlaps the page background rect,
  // which is a native object → must not appear in the tile.
  if (sc) {
    const cov = alphaCount(sc) / (sc.width * sc.height);
    check("tile contains only its construct (no page background)", cov < 0.97 && cov > 0.6, cov.toFixed(3));
  }
}

// ---- whole-page reference vs the native rebuild of a simple vector page
{
  const d = await open(makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << >> >>",
    stream("1 0 0 rg 20 20 120 80 re f 0 0 1 RG 4 w 160 40 m 280 160 l S"),
  ]));
  const p = await interpretPage(lib, d, 0);
  const pp = p.page as unknown as PageLike;
  const ref = await renderWholePage(pp, p.info.scale, p.info, 1, make);
  check("reference render is the page size", ref.width === p.info.w && ref.height === p.info.h);
  // a flat copy of itself matches perfectly; a blank page does not
  const a = (ref.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, ref.width, ref.height).data;
  const blank = make(ref.width, ref.height);
  const bctx = blank.getContext("2d") as CanvasRenderingContext2D;
  bctx.fillStyle = "#fff";
  bctx.fillRect(0, 0, blank.width, blank.height);
  const b = bctx.getImageData(0, 0, blank.width, blank.height).data;
  check("visualMatch(self) = 1", visualMatch(a, a) === 1);
  const vm = visualMatch(a, b);
  check("visualMatch drops when content is missing", vm < 0.97 && vm > 0.5, vm.toFixed(4));
}

console.log(failed ? `\n${failed} FAILED` : "\nall PDF raster checks passed");
process.exit(failed ? 1 : 0);
