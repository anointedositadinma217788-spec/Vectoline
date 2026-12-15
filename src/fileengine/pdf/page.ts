// ============================================================================
// page.ts — one PDF page through pdf.js into an interpreted scene. Shared by
// the app (importPdf.ts) and the headless checks (bench/check-pdf.ts): no DOM.
// ============================================================================

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { interpret, type FontInfoLite, type Scene } from "./interpret";
import { fontInfoFrom } from "./fonts";
import { checkAdapter, type OpsTable } from "./pdfjs";
import { MAX_CANVAS_PX, MIN_CANVAS_PX, PX_PER_IN, type PrintSize } from "../../canvas/printSize";

/** pdf.js AnnotationMode.DISABLE: annotations (links, comments, form widgets)
 *  are counted and reported, not drawn into the design. */
export const ANNOTATIONS_OFF = 0;

export interface PageInfo {
  index: number; // 0-based
  /** PDF points (after /Rotate and UserUnit) */
  wPt: number;
  hPt: number;
  rotate: number;
  /** canvas size the page imports at (96 px/in, long side ≤ 4800) */
  w: number;
  h: number;
  /** viewport scale used: canvas px per PDF point */
  scale: number;
  /** physical size when it isn't 1:1 with the canvas or is a paper size */
  print: PrintSize;
}

/** Canvas size for a page: 96 px per inch, shrunk to fit the 4800 px cap. */
export function pageGeometry(page: PDFPageProxy, index: number): PageInfo {
  const vp1 = page.getViewport({ scale: 1 }); // includes /Rotate, CropBox, UserUnit
  const wPt = vp1.width, hPt = vp1.height;
  const base = PX_PER_IN / 72;
  const k = Math.min(1, MAX_CANVAS_PX / Math.max(wPt * base, hPt * base));
  let w = Math.round(wPt * base * k), h = Math.round(hPt * base * k);
  // tiny pages grow to the canvas minimum (labels, tickets)
  const up = Math.max(1, MIN_CANVAS_PX / Math.min(w, h));
  w = Math.min(MAX_CANVAS_PX, Math.round(w * up));
  h = Math.min(MAX_CANVAS_PX, Math.round(h * up));
  const scale = w / wPt;
  const inches = { w: Math.round((wPt / 72) * 1000) / 1000, h: Math.round((hPt / 72) * 1000) / 1000 };
  return { index, wPt, hPt, rotate: page.rotate, w, h, scale, print: { w: inches.w, h: inches.h, unit: "in" } };
}

type Lib = { version?: string; OPS: OpsTable };

/** Interpret page `index` (0-based). The operator list is the source of truth
 *  for drawing order; fonts and shadings resolve through pdf.js's object store. */
export async function interpretPage(
  lib: Lib, doc: PDFDocumentProxy, index: number, opts: { signal?: AbortSignal } = {}
): Promise<{ page: PDFPageProxy; info: PageInfo; scene: Scene; annotations: number }> {
  const ops = checkAdapter(lib);
  const page = await doc.getPage(index + 1);
  const info = pageGeometry(page, index);
  const viewport = page.getViewport({ scale: info.scale });
  if (opts.signal?.aborted) throw new DOMException("cancelled", "AbortError");
  const list = await page.getOperatorList({ annotationMode: ANNOTATIONS_OFF });
  if (opts.signal?.aborted) throw new DOMException("cancelled", "AbortError");
  let occ: { isVisible: (g: unknown) => boolean } | null = null;
  try {
    occ = (await doc.getOptionalContentConfig()) as unknown as { isVisible: (g: unknown) => boolean };
  } catch {
    occ = null;
  }
  const fonts = new Map<string, FontInfoLite | null>();
  const scene = interpret({
    fnArray: list.fnArray,
    argsArray: list.argsArray,
    ops,
    viewport: { transform: viewport.transform, width: info.w, height: info.h },
    font: (ref) => {
      if (!fonts.has(ref)) {
        let o: unknown = null;
        try {
          o = page.commonObjs.has(ref) ? page.commonObjs.get(ref) : page.objs.has(ref) ? page.objs.get(ref) : null;
        } catch {
          o = null;
        }
        fonts.set(ref, fontInfoFrom(o));
      }
      return fonts.get(ref) ?? null;
    },
    shading: (id) => {
      try {
        return page.objs.has(id) ? page.objs.get(id) : page.commonObjs.has(id) ? page.commonObjs.get(id) : null;
      } catch {
        return null;
      }
    },
    isVisible: occ ? (props) => {
      try {
        return occ!.isVisible(props);
      } catch {
        return true;
      }
    } : undefined,
  });
  let annotations = 0;
  try {
    annotations = (await page.getAnnotations({ intent: "display" })).filter((a: { subtype?: string }) => a.subtype !== "Link").length;
  } catch {
    annotations = 0;
  }
  return { page, info, scene, annotations };
}
