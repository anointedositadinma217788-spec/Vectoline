// "Remove background" for selected images: read the photo's pixels, get the
// subject mask from the worker, cut the background out, trim to the subject,
// and swap the image in place (one undo step) without the subject moving.
// Everything runs on the user's device; nothing is uploaded.
import { flashStatus, landsIn, useDoc } from "../store/doc";
import { commitObjects } from "../canvas/insertImage";
import { inlineStockPhoto } from "../canvas/inlineImages";
import { isRemoteStockSrc, type ImageObj, type VecObject } from "../canvas/types";
import { setting } from "../settings/store";
import { cancelMasks, computeMask, gpuTier, modelCached, preload } from "./engine";
import { alphaBounds, cleanAlpha, judgeMask, padRect, pickModel, placeCutout, workSize, type BgModel, type ModelPlan } from "./cutout";
import { askDownloadConsent, setJob, useBgRemoval } from "./store";

/** Same cap the document validator puts on one image src. */
const MAX_SRC = 8_000_000;
const READY_KEY = "vectoline.bg.models";

const modelKey = (m: BgModel) => `${m.id}|${m.file}`;

/** Downloaded before? The browser cache is the truth (a flag alone missed
 *  downloads whose first removal was cancelled or failed); the flag covers
 *  browsers where the cache can't be read. */
async function modelReady(m: BgModel): Promise<boolean> {
  try {
    if ((JSON.parse(localStorage.getItem(READY_KEY) ?? "[]") as string[]).includes(modelKey(m))) return true;
  } catch {
    // fall through to the cache
  }
  return modelCached(m);
}
function markModelReady(m: BgModel) {
  try {
    const list = JSON.parse(localStorage.getItem(READY_KEY) ?? "[]") as string[];
    if (!list.includes(modelKey(m))) localStorage.setItem(READY_KEY, JSON.stringify([...list, modelKey(m)]));
  } catch {
    // the cache check still finds it
  }
}

async function currentPlan(): Promise<ModelPlan> {
  // phones and small-memory devices: the 115 MB Best model risks the tab
  // being killed mid-job (iOS reloads the page); Auto stays on Fast there
  const tier = await gpuTier();
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const small = (typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 600) || (nav?.deviceMemory !== undefined && nav.deviceMemory <= 4);
  return pickModel(setting("photos.bgQuality"), tier, small);
}

/**
 * The image editor's "Remove background": cut the subject out of `base`
 * (any canvas) and return a same-size copy with the background clear, plus the
 * subject's bounds in 0–1. Progress shows under `jobId` (the panel's bar).
 * Throws "declined" / "cancelled" as plain Errors the panel stays quiet on.
 */
export async function cutoutCanvas(
  base: HTMLCanvasElement, jobId: string
): Promise<{ canvas: HTMLCanvasElement; bounds: { x: number; y: number; w: number; h: number } }> {
  cancelled = false;
  try {
    setJob(jobId, { stage: "prepare", progress: 0, index: 1, count: 1 });
    const work = workSize(base.width, base.height);
    const small = document.createElement("canvas");
    small.width = work.w;
    small.height = work.h;
    const sctx = small.getContext("2d", { willReadFrequently: true });
    if (!sctx) throw new Error("this browser can't edit image pixels");
    sctx.drawImage(base, 0, 0, work.w, work.h);
    const pixels = sctx.getImageData(0, 0, work.w, work.h);
    const plan = await currentPlan();
    if (!(await modelReady(plan.model))) {
      setJob(jobId, { stage: "download", progress: 0, index: 1, count: 1 });
      if (!(await askDownloadConsent(plan.model))) throw new Error("declined");
    }
    if (cancelled) throw new Error("cancelled");
    const mask = await computeMask(pixels, plan, {
      onProgress: (stage, p) => {
        if (stage === "run") markModelReady(plan.model);
        setJob(jobId, { stage, progress: p, index: 1, count: 1 });
      },
    });
    markModelReady(plan.model);
    if (cancelled) throw new Error("cancelled");
    const alpha = mask.alpha;
    cleanAlpha(alpha);
    const verdict = judgeMask(alpha);
    if (verdict === "empty") throw new Error("couldn't find a subject in that photo");
    if (verdict === "nothing-removed") throw new Error("no background found to remove in that photo");
    const b = alphaBounds(alpha, work.w, work.h);
    if (!b) throw new Error("couldn't find a subject in that photo");
    // the mask at work size, stretched over the full-size image
    for (let i = 0, j = 3; i < alpha.length; i++, j += 4) pixels.data[j] = alpha[i];
    sctx.putImageData(pixels, 0, 0);
    const out = document.createElement("canvas");
    out.width = base.width;
    out.height = base.height;
    const octx = out.getContext("2d")!;
    octx.drawImage(base, 0, 0);
    octx.globalCompositeOperation = "destination-in";
    octx.imageSmoothingQuality = "high";
    octx.drawImage(small, 0, 0, out.width, out.height);
    const p = padRect(b, work.w, work.h, 2);
    return { canvas: out, bounds: { x: p.x / work.w, y: p.y / work.h, w: p.w / work.w, h: p.h / work.h } };
  } finally {
    setJob(jobId, null);
  }
}

/** Selecting an image warms the model up (only when it's already
 *  downloaded — never a surprise download), so the click is quicker. */
export async function warmUp(): Promise<void> {
  const plan = await currentPlan();
  if (await modelReady(plan.model)) preload(plan);
}

/** Images a removal can run on (unlocked, visible, not already queued). */
export function removableImages(objects: VecObject[], ids: string[]): ImageObj[] {
  const busy = useBgRemoval.getState().jobs;
  return ids
    .map((id) => objects.find((o) => o.id === id))
    .filter((o): o is ImageObj => !!o && o.kind === "image" && !o.locked && !o.hidden && !busy[o.id]);
}

let cancelled = false;

/** Cancel: stops the running mask and drops the rest of the queue. */
export function cancelBackgroundRemoval() {
  cancelled = true;
  cancelMasks();
}

class Quiet extends Error {}

async function decode(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) throw new Error("that image has no usable size");
  return img;
}

async function removeOne(o: ImageObj, index: number, count: number): Promise<{ runMs: number; device: "webgpu" | "wasm" }> {
  const id = o.id;
  const gen = useDoc.getState().docGen;
  const src0 = o.src;
  setJob(id, { stage: "prepare", progress: 0, index, count });

  // 1. the photo's pixels (stock photos are fetched; their CDN allows CORS)
  const src = isRemoteStockSrc(src0) ? await inlineStockPhoto(src0) : src0;
  if (!src) throw new Error("couldn't download that photo — check your connection");
  const img = await decode(src);
  const work = workSize(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = work.w;
  canvas.height = work.h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("this browser can't edit image pixels");
  ctx.drawImage(img, 0, 0, work.w, work.h);
  const pixels = ctx.getImageData(0, 0, work.w, work.h);

  // 2. the model (asked once per model before its first download)
  const plan = await currentPlan();
  if (!(await modelReady(plan.model))) {
    setJob(id, { stage: "download", progress: 0, index, count });
    if (!(await askDownloadConsent(plan.model))) throw new Quiet("declined");
  }
  if (cancelled) throw new Quiet("cancelled");
  const mask = await computeMask(pixels, plan, {
    onProgress: (stage, p) => {
      // the download is over once the model starts running
      if (stage === "run") markModelReady(plan.model);
      setJob(id, { stage, progress: p, index, count });
    },
  });
  markModelReady(plan.model);
  setJob(id, { stage: "finish", progress: 0, index, count });

  // 3. cut, check, trim
  const alpha = mask.alpha;
  cleanAlpha(alpha);
  const verdict = judgeMask(alpha);
  if (verdict === "empty") throw new Error("couldn't find a subject in that photo");
  if (verdict === "nothing-removed") throw new Error("no background found to remove in that photo");
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) pixels.data[j] = alpha[i];
  ctx.putImageData(pixels, 0, 0);
  const bounds = alphaBounds(alpha, work.w, work.h);
  if (!bounds) throw new Error("couldn't find a subject in that photo");
  const crop = padRect(bounds, work.w, work.h, 2);
  const out = document.createElement("canvas");
  out.width = crop.w;
  out.height = crop.h;
  out.getContext("2d")!.drawImage(canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  // WebP keeps the transparency at a fraction of PNG's size (storage is
  // ~5 MB for everything); browsers that can't encode WebP fall back to PNG
  let data = out.toDataURL("image/webp", 0.9);
  if (!data.startsWith("data:image/webp")) data = out.toDataURL("image/png");
  if (data.length > MAX_SRC) throw new Error("the cut-out is too large to store — try a smaller photo");

  // 4. commit: same document, same photo, still editable — one undo step
  if (!(await landsIn(gen))) throw new Error("a different document is open now — background not removed");
  // Cancel pressed while "Finishing…" (after the mask came back) still counts
  if (cancelled) throw new Quiet("cancelled");
  const st = useDoc.getState();
  const cur = st.objects.find((x) => x.id === id);
  if (!cur || cur.kind !== "image" || cur.src !== src0) throw new Quiet("changed"); // replaced or deleted meanwhile
  if (cur.locked || cur.hidden) throw new Error("that image was locked — background not removed");
  const box = placeCutout(cur, work.w, work.h, crop);
  const k = cur.naturalW / work.w; // keep naturalW/H in the original photo's pixels
  const next = st.objects.map((x) =>
    x.id === id
      ? ({
          ...x,
          ...box,
          src: data,
          naturalW: Math.max(1, Math.round(crop.w * k)),
          naturalH: Math.max(1, Math.round(crop.h * k)),
        } as ImageObj) // asset (Unsplash credit), clip, group, shadow… all kept
      : x
  );
  commitObjects(next, st.selection.includes(id) ? st.selection : [id]);
  return { runMs: mask.runMs, device: mask.device };
}

/** Remove the background of each image in `ids`, one after another. */
export async function removeBackgrounds(ids: string[]): Promise<void> {
  const targets = removableImages(useDoc.getState().objects, ids);
  if (!targets.length) {
    flashStatus("select an unlocked image to remove its background");
    return;
  }
  cancelled = false;
  let done = 0;
  let last: { runMs: number; device: "webgpu" | "wasm" } | null = null;
  for (let i = 0; i < targets.length; i++) {
    if (cancelled) break;
    try {
      last = await removeOne(targets[i], i + 1, targets.length);
      done++;
    } catch (err) {
      if (cancelled || err instanceof Quiet) {
        if (err instanceof Quiet && err.message === "declined") break;
        continue;
      }
      const msg = err instanceof Error ? err.message : String(err);
      // out-of-memory / unsupported device errors from the runtime are cryptic
      flashStatus(/browser cache is not available|secure context/i.test(msg)
        ? "background removal needs an https page (or localhost) in this browser"
        : /memory|allocation|webgpu|wasm|session|onnx/i.test(msg)
          ? "background removal ran out of memory on this device — try Fast mode in Settings → Photos"
          : msg, 6000);
    } finally {
      setJob(targets[i].id, null);
    }
  }
  for (const t of targets) setJob(t.id, null);
  if (done && last) {
    // the time (and where it ran) makes slow devices easy to spot
    const took = `in ${(last.runMs / 1000).toFixed(1)} s on ${last.device === "webgpu" ? "GPU" : "CPU"}`;
    flashStatus(done === 1 ? `background removed ${took} — Ctrl+Z brings it back` : `backgrounds removed from ${done} images (last ${took})`, 5000);
  }
  else if (cancelled) flashStatus("background removal cancelled");
}
