import { test } from "node:test";
import assert from "node:assert/strict";
import { createStockEngine, normalizePhoto, StockError } from "./stock.js";

const KEY = "test-key-123";

function photo(id, extra = {}) {
  return {
    id,
    width: 4000,
    height: 3000,
    color: "#A0B0C0",
    alt_description: "a cup of coffee",
    urls: {
      regular: `https://images.unsplash.com/photo-${id}?ixid=abc&w=1080`,
      small: `https://images.unsplash.com/photo-${id}?ixid=abc&w=400`,
    },
    links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=abc` },
    user: { name: "Ada Photo", username: "ada", links: { html: "https://unsplash.com/@ada" } },
    ...extra,
  };
}

/** Fake Unsplash: records calls, answers from a handler. */
function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init });
    const r = await handler(String(url), init);
    const headers = new Map(Object.entries(r.headers || { "x-ratelimit-limit": "50", "x-ratelimit-remaining": "40" }));
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (k) => headers.get(k.toLowerCase()) ?? null },
      json: async () => r.body,
    };
  };
  fn.calls = calls;
  return fn;
}

const searchBody = (ids, total_pages = 3) => ({ total: 70, total_pages, results: ids.map((id) => photo(id)) });

test("normalizePhoto keeps CDN URLs, adds UTM credits, drops the download link from the shape", () => {
  const p = normalizePhoto(photo("abcDEF123"));
  assert.equal(p.id, "abcDEF123");
  assert.equal(p.color, "#a0b0c0");
  assert.match(p.thumb, /^https:\/\/images\.unsplash\.com\/photo-abcDEF123\?.*ixid=abc/);
  assert.match(p.full, /w=2400/);
  assert.match(p.page, /utm_source=vectoline&utm_medium=referral/);
  assert.match(p.user.link, /^https:\/\/unsplash\.com\/@ada\?utm_source=vectoline/);
  assert.equal(p.dl, "https://api.unsplash.com/photos/abcDEF123/download?ixid=abc");
});

test("normalizePhoto rejects foreign hosts, bad ids, sponsored and broken photos", () => {
  assert.equal(normalizePhoto(photo("abcDEF123", { urls: { regular: "https://evil.example/x.jpg", small: "https://evil.example/y.jpg" } })), null);
  assert.equal(normalizePhoto(photo("abcDEF123", { urls: { regular: "http://images.unsplash.com/x", small: "http://images.unsplash.com/y" } })), null);
  assert.equal(normalizePhoto(photo("../etc/passwd")), null);
  assert.equal(normalizePhoto(photo("abcDEF123", { sponsorship: { sponsor: {} } })), null);
  assert.equal(normalizePhoto(photo("abcDEF123", { width: 0 })), null);
  assert.equal(normalizePhoto(photo("abcDEF123", { user: { links: { html: "https://unsplash.com/@x" } } })), null); // no name
  // a download link for a DIFFERENT photo is not trusted
  assert.equal(normalizePhoto(photo("abcDEF123", { links: { html: "https://unsplash.com/photos/abcDEF123", download_location: "https://api.unsplash.com/photos/zzzzzz/download" } })).dl, "");
});

test("search: sends the key server-side, filters, and never returns the key or download links", async () => {
  const f = fakeFetch(() => ({ status: 200, body: searchBody(["aaaaaa1", "bbbbbb2"]) }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f });
  const r = await eng.search({ q: "coffee", page: 2, orientation: "square", color: "teal" });
  assert.equal(r.photos.length, 2);
  assert.equal(r.page, 2);
  assert.equal(r.hasMore, true);
  const call = f.calls[0];
  assert.match(call.url, /\/search\/photos\?/);
  assert.match(call.url, /query=coffee/);
  assert.match(call.url, /orientation=squarish/);
  assert.match(call.url, /color=teal/);
  assert.match(call.url, /content_filter=high/);
  assert.equal(call.init.headers.Authorization, `Client-ID ${KEY}`);
  const json = JSON.stringify(r);
  assert.ok(!json.includes(KEY));
  assert.ok(!json.includes("download"));
});

test("search results are cached and identical in-flight requests share one call", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const f = fakeFetch(async () => { await gate; return { status: 200, body: searchBody(["aaaaaa1"]) }; });
  const eng = createStockEngine({ key: KEY, fetchImpl: f });
  const a = eng.search({ q: "Coffee" });
  const b = eng.search({ q: "coffee" });
  release();
  await Promise.all([a, b]);
  await eng.search({ q: "coffee" });
  assert.equal(f.calls.length, 1);
  await eng.search({ q: "coffee", page: 2 });
  assert.equal(f.calls.length, 2);
});

test("cache expires after 15 minutes", async () => {
  let t = 1_000_000;
  const f = fakeFetch(() => ({ status: 200, body: searchBody(["aaaaaa1"]) }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f, now: () => t });
  await eng.search({ q: "sea" });
  t += 14 * 60_000;
  await eng.search({ q: "sea" });
  assert.equal(f.calls.length, 1);
  t += 2 * 60_000;
  await eng.search({ q: "sea" });
  assert.equal(f.calls.length, 2);
});

test("missing or rejected key reports a setup error", async () => {
  const none = createStockEngine({ key: "", fetchImpl: fakeFetch(() => ({ status: 200, body: {} })) });
  await assert.rejects(none.search({ q: "x" }), (e) => e instanceof StockError && e.code === "not_configured" && e.status === 503);
  assert.equal(none.status().configured, false);
  const bad = createStockEngine({ key: KEY, fetchImpl: fakeFetch(() => ({ status: 401, body: {} })) });
  await assert.rejects(bad.search({ q: "x" }), (e) => e.code === "bad_key");
});

test("quota exhaustion maps to 429 with a retry time and stops calling upstream", async () => {
  const t = Date.UTC(2026, 9, 10, 12, 45);
  const f = fakeFetch(() => ({ status: 403, body: "Rate Limit Exceeded", headers: { "x-ratelimit-limit": "50", "x-ratelimit-remaining": "0" } }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f, now: () => t });
  await assert.rejects(eng.search({ q: "x" }), (e) => e.code === "rate_limited" && e.status === 429 && e.retryAfterMin === 15);
  await assert.rejects(eng.search({ q: "y" }), (e) => e.code === "rate_limited");
  assert.equal(f.calls.length, 1);
  assert.deepEqual(eng.status(), { configured: true, limit: 50, remaining: 0 });
});

test("bad input is rejected before any upstream call", async () => {
  const f = fakeFetch(() => ({ status: 200, body: searchBody([]) }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f });
  await assert.rejects(eng.search({ q: "" }), (e) => e.code === "bad_request");
  await assert.rejects(eng.search({ q: "a\u0000b" }), (e) => e.code === "bad_request");
  await assert.rejects(eng.search({ q: "x", page: 0 }), (e) => e.code === "bad_request");
  await assert.rejects(eng.search({ q: "x", page: 51 }), (e) => e.code === "bad_request");
  await assert.rejects(eng.search({ q: "x", orientation: "diagonal" }), (e) => e.code === "bad_request");
  await assert.rejects(eng.search({ q: "x", color: "chartreuse" }), (e) => e.code === "bad_request");
  await assert.rejects(eng.use("not/an/id"), (e) => e.code === "bad_request");
  assert.equal(f.calls.length, 0);
});

test("use() pings the remembered download_location (with ixid)", async () => {
  const f = fakeFetch((url) => (url.includes("/search/") ? { status: 200, body: searchBody(["aaaaaa1"]) } : { status: 200, body: { url: "x" } }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f });
  await eng.search({ q: "coffee" });
  await eng.use("aaaaaa1");
  assert.equal(f.calls[1].url, "https://api.unsplash.com/photos/aaaaaa1/download?ixid=abc");
  await eng.use("zzzzzz9"); // never searched: falls back to the plain endpoint
  assert.equal(f.calls[2].url, "https://api.unsplash.com/photos/zzzzzz9/download");
});

test("featured feed skips sponsored photos and pages", async () => {
  const list = Array.from({ length: 24 }, (_, i) => photo(`feed${String(i).padStart(3, "0")}`, i === 0 ? { sponsorship: {} } : {}));
  const f = fakeFetch(() => ({ status: 200, body: list }));
  const eng = createStockEngine({ key: KEY, fetchImpl: f });
  const r = await eng.featured({ page: 1 });
  assert.equal(r.photos.length, 23);
  assert.equal(r.hasMore, true);
  assert.match(f.calls[0].url, /\/photos\?page=1&per_page=24&order_by=popular/);
});

test("network failure is a clear upstream error", async () => {
  const eng = createStockEngine({ key: KEY, fetchImpl: async () => { throw new Error("ECONNRESET"); } });
  await assert.rejects(eng.search({ q: "x" }), (e) => e.code === "upstream" && e.status === 502);
});
