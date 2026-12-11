// Persistence regressions: autosave restore/quarantine, library stash before
// the canvas is replaced, storage-full handling, soft delete + undo.
// Run: node --import ./bench/loader.mjs bench/check-persist.ts
import type { VecObject } from "../src/canvas/types.ts";

// ---- browser shims (before the stores load: they read storage at import)
class QuotaStorage {
  map = new Map<string, string>();
  /** total chars allowed; writes past it throw like a real QuotaExceededError */
  quota = Infinity;
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) {
    let used = 0;
    for (const [kk, vv] of this.map) if (kk !== k) used += vv.length;
    if (used + v.length > this.quota) throw new Error("QuotaExceededError");
    this.map.set(k, String(v));
  }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}
const ls = new QuotaStorage();
const g = globalThis as Record<string, unknown>;
g.localStorage = ls;
g.window ??= globalThis;
const downloads: string[] = [];
g.document = {
  visibilityState: "visible",
  addEventListener() {},
  body: { appendChild() {} },
  createElement: () => {
    const a = { href: "", download: "", click() { downloads.push(a.download); }, remove() {} };
    return a;
  },
};
(g.window as Record<string, unknown>).addEventListener ??= () => {};

const { useDoc } = await import("../src/store/doc.ts");
const { useLibrary, MAX_ENTRIES } = await import("../src/store/library.ts");
const persist = await import("../src/store/persist.ts");
const { autosaveLocked } = await import("../src/store/autosaveKey.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEY = "vectoline.doc.v1";
const BACKUP = "vectoline.doc.v1.backup";
const page = { w: 800, h: 600, name: "test", presetId: "custom" };
const rect = (id: string, x = 10): VecObject =>
  ({ id, name: id, kind: "rect", x, y: 10, w: 50, h: 50, rx: 0, rotation: 0, fill: "#ff0000", stroke: "none", strokeWidth: 0, opacity: 100 }) as VecObject;
const savedDoc = (objects: VecObject[]) => JSON.stringify({ version: 1, page, objects, savedAt: new Date().toISOString() });
const payload = (id: string) => JSON.parse(ls.getItem(`vectoline.doc.${id}`) ?? "null") as { objects: VecObject[] } | null;
const ids = (objs: VecObject[]) => objs.map((o) => o.id).join(",");
const resetLib = () => useLibrary.setState({ entries: [], openId: null, view: "editor", trash: null });

// ---- 0.1 stash: editor edits reach the open project before the canvas is replaced
{
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("a1")]);
  const id = useLibrary.getState().saveCurrent("A")!;
  useDoc.getState().addObject(rect("a2", 100)); // edit after opening
  check("stash succeeds", useLibrary.getState().stashCanvas() === true);
  check("open project payload holds the new edit", ids(payload(id)?.objects ?? []) === "a1,a2", JSON.stringify(payload(id)));
  check("stash detaches", useLibrary.getState().openId === null);
  useDoc.getState().newDoc();
  check("project A still lists after File > New", useLibrary.getState().entries.some((e) => e.id === id));
}
{
  // an unsaved, non-empty canvas becomes a new project instead of vanishing
  ls.clear(); resetLib();
  useDoc.getState().loadDoc(page, [rect("u1")]);
  const before = useLibrary.getState().entries.length;
  check("unsaved canvas stashes as a new entry", useLibrary.getState().stashCanvas() && useLibrary.getState().entries.length === before + 1);
  // a blank never-saved canvas adds nothing
  useDoc.getState().loadDoc(page, []);
  const n = useLibrary.getState().entries.length;
  check("blank unsaved canvas adds no entry", useLibrary.getState().stashCanvas() && useLibrary.getState().entries.length === n);
}
{
  // storage full: stash refuses, the canvas and open id stay as they were
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("f1")]);
  const id = useLibrary.getState().saveCurrent("F")!;
  useDoc.getState().addObject(rect("f2", 100));
  ls.quota = 0;
  check("stash refuses when nothing can be written", useLibrary.getState().stashCanvas() === false);
  check("refused stash keeps the open id", useLibrary.getState().openId === id);
  check("refused stash reports it", /storage is full/.test(useDoc.getState().jimooError), useDoc.getState().jimooError);
  useLibrary.getState().goHome();
  check("goHome stays in the editor when nothing saved", useLibrary.getState().view === "editor");
  ls.quota = Infinity;
  useLibrary.getState().goHome();
  check("goHome works once storage frees up", useLibrary.getState().view === "home" && ids(payload(id)?.objects ?? []) === "f1,f2");
}
{
  // storage full: the Home button must not trap the user — the design leaves
  // as a .vl download, then Home opens (live report 2026-12-04, Vercel)
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("h1")]);
  useLibrary.getState().saveCurrent("H");
  useDoc.getState().addObject(rect("h2", 100));
  ls.quota = 0;
  const before = downloads.length;
  await persist.goHomeSafe();
  check("goHomeSafe (storage full): downloads the design as .vl", downloads.length === before + 1 && /\.vl\.json$/.test(downloads.at(-1) ?? ""), downloads.join(","));
  check("goHomeSafe (storage full): goes Home anyway", useLibrary.getState().view === "home" && useLibrary.getState().openId === null);
  check("goHomeSafe (storage full): canvas cleared so New/templates aren't blocked", useDoc.getState().objects.length === 0 && useLibrary.getState().stashCanvas() === true);
  check("goHomeSafe (storage full): says why", /downloaded as a \.vl file/.test(useDoc.getState().jimooError), useDoc.getState().jimooError);
  ls.quota = Infinity;
  useDoc.getState().loadDoc(page, [rect("h3")]);
  await persist.goHomeSafe();
  check("goHomeSafe with room: a normal save, no download", downloads.length === before + 1 && useLibrary.getState().view === "home");
}

// ---- 0.3 library cap: refuse, never evict
{
  ls.clear(); ls.quota = Infinity; resetLib();
  const now = new Date().toISOString();
  const full = Array.from({ length: MAX_ENTRIES }, (_, i) => ({
    id: `e${i}`, title: `E${i}`, createdAt: now, updatedAt: now, page, thumb: null, doc: { page, objects: [] },
  }));
  useLibrary.setState({ entries: full });
  useDoc.getState().loadDoc(page, [rect("x")]);
  check("saveCurrent at the cap returns null", useLibrary.getState().saveCurrent("over") === null);
  check("no project was evicted", useLibrary.getState().entries.length === MAX_ENTRIES && useLibrary.getState().entries.at(-1)!.id === `e${MAX_ENTRIES - 1}`);
  check("stash of an unsaved canvas at the cap refuses", useLibrary.getState().stashCanvas() === false);
  check("cap message names the limit", /library is full/.test(useDoc.getState().jimooError), useDoc.getState().jimooError);
}

// ---- 0.4 soft delete + undo
{
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("d1")]);
  const a = useLibrary.getState().saveCurrent("A")!;
  useLibrary.getState().goHome();
  useDoc.getState().loadDoc(page, [rect("d2")]);
  const b = useLibrary.getState().saveCurrent("B")!;
  useLibrary.getState().goHome();
  useLibrary.getState().deleteEntry(a);
  check("delete removes from the list", !useLibrary.getState().entries.some((e) => e.id === a));
  check("delete keeps the payload for undo", payload(a) !== null);
  useLibrary.getState().undoDelete();
  check("undo restores the entry", useLibrary.getState().entries.some((e) => e.id === a) && useLibrary.getState().trash === null);
  check("undo restores the original position", useLibrary.getState().entries.map((e) => e.id).join() === [b, a].join());
  check("restored project opens with its objects", useLibrary.getState().openEntry(a) && ids(useDoc.getState().objects) === "d1");
  useLibrary.getState().goHome();
  useLibrary.getState().deleteEntry(a);
  useLibrary.getState().deleteEntry(b);
  check("second delete purges the first payload", payload(a) === null && payload(b) !== null);
  check("trash id is persisted for boot cleanup", (ls.getItem("vectoline.library.trash") ?? "").startsWith(`${b} `));
}

// ---- 0.2 restore + quarantine
{
  ls.clear(); ls.quota = Infinity;
  ls.setItem(KEY, savedDoc([rect("r1"), rect("r2")]));
  check("valid autosave restores", persist.restoreAutosave() && ids(useDoc.getState().objects) === "r1,r2");
}
{
  ls.clear(); ls.quota = Infinity;
  ls.setItem(KEY, "{not json");
  check("unreadable autosave is not restored", persist.restoreAutosave() === false);
  check("unreadable autosave is moved to the backup", ls.getItem(BACKUP) === "{not json" && ls.getItem(KEY) === null);
  check("not locked when the backup landed", !autosaveLocked());
}
{
  ls.clear(); ls.quota = Infinity;
  const bad = JSON.stringify({ version: 1, page, objects: [{ id: "x", kind: "nope" }] });
  ls.setItem(KEY, bad);
  ls.quota = bad.length + 10; // room for KEY only: the backup write fails
  check("corrupt autosave with a failed backup is not restored", persist.restoreAutosave() === false);
  check("KEY kept when the backup failed", ls.getItem(KEY) === bad);
  check("autosave locks", autosaveLocked());
  check("message does not claim a backup", !/backup kept/.test(useDoc.getState().jimooError) && /paused/.test(useDoc.getState().jimooError), useDoc.getState().jimooError);
  persist.startAutosave();
  useDoc.getState().loadDoc(page, []);
  useDoc.getState().addObject(rect("tiny"));
  await sleep(750);
  check("locked autosave never overwrites the quarantined save", ls.getItem(KEY) === bad);
  check("document stays dirty while locked", useDoc.getState().dirty === true);
  check("the paused warning comes back after loadDoc wiped it", /paused/.test(useDoc.getState().jimooError), useDoc.getState().jimooError);
  check("recover downloads the old save", (await persist.downloadQuarantinedAutosave()) && downloads.at(-1) === "recovered-autosave.vl.json");
  check("recover unlocks autosave", !autosaveLocked());
  ls.quota = Infinity; // the stub quota only fit `bad`; the new doc is bigger
  useDoc.getState().addObject(rect("tiny2", 200));
  await sleep(750);
  check("autosave resumes after recovery", (ls.getItem(KEY) ?? "").includes("tiny2"));
}

// ---- .vl open: bad input leaves the open document untouched
{
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("keep")]);
  const open = useLibrary.getState().saveCurrent("Keep")!;
  const fakeFile = (text: string, size = text.length) => ({ size, text: async () => text }) as unknown as File;
  check("oversized .vl refused", (await persist.openVLFile(fakeFile("{}", 17 * 1024 * 1024))) === false);
  check("invalid .vl refused", (await persist.openVLFile(fakeFile("{\"version\":1}"))) === false);
  check("refused opens leave the canvas and project alone", ids(useDoc.getState().objects) === "keep" && useLibrary.getState().openId === open);
  useDoc.getState().addObject(rect("keep2", 120));
  check("valid .vl opens", await persist.openVLFile(fakeFile(savedDoc([rect("v1")]))));
  check("…after stashing the previous project's edits", ids(payload(open)?.objects ?? []) === "keep,keep2" && useLibrary.getState().openId === null);
  check("…and the new doc is the canvas", ids(useDoc.getState().objects) === "v1");
}

// ---- Home → Open file: a .vl becomes a new library project and opens
{
  ls.clear(); ls.quota = Infinity; resetLib();
  const named = (text: string, name: string, size = text.length) => ({ name, size, text: async () => text }) as unknown as File;
  check("title from file name", persist.titleFromFileName("Summer_poster.vl.json") === "Summer poster" && persist.titleFromFileName("untitled.vl.json") === "Untitled project");
  check("invalid file reports an error", (await persist.importVLFile(named("not json", "x.vl"))) === "could not open that file");
  check("oversized file refused", typeof (await persist.importVLFile(named("{}", "x.vl", 17 * 1024 * 1024))) === "string");
  check("refused imports add nothing", useLibrary.getState().entries.length === 0);
  const err = await persist.importVLFile(named(savedDoc([rect("imp")]), "Gala invite.vl.json"));
  const lib = useLibrary.getState();
  check("valid file imports", err === null && lib.entries.length === 1 && lib.entries[0].title === "Gala invite");
  check("…opens it in the editor", lib.view === "editor" && lib.openId === lib.entries[0].id && ids(useDoc.getState().objects) === "imp");
  check("…with its payload stored", ids(payload(lib.entries[0].id)?.objects ?? []) === "imp");
  useLibrary.setState({ entries: Array.from({ length: MAX_ENTRIES }, (_, i) => ({ ...lib.entries[0], id: `f${i}` })) });
  check("full library refuses the import", typeof (await persist.importVLFile(named(savedDoc([rect("x")]), "x.vl"))) === "string" && useLibrary.getState().entries.length === MAX_ENTRIES);
}

// ---- Home card previews render from the stored doc and follow edits
{
  ls.clear(); ls.quota = Infinity; resetLib();
  const { projectThumb } = await import("../src/ui/home/projectThumb.ts");
  useDoc.getState().loadDoc(page, [rect("p1")]);
  const id = useLibrary.getState().saveCurrent("Thumb")!;
  const e1 = useLibrary.getState().entries.find((e) => e.id === id)!;
  const t1 = projectThumb(e1);
  check("preview renders the project", !!t1 && t1.startsWith("data:image/svg+xml") && decodeURIComponent(t1).includes("#ff0000"));
  const later = new Date(Date.parse(e1.updatedAt) + 1000).toISOString();
  ls.setItem(`vectoline.doc.${id}`, JSON.stringify({ version: 1, page, objects: [{ ...rect("p1"), fill: "#00ff00" }], savedAt: later }));
  check("preview is cached until the project changes", projectThumb(e1) === t1);
  const t2 = projectThumb({ ...e1, updatedAt: later });
  check("preview rebuilds after an edit", !!t2 && decodeURIComponent(t2).includes("#00ff00"));
  useDoc.getState().loadDoc(page, []);
  const empty = useLibrary.getState().saveCurrent("Empty")!;
  check("empty project has no preview", projectThumb(useLibrary.getState().entries.find((e) => e.id === empty)!) === null);
}

// ---- Ctrl+S: save into the project in place, stay in the editor
{
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("s1")]);
  useDoc.getState().setDirty(true);
  check("first save creates the project", persist.saveProject() && useLibrary.getState().entries.length === 1);
  const id = useLibrary.getState().openId!;
  check("…opens it and stays in the editor", !!id && useLibrary.getState().view === "editor" && !useDoc.getState().dirty);
  check("…and marks the save", useLibrary.getState().savedAt > 0);
  useDoc.getState().addObject(rect("s2", 120));
  check("next save updates the same project", persist.saveProject() && useLibrary.getState().entries.length === 1 && useLibrary.getState().openId === id);
  check("…with the new objects stored", ids(payload(id)?.objects ?? []) === "s1,s2");
  resetLib();
  useLibrary.setState({ entries: Array.from({ length: MAX_ENTRIES }, (_, i) => ({ id: `f${i}`, title: "f", createdAt: "", updatedAt: "", page, thumb: null, doc: { page, objects: [] } })) });
  useDoc.getState().setDirty(true);
  check("full library: save refused, canvas stays dirty", !persist.saveProject() && useDoc.getState().dirty && ids(useDoc.getState().objects) === "s1,s2");
  check("file named after the project", persist.vlFileName("Gala / invite") === "Gala invite.vl.json" && persist.vlFileName(undefined) === "untitled.vl.json" && persist.vlFileName("Untitled project") === "untitled.vl.json");
  check("…and reopens under the same title", persist.titleFromFileName(persist.vlFileName("Summer poster")) === "Summer poster");
}

// ---- boot pairs the canvas with the project it belongs to (audit 2026-11-05)
{
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("a1")]);
  const a = useLibrary.getState().saveCurrent("A")!;
  useLibrary.getState().goHome(); // slot: A's canvas, tagged A
  check("the slot names its project", JSON.parse(ls.getItem(KEY)!).projectId === a);
  useDoc.getState().loadDoc(page, [rect("b1")]);
  const b = useLibrary.getState().saveCurrent("B")!; // OPEN_KEY=B, the slot still holds A (flush never ran)
  check("reload with A's canvas but B open loads B", persist.restoreAutosave() && ids(useDoc.getState().objects) === "b1" && useLibrary.getState().openId === b);
  ls.removeItem(BACKUP);
  ls.setItem(KEY, "{not json");
  useLibrary.setState({ openId: a });
  check("quarantined slot: the open project loads from the library (never blank over it)", !persist.restoreAutosave() && ids(useDoc.getState().objects) === "a1" && useLibrary.getState().openId === a);
  ls.setItem(KEY, JSON.stringify({ ...JSON.parse(savedDoc([rect("z1")])), projectId: null }));
  useLibrary.setState({ openId: "gone" });
  check("open id with no project detaches, canvas kept", persist.restoreAutosave() && ids(useDoc.getState().objects) === "z1" && useLibrary.getState().openId === null);
  ls.setItem(KEY, savedDoc([rect("old")]));
  useLibrary.setState({ openId: a });
  check("an untagged (older) slot is trusted as before", persist.restoreAutosave() && ids(useDoc.getState().objects) === "old" && useLibrary.getState().openId === a);
  useLibrary.getState().openEntry(b);
  check("opening a project writes the slot at once", JSON.parse(ls.getItem(KEY)!).projectId === b && ids(JSON.parse(ls.getItem(KEY)!).objects) === "b1");
  const gen = useDoc.getState().docGen;
  useLibrary.getState().goHome();
  check("goHome starts a new docGen (late async inserts drop)", useDoc.getState().docGen === gen + 1);
}
{
  // Ctrl+S: library saved but the boot slot refused → stay dirty
  ls.clear(); ls.quota = Infinity; resetLib();
  const { lockAutosave, unlockAutosave } = await import("../src/store/autosaveKey.ts");
  useDoc.getState().loadDoc(page, [rect("k1")]);
  useDoc.getState().setDirty(true);
  lockAutosave();
  check("save with a refused slot stays dirty", persist.saveProject() && useDoc.getState().dirty);
  unlockAutosave();
  check("…and cleans once the slot lands", persist.saveProject() && !useDoc.getState().dirty);
  // .vl download: an edit made while the file was being handed off stays dirty
  const p = persist.downloadVL();
  useDoc.getState().addObject(rect("k2", 90));
  check("edit during a download stays dirty", (await p) && useDoc.getState().dirty);
}
{
  // another tab's project survives this tab's write; this tab's delete sticks
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("m1")]);
  const mine = useLibrary.getState().saveCurrent("Mine")!;
  const now = new Date().toISOString();
  const other = { id: "tab2", title: "Other tab", createdAt: now, updatedAt: now, page, thumb: null, doc: { page, objects: [] } };
  ls.setItem("vectoline.library.v1", JSON.stringify([other, ...JSON.parse(ls.getItem("vectoline.library.v1")!)]));
  ls.setItem("vectoline.doc.tab2", savedDoc([rect("t2")]));
  useDoc.getState().addObject(rect("m2", 90));
  check("save keeps a project another tab created", persist.saveProject() && (ls.getItem("vectoline.library.v1") ?? "").includes("tab2"));
  useLibrary.getState().goHome();
  useLibrary.getState().deleteEntry(mine);
  const idx = JSON.parse(ls.getItem("vectoline.library.v1")!) as { id: string }[];
  check("this tab's delete sticks, the other tab's project stays", idx.map((e) => e.id).join() === "tab2", JSON.stringify(idx.map((e) => e.id)));
}
{
  // an index that won't parse: kept aside, rebuilt from the payloads
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("c1")]);
  const id = useLibrary.getState().saveCurrent("C")!;
  ls.setItem("vectoline.library.v1", "{broken");
  useLibrary.getState().refresh();
  check("corrupt index is copied aside", ls.getItem("vectoline.library.v1.corrupt") === "{broken");
  check("…and rebuilt from the stored designs", useLibrary.getState().entries.length === 1 && useLibrary.getState().entries[0].id === id);
  useLibrary.getState().goHome();
  check("…the next write keeps the project", (ls.getItem("vectoline.library.v1") ?? "").includes(id));
}
{
  // rename keeps the layout grid (it no longer bumps the content time)
  ls.clear(); ls.quota = Infinity; resetLib();
  useDoc.getState().loadDoc(page, [rect("g1")]);
  useDoc.getState().setLayoutBlueprint({ columns: 7 });
  const id = useLibrary.getState().saveCurrent("Grid")!;
  await sleep(5);
  useLibrary.getState().renameEntry(id, "Grid 2");
  useLibrary.getState().openEntry(id);
  check("rename then reopen keeps the grid", useDoc.getState().layoutBlueprint.columns === 7, String(useDoc.getState().layoutBlueprint.columns));
}
{
  // the quarantine backup is recoverable and never silently replaced
  ls.clear(); ls.quota = Infinity; resetLib();
  ls.setItem(KEY, "{first bad");
  persist.restoreAutosave();
  check("backup is offered", persist.hasAutosaveBackup() && !autosaveLocked());
  ls.setItem(KEY, "{second bad");
  persist.restoreAutosave();
  check("an older backup is not overwritten (autosave pauses instead)", ls.getItem(BACKUP) === "{first bad" && ls.getItem(KEY) === "{second bad" && autosaveLocked());
  check("recover (locked) downloads the slot first", await persist.downloadQuarantinedAutosave() && !autosaveLocked());
  check("recover again downloads the backup and clears it", await persist.downloadQuarantinedAutosave() && !persist.hasAutosaveBackup());
}
{
  // text runs through the same clip/group cleaning as every other object
  const t = { id: "t1", name: "t1", kind: "text", x: 0, y: 0, w: 50, h: 20, rotation: 0, opacity: 100, fill: "#000000", stroke: "none", strokeWidth: 0, text: "hi", lines: ["hi"], fontSize: 20, groupId: 5, clip: { frameId: "missing" } } as unknown as VecObject;
  useDoc.getState().loadDoc(page, [t]);
  const o = useDoc.getState().objects[0] as { groupId?: unknown; clip?: unknown };
  check("text drops a malformed group tag and a dangling clip", o.groupId === undefined && o.clip === undefined, JSON.stringify(o));
}
{
  // chats are filed per project: an unsaved canvas's key survives its first save
  const { projectKey } = await import("../src/store/library.ts");
  const { THREADS_KEY } = await import("../src/store/chatFiling.ts");
  ls.quota = Infinity;
  const lib = useLibrary.getState();
  lib.detach();
  useDoc.getState().newDoc();
  useDoc.getState().addObject({ id: "k1", name: "k1", kind: "rect", x: 0, y: 0, w: 10, h: 10, rx: 0, rotation: 0, opacity: 100, fill: "#ff0000", stroke: "none", strokeWidth: 0 } as VecObject);
  const draft = projectKey();
  check("an unsaved canvas has a project key (its draft id)", useLibrary.getState().openId === null && draft === useLibrary.getState().draftId);
  check("the draft id survives a reload", ls.getItem("vectoline.draft.v1") === draft);
  check("the first save adopts the draft id (chats keep their project)", useLibrary.getState().saveNow() && useLibrary.getState().openId === draft && projectKey() === draft);
  check("the next draft gets a fresh id", useLibrary.getState().draftId !== draft);
  check("replacing the canvas starts a new key", useLibrary.getState().stashCanvas() && projectKey() !== draft);

  // duplicate copies the project's chats; a delete made final drops them
  ls.setItem(THREADS_KEY, JSON.stringify([
    { id: "c1", title: "a", msgs: [{ role: "user", text: "hi" }], sessionId: "s1", docId: draft },
    { id: "c2", title: "b", msgs: [], sessionId: null, docId: "someone-else" },
  ]));
  useLibrary.getState().duplicateEntry(draft);
  const copyId = useLibrary.getState().entries[0].id;
  const after = JSON.parse(ls.getItem(THREADS_KEY)!) as { id: string; docId: string; sessionId: string | null }[];
  const copied = after.filter((t) => t.docId === copyId);
  check("a duplicate gets copies of its chats (new ids, own session)", copied.length === 1 && copied[0].id !== "c1" && copied[0].sessionId === null, JSON.stringify(after));
  useLibrary.getState().deleteEntry(draft);
  check("a soft delete keeps the chats (undo)", JSON.parse(ls.getItem(THREADS_KEY)!).some((t: { docId: string }) => t.docId === draft));
  useLibrary.getState().deleteEntry(copyId); // pushes the first delete out of the undo slot
  const left = JSON.parse(ls.getItem(THREADS_KEY)!) as { docId: string }[];
  check("a delete made final drops that project's chats only", !left.some((t) => t.docId === draft) && left.some((t) => t.docId === "someone-else"), JSON.stringify(left));

  // the panel (source checks: it's React)
  const { readFile } = await import("node:fs/promises");
  const dock = await readFile(new URL("../src/ui/RightDock.tsx", import.meta.url), "utf8");
  check("the chat rail lists only the open project's chats", dock.includes("threads={visible}") && dock.includes("threads.filter((t) => t.docId === projKey)"));
  check("a document switch resumes the project's chat (no fork)", !dock.includes("forkThread"));
  check("a send never falls back to another project's chat", dock.includes("t.id === threadIdAtSend && t.docId === projectKey()") && !dock.includes("?? liveThreads[0]"));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
