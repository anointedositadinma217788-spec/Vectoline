import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeResult, sanitizeAction, rejectReason } from "./tools.js";

test("full canvas actions keep explicit replacement and deletion operations", () => {
  const clean = sanitizeResult({
    reply: "Replacing the current project.",
    needsConfirm: "fresh-canvas",
    actions: [
      { op: "newProject", title: "New direction", fresh: true },
      { op: "delete", refs: ["object-1"] },
      { op: "deleteSelection" },
    ],
  });
  assert.deepEqual(clean.actions, [
    { op: "newProject", title: "New direction", fresh: true },
    { op: "delete", refs: ["object-1"] },
    { op: "deleteSelection" },
  ]);
  assert.equal("needsConfirm" in clean, false);
});

test("asset search phrases are bounded and control characters are removed", () => {
  const clean = sanitizeResult({ reply: "Searching.", assetQuery: "  live\nconcert\u0000 crowd  " });
  assert.equal(clean.assetQuery, "live concert crowd");
  assert.equal(sanitizeResult({ reply: "No search.", assetQuery: "\u0000" }).assetQuery, undefined);
  assert.equal(sanitizeResult({ reply: "Long.", assetQuery: "a".repeat(160) }).assetQuery.length, 120);
});

test("group needs 2+ refs, ungroup needs refs", () => {
  assert.deepEqual(sanitizeAction({ op: "group", refs: ["a", "b"] }), { op: "group", refs: ["a", "b"] });
  assert.equal(sanitizeAction({ op: "group", refs: ["only"] }), null);
  assert.equal(sanitizeAction({ op: "group" }), null);
  assert.deepEqual(sanitizeAction({ op: "ungroup", refs: ["a"] }), { op: "ungroup", refs: ["a"] });
  assert.equal(sanitizeAction({ op: "ungroup" }), null);
});

test("boolean needs mode + 2+ refs", () => {
  assert.deepEqual(
    sanitizeAction({ op: "boolean", mode: "union", refs: ["a", "b"] }),
    { op: "boolean", mode: "union", refs: ["a", "b"] }
  );
  assert.equal(sanitizeAction({ op: "boolean", mode: "union", refs: ["only"] }), null);
  assert.equal(sanitizeAction({ op: "boolean", refs: ["a", "b"] }), null);
  assert.equal(sanitizeAction({ op: "boolean", mode: "melt", refs: ["a", "b"] }), null);
});
test("chart needs type, frame, and 2-12 non-negative values", () => {  assert.deepEqual(
    sanitizeAction({ op: "chart", chartType: "bar", x: 0, y: 0, w: 480, h: 300, data: [8, 5, 9] }),
    { op: "chart", chartType: "bar", x: 0, y: 0, w: 480, h: 300, data: [8, 5, 9] }
  );
  assert.equal(sanitizeAction({ op: "chart", chartType: "bar", x: 0, y: 0, w: 480, h: 300, data: [5] }), null);
  assert.equal(sanitizeAction({ op: "chart", chartType: "bar", x: 0, y: 0, w: 480, h: 300, data: [0, 0] }), null);
  assert.equal(sanitizeAction({ op: "chart", chartType: "bar", x: 0, y: 0, w: 480, h: 300, data: [8, -1] }), null);
  assert.equal(sanitizeAction({ op: "chart", chartType: "donut", x: 0, y: 0, w: 480, h: 300, data: [8, 5] }), null);
});

test("shadow is bounded on add, set or cleared on style", () => {
  const sh = { color: "#111214", dx: 0, dy: 6, blur: 10 };
  assert.deepEqual(
    sanitizeAction({ op: "add", kind: "rect", x: 0, y: 0, w: 80, h: 40, shadow: sh }).shadow,
    sh
  );
  assert.deepEqual(
    sanitizeAction({ op: "style", refs: ["a"], shadow: sh }).shadow,
    sh
  );
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], shadow: null }).shadow, null);
  // colour names normalize; only an unreadable colour rejects
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], shadow: { color: "red", dx: 0, dy: 0, blur: 0 } }).shadow.color, "#ff0000");
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], shadow: { color: "blurple", dx: 0, dy: 0, blur: 0 } }), null);
});

test("colours and opacity normalize instead of rejecting (regression: opacity 0.5 → 1%)", () => {
  const style = (f) => sanitizeAction({ op: "style", refs: ["a"], ...f });
  assert.equal(style({ fill: "#FFF" }).fill, "#ffffff");
  assert.equal(style({ fill: "rgb(255, 0, 0)" }).fill, "#ff0000");
  assert.equal(style({ fill: "navy" }).fill, "#000080");
  assert.equal(style({ fill: "none" }).fill, "transparent");
  // a translucent colour keeps its look via opacity
  const half = style({ fill: "#ff000080" });
  assert.equal(half.fill, "#ff0000");
  assert.equal(half.opacity, 50);
  assert.equal(style({ fill: "rgba(0,0,0,.25)", opacity: 90 }).opacity, 90, "explicit opacity wins");
  assert.equal(style({ opacity: 0.5 }).opacity, 50);
  assert.equal(style({ opacity: 1 }).opacity, 100);
  assert.equal(style({ opacity: 40 }).opacity, 40);
  assert.equal(style({ opacity: "30%" }).opacity, 30);
  assert.equal(style({ opacity: 250 }).opacity, 100);
  assert.equal(style({ stroke: "#000" }).stroke, "#000000");
  assert.equal(sanitizeAction({ op: "add", kind: "rect", x: 0, y: 0, w: 10, h: 10, fill: "teal", opacity: 0.8 }).opacity, 80);
  assert.equal(style({ fill: "not a colour" }), null);
  const g = style({ fill: { stops: [[0, "#fff"], [100, "rgb(0,0,255)"]] } }).fill;
  assert.deepEqual(g.stops, [{ offset: 0, color: "#ffffff" }, { offset: 1, color: "#0000ff" }]);
  const r = sanitizeResult({ reply: "ok", palette: ["#000", "white", "rgb(255,0,0)", "nope"] });
  assert.deepEqual(r.palette, ["#000000", "#ffffff", "#ff0000"]);
});

test("move clamps and headline sizes default instead of dropping the op", () => {
  assert.deepEqual(sanitizeAction({ op: "move", refs: ["a"], dx: 5000, dy: -3 }), { op: "move", dx: 2000, dy: -3, refs: ["a"] });
  assert.deepEqual(sanitizeAction({ op: "move", refs: ["a"], dy: 12 }), { op: "move", dx: 0, dy: 12, refs: ["a"] });
  assert.equal(sanitizeAction({ op: "move", refs: ["a"] }), null);
  const h = sanitizeAction({ op: "headline", x: 0, y: 0, w: 400, lines: [{ text: "BIG" }, { text: "small" }, { text: "set", fontSize: 20 }] });
  assert.deepEqual(h.lines.map((l) => l.fontSize), [56, 28, 20]);
});
test("overlapping raw text is vetoed in favor of headline/stack", async () => {
  const { checkPlacements } = await import("./sight.js");
  const canvas = {
    objects: [{ kind: "text", text: "Hello", x: 0, y: 0, w: 200, h: 40 }],
  };
  const { kept, dropped } = checkPlacements(
    [{ op: "add", kind: "text", x: 10, y: 10, w: 200, h: 40, text: "World" }],
    canvas
  );
  assert.equal(kept.length, 0);
  assert.match(dropped.join(";"), /headline\/stack/);
  const ok = checkPlacements(
    [{ op: "add", kind: "text", x: 500, y: 500, w: 200, h: 40, text: "Far away" }],
    canvas
  );
  assert.equal(ok.kept.length, 1);
});

test("edit ops: align/distribute keep refs, style match, compose patch, forgiving text add", async () => {
  const { sanitizeAction, rejectReason } = await import("./tools.js");
  assert.deepEqual(sanitizeAction({ op: "align", mode: "left", refs: ["title", 3] }), { op: "align", mode: "left", refs: ["title", 3] });
  assert.equal(sanitizeAction({ op: "style", match: "STREAMING", fill: "#2563eb" }).match, "STREAMING");
  assert.deepEqual(sanitizeAction({ op: "compose", palette: "midnight-gold" }), { op: "compose", palette: "midnight-gold" });
  assert.deepEqual(sanitizeAction({ op: "compose", remove: ["badge", "nope"] }), { op: "compose", remove: ["badge"] });
  assert.equal(sanitizeAction({ op: "compose" }), null);
  const add = sanitizeAction({ op: "add", kind: "text", x: 0, y: 0, text: "maring channel", fontSize: 40 });
  assert.equal(add.op, "add");
  assert.ok(add.w > 100 && add.h >= 40, "missing w/h estimated, not rejected");
  assert.match(rejectReason({ op: "style", fill: "#fff" }), /needs refs/);
  assert.match(rejectReason({ op: "add", kind: "text", x: 1 }), /x and y/);
});

test("clipboard ops: copy needs refs, paste needs a position, user clipboard gated", async () => {
  const { sanitizeAction, rejectReason } = await import("./tools.js");
  const { checkPlacements } = await import("./sight.js");
  assert.equal(sanitizeAction({ op: "copy" }), null);
  assert.deepEqual(sanitizeAction({ op: "copy", refs: ["a"] }), { op: "copy", refs: ["a"] });
  assert.equal(sanitizeAction({ op: "paste" }), null);
  assert.match(rejectReason({ op: "paste" }), /position/);
  assert.deepEqual(sanitizeAction({ op: "paste", source: "user", dx: 16, dy: 16 }), { op: "paste", source: "user", dx: 16, dy: 16 });
  assert.equal(sanitizeAction({ op: "paste", source: "evil", x: 1 }).source, "ai");
  const userPaste = [{ op: "paste", source: "user", dx: 16, dy: 16 }];
  const blocked = checkPlacements(userPaste, { objects: [] }, { lastUserText: "make the title red" });
  assert.equal(blocked.kept.length, 0);
  assert.match(blocked.dropped[0], /only used when you ask/);
  // the guard holds even when the duplicate filter is skipped ("copy" in the ask)
  assert.equal(checkPlacements(userPaste, { objects: [] }, { lastUserText: "copy the logo", allowDuplicates: true }).kept.length, 0);
  assert.equal(checkPlacements(userPaste, { objects: [] }, { lastUserText: "paste what I copied" }).kept.length, 1);
});

test("NestClip: clip accepts a frame ref or an inline frame shape; unclip needs refs", () => {
  assert.deepEqual(
    sanitizeAction({ op: "clip", refs: ["img1"], frame: "circle2", fit: "fill" }),
    { op: "clip", refs: ["img1"], frame: "circle2", fit: "fill" }
  );
  assert.deepEqual(
    sanitizeAction({ op: "clip", refs: [3], frame: { kind: "ellipse", x: -120.4, y: -300, w: 240, h: 240, fill: "#FFFFFF", junk: 1 } }),
    { op: "clip", refs: [3], frame: { kind: "ellipse", x: -120, y: -300, w: 240, h: 240, fill: "#ffffff" } }
  );
  // frames must be closed shapes; lines/images/garbage are refused
  assert.equal(sanitizeAction({ op: "clip", refs: ["img1"], frame: { kind: "line", x: 0, y: 0, w: 10, h: 10 } }), null);
  assert.equal(sanitizeAction({ op: "clip", refs: ["img1"], frame: { kind: "rect", x: 0, y: 0, w: 1, h: 10 } }), null);
  assert.equal(sanitizeAction({ op: "clip", refs: ["img1"] }), null);
  assert.equal(sanitizeAction({ op: "clip", frame: "f" }), null);
  // unknown fit is dropped, not fatal
  assert.deepEqual(sanitizeAction({ op: "clip", refs: ["a"], frame: "f", fit: "zoom" }), { op: "clip", refs: ["a"], frame: "f" });
  assert.deepEqual(sanitizeAction({ op: "unclip", refs: ["img1"] }), { op: "unclip", refs: ["img1"] });
  assert.equal(sanitizeAction({ op: "unclip" }), null);
  // a refused clip names why, so the model can correct itself
  const r = sanitizeResult({ reply: "x", actions: [{ op: "clip", refs: ["img1"] }] });
  assert.match(r.dropped[0], /clip: needs "frame"/);
});

test("repeat is clamped on add, set or cleared on style", () => {
  assert.deepEqual(
    sanitizeAction({ op: "add", kind: "star", x: 0, y: 0, w: 40, h: 40, repeat: { mode: "radial", count: 500, radius: 90 } }).repeat,
    { mode: "radial", count: 64, radius: 90, rotate: true }
  );
  assert.equal(sanitizeAction({ op: "add", kind: "rect", x: 0, y: 0, w: 40, h: 40, repeat: { mode: "grid", cols: 1, rows: 1 } }).repeat, undefined);
  assert.deepEqual(sanitizeAction({ op: "style", refs: ["a"], repeat: { mode: "mirror", axis: "y" } }).repeat, { mode: "mirror", axis: "y", gap: 0 });
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], repeat: null }).repeat, null);
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], repeat: { mode: "spiral" } }), null);
});

test("text curve is bounded; 0 straightens on style only", () => {
  assert.equal(sanitizeAction({ op: "add", kind: "text", x: 0, y: 0, w: 200, h: 40, text: "SEAL", curve: 900 }).curve, 360);
  assert.equal(sanitizeAction({ op: "add", kind: "text", x: 0, y: 0, w: 200, h: 40, text: "SEAL", curve: 0 }).curve, undefined);
  assert.equal(sanitizeAction({ op: "add", kind: "rect", x: 0, y: 0, w: 200, h: 40, curve: 90 }).curve, undefined);
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], curve: 0 }).curve, 0);
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], curve: -120.4 }).curve, -120);
});

test("shadow accepts the CSS forms models actually write (regression: 'add shadow' did nothing)", () => {
  const sh = (v) => sanitizeAction({ op: "style", refs: ["a"], shadow: v })?.shadow;
  assert.deepEqual(sh({ color: "rgba(0,0,0,0.35)", dx: 0, dy: 4, blur: 12 }), { color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 0.35 });
  assert.deepEqual(sh({ color: "#00000080", dx: 0, dy: 4, blur: 12 }), { color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 0.5 });
  assert.equal(sh({ color: "#000", dx: 0, dy: 4, blur: 12 }).color, "#000000");
  assert.equal(sh({ color: "#000000", dx: 0, dy: 8, blur: 40 }).blur, 32); // clamp, never reject
  assert.equal(sh({ color: "#000000", dy: 6, blur: 12 }).dx, 0); // missing offset → 0
  assert.deepEqual(sh({ color: "#000000", x: 1, y: "4px", blur: "12" }), { color: "#000000", dx: 1, dy: 4, blur: 12 });
  assert.equal(sh({ color: "#000000", offsetX: 3, offsetY: 5, blur: 2 }).dx, 3);
  assert.deepEqual(sh("0 4px 12px rgba(0,0,0,0.4)"), { color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 0.4 });
  assert.equal(sh(true).opacity, 0.35);
  assert.equal(sanitizeAction({ op: "style", refs: ["a"], shadow: false }).shadow, null);
  assert.equal(sh({ color: "#000000", dx: 0, dy: 4, blur: 12, opacity: 40 }).opacity, 0.4); // percent
});

test("a rejected style names the bad field", () => {
  const a = { op: "style", refs: ["a"], shadow: { color: "banana" } };
  assert.equal(sanitizeAction(a), null);
  assert.match(rejectReason(a), /^style: shadow must be/);
  assert.match(rejectReason({ op: "style", refs: ["a"] }), /nothing to change/);
});
