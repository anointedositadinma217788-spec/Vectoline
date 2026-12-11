// The picture Jimoo Studio's critique looks at: the design with its real
// fonts embedded and stock photos inlined (an <img>-drawn SVG sees neither),
// rasterised to a JPEG whose long side is ≤ 1000 px, base64 without the
// data: prefix. /api/design accepts ≤ 1.6 MB of base64. Browser only;
// loaded lazily by run.ts.
import type { VecObject } from "../../canvas/types";
import { isRemoteStockSrc } from "../../canvas/types";
import { objectsToSVG } from "../../canvas/export";
import { pageFill } from "../../canvas/pagePaint";
import { smallPhoto } from "../../ui/home/thumbs";
import type { StudioImage, StudioPage } from "./run";

const LONG_SIDE = 1000;
const MAX_BASE64 = 1_550_000;

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function renderCritiqueImage(objects: VecObject[], page: StudioPage): Promise<StudioImage | null> {
  if (typeof document === "undefined") return null;
  const [{ inlineRemoteImages }, { embedFonts }] = await Promise.all([
    import("../../canvas/inlineImages"),
    import("../../canvas/embedFonts"),
  ]);
  const k = Math.min(1, LONG_SIDE / Math.max(page.w, page.h));
  const w = Math.max(1, Math.round(page.w * k));
  const h = Math.max(1, Math.round(page.h * k));
  // photos at about the size they are drawn (never the 2400 px originals)
  const small = objects.map((o) => {
    if (o.kind !== "image" || !isRemoteStockSrc(o.src)) return o;
    const px = Math.min(1200, Math.max(200, Math.ceil((o.w * k * 1.5) / 100) * 100));
    return { ...o, src: smallPhoto(o.src, px) };
  });
  const bounds = { w: page.w, h: page.h, ...(page.fill ? { fill: page.fill } : {}) };
  const live = await inlineRemoteImages(small);
  const svg = await embedFonts(objectsToSVG(live, bounds), live);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await loadImg(svgUrl);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no alpha: an opaque page floor first
    ctx.fillStyle = pageFill(bounds);
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    try {
      for (const q of [0.85, 0.7, 0.55]) {
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
        if (!blob) return null;
        const data = await toBase64(blob);
        if (data.length <= MAX_BASE64) return { mimeType: "image/jpeg", data };
      }
      return null;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
