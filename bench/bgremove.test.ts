// Run: node --import ./bench/loader.mjs --test bench/bgremove.test.ts
// Background removal, pure part: model choice, mask clean-up and checks,
// trimming, and placing the trimmed cut-out so the subject doesn't move.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alphaBounds, BEST_MODEL, classifyGpu, cleanAlpha, coverage, drawnRect, FAST_MODEL, FAST_MODEL_CPU, judgeMask, padRect, pickModel, placeCutout, workSize,
} from "../src/bgremove/cutout.ts";

/** w×h mask with a solid square subject at [x, x+s) × [y, y+s). */
function square(w: number, h: number, x: number, y: number, s: number): Uint8Array {
  const a = new Uint8Array(w * h);
  for (let j = y; j < y + s; j++) for (let i = x; i < x + s; i++) a[j * w + i] = 255;
  return a;
}

test("model choice: Auto uses Best on every desktop, Fast on phones", () => {
  // user 2026-12-07: the people-only Fast model failed on objects; Best everywhere
  assert.deepEqual(pickModel("auto", "strong"), { model: BEST_MODEL, device: "webgpu" });
  assert.deepEqual(pickModel("auto", "weak"), { model: BEST_MODEL, device: "webgpu" });
  assert.deepEqual(pickModel("auto", "none"), { model: BEST_MODEL, device: "wasm" });
  // phones / small-memory devices: the small model (full precision on the CPU)
  assert.deepEqual(pickModel("auto", "strong", true), { model: FAST_MODEL, device: "webgpu" });
  assert.deepEqual(pickModel("auto", "none", true), { model: FAST_MODEL_CPU, device: "wasm" });
  assert.deepEqual(pickModel("best", "none"), { model: BEST_MODEL, device: "wasm" });
  assert.deepEqual(pickModel("fast", "strong"), { model: FAST_MODEL, device: "webgpu" });
  assert.ok(BEST_MODEL.sizeMB > FAST_MODEL_CPU.sizeMB && FAST_MODEL_CPU.sizeMB > FAST_MODEL.sizeMB);
});

test("GPU classification", () => {
  assert.equal(classifyGpu({ vendor: "intel", architecture: "gen-9" }, true), "weak"); // HD 520
  assert.equal(classifyGpu({ vendor: "intel", architecture: "gen-12lp" }, true), "strong"); // Iris Xe
  assert.equal(classifyGpu({ vendor: "intel", architecture: "xe-lpg" }, true), "strong");
  assert.equal(classifyGpu({ vendor: "nvidia", architecture: "ampere" }, true), "strong");
  assert.equal(classifyGpu({ vendor: "apple", architecture: "metal-3" }, true), "strong");
  assert.equal(classifyGpu({ vendor: "nvidia" }, false), "none"); // no fp16 shaders
  assert.equal(classifyGpu({ vendor: "google", isFallbackAdapter: true }, true), "none"); // software adapter
  assert.equal(classifyGpu({ vendor: "" }, true), "weak");
  assert.equal(classifyGpu(null, true), "none");
});

test("mask clean-up: the old background goes fully clear, the subject fully solid", () => {
  // faint veil values (soft matting leftovers) → 0; strong values → 255
  const a = new Uint8Array([0, 12, 25, 32, 224, 240, 255]);
  cleanAlpha(a);
  assert.deepEqual([...a], [0, 0, 0, 0, 255, 255, 255]);
});

test("mask clean-up keeps soft edges smooth and ordered", () => {
  const a = new Uint8Array([33, 80, 128, 176, 223]);
  cleanAlpha(a);
  assert.ok(a.every((v) => v > 0 && v < 255), `${[...a]}`);
  for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]); // no banding reversals
  assert.equal(a[2], 128); // the midpoint stays the midpoint
});

test("subject bounds, padding and coverage", () => {
  const a = square(10, 8, 3, 2, 4);
  assert.deepEqual(alphaBounds(a, 10, 8), { x: 3, y: 2, w: 4, h: 4 });
  assert.equal(alphaBounds(new Uint8Array(80), 10, 8), null);
  assert.deepEqual(padRect({ x: 3, y: 2, w: 4, h: 4 }, 10, 8, 2), { x: 1, y: 0, w: 8, h: 8 }); // clamped to the image
  assert.equal(coverage(a), 16 / 80);
});

test("judging a mask: empty, nothing removed, ok", () => {
  assert.equal(judgeMask(new Uint8Array(1000)), "empty");
  assert.equal(judgeMask(new Uint8Array(1000).fill(255)), "nothing-removed");
  assert.equal(judgeMask(square(40, 25, 5, 5, 10)), "ok");
});

test("drawn rect follows preserveAspectRatio meet", () => {
  // a 2:1 photo in a square box: full width, centred vertically
  assert.deepEqual(drawnRect({ x: 0, y: 0, w: 100, h: 100 }, 200, 100), { x: 0, y: 25, w: 100, h: 50 });
});

test("trimmed cut-out stays exactly where the subject was", () => {
  // 200×100 photo drawn at 2× in a 400×200 box at (50, 60); subject = px (40..120, 10..90)
  const box = placeCutout({ x: 50, y: 60, w: 400, h: 200, rotation: 0 }, 200, 100, { x: 40, y: 10, w: 80, h: 80 });
  assert.deepEqual(box, { x: 130, y: 80, w: 160, h: 160 });
});

test("letterboxed photo: the trim measures from the drawn photo, not the box", () => {
  const box = placeCutout({ x: 0, y: 0, w: 100, h: 100 }, 200, 100, { x: 0, y: 0, w: 100, h: 100 });
  assert.deepEqual(box, { x: 0, y: 25, w: 50, h: 50 });
});

test("rotated image: the subject's centre is carried through the rotation", () => {
  // 90° turn about (100, 50): a subject left of centre ends up above it
  const o = { x: 0, y: 0, w: 200, h: 100, rotation: 90 };
  const box = placeCutout(o, 200, 100, { x: 0, y: 25, w: 50, h: 50 }); // unrotated centre (25, 50)
  // world centre = (100, 50) + R90·(-75, 0) = (100, -25) → box top-left (75, -50)
  assert.deepEqual(box, { x: 75, y: -50, w: 50, h: 50 });
});

test("work size caps the long edge, keeps the ratio", () => {
  assert.deepEqual(workSize(4000, 2000), { w: 1600, h: 800 });
  assert.deepEqual(workSize(800, 600), { w: 800, h: 600 });
});
