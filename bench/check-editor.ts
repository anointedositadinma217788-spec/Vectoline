// Editor regressions from the 2026-10-17 audit: history by reference, batch
// inserts, async-insert landing, status messages, photo encoding, export fonts.
// Run: node --import ./bench/loader.mjs bench/check-editor.ts
import { readFile } from "node:fs/promises";
import { useDoc, flashStatus, landsIn } from "../src/store/doc.ts";
import { hasAlpha } from "../src/canvas/insertImage.ts";
import { usedFaces, embedFonts, setFontDataLoader } from "../src/canvas/embedFonts.ts";
import { visibleBBox, visibleBBoxOf } from "../src/canvas/clip.ts";
import type { VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const st = () => useDoc.getState();
const rect = (id: string, x = 0, extra: object = {}): VecObject =>
  ({ id, name: id, kind: "rect", x, y: 0, w: 10, h: 10, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
const text = (id: string, extra: object = {}): VecObject =>
  ({ id, name: id, kind: "text", x: 0, y: 0, w: 100, h: 40, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, text: "Hello", lines: ["Hello"], fontSize: 32, fontWeight: 700, fontFamily: "Inter", wrapW: null, ...extra }) as VecObject;
const reset = (objects: VecObject[] = []) =>
  useDoc.setState({ objects, selection: [], past: [], future: [], pastPage: [], futurePage: [], gestureActive: false });

// ---- history holds references; undo/redo stay exact
{
  reset([rect("a"), rect("b", 20)]);
  st().checkpoint();
  check("snapshot shares the live array (no deep clone)", st().past[0] === st().objects);
  st().updateObject("a", { x: 50 });
  check("an update replaces, never mutates, the snapshot", st().past[0][0].x === 0 && st().objects[0].x === 50);
  check("history objects are frozen under test", Object.isFrozen(st().past[0][0]));
  st().undo();
  check("undo restores the pre-update object", st().objects[0].x === 0);
  st().redo();
  check("redo re-applies it", st().objects[0].x === 50);
}

// ---- batch insert
{
  reset([rect("u")]);
  st().setSelection(["u"]);
  const before = st().past.length;
  const got = st().addObjects([rect("n1"), rect("n2"), rect("u")]);
  check("addObjects: one history step", st().past.length === before + 1);
  check("addObjects: selection untouched by default", st().selection.join() === "u");
  check("addObjects: colliding id regenerated", got.length === 3 && got[2].id !== "u" && new Set(st().objects.map((o) => o.id)).size === 4);
  const n = st().past.length;
  st().addObjects([rect("n3")], { history: false, select: true });
  check("addObjects history:false pushes nothing", st().past.length === n);
  check("addObjects select:true selects the new ids", st().selection.join() === "n3");
  check("addObjects of nothing is a no-op", st().addObjects([]).length === 0 && st().past.length === n);
}

// ---- async inserts wait for the gesture, and only land in their document
{
  reset();
  const gen = st().docGen;
  useDoc.setState({ gestureActive: true });
  let landed: boolean | null = null;
  void landsIn(gen).then((v) => (landed = v));
  await sleep(10);
  check("landsIn waits while a gesture is live", landed === null);
  useDoc.setState({ gestureActive: false });
  await sleep(0);
  check("landsIn resolves true after the gesture", landed === true);
  st().newDoc();
  check("landsIn is false once another document is open", (await landsIn(gen)) === false);
}

// ---- status messages: a timer only clears its own message
{
  flashStatus("first", 20);
  await sleep(5);
  flashStatus("second", 200);
  await sleep(40);
  check("an older timer never clears a newer message", st().jimooError === "second");
  await sleep(200);
  check("the message clears after its own time", st().jimooError === "");
}

// ---- photo encoding: alpha detection
{
  const opaque = new Uint8ClampedArray(4 * 64).fill(255);
  const holed = new Uint8ClampedArray(opaque);
  holed[4 * 32 + 3] = 0;
  check("opaque pixels → no alpha (JPEG path)", !hasAlpha(opaque));
  check("a transparent pixel → alpha (PNG path)", hasAlpha(holed, 1));
}

// ---- export fonts: used faces get embedded as data URLs
{
  const objs = [
    text("t1"),
    text("t2", { fontFamily: "Bebas Neue", fontWeight: 400, text: "Café crème" }),
    text("t3", { fontFamily: "Nope Sans", fontWeight: 650, spans: [{ start: 0, end: 2, fontWeight: 400 }] }),
    text("t4", { hidden: true, fontFamily: "Lobster" }),
    rect("r"),
  ];
  const { faces, ext } = usedFaces(objs);
  const keys = faces.map((f) => `${f.family}|${f.weight}`).sort();
  check("faces: families + snapped weights, unknown → default font", keys.join() === ["Bebas Neue|400", "Inter|700", "Space Grotesk|600", "Space Grotesk|400"].sort().join(), keys.join());
  check("hidden text adds no face", !keys.some((k) => k.startsWith("Lobster")));
  check("latin-1 accents stay in the latin subset", ext === false);
  check("latin-ext needed for ő", usedFaces([text("x", { text: "Erdős" })]).ext === true);
  setFontDataLoader(async (file) => {
    try {
      return (await readFile(`node_modules/@fontsource/${file.replace(/-latin.*$/, "")}/files/${file}`)).toString("base64");
    } catch {
      return null;
    }
  });
  const svg = await embedFonts('<svg xmlns="http://www.w3.org/2000/svg"><text>x</text></svg>', [text("t1")]);
  check("embedded @font-face sits inside the root svg", /^<svg [^>]*><style>@font-face\{font-family:'Inter';font-style:normal;font-weight:700;/.test(svg), svg.slice(0, 160));
  check("font data is a real woff", /url\(data:font\/woff;base64,d09GR/.test(svg));
  check("no text → svg unchanged", (await embedFonts("<svg></svg>", [rect("r")])) === "<svg></svg>");
  setFontDataLoader(null);
}

// ---- visibleBBoxOf (id-map lookup) matches visibleBBox
{
  const frame = rect("f", 0, { w: 50, h: 50 });
  const inner = rect("c", 30, { w: 50, h: 50, clip: { frameId: "f" } });
  const objs = [frame, inner];
  const byId = new Map(objs.map((o) => [o.id, o] as const));
  const a = visibleBBox(objs, "c"), b = visibleBBoxOf(inner, (id) => byId.get(id));
  check("visibleBBoxOf matches visibleBBox (clipped)", JSON.stringify(a) === JSON.stringify(b) && a?.w === 20, JSON.stringify({ a, b }));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
