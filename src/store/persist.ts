import { deliverFile, delivered } from "../canvas/deliver";
import { MAX_CANVAS_OBJECTS, flashStatus, useDoc } from "./doc";
import type { VecObject } from "../canvas/types";
import { isAllowedImageSrc, isGradient } from "../canvas/types";
import type { Page } from "./doc";
import type { LayoutBlueprint } from "../layout/blueprint";
import { AUTOSAVE_KEY as KEY, autosaveLocked, lastAutosaveOk, lockAutosave, unlockAutosave, writeAutosave } from "./autosaveKey";
import { importProjects, libraryBackup, readEntryDoc, useLibrary } from "./library";
import { appStorage } from "./appStorage";

export { autosaveLocked };

const BACKUP_KEY = "vectoline.doc.v1.backup";
const SAVE_DEBOUNCE_MS = 600;
const MAX_IMPORT_BYTES = 16 * 1024 * 1024;
/** a whole-library backup may hold many documents (localStorage caps it near 5 MB anyway) */
const MAX_BACKUP_BYTES = 48 * 1024 * 1024;

const flashErr = (m: string) => flashStatus(m);

interface SavedDoc {
  version: 1;
  page: Page;
  objects: VecObject[];
  layoutBlueprint?: LayoutBlueprint;
  savedAt: string;
}

const VALID_KINDS = new Set([
  "rect",
  "ellipse",
  "line",
  "text",
  "path",
  "polygon",
  "star",
  "image",
]);

function isValidDoc(d: unknown): d is SavedDoc {
  if (!d || typeof d !== "object") return false;
  const v = d as Record<string, unknown>;
  if (v.version !== 1) return false;
  const page = v.page as Record<string, unknown> | undefined;
  if (!page || typeof page.w !== "number" || typeof page.h !== "number") return false;
  if (!Number.isFinite(page.w) || !Number.isFinite(page.h)) return false;
  if (page.w < 72 || page.h < 72 || page.w > 4800 || page.h > 4800) return false;
  if (typeof page.name !== "string" || page.name.length === 0 || page.name.length > 64) return false;
  if (typeof page.presetId !== "string" || page.presetId.length > 64) return false;
  if (!Array.isArray(v.objects)) return false;
  if (v.objects.length > MAX_CANVAS_OBJECTS) return false;
  const seen = new Set<string>();
  const numOk = (n: unknown, lo = -100000, hi = 100000) =>
    typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
  for (const o of v.objects as Record<string, unknown>[]) {
    if (!o || typeof o !== "object") return false;
    if (typeof o.id !== "string" || o.id.length === 0 || o.id.length > 128) return false;
    if (seen.has(o.id)) return false;
    seen.add(o.id);
    if (typeof o.kind !== "string") return false;
    if (!VALID_KINDS.has(o.kind)) return false;
    if (!numOk(o.x) || !numOk(o.y)) return false;
    if (typeof o.w !== "number" || typeof o.h !== "number") return false;
    if (!Number.isFinite(o.w) || !Number.isFinite(o.h)) return false;
    if (o.w < 0 || o.h < 0 || o.w > 10000 || o.h > 10000) return false;
    if (typeof o.rotation !== "undefined" && !numOk(o.rotation, -3600, 3600)) return false;
    if (typeof o.opacity !== "undefined" && !numOk(o.opacity, 0, 100)) return false;
    if (typeof o.strokeWidth !== "undefined" && !numOk(o.strokeWidth, 0, 500)) return false;
    if (typeof o.fill !== "undefined" && typeof o.fill !== "string" && !isGradient(o.fill)) return false;
    // size probe must never throw the validator: circular fills fail closed.
    if (typeof o.fill === "object" && o.fill !== null) {
      try {
        if (JSON.stringify(o.fill).length > 2000) return false;
      } catch {
        return false;
      }
    }
    if (typeof o.stroke !== "undefined" && typeof o.stroke !== "string") return false;
    if (typeof o.strokeCap !== "undefined" && !["butt", "round", "square"].includes(o.strokeCap as string)) return false;
    if (typeof o.strokeJoin !== "undefined" && !["miter", "round", "bevel"].includes(o.strokeJoin as string)) return false;
    if (typeof o.strokeDash !== "undefined") {
      if (!Array.isArray(o.strokeDash) || o.strokeDash.length > 8) return false;
      if (!(o.strokeDash as unknown[]).every((n) => numOk(n, 0, 100))) return false;
    }
    if (typeof o.letterSpacing !== "undefined" && !numOk(o.letterSpacing, -0.2, 1)) return false;
    // line height is clamped on load (normalizeText), only garbage types fail
    if (typeof o.lineHeight !== "undefined" && typeof o.lineHeight !== "number") return false;
    if (typeof o.fill === "string" && o.fill.length > 8_000_000) return false;
    if (typeof o.stroke === "string" && o.stroke.length > 100) return false;
    if (o.kind === "image" && typeof o.src !== "string") return false;
    // images are embedded data URLs or hotlinked Unsplash CDN photos — never
    // an arbitrary remote URL (tracking pixels, mixed content, broken exports)
    if (o.kind === "image" && !isAllowedImageSrc(o.src)) return false;
    if (typeof o.src === "string" && o.src.length > 8_000_000) return false;
    if (typeof o.asset !== "undefined") {
      const asset = o.asset as Record<string, unknown>;
      const https = (value: unknown) => typeof value === "string" && value.length <= 2048 && value.startsWith("https://");
      if (!asset || typeof asset !== "object") return false;
      // "openverse" is legacy (old saved designs); "unsplash" is the live engine
      if (asset.provider !== "openverse" && asset.provider !== "unsplash") return false;
      if (typeof asset.id !== "string" || asset.id.length > 64) return false;
      const required = asset.provider === "unsplash"
        ? ["title", "creator", "source", "license"]
        : ["title", "creator", "source", "license", "licenseVersion"];
      for (const key of required) {
        if (typeof asset[key] !== "string" || asset[key].length > 240) return false;
      }
      if (asset.licenseVersion !== undefined && (typeof asset.licenseVersion !== "string" || asset.licenseVersion.length > 240)) return false;
      if (asset.color !== undefined && !(typeof asset.color === "string" && /^#[0-9a-f]{6}$/i.test(asset.color))) return false;
      if (asset.provider === "unsplash" && !https(asset.creatorUrl)) return false;
      if (!https(asset.page)) return false;
      if (asset.creatorUrl !== undefined && !https(asset.creatorUrl)) return false;
      if (asset.licenseUrl !== undefined && !https(asset.licenseUrl)) return false;
    }
    if (o.kind === "text") {
      if (typeof o.text !== "string" || o.text.length > 20000) return false;
      if (!Array.isArray(o.lines)) return false;
      if ((o.lines as unknown[]).length > 2000) return false;
      for (const l of o.lines as unknown[]) {
        if (typeof l !== "string" || l.length > 5000) return false;
      }
      if (typeof o.fontSize !== "number" || !Number.isFinite(o.fontSize) || o.fontSize < 1 || o.fontSize > 1000) return false;
      if (typeof o.fontFamily !== "undefined" && (typeof o.fontFamily !== "string" || o.fontFamily.length > 64)) return false;
      if (typeof o.outlineOn !== "undefined" && typeof o.outlineOn !== "boolean") return false;
      // align is never a reason to quarantine a save: loadDoc keeps
      // "left"/"center"/"right" and drops anything else (normalizeText)
      if (typeof o.spans !== "undefined") {
        if (!Array.isArray(o.spans) || (o.spans as unknown[]).length > 400) return false;
        for (const sp of o.spans as Record<string, unknown>[]) {
          if (!sp || typeof sp !== "object") return false;
          if (typeof sp.start !== "number" || !Number.isFinite(sp.start)) return false;
          if (typeof sp.end !== "number" || !Number.isFinite(sp.end)) return false;
          if (sp.start < 0 || sp.end <= sp.start) return false;
          if (typeof sp.fill !== "undefined" && (typeof sp.fill !== "string" || sp.fill.length > 100)) return false;
          if (typeof sp.fontFamily !== "undefined" && (typeof sp.fontFamily !== "string" || sp.fontFamily.length > 64)) return false;
          if (typeof sp.fontWeight !== "undefined" && (typeof sp.fontWeight !== "number" || !Number.isFinite(sp.fontWeight))) return false;
          if (typeof sp.fontSize !== "undefined" && (typeof sp.fontSize !== "number" || !Number.isFinite(sp.fontSize) || sp.fontSize < 1 || sp.fontSize > 1000)) return false;
        }
      }
    }
    if (o.kind === "path") {
      if (typeof o.d !== "string" || o.d.length > 500000) return false;
      if (typeof o.nodes !== "undefined") {
        if (!Array.isArray(o.nodes) || (o.nodes as unknown[]).length > 10000) return false;
      }
    }
    if (o.kind === "polygon") {
      if (typeof o.sides !== "number" || !Number.isFinite(o.sides) || o.sides < 3 || o.sides > 24) return false;
    }
    if (o.kind === "star") {
      if (typeof o.points !== "number" || !Number.isFinite(o.points) || o.points < 3 || o.points > 24) return false;
      if (typeof o.innerRatio !== "undefined" && (typeof o.innerRatio !== "number" || !Number.isFinite(o.innerRatio) || o.innerRatio <= 0 || o.innerRatio >= 1)) return false;
    }
  }
  return true;
}

/** Object-list validator for untrusted input (clipboard pastes): the exact
 *  rules a saved document must pass, so a paste can never create a doc the
 *  autosave would later quarantine. */
export function isValidObjectList(objects: unknown): objects is VecObject[] {
  return isValidDoc({ version: 1, page: { w: 1000, h: 1000, name: "clipboard", presetId: "" }, objects });
}

/** The autosave payload, tagged with the project its canvas belongs to (a
 *  .vl file never carries the tag: it is per-browser state). */
const tagged = (doc: SavedDoc, projectId: string | null) => JSON.stringify({ ...doc, projectId });

/** The lock warning: loadDoc and any status line wipe it, so flushAutosave
 *  shows it again while autosave stays paused. */
let lockMsg = "";

/** Copy an unloadable save to BACKUP_KEY. KEY is cleared only when the
 *  backup really landed; otherwise KEY is the only copy, and autosave locks
 *  so the next flush (a small doc that fits the quota) can't replace it.
 *  An older, different backup is never overwritten (File > Recover
 *  downloads and clears it): KEY stays locked instead. */
function quarantine(raw: string, what: string) {
  let backedUp = false;
  let older = false;
  try {
    const prev = appStorage.getItem(BACKUP_KEY);
    older = prev !== null && prev !== raw;
    if (!older) {
      appStorage.setItem(BACKUP_KEY, raw);
      backedUp = true;
    }
  } catch {
    try {
      backedUp = appStorage.getItem(BACKUP_KEY) === raw;
    } catch {
      backedUp = false;
    }
  }
  if (backedUp) {
    try {
      appStorage.removeItem(KEY);
    } catch {
      // the backup is safe even if cleanup fails
    }
    flashErr(`${what} — started fresh (backup kept, File > Recover old autosave… downloads it)`);
    return;
  }
  lockAutosave();
  lockMsg = `${what} and ${older ? "an older backup is still kept" : "storage is full"} — autosave is paused to protect it. File > Recover old autosave… downloads it.`;
  // no timer: this must stay up until the user acts on it
  useDoc.setState({ jimooError: lockMsg });
}

/** True when an earlier quarantined save is waiting in BACKUP_KEY. */
export function hasAutosaveBackup(): boolean {
  try {
    return appStorage.getItem(BACKUP_KEY) !== null;
  } catch {
    return false;
  }
}

/** Boot: the canvas must belong to the project OPEN_KEY names, or the next
 *  Home/save writes it into the wrong project (blank A4 over a project whose
 *  autosave was quarantined; A's canvas into B after B's first write failed).
 *  On a mismatch the named project loads from its library copy — the canvas
 *  the slot held is already in its own project (every OPEN_KEY change saves
 *  the canvas first). With no such project the canvas stays, unattached.
 *  `projectId` undefined = a slot written before tags: trusted as before. */
function pairOpenProject(restored: boolean, projectId?: unknown) {
  const lib = useLibrary.getState();
  if (!lib.openId || (restored && (projectId === undefined || projectId === lib.openId))) return;
  const entry = lib.entries.find((e) => e.id === lib.openId);
  try {
    if (entry) {
      const d = readEntryDoc(entry);
      // loadDoc clears the status line: keep a quarantine message up
      const msg = useDoc.getState().jimooError;
      useDoc.getState().loadDoc(d.page, d.objects, d.layoutBlueprint);
      if (msg) useDoc.setState({ jimooError: msg });
      return;
    }
  } catch {
    // unloadable library copy: detach below
  }
  lib.detach();
}

/** Load autosaved doc once at boot. Returns true when something was restored. */
export function restoreAutosave(): boolean {
  const restored = restoreSlot();
  pairOpenProject(restored.ok, restored.projectId);
  return restored.ok;
}

function restoreSlot(): { ok: boolean; projectId?: unknown } {
  let raw: string | null = null;
  try {
    raw = appStorage.getItem(KEY);
  } catch {
    // storage itself is unavailable; preserve whatever remains untouched
    return { ok: false };
  }
  if (!raw) return { ok: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    quarantine(raw, "autosave could not be read");
    return { ok: false };
  }
  // Never delete a large-but-valid doc as "corrupt": quarantine instead.
  if (!isValidDoc(parsed)) {
    quarantine(raw, "autosave was corrupt");
    return { ok: false };
  }
  try {
    useDoc.getState().loadDoc(parsed.page, parsed.objects, parsed.layoutBlueprint);
    return { ok: true, projectId: (parsed as { projectId?: unknown }).projectId };
  } catch {
    quarantine(raw, "autosave could not be restored");
    return { ok: false };
  }
}

/** Download the quarantined save (the raw KEY value), then let autosave
 *  resume. Unlocked, it downloads the backup copy instead and clears it
 *  once the file has really left. Returns false when there was nothing to
 *  recover. */
export async function downloadQuarantinedAutosave(): Promise<boolean> {
  if (typeof document === "undefined" || typeof URL === "undefined") return false;
  if (!autosaveLocked()) {
    let backup: string | null = null;
    try {
      backup = appStorage.getItem(BACKUP_KEY);
    } catch {
      backup = null;
    }
    if (!backup) {
      flashErr("nothing to recover");
      return false;
    }
    if (!delivered(await saveBlob(new Blob([backup], { type: "application/json" }), "recovered-autosave.vl.json"))) {
      flashErr("old autosave not saved — it's still kept, try Recover again");
      return false;
    }
    try {
      appStorage.removeItem(BACKUP_KEY);
    } catch {
      // still listed under Recover; downloading it again is harmless
    }
    flashErr("old autosave downloaded");
    return true;
  }
  let raw: string | null = null;
  try {
    raw = appStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  // autosave stays locked until the file has really left: unlocking first let
  // a cancelled share sheet hand the only copy to the next autosave write
  if (raw && !delivered(await saveBlob(new Blob([raw], { type: "application/json" }), "recovered-autosave.vl.json"))) {
    flashErr("old autosave not saved — autosave stays paused, try Recover again");
    return false;
  }
  unlockAutosave();
  lockMsg = "";
  flashErr(raw ? "old autosave downloaded — autosave is back on" : "nothing to recover — autosave is back on");
  return !!raw;
}

function saveBlob(blob: Blob, name: string) {
  // phones: the share sheet (Save to Files / send); elsewhere a download.
  // A share that needs a fresh tap falls back to a download (deliverFile default).
  return deliverFile(blob, name);
}

let timer: number | undefined;
let unsub: (() => void) | null = null;
let autosaveWired = false;
function onVisHide() {
  if (document.visibilityState === "hidden") flushAutosave();
}

function flushAutosave() {
  // locked: KEY holds an unrecovered save — stay dirty, write nothing, and
  // say so again if the warning was wiped (an open, any status line)
  if (autosaveLocked()) {
    if (lockMsg && !useDoc.getState().jimooError) useDoc.setState({ jimooError: lockMsg });
    return;
  }
  try {
    const st = useDoc.getState();
    if (!st.dirty) return;
    const doc: SavedDoc = {
      version: 1,
      page: st.page,
      objects: st.objects,
      layoutBlueprint: st.layoutBlueprint,
      savedAt: new Date().toISOString(),
    };
    if (!writeAutosave(tagged(doc, useLibrary.getState().openId))) throw new Error("quota");
    st.markClean();
  } catch {
    // Keep the editor usable, but tell the user this change did not autosave.
    flashErr("autosave failed — download the document to keep this change");
  }
}

/** Subscribe to objects/page and debounce-write to localStorage. */
export function startAutosave() {
  // headless-safe: DOM sync is a browser-only concern, never throw in node.
  if (typeof window === "undefined" || typeof document === "undefined") return;
  // HMR-safe: never double-subscribe
  if (unsub) unsub();
  unsub = useDoc.subscribe((s, prev) => {
    if (s.objects === prev.objects && s.page === prev.page && s.layoutBlueprint === prev.layoutBlueprint) return;
    if (!s.dirty) s.setDirty(true);
    window.clearTimeout(timer);
    timer = window.setTimeout(flushAutosave, SAVE_DEBOUNCE_MS);
  });
  if (autosaveWired) return;
  autosaveWired = true;
  // Closing within the debounce window must not lose work
  window.addEventListener("beforeunload", flushAutosave);
  document.addEventListener("visibilitychange", onVisHide);
}

function currentDoc(): SavedDoc {
  const st = useDoc.getState();
  return {
    version: 1,
    page: st.page,
    objects: st.objects,
    layoutBlueprint: st.layoutBlueprint,
    savedAt: new Date().toISOString(),
  };
}

/** "Summer poster.vl.json" for the open project ("untitled" when none):
 *  titleFromFileName turns it back into the same title on Open file. */
export function vlFileName(title: string | undefined): string {
  const printable = [...(title ?? "")].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  const safe = printable.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${!safe || safe === "Untitled project" ? "untitled" : safe}.vl.json`;
}

function openTitle(): string | undefined {
  const { entries, openId } = useLibrary.getState();
  return entries.find((e) => e.id === openId)?.title;
}

/** Ctrl+S: save the live canvas into its library project, stay in the editor. */
export function saveProject(): boolean {
  if (!useLibrary.getState().saveNow()) return false;
  // saveNow also wrote the autosave slot; when that write was refused
  // (locked) or failed (quota), stay dirty so the flush keeps retrying
  if (lastAutosaveOk()) useDoc.getState().markClean();
  return true;
}

/** Still the canvas `doc` was taken from? Edits made while a picker or share
 *  sheet was open must not be marked clean (or overwritten in the slot). */
function unchangedSince(doc: SavedDoc): boolean {
  const st = useDoc.getState();
  return st.objects === doc.objects && st.page === doc.page && st.layoutBlueprint === doc.layoutBlueprint;
}

export async function downloadVL(): Promise<boolean> {
  // headless-safe: downloads need a DOM; never throw in node.
  if (typeof document === "undefined" || typeof URL === "undefined") return false;
  const doc = currentDoc();
  const slot = writeAutosave(tagged(doc, useLibrary.getState().openId));
  const out = await saveBlob(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), vlFileName(openTitle()));
  // clean only when the file really exists: a closed share sheet saved nothing
  if (!delivered(out)) return false;
  if (slot && unchangedSince(doc)) useDoc.getState().markClean();
  return true;
}

/** The Home buttons. When browser storage is full the library save fails and
 *  goHome stays in the editor — which trapped users with no way out. Instead:
 *  hand them the design as a .vl file, then go Home (projects can be deleted
 *  there to free space). A cancelled save sheet keeps them in the editor. */
export async function goHomeSafe(): Promise<void> {
  if (useLibrary.getState().goHome() !== "storage") return;
  if (!(await downloadVL())) return; // goHome already showed why it stayed
  useLibrary.getState().leaveHome();
  flashStatus("Browser storage is full, so this design was downloaded as a .vl file instead of saved here. Delete old projects to free space, then open the file again.", 12000);
}

// File System Access API (Chromium): the first save asks where, later saves
// of the same project overwrite that file. Elsewhere: a plain download.
interface WritableHandle {
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
}
type SavePicker = (opts: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<WritableHandle>;
let savedFile: { projectId: string; handle: WritableHandle } | null = null;

/** Ctrl+Shift+S / File > Save .vl file. */
export async function saveVLFile(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) return downloadVL();
  const projectId = useLibrary.getState().openId;
  const doc = currentDoc();
  try {
    let handle = projectId && savedFile?.projectId === projectId ? savedFile.handle : null;
    if (!handle) {
      handle = await picker({
        suggestedName: vlFileName(openTitle()),
        types: [{ description: "Vectorline document", accept: { "application/json": [".json", ".vl"] } }],
      });
    }
    const w = await handle.createWritable();
    await w.write(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
    await w.close();
    // an untitled canvas never reuses a handle: the next one is a different design
    savedFile = projectId ? { projectId, handle } : null;
    // edited while the picker was open: the debounced flush owns the slot
    if (unchangedSince(doc) && writeAutosave(tagged(doc, useLibrary.getState().openId))) useDoc.getState().markClean();
    flashErr("saved to your device");
    return true;
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return false; // picker cancelled
    savedFile = null; // moved/deleted/permission revoked: ask again next time
    flashErr("couldn't write the file — try Save .vl file again");
    return false;
  }
}

export type ParsedVL = { ok: true; doc: SavedDoc } | { ok: false; error: string };

/** Read + validate a .vl file without touching the canvas or the library. */
export async function parseVLFile(file: File): Promise<ParsedVL> {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "document is too large to open safely (16 MB max)" };
  try {
    const parsed: unknown = JSON.parse(await file.text());
    return isValidDoc(parsed) ? { ok: true, doc: parsed } : { ok: false, error: "not a valid .vl file" };
  } catch {
    return { ok: false, error: "could not open that file" };
  }
}

/** Project title from a file name: "Summer poster.vl.json" → "Summer poster". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.(vl\.json|vl|json)$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return !base || base.toLowerCase() === "untitled" ? "Untitled project" : base.slice(0, 80);
}

/** Home → Open file: the file becomes a new library project, then opens.
 *  Returns an error message, or null when the project opened. */
export async function importVLFile(file: File): Promise<string | null> {
  const r = await parseVLFile(file);
  if (!r.ok) return r.error;
  const { page, objects, layoutBlueprint } = r.doc;
  return useLibrary.getState().importEntry(titleFromFileName(file.name), page, objects, layoutBlueprint)
    ? null
    : useDoc.getState().jimooError || "couldn't add this file to your library — browser storage is full";
}

export async function openVLFile(file: File): Promise<boolean> {
  try {
    const r = await parseVLFile(file);
    if (!r.ok) {
      flashErr(r.error);
      return false;
    }
    const parsed = r.doc;
    // the open canvas goes to the library first, or its edits are lost
    if (!useLibrary.getState().stashCanvas()) return false;
    // Save before swapping the live canvas (compact, not the pretty-printed
    // file). A quota error still opens the file — the user holds it on disk,
    // and the failed write left the previous autosave intact and recoverable.
    const saved = writeAutosave(tagged(parsed, null));
    useDoc.getState().loadDoc(parsed.page, parsed.objects, parsed.layoutBlueprint);
    if (!saved) flashErr("opened, but it's too large for browser autosave — keep the .vl file");
    return true;
  } catch {
    flashErr("could not open that file");
    return false;
  }
}

/** File > Back up all projects: one JSON file with every library project. */
export async function downloadLibraryBackup(): Promise<{ count: number; ok: boolean }> {
  if (typeof document === "undefined") return { count: 0, ok: false };
  // from the editor, the open canvas joins its project first so the backup is
  // current; on Home the canvas is not the person's work (a deleted or blank
  // doc) and saving it would add an unwanted "Untitled project"
  if (useLibrary.getState().view === "editor") useLibrary.getState().saveNow();
  const b = libraryBackup();
  const day = new Date().toISOString().slice(0, 10);
  const out = await saveBlob(new Blob([JSON.stringify(b)], { type: "application/json" }), `vectorline-backup-${day}.vl-library.json`);
  return { count: b.projects.length, ok: delivered(out) };
}

/** UI wrapper: run the backup and say what happened. */
export async function backupWithStatus(): Promise<void> {
  const r = await downloadLibraryBackup();
  flashStatus(r.ok ? `backup of ${r.count} project${r.count === 1 ? "" : "s"} saved` : "backup not saved", 3000);
}

/** True when parsed JSON is a library backup (not a single .vl document). */
export function isLibraryBackup(v: unknown): v is { kind: "vectoline-library"; projects: unknown[] } {
  return !!v && typeof v === "object" && (v as { kind?: unknown }).kind === "vectoline-library" && Array.isArray((v as { projects?: unknown }).projects);
}

/** Home → Open file: a single .vl document opens as a new project; a library
 *  backup restores every valid project in it (none opened). */
export async function importAnyFile(file: File): Promise<{ error: string | null; note: string | null }> {
  if (file.size > MAX_BACKUP_BYTES) return { error: "file is too large to open safely", note: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { error: "could not open that file", note: null };
  }
  if (!isLibraryBackup(parsed)) {
    const err = await importVLFile(file);
    return { error: err, note: null };
  }
  const items: { title: string; page: Page; objects: VecObject[]; layoutBlueprint?: LayoutBlueprint }[] = [];
  let bad = 0;
  for (const p of parsed.projects) {
    const doc = (p as { doc?: unknown })?.doc;
    const title = typeof (p as { title?: unknown })?.title === "string" ? (p as { title: string }).title : "Restored project";
    if (isValidDoc(doc)) items.push({ title, page: doc.page, objects: doc.objects, layoutBlueprint: doc.layoutBlueprint });
    else bad++;
  }
  if (items.length === 0) return { error: "no valid projects in that backup", note: null };
  const added = importProjects(items);
  const missed = items.length - added + bad;
  if (added === 0) return { error: useDoc.getState().jimooError || "couldn't restore — browser storage or the library is full", note: null };
  return { error: null, note: `restored ${added} project${added === 1 ? "" : "s"}${missed ? ` · ${missed} skipped (invalid, or storage full)` : ""}` };
}
