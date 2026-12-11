// Run: node --import ./bench/loader.mjs --test bench/eyedropper.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  objectPaintHex, readPixel, refineSample, rgbToHex, sampleAt, samplerBounds, samplerScale, transferStyle, type Sampler,
} from "../src/canvas/eyedropper.ts";
import { useDoc } from "../src/store/doc.ts";
import type { TextObj, VecObject } from "../src/canvas/types.ts";

const page = { w: 100, h: 80, name: "t", presetId: "custom" };

function rect(id: string, extra: Partial<VecObject> = {}): VecObject {
  return {
    id, name: id, kind: "rect", rx: 0, x: 0, y: 0, w: 10, h: 10, rotation: 0,
    fill: "#112233", stroke: "none", strokeWidth: 0, opacity: 100, ...extra,
  } as VecObject;
}
function line(id: string, extra: Partial<VecObject> = {}): VecObject {
  return { ...rect(id), kind: "line", fill: "transparent", stroke: "#445566", strokeWidth: 2, ...extra } as VecObject;
}
function text(id: string, extra: Partial<TextObj> = {}): TextObj {
  return {
    ...rect(id), kind: "text", text: "Hi", lines: ["Hi"], wrapW: null,
    fontSize: 20, fontWeight: 400, fontFamily: "inter", fill: "#000000", ...extra,
  } as TextObj;
}

/** w×h RGBA buffer filled by fn(x, y) → [r, g, b, a] */
function buf(w: number, h: number, fn: (x: number, y: number) => number[]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fn(x, y), (y * w + x) * 4);
  return d;
}

test("rgbToHex pads, rounds and clamps", () => {
  assert.equal(rgbToHex({ r: 0, g: 15.6, b: 255 }), "#0010ff");
  assert.equal(rgbToHex({ r: -4, g: 300, b: 127.4 }), "#00ff7f");
});

test("readPixel: exact pixel, edges and empty", () => {
  const d = buf(3, 3, (x, y) => (x === 1 && y === 1 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  assert.deepEqual(readPixel(d, 3, 3, 1, 1, 1), { r: 255, g: 0, b: 0, a: 255 });
  assert.equal(readPixel(d, 3, 3, 0, 0, 1), null); // transparent
  assert.equal(readPixel(d, 3, 3, 9, 9, 1), null); // outside
});

test("readPixel: averages are alpha-weighted (transparent neighbours never grey it)", () => {
  const d = buf(3, 3, (x) => (x === 0 ? [0, 0, 255, 255] : x === 1 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  const c = readPixel(d, 3, 3, 1, 1, 3)!;
  assert.equal(rgbToHex(c), "#800080"); // half blue, half red; the empty column ignored
  assert.ok(Math.abs(c.a - 170) < 1); // coverage 6/9 of 255
});

test("readPixel: block clipped at the raster edge", () => {
  const d = buf(2, 2, () => [10, 20, 30, 255]);
  assert.equal(rgbToHex(readPixel(d, 2, 2, 0, 0, 5)!), "#0a141e");
});

test("sampleAt maps world → raster pixels", () => {
  const d = buf(4, 4, (x, y) => [x * 60, y * 60, 0, 255]);
  const s = { data: d, canvas: { width: 4, height: 4 }, ox: -10, oy: -10, scale: 0.2 } as unknown as Sampler;
  assert.equal(rgbToHex(sampleAt(s, 0, 5, 1)!), "#78b400"); // px 2 → 120, py 3 → 180
  assert.equal(sampleAt(s, -11, 0, 1), null);
  assert.equal(sampleAt({ ...s, data: null }, 0, 0, 1), null);
});

test("samplerBounds covers the page and off-page objects, skipping hidden/guides", () => {
  const b = samplerBounds([rect("a", { x: 200, y: 0 }), rect("h", { x: -900, hidden: true }), rect("g", { x: -900, guide: true })], page);
  assert.ok(b.all.x <= -50 && b.all.y <= -40);
  assert.ok(b.all.x + b.all.w >= 210);
  assert.ok(b.all.x > -900);
  assert.equal(samplerBounds([], page).content, null);
});

test("samplerScale caps the raster at ~4M pixels and 2x", () => {
  assert.equal(samplerScale(100, 100), 2);
  const s = samplerScale(10000, 10000);
  assert.ok(10000 * s * 10000 * s <= 4_000_001);
});

test("objectPaintHex: fill, gradient first stop, stroke-only shapes", () => {
  assert.equal(objectPaintHex(rect("a", { fill: "#ABC" })), "#aabbcc");
  assert.equal(objectPaintHex(rect("a", { fill: { stops: [{ offset: 0, color: "#ff0000" }] } })), "#ff0000");
  assert.equal(objectPaintHex(line("l")), "#445566");
  assert.equal(objectPaintHex(rect("a", { fill: "transparent", stroke: "#00ff00", strokeWidth: 1 })), "#00ff00");
  assert.equal(objectPaintHex(rect("a", { fill: "none", stroke: "none" })), null);
});

test("transferStyle: full paint, gradient deep-copied, shadow and opacity", () => {
  const grad = { stops: [{ offset: 0, color: "#ff0000" }, { offset: 1, color: "#0000ff" }], angle: 45 };
  const src = rect("s", { fill: grad, stroke: "#123456", strokeWidth: 3, opacity: 60, shadow: { color: "#000000", dx: 1, dy: 2, blur: 4 } });
  const out = transferStyle(src, rect("d", { x: 99 }));
  assert.deepEqual(out.fill, grad);
  assert.notEqual(out.fill, grad);
  assert.equal(out.stroke, "#123456");
  assert.equal(out.strokeWidth, 3);
  assert.equal(out.opacity, 60);
  assert.deepEqual(out.shadow, src.shadow);
  assert.equal(out.x, 99); // geometry untouched
  const noShadow = transferStyle(rect("s2"), rect("d", { shadow: { color: "#000000", dx: 1, dy: 1, blur: 1 } }));
  assert.equal(noShadow.shadow, undefined);
});

test("transferStyle: lines and images only take what they can show", () => {
  const onLine = transferStyle(rect("s", { fill: "#ff00aa", stroke: "#000000", strokeWidth: 9 }), line("l"));
  assert.equal(onLine.stroke, "#ff00aa"); // fill colour becomes the line's ink
  assert.equal(onLine.strokeWidth, 2);
  assert.equal(onLine.fill, "transparent");
  const lineToRect = transferStyle(line("l"), rect("d"));
  assert.equal(lineToRect.fill, "#112233"); // a line has no fill to give
  const img = { ...rect("i"), kind: "image", src: "data:", naturalW: 1, naturalH: 1, opacity: 100 } as VecObject;
  const outImg = transferStyle(rect("s", { opacity: 40, fill: "#ff0000" }), img);
  assert.equal(outImg.opacity, 40);
  assert.equal(outImg.fill, "#112233");
});

test("transferStyle: text→text takes the typeface and clears overridden spans", () => {
  const src = text("s", { fill: "#ff0000", fontFamily: "playfair", fontWeight: 700 });
  const dst = text("d", { spans: [{ start: 0, end: 1, fill: "#00ff00", fontSize: 30 }, { start: 1, end: 2, fontWeight: 300 }] });
  const out = transferStyle(src, dst) as TextObj;
  assert.equal(out.fill, "#ff0000");
  assert.equal(out.fontFamily, "playfair");
  assert.equal(out.fontWeight, 700);
  assert.deepEqual(out.spans, [{ start: 0, end: 1, fontSize: 30 }]); // size override survives
  assert.equal(out.outlineOn, false);
});

test("transferStyle: a stroked shape turns a text outline on", () => {
  const out = transferStyle(rect("s", { stroke: "#000000", strokeWidth: 2 }), text("d")) as TextObj;
  assert.equal(out.outlineOn, true);
  assert.equal(out.fontFamily, "inter"); // non-text source never changes the typeface
});

test("refineSample: antialiased edge snaps to the exact paint", () => {
  assert.equal(refineSample("#1a2a3a", rect("a")), "#112233");
  assert.equal(refineSample("#f0f0f0", rect("a")), "#f0f0f0"); // far away: what you see
});

test("refineSample: text and lines always give their own colour", () => {
  assert.equal(refineSample("#ffffff", text("t", { fill: "#222222" })), "#222222"); // glyph miss
  const spanned = text("t", { fill: "#000000", spans: [{ start: 0, end: 1, fill: "#ff0000" }] });
  assert.equal(refineSample("#f01010", spanned), "#ff0000");
  assert.equal(refineSample("#cccccc", line("l")), "#445566");
});

test("refineSample: translucent, gradient and image hits keep the rendered pixel", () => {
  assert.equal(refineSample("#8899aa", rect("a", { opacity: 50 })), "#8899aa");
  assert.equal(refineSample("#8899aa", rect("a", { fill: { stops: [{ offset: 0, color: "#000000" }] } })), "#8899aa");
  const img = { ...rect("i"), kind: "image", src: "data:", naturalW: 1, naturalH: 1 } as VecObject;
  assert.equal(refineSample("#8899aa", img), "#8899aa");
});

test("refineSample: no pixels (tainted raster) falls back to the object's paint", () => {
  assert.equal(refineSample(null, rect("a")), "#112233");
  assert.equal(refineSample(null, null), null);
  assert.equal(refineSample("#123123", null), "#123123");
});

function reset(objects: VecObject[], selection: string[] = []) {
  useDoc.setState({ objects, selection, past: [], future: [], pastPage: [], futurePage: [], colorTarget: "fill", gestureActive: false, eyeLast: null });
}

test("pickColor paints the selection's fill in one undo step", () => {
  reset([rect("a"), rect("b")], ["a"]);
  useDoc.getState().pickColor("#FF8800");
  const s = useDoc.getState();
  assert.equal(s.objects[0].fill, "#ff8800");
  assert.equal(s.objects[1].fill, "#112233");
  assert.equal(s.past.length, 1);
  assert.equal(s.eyeLast, "#ff8800");
  s.undo();
  assert.equal(useDoc.getState().objects[0].fill, "#112233");
});

test("pickColor: Shift paints the other channel", () => {
  reset([rect("a")], ["a"]);
  useDoc.getState().pickColor("#00ff00", true);
  const o = useDoc.getState().objects[0];
  assert.equal(o.stroke, "#00ff00");
  assert.ok(o.strokeWidth > 0); // a hollow stroke gets a visible width
  assert.equal(o.fill, "#112233");
});

test("pickColor: same colour again pushes no dead undo step", () => {
  reset([rect("a")], ["a"]);
  useDoc.getState().pickColor("#112233");
  assert.equal(useDoc.getState().past.length, 0);
});

test("pickColor without a selection sets the default for new objects only", () => {
  reset([rect("a")]);
  useDoc.getState().pickColor("#abcdef");
  const s = useDoc.getState();
  assert.equal(s.fill, "#abcdef");
  assert.equal(s.objects[0].fill, "#112233");
  assert.equal(s.past.length, 0);
});

test("pickColor skips locked targets and rejects garbage", () => {
  reset([rect("a", { locked: true })], ["a"]);
  useDoc.getState().pickColor("#ffffff");
  useDoc.getState().pickColor("not-a-colour");
  const s = useDoc.getState();
  assert.equal(s.objects[0].fill, "#112233");
  assert.equal(s.past.length, 0);
});

test("pickStyle copies onto the selection (never the source) in one step", () => {
  const src = rect("s", { fill: "#ff0000", opacity: 50, locked: true });
  reset([src, rect("a"), rect("b")], ["a", "b", "s"]);
  useDoc.getState().pickStyle("s");
  const s = useDoc.getState();
  assert.equal(s.objects[1].fill, "#ff0000");
  assert.equal(s.objects[2].opacity, 50);
  assert.equal(s.objects[0].opacity, 50);
  assert.equal(s.past.length, 1);
  useDoc.getState().pickStyle("s"); // already matching: no new step
  assert.equal(useDoc.getState().past.length, 1);
});

test("pickStyle without targets makes the source the default style", () => {
  reset([rect("s", { fill: "#ff0000", stroke: "#00ff00", strokeWidth: 5, opacity: 70 })]);
  useDoc.getState().pickStyle("s");
  const s = useDoc.getState();
  assert.equal(s.fill, "#ff0000");
  assert.equal(s.stroke, "#00ff00");
  assert.equal(s.strokeWidth, 5);
  assert.equal(s.opacity, 70);
  assert.equal(s.past.length, 0);
});
