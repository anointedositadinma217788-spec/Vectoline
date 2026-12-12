// Print sizes (tasks/plan-2026-12-12-print-sizes.md): a canvas chosen in
// in / ft / cm prints at exactly that size.
// Run: node --import ./bench/loader.mjs bench/check-print-sizes.ts
import { readFileSync } from "node:fs";
import { installMeasure } from "./tpl/node-fonts.ts";
installMeasure();
const ps = await import("../src/canvas/printSize.ts");
const { PRESETS, presetById, presetPage, physicalPage, withPrint } = await import("../src/canvas/templates/presets.ts");
const { fitObjectsToPage } = await import("../src/canvas/fitToPage.ts");
const { useDoc } = await import("../src/store/doc.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : `  :: ${extra}`}`);
  if (!ok) failed++;
};
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;

// ------------------------------------------------------------ units
check("units: 5 ft = 60 in, 2.54 cm = 1 in", ps.toInches(5, "ft") === 60 && near(ps.toInches(2.54, "cm"), 1) && near(ps.fromInches(60, "ft"), 5));
check("format: trims to 2 decimals", ps.fmtNum(8.2677) === "8.27" && ps.fmtNum(5) === "5" && ps.fmtNum(0.5) === "0.5");

// ------------------------------------------------------------ canvas for a print size
const flex = ps.pageForPrint(5, 5, "ft");
check("5×5 ft flex: canvas capped at 4800 px, keeps the print record", flex.w === 4800 && flex.h === 4800 && flex.print.unit === "ft" && flex.print.w === 5, JSON.stringify(flex));
check("5×5 ft flex: physical size is 60 × 60 in", near(ps.physicalOf(flex).w, 60) && near(ps.physicalOf(flex).h, 60));
check("5×5 ft flex: drawn at a reduced scale, noted", ps.scaleNote(flex) === "1:1.2", String(ps.scaleNote(flex)));
const a4 = ps.pageForPrint(21, 29.7, "cm");
check("A4 by cm: true size at 96 px/in (794 × 1123)", a4.w === 794 && a4.h === 1123 && ps.scaleNote(a4) === null, JSON.stringify(a4));
const banner = ps.pageForPrint(10, 4, "ft");
check("10×4 ft banner: ratio kept (4800 × 1920)", banner.w === 4800 && banner.h === 1920, JSON.stringify(banner));
const card = ps.pageForPrint(3.5, 2, "in");
check("business card: 336 × 192 px", card.w === 336 && card.h === 192);
check("limits: tiny, huge and needle-thin sizes are refused", !!ps.printSizeError(0.5, 3, "in") && !!ps.printSizeError(120, 4, "ft") && !!ps.printSizeError(100, 2, "in") && ps.printSizeError(5, 5, "ft") === null);
check("limits: px canvas 72–4800", ps.pxSizeError(71, 500) !== null && ps.pxSizeError(4801, 500) !== null && ps.pxSizeError(1080, 1080) === null);

// ------------------------------------------------------------ physical size of any page
check("no print record: px / 96 (classic behaviour)", near(ps.physicalOf({ w: 960, h: 480 }).w, 10) && ps.physicalOf({ w: 960, h: 480 }).print === null);
check("stale print record (shape changed) is ignored", ps.validPrint({ w: 1000, h: 500, print: { w: 5, h: 5, unit: "ft" } }) === null);
check("garbage print record is ignored", ps.validPrint({ w: 100, h: 100, print: { w: "5", h: 5, unit: "yd" } as never }) === null);
check("old saved pages get their preset's print size", physicalPage({ w: 630, h: 891, presetId: "flyer" }).print?.unit === "cm" && near(physicalPage({ w: 630, h: 891, presetId: "flyer" }).w, 5.83));

// ------------------------------------------------------------ presets
const legacy: Record<string, [number, number]> = { a3: [1123, 1587], a4: [794, 1123], a5: [559, 794], letter: [816, 1056], flyer: [630, 891], bizcard: [336, 192], poster: [1587, 2245], sq: [1080, 1080], story: [1080, 1920] };
check("existing presets keep their pixel sizes (templates + AI keyed on them)", Object.entries(legacy).every(([id, [w, h]]) => presetById(id)?.w === w && presetById(id)?.h === h));
check("every preset canvas is within 72–4800 px", PRESETS.every((p) => ps.pxSizeError(p.w, p.h) === null), PRESETS.filter((p) => ps.pxSizeError(p.w, p.h)).map((p) => p.id).join());
check("every print / large preset carries a valid print size", PRESETS.filter((p) => p.group === "Print" || p.group === "Large").every((p) => ps.validPrint(p) !== null), PRESETS.filter((p) => (p.group === "Print" || p.group === "Large") && !ps.validPrint(p)).map((p) => p.id).join());
check("screen presets have no print size", PRESETS.filter((p) => p.group === "Social" || p.group === "Web").every((p) => !p.print));
check("flex & banners group: 5×5 ft, roll-up, 10×4 ft present", ["flex5x5", "rollup", "banner10x4", "flex2x3", "flex3x4"].every((id) => presetById(id)?.group === "Large"));
check("preset labels: in for paper, ft for flex, px for screens", ps.presetDim(presetById("a4")!) === "8.27 × 11.69 in" && ps.presetDim(presetById("flex5x5")!) === "5 × 5 ft" && ps.presetDim(presetById("sq")!) === "1080 × 1080 px", [ps.presetDim(presetById("a4")!), ps.presetDim(presetById("flex5x5")!)].join(" | "));
check("presetPage copies the print record", presetPage(presetById("flex5x5")!).print?.w === 5 && presetPage(presetById("sq")!).print === undefined);

// ------------------------------------------------------------ export sizes
const pa4 = ps.pdfPageSize(withPrint({ w: 794, h: 1123, presetId: "a4" }));
check("PDF: A4 page is 595 × 842 pt", near(pa4.pw, 595.28, 0.1) && near(pa4.ph, 841.89, 0.1), `${pa4.pw} × ${pa4.ph}`);
const pflex = ps.pdfPageSize(flex);
check("PDF: 5×5 ft flex page is 4320 pt (60 in), not the canvas size", near(pflex.pw, 4320) && pflex.reduceBy === 1, `${pflex.pw}`);
const huge = ps.pdfPageSize(ps.pageForPrint(40, 10, "ft"));
check("PDF: beyond 200 in, exported at 1:N within the PDF limit", huge.reduceBy === 3 && huge.pw <= 14400, JSON.stringify(huge));
check("PDF: screen pages unchanged (px × 0.75)", near(ps.pdfPageSize({ w: 1080, h: 1080 }).pw, 810));
check("dpi: 5×5 ft at 100 dpi = 6000 px wide", near(ps.scaleForDpi(flex, 100) * flex.w, 6000));
check("dpi: recommended 100 for flex, 150 posters, 300 paper", ps.recommendedDpi(60, 60) === 100 && ps.recommendedDpi(18, 24) === 150 && ps.recommendedDpi(8.27, 11.69) === 300);

// PNG pHYs + JPEG JFIF
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: number[]) => { const t = [...type].map((ch) => ch.charCodeAt(0)); const body = new Uint8Array([...t, ...data]); const len = data.length; const c = crc(body); return [len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body, c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255]; };
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]), ...chunk("IDAT", [1, 2, 3]), ...chunk("IEND", [])]);
const stamped = ps.withPngDpi(png, 100);
const at = 8 + 25; // after signature + IHDR
const dv = new DataView(stamped.buffer, stamped.byteOffset);
const phys = String.fromCharCode(...stamped.subarray(at + 4, at + 8));
const ppm = dv.getUint32(at + 8);
check("PNG: pHYs right after IHDR, 100 dpi = 3937 px/m, valid CRC", phys === "pHYs" && ppm === 3937 && stamped[at + 16] === 1 && dv.getUint32(at + 17) === crc(stamped.subarray(at + 4, at + 17)), `${phys} ${ppm}`);
check("PNG: re-stamping keeps a single pHYs", (() => { const twice = ps.withPngDpi(stamped, 300); return String.fromCharCode(...twice).split("pHYs").length === 2 && twice.length === stamped.length; })());
check("PNG: non-PNG bytes pass through untouched", ps.withPngDpi(new Uint8Array([1, 2, 3]), 100).length === 3);
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const j = ps.withJpegDpi(jpg, 150);
check("JPEG: JFIF density set to 150 dpi", j[13] === 1 && ((j[14] << 8) | j[15]) === 150 && ((j[16] << 8) | j[17]) === 150 && jpg[13] === 0);

// ------------------------------------------------------------ scale design to fit
const rect = { id: "r", kind: "rect", x: 0, y: 0, w: 794, h: 1123, rotation: 0, fill: "#000", stroke: "#000", strokeWidth: 2, opacity: 100, rx: 10 } as never;
const [fit] = fitObjectsToPage([rect], { w: 794, h: 1123 }, { w: 4800, h: 4800 }) as { x: number; y: number; w: number; h: number; strokeWidth: number }[];
const k = 4800 / 1123;
check("fit: A4 design scales uniformly and centres on a 5×5 ft page", near(fit.h, 4800, 0.5) && near(fit.w, 794 * k, 0.5) && near(fit.x, (4800 - 794 * k) / 2, 0.5) && near(fit.y, 0, 0.5), JSON.stringify(fit));
check("fit: strokes follow the drawing", near(fit.strokeWidth, 2 * k, 0.05), String(fit.strokeWidth));

// ------------------------------------------------------------ store + persistence
useDoc.getState().loadDoc({ w: 794, h: 1123, name: "A4", presetId: "a4", print: { w: 21, h: 29.7, unit: "cm" } }, []);
useDoc.getState().setPage({ w: 4800, h: 4800, name: "5 × 5 ft", presetId: "custom", print: { w: 5, h: 5, unit: "ft" } });
check("store: setPage takes a print size", useDoc.getState().page.print?.unit === "ft" && useDoc.getState().page.w === 4800);
useDoc.getState().setPage({ w: 1080, h: 1080, name: "1080×1080", presetId: "custom", print: undefined });
check("store: a px size clears the print record", !("print" in useDoc.getState().page));
useDoc.getState().setPage({ w: 1080, h: 1080, name: "1080×1080", presetId: "custom", print: { w: 3, h: 3, unit: "ft" } });
check("store: a print-only change is a real change (undoable)", useDoc.getState().page.print?.w === 3 && useDoc.getState().pastPage.length >= 3);
useDoc.getState().loadDoc(JSON.parse(JSON.stringify({ ...flex, name: "5 × 5 ft", presetId: "custom" })), []);
check("persist: a saved print page reloads with its print size", useDoc.getState().page.print?.unit === "ft" && ps.physicalOf(useDoc.getState().page).w === 60);

// ------------------------------------------------------------ sizes in a brief
const { sizeFromBrief, matchPreset } = await import("../src/ui/home/thumbs.ts");
const b1 = sizeFromBrief("I need a 5x5 ft flex for my shop");
check("brief: '5x5 ft flex' → a 5 × 5 ft page", b1?.print?.unit === "ft" && b1.print.w === 5 && b1.w === 4800 && b1.name === "5 × 5 ft", JSON.stringify(b1));
check("brief: '6 by 4 feet banner' → 6 × 4 ft landscape", (() => { const b = sizeFromBrief("make a 6 by 4 feet banner"); return b?.print?.w === 6 && b.print.h === 4 && b.w > b.h; })());
check("brief: '18 x 24 inch poster', '5ft x 3ft', '1080x1080px'", sizeFromBrief("an 18 x 24 inch poster")?.print?.unit === "in" && sizeFromBrief("5ft x 3ft")?.print?.w === 5 && sizeFromBrief("post 1080x1080px")?.w === 1080 && !sizeFromBrief("post 1080x1080px")?.print);
check("brief: no size, or nonsense size → null", sizeFromBrief("a flyer for my bakery, 50% off") === null && sizeFromBrief("2 x 3") === null && sizeFromBrief("500 x 2 ft") === null);
check("brief words: flex → Flex & banners, roll-up → roll-up, web banner stays 16:9", matchPreset("design a flex for my church") === "flex3x4" && matchPreset("roll-up banner for our stand") === "rollup" && matchPreset("a banner for my website") === "hd");
check("editor: a chosen print size is not swapped for a guessed preset", /chosenPrint/.test(readFileSync("src/ui/RightDock.tsx", "utf8")) && /sizeFromBrief\(text\)/.test(readFileSync("src/ui/RightDock.tsx", "utf8")));

// ------------------------------------------------------------ UI wiring
const src = (p: string) => readFileSync(p, "utf8");
check("editor: Canvas size… uses the size panel + Flex & banners", /<PageSizePanel/.test(src("src/ui/TopBar.tsx")) && /PRESET_GROUPS\.map/.test(src("src/ui/TopBar.tsx")) && /fitObjectsToPage/.test(src("src/ui/TopBar.tsx")));
check("home: + and Design type both offer a custom print size", (src("src/ui/home/PromptBox.tsx").match(/<PageSizePanel/g) ?? []).length === 2);
check("panel: no nested <form> (Home nests it in the prompt form)", !/<form/.test(src("src/ui/PageSizePanel.tsx")));
check("panel: inches first, then ft / cm / px", /const UNITS: SizeUnit\[\] = \["in", "ft", "cm", "px"\]/.test(src("src/ui/PageSizePanel.tsx")));
check("export: print pages choose dpi", /DPI_CHOICES\.map/.test(src("src/ui/ExportDialog.tsx")));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall print size checks passed");
process.exit(failed ? 1 : 0);
