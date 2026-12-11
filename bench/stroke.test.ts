// Run: node --import ./bench/loader.mjs --test bench/stroke.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDash, cleanTracking, strokeStyle, type VecObject } from "../src/canvas/types.ts";
import { objectsToSVG } from "../src/canvas/export.ts";
import { measureLineWidth, syncTextBox, trackingWidth } from "../src/canvas/text.ts";
import { transferStyle } from "../src/canvas/eyedropper.ts";

const base = { x: 0, y: 0, w: 100, h: 50, rotation: 0, fill: "#ff0000", stroke: "#000000", strokeWidth: 4, opacity: 100 };
const rect = (extra: Partial<VecObject> = {}) => ({ id: "r", name: "r", kind: "rect", rx: 0, ...base, ...extra }) as VecObject;
const line = (extra: Partial<VecObject> = {}) => ({ id: "l", name: "l", kind: "line", ...base, ...extra }) as VecObject;
const poly = (extra: Partial<VecObject> = {}) => ({ id: "p", name: "p", kind: "polygon", sides: 6, ...base, ...extra }) as VecObject;
const text = (extra: Record<string, unknown> = {}) => ({
  id: "t", name: "t", kind: "text", ...base, text: "LOGO", lines: ["LOGO"], wrapW: null,
  fontSize: 40, fontWeight: 700, fontFamily: "Inter", ...extra,
}) as VecObject;

test("defaults reproduce each kind's historic stroke look", () => {
  assert.deepEqual(strokeStyle(rect()), { cap: "butt", join: "miter", dash: null });
  assert.deepEqual(strokeStyle(line()), { cap: "round", join: "round", dash: null });
  assert.deepEqual(strokeStyle(poly()), { cap: "butt", join: "round", dash: null });
});

test("explicit caps/joins win; garbage falls back to defaults", () => {
  assert.equal(strokeStyle(rect({ strokeCap: "round", strokeJoin: "bevel" })).join, "bevel");
  assert.equal(strokeStyle(line({ strokeCap: "butt" })).cap, "butt");
  assert.equal(strokeStyle(rect({ strokeCap: "zigzag" as never })).cap, "butt");
});

test("dash pattern scales with stroke width", () => {
  assert.equal(strokeStyle(rect({ strokeDash: [3, 2] })).dash, "12 8"); // width 4
  assert.equal(strokeStyle(rect({ strokeDash: [3, 2], strokeWidth: 0 })).dash, "1.5 1"); // min unit 0.5
  assert.equal(strokeStyle(line({ strokeDash: [0, 2] })).dash, "0 8"); // round dots
});

test("cleanDash rejects bad patterns", () => {
  assert.equal(cleanDash([]), null);
  assert.equal(cleanDash([0, 0]), null);
  assert.equal(cleanDash([1, -1]), null);
  assert.equal(cleanDash(new Array(9).fill(1)), null);
  assert.equal(cleanDash("3 2"), null);
  assert.deepEqual(cleanDash([3.333, 2]), [3.33, 2]);
});

test("export writes caps, joins and dashes", () => {
  const svg = objectsToSVG([rect({ strokeCap: "round", strokeJoin: "bevel", strokeDash: [3, 2] })]);
  assert.match(svg, /stroke-linecap="round"/);
  assert.match(svg, /stroke-linejoin="bevel"/);
  assert.match(svg, /stroke-dasharray="12 8"/);
  const plain = objectsToSVG([line()]);
  assert.match(plain, /stroke-linecap="round"/);
  assert.doesNotMatch(plain, /dasharray/);
});

test("tracking: clamp, width maths and export attribute", () => {
  assert.equal(cleanTracking(5), 1);
  assert.equal(cleanTracking(-1), -0.2);
  assert.equal(cleanTracking(Number.NaN), 0);
  assert.equal(trackingWidth("LOGO", 40, 0.1), 12); // 3 gaps × 4px
  assert.equal(trackingWidth("A", 40, 0.5), 0);
  const plain = measureLineWidth("LOGO", 40, 700, "Inter");
  assert.equal(measureLineWidth("LOGO", 40, 700, "Inter", 0.1), plain + 12);
  const wide = syncTextBox({ text: "LOGO", lines: [], wrapW: null, fontSize: 40, fontWeight: 700, fontFamily: "Inter", letterSpacing: 0.25 });
  const tight = syncTextBox({ text: "LOGO", lines: [], wrapW: null, fontSize: 40, fontWeight: 700, fontFamily: "Inter" });
  assert.equal(wide.w - tight.w, 30);
  assert.match(objectsToSVG([text({ letterSpacing: 0.25 })]), /letter-spacing="10"/);
  assert.doesNotMatch(objectsToSVG([text()]), /letter-spacing/);
});

test("eyedropper style copy carries stroke styling and tracking", () => {
  const out = transferStyle(rect({ strokeCap: "round", strokeDash: [3, 2] }), poly({ strokeJoin: "bevel" }));
  assert.equal(out.strokeCap, "round");
  assert.deepEqual(out.strokeDash, [3, 2]);
  assert.equal(out.strokeJoin, undefined); // source had none → default look
  const t = transferStyle(text({ letterSpacing: 0.2 }), text()) as VecObject & { letterSpacing?: number };
  assert.equal(t.letterSpacing, 0.2);
});
