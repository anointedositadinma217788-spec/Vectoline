// ============================================================================
// pdfjs.ts — the ONE place that knows about pdf.js (versioned adapter).
//
// pdf.js is loaded lazily (its own chunk + worker): opening an SVG or a .vl
// never downloads it. The interpreter (interpret.ts) reads pdf.js's operator
// list, which is an INTERNAL format: the op table comes from the library
// (OPS is public), the path sub-ops (DrawOPS) are not exported and are
// pinned here, checked against the version this adapter was written for.
// Upgrading pdfjs-dist = re-run bench/check-pdf.ts, then bump TESTED_MAJOR.
//
// Safety: documents are opened from bytes (never a URL), with XFA off and no
// scripting (pdf.js only runs PDF JavaScript in its viewer's sandbox, which
// we never load); fonts/cmaps/wasm come from our own origin (/pdfjs/…).
// ============================================================================

import type { PDFDocumentProxy } from "pdfjs-dist";

export type PdfJs = typeof import("pdfjs-dist");

/** pdfjs-dist major this adapter was written and benchmarked against. */
export const TESTED_MAJOR = 6;

/** Path sub-ops inside a constructPath buffer (pdf.js src/shared/util.js
 *  DrawOPS, not exported). Verified for 6.x by bench/check-pdf.ts. */
export const DRAW_OPS = { moveTo: 0, lineTo: 1, curveTo: 2, quadraticCurveTo: 3, closePath: 4 } as const;

/** Operator names the interpreter relies on (all must exist in OPS). */
export const REQUIRED_OPS = [
  "save", "restore", "transform", "constructPath", "clip", "eoClip", "fill", "eoFill", "stroke",
  "closeStroke", "fillStroke", "eoFillStroke", "closeFillStroke", "closeEOFillStroke", "endPath",
  "setLineWidth", "setLineCap", "setLineJoin", "setDash", "setGState", "setFillRGBColor",
  "setStrokeRGBColor", "setFillColorN", "setStrokeColorN", "setFillTransparent", "setStrokeTransparent",
  "beginText", "endText", "setFont", "setCharSpacing", "setWordSpacing", "setHScale", "setLeading",
  "setTextRenderingMode", "setTextRise", "moveText", "setLeadingMoveText", "setTextMatrix", "nextLine",
  "showText", "showSpacedText", "nextLineShowText", "nextLineSetSpacingShowText", "shadingFill",
  "paintImageXObject", "paintInlineImageXObject", "paintImageMaskXObject", "paintSolidColorImageMask",
  "paintFormXObjectBegin", "paintFormXObjectEnd", "beginGroup", "endGroup",
  "beginMarkedContent", "beginMarkedContentProps", "endMarkedContent",
] as const;

export type OpsTable = Record<string, number>;

/** Throws a readable error when the loaded pdf.js does not match the
 *  operator-list contract this engine was built on. */
export function checkAdapter(lib: { version?: string; OPS: OpsTable }): OpsTable {
  const major = Number(String(lib.version ?? "").split(".")[0]);
  if (major !== TESTED_MAJOR) {
    throw new Error(`PDF engine was built for pdf.js ${TESTED_MAJOR}.x, found ${lib.version ?? "unknown"}`);
  }
  const missing = REQUIRED_OPS.filter((k) => typeof lib.OPS[k] !== "number");
  if (missing.length) throw new Error(`pdf.js operator table changed (missing ${missing.join(", ")})`);
  return lib.OPS;
}

let lib: Promise<PdfJs> | null = null;

/** Load pdf.js + its worker once (browser). */
export function loadPdfJs(): Promise<PdfJs> {
  lib ??= (async () => {
    const [m, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    m.GlobalWorkerOptions.workerSrc = worker.default;
    checkAdapter(m as unknown as { version: string; OPS: OpsTable });
    return m;
  })();
  lib.catch(() => {
    lib = null; // a failed chunk load (offline) may be retried later
  });
  return lib;
}

/** Same-origin pdf.js data (copied there by the vite plugin in vite.config.ts). */
const assetBase = () => `${(import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}pdfjs/`;

export type PdfOpenCode = "password" | "bad-password" | "invalid" | "too-large" | "failed";
export class PdfOpenError extends Error {
  readonly code: PdfOpenCode;
  constructor(message: string, code: PdfOpenCode) {
    super(message);
    this.code = code;
  }
}

/** Hard cap on what we hand pdf.js (memory: the bytes are copied to the worker). */
export const PDF_MAX_BYTES = 200 * 1024 * 1024;
/** Largest single decoded image pdf.js may produce (pixels): 40 MP ≈ 160 MB RGBA. */
export const PDF_MAX_IMAGE_PIXELS = 40_000_000;

/** Open a PDF from bytes. Password-protected files need `password`; we never
 *  bypass encryption, the owner supplies it or the file stays closed. */
export async function openPdfDocument(data: Uint8Array, password?: string): Promise<{ lib: PdfJs; doc: PDFDocumentProxy }> {
  if (data.byteLength > PDF_MAX_BYTES) throw new PdfOpenError("This PDF is larger than 200 MB, too big to open in the browser.", "too-large");
  const m = await loadPdfJs();
  const base = assetBase();
  const task = m.getDocument({
    data,
    password,
    enableXfa: false,
    // keep the converted font bytes: their name table tells us the family
    fontExtraProperties: true,
    useSystemFonts: true,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    maxImageSize: PDF_MAX_IMAGE_PIXELS,
    stopAtErrors: false,
    disableAutoFetch: true,
  });
  try {
    return { lib: m, doc: await task.promise };
  } catch (e) {
    const err = e as { name?: string; code?: number; message?: string };
    if (err?.name === "PasswordException") {
      throw err.code === 2
        ? new PdfOpenError("That password isn't right.", "bad-password")
        : new PdfOpenError("This PDF is password-protected.", "password");
    }
    if (err?.name === "InvalidPDFException") throw new PdfOpenError("This file is damaged or isn't a real PDF.", "invalid");
    throw new PdfOpenError(`Couldn't read this PDF (${err?.message ?? "unknown error"}).`, "failed");
  }
}
