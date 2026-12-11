// Main-thread side of the background-removal worker: one lazily created
// worker, progress callbacks, warm-up, and cancel (terminates the worker; the
// downloaded model stays in the browser cache, so the next job only
// re-initialises it).
import type { WorkerReply, WorkerRequest } from "./worker";
import { classifyGpu, type BgModel, type GpuTier, type ModelPlan } from "./cutout";

export type MaskStage = "download" | "run";

export interface MaskResult {
  alpha: Uint8Array;
  width: number;
  height: number;
  device: "webgpu" | "wasm";
  /** model run time (download and load excluded), ms */
  runMs: number;
}

type Job = {
  resolve: (r: MaskResult | null) => void;
  reject: (e: Error) => void;
  onProgress?: (s: MaskStage, p: number) => void;
};

let worker: Worker | null = null;
let seq = 0;
const jobs = new Map<number, Job>();

function failAll(message: string) {
  for (const j of jobs.values()) j.reject(new Error(message));
  jobs.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (ev: MessageEvent<WorkerReply>) => {
    const m = ev.data;
    const job = jobs.get(m.id);
    if (!job) return;
    if (m.type === "progress") {
      job.onProgress?.(m.stage === "run" ? "run" : "download", m.progress);
    } else if (m.type === "loaded") {
      jobs.delete(m.id);
      job.resolve(null);
    } else if (m.type === "done") {
      jobs.delete(m.id);
      job.resolve({ alpha: m.alpha, width: m.width, height: m.height, device: m.device, runMs: m.runMs });
    } else {
      jobs.delete(m.id);
      job.reject(new Error(m.message));
    }
  };
  w.onerror = (e) => {
    e.preventDefault();
    failAll(e.message || "the background remover stopped unexpectedly");
    w.terminate();
    if (worker === w) worker = null;
  };
  worker = w;
  return w;
}

let tier: Promise<GpuTier> | null = null;
/** How capable this device's GPU is for the models (cached per session). */
export function gpuTier(): Promise<GpuTier> {
  if (!tier) {
    tier = (async () => {
      try {
        type Adapter = { features: Set<string>; info?: { vendor?: string; architecture?: string; isFallbackAdapter?: boolean } };
        const nav = navigator as Navigator & { gpu?: { requestAdapter: (o?: object) => Promise<Adapter | null> } };
        if (!nav.gpu) return "none";
        const a = await nav.gpu.requestAdapter({ powerPreference: "high-performance" });
        return a ? classifyGpu(a.info ?? null, a.features.has("shader-f16")) : "none";
      } catch {
        return "none";
      }
    })();
  }
  return tier;
}

/** True when the model's weights are already in the browser cache (so no
 *  download prompt is needed). Same cache + key transformers.js writes. */
export async function modelCached(m: BgModel): Promise<boolean> {
  try {
    if (typeof caches === "undefined") return false;
    const cache = await caches.open("transformers-cache");
    return !!(await cache.match(`https://huggingface.co/${m.id}/resolve/main/${m.file}`));
  } catch {
    return false;
  }
}

/** Stop every running job now (Cancel). */
export function cancelMasks() {
  failAll("cancelled");
  worker?.terminate();
  worker = null;
  warmed = null;
}

function send(req: WorkerRequest, job: Job, transfer: Transferable[] = []) {
  jobs.set(req.id, job);
  try {
    getWorker().postMessage(req, transfer);
  } catch (err) {
    jobs.delete(req.id);
    job.reject(err instanceof Error ? err : new Error(String(err)));
  }
}

let warmed: string | null = null;
/** Load a cached model into the worker ahead of the click, so a removal
 *  only pays for inference. Silent and best-effort. */
export function preload(plan: ModelPlan) {
  const key = `${plan.model.id}|${plan.model.dtype}|${plan.device}`;
  if (warmed === key) return;
  warmed = key;
  const id = ++seq;
  send(
    { type: "load", id, model: plan.model.id, dtype: plan.model.dtype, device: plan.device },
    { resolve: () => {}, reject: () => { if (warmed === key) warmed = null; } }
  );
}

/** The subject mask of an RGBA image: one alpha byte per pixel. */
export function computeMask(
  img: ImageData, plan: ModelPlan, opts: { onProgress?: (s: MaskStage, p: number) => void } = {}
): Promise<MaskResult> {
  const id = ++seq;
  // copy: the worker takes ownership of the buffer it's sent
  const pixels = new Uint8ClampedArray(img.data);
  return new Promise<MaskResult>((resolve, reject) => {
    send(
      { type: "run", id, model: plan.model.id, dtype: plan.model.dtype, device: plan.device, width: img.width, height: img.height, pixels },
      { resolve: (r) => (r ? resolve(r) : reject(new Error("no result"))), reject, onProgress: opts.onProgress },
      [pixels.buffer]
    );
  });
}
