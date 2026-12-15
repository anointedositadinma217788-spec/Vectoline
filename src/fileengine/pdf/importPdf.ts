// ============================================================================
// importPdf.ts — PDF → Vectorline projects (browser orchestrator).
//
//   openPdfSession  bytes → pdf.js document (+ password), page list
//   pageThumbnail   small preview for the page picker
//   importPdfPages  selected pages → { page, objects } + an honest report
//   addPdfProjects  the results → library projects (first one opens)
//
// Each selected page becomes its own project (the document model has one
// page per project). Everything is local: the bytes go to pdf.js's worker,
// fonts come from Vectorline's own catalogue, nothing is uploaded.
// The report only carries numbers counted while parsing/building, plus one
// MEASURED visual match (pixel comparison against pdf.js's own render).
// ============================================================================

import type { PDFDocumentProxy } from "pdfjs-dist";
import { uid, type ImageObj, type VecObject } from "../../canvas/types";
import type { Page } from "../../store/doc";
import { MAX_CANVAS_OBJECTS } from "../../store/doc";
import { printSizeError } from "../../canvas/printSize";
import { ensureFont } from "../../canvas/fontLoader";
import { objectsToRasterBlob } from "../../canvas/export";
import { useLibrary, importProjects } from "../../store/library";
import { openPdfDocument, type PdfJs } from "./pdfjs";
import { interpretPage, pageGeometry, type PageInfo } from "./page";
import { buildPage, type BuildCounts, type Slot } from "./build";
import { resolveFont, type FontResolution } from "./fonts";
import type { Scene, SceneStats } from "./interpret";
import {
  drawImageSlot, encodeCanvas, renderUnitTiles, renderWholePage, tileScale, visualMatch,
  type CanvasLike, type MakeCanvas, type PageLike,
} from "./raster";

const makeCanvas: MakeCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** Pages one import may create (each is a project). */
export const MAX_PDF_PAGES_PER_IMPORT = 50;
/** Pages listed in the picker. */
export const MAX_LISTED_PAGES = 500;
/** Fidelity is measured on pages up to this many canvas px. */
const FIDELITY_MAX_PX = 3_000_000;
/** More raster tiles than this on one page = the page is effectively art:
 *  imported flat, said so. */
const MAX_TILES_PER_PAGE = 300;

export interface PdfPageEntry {
  index: number;
  w: number;
  h: number;
  /** "Letter", "A4", or "8.5 × 11 in" */
  label: string;
}

export interface PdfSession {
  lib: PdfJs;
  doc: PDFDocumentProxy;
  name: string;
  pageCount: number;
  pages: PdfPageEntry[];
  /** first page has no text and is one big image (probably a scan) */
  looksScanned: boolean;
  close(): void;
}

const PAPER: [string, number, number][] = [
  ["Letter", 612, 792], ["Legal", 612, 1008], ["Tabloid", 792, 1224], ["A3", 842, 1191],
  ["A4", 595, 842], ["A5", 420, 595], ["A6", 298, 420], ["B5", 499, 709],
];
function paperLabel(wPt: number, hPt: number): string {
  for (const [n, a, b] of PAPER) {
    if (Math.abs(wPt - a) < 3 && Math.abs(hPt - b) < 3) return n;
    if (Math.abs(wPt - b) < 3 && Math.abs(hPt - a) < 3) return `${n} landscape`;
  }
  const r = (v: number) => Math.round((v / 72) * 100) / 100;
  return `${r(wPt)} × ${r(hPt)} in`;
}

/** Strip a file name to a project title (untrusted text: plain, short). */
export function pdfTitle(fileName: string): string {
  // eslint-disable-next-line no-control-regex -- strips control characters from untrusted text
  const base = fileName.replace(/\.(pdf|ai)$/i, "").replace(/[_]+/g, " ").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return base.slice(0, 70) || "Imported PDF";
}

/** Open a PDF for the page picker. Throws PdfOpenError (password, damaged…). */
export async function openPdfSession(data: Uint8Array, name: string, password?: string): Promise<PdfSession> {
  // pdf.js transfers the buffer to its worker: hand it a copy so a retry
  // (wrong password) can open the same bytes again
  const { lib, doc } = await openPdfDocument(data.slice(), password);
  const pageCount = doc.numPages;
  const pages: PdfPageEntry[] = [];
  for (let i = 0; i < Math.min(pageCount, MAX_LISTED_PAGES); i++) {
    const p = await doc.getPage(i + 1);
    const g = pageGeometry(p, i);
    pages.push({ index: i, w: g.w, h: g.h, label: paperLabel(g.wPt, g.hPt) });
  }
  let looksScanned = false;
  try {
    const first = await interpretPage(lib as never, doc, 0);
    const st = first.scene.stats;
    looksScanned = st.textRuns === 0 && st.images >= 1 && st.paths <= 2 && first.scene.items.some(
      (it) => it.t === "image" && (it.bbox.x1 - it.bbox.x0) * (it.bbox.y1 - it.bbox.y0) > 0.8 * first.info.w * first.info.h,
    );
  } catch {
    looksScanned = false;
  }
  return {
    lib, doc, name, pageCount, pages, looksScanned,
    close: () => {
      void doc.loadingTask.destroy();
    },
  };
}

/** Small page preview (data URL), rendered by pdf.js. */
export async function pageThumbnail(s: PdfSession, index: number, maxSide = 132): Promise<string> {
  const p = await s.doc.getPage(index + 1);
  const g = pageGeometry(p, index);
  const k = Math.min(1, maxSide / Math.max(g.w, g.h));
  const cv = await renderWholePage(p as unknown as PageLike, g.scale, g, k, makeCanvas);
  return cv.toDataURL("image/png");
}

export type ImportMode = "editable" | "flat";

export interface FontUse {
  /** what the PDF asked for */
  pdfName: string;
  /** what Vectorline draws it with */
  family: string;
  weight: number;
  italic: boolean;
  match: FontResolution["match"];
  uses: number;
}

export interface PageReport {
  index: number;
  title: string;
  mode: ImportMode;
  w: number;
  h: number;
  objects: number;
  counts: BuildCounts | null;
  stats: SceneStats | null;
  /** raster tiles by reason ("soft mask" → 2) */
  tiles: [string, number][];
  fonts: FontUse[];
  warnings: string[];
  annotations: number;
  failedImages: number;
  /** 0..1, measured against pdf.js's render; null when not measured */
  visualMatch: number | null;
}

export interface PdfImportResult {
  projects: { title: string; page: Page; objects: VecObject[] }[];
  reports: PageReport[];
}

export type ImportStage = "Reading objects" | "Resolving fonts" | "Rebuilding layers" | "Rendering images" | "Checking fidelity";
export interface ImportProgress { page: number; of: number; stage: ImportStage; pageIndex: number }

const abortErr = () => new DOMException("cancelled", "AbortError");
const pageOf = (info: PageInfo, fill: string | null): Page => {
  const p: Page = { w: info.w, h: info.h, name: "PDF page", presetId: "custom" };
  if (!printSizeError(info.print.w, info.print.h, info.print.unit)) p.print = info.print;
  if (fill && /^#[0-9a-f]{6}$/i.test(fill) && fill.toLowerCase() !== "#ffffff") p.fill = fill.toLowerCase();
  return p;
};

/** Load every catalogue font a page's text will use (so text boxes are
 *  measured with the real face), bounded: offline = fallback metrics. */
async function preloadFonts(scene: Scene, signal?: AbortSignal) {
  const want = new Map<string, number>();
  for (const it of scene.items) {
    if (it.t !== "text" || it.unit !== undefined) continue;
    const r = resolveFont(it.run.font);
    want.set(`${r.key}|${r.weight}`, r.weight);
  }
  const jobs = [...want].map(([k, w]) => ensureFont(k.slice(0, k.lastIndexOf("|")), w).catch(() => false));
  const timeout = new Promise<void>((res) => setTimeout(res, 8000));
  await Promise.race([Promise.all(jobs), timeout]);
  if (signal?.aborted) throw abortErr();
}

async function flatPage(page: PageLike, info: PageInfo, signal?: AbortSignal): Promise<VecObject[]> {
  const k = Math.min(2, tileScale(info.w, info.h));
  const cv = await renderWholePage(page, info.scale, info, k, makeCanvas, { signal });
  const enc = encodeCanvas(cv, makeCanvas);
  if (!enc) throw new Error("the page image is too large to embed");
  const obj: ImageObj = {
    id: uid(), name: "PDF page (flat image)", kind: "image",
    x: -info.w / 2, y: -info.h / 2, w: info.w, h: info.h, rotation: 0,
    fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100,
    src: enc.src, naturalW: enc.w, naturalH: enc.h,
  };
  return [obj];
}

async function measureMatch(page: PageLike, info: PageInfo, pg: Page, objects: VecObject[], signal?: AbortSignal): Promise<number | null> {
  if (info.w * info.h > FIDELITY_MAX_PX || typeof createImageBitmap !== "function") return null;
  const ref = await renderWholePage(page, info.scale, info, 1, makeCanvas, { signal });
  const ours = await objectsToRasterBlob(objects, pg, { format: "png", scale: 1 });
  const bmp = await createImageBitmap(ours.blob);
  const cv = makeCanvas(info.w, info.h) as HTMLCanvasElement;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, info.w, info.h);
  bmp.close();
  const a = (ref.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, info.w, info.h).data;
  const b = ctx.getImageData(0, 0, info.w, info.h).data;
  return Math.round(visualMatch(a, b) * 1000) / 1000;
}

/** Convert the chosen pages. Nothing is stored here: addPdfProjects does that. */
export async function importPdfPages(
  s: PdfSession, indices: number[], opts: { mode: ImportMode; signal?: AbortSignal; onProgress?: (p: ImportProgress) => void; measure?: boolean },
): Promise<PdfImportResult> {
  const out: PdfImportResult = { projects: [], reports: [] };
  const list = indices.slice(0, MAX_PDF_PAGES_PER_IMPORT);
  const base = pdfTitle(s.name);
  for (let n = 0; n < list.length; n++) {
    const index = list[n];
    const step = (stage: ImportStage) => {
      if (opts.signal?.aborted) throw abortErr();
      opts.onProgress?.({ page: n + 1, of: list.length, stage, pageIndex: index });
    };
    const title = s.pageCount > 1 ? `${base} · p${index + 1}` : base;
    step("Reading objects");
    const { page, info, scene, annotations } = await interpretPage(s.lib as never, s.doc, index, { signal: opts.signal });
    const P = page as unknown as PageLike;
    const report: PageReport = {
      index, title, mode: opts.mode, w: info.w, h: info.h, objects: 0, counts: null, stats: scene.stats,
      tiles: [], fonts: [], warnings: [], annotations, failedImages: 0, visualMatch: null,
    };
    if (annotations > 0) report.warnings.push(`${annotations} annotation${annotations === 1 ? "" : "s"} (comments, form fields, stamps) not imported`);
    if (scene.stats.hiddenByLayers > 0) report.warnings.push(`${scene.stats.hiddenByLayers} item${scene.stats.hiddenByLayers === 1 ? "" : "s"} on hidden layers left out`);
    if (scene.stats.invisibleText > 0) report.warnings.push("invisible text (an OCR layer) was not placed on the canvas");
    if (scene.truncated) report.warnings.push("the page has more drawing operations than the importer reads; the rest is missing");

    let objects: VecObject[];
    let pageFill: string | null = null;
    let mode = opts.mode;
    if (mode === "editable" && scene.units.size > MAX_TILES_PER_PAGE) {
      mode = "flat";
      report.warnings.push("this page is mostly effects the editor can't rebuild; imported as one flat image");
    }
    if (mode === "flat") {
      step("Rendering images");
      objects = await flatPage(P, info, opts.signal);
      report.tiles = [["flat page", 1]];
    } else {
      step("Resolving fonts");
      await preloadFonts(scene, opts.signal);
      step("Rebuilding layers");
      const built = buildPage(scene, { w: info.w, h: info.h, maxObjects: MAX_CANVAS_OBJECTS - 40 - scene.units.size });
      pageFill = built.pageFill;
      if (built.slots.length > MAX_CANVAS_OBJECTS) {
        report.warnings.push("this page has more objects than one design can hold; imported as one flat image");
        step("Rendering images");
        objects = await flatPage(P, info, opts.signal);
        mode = "flat";
        report.tiles = [["flat page", 1]];
      } else {
        step("Rendering images");
        const ox = info.w / 2, oy = info.h / 2;
        const units = built.slots.filter((x): x is Extract<Slot, { k: "unit" }> => x.k === "unit");
        let tiles = new Map<string, CanvasLike>();
        try {
          tiles = await renderUnitTiles(P, scene, info.scale, units, makeCanvas, opts.signal);
        } catch (e) {
          if ((e as Error)?.name === "AbortError") throw e;
          report.warnings.push("some flattened areas couldn't be rendered and are missing");
        }
        objects = [];
        for (const sl of built.slots) {
          if (opts.signal?.aborted) throw abortErr();
          if (sl.k === "obj") {
            objects.push(sl.obj);
            continue;
          }
          let cv: CanvasLike | null = null;
          try {
            cv = sl.k === "image" ? await drawImageSlot(P, sl.req, sl.obj, ox, oy, makeCanvas) : tiles.get(sl.obj.id) ?? null;
          } catch {
            cv = null;
          }
          const enc = cv ? encodeCanvas(cv, makeCanvas) : null;
          if (!enc) {
            report.failedImages++;
            continue;
          }
          objects.push({ ...sl.obj, src: enc.src, naturalW: enc.w, naturalH: enc.h });
        }
        if (report.failedImages) report.warnings.push(`${report.failedImages} image${report.failedImages === 1 ? "" : "s"} couldn't be decoded and ${report.failedImages === 1 ? "is" : "are"} missing`);
        report.counts = built.counts;
        report.tiles = [...built.tileReasons];
        report.fonts = [...built.fonts.values()].map((f) => ({
          pdfName: f.source, family: f.key, weight: f.weight, italic: f.italic, match: f.match, uses: f.uses,
        }));
        report.warnings.push(...built.warnings);
      }
    }
    report.mode = mode;
    const pg = pageOf(info, pageFill);
    report.objects = objects.length;
    if (opts.measure !== false) {
      step("Checking fidelity");
      try {
        report.visualMatch = await measureMatch(P, info, pg, objects, opts.signal);
      } catch (e) {
        if ((e as Error)?.name === "AbortError") throw e;
        report.visualMatch = null;
      }
    }
    out.projects.push({ title, page: pg, objects });
    out.reports.push(report);
    page.cleanup();
  }
  return out;
}

/** Store the converted pages as projects; opens the first. Returns how many
 *  landed (storage can fill up part-way). */
export function addPdfProjects(r: PdfImportResult): number {
  if (!r.projects.length) return 0;
  if (r.projects.length === 1) {
    const p = r.projects[0];
    return useLibrary.getState().importEntry(p.title, p.page, p.objects) ? 1 : 0;
  }
  const before = new Set(useLibrary.getState().entries.map((e) => e.id));
  const added = importProjects(r.projects);
  // importProjects appends in order: the first new entry is the first page
  const first = useLibrary.getState().entries.find((e) => !before.has(e.id));
  if (first) useLibrary.getState().openEntry(first.id);
  return added;
}
