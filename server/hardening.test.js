// Regressions from the 2026-10-13 pipeline audit: session store safety,
// model-JSON extraction, offline edit parsing.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// the session store reads JIMOO_DATA_DIR at import: point it at a temp dir
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gimoo-sessions-"));
process.env.JIMOO_DATA_DIR = dir;
const { createSession, patchSession, opLogDigest, listSessions } = await import("./sessions.js");
const { extractJson } = await import("./tools.js");
const { editFromRequest } = await import("./offline.js");

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("session ids never resolve to Object.prototype", () => {
  assert.equal(patchSession("__proto__", { title: "pwned", palette: ["#ff0000"] }), null);
  assert.equal(patchSession("constructor", { title: "pwned" }), null);
  assert.equal(({}).title, undefined);
  assert.equal(({}).palette, undefined);
});

test("bad stored opLog entries never throw and are sanitized", () => {
  const s = createSession({ title: "t" });
  patchSession(s.id, { opLogAdd: [null, { op: "suggestPalette", colors: "x" }, { op: "add", kind: "rect" }] });
  assert.doesNotThrow(() => opLogDigest(s.id));
  assert.match(opLogDigest(s.id), /\+ rect/);
});

test("one oversized session never evicts the others; the cap holds", () => {
  for (let i = 0; i < 70; i++) createSession({ title: `s${i}` });
  assert.ok(listSessions().length <= 60);
  const big = createSession({ title: "big" });
  patchSession(big.id, { snapshot: "x".repeat(200000), opLogAdd: [{ op: "add", kind: "text", text: "y".repeat(5000) }] });
  assert.ok(listSessions().length > 10);
});

test("extractJson tolerates fences, arrays and stray braces in prose", () => {
  assert.deepEqual(extractJson("```json\n{\"reply\":\"a\"}\n```"), { reply: "a" });
  assert.deepEqual(extractJson("[{\"reply\":\"b\"}]"), { reply: "b" });
  assert.deepEqual(extractJson("Use {curly} like: {\"reply\":\"c\"} ok"), { reply: "c" });
  assert.equal(extractJson("no json here"), null);
});

test("offline edits: subtitle is not the title, contractions are not quotes", () => {
  const canvas = { composition: { title: "Jazz Night", subtitle: "Live", palette: "ink-paper" } };
  assert.deepEqual(editFromRequest("change the subtitle to 'Since 2020'", canvas).actions, [{ op: "compose", subtitle: "Since 2020" }]);
  assert.deepEqual(editFromRequest("remove the subtitle", canvas).actions, [{ op: "compose", remove: ["subtitle"] }]);
  const dark = editFromRequest("can't you make it darker? it's too bright", canvas);
  assert.equal(dark.actions[0].palette !== undefined, true);
});

test("a reply cut off mid-JSON is a parse failure, never a bare inner action", () => {
  const cut = '{"reply":"Built it","actions":[{"op":"compose","title":"A"},{"op":"te';
  assert.equal(extractJson(cut), null);
  assert.equal(extractJson('{"op":"compose","title":"A"}'), null);
  assert.deepEqual(extractJson('{"actions":[]}'), { actions: [] });
});
