// ============================================================================
// appStorage.ts — where the app's saves live.
//
// localStorage holds only ~5 MB per site, and projects + autosave + chats
// filled it (users got stuck in the editor: "storage full"). The BIG saves —
// project files, the autosave slot, chats, brand kits — now live in IndexedDB
// with a 300 MB budget; small preferences stay in localStorage.
//
// The stores read storage synchronously (some at import), so IndexedDB is
// loaded into memory ONCE at boot (hydrateAppStorage, awaited by main.tsx
// before the app is imported) and every write goes to memory at once and to
// IndexedDB in the background. `appStorage` has the Storage API, so the
// stores just use it instead of localStorage; keys are routed by isBigKey.
//
// - first boot after the update: big keys still in localStorage move into
//   IndexedDB, and are removed from localStorage only after the copy landed
// - no IndexedDB (private mode, very old browsers, node checks): everything
//   stays in localStorage exactly as before
// - other tabs: writes are mirrored over a BroadcastChannel and announced as
//   a "storage" event, so the library's cross-tab refresh keeps working
// ============================================================================

/** The budget users asked for: 300 MB (most designs are ≤ 1 MB). Counted in
 *  stored characters, like the old localStorage meter. */
export const BIG_BUDGET_CHARS = 300 * 1024 * 1024;
/** localStorage allows ~5 MB (≈5.2M UTF-16 chars) per site. */
export const LOCAL_BUDGET_CHARS = 5_000_000;

const BIG_PREFIXES = ["vectoline.doc.", "vectoline.library.v1"];
const BIG_KEYS = new Set(["gimoo.jimoo.threads.v1", "gimoo.ai.sessions.v1", "vectoline.brand.v1"]);
/** Saves that can grow large: project files, autosave + backup, the library
 *  index (thumbnails), chats, AI sessions, brand kits. */
export const isBigKey = (k: string): boolean => BIG_KEYS.has(k) || BIG_PREFIXES.some((p) => k.startsWith(p));

/** Where big keys persist. The default is IndexedDB; checks pass a fake. */
export interface BigBackend {
  readAll(): Promise<Map<string, string>>;
  putMany(entries: [string, string][]): Promise<void>;
  put(key: string, value: string): void;
  remove(key: string): void;
}

const mem = new Map<string, string>();
let memChars = 0;
let backend: BigBackend | null = null;
let channel: BroadcastChannel | null = null;
let writeErrors = 0;

const local = (): Storage | undefined => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined; // some browsers throw on access when storage is blocked
  }
};

function quotaError(): Error {
  const e = new Error("QuotaExceededError: the 300 MB project storage is full");
  e.name = "QuotaExceededError";
  return e;
}

const size = (k: string, v: string | undefined) => (v === undefined ? 0 : k.length + v.length);

function memSet(k: string, v: string | null) {
  memChars -= size(k, mem.get(k));
  if (v === null) mem.delete(k);
  else {
    mem.set(k, v);
    memChars += size(k, v);
  }
}

/** Storage-API view over both places. Use it instead of `localStorage`. */
export const appStorage = {
  getItem(k: string): string | null {
    if (backend && isBigKey(k)) return mem.get(k) ?? null;
    const s = local();
    if (!s) throw new Error("storage unavailable");
    return s.getItem(k);
  },
  setItem(k: string, v: string): void {
    if (backend && isBigKey(k)) {
      const next = memChars - size(k, mem.get(k)) + size(k, v);
      if (next > BIG_BUDGET_CHARS && next > memChars) throw quotaError();
      memSet(k, v);
      backend.put(k, v);
      channel?.postMessage({ k, v });
      return;
    }
    const s = local();
    if (!s) throw new Error("storage unavailable");
    s.setItem(k, v);
  },
  removeItem(k: string): void {
    if (backend && isBigKey(k)) {
      if (!mem.has(k)) return;
      memSet(k, null);
      backend.remove(k);
      channel?.postMessage({ k, v: null });
      return;
    }
    local()?.removeItem(k);
  },
  /** Keys of both places (big ones from memory). */
  keys(): string[] {
    const out: string[] = [];
    const s = local();
    if (s) for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k !== null && !(backend && isBigKey(k))) out.push(k);
    }
    if (backend) out.push(...mem.keys());
    return out;
  },
  get length(): number {
    return this.keys().length;
  },
  key(i: number): string | null {
    return this.keys()[i] ?? null;
  },
};

/** "idb" once IndexedDB holds the big saves; "local" = everything in localStorage. */
export function storageMode(): "idb" | "local" {
  return backend ? "idb" : "local";
}

/** Characters stored, the budget they count against, and the ratio. In idb
 *  mode the small localStorage prefs are left out (they have their own 5 MB). */
export function storageUsage(): { chars: number; budget: number; ratio: number; mode: "idb" | "local"; writeErrors: number } {
  if (backend) return { chars: memChars, budget: BIG_BUDGET_CHARS, ratio: memChars / BIG_BUDGET_CHARS, mode: "idb", writeErrors };
  let chars = 0;
  try {
    const s = local();
    if (s) for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k) chars += k.length + (s.getItem(k)?.length ?? 0);
    }
  } catch {
    // storage unavailable: report empty
  }
  return { chars, budget: LOCAL_BUDGET_CHARS, ratio: chars / LOCAL_BUDGET_CHARS, mode: "local", writeErrors: 0 };
}

// ------------------------------------------------------------- IndexedDB --

const DB_NAME = "vectoline-store";
const STORE = "kv";

const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => {
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error ?? new Error("aborted"));
});

function openIdb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error("indexedDB blocked"));
  });
}

function idbBackend(db: IDBDatabase): BigBackend {
  const fail = () => {
    writeErrors++;
  };
  return {
    async readAll() {
      const tx = db.transaction(STORE, "readonly");
      const st = tx.objectStore(STORE);
      const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
      const out = new Map<string, string>();
      keys.forEach((k, i) => {
        if (typeof k === "string" && typeof vals[i] === "string") out.set(k, vals[i] as string);
      });
      return out;
    },
    async putMany(entries) {
      const tx = db.transaction(STORE, "readwrite");
      const st = tx.objectStore(STORE);
      for (const [k, v] of entries) st.put(v, k);
      await done(tx);
    },
    // one transaction per write: same-store transactions run in order, so
    // the last write of a key always wins
    put(k, v) {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(v, k);
        tx.onerror = fail;
        tx.onabort = fail;
      } catch {
        fail();
      }
    },
    remove(k) {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(k);
        tx.onerror = fail;
      } catch {
        fail();
      }
    },
  };
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/** Load the big saves into memory (and move old localStorage ones over).
 *  Call once, before any store is imported. Never throws: on any problem the
 *  app keeps using localStorage. */
export async function hydrateAppStorage(opts: { backend?: BigBackend; timeoutMs?: number } = {}): Promise<"idb" | "local"> {
  if (backend) return "idb";
  const timeoutMs = opts.timeoutMs ?? 5000;
  try {
    let be = opts.backend;
    if (!be) {
      if (typeof indexedDB === "undefined") return "local";
      be = idbBackend(await withTimeout(openIdb(), timeoutMs));
    }
    const all = await withTimeout(be.readAll(), timeoutMs * 3);
    // big keys still in localStorage: written before this update (or by a
    // boot that fell back to localStorage) — newer than any IndexedDB copy
    const s = local();
    const moved: [string, string][] = [];
    if (s) for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && isBigKey(k)) {
        const v = s.getItem(k);
        if (v !== null) moved.push([k, v]);
      }
    }
    if (moved.length) {
      await withTimeout(be.putMany(moved), timeoutMs * 3);
      for (const [k, v] of moved) all.set(k, v);
      // only now is the copy safe: free the 5 MB area
      for (const [k] of moved) {
        try {
          s?.removeItem(k);
        } catch {
          // stays duplicated; harmless (memory wins while hydrated)
        }
      }
    }
    mem.clear();
    memChars = 0;
    for (const [k, v] of all) memSet(k, v);
    backend = be;
    listenToOtherTabs();
    return "idb";
  } catch {
    return "local";
  }
}

function listenToOtherTabs() {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    channel = new BroadcastChannel("vectoline-store");
    channel.onmessage = (e: MessageEvent<{ k?: unknown; v?: unknown }>) => {
      const { k, v } = e.data ?? {};
      if (typeof k !== "string" || !isBigKey(k) || (v !== null && typeof v !== "string")) return;
      memSet(k, v as string | null);
      // the library refreshes its project list on "storage" events
      if (typeof window !== "undefined" && typeof StorageEvent === "function") {
        try {
          window.dispatchEvent(new StorageEvent("storage", { key: k }));
        } catch {
          // no synthetic events: the next reload shows the change
        }
      }
    };
  } catch {
    channel = null;
  }
}

/** Checks only: back to localStorage mode with nothing in memory. */
export function _resetAppStorage(): void {
  backend = null;
  mem.clear();
  memChars = 0;
  writeErrors = 0;
  channel?.close();
  channel = null;
}
