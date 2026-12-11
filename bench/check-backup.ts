// Mobile plan Phase 4 (tasks/plan-2026-10-22-mobile.md): the raster pixel
// cap, the share/download decision, and the whole-library backup round trip.
// Run: node --import ./bench/loader.mjs bench/check-backup.ts
import type { VecObject } from "../src/canvas/types.ts";

// ---- browser shims (before the stores load: they read storage at import)
class MemStorage {
  map = new Map<string, string>();
  quota = Infinity;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) {
    let used = 0;
    for (const [kk, vv] of this.map) if (kk !== k) used += kk.length + vv.length;
    if (used + k.length + v.length > this.quota) throw new Error("QuotaExceededError");
    this.map.set(k, String(v));
  }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}
const ls = new MemStorage();
const g = globalThis as Record<string, unknown>;
g.localStorage = ls;
g.window ??= globalThis;
(g.window as Record<string, unknown>).addEventListener ??= () => {};

const { fitRasterScale, deliveryPath, MAX_RASTER_AREA } = await import("../src/canvas/deliver.ts");
const { useLibrary, libraryBackup, importProjects, localStorageUsage, STORAGE_BUDGET_CHARS } = await import("../src/store/library.ts");
const { isLibraryBackup } = await import("../src/store/persist.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const rect = (id: string, x = 0): VecObject =>
  ({ id, name: id, kind: "rect", x, y: 0, w: 10, h: 10, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100 }) as VecObject;

// ---- 4.1 raster cap
{
  check("small pages keep the requested scale", fitRasterScale(1080, 1080, 3) === 3);
  const s = fitRasterScale(1080, 1920, 3);
  check("Story @3x is reduced under the iOS limit", s < 3 && 1080 * s * 1920 * s <= MAX_RASTER_AREA, String(s));
  const big = fitRasterScale(4800, 4800, 1);
  check("a 4800² page is reduced even at 1x", big < 1 && 4800 * big * 4800 * big <= MAX_RASTER_AREA, String(big));
  check("a generous desktop limit keeps 1920×1080 @3x", fitRasterScale(1920, 1080, 3, 100_000_000) === 3);
}

// ---- 4.2 delivery decision
{
  check("touch + file sharing → share sheet", deliveryPath({ coarse: true, canShareFiles: true }) === "share");
  check("touch without file sharing → download", deliveryPath({ coarse: true, canShareFiles: false }) === "download");
  check("desktop always downloads", deliveryPath({ coarse: false, canShareFiles: true }) === "download");
}

// ---- 4.4 backup round trip
{
  const page = { w: 800, h: 600, name: "Custom", presetId: "custom" } as never;
  const added = importProjects([
    { title: "Poster", page, objects: [rect("a"), rect("b", 20)] },
    { title: "Card", page, objects: [rect("c")] },
  ]);
  check("bulk import adds every project", added === 2 && useLibrary.getState().entries.length === 2);
  check("bulk import opens nothing", useLibrary.getState().openId === null);
  const b = libraryBackup();
  check("backup is recognised as a library backup", isLibraryBackup(b) && b.projects.length === 2);
  check("backup carries full documents", b.projects.find((p) => p.title === "Poster")?.doc.objects.length === 2);
  // restore into an empty library
  ls.clear();
  useLibrary.setState({ entries: [], openId: null });
  const back = importProjects(b.projects.map((p) => ({ title: p.title, page: p.doc.page, objects: p.doc.objects })));
  check("restore brings every project back", back === 2 && useLibrary.getState().entries.map((e) => e.title).sort().join(",") === "Card,Poster");
  // storage full mid-restore: stops cleanly, keeps what landed
  ls.clear();
  useLibrary.setState({ entries: [], openId: null });
  ls.quota = 1200;
  const partial = importProjects(b.projects.map((p) => ({ title: p.title, page: p.doc.page, objects: p.doc.objects })));
  check("storage full stops the restore without throwing", partial < 2, String(partial));
  ls.quota = Infinity;
  check("usage ratio is chars / budget", Math.abs(localStorageUsage().ratio - localStorageUsage().chars / STORAGE_BUDGET_CHARS) < 1e-12);
  check("a single .vl is not a backup", !isLibraryBackup({ version: 1, page, objects: [] }));
}

// ---- 4.5 PWA files
{
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  check("index.html links the manifest", /rel="manifest"/.test(html));
  check("theme-color for both themes", (html.match(/name="theme-color"/g) ?? []).length === 2);
  const m = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
  check("manifest is standalone with 192 + 512 icons", m.display === "standalone" && m.icons.some((i: { sizes: string }) => i.sizes === "512x512") && m.icons.some((i: { sizes: string }) => i.sizes === "192x192"));
  const sw = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  const main0 = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");
  check("service worker never caches /api", /pathname\.startsWith\("\/api\/"\)\) return;/.test(sw));
  check("service worker only deletes its own caches (keeps the AI model cache)", sw.includes('k.startsWith("vl-") && !k.startsWith(VERSION)'));
  check("service worker times out stalled navigations", sw.includes("NAV_TIMEOUT_MS"));
  // the worker registration moved to boot.tsx (main.tsx loads IndexedDB first)
  const main = await readFile(new URL("../src/boot.tsx", import.meta.url), "utf8");
  check("worker registers even when the page finished loading before boot", main.includes("document.readyState === 'complete') registerWorker()"));
  check("page hands the running build's files to the worker", sw.includes('d.type === "build"') && main.includes("postMessage({ type: 'build'"));
  check("service worker registers in production only", /import\.meta\.env\.PROD && 'serviceWorker' in navigator/.test(main));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall backup/delivery checks passed");
