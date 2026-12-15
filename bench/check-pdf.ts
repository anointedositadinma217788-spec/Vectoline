// PDF engine: real pdf.js (legacy Node build) on self-generated fixtures →
// interpreter → builder. Checks geometry in Vectorline world space (page
// centre = origin), editability (native kinds, text runs/spans/leading),
// fallbacks (raster units only where needed), safety caps and detection.
// Run: node --import ./bench/loader.mjs bench/check-pdf.ts
import { fileURLToPath } from "node:url";
import { flyerPdf, multiPagePdf, layersPdf, scanPdf, makePdf, stream } from "./pdf-fixtures.ts";
import { interpretPage } from "../src/fileengine/pdf/page.ts";
import { buildPage, evenOddToNonzero, type Slot } from "../src/fileengine/pdf/build.ts";
import { checkAdapter, DRAW_OPS } from "../src/fileengine/pdf/pdfjs.ts";
import { resolveFont, parseNameTable } from "../src/fileengine/pdf/fonts.ts";
import { detectFormat } from "../src/fileengine/detect.ts";
import type { EllipseObj, ImageObj, LineObj, PathObj, RectObj, TextObj, VecObject } from "../src/canvas/types.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra: unknown = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || extra === "" ? "" : "  :: " + (typeof extra === "string" ? extra : JSON.stringify(extra))}`);
  if (!ok) failed++;
};
const near = (a: number, b: number, tol = 0.6) => Math.abs(a - b) <= tol;

const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const std = fileURLToPath(new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url)).replace(/\\/g, "/");
const open = (data: Uint8Array) =>
  pdfjs.getDocument({ data, fontExtraProperties: true, standardFontDataUrl: std, useSystemFonts: false, enableXfa: false, verbosity: 0 }).promise;
const lib = pdfjs as unknown as { version: string; OPS: Record<string, number> };

// ---- adapter contract
check("adapter accepts the installed pdf.js", (() => { try { checkAdapter(lib); return true; } catch { return false; } })(), lib.version);
check("adapter rejects another major", (() => { try { checkAdapter({ version: "5.4.0", OPS: lib.OPS }); return false; } catch { return true; } })());
check("DrawOPS pinned values", DRAW_OPS.moveTo === 0 && DRAW_OPS.curveTo === 2 && DRAW_OPS.closePath === 4);

// ---- flyer: one page, every mapped construct
const doc = await open(flyerPdf());
const { info, scene } = await interpretPage(lib, doc, 0);
check("letter page → 816×1056 canvas (96 px/in)", info.w === 816 && info.h === 1056, info);
check("print size = 8.5 × 11 in", near(info.print.w, 8.5, 0.01) && near(info.print.h, 11, 0.01), info.print);
const built = buildPage(scene, { w: info.w, h: info.h, maxObjects: 1900 });
const objs = built.slots.map((s) => s.obj);
const W = (dx: number) => dx - 408, H = (dy: number) => dy - 528; // device → world
const D = (pt: number) => (pt * 4) / 3;

check("background rectangle became the page colour", built.pageFill !== null && /^#f2f2e[56]$/.test(built.pageFill), built.pageFill);
const red = objs.find((o) => o.kind === "rect" && o.fill === "#ff0000") as RectObj | undefined;
check("red rect is a native rect", !!red);
check("red rect geometry (PDF bottom-left → top-left world)", !!red && near(red.x, W(D(72))) && near(red.y, H(D(792 - 672))) && near(red.w, D(144)) && near(red.h, D(72)), red);
const curve = objs.find((o) => o.kind === "path" && o.stroke === "#0000ff") as PathObj | undefined;
check("dashed curve is an editable path with nodes", !!curve && Array.isArray(curve.nodes) && curve.nodes.length === 2 && /C/.test(curve.d), curve?.d);
check("stroke width scales to device (3 pt → 4 px)", !!curve && near(curve.strokeWidth, 4, 0.01), curve?.strokeWidth);
check("round cap + dash in stroke widths", !!curve && curve.strokeCap === "round" && JSON.stringify(curve.strokeDash) === "[2,1]", curve?.strokeDash);
const circ = objs.find((o) => o.kind === "ellipse" && o.fill === "#008000") as EllipseObj | undefined;
check("four-Bézier circle became a native ellipse", !!circ && near(circ.w, D(72), 1) && near(circ.h, D(72), 1), circ);
const line = objs.find((o) => o.kind === "line") as LineObj | undefined;
check("hairline is a native line", !!line && near(line.w, D(468)) && line.h === 0, line);

const texts = objs.filter((o): o is TextObj => o.kind === "text");
const title = texts.find((t) => t.text === "Big Sale");
check("title text is editable and named", !!title && title.name === "Big Sale", texts.map((t) => t.text));
check("title colour + size", !!title && /^#1a33[34][cd]$/.test(String(title.fill)) && near(title.fontSize, D(28), 0.2), title && { f: title.fill, s: title.fontSize });
check("Helvetica-Bold → Arimo 700 (metric-compatible)", !!title && title.fontFamily === "Arimo" && title.fontWeight === 700, title && [title.fontFamily, title.fontWeight]);
const firstBaseline = title ? title.y + title.fontSize * 0.85 : NaN;
check("title baseline lands on the PDF baseline", near(firstBaseline, H(D(792 - 720)), 0.6), { firstBaseline, want: H(D(72)) });
check("title left edge at x = 72 pt", !!title && near(title.x, W(D(72)), 0.6), title?.x);
const para = texts.find((t) => t.text.startsWith("First line"));
check("three lines merged into one paragraph", !!para && para.lines.length === 3 && para.text.split("\n").length === 3, para?.text);
check("paragraph keeps its 14/12 leading", !!para && near(para.lineHeight ?? 0, 14 / 12, 0.01), para?.lineHeight);
check("Times-Roman → Tinos", !!para && para.fontFamily === "Tinos", para?.fontFamily);
const price = texts.find((t) => t.text.startsWith("Price"));
check("colour change stays one line with a span", !!price && price.text === "Price: 49" && (price.spans ?? []).some((s) => s.fill === "#ff0000" && price.text.slice(s.start, s.end) === "49"), price && { t: price.text, s: price.spans });
const vert = texts.find((t) => t.text === "Vertical label");
check("rotated label keeps its rotation (-90°)", !!vert && near(vert.rotation, -90, 0.1), vert?.rotation);
if (vert) {
  // baseline start should sit at the PDF origin (560, 100) after rotation
  const th = (vert.rotation * Math.PI) / 180;
  const cx = vert.x + vert.w / 2, cy = vert.y + vert.h / 2;
  const lx = -vert.w / 2, ly = vert.fontSize * 0.85 - vert.h / 2;
  const px = cx + lx * Math.cos(th) - ly * Math.sin(th), py = cy + lx * Math.sin(th) + ly * Math.cos(th);
  check("rotated label anchored at its PDF baseline origin", near(px, W(D(560)), 0.8) && near(py, H(D(792 - 100)), 0.8), { px, py, want: [W(D(560)), H(D(692))] });
}
check("invisible OCR text is counted, not shown", scene.stats.invisibleText === 1 && !texts.some((t) => t.text.includes("hidden")));
const half = objs.find((o) => o.kind === "rect" && o.fill === "#00ff00");
check("ExtGState ca 0.5 → opacity 50", !!half && half.opacity === 50, half?.opacity);
const grad = objs.find((o) => typeof o.fill === "object" && o.fill !== null);
check("clip + sh became a gradient-filled shape", !!grad && grad.kind === "rect", grad?.kind);
const g = grad && typeof grad.fill === "object" ? grad.fill : null;
check("axial red → blue left-to-right = 90°", !!g && g.angle === 90 && g.stops[0].color === "#ff0000" && g.stops[g.stops.length - 1].color === "#0000ff", g);
check("gradient fits Vectorline's 5-stop limit", !!g && g.stops.length >= 2 && g.stops.length <= 5, g?.stops.length);
const donut = objs.find((o) => o.kind === "path" && o.fill === "#000000") as PathObj | undefined;
check("even-odd donut is one compound path", !!donut && (donut.d.match(/M/g) ?? []).length === 2, donut?.d);
{
  const subs = [
    { closed: true, nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }].map((p) => ({ ...p, h1: null, h2: null })) },
    { closed: true, nodes: [{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }].map((p) => ({ ...p, h1: null, h2: null })) },
  ];
  const out = evenOddToNonzero(subs);
  const area = (n: { x: number; y: number }[]) => n.reduce((a, p, i) => { const q = n[(i + 1) % n.length]; return a + p.x * q.y - q.x * p.y; }, 0);
  check("even-odd → nonzero rewinds the hole", Math.sign(area(out[0].nodes)) === -Math.sign(area(out[1].nodes)) && out[1].nodes.length === 4, out[1].nodes);
}
const frame = objs.find((o) => o.name === "Clip frame");
const clipped = objs.find((o) => o.clip && o.fill === "#800080");
check("circle clip → transparent frame + NestClip content", !!frame && !!clipped && clipped.clip?.frameId === frame.id && frame.fill === "transparent", { frame: frame?.kind, clipped: clipped?.clip });
check("frame comes before its content (z-order)", !!frame && !!clipped && objs.indexOf(frame) < objs.indexOf(clipped));
const imgSlot = built.slots.find((s): s is Extract<Slot, { k: "image" }> => s.k === "image");
check("image XObject → image slot with its placement", !!imgSlot && near(imgSlot.obj.w, D(100)) && near(imgSlot.obj.h, D(50)) && near(imgSlot.obj.x, W(D(72))) && near(imgSlot.obj.y, H(D(792 - 80))), imgSlot?.obj);
const formRect = objs.find((o) => o.kind === "rect" && o.fill === "#0000ff") as RectObj | undefined;
check("form XObject matrix applied", !!formRect && near(formRect.x, W(D(300))) && near(formRect.y, H(D(792 - 70))) && near(formRect.w, D(40)), formRect);
const units = built.slots.filter((s): s is Extract<Slot, { k: "unit" }> => s.k === "unit");
check("tiling pattern → isolated raster tile", units.some((u) => u.unit.reason === "pattern fill"), [...built.tileReasons]);
check("soft-masked content → isolated raster tile", units.some((u) => u.unit.reason === "soft mask"), [...built.tileReasons]);
check("mask content itself is never drawn", !objs.some((o) => o.kind === "rect" && o.fill === "#ffffff"));
check("tiles are named honestly", units.every((u) => /^Flattened: .*\(not editable\)$/.test(u.obj.name)));
const smaskTile = units.find((u) => u.unit.reason === "soft mask");
check("tile covers only its object", !!smaskTile && smaskTile.obj.w < 120 && smaskTile.obj.h < 70, smaskTile?.obj);
check("only two tiles on the page (no full-page raster)", units.length === 2, units.length);
check("paint ops recorded for the raster filter", scene.paintOps.size >= 15 && !!smaskTile && smaskTile.unit.ops.every((i) => scene.paintOps.has(i)));
check("z-order follows the PDF (red rect before title)", !!red && !!title && objs.indexOf(red) < objs.indexOf(title));
check("counts come from the parse", built.counts.textBlocks === texts.length && built.counts.images === 1 && built.counts.tiles === 2, built.counts);

// every object must pass the document validator (no quarantined autosaves)
{
  const { isValidObjectList } = await import("../src/store/persist.ts");
  const finished: VecObject[] = objs.map((o) => (o.kind === "image" ? { ...(o as ImageObj), src: "data:image/png;base64,iVBORw0KGgo=", naturalW: 2, naturalH: 1 } : o));
  check("imported objects pass the save validator", isValidObjectList(finished));
}

// ---- multi-page + rotation
{
  const d2 = await open(multiPagePdf());
  check("page count", d2.numPages === 2);
  const p1 = await interpretPage(lib, d2, 0);
  check("A5 → 560×793", p1.info.w === 560 && p1.info.h === 793, p1.info);
  const p2 = await interpretPage(lib, d2, 1);
  check("/Rotate 90 swaps the page", p2.info.w === Math.round(200 * 4 / 3) && p2.info.h === 400, p2.info);
  const b2 = buildPage(p2.scene, { w: p2.info.w, h: p2.info.h, maxObjects: 100 });
  const sq = b2.slots[0]?.obj as RectObj | undefined;
  // rotated 90° clockwise: PDF (0,0)-(30,20) → device top-left, 20×30 pt
  check("rotated page content lands rotated", !!sq && sq.kind === "rect" && near(sq.x, -p2.info.w / 2) && near(sq.y, -p2.info.h / 2) && near(sq.w, D(20)) && near(sq.h, D(30)), sq);
}

// ---- optional content
{
  const d3 = await open(layersPdf());
  const p = await interpretPage(lib, d3, 0);
  const b = buildPage(p.scene, { w: p.info.w, h: p.info.h, maxObjects: 100 });
  check("hidden layer content is skipped", p.scene.stats.hiddenByLayers === 1 && b.slots.length === 1 && b.slots[0].obj.fill === "#0000ff", b.slots.map((s) => s.obj.fill));
}

// ---- scanned page: one image, no text
{
  const d4 = await open(scanPdf());
  const p = await interpretPage(lib, d4, 0);
  check("scan page: no text, one image", p.scene.stats.textRuns === 0 && p.scene.stats.images === 1);
}

// ---- object budget: past it, the rest becomes ONE tile, never silently lost
{
  const many = Array.from({ length: 60 }, (_, i) => `${(i % 10) * 20} ${Math.floor(i / 10) * 20} 10 10 re f`).join("\n");
  const d5 = await open(makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << >> >>", stream(`0 0 1 rg\n${many}`),
  ]));
  const p = await interpretPage(lib, d5, 0);
  const b = buildPage(p.scene, { w: p.info.w, h: p.info.h, maxObjects: 20 });
  const tiles = b.slots.filter((s) => s.k === "unit");
  check("budget: 20 native objects + one tail tile", b.slots.filter((s) => s.k === "obj").length === 20 && tiles.length === 1 && b.tileReasons.get("object limit reached") === 1, { objs: b.slots.length, tiles: tiles.length });
}

// ---- fonts
{
  const r = (name: string, extra: object = {}) => resolveFont({ name, fallback: "sans-serif", bold: false, black: false, italic: false, fontMatrix: [0.001, 0, 0, 0.001, 0, 0], vertical: false, type3: false, ...extra });
  check("exact family + weight from the name", r("ABCDEF+Montserrat-SemiBold").key === "Montserrat" && r("Montserrat-SemiBold").weight === 600);
  check("camel-case family", r("PlayfairDisplay-BoldItalic").key === "Playfair Display" && r("PlayfairDisplay-BoldItalic").italic);
  check("width family kept (Roboto Condensed)", r("RobotoCondensed-Regular").key === "Roboto Condensed");
  check("Arial MT → Arimo (similar)", r("ArialMT").key === "Arimo" && r("ArialMT").match === "similar");
  check("Calibri → Carlito", r("Calibri-Bold").key === "Carlito" && r("Calibri-Bold").weight === 700);
  check("unknown serif → category fallback", r("ZqxFancyText", { fallback: "serif" }).match === "fallback" && r("ZqxFancyText", { fallback: "serif" }).key === "Tinos");
  check("empty name table is total", JSON.stringify(parseNameTable(new Uint8Array(4))) === "{}");
}

// ---- detection: content over extension
{
  const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  check("PDF by signature", detectFormat(enc("%PDF-1.7\n"), "x.bin").format === "pdf");
  check("PDF after junk", detectFormat(enc("\n\n  junk %PDF-1.4"), "x.pdf").format === "pdf");
  check(".ai with PDF data → ai (supported)", detectFormat(enc("%PDF-1.5 Illustrator"), "logo.ai").supported);
  check("legacy PostScript .ai → clear advice", detectFormat(enc("%!PS-Adobe-3.0"), "old.ai").format === "ai-legacy" && /PDF compatibility/.test(detectFormat(enc("%!PS-Adobe-3.0"), "old.ai").advice ?? ""));
  check("PSD recognised, not supported", detectFormat(enc("8BPS\x00\x01"), "a.psd").format === "psd" && !detectFormat(enc("8BPS\x00\x01"), "a.psd").supported);
  check("PNG renamed .pdf is still PNG", detectFormat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "fake.pdf").format === "png");
  check("SVG behind an XML declaration + comment", detectFormat(enc('<?xml version="1.0"?><!-- x --><svg xmlns="http://www.w3.org/2000/svg"/>'), "a.txt").format === "svg");
  check("project JSON", detectFormat(enc('  {"version":1}'), "a.vl").format === "vl");
  check("OpenRaster zip", detectFormat(enc("PK\x03\x04" + "\0".repeat(26) + "mimetypeimage/openraster"), "a.ora").format === "ora");
  check("garbage named .pdf → unknown", detectFormat(enc("hello"), "x.pdf").format === "unknown");
}

// ---- malformed input fails cleanly
{
  let threw = false;
  try {
    await open(Uint8Array.from("%PDF-1.7 garbage garbage", (c) => c.charCodeAt(0)));
  } catch {
    threw = true;
  }
  check("malformed PDF is rejected, not hung", threw);
}

console.log(failed ? `\n${failed} FAILED` : "\nall PDF engine checks passed");
process.exit(failed ? 1 : 0);
