// deliver.ts — getting a finished file to the person (tasks/plan-2026-10-22-mobile.md,
// Phase 4): the raster pixel cap phones need, the Web Share path (on iOS the
// only way a PNG reaches Photos), the plain download everywhere else, and a
// cancel signal the Export dialog uses so a cancelled export never lands.

/** iOS Safari refuses canvases above 16,777,216 px (4096²); stay under it. */
export const MAX_RASTER_AREA = 16_000_000;

/**
 * The scale a raster export can actually use: the requested one, reduced so
 * w·s × h·s stays under maxArea. Never above the request, never 0.
 */
export function fitRasterScale(w: number, h: number, scale: number, maxArea = MAX_RASTER_AREA): number {
  const area = Math.max(1, w) * Math.max(1, h);
  if (area * scale * scale <= maxArea) return scale;
  const s = Math.sqrt(maxArea / area);
  return Math.max(0.05, Math.floor(s * 1000) / 1000);
}

export type DeliveryOutcome = "shared" | "downloaded" | "cancelled" | "needs-tap";

/** Which path a file takes. Pure, so the decision table is testable. */
export function deliveryPath(opts: { coarse: boolean; canShareFiles: boolean }): "share" | "download" {
  return opts.coarse && opts.canShareFiles ? "share" : "download";
}


/** A file whose share needed a fresh tap (the export outlived the gesture). */
let pending: { blob: Blob; name: string } | null = null;
export function takePendingDelivery(): { blob: Blob; name: string } | null {
  const p = pending;
  pending = null;
  return p;
}
export function hasPendingDelivery(): boolean {
  return pending !== null;
}

function isCoarse(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

function canShareFile(file: File): boolean {
  try {
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    return typeof nav.share === "function" && typeof nav.canShare === "function" && nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** `<a download>`; the object URL lives long enough for iOS's download prompt. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  // Firefox/Safari require the anchor in the DOM for the click to land
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Hand a finished file over: the share sheet on touch devices that can share
 * files (Save Image / Save to Files / send), a download otherwise.
 * "needs-tap" = the browser wanted a fresh user gesture for the share sheet
 * (long exports outlive the tap): the file waits in takePendingDelivery().
 */
export interface DeliverOptions {
  /** force the share decision (tests); default: touch devices share */
  share?: boolean;
  /** aborted = the caller gave up (Export → Cancel): the file is dropped */
  signal?: AbortSignal | null;
  /** when the share sheet wants a fresh tap: park the file for a "Save / Share"
   *  button ("pending", Export dialog only) or fall back to a download (default) */
  onNeedsTap?: "pending" | "download";
}

export async function deliverFile(blob: Blob, filename: string, opts?: DeliverOptions): Promise<DeliveryOutcome> {
  if (opts?.signal?.aborted) return "cancelled";
  const type = blob.type || "application/octet-stream";
  const file = typeof File === "function" ? new File([blob], filename, { type }) : null;
  const path = deliveryPath({ coarse: opts?.share ?? isCoarse(), canShareFiles: !!file && canShareFile(file) });
  if (path === "share" && file) {
    try {
      await navigator.share({ files: [file], title: filename });
      return "shared";
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "AbortError") return "cancelled"; // the person closed the sheet
      if (name === "NotAllowedError" && opts?.onNeedsTap === "pending") {
        pending = { blob, name: filename };
        return "needs-tap";
      }
      // any other share failure: fall through to a download
    }
  }
  if (opts?.signal?.aborted) return "cancelled";
  downloadBlob(blob, filename);
  return "downloaded";
}

/** True when the file actually reached the person (share or download). */
export const delivered = (o: DeliveryOutcome) => o === "shared" || o === "downloaded";

/** Desktop browsers allow far larger canvases (Chrome ~268M px, Firefox ~124M). */
export const DESKTOP_RASTER_AREA = 100_000_000;

/** The canvas area this device can encode: iPhone/iPad and touch devices get
 *  the iOS limit, desktops the generous one. */
export function rasterAreaLimit(): number {
  if (typeof navigator === "undefined") return DESKTOP_RASTER_AREA;
  const ua = navigator.userAgent || "";
  // iPadOS reports a Mac user agent: touch points tell them apart
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  return ios || isCoarse() ? MAX_RASTER_AREA : DESKTOP_RASTER_AREA;
}
