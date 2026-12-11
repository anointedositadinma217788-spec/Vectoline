// cleanup.ts — Settings > Storage > Clear cache. Removes only what the app
// can rebuild or never needed:
//   - project files no project points at, chats of deleted projects (library)
//   - downloaded catalog fonts (the service worker re-fetches them on use)
//   - optionally, the background-remover AI models (re-downloaded on next use)
// Never touched: projects, the open/unsaved canvas, Undo of a delete, the
// autosave recovery backup, settings, brand kits, the offline app shell.

import { cleanLibraryStorage } from "./library";

const MODELS_READY_KEY = "vectoline.bg.models";

export interface CleanupResult {
  files: number;
  chats: number;
  caches: number;
  /** characters removed from the project storage */
  chars: number;
  /** bytes the browser reports as freed (fonts, models), when it can tell */
  bytes: number | null;
}

async function siteBytes(): Promise<number | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return typeof e?.usage === "number" ? e.usage : null;
  } catch {
    return null;
  }
}

/** Font caches (any app version) and, with models, the transformers.js model cache. */
export function isClearableCache(name: string, models: boolean): boolean {
  if (/^vl-.*-fonts$/.test(name)) return true;
  return models && /transformers/i.test(name);
}

export async function clearCache(opts: { models?: boolean } = {}): Promise<CleanupResult> {
  const before = await siteBytes();
  const lib = cleanLibraryStorage();
  let caches = 0;
  try {
    if (typeof globalThis.caches !== "undefined") {
      for (const name of await globalThis.caches.keys()) {
        if (isClearableCache(name, !!opts.models) && (await globalThis.caches.delete(name))) caches++;
      }
    }
  } catch {
    // Cache Storage unavailable: nothing to clear there
  }
  if (opts.models) {
    try {
      localStorage.removeItem(MODELS_READY_KEY); // the cutout asks to download again
    } catch {
      // private mode
    }
  }
  const after = await siteBytes();
  return { ...lib, caches, bytes: before !== null && after !== null ? Math.max(0, before - after) : null };
}

/** "12.4 MB", "830 KB" (characters ≈ bytes for the JSON the app stores). */
export function formatSize(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
