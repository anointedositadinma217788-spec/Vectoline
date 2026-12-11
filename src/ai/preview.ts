import { objectsToSVG } from "../canvas/export";
import { inlineRemoteImages } from "../canvas/inlineImages";
import { embedFonts } from "../canvas/embedFonts";
import { useDoc } from "../store/doc";

export interface CanvasPreview {
  mimeType: "image/jpeg";
  data: string;
}

const MAX_BYTES = 1_000_000;
// FREE-TIER BUDGET: a 1536px JPEG costs thousands of image tokens on the same
// 8,000 TPM free budget, so keep previews small — the model only needs to see
// layout, spacing, and legibility, and sight.js already carries the inventory.
const MAX_EDGE = 896;
const MAX_BASE64_CHARS = Math.floor(MAX_BYTES / 3) * 4;

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("could not encode canvas preview")),
      "image/jpeg",
      quality,
    );
  });
}

function blobBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return reject(new Error("could not encode canvas preview"));
      const comma = reader.result.indexOf(",");
      resolve(comma >= 0 ? reader.result.slice(comma + 1) : "");
    };
    reader.onerror = () => reject(new Error("could not encode canvas preview"));
    reader.readAsDataURL(blob);
  });
}

/** One numbered tag: object.i at its box (page-centred world coords). */
export interface PreviewMark { i: number; x: number; y: number; w: number; h: number; role?: string }

/**
 * Set-of-marks: draw "#i" tags so the vision model can point at what it sees
 * and act on it with a valid ref. Tags sit at each box's top-left, skip
 * backdrops and specks, nudge down to avoid colliding with earlier tags, and
 * cap at 40 so they never bury the design.
 */
function drawMarks(ctx: CanvasRenderingContext2D, marks: PreviewMark[], page: { w: number; h: number }, scale: number) {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const font = Math.max(11, Math.round(12 * Math.min(1.4, Math.max(0.9, ctx.canvas.width / 700))));
  ctx.font = `700 ${font}px sans-serif`;
  ctx.textBaseline = "top";
  let drawn = 0;
  for (const m of marks) {
    if (drawn >= 40) break;
    if (m.role === "bg") continue;
    const bw = m.w * scale;
    const bh = m.h * scale;
    if (bw < 6 && bh < 6) continue;
    const label = `#${m.i}`;
    const tw = ctx.measureText(label).width + 6;
    const th = font + 4;
    let x = Math.max(0, Math.min(ctx.canvas.width - tw, (m.x + page.w / 2) * scale));
    let y = Math.max(0, Math.min(ctx.canvas.height - th, (m.y + page.h / 2) * scale));
    for (let guard = 0; guard < 6 && placed.some((p) => x < p.x + p.w && x + tw > p.x && y < p.y + p.h && y + th > p.y); guard++) {
      y = Math.min(ctx.canvas.height - th, y + th);
    }
    placed.push({ x, y, w: tw, h: th });
    ctx.fillStyle = "rgba(229, 9, 127, 0.92)"; // magenta: rare in designs, reads on light and dark
    ctx.fillRect(x, y, tw, th);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + 3, y + 2);
    drawn++;
  }
}

export interface PreviewView {
  marks?: PreviewMark[];
  crop?: { x: number; y: number; w: number; h: number };
  maxEdge?: number;
}

/** Render only the current page and return a compact JPEG suitable for vision APIs.
 *  With marks, numbered object tags are drawn over the design (set-of-marks). */
export async function captureCanvasPreview(opts: PreviewView = {}): Promise<CanvasPreview> {
  const [shot] = await captureCanvasPreviews([opts]);
  return shot as CanvasPreview;
}

/** Several views (full page + a close-up crop) from ONE render of the page:
 *  the SVG is inlined, font-embedded and decoded once instead of per view.
 *  The first view must succeed (its error propagates); a later view that
 *  can't be encoded comes back undefined. */
export async function captureCanvasPreviews(views: PreviewView[], signal?: AbortSignal): Promise<(CanvasPreview | undefined)[]> {
  const stopped = () => {
    if (signal?.aborted) throw new Error("stopped");
  };
  const { objects: live, page } = useDoc.getState();
  const objects = await inlineRemoteImages(live); // stock photos must show in the preview
  stopped();
  // the model must see the real fonts (an <img> SVG falls back otherwise)
  const svgBlob = new Blob([await embedFonts(objectsToSVG(objects, page), objects)], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    stopped();
    const out: (CanvasPreview | undefined)[] = [];
    for (let v = 0; v < views.length; v++) {
      try {
        out.push(await encodeView(image, page, views[v]));
      } catch (e) {
        if (v === 0) throw e;
        out.push(undefined);
      }
      stopped();
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encodeView(image: HTMLImageElement, page: { w: number; h: number }, opts: PreviewView): Promise<CanvasPreview> {
  // crop (world coords) → source rect in SVG pixels (the SVG is page-sized)
  const pxPerUnit = image.naturalWidth / page.w;
  const src = opts.crop
    ? {
        x: Math.max(0, (opts.crop.x + page.w / 2) * pxPerUnit),
        y: Math.max(0, (opts.crop.y + page.h / 2) * pxPerUnit),
        w: Math.max(1, Math.min(image.naturalWidth, opts.crop.w * pxPerUnit)),
        h: Math.max(1, Math.min(image.naturalHeight, opts.crop.h * pxPerUnit)),
      }
    : { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight };
  const edge = opts.maxEdge ?? MAX_EDGE;
  // crops may upscale (up to 2x) so small selections stay legible
  const initialScale = Math.min(opts.crop ? 2 : 1, edge / Math.max(src.w, src.h));
  let scale = initialScale;
  for (let attempt = 0; attempt < 8; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(src.w * scale));
    canvas.height = Math.max(1, Math.round(src.h * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("could not render canvas preview");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, src.x, src.y, src.w, src.h, 0, 0, canvas.width, canvas.height);
    if (opts.marks?.length && !opts.crop) drawMarks(context, opts.marks, page, canvas.width / page.w);
    for (const quality of [0.82, 0.68, 0.54, 0.42]) {
      const encoded = await canvasBlob(canvas, quality);
      if (encoded.size > MAX_BYTES) continue;
      const data = await blobBase64(encoded);
      if (data.length <= MAX_BASE64_CHARS) return { mimeType: "image/jpeg", data };
    }
    scale *= 0.75;
  }
  throw new Error("canvas preview is too large to send");
}
