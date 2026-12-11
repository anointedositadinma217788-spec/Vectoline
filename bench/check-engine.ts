// Vectorline engine regressions (geometry, boolean, text, import/export,
// store ordering/history) — pure functions + the REAL store, no browser.
// Run: node --import ./bench/loader.mjs bench/check-engine.ts
import { useDoc } from "../src/store/doc.ts";
import {
  bezierToPath, editablePathNodes, pathNodeWorld, renormPath, shapeToPath, transformObject,
  type BezNode, type PathObj, type VecObject,
} from "../src/canvas/types.ts";
import { applyCombine, combineObjects } from "../src/canvas/boolean.ts";
import { clipShapeSvg } from "../src/canvas/clip.ts";
import { layoutText, lineStarts, measureTextBlock, textLineMetrics } from "../src/canvas/text.ts";
import { esc, objectsToSVG } from "../src/canvas/export.ts";
import { parsePathData } from "../src/canvas/svgImport.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const rect = (id: string, x: number, y: number, w: number, h: number, extra: object = {}): VecObject =>
  ({ ...base, id, name: id, kind: "rect", x, y, w, h, rx: 0, fill: "#ff0000", ...extra }) as VecObject;
const node = (x: number, y: number): BezNode => ({ x, y, h1: null, h2: null });
const path = (id: string, nodes: BezNode[], extra: object = {}): PathObj =>
  ({ ...base, id, name: id, kind: "path", x: 0, y: 0, w: 100, h: 100, fill: "transparent", nodes, d: bezierToPath(nodes, false), ...extra }) as PathObj;
const near = (a: number, b: number, eps = 0.25) => Math.abs(a - b) <= eps;
const reset = (objects: VecObject[]) => {
  useDoc.setState({ objects, selection: [], past: [], future: [], pastPage: [], futurePage: [] });
};

// ---- node edits on a rotated path keep untouched nodes in place
{
  const o = path("p", [node(0, 0), node(100, 0), node(100, 100)], { rotation: 90 });
  const w0 = pathNodeWorld(o, o.nodes![0]);
  const moved = o.nodes!.map((n, i) => (i === 2 ? { ...n, y: 200 } : n));
  const next = { ...o, ...renormPath(o, moved) } as PathObj;
  const w1 = pathNodeWorld(next, next.nodes![0]);
  check("rotated node edit keeps other nodes put", near(w0.x, w1.x) && near(w0.y, w1.y), JSON.stringify({ w0, w1 }));
}

// ---- flips
{
  const a = rect("a", 0, 0, 50, 50), b = rect("b", 100, 0, 50, 50);
  const box = { x: 0, y: 0, w: 150, h: 50 };
  const fa = transformObject(a, box, box, { mx: true, my: false });
  const fb = transformObject(b, box, box, { mx: true, my: false });
  check("multi-select flip swaps sides", fa.x === 100 && fb.x === 0, JSON.stringify([fa.x, fb.x]));
  const tri = { ...base, id: "t", name: "t", kind: "polygon", x: 0, y: 0, w: 100, h: 100, sides: 3, fill: "#000" } as VecObject;
  const ft = transformObject(tri, { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 }, { mx: true, my: false });
  check("horizontal flip keeps a triangle upright", ft.kind === "polygon", ft.kind);
  const r30 = transformObject(rect("r", 0, 0, 100, 50, { rotation: 30 }), box, box, { mx: true, my: false });
  check("single-axis flip mirrors the angle", r30.rotation === -30, String(r30.rotation));
  const big = transformObject({ ...base, id: "x", name: "x", kind: "text", x: 0, y: 0, w: 100, h: 50, fill: "#000", text: "a", lines: ["a"], wrapW: null, fontSize: 200, fontWeight: 400 } as VecObject,
    { x: 0, y: 0, w: 100, h: 50 }, { x: 0, y: 0, w: 2000, h: 1000 });
  check("resize stays inside the load validator caps", big.w <= 10000 && (big as { fontSize: number }).fontSize <= 1000, JSON.stringify([big.w, (big as { fontSize: number }).fontSize]));
  const flat = transformObject({ ...base, id: "l", name: "l", kind: "line", x: 0, y: 0, w: 100, h: 0, fill: "transparent" } as VecObject,
    { x: 0, y: 0, w: 100, h: 1 }, { x: 0, y: 0, w: 50, h: 1 });
  check("a flat line stays flat when resized", flat.h === 0, String(flat.h));
}

// ---- bezier output
{
  const one = bezierToPath([{ x: 0, y: 0, h1: null, h2: { x: 0, y: -60 } }, node(100, 0)]);
  check("one handle draws a curve", one.includes(" C "), one);
  const closed = bezierToPath([node(0, 0), node(100, 0), { x: 100, y: 100, h1: null, h2: { x: -50, y: 0 } }], true);
  check("curved closing segment is emitted", /C [^Z]*0 0 Z$/.test(closed), closed);
  const ell = shapeToPath({ ...base, id: "e", name: "e", kind: "ellipse", x: 0, y: 0, w: 100, h: 100, fill: "#000" } as VecObject)!;
  check("ellipse (duplicate end anchor) gains no extra closing curve", ((ell as PathObj).d.match(/C/g) ?? []).length === 4, (ell as PathObj).d);
  const rr = shapeToPath(rect("rr", 0, 0, 100, 60, { rx: 20, strokeDash: [2, 1] })) as PathObj;
  check("rounded rect → path keeps corners + dash + miter join", ((rr.d.match(/C/g) ?? []).length === 4) && !!rr.strokeDash && rr.strokeJoin === "miter", rr.d);
}

// ---- lossy node editing is refused
{
  const compound = { ...base, id: "c", name: "c", kind: "path", x: 0, y: 0, w: 100, h: 100, fill: "#000",
    d: "M 0 50 C 0 0, 100 0, 100 50 C 100 100, 0 100, 0 50 Z M 40 40 L 60 40 L 60 60 L 40 60 Z" } as PathObj;
  check("compound/curved path exposes no editable nodes", editablePathNodes(compound).length === 0);
  const poly = { ...compound, d: "M 0 0 L 10 0 L 10 10" } as PathObj;
  check("plain polyline stays editable", editablePathNodes(poly).length === 3);
}

// ---- boolean ops keep every piece and hole
{
  const run = (objs: VecObject[], mode: "union" | "subtract" | "intersect" | "exclude") =>
    combineObjects(objs, objs.map((o) => o.id), mode, 1);
  const subs = (d: string) => (d.match(/M/g) ?? []).length;
  let r = run([rect("a", 0, 0, 100, 100), rect("b", 300, 0, 50, 50)], "union");
  check("disjoint union keeps both pieces", !("error" in r) && subs((r.object as PathObj).d) === 2, JSON.stringify(r));
  r = run([rect("a", 0, 0, 300, 100), rect("b", 100, 0, 100, 100)], "subtract");
  check("subtract that splits keeps both halves", !("error" in r) && subs((r.object as PathObj).d) === 2 && r.object.w === 300);
  r = run([rect("a", 0, 0, 300, 300), rect("b", 100, 100, 100, 100)], "subtract");
  check("subtract punches a hole", !("error" in r) && subs((r.object as PathObj).d) === 2);
  r = run([rect("a", 0, 0, 100, 100), rect("b", 50, 50, 100, 100)], "exclude");
  check("exclude keeps both L-shapes", !("error" in r) && subs((r.object as PathObj).d) === 2);
  const donut = { ...base, id: "d", name: "d", kind: "path", x: 0, y: 0, w: 100, h: 100, fill: "#000",
    d: "M 0 0 L 100 0 L 100 100 L 0 100 Z M 30 30 L 30 70 L 70 70 L 70 30 Z" } as VecObject;
  r = run([donut, rect("b", 50, 10, 100, 100)], "union");
  check("compound source is refused, not stitched", "error" in r);
  // combine releases contents of a removed frame and keeps z-position
  const frame = rect("f", 0, 0, 100, 100), inner = rect("in", 10, 10, 20, 20, { clip: { frameId: "f" } });
  const res = combineObjects([rect("bg", 0, 0, 999, 999), frame, inner, rect("g", 50, 0, 100, 100)], ["f", "g"], "union", 1);
  if ("error" in res) check("combine with frame", false, res.error);
  else {
    const out = applyCombine([rect("bg", 0, 0, 999, 999), frame, inner, rect("g", 50, 0, 100, 100)], res);
    check("combine releases contents of a removed frame", !out.find((o) => o.id === "in")!.clip);
    check("combine result takes the first source's z-index", out[1].id === res.object.id, out.map((o) => o.id).join(","));
  }
}

// ---- text
{
  const lines = layoutText("ab   cd ef", 20, 400, "Inter", 1000);
  check("wrap keeps whitespace runs", lines[0] === "ab   cd ef", JSON.stringify(lines));
  const raw = "hello world again";
  const wrapped = layoutText(raw, 20, 400, "Inter", 60);
  const starts = lineStarts(raw, wrapped);
  check("every wrapped line is an exact slice of the raw text", wrapped.every((l, i) => raw.slice(starts[i], starts[i] + l.length) === l), JSON.stringify(wrapped));
  const clip = clipShapeSvg({ ...base, id: "t", name: "t", kind: "text", x: 10, y: 300, w: 100, h: 50, fill: "#000", text: "HI", lines: ["HI"], wrapW: null, fontSize: 100, fontWeight: 700 } as VecObject);
  check("text clip region sits on the text baseline", clip.includes(`y="385"`), clip);
}

// ---- export
{
  const f = rect("F", 100, 100, 50, 50);
  const p = { ...path("P", [node(0, 0), node(50, 0), node(50, 50)]), x: 100, y: 100, w: 50, h: 50, clip: { frameId: "F" } } as VecObject;
  const svg = objectsToSVG([f, p]);
  check("clipped export wraps (clip not inside the node transform)", /<g clip-path="url\(#vl-clip-F\)"><g [^>]*transform="translate/.test(svg), svg.slice(0, 400));
  check("export strips XML-illegal control chars", esc("a\u000bb") === "ab");
}

// ---- svg import path parser
{
  const subs = parsePathData("M18 6 6 18M6 6l12 12")!;
  check("explicit M after an open subpath starts a new subpath", subs.length === 2, JSON.stringify(subs.length));
  const arc = parsePathData("M0 0 a5 5 0 0110 0")!;
  const last = arc[0].nodes[arc[0].nodes.length - 1];
  check("compact arc flags parse", near(last.x, 10) && near(last.y, 0), JSON.stringify(last));
}

// ---- store: reorder frames with their contents, undo restores grid
{
  reset([rect("f", 0, 0, 100, 100), rect("c", 0, 0, 10, 10, { clip: { frameId: "f" } }), rect("z", 0, 0, 5, 5)]);
  useDoc.setState({ selection: ["f"] });
  useDoc.getState().bringToFront();
  check("bring-to-front keeps contents above their frame", useDoc.getState().objects.map((o) => o.id).join(",") === "z,f,c", useDoc.getState().objects.map((o) => o.id).join(","));
  useDoc.getState().setPage({ w: 595, h: 842, name: "A4", presetId: "a4" });
  useDoc.getState().checkpoint();
  const before = JSON.stringify(useDoc.getState().layoutBlueprint);
  useDoc.getState().setPage({ w: 1920, h: 1080, name: "HD", presetId: "hd" });
  useDoc.getState().undo();
  check("undo across a page change restores its grid", JSON.stringify(useDoc.getState().layoutBlueprint) === before);
}

// ---- per-letter span sizes drive line metrics + box size
{
  const base = { text: "small BIG", lines: ["small BIG"], fontSize: 20 };
  const plain = textLineMetrics(base);
  const sized = textLineMetrics({ ...base, spans: [{ start: 6, end: 9, fontSize: 60 }] });
  check("a bigger span letter grows its line", sized.h === 60 * 1.2 && sized.baselines[0] === 60 * 0.85 && plain.h === 20 * 1.2, JSON.stringify(sized));
  const m = measureTextBlock({ lines: ["small BIG"], fontSize: 20, fontWeight: 400, fontFamily: "Inter", text: "small BIG", spans: [{ start: 6, end: 9, fontSize: 60 }] });
  const m0 = measureTextBlock({ lines: ["small BIG"], fontSize: 20, fontWeight: 400, fontFamily: "Inter" });
  check("span size widens the measured box", m.w > m0.w && m.h > m0.h, JSON.stringify([m, m0]));
}

// ---- clip contents never go below their frame
{
  reset([rect("z", 0, 0, 5, 5), rect("f", 0, 0, 100, 100), rect("c", 0, 0, 10, 10, { clip: { frameId: "f" } })]);
  useDoc.setState({ selection: ["c"] });
  useDoc.getState().sendToBack();
  check("send-to-back stops content just above its frame", useDoc.getState().objects.map((o) => o.id).join(",") === "z,f,c", useDoc.getState().objects.map((o) => o.id).join(","));
  const before = useDoc.getState().past.length;
  useDoc.getState().sendBackward();
  check("a blocked send-backward records no undo step", useDoc.getState().past.length === before);
}

// ---- library: slim index, duplicate keeps the grid, delete stays deleted
{
  const mem = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  };
  const { useLibrary } = await import("../src/store/library.ts");
  reset([rect("a", 0, 0, 10, 10)]);
  useDoc.getState().setLayoutBlueprint({ columns: 7 });
  const id = useLibrary.getState().saveCurrent("proj")!;
  const index = JSON.parse(mem.get("vectoline.library.v1")!);
  check("library index holds no object copies", index[0].doc.objects.length === 0);
  useLibrary.getState().duplicateEntry(id);
  const copyId = useLibrary.getState().entries[0].id;
  const copy = JSON.parse(mem.get(`vectoline.doc.${copyId}`)!);
  check("duplicate keeps objects + layout grid", copy.objects.length === 1 && copy.layoutBlueprint?.columns === 7, JSON.stringify(copy.layoutBlueprint));
  useLibrary.getState().deleteEntry(copyId);
  useLibrary.getState().deleteEntry(id);
  check("deleting every project marks the library migrated (no resurrection)", mem.get("vectoline.library.migrated") === "1" && useLibrary.getState().entries.length === 0);
}

// ---- shadow opacity survives sanitize/load and reaches the filter
{
  const { sanitizeShadow } = await import("../src/canvas/types.ts");
  const { shadowDefXml } = await import("../src/canvas/paint.ts");
  const s = sanitizeShadow({ color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 0.3 });
  check("shadow keeps its opacity", s?.opacity === 0.3, JSON.stringify(s));
  check("filter uses the shadow opacity", /flood-opacity="0.3"/.test(shadowDefXml("f", s!)));
  check("legacy shadows keep the historic strength", /flood-opacity="0.45"/.test(shadowDefXml("f", { color: "#000000", dx: 0, dy: 4, blur: 12 })));
  reset([]);
  useDoc.getState().loadDoc({ w: 100, h: 100, name: "t", presetId: "x" }, [rect("s", 0, 0, 10, 10, { shadow: { color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 0.2 } })]);
  check("load keeps shadow opacity", useDoc.getState().objects[0].shadow?.opacity === 0.2);
}

// ---- 2026-11-05 bug hunt
{
  const { styledRuns } = await import("../src/canvas/text.ts");
  const runs = styledRuns("Hello", 0, [{ start: 2, end: 5, fontFamily: "Playfair Display" }]);
  check("span runs carry the font's registry key (outlines look it up)", runs[1]?.style?.fontKey === "Playfair Display", JSON.stringify(runs));

  const { mapFont } = await import("../src/canvas/svgImport.ts");
  check("imported sans-serif stacks stay sans", mapFont("Arial, sans-serif") === "Inter" && mapFont("sans-serif") === "Inter", mapFont("Arial, sans-serif"));
  check("imported serif stacks map to a serif", mapFont("Georgia, serif") === "Merriweather");
  check("font names match whole, not as substrings", mapFont("SF Pro Display") !== "Play", mapFont("SF Pro Display"));

  // T after C does not reflect the cubic's control: the last segment is straight
  const subs = parsePathData("M0 0 C10 -10 20 -10 30 0 T60 0")!;
  const last = subs[0].nodes[subs[0].nodes.length - 1];
  const prev = subs[0].nodes[subs[0].nodes.length - 2];
  const flat = (n: BezNode | undefined) => !n || Math.abs(n.y) < 1e-6;
  check("T after C starts from the current point (no stray bulge)", flat({ ...prev, y: prev.h2?.y ?? 0 } as BezNode) && flat({ ...last, y: last.h1?.y ?? 0 } as BezNode), JSON.stringify(subs[0].nodes));

  const star = { ...base, id: "st", name: "st", kind: "star", x: 0, y: 0, w: 100, h: 100, points: 5, innerRatio: 0.5, fill: "#000000", stroke: "#111111", strokeWidth: 2, strokeDash: [2, 1], strokeCap: "butt" } as VecObject;
  const box = { x: 0, y: 0, w: 100, h: 100 };
  const fy = transformObject(star, box, box, { mx: false, my: true });
  check("vertical flip of a dashed star keeps dash + caps", fy.strokeDash?.join() === "2,1" && fy.strokeCap === "butt", JSON.stringify({ d: fy.strokeDash, c: fy.strokeCap }));

  const grad = rect("g", 0, 0, 100, 100, { fill: { stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#ffffff" }], angle: 90 }, shadow: { color: "#000000", dx: 6, dy: 4, blur: 8 } });
  const fx = transformObject(grad, box, box, { mx: true, my: false });
  check("horizontal flip mirrors gradient angle + shadow", (fx.fill as { angle: number }).angle === 270 && fx.shadow?.dx === -6 && fx.shadow?.dy === 4, JSON.stringify({ f: fx.fill, s: fx.shadow }));

  const { releaseTextPath } = await import("../src/canvas/textPath.ts");
  const tpo = {
    ...base, id: "tp", name: "tp", kind: "text", x: 0, y: 0, w: 120, h: 40, rotation: 90, fill: "#000000",
    text: "hi", lines: ["hi"], fontSize: 16, fontWeight: 400, fontFamily: "Inter", align: "left", wrapW: null,
    onPath: { d: "M10 20 L110 20", offset: 0 },
  } as unknown as VecObject;
  const rel = releaseTextPath(tpo as never);
  const p = rel.find((o) => o.kind === "path");
  // the baseline's centre (60, 20) turns 90° about the box centre (60, 20) → stays put; the path keeps the rotation
  check("releasing rotated text-on-path keeps the baseline in place", !!p && p.rotation === 90 && near(p.x + p.w / 2, 60, 1) && near(p.y + p.h / 2, 20, 1), JSON.stringify(p));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
