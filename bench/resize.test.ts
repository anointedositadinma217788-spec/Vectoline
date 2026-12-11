// Run: node --import ./bench/loader.mjs --test bench/resize.test.ts
// Grouped text keeps its shape on resize: a multi-selection holding text
// scales by one factor from every handle (keepAspect).
import { test } from "node:test";
import assert from "node:assert/strict";
import { resizeBox } from "../src/canvas/resizeBox.ts";
import { transformObject, type Box, type VecObject } from "../src/canvas/types.ts";

const text = (id: string, y: number): VecObject =>
  ({
    id, name: id, kind: "text", x: 100, y, w: 200, h: 40, rotation: 0,
    fill: "#000", stroke: "none", strokeWidth: 0, opacity: 100,
    text: id, lines: [id], wrapW: 200, fontSize: 32, fontWeight: 400, fontFamily: "inter",
  }) as VecObject;
const box: Box = { x: 100, y: 100, w: 200, h: 100 }; // two lines: y 100 and 160

const resizeGroup = (handle: Parameters<typeof resizeBox>[1], dx: number, dy: number, keepAspect: boolean) => {
  const { box: nb, mx, my } = resizeBox(box, handle, dx, dy, false, false, keepAspect);
  return { nb, objs: [text("a", 100), text("b", 160)].map((o) => transformObject(o, box, nb, { mx, my })) as (VecObject & { fontSize: number; wrapW: number })[] };
};

test("side handle on a text group scales proportionally", () => {
  const { nb, objs } = resizeGroup("e", 200, 0, true);
  assert.deepEqual(nb, { x: 100, y: 50, w: 400, h: 200 }); // ×2, centred vertically
  const [a, b] = objs;
  assert.equal(a.fontSize, 64);
  assert.equal(b.fontSize, 64);
  assert.equal(a.wrapW, 400); // same factor: line breaks unchanged
  assert.equal(b.y - a.y, 120); // the gap scales with the text, no overlap
  assert.ok(a.y + a.h <= b.y);
});

test("free stretch (old behaviour) is what overlapped the lines", () => {
  const { objs } = resizeGroup("e", 200, 0, false);
  const [a, b] = objs;
  // font ×2 but the gap ×1: 80px-tall text 60px apart
  assert.equal(a.fontSize, 64);
  assert.equal(b.y - a.y, 60);
});

test("each handle anchors the opposite side", () => {
  assert.deepEqual(resizeBox(box, "w", -200, 0, false, false, true).box, { x: -100, y: 50, w: 400, h: 200 });
  assert.deepEqual(resizeBox(box, "s", 0, 100, false, false, true).box, { x: 0, y: 100, w: 400, h: 200 });
  assert.deepEqual(resizeBox(box, "n", 0, 50, false, false, true).box, { x: 150, y: 150, w: 100, h: 50 });
  assert.deepEqual(resizeBox(box, "se", 200, 0, false, false, true).box, { x: 100, y: 100, w: 400, h: 200 });
});

test("dragging past the anchor flips only the dragged axis", () => {
  const r = resizeBox(box, "e", -400, 0, false, false, true);
  assert.equal(r.mx, true);
  assert.equal(r.my, false);
  assert.deepEqual(r.box, { x: -100, y: 100, w: 200, h: 100 });
});

test("without keepAspect, side handles still stretch freely", () => {
  assert.deepEqual(resizeBox(box, "e", 200, 0, false, false).box, { x: 100, y: 100, w: 400, h: 100 });
  assert.deepEqual(resizeBox(box, "e", 200, 0, true, false).box, { x: 100, y: 100, w: 400, h: 100 }); // Shift: corners only
});

test("Alt + keepAspect scales about the centre", () => {
  assert.deepEqual(resizeBox(box, "e", 100, 0, false, true, true).box, { x: 0, y: 50, w: 400, h: 200 });
});
