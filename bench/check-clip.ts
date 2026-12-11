// NestClip through Jimoo's executor, against the REAL store.
// Run: node --import ./bench/loader.mjs bench/check-clip.ts
import { useDoc } from "../src/store/doc.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";
import { wireObject } from "../src/ai/scene.ts";
import { transformObject, type VecObject } from "../src/canvas/types.ts";
import { clipPickTarget, clipStepIn, frameContents, MAX_FRAME_CONTENTS, nestClipError, nestInto, nestManyError, placeAboveFrame } from "../src/canvas/clip.ts";
import { readFileSync } from "node:fs";
import { objectsToSVG } from "../src/canvas/export.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const image = (id: string, x: number, y: number, w: number, h: number): VecObject =>
  ({ ...base, id, name: id, kind: "image", x, y, w, h, fill: "transparent", src: PNG, naturalW: w, naturalH: h }) as VecObject;
const circle = (id: string, x: number, y: number, d: number): VecObject =>
  ({ ...base, id, name: id, kind: "ellipse", x, y, w: d, h: d, fill: "#ffffff" }) as VecObject;
const line = (id: string): VecObject =>
  ({ ...base, id, name: id, kind: "line", x: 0, y: 0, w: 100, h: 0, fill: "transparent", stroke: "#000000", strokeWidth: 2 }) as VecObject;
const reset = (objects: VecObject[]) => {
  useDoc.setState({ objects, selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  useDoc.getState().setPage({ w: 1080, h: 1080, name: "Square", presetId: "sq" });
};
const get = (id: string) => useDoc.getState().objects.find((o) => o.id === id);
const idx = (id: string) => useDoc.getState().objects.findIndex((o) => o.id === id);
const run = (a: object) => {
  const dropped: string[] = [];
  const n = applyAgentActions([a as never], { projectIds: new Set(), dropped });
  return { n, dropped };
};

// 1. photo into an existing circle: clipped, covers the frame, sits above it
reset([circle("avatar", -100, -100, 200), image("photo", 200, 200, 600, 400)]);
let r = run({ op: "clip", refs: ["photo"], frame: "avatar" });
const p = get("photo")!;
check("clip into existing frame lands", r.n === 1 && p.clip?.frameId === "avatar", JSON.stringify(r.dropped));
check("images default to fill (cover the frame)", p.w >= 200 && p.h >= 200 && p.x <= -100 && p.y <= -100 && p.x + p.w >= 100 && p.y + p.h >= 100, JSON.stringify({ x: p.x, y: p.y, w: p.w, h: p.h }));
check("content paints just above its frame", idx("photo") === idx("avatar") + 1);
check("clip is undoable as history", useDoc.getState().past.length > 0);

// 2. Jimoo can SEE the relationship
const view = buildCanvasSummary().objects.find((o) => o.id === "photo")!;
check("summary exposes clip → frame id", view.clip === "avatar", JSON.stringify(view));
check("wire object carries clip", wireObject(view).clip === "avatar");

// 3. unclip by content ref, then by frame ref
r = run({ op: "unclip", refs: ["photo"] });
check("unclip by content ref releases it", r.n === 1 && !get("photo")!.clip);
run({ op: "clip", refs: ["photo"], frame: "avatar" });
r = run({ op: "unclip", refs: ["avatar"] });
check("unclip by frame ref releases its contents", r.n === 1 && !get("photo")!.clip);

// 4. inline frame: "put the photo in a star" in ONE op
reset([image("photo", 0, 0, 400, 300)]);
r = run({ op: "clip", refs: ["photo"], frame: { kind: "star", x: -150, y: -150, w: 300, h: 300, points: 5, fill: "#ffcc00" } });
const ph = get("photo")!;
const frame = useDoc.getState().objects.find((o) => o.id === ph.clip?.frameId);
check("inline frame is created and used", r.n === 1 && frame?.kind === "star" && frame.w === 300, JSON.stringify(r.dropped));
check("inline frame keeps its fill", frame?.fill === "#ffcc00");

// 5. text as a frame, shapes keep position by default, fit:"center" honoured
reset([{ ...base, id: "word", name: "word", kind: "text", x: -200, y: -50, w: 400, h: 100, fill: "#000000", text: "SUMMER", lines: ["SUMMER"], wrapW: null, fontSize: 96, fontWeight: 700, fontFamily: "Inter" } as VecObject, circle("dot", 500, 500, 80)]);
r = run({ op: "clip", refs: ["dot"], frame: "word" });
check("text can be a frame; shapes keep their position (fit none)", r.n === 1 && get("dot")!.clip?.frameId === "word" && get("dot")!.x === 500);
run({ op: "unclip", refs: ["dot"] });
r = run({ op: "clip", refs: ["dot"], frame: "word", fit: "center" });
const dot = get("dot")!;
check("fit:center centres content on the frame", Math.abs(dot.x + dot.w / 2 - 0) < 1 && Math.abs(dot.y + dot.h / 2 - 0) < 1, JSON.stringify({ x: dot.x, y: dot.y }));

// 6. refusals are explained, never silent, never half-applied
reset([line("rule"), image("photo", 0, 0, 100, 100), circle("c", 0, 0, 100)]);
r = run({ op: "clip", refs: ["photo"], frame: "rule" });
check("a line can't be a frame (reason given)", r.n === 0 && /can't be a frame/.test(r.dropped[0] ?? ""), JSON.stringify(r.dropped));
r = run({ op: "clip", refs: ["photo"], frame: "nope" });
check("unknown frame is named", r.n === 0 && /not found/.test(r.dropped[0] ?? ""));
r = run({ op: "clip", refs: ["c"], frame: "c" });
check("self-clip refused", r.n === 0 && r.dropped.length === 1, JSON.stringify(r.dropped));
const count = useDoc.getState().objects.length;
r = run({ op: "clip", refs: ["missing"], frame: { kind: "ellipse", x: 0, y: 0, w: 50, h: 50 } });
check("refused inline clip leaves no orphan frame", r.n === 0 && useDoc.getState().objects.length === count, String(useDoc.getState().objects.length));
r = run({ op: "unclip", refs: ["photo"] });
check("unclip of unclipped content is explained", r.n === 0 && /nothing clipped/.test(r.dropped[0] ?? ""));


// 6. right-click nest path (viewport): the content must paint ABOVE its frame
//    even when it sat below it — a buried photo was hidden by the frame's fill
{
  const objs = [image("photo", 0, 0, 400, 300), circle("avatar", 0, 0, 200), circle("other", 0, 0, 50)];
  const linked = objs.map((o) => (o.id === "photo" ? ({ ...o, clip: { frameId: "avatar" } } as VecObject) : o));
  const order = placeAboveFrame(linked, "photo", "avatar").map((o) => o.id).join(",");
  check("nest lifts a buried photo just above its frame", order === "avatar,photo,other", order);
  const two = [circle("avatar", 0, 0, 200), { ...image("a", 0, 0, 10, 10), clip: { frameId: "avatar" } } as VecObject, image("b", 0, 0, 10, 10)];
  const order2 = placeAboveFrame([two[2], two[0], two[1]].map((o) => (o.id === "b" ? ({ ...o, clip: { frameId: "avatar" } } as VecObject) : o)), "b", "avatar").map((o) => o.id).join(",");
  check("a second content lands above the frame's existing contents", order2 === "avatar,a,b", order2);
  check("missing frame leaves the order untouched", placeAboveFrame(objs, "photo", "nope") === objs);
}

// 7. documents saved with a buried content are repaired on load
useDoc.getState().loadDoc(
  { w: 1080, h: 1080, name: "Square", presetId: "sq" } as never,
  [{ ...image("photo", 0, 0, 400, 300), clip: { frameId: "avatar" } } as VecObject, circle("avatar", 0, 0, 200)],
);
check("load lifts a content saved below its frame", idx("photo") === idx("avatar") + 1, useDoc.getState().objects.map((o) => o.id).join(","));
check("load keeps the clip link", get("photo")?.clip?.frameId === "avatar");


// 8. the exported SVG (file export AND the AI's preview render) draws a nested
//    photo AFTER its frame, inside the frame's clip, with the clip shape defined
{
  const svg = objectsToSVG(useDoc.getState().objects, useDoc.getState().page);
  const frameAt = svg.search(/<ellipse[^>]*cx="100"/);
  const clipUse = svg.indexOf('clip-path="url(#vl-clip-avatar)"');
  const imageAt = svg.indexOf("<image", clipUse);
  check("export defines the frame's clipPath", svg.includes('<clipPath id="vl-clip-avatar" clipPathUnits="userSpaceOnUse">'));
  check("export paints the frame before the nested photo", frameAt >= 0 && clipUse > frameAt, `frame@${frameAt} clip@${clipUse}`);
  check("the photo sits inside the clipped group", imageAt > clipUse && svg.indexOf("</g>", clipUse) > imageAt, `clip@${clipUse} image@${imageAt}`);
}

// ---- click targeting: a click on clipped content picks the PARENT frame
// (user 2026-12-04: moving the parent kept grabbing the nested object)
{
  const R = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, name: id, kind: "rect", x: 0, y: 0, w: 100, h: 100, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
  // outer frame O ⊃ inner frame F (clipped to O) ⊃ photo P (clipped to F)
  const objs = [R("O"), R("F", { clip: { frameId: "O" } }), R("P", { clip: { frameId: "F" } }), R("free")];
  check("click on nested content picks the outermost frame", clipPickTarget(objs, "P", []) === "O");
  check("click on a plain object picks it", clipPickTarget(objs, "free", []) === "free");
  check("double-click steps in one level (O selected → F)", clipStepIn(objs, "P", ["O"]) === "F");
  check("double-click again steps in to the content (F selected → P)", clipStepIn(objs, "P", ["F"]) === "P");
  check("inside: clicking the selected content keeps it (drag moves the content)", clipPickTarget(objs, "P", ["P"]) === "P");
  check("inside: clicking content of a selected inner frame keeps that frame", clipPickTarget(objs, "P", ["F"]) === "F");
  check("nothing selected in the chain: double-click has nothing to step into", clipStepIn(objs, "P", ["free"]) === null);
  const locked = [R("O", { locked: true }), R("P", { clip: { frameId: "O" } })];
  check("a locked frame can't be picked: the click stays on the content", clipPickTarget(locked, "P", []) === "P");
  const cyc = [R("A", { clip: { frameId: "B" } }), R("B", { clip: { frameId: "A" } })];
  check("a clip cycle never loops", ["A", "B"].includes(clipPickTarget(cyc, "A", [])));
  const vp = readFileSync(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  check("viewport: plain clicks go through clipPickTarget; Ctrl/⌘ goes straight in", vp.includes("if (e.ctrlKey || e.metaKey) clipEnteredRef.current = new Set([id]);") && vp.includes("id = clipPickTarget(st.objects, id, entered);"));
  check("viewport: only content the user went INTO keeps clicks inside (not merely selected)", vp.includes("const entered = st.selection.filter((s) => clipEnteredRef.current.has(s));"));
  check("viewport: right after a clip the next click picks the parent", vp.includes("// the content stays selected after the clip, but the next click must pick the parent\n    clipEnteredRef.current.clear();"));
  check("after a clip the content is selected but not entered: a click picks the frame", clipPickTarget(objs, "P", []) === "O");
  // user 2026-12-04 (round 3): only Ctrl/⌘+click or right-click › Edit Nested Object(s) reach the child
  check("viewport: double-click no longer steps inside", !vp.includes("clipStepIn("));
  check("viewport: right-click over content targets the parent frame", vp.includes("const oid = rawOid ? clipPickTarget(st.objects, rawOid,"));
  check("viewport: hover outline shows the parent, not the content", vp.includes("g.setHover(hid && !e.ctrlKey && !e.metaKey ? clipPickTarget("));
  check("viewport: double-click over content acts on the parent", vp.includes("const oid = clipPickTarget(live0.objects, rawOid,"));
  check("viewport: Edit Nested Object(s) enters the frame", vp.includes("useDoc.getState().selectFrameContents(o.id);\n                  clipEnteredRef.current = new Set(useDoc.getState().selection);"));
  check("viewport: after a clip the parent frame is selected", vp.includes("useDoc.getState().setSelection([targetId]);"));
  check("viewport: resizing a frame carries its contents", vp.includes("const ids = clipFollowSet(all, editableSel.map((o) => o.id));") && vp.includes("transformObject(f, rs.box, nb, { mx, my })"));
  // the resize mapping keeps contents inside the frame
  {
    const frame = R("F", { x: 100, y: 100, w: 200, h: 200 });
    const inner = R("C", { x: 150, y: 150, w: 100, h: 100, clip: { frameId: "F" } });
    const nb = { x: 0, y: 0, w: 400, h: 100 };
    const f2 = transformObject(frame, { x: 100, y: 100, w: 200, h: 200 }, nb, { mx: 1, my: 1 });
    const c2 = transformObject(inner, { x: 100, y: 100, w: 200, h: 200 }, nb, { mx: 1, my: 1 });
    check("resize mapping: content stays inside the resized frame", c2.x >= f2.x && c2.y >= f2.y && c2.x + c2.w <= f2.x + f2.w && c2.y + c2.h <= f2.y + f2.h, JSON.stringify({ f2: [f2.x, f2.y, f2.w, f2.h], c2: [c2.x, c2.y, c2.w, c2.h] }));
  }
}

// ---- Push to Centre (P / right-click): the selection's box lands in the
// middle of the page (centred on the origin); nested contents ride along
{
  const R = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, name: id, kind: "rect", x: 0, y: 0, w: 100, h: 100, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
  const page = { w: 1080, h: 1080, name: "Square", presetId: "sq" } as never;
  const d = () => useDoc.getState();
  const at = (id: string) => d().objects.find((o) => o.id === id)!;
  d().loadDoc(page, [
    R("bg", { x: 37, y: -500, w: 1080, h: 1080 }),
    R("small", { x: 300, y: 200, w: 40, h: 20 }),
    R("frame", { x: 100, y: 100, w: 200, h: 200 }),
    R("kid", { x: 150, y: 160, w: 60, h: 60, clip: { frameId: "frame" } }),
    R("lock", { x: 400, y: 400, locked: true }),
  ]);
  d().setSelection(["bg"]);
  check("centre: a page-sized box snaps to fill the page", d().centerSelectionOnPage() && at("bg").x === -540 && at("bg").y === -540, JSON.stringify([at("bg").x, at("bg").y]));
  d().setSelection(["small"]);
  d().centerSelectionOnPage();
  check("centre: a small object's middle lands on the page centre", at("small").x + 20 === 0 && at("small").y + 10 === 0);
  d().setSelection(["frame"]);
  d().centerSelectionOnPage();
  check("centre: a frame carries its nested object (same offset inside)", at("frame").x === -100 && at("frame").y === -100 && at("kid").x === -50 && at("kid").y === -40);
  check("centre: already centred → no move, no extra undo step", (() => { const n = d().past.length; return !d().centerSelectionOnPage() && d().past.length === n; })());
  d().setSelection(["frame", "small"]);
  const gap = at("small").x - at("frame").x;
  d().centerSelectionOnPage();
  check("centre: several objects move as one block (spacing kept)", at("small").x - at("frame").x === gap);
  d().setSelection(["lock"]);
  check("centre: locked objects never move", !d().centerSelectionOnPage() && at("lock").x === 400);
  d().updateObject("small", { x: 250, y: 90 });
  d().setSelection(["small"]);
  check("centre: moves an off-centre object", d().centerSelectionOnPage() && at("small").x === -20);
  d().undo();
  check("centre: one Ctrl+Z puts it back", at("small").x === 250 && at("small").y === 90, JSON.stringify([at("small").x, at("small").y]));
  const vp2 = readFileSync(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  check("viewport: P with a selection centres; right-click has Push to Centre", vp2.includes("st.centerSelectionOnPage();") && vp2.includes('label: "Push to Centre", hint: "P"'));
}

// ---- up to 3 objects in one frame (user 2026-12-07)
{
  const R = (id: string, extra: Record<string, unknown> = {}) =>
    ({ id, name: id, kind: "rect", x: 0, y: 0, w: 100, h: 100, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
  const base = [
    R("F", { x: 0, y: 0, w: 400, h: 400 }),
    R("a", { x: 500, y: 0, w: 50, h: 50 }), R("b", { x: 600, y: 0, w: 50, h: 50 }), R("c", { x: 700, y: 0, w: 50, h: 50 }),
    R("d", { x: 800, y: 0 }), R("e", { x: 900, y: 0 }),
  ];
  check("the cap is 3", MAX_FRAME_CONTENTS === 3);
  check("1, 2 or 3 objects may go in at once", [["a"], ["a", "b"], ["a", "b", "c"]].every((ids) => nestManyError(base, ids, "F") === null));
  check("4 at once is refused", /up to 3/.test(nestManyError(base, ["a", "b", "c", "d"], "F") ?? ""));
  const two = nestInto(base, ["a", "b"], "F");
  check("a frame with 2 has room for 1 more", nestManyError(two, ["c"], "F") === null && /room for 1 more/.test(nestManyError(two, ["c", "d"], "F") ?? ""));
  const full = nestInto(two, ["c"], "F");
  check("a full frame refuses a 4th (single nest too)", frameContents(full, "F").length === 3 && /holds up to 3/.test(nestClipError(full, "d", "F") ?? ""));
  check("re-nesting one already inside is still caught", /already nested/.test(nestManyError(full, ["a"], "F") ?? ""));
  // several objects keep their layout, centred on the frame as a block
  const g = (id: string) => two.find((o) => o.id === id)!;
  check("several: centred on the frame as a block", g("a").x + (g("b").x + 50 - g("a").x) / 2 === 200 && g("a").y + 25 === 200, JSON.stringify([g("a").x, g("a").y, g("b").x]));
  check("several: spacing kept", g("b").x - g("a").x === 100);
  check("several: all linked and painted above the frame", ["a", "b"].every((id) => g(id).clip?.frameId === "F") && two.findIndex((o) => o.id === "a") > two.findIndex((o) => o.id === "F"));
  // one object: the classic placement (centred)
  const one = nestInto(base, ["d"], "F").find((o) => o.id === "d")!;
  check("one: centred like before", one.x === 150 && one.y === 150 && one.clip?.frameId === "F");
  // a nested source that is a frame itself carries its own contents
  const withKid = [...base, R("kid", { x: 820, y: 20, w: 20, h: 20, clip: { frameId: "d" } })];
  const moved = nestInto(withKid, ["d", "e"], "F");
  const md = moved.find((o) => o.id === "d")!, mk = moved.find((o) => o.id === "kid")!;
  check("a nested frame's own contents ride along", mk.x - md.x === 20 && mk.y - md.y === 20 && mk.clip?.frameId === "d");
  // the store / AI path enforces the same cap
  useDoc.getState().loadDoc({ w: 1080, h: 1080, name: "Square", presetId: "sq" } as never, base);
  useDoc.getState().setSelection(["a", "b", "c", "d"]);
  useDoc.getState().nestClipSelection("F");
  check("store: 4 at once nests nothing", useDoc.getState().objects.every((o) => !o.clip));
  useDoc.getState().setSelection(["a", "b", "c"]);
  useDoc.getState().nestClipSelection("F");
  check("store: 3 at once nests all three", frameContents(useDoc.getState().objects, "F").length === 3);
  const vp3 = readFileSync(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  check("viewport: NestClip Inside… takes 1–3 selected objects", vp3.includes("st.selection.length > MAX_FRAME_CONTENTS") && vp3.includes("setNestClipSrc([...st.selection])") && vp3.includes("nestInto(s.objects, srcIds, targetId)"));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
