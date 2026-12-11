// Copy/cut/paste checks against the REAL store (plan: tasks/plan-clipboard.md).
// Run: node --import ./bench/loader.mjs bench/check-clipboard.ts
import { useDoc, MAX_CANVAS_OBJECTS } from "../src/store/doc.ts";
import { serialize, parseClip, copyName, CLIP_HEADER } from "../src/canvas/clipboard.ts";
import { isValidObjectList } from "../src/store/persist.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { readComposition } from "../src/layout/compose.ts";
import type { VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const R = (id: string, x: number, extra: Partial<VecObject> = {}) =>
  ({ id, name: id, kind: "rect", rx: 0, x, y: 0, w: 50, h: 50, rotation: 0, fill: "#336699", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
const load = (objects: VecObject[], selection: string[] = []) =>
  useDoc.setState({ objects, selection, past: [], future: [], pastPage: [], futurePage: [], clipboard: null, pasteCount: 0, page: { w: 800, h: 800, name: "sq", presetId: "sq" } });
const st = () => useDoc.getState();

// copy → delete originals → paste restores with NEW ids
load([R("a", 0), R("b", 100)], ["a", "b"]);
check("copy returns count, no history", st().copySelection() === 2 && st().past.length === 0);
useDoc.setState({ objects: [] });
check("paste after originals deleted", st().pasteClipboard() === 2 && st().objects.length === 2);
check("pasted ids are fresh", st().objects.every((o) => o.id !== "a" && o.id !== "b"));
check("pasted in place when originals are gone", st().objects[0].x === 0);
check("paste selects the pasted objects", st().selection.length === 2);

// cascade beside live originals
load([R("a", 0)], ["a"]);
st().copySelection();
st().pasteClipboard(); st().pasteClipboard(); st().pasteClipboard();
const xs = st().objects.map((o) => o.x);
check("cascade +16/+32/+48 beside original", JSON.stringify(xs) === JSON.stringify([0, 16, 32, 48]), JSON.stringify(xs));
check("each paste is one undo step", st().past.length === 3);
st().undo();
check("undo removes only the last paste", st().objects.length === 3);

// groups: whole group gets a fresh tag; never merges; partial copy leaves
load([R("g1", 0, { groupId: "G" }), R("g2", 60, { groupId: "G" }), R("g3", 120, { groupId: "G" })], ["g1", "g2", "g3"]);
st().copySelection();
st().pasteClipboard();
const pasted = st().objects.slice(3);
check("whole group pasted as its own group", pasted.every((o) => o.groupId && o.groupId !== "G") && new Set(pasted.map((o) => o.groupId)).size === 1);
st().pasteClipboard();
check("second paste is a second distinct group", new Set(st().objects.slice(6).map((o) => o.groupId)).size === 1 && st().objects[6].groupId !== pasted[0].groupId);
load([R("g1", 0, { groupId: "G" }), R("g2", 60, { groupId: "G" }), R("g3", 120, { groupId: "G" })], ["g1"]);
st().copySelection();
st().pasteClipboard();
check("partial group copy leaves the group", !st().objects[3].groupId);

// clips: frame copied with content → rewired; content alone with frame deleted → unclipped
load([R("frame", 0), R("content", 10, { clip: { frameId: "frame" } })], ["frame"]);
st().copySelection();
check("copying a frame brings its clipped content", st().clipboard?.objects.length === 2);
st().pasteClipboard();
const [pf, pc] = st().objects.slice(2);
check("pasted content clips to the pasted frame", pc?.clip?.frameId === pf?.id, JSON.stringify(pc?.clip));
load([R("frame", 0), R("content", 10, { clip: { frameId: "frame" } })], ["content"]);
st().copySelection();
useDoc.setState({ objects: [R("other", 0)] });
st().pasteClipboard();
check("dangling clip ref dropped", !st().objects[1].clip);

// cut: one step, deletes exactly the copied set (frame + its content)
load([R("frame", 0), R("content", 10, { clip: { frameId: "frame" } }), R("keep", 300)], ["frame"]);
check("cut returns count", st().cutSelection() === 2);
check("cut removed frame AND its content", st().objects.map((o) => o.id).join() === "keep" && st().past.length === 1);
st().undo();
check("undo restores the cut", st().objects.length === 3);

// locked/hidden skipped; empty selection → nothing, no history
load([R("lk", 0, { locked: true }), R("hd", 50, { hidden: true })], ["lk", "hd"]);
check("locked/hidden are not copied", st().copySelection() === 0 && st().clipboard === null);
load([R("a", 0)], []);
check("paste with empty clipboard pushes nothing", st().pasteClipboard() === 0 && st().past.length === 0);

// 2000 cap
const many = Array.from({ length: MAX_CANVAS_OBJECTS - 1 }, (_, k) => R(`m${k}`, k % 400));
load([...many], ["m0", "m1", "m2"]);
st().copySelection();
check("paste stops at the canvas cap", st().pasteClipboard() === 1 && st().objects.length === MAX_CANVAS_OBJECTS);

// off-page recentre
load([R("far", 5000)], ["far"]);
st().copySelection();
useDoc.setState({ objects: [] });
st().pasteClipboard();
check("fully off-page paste is recentred", Math.abs(st().objects[0].x + 25) <= 1, String(st().objects[0].x));

// serialize/parse round-trip + hostile input
load([R("a", 0), R("b", 100)], ["a", "b"]);
st().copySelection();
const text = serialize(st().clipboard!);
check("serialize has the Gimoo header", text.startsWith(CLIP_HEADER));
check("round-trip parses", parseClip(text, isValidObjectList)?.objects.length === 2);
check("plain text is not a clip", parseClip("hello", isValidObjectList) === null);
check("malformed JSON rejected", parseClip(CLIP_HEADER + "{nope", isValidObjectList) === null);
check("invalid objects rejected", parseClip(CLIP_HEADER + JSON.stringify({ v: 1, objects: [{ id: "x", kind: "virus", x: 0, y: 0, w: 1, h: 1 }], wholeGroups: [], page: { w: 1, h: 1 } }), isValidObjectList) === null);

// compose prefix stripped (paste AND duplicate) — copies survive a re-compose
check("copyName strips compose prefix + recipe", copyName("compose:background|band|x") === "background copy" && copyName("compose:title") === "title copy");
load([], []);
useDoc.getState().setPage({ w: 1240, h: 1754, name: "Flyer", presetId: "flyer" });
applyAgentActions([{ op: "compose", layout: "band", palette: "steel-blue", type: "impact", title: "No leak too small", cta: "Call 555-0199", items: ["a", "b", "c"] } as never], { projectIds: new Set() });
const titleIds = st().objects.filter((o) => o.name === "compose:title").map((o) => o.id);
useDoc.setState({ selection: titleIds });
st().copySelection();
st().pasteClipboard();
st().duplicateSelection();
const copies = st().objects.filter((o) => o.name === "title copy");
check("pasted + duplicated pieces lose the compose: name", copies.length === titleIds.length * 2, String(copies.length));
check("composition still reads only the real title", readComposition(st().objects)?.title.toLowerCase() === "no leak too small");
applyAgentActions([{ op: "compose", palette: "midnight-gold" } as never], { projectIds: new Set() });
check("re-compose keeps the user's copies", st().objects.filter((o) => o.name === "title copy").length === titleIds.length * 2);

// ---- Jimoo (AI) access: strict rules ----
load([R("a", 0), R("b", 100)], ["a"]);
st().copySelection(); // the USER copied "a"
let dropped: string[] = [];
let n = applyAgentActions([{ op: "copy", refs: [] } as never], { projectIds: new Set(), dropped });
check("AI copy without refs is refused", n === 0 && /no object matches/.test(dropped.join()), JSON.stringify(dropped));
n = applyAgentActions([{ op: "copy", refs: ["b"] } as never], { projectIds: new Set() });
check("AI copy goes to the AI clipboard only", n === 1 && st().aiClipboard?.objects[0].id === "b" && st().clipboard?.objects[0].id === "a");
dropped = [];
n = applyAgentActions([{ op: "paste", source: "ai" } as never], { projectIds: new Set(), dropped });
check("AI paste without a position is refused", n === 0 && /needs a position/.test(dropped.join()));
n = applyAgentActions([{ op: "paste", source: "ai", dx: 0, dy: 200 } as never], { projectIds: new Set() });
check("AI paste places its own copy", n === 1 && st().objects.length === 3 && st().objects[2].y === 200);
dropped = [];
n = applyAgentActions([{ op: "paste", source: "user", dx: 0, dy: 300 } as never], { projectIds: new Set(), dropped });
check("AI cannot paste the USER clipboard unasked", n === 0 && /only used when you ask/.test(dropped.join()));
n = applyAgentActions([{ op: "paste", source: "user", dx: 0, dy: 300 } as never], { projectIds: new Set(), allowUserPaste: true });
check("…but can when the user asked", n === 1 && st().objects.length === 4);
n = applyAgentActions([{ op: "paste", source: "ai", x: 9000, y: 9000 } as never], { projectIds: new Set() });
const last = st().objects[st().objects.length - 1];
check("AI paste is clamped onto the page", n === 1 && last.x + last.w <= 400 && last.y + last.h <= 400, JSON.stringify({ x: last.x, y: last.y }));
check("AI actions never touched the user clipboard", st().clipboard?.objects.length === 1 && st().clipboard?.objects[0].id === "a");

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
