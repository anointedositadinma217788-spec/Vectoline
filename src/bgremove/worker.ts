/// <reference lib="webworker" />
// Background-removal model runner, off the main thread so the editor never
// freezes. Loads a transformers.js "background-removal" pipeline (model files
// from the Hugging Face CDN, cached by the browser after the first use) and
// answers each job with the alpha mask only — the main thread owns the pixels.
import { env, pipeline, RawImage } from "@huggingface/transformers";

type Device = "webgpu" | "wasm";

export type WorkerRequest =
  | { type: "load"; id: number; model: string; dtype: "fp16" | "fp32"; device: Device }
  | {
      type: "run";
      id: number;
      model: string;
      dtype: "fp16" | "fp32";
      device: Device;
      width: number;
      height: number;
      pixels: Uint8ClampedArray; // RGBA, transferred
    };

export type WorkerReply =
  | { type: "progress"; id: number; stage: "download" | "load" | "run"; progress: number }
  | { type: "loaded"; id: number }
  | { type: "done"; id: number; alpha: Uint8Array; width: number; height: number; device: Device; runMs: number }
  | { type: "error"; id: number; message: string };

env.allowLocalModels = false; // never probe the app's own origin for models
// The weights cache needs CacheStorage, which only secure contexts expose:
// on a plain-http LAN address (phone testing) transformers.js would throw
// "Browser cache is not available" before loading anything. Downloading
// per session is the usable fallback there.
env.useBrowserCache = typeof caches !== "undefined";
// CPU path: use the cores. Threads need a cross-origin isolated page (the
// COOP/COEP headers in vite.config.ts / vercel.json); without it ORT runs
// single-threaded. One core stays free for the editor.
const onnx = env.backends.onnx as { wasm?: { numThreads?: number } };
if (onnx.wasm && (self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated) {
  onnx.wasm.numThreads = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
}

type Remover = (img: RawImage) => Promise<RawImage>;
const pipes = new Map<string, Promise<Remover>>();

function load(model: string, dtype: string, device: Device, onProgress: (p: number) => void): Promise<Remover> {
  const key = `${model}|${dtype}|${device}`;
  let p = pipes.get(key);
  if (!p) {
    // per-file download progress, folded into one number (bytes over bytes)
    const files = new Map<string, { loaded: number; total: number }>();
    p = pipeline("background-removal", model, {
      dtype: dtype as "fp16",
      device,
      progress_callback: (e: { status?: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status !== "progress" || !e.file || !e.total) return;
        files.set(e.file, { loaded: e.loaded ?? 0, total: e.total });
        let l = 0, t = 0;
        for (const f of files.values()) {
          l += f.loaded;
          t += f.total;
        }
        if (t) onProgress(l / t);
      },
    }) as unknown as Promise<Remover>;
    p.catch(() => pipes.delete(key)); // a failed load may be retried
    pipes.set(key, p);
  }
  return p;
}

const post = (m: WorkerReply, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, transfer);

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const { id } = req;
  const progress = (p: number) => post({ type: "progress", id, stage: "download", progress: p });

  if (req.type === "load") {
    try {
      await load(req.model, req.dtype, req.device, progress);
      post({ type: "loaded", id });
    } catch (err) {
      post({ type: "error", id, message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  if (req.type !== "run") return;

  const attempt = async (device: Device) => {
    const remove = await load(req.model, req.dtype, device, progress);
    post({ type: "progress", id, stage: "run", progress: 0 });
    const t0 = performance.now();
    const out = await remove(new RawImage(req.pixels, req.width, req.height, 4));
    const runMs = performance.now() - t0;
    if (out.channels !== 4 || out.width !== req.width || out.height !== req.height) {
      throw new Error(`unexpected model output ${out.width}x${out.height}x${out.channels}`);
    }
    const alpha = new Uint8Array(out.width * out.height);
    for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = out.data[j];
    return { alpha, device, runMs };
  };
  try {
    let r: { alpha: Uint8Array; device: Device; runMs: number };
    try {
      r = await attempt(req.device);
    } catch (err) {
      // a GPU that advertises WebGPU can still fail to run the model
      if (req.device !== "webgpu") throw err;
      r = await attempt("wasm");
    }
    post({ type: "done", id, alpha: r.alpha, width: req.width, height: req.height, device: r.device, runMs: r.runMs }, [r.alpha.buffer]);
  } catch (err) {
    post({ type: "error", id, message: err instanceof Error ? err.message : String(err) });
  }
};
