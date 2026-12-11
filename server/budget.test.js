// Prompt budget + session store regressions (2026-10-17 audit).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gimoo-budget-"));
process.env.JIMOO_DATA_DIR = dir;
const { compactPromptCanvas, PROMPT_BUDGET } = await import("./prompt.js");
const { createSession, appendMessages, appendAndPatch, getSession, flushSessions } = await import("./sessions.js");

const obj = (i) => ({ i, id: `o${i}`, kind: "rect", x: i * 10, y: 0, w: 50, h: 50, fill: "#112233" });
const box = { kind: "rect", x: 0, y: 0, w: 50, h: 50, rotation: 0 };

test("selection boxes are capped: objects keep most of the budget", () => {
  const canvas = {
    page: { w: 800, h: 600 },
    count: 60,
    selection: Array.from({ length: 50 }, () => box),
    selCount: 50,
    selIdx: Array.from({ length: 50 }, (_, i) => i),
    objects: Array.from({ length: 60 }, (_, i) => obj(i)),
  };
  const out = compactPromptCanvas(canvas, PROMPT_BUDGET.canvasChars);
  assert.equal(out.selection.length, 5);
  assert.ok(out.objects.length >= 30, `kept ${out.objects.length} objects`);
  assert.ok(JSON.stringify(out).length <= PROMPT_BUDGET.canvasChars);
  assert.equal(out.truncated, true);
  assert.equal(out.droppedCount, 60 - out.objects.length);
});

test("an oversized overview is trimmed before the object list is", () => {
  const canvas = {
    page: { w: 800, h: 600 },
    count: 20,
    recents: Array.from({ length: 200 }, (_, i) => `recent entry number ${i}`),
    hier: Array.from({ length: 200 }, (_, i) => ({ g: `g${i}`, n: 3 })),
    regions: Array.from({ length: 50 }, (_, i) => ({ name: `region ${i}`, x: 0, y: 0 })),
    groups: [{ ref: "g:1", n: 2 }],
    objects: Array.from({ length: 20 }, (_, i) => obj(i)),
  };
  const out = compactPromptCanvas(canvas, 3000);
  assert.ok(!("recents" in out) && !("hier" in out), "recents/hier dropped");
  assert.ok("groups" in out, "groups (ref targets) survive");
  assert.ok(out.objects.length >= 10, `kept ${out.objects.length}`);
  assert.ok(JSON.stringify(out).length <= 3000);
});

test("a canvas under budget passes through untouched (apart from the selection cap)", () => {
  const canvas = { page: { w: 1, h: 1 }, count: 2, selection: [box, box], objects: [obj(0), obj(1)] };
  assert.deepEqual(compactPromptCanvas(canvas, 4000), canvas);
});

test("sessions live in memory and reach disk on flush", () => {
  const s = createSession({ title: "mem" });
  appendMessages(s.id, [{ role: "user", text: "hello" }]);
  assert.equal(getSession(s.id).messages.length, 1, "visible at once");
  assert.equal(appendMessages(s.id, []).messages.length, 1, "empty append is a no-op");
  assert.equal(flushSessions(), true);
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, "sessions.json"), "utf8"));
  assert.equal(onDisk[s.id].messages[0].text, "hello");
  assert.equal(flushSessions(), false, "nothing dirty");
  appendAndPatch(s.id, [{ role: "assistant", text: "hi" }], { title: "renamed" });
  assert.equal(getSession(s.id).title, "renamed");
  assert.equal(flushSessions(), true);
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")).length, 0, "no temp files left");
});
