// ============================================================================
// open.ts — one "Open file…" for every format (Universal File Engine router).
//
// Detect by content (detect.ts), then hand the file to its importer:
//   .vl / backup  → the existing project loaders (persist.ts)
//   PDF / .ai     → the PDF import dialog (pdf.js loads only then)
//   SVG           → a new project of editable vectors (svgImport.ts)
//   PNG/JPEG/WebP/GIF → a new project sized to the image
//   anything else → a clear message saying what to export instead
// Every file is untrusted: nothing here runs its content or sends it anywhere.
// ============================================================================

import type { ImageObj, VecObject } from "../canvas/types";
import { uid } from "../canvas/types";
import type { Page } from "../store/doc";
import { MAX_CANVAS_OBJECTS } from "../store/doc";
import { MAX_CANVAS_PX, MIN_CANVAS_PX } from "../canvas/printSize";
import { encodeForEmbed } from "../canvas/insertImage";
import { importAnyFile, openVLFile } from "../store/persist";
import { useLibrary } from "../store/library";
import { sniffFile } from "./detect";
import { usePdfImport } from "./importState";

export type OpenWhere = "home" | "editor";
export interface OpenResult { error: string | null; note: string | null }

const ok = (note: string | null = null): OpenResult => ({ error: null, note });
const fail = (error: string): OpenResult => ({ error, note: null });
// eslint-disable-next-line no-control-regex -- strips control characters from untrusted text
const titleOf = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 70) || "Imported image";

/** A page that holds `w`×`h` content (canvas limits 72–4800 px). */
function pageFor(w: number, h: number): { page: Page; k: number } {
  const k = Math.min(1, MAX_CANVAS_PX / Math.max(w, h));
  let pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
  const up = Math.max(1, MIN_CANVAS_PX / Math.min(pw, ph));
  pw = Math.min(MAX_CANVAS_PX, Math.round(pw * up));
  ph = Math.min(MAX_CANVAS_PX, Math.round(ph * up));
  return { page: { w: pw, h: ph, name: `${pw}×${ph}`, presetId: "custom" }, k: Math.min(pw / w, ph / h) };
}

/** The open design goes to the library first, or its edits would be lost. */
function stashIfEditing(where: OpenWhere): boolean {
  return where !== "editor" || useLibrary.getState().stashCanvas();
}

async function newProjectFromSvg(file: File, where: OpenWhere): Promise<OpenResult> {
  const { parseSVG, SVG_MAX_BYTES } = await import("../canvas/svgImport");
  if (file.size > SVG_MAX_BYTES) return fail("SVG too large (3 MB max)");
  const parsed = parseSVG(await file.text(), titleOf(file.name).slice(0, 32));
  if (!parsed || parsed.objects.length === 0) return newProjectFromRaster(file, where);
  const { page, k } = pageFor(parsed.w, parsed.h);
  if (k !== 1) return fail("this SVG is larger than the 4800 px canvas; add it to a design with the image tool instead");
  const ox = -page.w / 2 + (page.w - parsed.w) / 2, oy = -page.h / 2 + (page.h - parsed.h) / 2;
  const objects: VecObject[] = parsed.objects.slice(0, MAX_CANVAS_OBJECTS).map((o) => ({ ...o, x: o.x + ox, y: o.y + oy }));
  if (!stashIfEditing(where)) return fail("couldn't save the open design first — browser storage is full");
  if (!useLibrary.getState().importEntry(titleOf(file.name), page, objects)) return fail("couldn't add the project — the library or storage is full");
  const cut = parsed.objects.length > objects.length ? ` · ${parsed.objects.length - objects.length} over the object limit left out` : "";
  return ok(`opened ${objects.length} editable object${objects.length === 1 ? "" : "s"}${cut}`);
}

async function newProjectFromRaster(file: File, where: OpenWhere): Promise<OpenResult> {
  if (file.size > 40_000_000) return fail("image too large (40 MB max)");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode"));
      img.src = url;
    });
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return fail("that image couldn't be decoded");
    const { page } = pageFor(iw, ih);
    // embedded copy: at most 2400 px on the long side (documents stay light)
    const e = Math.min(1, 2400 / Math.max(iw, ih));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(iw * e));
    cv.height = Math.max(1, Math.round(ih * e));
    const ctx = cv.getContext("2d");
    if (!ctx) return fail("that image couldn't be decoded");
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const src = encodeForEmbed(cv, ctx);
    const nw = cv.width, nh = cv.height;
    cv.width = cv.height = 0;
    if (src.length > 8_000_000) return fail("image too large after decode — try a smaller file");
    const obj: ImageObj = {
      id: uid(), name: titleOf(file.name).slice(0, 32), kind: "image",
      x: -page.w / 2, y: -page.h / 2, w: page.w, h: page.h, rotation: 0,
      fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100,
      src, naturalW: nw, naturalH: nh,
    };
    if (!stashIfEditing(where)) return fail("couldn't save the open design first — browser storage is full");
    if (!useLibrary.getState().importEntry(titleOf(file.name), page, [obj])) return fail("couldn't add the project — the library or storage is full");
    return ok(null);
  } catch {
    return fail("that image couldn't be decoded");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Open any supported design file. PDFs open the import dialog (async UI);
 *  the rest land as a project right away. */
export async function openDesignFile(file: File, where: OpenWhere): Promise<OpenResult> {
  const det = await sniffFile(file);
  if (!det.supported) return fail(det.advice ?? `${det.label}s can't be opened`);
  switch (det.format) {
    case "vl":
      if (where === "home") return importAnyFile(file);
      // openVLFile reports its own errors (status line) and stashes first
      return (await openVLFile(file)) ? ok() : fail("");
    case "pdf":
    case "ai":
      usePdfImport.getState().open(file, det);
      return ok();
    case "svg":
      return newProjectFromSvg(file, where);
    default:
      return newProjectFromRaster(file, where);
  }
}

/** True for files the canvas drop should route to the PDF dialog. */
export const looksLikePdf = (f: File) => f.type === "application/pdf" || /\.(pdf|ai)$/i.test(f.name);
