// Unsplash stock engine (server side). The Access Key stays here — the
// browser only ever sees normalized photos whose URLs point at Unsplash's own
// CDN (hotlinking is an Unsplash API requirement). Built to live inside the
// free demo quota (50 req/hour): responses are cached, identical in-flight
// requests share one upstream call, and quota exhaustion is reported with a
// retry time instead of failing silently.

const API = "https://api.unsplash.com";
const PER_PAGE = 24;
const MAX_PAGE = 50;
const CACHE_MS = 15 * 60_000;
const CACHE_MAX = 300;
const DL_MAX = 3000;
const UTM = "utm_source=vectoline&utm_medium=referral";

export const ORIENTATIONS = { landscape: "landscape", portrait: "portrait", square: "squarish", squarish: "squarish" };
export const COLORS = ["black_and_white", "black", "white", "yellow", "orange", "red", "purple", "magenta", "green", "teal", "blue"];
const ID = /^[A-Za-z0-9_-]{6,32}$/;
const HEX = /^#[0-9a-f]{6}$/i;

export class StockError extends Error {
  constructor(code, status, message, extra = {}) {
    super(message);
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** https URL on one of `hosts`, else "" (never trust upstream blindly). */
function safeUrl(v, hosts) {
  try {
    const u = new URL(String(v || ""));
    return u.protocol === "https:" && hosts.includes(u.hostname) ? u : null;
  } catch {
    return null;
  }
}

function withUtm(u) {
  if (!u) return "";
  const out = new URL(u.href);
  for (const kv of UTM.split("&")) {
    const [k, v] = kv.split("=");
    out.searchParams.set(k, v);
  }
  return out.href;
}

/** CDN URL resized via imgix params; keeps ixid and the rest as returned. */
function sized(u, w, q) {
  const out = new URL(u.href);
  out.searchParams.set("w", String(w));
  out.searchParams.set("q", String(q));
  out.searchParams.set("auto", "format");
  out.searchParams.set("fit", "max");
  return out.href;
}

/** Upstream photo → the only shape the browser sees (null = drop it). */
export function normalizePhoto(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!ID.test(String(raw.id || ""))) return null;
  if (raw.sponsorship) return null; // ads in the feed: skip
  const w = Number(raw.width), h = Number(raw.height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || w > 100000 || h > 100000) return null;
  const regular = safeUrl(raw.urls?.regular, ["images.unsplash.com"]);
  const small = safeUrl(raw.urls?.small, ["images.unsplash.com"]);
  const page = safeUrl(raw.links?.html, ["unsplash.com"]);
  const userLink = safeUrl(raw.user?.links?.html, ["unsplash.com"]);
  const name = text(raw.user?.name, 80) || text(raw.user?.username, 40);
  if (!regular || !small || !page || !userLink || !name) return null;
  const dl = safeUrl(raw.links?.download_location, ["api.unsplash.com"]);
  return {
    id: raw.id,
    w: Math.round(w),
    h: Math.round(h),
    color: HEX.test(String(raw.color || "")) ? String(raw.color).toLowerCase() : "#cfd3da",
    alt: text(raw.alt_description, 160) || text(raw.description, 160) || "Unsplash photo",
    thumb: sized(small, 520, 70),
    full: sized(regular, 2400, 85),
    user: { name, username: text(raw.user?.username, 40), link: withUtm(userLink) },
    page: withUtm(page),
    dl: dl && dl.pathname.startsWith(`/photos/${raw.id}/download`) ? dl.href : "",
  };
}

/** Minutes until Unsplash's hourly quota window rolls over (≥1). */
function minutesToReset(now) {
  return Math.max(1, 60 - new Date(now).getUTCMinutes());
}

export function createStockEngine({
  key = () => process.env.UNSPLASH_ACCESS_KEY,
  fetchImpl = (...a) => fetch(...a),
  now = () => Date.now(),
} = {}) {
  const cache = new Map(); // cacheKey -> { at, data }
  const inflight = new Map(); // cacheKey -> Promise
  const downloads = new Map(); // photo id -> download_location (with ixid)
  const quota = { limit: null, remaining: null, blockedUntil: 0 };

  const accessKey = () => {
    const k = typeof key === "function" ? key() : key;
    return typeof k === "string" ? k.trim() : "";
  };

  function remember(photos) {
    for (const p of photos) {
      if (p.dl) downloads.set(p.id, p.dl);
      if (downloads.size > DL_MAX) downloads.delete(downloads.keys().next().value);
    }
  }

  async function call(pathAndQuery) {
    const k = accessKey();
    if (!k) throw new StockError("not_configured", 503, "Unsplash is not configured — add UNSPLASH_ACCESS_KEY to .env");
    if (quota.blockedUntil > now()) {
      throw new StockError("rate_limited", 429, "Unsplash hourly limit reached", { retryAfterMin: Math.ceil((quota.blockedUntil - now()) / 60_000) });
    }
    let res;
    try {
      res = await fetchImpl(`${API}${pathAndQuery}`, {
        headers: { Authorization: `Client-ID ${k}`, "Accept-Version": "v1", Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new StockError("upstream", 502, "Unsplash is unreachable — check your connection");
    }
    const lim = Number(res.headers?.get?.("x-ratelimit-limit"));
    const rem = Number(res.headers?.get?.("x-ratelimit-remaining"));
    if (Number.isFinite(lim)) quota.limit = lim;
    if (Number.isFinite(rem)) quota.remaining = rem;
    if (res.status === 401) throw new StockError("bad_key", 503, "Unsplash rejected the access key — check UNSPLASH_ACCESS_KEY");
    if (res.status === 429 || (res.status === 403 && quota.remaining === 0)) {
      const mins = minutesToReset(now());
      quota.blockedUntil = now() + mins * 60_000;
      throw new StockError("rate_limited", 429, "Unsplash hourly limit reached", { retryAfterMin: mins });
    }
    if (!res.ok) throw new StockError("upstream", 502, `Unsplash error (${res.status}) — try again`);
    try {
      return await res.json();
    } catch {
      throw new StockError("upstream", 502, "Unsplash sent an unreadable response");
    }
  }

  /** Cached + de-duplicated GET. */
  async function cached(cacheKey, pathAndQuery, shape) {
    const hit = cache.get(cacheKey);
    if (hit && now() - hit.at < CACHE_MS) return hit.data;
    const running = inflight.get(cacheKey);
    if (running) return running;
    const p = (async () => {
      try {
        const data = shape(await call(pathAndQuery));
        cache.delete(cacheKey);
        cache.set(cacheKey, { at: now(), data });
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        return data;
      } finally {
        inflight.delete(cacheKey);
      }
    })();
    inflight.set(cacheKey, p);
    return p;
  }

  const strip = (photos) => photos.map(({ dl: _dl, ...rest }) => rest);

  function page(v) {
    const n = Number(v ?? 1);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PAGE) throw new StockError("bad_request", 400, `page must be 1–${MAX_PAGE}`);
    return n;
  }

  return {
    status() {
      return { configured: !!accessKey(), limit: quota.limit, remaining: quota.remaining };
    },

    async search({ q, page: pg, orientation, color } = {}) {
      const query = text(q, 100);
      const hasControl = [...String(q ?? "")].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
      if (query.length < 1 || hasControl) throw new StockError("bad_request", 400, "search for 1–100 visible characters");
      const p = page(pg);
      const o = orientation ? ORIENTATIONS[String(orientation)] : undefined;
      if (orientation && !o) throw new StockError("bad_request", 400, "orientation must be landscape, portrait or square");
      if (color && !COLORS.includes(String(color))) throw new StockError("bad_request", 400, "unknown colour filter");
      const params = new URLSearchParams({ query, page: String(p), per_page: String(PER_PAGE), content_filter: "high" });
      if (o) params.set("orientation", o);
      if (color) params.set("color", String(color));
      const cacheKey = `s|${query.toLowerCase()}|${p}|${o || ""}|${color || ""}`;
      const data = await cached(cacheKey, `/search/photos?${params}`, (j) => {
        const photos = (Array.isArray(j?.results) ? j.results : []).map(normalizePhoto).filter(Boolean);
        const totalPages = Math.min(MAX_PAGE, Math.max(0, Number(j?.total_pages) || 0));
        return { photos, page: p, totalPages, total: Math.max(0, Number(j?.total) || 0), hasMore: p < totalPages };
      });
      remember(data.photos);
      return { ...data, photos: strip(data.photos) };
    },

    async featured({ page: pg } = {}) {
      const p = page(pg);
      const data = await cached(`f|${p}`, `/photos?page=${p}&per_page=${PER_PAGE}&order_by=popular`, (j) => {
        const raw = Array.isArray(j) ? j : [];
        const photos = raw.map(normalizePhoto).filter(Boolean);
        return { photos, page: p, totalPages: MAX_PAGE, total: 0, hasMore: p < MAX_PAGE && raw.length >= PER_PAGE };
      });
      remember(data.photos);
      return { ...data, photos: strip(data.photos) };
    },

    /** Unsplash's required download/usage ping when a photo is inserted. */
    async use(id) {
      if (!ID.test(String(id || ""))) throw new StockError("bad_request", 400, "invalid photo id");
      const dl = downloads.get(id) || `${API}/photos/${encodeURIComponent(id)}/download`;
      const path = dl.slice(API.length);
      await call(path);
      return { ok: true };
    },
  };
}
