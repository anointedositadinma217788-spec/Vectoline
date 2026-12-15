// ============================================================================
// detect.ts — what is this file, really? (Universal File Engine, step 1)
//
// Content wins over the name: the first bytes (signatures, container
// structure) decide, the MIME type and extension only break ties or name a
// format we recognise but cannot open yet. Pure: works on a header slice, so
// it runs headless in bench/check-pdf.ts.
// ============================================================================

export type FileFormat =
  | "vl" // Vectorline JSON project / library backup
  | "svg"
  | "pdf"
  | "ai" // Illustrator file carrying a PDF-compatible stream
  | "png" | "jpeg" | "webp" | "gif"
  // recognised, not supported yet (a clear message instead of "could not open")
  | "ai-legacy" | "eps" | "psd" | "psb" | "ora" | "tiff" | "cdr"
  | "unknown";

export interface Detection {
  format: FileFormat;
  /** Human name for messages: "PDF document", "Photoshop file"… */
  label: string;
  /** Vectorline can open it today. */
  supported: boolean;
  /** For unsupported formats: what to do instead (shown to the person). */
  advice?: string;
}

/** How many leading bytes detect() wants (PDF allows junk before %PDF-). */
export const DETECT_BYTES = 4096;

const LABEL: Record<FileFormat, string> = {
  vl: "Vectorline project",
  svg: "SVG image",
  pdf: "PDF document",
  ai: "Illustrator file",
  png: "PNG image",
  jpeg: "JPEG image",
  webp: "WebP image",
  gif: "GIF image",
  "ai-legacy": "Illustrator file (no PDF data)",
  eps: "EPS file",
  psd: "Photoshop file",
  psb: "Photoshop large document",
  ora: "OpenRaster file",
  tiff: "TIFF image",
  cdr: "CorelDRAW file",
  unknown: "file",
};

const ADVICE: Partial<Record<FileFormat, string>> = {
  "ai-legacy":
    "This Illustrator file uses unsupported native data. Save it with PDF compatibility enabled or export it as SVG or PDF, then reopen it.",
  eps: "EPS isn't supported yet. Export it as PDF or SVG, then open that.",
  psd: "Photoshop files aren't supported yet. Export the design as PDF (or PNG for a flat image), then open that.",
  psb: "Photoshop large documents aren't supported. Export as PDF or PNG, then open that.",
  ora: "OpenRaster isn't supported yet. Export a PNG, then open that.",
  tiff: "TIFF isn't supported yet. Save it as PNG or JPEG, then open that.",
  cdr: "CorelDRAW files aren't supported. Export as PDF or SVG from CorelDRAW, then open that.",
  unknown: "Vectorline opens PDF, Illustrator (PDF-compatible), SVG, PNG, JPEG, WebP and .vl project files.",
};

const SUPPORTED = new Set<FileFormat>(["vl", "svg", "pdf", "ai", "png", "jpeg", "webp", "gif"]);

const ascii = (b: Uint8Array, from: number, to: number) => {
  let s = "";
  for (let i = from; i < Math.min(to, b.length); i++) s += String.fromCharCode(b[i]);
  return s;
};
const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

function result(format: FileFormat): Detection {
  return { format, label: LABEL[format], supported: SUPPORTED.has(format), ...(ADVICE[format] ? { advice: ADVICE[format] } : {}) };
}

/**
 * Identify a file from its first bytes (≥ DETECT_BYTES when available),
 * its name and MIME type. Never throws.
 */
export function detectFormat(head: Uint8Array, name = "", mime = ""): Detection {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  const b = head ?? new Uint8Array(0);

  // ---- binary signatures (unambiguous) ----
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return result("png");
  if (starts(b, [0xff, 0xd8, 0xff])) return result("jpeg");
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return result("webp");
  if (ascii(b, 0, 4) === "RIFF" && /^CDR/i.test(ascii(b, 8, 12))) return result("cdr");
  if (ascii(b, 0, 4) === "GIF8") return result("gif");
  if (ascii(b, 0, 4) === "8BPS") return result(b[4] === 0 && b[5] === 2 ? "psb" : "psd");
  if (starts(b, [0x49, 0x49, 0x2a, 0x00]) || starts(b, [0x4d, 0x4d, 0x00, 0x2a])) return result("tiff");
  if (starts(b, [0xc5, 0xd0, 0xd3, 0xc6])) return result("eps"); // DOS EPS binary header
  if (starts(b, [0x50, 0x4b, 0x03, 0x04])) {
    // ZIP: OpenRaster stores an uncompressed "mimetype" entry first
    if (ascii(b, 30, 38) === "mimetype" && ascii(b, 38, 54) === "image/openraster") return result("ora");
    if (ext === "cdr") return result("cdr");
    return result(ext === "ora" ? "ora" : "unknown");
  }

  // ---- PDF family: %PDF- may sit after a little junk (spec: first 1 KB) ----
  const text = ascii(b, 0, Math.min(b.length, DETECT_BYTES));
  const pdfAt = text.indexOf("%PDF-");
  if (pdfAt >= 0 && pdfAt < 1024) {
    // modern .ai files are PDFs with Illustrator private data: same engine,
    // but the label (and the import note) say what it is
    return result(ext === "ai" ? "ai" : "pdf");
  }
  if (text.startsWith("%!PS-Adobe")) {
    if (ext === "ai" || /Illustrator/.test(text)) return result("ai-legacy");
    return result("eps");
  }

  // ---- text formats ----
  const trimmed = text.replace(/^﻿/, "").replace(/^\xEF\xBB\xBF/, "").trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return result("vl");
  // SVG: an <svg root after an optional XML declaration, comments, doctype
  const body = trimmed.replace(/^<\?xml[\s\S]*?\?>/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[\s\S]*?>/i, "").trimStart();
  if (/^<svg[\s>]/i.test(body)) return result("svg");

  // ---- nothing in the bytes: the name is only good for a clear message ----
  const byExt: Record<string, FileFormat> = {
    psd: "psd", psb: "psb", eps: "eps", ora: "ora", tif: "tiff", tiff: "tiff", cdr: "cdr", ai: "ai-legacy",
  };
  if (byExt[ext]) return result(byExt[ext]);
  if (/^image\/svg/.test(mime) || ext === "svg") return result("unknown"); // claims SVG, isn't
  return result("unknown");
}

/** Read the header slice of a File (browser) for detectFormat. */
export async function sniffFile(file: File): Promise<Detection> {
  try {
    const head = new Uint8Array(await file.slice(0, DETECT_BYTES).arrayBuffer());
    return detectFormat(head, file.name, file.type);
  } catch {
    return result("unknown");
  }
}

/** `accept` for every file input that opens designs. */
export const OPEN_ACCEPT =
  ".vl,.json,application/json,.pdf,application/pdf,.ai,application/illustrator,.svg,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif";
