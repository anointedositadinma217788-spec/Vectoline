// Project storage in IndexedDB (300 MB) + Settings › Storage › Clear cache.
// Run: node --import ./bench/loader.mjs bench/check-storage.ts
// IndexedDB is replaced by an in-memory backend (same BigBackend contract).
import type { VecObject } from "../src/canvas/types.ts";

// ---- browser shims (before the stores load: they read storage at import)
class QuotaStorage {
  map = new Map<string, string>();
  quota = 5_000_000; // like a real browser's ~5 MB localStorage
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
const ls = new QuotaStorage();
const g = globalThis as Record<string, unknown>;
g.localStorage = ls;
g.window ??= globalThis;
g.document = { visibilityState: "visible", addEventListener() {}, body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {} }) };
(g.window as Record<string, unknown>).addEventListener ??= () => {};

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

const store = await import("../src/store/appStorage.ts");
const { appStorage, hydrateAppStorage, storageUsage, isBigKey, BIG_BUDGET_CHARS, _resetAppStorage } = store;

class FakeIdb {
  data = new Map<string, string>();
  failPutMany = false;
  async readAll() { return new Map(this.data); }
  async putMany(entries: [string, string][]) {
    if (this.failPutMany) throw new Error("disk full");
    for (const [k, v] of entries) this.data.set(k, v);
  }
  put(k: string, v: string) { this.data.set(k, v); }
  remove(k: string) { this.data.delete(k); }
}

// ---- routing
check("big keys: project files, autosave, index, chats, sessions, brand kits", ["vectoline.doc.abc", "vectoline.doc.v1", "vectoline.doc.v1.backup", "vectoline.library.v1", "gimoo.jimoo.threads.v1", "gimoo.ai.sessions.v1", "vectoline.brand.v1"].every(isBigKey));
check("small keys stay in localStorage (settings, view, open id, dock width)", !["vectoline.settings.v1", "vectoline.view.v1", "vectoline.open.v1", "gimoo.dock.w", "vectoline.bg.models"].some(isBigKey));

// ---- no IndexedDB: exactly the old behaviour
{
  _resetAppStorage(); ls.clear();
  appStorage.setItem("vectoline.doc.x", "1");
  check("local mode writes big keys to localStorage", ls.getItem("vectoline.doc.x") === "1" && storageUsage().mode === "local");
  check("local mode budget is ~5 MB", storageUsage().budget === 5_000_000);
}

// ---- a failed migration copy leaves everything where it was
{
  _resetAppStorage(); ls.clear();
  ls.setItem("vectoline.doc.keep", "payload");
  const be = new FakeIdb();
  be.failPutMany = true;
  const mode = await hydrateAppStorage({ backend: be });
  check("failed copy → stays on localStorage", mode === "local" && storageUsage().mode === "local");
  check("failed copy → nothing removed from localStorage", ls.getItem("vectoline.doc.keep") === "payload");
}

// ---- hydrate + migrate
_resetAppStorage(); ls.clear();
ls.setItem("vectoline.doc.old1", "old project");
ls.setItem("gimoo.jimoo.threads.v1", "[]");
ls.setItem("vectoline.settings.v1", "{\"version\":1}");
const idb = new FakeIdb();
idb.data.set("vectoline.doc.inidb", "already there");
idb.data.set("vectoline.doc.old1", "stale copy");
const mode = await hydrateAppStorage({ backend: idb });
check("hydrates into IndexedDB mode", mode === "idb" && storageUsage().mode === "idb");
check("migration: big keys copied to IndexedDB", idb.data.get("vectoline.doc.old1") === "old project" && idb.data.has("gimoo.jimoo.threads.v1"));
check("migration: localStorage copy wins over a stale IndexedDB one", appStorage.getItem("vectoline.doc.old1") === "old project");
check("migration: big keys freed from localStorage", ls.getItem("vectoline.doc.old1") === null && ls.getItem("gimoo.jimoo.threads.v1") === null);
check("migration: small keys stay in localStorage", ls.getItem("vectoline.settings.v1") !== null && appStorage.getItem("vectoline.settings.v1") === "{\"version\":1}");
check("IndexedDB-only keys are readable", appStorage.getItem("vectoline.doc.inidb") === "already there");
check("keys() lists both places once", appStorage.keys().filter((k) => k === "vectoline.doc.old1").length === 1 && appStorage.keys().includes("vectoline.settings.v1"));
check("budget is 300 MB", storageUsage().budget === BIG_BUDGET_CHARS && BIG_BUDGET_CHARS === 300 * 1024 * 1024);

// writes: memory at once, IndexedDB behind it
appStorage.setItem("vectoline.doc.new", "fresh");
check("write lands in IndexedDB", idb.data.get("vectoline.doc.new") === "fresh" && ls.getItem("vectoline.doc.new") === null);
appStorage.removeItem("vectoline.doc.new");
check("remove lands in IndexedDB", !idb.data.has("vectoline.doc.new") && appStorage.getItem("vectoline.doc.new") === null);

// the user's problem: a design bigger than all of localStorage now saves
{
  const big = "x".repeat(8_000_000); // 8 MB > the old 5 MB limit
  let ok = true;
  try { appStorage.setItem("vectoline.doc.huge", big); } catch { ok = false; }
  check("an 8 MB project saves (the old limit was ~5 MB total)", ok && appStorage.getItem("vectoline.doc.huge")?.length === 8_000_000);
  appStorage.removeItem("vectoline.doc.huge");
}
// budget: past 300 MB throws QuotaExceededError; shrinking is always allowed
{
  const used = storageUsage().chars;
  let threw = "";
  try { appStorage.setItem("vectoline.doc.over", "y".repeat(BIG_BUDGET_CHARS - used + 10)); } catch (e) { threw = (e as Error).name; }
  check("past 300 MB: QuotaExceededError, nothing written", threw === "QuotaExceededError" && appStorage.getItem("vectoline.doc.over") === null);
}

// ---- the library end to end on IndexedDB
const page = { w: 800, h: 600, name: "test", presetId: "custom" };
const rect = (id: string, x = 10): VecObject =>
  ({ id, name: id, kind: "rect", x, y: 10, w: 50, h: 50, rx: 0, rotation: 0, fill: "#ff0000", stroke: "none", strokeWidth: 0, opacity: 100 }) as VecObject;
const { useDoc } = await import("../src/store/doc.ts");
const { useLibrary, cleanLibraryStorage } = await import("../src/store/library.ts");
const { THREADS_KEY } = await import("../src/store/chatFiling.ts");
const { isClearableCache, formatSize } = await import("../src/store/cleanup.ts");
{
  // a design with a big embedded image: 6 MB on its own
  const img = { ...rect("img1"), kind: "image", src: `data:image/png;base64,${"A".repeat(6_000_000)}`, w: 400, h: 300 } as unknown as VecObject;
  useDoc.getState().loadDoc(page, [rect("a"), img]);
  const id = useLibrary.getState().saveCurrent("Big photo design");
  check("library: a 6 MB design saves into the library", !!id && (appStorage.getItem(`vectoline.doc.${id}`)?.length ?? 0) > 6_000_000, String(id));
  check("library: saved file is in IndexedDB, not localStorage", !!idb.data.get(`vectoline.doc.${id}`) && ls.getItem(`vectoline.doc.${id}`) === null);
  useLibrary.getState().goHome();
  check("library: Home works with a 6 MB design", useLibrary.getState().view === "home");
  check("library: the index (project list) lives in IndexedDB", idb.data.has("vectoline.library.v1") && ls.getItem("vectoline.library.v1") === null);
}

// ---- Clear cache
{
  const keepId = useLibrary.getState().entries[0].id;
  appStorage.setItem("vectoline.doc.orphan1", "x".repeat(1000)); // no project points here
  appStorage.setItem("vectoline.doc.v1.backup", "recovery");      // autosave recovery backup: never
  appStorage.setItem(THREADS_KEY, JSON.stringify([
    { id: "t1", docId: keepId, msgs: [] },
    { id: "t2", docId: "gone-project", msgs: [{ text: "x".repeat(500) }] },
    { id: "t3", docId: null, msgs: [] },
    { id: "t4", docId: useLibrary.getState().draftId, msgs: [] },
  ]));
  const r = cleanLibraryStorage();
  check("clear cache: removes files no project points at (orphan1 + the two migrated test files)", r.files === 3 && ["orphan1", "old1", "inidb"].every((k) => appStorage.getItem(`vectoline.doc.${k}`) === null), JSON.stringify(r));
  check("clear cache: keeps every project's file", appStorage.getItem(`vectoline.doc.${keepId}`) !== null);
  check("clear cache: keeps the autosave slot and its recovery backup", appStorage.getItem("vectoline.doc.v1") !== null && appStorage.getItem("vectoline.doc.v1.backup") === "recovery");
  const threads = JSON.parse(appStorage.getItem(THREADS_KEY) ?? "[]") as { id: string }[];
  check("clear cache: drops chats of deleted projects only", r.chats === 1 && threads.map((t) => t.id).join() === "t1,t3,t4", threads.map((t) => t.id).join());
  check("clear cache: reports what it freed", r.chars > 1000);
  check("clear cache twice: nothing left to clear", cleanLibraryStorage().files === 0);
}
check("browser caches: fonts always, AI models only when asked, app shell never",
  isClearableCache("vl-v2-fonts", false) && isClearableCache("vl-v9-fonts", false) && !isClearableCache("transformers-cache", false) &&
  isClearableCache("transformers-cache", true) && !isClearableCache("vl-v2-shell", true) && !isClearableCache("vl-v2-assets", true));
check("sizes read like a person would", formatSize(300 * 1024 * 1024) === "300.0 MB" && formatSize(2048) === "2 KB");

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
