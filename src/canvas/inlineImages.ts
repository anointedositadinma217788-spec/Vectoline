// Render-time inlining for hotlinked stock photos. An SVG rasterized through
// <img> (export, AI preview, eyedropper, thumbnails) never loads remote URLs,
// so each Unsplash src is fetched (the CDN allows CORS) and swapped for a
// data URL in a COPY of the objects. The document itself keeps the hotlink.
import { isRemoteStockSrc, type VecObject } from "./types";

// phones get a quarter of the cache: these are UTF-16 strings (~2x in memory)
const PHONE = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 600;
const MAX_CACHE_BYTES = (PHONE ? 16 : 60) * 1024 * 1024;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const cache = new Map<string, string>(); // url -> data URL (insertion = LRU order)
const pending = new Map<string, Promise<string | null>>();
let cacheBytes = 0;

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
let fetcher: Fetcher = (url, init) => fetch(url, init);

/** Test seam: swap the network layer. */
export function setInlineFetcher(f: Fetcher | null) {
  fetcher = f ?? ((url, init) => fetch(url, init));
  cache.clear();
  pending.clear();
  cacheBytes = 0;
}

function remember(url: string, data: string) {
  if (data.length > MAX_CACHE_BYTES) return;
  cache.set(url, data);
  cacheBytes += data.length;
  while (cacheBytes > MAX_CACHE_BYTES && cache.size > 1) {
    const oldest = cache.keys().next().value as string;
    cacheBytes -= cache.get(oldest)?.length ?? 0;
    cache.delete(oldest);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("read")));
    r.onerror = () => reject(new Error("read"));
    r.readAsDataURL(blob);
  });
}

async function toDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== "undefined") return blobToDataUrl(blob);
  // headless (tests/bench): no FileReader
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/jpeg"};base64,${btoa(bin)}`;
}

/** Data URL for one stock photo, or null when it can't be fetched. */
export async function inlineStockPhoto(url: string): Promise<string | null> {
  if (!isRemoteStockSrc(url)) return null;
  const hit = cache.get(url);
  if (hit) {
    cache.delete(url); // refresh LRU position
    cache.set(url, hit);
    return hit;
  }
  const running = pending.get(url);
  if (running) return running;
  const p = (async () => {
    try {
      const timeout = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(20000) : undefined;
      const res = await fetcher(url, { mode: "cors", credentials: "omit", signal: timeout });
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!/^image\/(jpeg|png|webp|avif|gif)$/i.test(blob.type) || blob.size === 0 || blob.size > MAX_PHOTO_BYTES) return null;
      const data = await toDataUrl(blob);
      remember(url, data);
      return data;
    } catch {
      return null;
    } finally {
      pending.delete(url);
    }
  })();
  pending.set(url, p);
  return p;
}

/**
 * Copies of `objects` with every hotlinked stock photo replaced by an
 * embedded data URL. Never throws: a photo that can't be fetched keeps its
 * URL (that one image is simply missing from the output). Objects without
 * remote photos are returned as-is (same references).
 */
export async function inlineRemoteImages(objects: VecObject[]): Promise<VecObject[]> {
  const urls = new Set<string>();
  for (const o of objects) if (o && o.kind === "image" && isRemoteStockSrc(o.src)) urls.add(o.src);
  if (urls.size === 0) return objects;
  const resolved = new Map<string, string | null>();
  await Promise.all([...urls].map(async (u) => resolved.set(u, await inlineStockPhoto(u))));
  return objects.map((o) => {
    if (!o || o.kind !== "image" || !isRemoteStockSrc(o.src)) return o;
    const data = resolved.get(o.src);
    return data ? { ...o, src: data } : o;
  });
}

/** True when any object references a remote stock photo. */
export function hasRemoteImages(objects: VecObject[]): boolean {
  return objects.some((o) => o && o.kind === "image" && isRemoteStockSrc(o.src));
}
