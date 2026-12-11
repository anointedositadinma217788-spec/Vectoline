import { create } from "zustand";
import type { VecObject } from "../canvas/types";
import type { Page } from "./doc";
import { useDoc } from "./doc";
import type { LayoutBlueprint } from "../layout/blueprint";
import { AUTOSAVE_KEY, writeAutosave } from "./autosaveKey";
import { copyProjectChats, dropOrphanChats, dropProjectChats } from "./chatFiling";
import { appStorage, LOCAL_BUDGET_CHARS, storageUsage } from "./appStorage";

export interface LibraryEntry {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  page: Page;
  thumb: string | null;
  doc: { page: Page; objects: VecObject[] };
}

interface LibraryState {
  view: "home" | "editor";
  openId: string | null;
  /** Id of the unsaved canvas: the library adopts it as the entry id on the
   *  first save, so `projectKey()` (what chats are filed under) never changes
   *  for a document. Re-minted whenever the canvas stops being that draft. */
  draftId: string;
  entries: LibraryEntry[];
  setView: (v: "home" | "editor") => void;
  refresh: () => void;
  openEntry: (id: string) => boolean;
  saveCurrent: (title?: string) => string | null;
  /** Ctrl+S: write the live canvas into its project (a new one when none is
   *  open) and stay in the editor. False = nothing could be saved. */
  saveNow: () => boolean;
  /** Date.now() of the last successful saveNow (0 = never): the top bar's
   *  "Saved" note. */
  savedAt: number;
  /** Persist live canvas into the library + legacy autosave, then go home.
   *  Stays in the editor (with an error) when nothing could be saved and
   *  returns why ("full" = 100 projects, "storage" = browser storage full). */
  goHome: () => void | "full" | "storage";
  /** Go Home WITHOUT saving: only after the canvas left the browser another
   *  way (goHomeSafe downloads it as a .vl first). The next canvas is a new
   *  document. */
  leaveHome: () => void;
  /** Call BEFORE replacing the canvas (File > New, Open .vl, New from
   *  template, a fresh AI project): saves the live canvas into its library
   *  entry (or a new one) and detaches, so the next goHome saves the new
   *  canvas as a new project. Editor edits otherwise only live in the shared
   *  autosave slot, which the new canvas overwrites. False = nothing could
   *  be saved; the caller must keep the canvas as it is. */
  stashCanvas: () => boolean;
  /** Forget the open entry without saving (the canvas was already stashed). */
  detach: () => void;
  renameEntry: (id: string, title: string) => void;
  duplicateEntry: (id: string) => void;
  /** Home → Open file: add a validated document as a new project and open
   *  it. Home only — the live canvas is already in the library there.
   *  Returns the new id, or null (library full / storage full). */
  importEntry: (title: string, page: Page, objects: VecObject[], layoutBlueprint?: LayoutBlueprint) => string | null;
  /** Soft delete: the entry leaves the list, its payload stays until the
   *  next delete or reload, so undoDelete can bring it back. */
  deleteEntry: (id: string) => void;
  trash: { entry: LibraryEntry; index: number } | null;
  undoDelete: () => void;
  /** Home → Jimoo hand-off: a prompt typed on Home, sent once by the AI panel
   *  after the editor mounts (in memory only — a reload never re-sends it). */
  pendingPrompt: string | null;
  setPendingPrompt: (text: string | null) => void;
  /** read-and-clear: exactly one consumer sends it */
  takePendingPrompt: () => string | null;
}

const INDEX_KEY = "vectoline.library.v1";
const DOC_PREFIX = "vectoline.doc.";
const LEGACY_KEY = AUTOSAVE_KEY;
/** Set once a library index has existed: the legacy-autosave import must run
 *  only on first boot, or deleting the last project resurrects it. */
const MIGRATED_KEY = "vectoline.library.migrated";
const VIEW_KEY = "vectoline.view.v1";
const OPEN_KEY = "vectoline.open.v1";
/** "<id> <deletedAt ms>" of a soft-deleted entry whose payload is still
 *  stored (purged at a later boot). */
const TRASH_KEY = "vectoline.library.trash";
/** A boot leaves younger trash alone: another tab's Undo may still be up. */
const TRASH_PURGE_AGE_MS = 60_000;
/** Raw text of an index that would not parse (kept; the list is rebuilt). */
const CORRUPT_INDEX_KEY = "vectoline.library.v1.corrupt";
/** A sanity bound on the index, not a storage budget (payloads live in their
 *  own keys). At the cap, new projects are refused — never evicted. */
export const MAX_ENTRIES = 100;

let msgTimer: ReturnType<typeof setTimeout> | undefined;
function libErr(m: string) {
  useDoc.setState({ jimooError: m });
  if (msgTimer) clearTimeout(msgTimer);
  msgTimer = setTimeout(() => {
    if (useDoc.getState().jimooError === m) useDoc.setState({ jimooError: "" });
  }, 6000);
}
const FULL_MSG = `your library is full (${MAX_ENTRIES} projects) — delete one first`;
const STORAGE_MSG = "couldn't save this design to your library (browser storage is full) — use File > Save .vl first";

function readView(): "home" | "editor" {
  try {
    return appStorage.getItem(VIEW_KEY) === "editor" ? "editor" : "home";
  } catch {
    return "home";
  }
}

function writeView(view: "home" | "editor") {
  try {
    appStorage.setItem(VIEW_KEY, view);
  } catch {
    // view persistence is best-effort
  }
}

function readOpenId(): string | null {
  try {
    const v = appStorage.getItem(OPEN_KEY);
    return typeof v === "string" && v ? v : null;
  } catch {
    return null;
  }
}

function writeOpenId(id: string | null) {
  try {
    if (id) appStorage.setItem(OPEN_KEY, id);
    else appStorage.removeItem(OPEN_KEY);
  } catch {
    // ignore
  }
}

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The unsaved canvas's id survives a reload with the canvas itself. */
const DRAFT_KEY = "vectoline.draft.v1";

function readDraftId(): string {
  try {
    const v = appStorage.getItem(DRAFT_KEY);
    if (typeof v === "string" && /^[\w-]{1,64}$/.test(v)) return v;
  } catch {
    // fall through: mint one
  }
  return mintDraftId();
}

function mintDraftId(): string {
  const id = uid();
  try {
    appStorage.setItem(DRAFT_KEY, id);
  } catch {
    // memory only: the chats of this draft won't survive a reload
  }
  return id;
}

/** The key a document's chats are filed under: its library id once saved,
 *  its draft id before (the same value — the first save adopts the draft). */
export function projectKey(s: { openId: string | null; draftId: string } = useLibrary.getState()): string {
  return s.openId ?? s.draftId;
}

/** False while an index that would not parse could not be copied aside:
 *  writeIndex refuses then, so the only copy of its titles survives. */
let indexSafe = true;

/** The stored index; null when there is none (or storage is unavailable). */
function storedIndex(): LibraryEntry[] | null {
  let raw: string | null;
  try {
    raw = appStorage.getItem(INDEX_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LibraryEntry[];
    if (Array.isArray(parsed)) {
      indexSafe = true;
      return parsed
        .filter((e) => e && typeof e.id === "string" && e.doc && e.page)
        .slice(0, MAX_ENTRIES);
    }
  } catch {
    // unreadable: salvage below
  }
  return salvageIndex(raw);
}

function readIndex(): LibraryEntry[] {
  return storedIndex() ?? [];
}

/** An index that won't parse used to read as empty, and the next write
 *  orphaned every project. Keep its raw text aside, then rebuild the list
 *  from the per-doc payloads (titles are lost, the designs are not). */
function salvageIndex(raw: string): LibraryEntry[] {
  try {
    appStorage.setItem(CORRUPT_INDEX_KEY, raw);
    indexSafe = true;
  } catch {
    indexSafe = false;
  }
  const out: LibraryEntry[] = [];
  try {
    for (let i = 0; i < appStorage.length; i++) {
      const k = appStorage.key(i);
      // the boot slot and its backup share the prefix; they are not projects
      if (!k || !k.startsWith(DOC_PREFIX) || k === AUTOSAVE_KEY || k.startsWith(`${AUTOSAVE_KEY}.`)) continue;
      try {
        const d = JSON.parse(appStorage.getItem(k) ?? "") as { page?: Page; objects?: unknown; savedAt?: unknown };
        if (!d?.page || !Array.isArray(d.objects)) continue;
        const at = typeof d.savedAt === "string" ? d.savedAt : new Date(0).toISOString();
        out.push({ id: k.slice(DOC_PREFIX.length), title: "Recovered project", createdAt: at, updatedAt: at, page: d.page, thumb: null, doc: { page: d.page, objects: [] } });
      } catch {
        // an unreadable payload stays where it is
      }
    }
  } catch {
    // storage unavailable
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, MAX_ENTRIES);
}

/** This tab's list as it last read or wrote it: what differs from it is this
 *  tab's own change; anything else in the stored index is another tab's. */
let base: LibraryEntry[] = [];

/** writeIndex used to replace the stored index with this tab's list, so a
 *  project another tab had created since vanished. Re-read and merge: this
 *  tab's adds, edits and deletions win; another tab's new projects, edits,
 *  and deletions of entries this tab never touched are kept. */
function mergeStored(next: LibraryEntry[]): LibraryEntry[] {
  const stored = storedIndex();
  if (!stored) return next;
  const was = new Map(base.map((e) => [e.id, e]));
  const theirs = new Map(stored.map((e) => [e.id, e]));
  const mine = new Set(next.map((e) => e.id));
  const out: LibraryEntry[] = [];
  for (const e of next) {
    if (was.get(e.id) !== e) out.push(e); // added or edited here
    else if (theirs.has(e.id)) out.push(theirs.get(e.id)!); // untouched here: the stored copy is as new or newer
    // untouched here and gone from storage: another tab deleted it
  }
  const foreign = stored.filter((e) => !mine.has(e.id) && !was.has(e.id));
  return [...foreign, ...out];
}

/** Ids whose per-doc payload is known to be in storage (lazy cache). */
const stored = new Map<string, boolean>();
function hasDoc(id: string): boolean {
  let v = stored.get(id);
  if (v === undefined) {
    try {
      v = appStorage.getItem(`${DOC_PREFIX}${id}`) !== null;
    } catch {
      v = false;
    }
    stored.set(id, v);
  }
  return v;
}

/** The index is metadata for Home: an entry's objects live in its per-doc
 *  key. They stay inline only when that key is missing (its write failed),
 *  as the fallback copy. Inline copies of every project blew the quota. */
function slimEntry(e: LibraryEntry): LibraryEntry {
  return hasDoc(e.id) && e.doc.objects.length > 0 ? { ...e, doc: { page: e.doc.page, objects: [] } } : e;
}

/** True when the index landed. An entry whose per-doc write failed keeps its
 *  objects inline (slimEntry), so true also means every payload is stored. */
function writeIndex(entries: LibraryEntry[]): boolean {
  const merged = mergeStored(entries);
  if (!indexSafe) return false;
  // never evict: two tabs adding at the cap at once is refused instead
  if (merged.length > MAX_ENTRIES) return false;
  try {
    appStorage.setItem(MIGRATED_KEY, "1");
  } catch {
    // storage unavailable: the index write below fails the same way
  }
  try {
    appStorage.setItem(INDEX_KEY, JSON.stringify(merged.map(slimEntry)));
    base = entries;
    return true;
  } catch {
    // quota: drop thumbnails and retry once so metadata survives
    try {
      const slim = merged.map((e) => ({ ...slimEntry(e), thumb: null }));
      appStorage.setItem(INDEX_KEY, JSON.stringify(slim));
      base = entries;
      return true;
    } catch {
      return false;
    }
  }
}

/** layoutBlueprint is optional: layout guides used to be dropped on Home →
 *  reopen because the library never stored them. */
function writeDoc(id: string, page: Page, objects: VecObject[], layoutBlueprint?: LayoutBlueprint) {
  try {
    appStorage.setItem(
      `${DOC_PREFIX}${id}`,
      JSON.stringify({ version: 1, page, objects, ...(layoutBlueprint ? { layoutBlueprint } : {}), savedAt: new Date().toISOString() })
    );
    stored.set(id, true);
  } catch {
    // quota: any older payload is now stale, so writeIndex keeps this
    // entry's fresh objects inline as the fallback copy
    stored.set(id, false);
  }
}

function removeDoc(id: string) {
  stored.set(id, false);
  try {
    appStorage.removeItem(`${DOC_PREFIX}${id}`);
  } catch {
    // storage unavailable: nothing to clean
  }
}

function writeTrash(id: string | null) {
  try {
    if (id) appStorage.setItem(TRASH_KEY, `${id} ${Date.now()}`);
    else appStorage.removeItem(TRASH_KEY);
  } catch {
    // a leftover id is purged at the next boot
  }
}

/** Boot: a soft-deleted payload whose undo window closed with the tab. A
 *  young one may still have its Undo up in another tab: a later boot purges it. */
function purgeStaleTrash(entries: LibraryEntry[]) {
  try {
    const raw = appStorage.getItem(TRASH_KEY);
    if (!raw) return;
    const [id, at] = raw.split(" ");
    if (Number(at) > Date.now() - TRASH_PURGE_AGE_MS) return; // (no time = older format: purge)
    if (id && !entries.some((e) => e.id === id)) {
      removeDoc(id);
      dropProjectChats(id);
    }
    appStorage.removeItem(TRASH_KEY);
  } catch {
    // storage unavailable
  }
}

/** Full per-doc payload, falling back to the entry's inline index copy. */
function readDoc(entry: LibraryEntry): { page: Page; objects: VecObject[]; layoutBlueprint?: LayoutBlueprint } {
  try {
    const raw = appStorage.getItem(`${DOC_PREFIX}${entry.id}`);
    if (raw) {
      const parsed = JSON.parse(raw) as { page?: Page; objects?: VecObject[]; layoutBlueprint?: LayoutBlueprint; savedAt?: string };
      // an inline copy newer than the payload means the last per-doc write failed
      const inlineNewer =
        entry.doc.objects.length > 0 && typeof parsed?.savedAt === "string" && entry.updatedAt > parsed.savedAt;
      if (parsed?.page && Array.isArray(parsed.objects) && !inlineNewer) {
        return { page: parsed.page, objects: parsed.objects, layoutBlueprint: parsed.layoutBlueprint };
      }
    }
  } catch {
    // fall back to the index snapshot
  }
  return { page: entry.doc.page, objects: entry.doc.objects };
}

/** One-time migration: legacy single autosave becomes the first library entry. */
function migrateLegacy(): LibraryEntry[] {
  const existing = readIndex();
  if (existing.length > 0) return existing;
  try {
    if (appStorage.getItem(MIGRATED_KEY)) return []; // emptied on purpose
    const raw = appStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { page?: Page; objects?: VecObject[] };
    if (!parsed?.page || !Array.isArray(parsed.objects)) return [];
    const id = uid();
    const now = new Date().toISOString();
    const entry: LibraryEntry = {
      id,
      title: "Untitled project",
      createdAt: now,
      updatedAt: now,
      page: parsed.page,
      thumb: null,
      doc: { page: parsed.page, objects: parsed.objects },
    };
    writeDoc(id, parsed.page, parsed.objects);
    writeIndex([entry]);
    return [entry];
  } catch {
    return [];
  }
}

type Persisted =
  /** created: the canvas became a new entry under its draft id */
  | { ok: true; entries: LibraryEntry[]; id: string; created?: boolean }
  | { ok: false; reason: "full" | "storage" };

/** The boot slot, tagged with the project its canvas belongs to:
 *  restoreAutosave checks the tag against OPEN_KEY, so a reload never pairs
 *  one project's canvas with another project's id. */
function writeCanvasAutosave(projectId: string | null, savedAt = new Date().toISOString()): boolean {
  const st = useDoc.getState();
  return writeAutosave(JSON.stringify({ version: 1, page: st.page, objects: st.objects, layoutBlueprint: st.layoutBlueprint, savedAt, projectId }));
}

/** Flush the live canvas to legacy autosave + library entry. */
function persistCurrentToLibrary(entries: LibraryEntry[], openId: string | null, draftId: string): Persisted {
  const st = useDoc.getState();
  const now = new Date().toISOString();
  const open = openId ? entries.find((e) => e.id === openId) : undefined;
  // a new entry takes the draft's id: the document's chats stay filed under it
  const newId = open || entries.length >= MAX_ENTRIES ? null : entries.some((e) => e.id === draftId) ? uid() : draftId;
  // Legacy autosave first: refresh boots from this even if the library quota
  // fails (quota errors leave the previous autosave intact).
  writeCanvasAutosave(open ? open.id : newId, now);
  if (open) {
    const updated: LibraryEntry = {
      ...open,
      updatedAt: now,
      page: { ...st.page },
      doc: { page: { ...st.page }, objects: [...st.objects] },
    };
    writeDoc(open.id, updated.page, updated.doc.objects, st.layoutBlueprint);
    const next = [updated, ...entries.filter((e) => e.id !== open.id)];
    if (!writeIndex(next)) return { ok: false, reason: "storage" };
    return { ok: true, entries: next, id: open.id };
  }
  if (!newId) return { ok: false, reason: "full" };
  const id = newId;
  const entry: LibraryEntry = {
    id,
    title: "Untitled project",
    createdAt: now,
    updatedAt: now,
    page: { ...st.page },
    thumb: null,
    doc: { page: { ...st.page }, objects: [...st.objects] },
  };
  writeDoc(id, entry.page, entry.doc.objects, st.layoutBlueprint);
  const next = [entry, ...entries];
  if (!writeIndex(next)) {
    removeDoc(id); // orphan: no index entry points at it
    return { ok: false, reason: "storage" };
  }
  return { ok: true, entries: next, id, created: id === draftId };
}

function bootEntries(): LibraryEntry[] {
  const entries = migrateLegacy();
  purgeStaleTrash(entries);
  base = entries;
  return entries;
}

export const useLibrary = create<LibraryState>((set, get) => ({
  view: typeof window === "undefined" ? "home" : readView(),
  openId: typeof window === "undefined" ? null : readOpenId(),
  draftId: typeof window === "undefined" ? uid() : readDraftId(),
  entries: typeof window === "undefined" ? [] : bootEntries(),
  trash: null,

  setView: (view) => {
    writeView(view);
    set({ view });
  },

  refresh: () => {
    const entries = readIndex();
    base = entries;
    set({ entries });
  },

  openEntry: (id) => {
    const entry = get().entries.find((e) => e.id === id);
    if (!entry) return false;
    // Prefer the full per-doc payload; fall back to the index snapshot.
    const { page, objects, layoutBlueprint } = readDoc(entry);
    useDoc.getState().loadDoc(page, objects, layoutBlueprint);
    // the boot slot holds this project before OPEN_KEY names it (the
    // debounced write could fail and reload paired the old canvas with this
    // id). If this write fails too, the slot's tag still names its own
    // project and restoreAutosave loads this one from the library instead.
    if (writeCanvasAutosave(id)) useDoc.getState().markClean();
    writeView("editor");
    writeOpenId(id);
    set({ view: "editor", openId: id });
    return true;
  },

  saveCurrent: (title) => {
    if (get().entries.length >= MAX_ENTRIES) {
      libErr(FULL_MSG);
      return null;
    }
    const st = useDoc.getState();
    const id = uid();
    const now = new Date().toISOString();
    const cleanTitle =
      typeof title === "string" && title.trim()
        ? title.trim().slice(0, 80)
        : `Untitled ${new Date().toLocaleDateString()}`;
    const entry: LibraryEntry = {
      id,
      title: cleanTitle,
      createdAt: now,
      updatedAt: now,
      page: { ...st.page },
      thumb: null,
      doc: { page: { ...st.page }, objects: [...st.objects] },
    };
    writeDoc(id, entry.page, entry.doc.objects, useDoc.getState().layoutBlueprint);
    const next = [entry, ...get().entries];
    // the canvas still opens in the editor; it just isn't in the library yet
    // (goHome retries, and autosave keeps it across a reload)
    const indexed = writeIndex(next);
    if (!indexed) {
      removeDoc(id);
      libErr(STORAGE_MSG);
    }
    writeView("editor");
    writeOpenId(indexed ? id : null);
    set(indexed ? { entries: next, view: "editor", openId: id } : { view: "editor", openId: null });
    return indexed ? id : null;
  },

  savedAt: 0,
  saveNow: () => {
    requestPersistentStorage();
    const r = persistCurrentToLibrary(get().entries, get().openId, get().draftId);
    if (!r.ok) {
      libErr(r.reason === "full" ? FULL_MSG : STORAGE_MSG);
      return false;
    }
    writeOpenId(r.id);
    // the draft became this entry (same key); the next draft gets a new id
    set({ entries: r.entries, openId: r.id, savedAt: Date.now(), ...(r.created ? { draftId: mintDraftId() } : {}) });
    return true;
  },

  stashCanvas: () => {
    const { entries, openId } = get();
    // a blank, never-saved canvas has nothing worth keeping
    if (!openId && useDoc.getState().objects.length === 0) {
      get().detach();
      return true;
    }
    const r = persistCurrentToLibrary(entries, openId, get().draftId);
    if (!r.ok) {
      libErr(r.reason === "full" ? FULL_MSG : STORAGE_MSG);
      return false;
    }
    writeOpenId(null);
    // the canvas that follows is a new document: a new draft (its own chats)
    set({ entries: r.entries, openId: null, draftId: mintDraftId() });
    return true;
  },

  detach: () => {
    writeOpenId(null);
    set({ openId: null, draftId: mintDraftId() });
  },

  goHome: () => {
    const r = persistCurrentToLibrary(get().entries, get().openId, get().draftId);
    if (!r.ok) {
      // leaving would hide the only live copy behind Home; stay put (the
      // Home buttons use goHomeSafe, which hands over a .vl file and leaves)
      libErr(r.reason === "full" ? FULL_MSG : STORAGE_MSG);
      return r.reason;
    }
    writeView("home");
    writeOpenId(r.id);
    set({ entries: r.entries, openId: r.id, view: "home", ...(r.created ? { draftId: mintDraftId() } : {}) });
    // a late async result (image decode, AI reply) must not land on the
    // canvas left behind on Home: landsIn(gen) sees a new document
    useDoc.setState((s) => ({ docGen: s.docGen + 1 }));
  },

  leaveHome: () => {
    // the canvas is already in the user's .vl file: clear it, or the next
    // New / template would try (and fail) to stash it into full storage again
    const doc = useDoc.getState();
    doc.loadDoc({ ...doc.page }, []);
    useDoc.getState().markClean();
    writeView("home");
    writeOpenId(null);
    set({ view: "home", openId: null, draftId: mintDraftId() });
    useDoc.setState((s) => ({ docGen: s.docGen + 1 }));
  },

  renameEntry: (id, title) => {
    const clean = title.trim().slice(0, 80);
    if (!clean) return;
    // updatedAt is the content time: bumping it here made readDoc prefer the
    // in-memory inline copy (no layout grid) over the stored payload
    const next = get().entries.map((e) =>
      e.id === id ? { ...e, title: clean } : e
    );
    writeIndex(next);
    set({ entries: next });
  },

  duplicateEntry: (id) => {
    const src = get().entries.find((e) => e.id === id);
    if (!src) return;
    if (get().entries.length >= MAX_ENTRIES) {
      libErr(FULL_MSG);
      return;
    }
    const nid = uid();
    const now = new Date().toISOString();
    // copy the full per-doc payload (the index copy may be slim) + its grid
    const full = readDoc(src);
    const copy: LibraryEntry = {
      ...src,
      id: nid,
      title: `${src.title} copy`.slice(0, 80),
      createdAt: now,
      updatedAt: now,
      page: { ...full.page },
      doc: { page: { ...full.page }, objects: [...full.objects] },
    };
    writeDoc(nid, copy.page, copy.doc.objects, full.layoutBlueprint);
    const next = [copy, ...get().entries];
    if (!writeIndex(next)) {
      removeDoc(nid);
      libErr("couldn't duplicate — browser storage is full");
      return;
    }
    copyProjectChats(id, nid); // the copy carries its chats too
    set({ entries: next });
  },

  importEntry: (title, page, objects, layoutBlueprint) => {
    if (get().entries.length >= MAX_ENTRIES) {
      libErr(FULL_MSG);
      return null;
    }
    const id = uid();
    const now = new Date().toISOString();
    const entry: LibraryEntry = {
      id,
      title: title.trim().slice(0, 80) || "Untitled project",
      createdAt: now,
      updatedAt: now,
      page: { ...page },
      thumb: null,
      doc: { page: { ...page }, objects: [...objects] },
    };
    writeDoc(id, entry.page, entry.doc.objects, layoutBlueprint);
    const next = [entry, ...get().entries];
    if (!writeIndex(next)) {
      removeDoc(id);
      libErr(STORAGE_MSG);
      return null;
    }
    set({ entries: next });
    get().openEntry(id);
    return id;
  },

  deleteEntry: (id) => {
    const entries = get().entries;
    const index = entries.findIndex((e) => e.id === id);
    if (index < 0) return;
    const next = entries.filter((e) => e.id !== id);
    if (!writeIndex(next)) {
      libErr("couldn't delete — browser storage is unavailable");
      return;
    }
    // one undo slot: the previous soft-deleted payload goes for good now
    const prev = get().trash;
    if (prev) {
      removeDoc(prev.entry.id);
      dropProjectChats(prev.entry.id);
    }
    writeTrash(id);
    const openId = get().openId === id ? null : get().openId;
    writeOpenId(openId);
    set({ entries: next, openId, trash: { entry: entries[index], index } });
  },

  undoDelete: () => {
    const t = get().trash;
    if (!t) return;
    const entries = get().entries;
    if (entries.length >= MAX_ENTRIES) {
      libErr(FULL_MSG);
      return;
    }
    const next = [...entries];
    next.splice(Math.min(t.index, next.length), 0, t.entry);
    if (!writeIndex(next)) {
      libErr("couldn't restore — browser storage is full");
      return;
    }
    writeTrash(null);
    set({ entries: next, trash: null });
  },

  pendingPrompt: null,
  setPendingPrompt: (text) => {
    const clean = typeof text === "string" ? text.trim().slice(0, 2000) : "";
    set({ pendingPrompt: clean || null });
  },
  takePendingPrompt: () => {
    const p = get().pendingPrompt;
    if (p) set({ pendingPrompt: null });
    return p;
  },
}));

// another tab changed the library: show its projects here too (writeIndex
// also merges, for writes that race this event)
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key === INDEX_KEY) useLibrary.getState().refresh();
  });
}

/** Home card previews (and the boot re-pair): an entry's full document, read-only. */
export function readEntryDoc(entry: LibraryEntry): { page: Page; objects: VecObject[]; layoutBlueprint?: LayoutBlueprint } {
  return readDoc(entry);
}

// ---------- backup / restore / storage health (mobile plan 4.4) ----------

export interface BackupProject {
  title: string;
  createdAt: string;
  updatedAt: string;
  doc: { version: 1; page: Page; objects: VecObject[]; layoutBlueprint?: LayoutBlueprint };
}
export interface LibraryBackup {
  kind: "vectoline-library";
  version: 1;
  exportedAt: string;
  projects: BackupProject[];
}

/** Every project in one object: the "Back up all projects" file. Browser
 *  storage can be evicted (iOS deletes it after 7 days without a visit), so
 *  this is the way to keep a whole library safe or move it to another device. */
export function libraryBackup(): LibraryBackup {
  const projects = useLibrary.getState().entries.map((e) => {
    const d = readDoc(e);
    return {
      title: e.title,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      doc: { version: 1 as const, page: d.page, objects: d.objects, ...(d.layoutBlueprint ? { layoutBlueprint: d.layoutBlueprint } : {}) },
    };
  });
  return { kind: "vectoline-library", version: 1, exportedAt: new Date().toISOString(), projects };
}

/** Add validated projects without opening any. Stops at the library cap or
 *  the first storage failure; returns how many landed. */
export function importProjects(items: { title: string; page: Page; objects: VecObject[]; layoutBlueprint?: LayoutBlueprint }[]): number {
  let entries = useLibrary.getState().entries;
  let added = 0;
  for (const it of items) {
    if (entries.length >= MAX_ENTRIES) break;
    const id = uid();
    const now = new Date().toISOString();
    const entry: LibraryEntry = {
      id,
      title: it.title.trim().slice(0, 80) || "Untitled project",
      createdAt: now,
      updatedAt: now,
      page: { ...it.page },
      thumb: null,
      doc: { page: { ...it.page }, objects: [...it.objects] },
    };
    writeDoc(id, entry.page, entry.doc.objects, it.layoutBlueprint);
    const next = [...entries, entry];
    if (!writeIndex(next)) {
      removeDoc(id);
      break;
    }
    entries = next;
    added++;
  }
  useLibrary.setState({ entries });
  return added;
}

/** The old localStorage budget (~5 MB): still the meter when IndexedDB is unavailable. */
export const STORAGE_BUDGET_CHARS = LOCAL_BUDGET_CHARS;

/** Characters the saves use and that as a share of the budget: 300 MB in
 *  IndexedDB (appStorage), or ~5 MB where the browser has no IndexedDB. */
export function localStorageUsage(): { chars: number; ratio: number } {
  const u = storageUsage();
  return { chars: u.chars, ratio: u.ratio };
}

/** Settings > Storage > Clear cache: project files no project points at
 *  (left by crashes, other tabs or older versions) and chats of projects that
 *  are gone. Kept: every listed project, the open one, the unsaved draft and a
 *  delete that can still be undone (here or in another tab). */
export function cleanLibraryStorage(): { files: number; chats: number; chars: number } {
  useLibrary.getState().refresh();
  const { entries, openId, draftId, trash } = useLibrary.getState();
  const keep = new Set<string>(entries.map((e) => e.id));
  if (openId) keep.add(openId);
  keep.add(draftId);
  if (trash) keep.add(trash.entry.id);
  try {
    const pending = appStorage.getItem(TRASH_KEY)?.split(" ")[0];
    if (pending) keep.add(pending);
  } catch {
    // unreadable: nothing extra to keep
  }
  let files = 0;
  let chars = 0;
  for (const k of appStorage.keys()) {
    // the autosave slot ("vectoline.doc.v1") and its recovery backup share the prefix
    if (!k.startsWith(DOC_PREFIX) || k === AUTOSAVE_KEY || k.startsWith(`${AUTOSAVE_KEY}.`)) continue;
    const id = k.slice(DOC_PREFIX.length);
    if (!id || keep.has(id)) continue;
    try {
      chars += k.length + (appStorage.getItem(k)?.length ?? 0);
    } catch {
      // size unknown
    }
    removeDoc(id);
    files++;
  }
  const chats = dropOrphanChats(keep);
  return { files, chats: chats.count, chars: chars + chats.chars };
}

let persistAsked = false;
/** Ask the browser not to evict this site's storage (once per session; a
 *  silent no-op where unsupported or refused). */
export function requestPersistentStorage() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {
    // unsupported
  }
}
