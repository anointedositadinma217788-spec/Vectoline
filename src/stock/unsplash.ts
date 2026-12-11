// Browser side of the Unsplash engine: talks only to our own server
// (/api/stock/*), which holds the access key. Photos come back normalized
// with Unsplash CDN URLs (hotlinked, as Unsplash requires).
import type { ImageSource } from "../canvas/insertImage";

/** DataTransfer type for dragging a photo onto the canvas. */
export const PHOTO_DND_TYPE = "application/x-vectoline-photo";

export interface StockPhoto {
  id: string;
  w: number;
  h: number;
  color: string;
  alt: string;
  thumb: string;
  full: string;
  user: { name: string; username: string; link: string };
  page: string;
}

export interface StockPage {
  photos: StockPhoto[];
  page: number;
  totalPages: number;
  total: number;
  hasMore: boolean;
}

export type Orientation = "landscape" | "portrait" | "square";
export const COLOR_FILTERS: { key: string; label: string; swatch: string }[] = [
  { key: "black_and_white", label: "Black & white", swatch: "linear-gradient(135deg,#111 50%,#f4f4f4 50%)" },
  { key: "black", label: "Black", swatch: "#141414" },
  { key: "white", label: "White", swatch: "#f6f6f6" },
  { key: "yellow", label: "Yellow", swatch: "#f2c230" },
  { key: "orange", label: "Orange", swatch: "#f08a24" },
  { key: "red", label: "Red", swatch: "#e2402e" },
  { key: "purple", label: "Purple", swatch: "#7d4ad8" },
  { key: "magenta", label: "Magenta", swatch: "#d63da0" },
  { key: "green", label: "Green", swatch: "#3fa34d" },
  { key: "teal", label: "Teal", swatch: "#1f9e9a" },
  { key: "blue", label: "Blue", swatch: "#2f6fe0" },
];

export type StockErrorCode =
  | "not_configured" | "bad_key" | "rate_limited" | "local_rate" | "bad_request" | "upstream" | "offline";

export class StockFetchError extends Error {
  code: StockErrorCode;
  retryAfterMin?: number;
  constructor(code: StockErrorCode, message: string, retryAfterMin?: number) {
    super(message);
    this.code = code;
    this.retryAfterMin = retryAfterMin;
  }
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    // 20 s cap: a dead mobile connection must end in an error, not a spinner
    // (chained by hand: AbortSignal.any is missing before Safari 17.4)
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new DOMException("timeout", "TimeoutError")), 20000);
    const onAbort = () => ac.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      res = await fetch(path, { signal: ac.signal });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  } catch (e) {
    if (signal?.aborted) throw e; // the caller cancelled (a newer search)
    // not the caller: only our 20 s timer aborts (older engines report it as AbortError)
    const name = (e as { name?: string })?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      throw new StockFetchError("offline", "Photo search timed out — check your connection and retry");
    }
    throw new StockFetchError("offline", "Photo service unreachable — is the backend running? (run.bat)");
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const code = (typeof body?.code === "string" ? body.code : res.status === 429 ? "rate_limited" : "upstream") as StockErrorCode;
    const msg = typeof body?.error === "string" ? body.error : `photo search failed (${res.status})`;
    const retry = typeof body?.retryAfterMin === "number" ? body.retryAfterMin : undefined;
    throw new StockFetchError(code, msg, retry);
  }
  if (!body) throw new StockFetchError("upstream", "photo service sent an unreadable reply");
  return body as T;
}

/** Search (q set) or the popular feed (q empty). */
export function fetchPhotos(
  opts: { q: string; page: number; orientation?: Orientation | ""; color?: string },
  signal?: AbortSignal,
): Promise<StockPage> {
  const q = opts.q.trim();
  if (!q) return getJson<StockPage>(`/api/stock/featured?page=${opts.page}`, signal);
  const p = new URLSearchParams({ q, page: String(opts.page) });
  if (opts.orientation) p.set("orientation", opts.orientation);
  if (opts.color) p.set("color", opts.color);
  return getJson<StockPage>(`/api/stock/search?${p}`, signal);
}

export function fetchStockStatus(signal?: AbortSignal): Promise<{ configured: boolean; limit: number | null; remaining: number | null }> {
  return getJson(`/api/stock/status`, signal);
}

/** Unsplash's required "this photo was used" ping. Fire-and-forget. */
export function trackPhotoUse(id: string): void {
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(id)) return;
  void fetch(`/api/stock/${encodeURIComponent(id)}/use`, { method: "POST" }).catch(() => {});
}

/** Append a page, dropping photos already shown (Unsplash pages can overlap). */
export function mergePhotos(prev: StockPhoto[], next: StockPhoto[]): StockPhoto[] {
  const seen = new Set(prev.map((p) => p.id));
  const out = prev.slice();
  for (const p of next) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}

const httpsOn = (v: unknown, host: string) => {
  try {
    const u = new URL(String(v));
    return u.protocol === "https:" && u.hostname === host;
  } catch {
    return false;
  }
};

/** Re-validate a photo dragged onto the canvas: drag data can come from any
 *  app, so nothing is trusted that didn't pass the same rules as the server. */
export function parseDroppedPhoto(raw: string): StockPhoto | null {
  if (typeof raw !== "string" || raw.length > 20000) return null;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const user = v.user as Record<string, unknown> | undefined;
  const ok =
    typeof v.id === "string" && /^[A-Za-z0-9_-]{6,32}$/.test(v.id) &&
    typeof v.w === "number" && typeof v.h === "number" && v.w > 0 && v.h > 0 && v.w <= 100000 && v.h <= 100000 &&
    httpsOn(v.full, "images.unsplash.com") && httpsOn(v.thumb, "images.unsplash.com") && httpsOn(v.page, "unsplash.com") &&
    !!user && typeof user.name === "string" && !!user.name.trim() && httpsOn(user.link, "unsplash.com");
  if (!ok) return null;
  return {
    id: v.id as string,
    w: v.w as number,
    h: v.h as number,
    color: typeof v.color === "string" && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : "#cfd3da",
    alt: typeof v.alt === "string" ? v.alt.slice(0, 160) : "Unsplash photo",
    thumb: v.thumb as string,
    full: v.full as string,
    user: { name: (user!.name as string).slice(0, 80), username: typeof user!.username === "string" ? user!.username.slice(0, 40) : "", link: user!.link as string },
    page: v.page as string,
  };
}

const FULL_MAX = 2400; // the server requests &w=2400&fit=max

/** Photo → canvas image source (hotlinked) with Unsplash credit metadata. */
export function photoSource(p: StockPhoto): ImageSource {
  // phones ask the CDN for 1600 px: a 2400 px photo is ~2.25x the memory in
  // every export/preview rasterization, for no visible gain on that screen
  const phone = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 600;
  const max = phone ? 1600 : FULL_MAX;
  const src = phone ? p.full.replace(/([?&]w=)\d+/, "$11600") : p.full;
  // the CDN serves at most that wide (never upscaled): report real pixels
  const nw = Math.min(p.w, max);
  const nh = Math.max(1, Math.round((p.h * nw) / p.w));
  return {
    src,
    naturalW: nw,
    naturalH: nh,
    name: p.alt.slice(0, 100),
    asset: {
      provider: "unsplash",
      id: p.id,
      title: p.alt.slice(0, 240),
      creator: p.user.name.slice(0, 240),
      creatorUrl: p.user.link,
      source: "Unsplash",
      page: p.page,
      license: "Unsplash License",
      licenseUrl: "https://unsplash.com/license",
      color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : undefined,
    },
  };
}

/** Greedy shortest-column masonry. Prefix-stable: appending photos never
 *  moves the ones already placed (no jumping while infinite-scrolling). */
export function masonry<T extends { w: number; h: number }>(items: T[], cols: number): T[][] {
  const n = Math.max(1, Math.floor(cols));
  const out: T[][] = Array.from({ length: n }, () => []);
  const heights = new Array<number>(n).fill(0);
  for (const it of items) {
    let c = 0;
    for (let i = 1; i < n; i++) if (heights[i] < heights[c] - 1e-9) c = i;
    out[c].push(it);
    heights[c] += it.w > 0 ? it.h / it.w : 1;
  }
  return out;
}

const RECENT_KEY = "vectoline.photos.recent.v1";
export function loadRecentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string" && s.trim()).slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function pushRecentSearch(q: string): string[] {
  const clean = q.trim().slice(0, 100);
  if (!clean) return loadRecentSearches();
  const next = [clean, ...loadRecentSearches().filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // private mode: recents are a convenience
  }
  return next;
}
