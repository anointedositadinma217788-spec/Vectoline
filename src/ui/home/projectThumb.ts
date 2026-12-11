// Home project previews: rendered from the stored document when a card shows,
// never persisted (no localStorage cost, never stale). Keyed on updatedAt so
// a project edited since the last render rebuilds.
import { objectsToSVG } from "../../canvas/export";
import { readEntryDoc, type LibraryEntry } from "../../store/library";
import { queued, rasterThumb } from "./thumbs";

const cache = new Map<string, { at: string; url: string | null }>();

/** SVG data URL of a project's page; null when it's empty or can't build. */
export function projectThumb(e: LibraryEntry): string | null {
  const hit = cache.get(e.id);
  if (hit && hit.at === e.updatedAt) return hit.url;
  let url: string | null = null;
  try {
    const { page, objects } = readEntryDoc(e);
    if (objects.length > 0) {
      url = `data:image/svg+xml;utf8,${encodeURIComponent(objectsToSVG(objects, page))}`;
    }
  } catch {
    url = null; // a broken preview never breaks home
  }
  cache.set(e.id, { at: e.updatedAt, url });
  return url;
}

const hq = new Map<string, { at: string; url: string | null; p?: Promise<string | null> }>();

/** Full-fidelity preview (real fonts, stock photos) as a blob URL, cached
 *  per edit. Null when empty or it can't render — keep the quick one. */
export function projectThumbHQ(e: LibraryEntry, width = 520): Promise<string | null> {
  const hit = hq.get(e.id);
  if (hit && hit.at === e.updatedAt) return hit.p ?? Promise.resolve(hit.url);
  if (hit?.url) URL.revokeObjectURL(hit.url);
  const at = e.updatedAt;
  const p = queued(async () => {
    try {
      const { page, objects } = readEntryDoc(e);
      return objects.length ? await rasterThumb(objects, page, width) : null;
    } catch {
      return null;
    }
  }).then((url) => {
    const cur = hq.get(e.id);
    if (cur && cur.at === at) hq.set(e.id, { at, url });
    else if (url) URL.revokeObjectURL(url); // edited meanwhile: stale
    return url;
  });
  hq.set(e.id, { at, url: null, p });
  return p;
}

export function cachedProjectThumbHQ(e: LibraryEntry): string | null {
  const hit = hq.get(e.id);
  return hit && hit.at === e.updatedAt && !hit.p ? hit.url : null;
}

/** Cached preview only (no render): lets a card paint at once on re-mount. */
export function cachedProjectThumb(e: LibraryEntry): string | null | undefined {
  const hit = cache.get(e.id);
  return hit && hit.at === e.updatedAt ? hit.url : undefined;
}
