// Vectorline service worker (tasks/plan-2026-10-22-mobile.md 4.5): the app
// shell opens offline once it has been loaded. Registered by src/main.tsx in
// production builds on secure origins only.
//   navigations      network first (4 s), cached shell when offline or stalled
//   /assets/*        cache first (Vite hashes every file name: immutable)
//   jsDelivr fonts   stale-while-revalidate (catalog fonts used once stay available)
//   /api/*           never cached (AI + photo search are live by nature)
// The page posts the files of the running build ({type:"build"}): they are
// cached at once (the first visit loads them before this worker exists), and
// a new build drops the old build's files.
const VERSION = "vl-v3";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const FONTS = `${VERSION}-fonts`;
const META = `${VERSION}-meta`;
const PRECACHE = ["/", "/manifest.webmanifest", "/favicon.svg", "/favicon-32.png", "/favicon-192.png", "/icon-512.png", "/apple-touch-icon.png"];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      // only OUR old caches: the origin also holds others (transformers-cache
      // keeps the downloaded background-removal model — never touch it)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("vl-") && !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirstShell(req) {
  const network = fetch(req).then(async (res) => {
    // only a real page replaces the cached shell (never an error page)
    if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) {
      const c = await caches.open(SHELL);
      await c.put("/", res.clone());
    }
    return res;
  });
  // a stalled mobile connection must not keep the app from opening
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS, null));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    const cached = await caches.match("/");
    return cached || (await network);
  } catch {
    return (await caches.match("/")) || Response.error();
  }
}

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(name)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  const fresh = fetch(req)
    .then((res) => {
      // opaque (no-cors) responses can't be checked: keep only real successes
      if (res.ok) c.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || fresh;
}

/** The page reports its build: cache its files now, drop other builds' files. */
async function adoptBuild(build, urls) {
  const meta = await caches.open(META);
  const prev = await meta.match("/__build");
  const prevBuild = prev ? await prev.text() : null;
  if (prevBuild && prevBuild !== build) await caches.delete(ASSETS);
  const c = await caches.open(ASSETS);
  const same = urls.filter((u) => {
    try {
      const url = new URL(u, self.location.origin);
      return url.origin === self.location.origin && url.pathname.startsWith("/assets/");
    } catch {
      return false;
    }
  });
  await Promise.all(same.map(async (u) => {
    if (!(await c.match(u))) {
      try {
        await c.add(u);
      } catch {
        // offline right now: cached on the next visit
      }
    }
  }));
  await meta.put("/__build", new Response(build));
}

self.addEventListener("message", (e) => {
  const d = e.data;
  if (d && d.type === "build" && typeof d.build === "string" && Array.isArray(d.urls)) {
    e.waitUntil(adoptBuild(d.build, d.urls.filter((u) => typeof u === "string").slice(0, 500)));
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) return; // live only
    if (req.mode === "navigate") return e.respondWith(networkFirstShell(req));
    if (url.pathname.startsWith("/assets/")) return e.respondWith(cacheFirst(req, ASSETS));
    return;
  }
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/@fontsource/")) {
    e.respondWith(staleWhileRevalidate(req, FONTS));
  }
});
