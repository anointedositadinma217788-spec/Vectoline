// Run: node --import ./bench/loader.mjs --test bench/smart.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { collectTargets, selectionBox, snapMove, DEFAULT_SMART_SOURCES, type SmartSources } from "../src/canvas/smart.ts";
import { blueprintGeometry, defaultLayoutBlueprint } from "../src/layout/blueprint.ts";
import type { VecObject } from "../src/canvas/types.ts";

const page = { w: 1000, h: 800, name: "t", presetId: "custom" };

function rect(id: string, x: number, y: number, w: number, h: number, extra: Partial<VecObject> = {}): VecObject {
  return {
    id, name: id, kind: "rect", rx: 0, x, y, w, h, rotation: 0,
    fill: "#000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra,
  } as VecObject;
}

const only = (patch: Partial<SmartSources>): SmartSources =>
  ({ objects: false, page: false, grid: false, spacing: false, ...patch });

test("snaps a left edge onto another object's right edge within tolerance", () => {
  const t = collectTargets([rect("a", 0, 0, 100, 100)], page, null, new Set(), only({ objects: true }));
  const r = snapMove({ x: 104, y: 300, w: 50, h: 50 }, t, 6);
  assert.equal(r.dx, -4);
  assert.ok(r.guides.some((g) => g.axis === "x" && g.pos === 100));
});

test("does not snap outside the tolerance", () => {
  const t = collectTargets([rect("a", 0, 0, 100, 100)], page, null, new Set(), only({ objects: true }));
  const r = snapMove({ x: 107, y: 300, w: 50, h: 50 }, t, 6);
  assert.equal(r.dx, 0);
  assert.equal(r.guides.length, 0);
});

test("snaps a centre to the page centre", () => {
  const t = collectTargets([], page, null, new Set(), only({ page: true }));
  const r = snapMove({ x: -47, y: -23, w: 100, h: 50 }, t, 6);
  assert.equal(r.dx, -3); // centre 3 -> 0
  assert.equal(r.dy, -2); // centre 2 -> 0
});

test("picks the nearest of several candidate lines", () => {
  const objs = [rect("a", 0, 0, 100, 100), rect("b", 0, 200, 103, 100)];
  const t = collectTargets(objs, page, null, new Set(), only({ objects: true }));
  const r = snapMove({ x: 102, y: 400, w: 20, h: 20 }, t, 6);
  assert.equal(r.dx, 1); // 103 is nearer than 100
});

test("hidden, clipped and excluded objects never attract", () => {
  const objs = [
    rect("hid", 0, 0, 100, 100, { hidden: true }),
    rect("clp", 0, 0, 100, 100, { clip: { frameId: "f" } }),
    rect("me", 0, 0, 100, 100),
  ];
  const t = collectTargets(objs, page, null, new Set(["me"]), only({ objects: true }));
  assert.equal(t.xs.length, 0);
});

test("view culling drops far-off objects", () => {
  const objs = [rect("near", 0, 0, 10, 10), rect("far", 5000, 5000, 10, 10)];
  const t = collectTargets(objs, page, null, new Set(), only({ objects: true }), { x: -100, y: -100, w: 300, h: 300 });
  assert.equal(t.xs.length, 3);
});

test("grid lines: columns and baselines", () => {
  const bp = blueprintGeometry(page, { ...defaultLayoutBlueprint(page), visible: true });
  const t = collectTargets([], page, bp, new Set(), only({ grid: true }));
  const col = bp.columns[1].x;
  const r = snapMove({ x: col + 3, y: 1000, w: 10, h: 10 }, t, 6);
  assert.equal(r.dx, -3);
  const base = bp.baselines[3];
  const r2 = snapMove({ x: 5000, y: base - 2, w: 10, h: 13 }, t, 6);
  assert.equal(r2.dy, 2);
});

test("baselines never beat a real line in range", () => {
  const bp = blueprintGeometry(page, { ...defaultLayoutBlueprint(page), visible: true });
  const edge = bp.baselines[5] + 3; // between two baselines
  const objs = [rect("a", -400, edge, 50, 50)];
  const t = collectTargets(objs, page, bp, new Set(), only({ grid: true, objects: true }));
  // bottom sits exactly on a baseline, yet the object edge 3px away wins
  const r = snapMove({ x: 0, y: edge - 5, w: 10, h: 2 }, t, 6);
  assert.equal(r.dy, 3);
});

test("equal spacing: centres the box between row neighbours", () => {
  const objs = [rect("a", 0, 0, 100, 100), rect("b", 300, 0, 100, 100)];
  const t = collectTargets(objs, page, null, new Set(), only({ spacing: true }));
  const r = snapMove({ x: 152, y: 10, w: 100, h: 50 }, t, 6);
  assert.equal(r.dx, -2); // 50 | box | 50
  assert.equal(r.gaps.length, 2);
  assert.ok(r.gaps.every((g) => g.size === 50 && g.axis === "x"));
});

test("equal spacing: repeats an existing gap in the row", () => {
  const objs = [rect("a", 0, 0, 100, 100), rect("b", 140, 0, 100, 100)];
  const t = collectTargets(objs, page, null, new Set(), only({ spacing: true }));
  const r = snapMove({ x: 283, y: 0, w: 100, h: 100 }, t, 6);
  assert.equal(r.dx, -3); // gap 40 after b -> x = 280
  assert.equal(r.gaps.length, 2);
});

test("objects outside the row are ignored for spacing", () => {
  const objs = [rect("a", 0, 500, 100, 100), rect("b", 300, 500, 100, 100)];
  const t = collectTargets(objs, page, null, new Set(), only({ spacing: true }));
  const r = snapMove({ x: 152, y: 0, w: 100, h: 50 }, t, 6);
  assert.equal(r.dx, 0);
});

test("groups add a union box", () => {
  const objs = [rect("a", 0, 0, 50, 50, { groupId: "g" }), rect("b", 100, 0, 50, 50, { groupId: "g" })];
  const t = collectTargets(objs, page, null, new Set(), only({ objects: true, spacing: true }));
  assert.equal(t.boxes.length, 1);
  assert.deepEqual(t.boxes[0], { x: 0, y: 0, w: 150, h: 50 });
});

test("selectionBox is rotation-aware", () => {
  const b = selectionBox([rect("a", 0, 0, 100, 100, { rotation: 45 })], ["a"])!;
  assert.ok(b.w > 140 && b.w < 142);
});

test("2000 objects: collect once, snap per move well under a frame", () => {
  const objs: VecObject[] = [];
  for (let i = 0; i < 2000; i++) objs.push(rect(`o${i}`, (i % 50) * 37, Math.floor(i / 50) * 41, 30, 30));
  const t0 = performance.now();
  const t = collectTargets(objs, page, null, new Set(), DEFAULT_SMART_SOURCES);
  const collectMs = performance.now() - t0;
  const t1 = performance.now();
  for (let i = 0; i < 200; i++) snapMove({ x: i * 7.3, y: i * 5.1, w: 30, h: 30 }, t, 6);
  const perMove = (performance.now() - t1) / 200;
  assert.ok(collectMs < 100, `collect ${collectMs}ms`);
  assert.ok(perMove < 2, `per move ${perMove}ms`);
});
