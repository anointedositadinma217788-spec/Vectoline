// Live repeat (radial / grid / mirror): sanitize, geometry, export, load,
// Expand and the boolean guard — pure functions + the REAL store.
// Run: node --import ./bench/loader.mjs bench/check-repeat.ts
import { useDoc } from "../src/store/doc.ts";
import { sanitizeRepeat, shapeToPath, type VecObject } from "../src/canvas/types.ts";
import { applyMat, expandRepeat, repeatBounds, repeatMatrices } from "../src/canvas/repeat.ts";
import { boundsOf, objectsToSVG } from "../src/canvas/export.ts";
import { combineObjects } from "../src/canvas/boolean.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const rect = (id: string, x: number, y: number, w: number, h: number, extra: object = {}): VecObject =>
  ({ ...base, id, name: id, kind: "rect", x, y, w, h, rx: 0, fill: "#ff0000", ...extra }) as VecObject;
const near = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;
const center = (o: VecObject) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
const reset = (objects: VecObject[], selection: string[] = []) => {
  useDoc.setState({ objects, selection, past: [], future: [], pastPage: [], futurePage: [] });
};

// ---- sanitize
{
  check("garbage repeat → null", sanitizeRepeat({ mode: "spiral" }) === null && sanitizeRepeat("x") === null && sanitizeRepeat(null) === null);
  const r = sanitizeRepeat({ mode: "radial", count: 999, radius: -5, rotate: "yes" });
  check("radial clamps count/radius", !!r && r.mode === "radial" && r.count === 64 && r.radius === 0 && r.rotate === true, JSON.stringify(r));
  check("1×1 grid draws nothing → null", sanitizeRepeat({ mode: "grid", cols: 1, rows: 1 }) === null);
  const g = sanitizeRepeat({ mode: "grid", cols: 50, rows: 2.6, gapX: NaN, gapY: 5000 });
  check("grid clamps", !!g && g.mode === "grid" && g.cols === 20 && g.rows === 3 && g.gapX === 16 && g.gapY === 1000, JSON.stringify(g));
  const m = sanitizeRepeat({ mode: "mirror", axis: "q" });
  check("mirror axis defaults to x", !!m && m.mode === "mirror" && m.axis === "x" && m.gap === 0, JSON.stringify(m));
}

// ---- geometry
{
  const o = rect("r", 0, 0, 20, 20, { repeat: { mode: "radial", count: 4, radius: 100, rotate: true } });
  const ms = repeatMatrices(o);
  check("radial: count-1 copies", ms.length === 3);
  // centre (10,10) orbits (10,110), clockwise on screen (SVG y-down): 90° → (110,110), 180° → (10,210)
  const p1 = applyMat(ms[0], center(o)), p2 = applyMat(ms[1], center(o));
  check("radial: copy 1 at 90°", near(p1.x, 110) && near(p1.y, 110), JSON.stringify(p1));
  check("radial: copy 2 opposite", near(p2.x, 10) && near(p2.y, 210), JSON.stringify(p2));
  const flat = { ...o, repeat: { mode: "radial", count: 4, radius: 100, rotate: false } } as VecObject;
  const t = repeatMatrices(flat)[0];
  check("radial no-rotate: pure translation", t[0] === 1 && t[1] === 0 && t[2] === 0 && t[3] === 1 && near(t[4], 100) && near(t[5], 100), JSON.stringify(t));

  const g = rect("g", 0, 0, 10, 20, { repeat: { mode: "grid", cols: 3, rows: 2, gapX: 5, gapY: 10 } });
  const gm = repeatMatrices(g);
  check("grid: cols*rows-1 copies", gm.length === 5);
  const last = gm[gm.length - 1];
  check("grid: steps by size + gap", last[4] === 30 && last[5] === 30, JSON.stringify(last));
  const b = repeatBounds(g);
  check("grid bounds cover all cells", b.x === 0 && b.y === 0 && b.w === 40 && b.h === 50, JSON.stringify(b));

  const mi = rect("m", 0, 0, 10, 10, { repeat: { mode: "mirror", axis: "x", gap: 4 } });
  const mp = applyMat(repeatMatrices(mi)[0], { x: 0, y: 5 });
  check("mirror: left edge lands right of the gap", near(mp.x, 24) && near(mp.y, 5), JSON.stringify(mp));
  check("no repeat → no copies", repeatMatrices(rect("n", 0, 0, 1, 1)).length === 0);
  check("bad repeat never renders", repeatMatrices(rect("n", 0, 0, 1, 1, { repeat: { mode: "grid", cols: 1, rows: 1 } })).length === 0);
}

// ---- export
{
  const o = rect("r", 0, 0, 20, 20, { repeat: { mode: "grid", cols: 2, rows: 1, gapX: 10, gapY: 0 } });
  const svg = objectsToSVG([o]);
  const ids = svg.match(/ id="[^"]*"/g) ?? [];
  check("export emits the copy under a matrix", svg.includes(`transform="matrix(1 0 0 1 30 0)"`), svg.slice(0, 400));
  check("export keeps ids unique", new Set(ids).size === ids.length, ids.join(","));
  const b = boundsOf([o]);
  check("export bounds include copies", b.x + b.w >= 50, JSON.stringify(b));
  const sh = rect("s", 0, 0, 20, 20, { shadow: { color: "#000000", dx: 0, dy: 4, blur: 4 }, repeat: { mode: "mirror", axis: "y", gap: 0 } });
  const s2 = objectsToSVG([sh]);
  check("shadowed copies keep the filter, drop the id", (s2.match(/filter="url/g) ?? []).length === 2 && (s2.match(/ id="vl-/g) ?? []).length <= 1 + (s2.match(/<filter /g) ?? []).length, s2.slice(0, 600));
}

// ---- load sanitize, conversions, boolean guard
{
  useDoc.getState().loadDoc({ w: 800, h: 600, name: "t", presetId: "x" }, [
    rect("a", 0, 0, 10, 10, { repeat: { mode: "radial", count: 1000 } }),
    rect("b", 0, 0, 10, 10, { repeat: { mode: "nope" } }),
  ]);
  const [a, b] = useDoc.getState().objects;
  check("load clamps a valid repeat", a.repeat?.mode === "radial" && (a.repeat as { count: number }).count === 64, JSON.stringify(a.repeat));
  check("load strips an invalid repeat", b.repeat === undefined);
  const p = shapeToPath(rect("c", 0, 0, 10, 10, { repeat: { mode: "mirror", axis: "x", gap: 0 } }));
  check("convert to path keeps the repeat", p?.repeat?.mode === "mirror");
  const res = combineObjects([rect("x", 0, 0, 10, 10, { repeat: { mode: "mirror", axis: "x", gap: 0 } }), rect("y", 5, 5, 10, 10)], ["x", "y"], "union", 1);
  check("boolean refuses a live repeat", "error" in res && /expand/.test(res.error), JSON.stringify(res).slice(0, 200));
}

// ---- Expand
{
  const o = rect("r", 0, 0, 20, 20, { rotation: 10, repeat: { mode: "radial", count: 4, radius: 100, rotate: true } });
  const out = expandRepeat(o);
  check("expand: source + copies", out.length === 4 && out[0].id === "r" && out[0].repeat === undefined);
  check("expand: one shared group tag", out.every((x) => x.groupId && x.groupId === out[0].groupId));
  check("expand: unique ids", new Set(out.map((x) => x.id)).size === 4);
  const ms = repeatMatrices(o);
  const c1 = center(out[1]), want = applyMat(ms[0], center(o));
  check("expand: copy centre matches the render", near(c1.x, want.x) && near(c1.y, want.y), JSON.stringify({ c1, want }));
  check("expand: radial copy is turned", near(out[1].rotation, 100) && near(out[2].rotation, -170), `${out[1].rotation} ${out[2].rotation}`);

  const tri = shapeToPath(rect("t", 0, 0, 10, 20))!;
  const m = { ...tri, repeat: { mode: "mirror", axis: "x", gap: 10 } } as VecObject;
  const [, flip] = expandRepeat(m);
  check("expand mirror: copy sits across the axis", near(flip.x, 20) && near(flip.y, 0) && flip.kind === "path", JSON.stringify({ x: flip.x, y: flip.y }));

  reset([rect("bg", 0, 0, 5, 5), o, rect("top", 0, 0, 5, 5)], ["r"]);
  useDoc.getState().expandRepeatSelection();
  const st = useDoc.getState();
  check("store expand: copies right above the source", st.objects.map((x) => x.id).slice(0, 2).join() === "bg,r" && st.objects.length === 6 && st.objects[5].id === "top");
  check("store expand: one undo step", st.past.length === 1);
  check("store expand: copies selected", st.selection.length === 4);
  st.undo();
  check("undo restores the live repeat", useDoc.getState().objects.length === 3 && !!useDoc.getState().objects[1].repeat);
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
