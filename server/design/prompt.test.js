import { test } from "node:test";
import assert from "node:assert/strict";
import { designSystem, generateTurn, repairTurn, critiqueTurn, extractProgram, isShip } from "./prompt.js";

const PROG = "function build(w, h) {\n  const k = kit(w, h);\n  return k.build();\n}";

test("system prompt: rules + kit API + catalog, byte-identical across calls", () => {
  const s = designSystem();
  assert.ok(s.includes("function build(w, h)") && s.includes("interface Kit {") && s.includes("## Photos for k.photo"));
  assert.equal(designSystem(), s);
  assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(s), "no timestamps (would break prompt caching)");
});

test("generate turn carries brief, page and examples", () => {
  const t = generateTurn({
    brief: "Yoga flyer",
    page: { w: 630, h: 891, name: "Flyer", presetId: "flyer" },
    examples: { anchor: { name: "Yoga schedule", presetId: "portrait", source: PROG }, inspiration: [{ name: "Gym", presetId: "sq", source: PROG }] },
  });
  assert.ok(t.includes("BRIEF:\nYoga flyer") && t.includes("630 × 891") && t.includes("ANCHOR") && t.includes("INSPIRATION — \"Gym\""));
  assert.ok(!generateTurn({ brief: "x", page: { w: 1, h: 1 } }).includes("ANCHOR"));
});

test("repair turns name the error or list the issues", () => {
  assert.match(repairTurn({ error: { kind: "runtime", message: "boom", line: 7 } }), /runtime error \(line 7\): boom/);
  assert.match(repairTurn({ issues: "1. [collision] …" }), /quality gate[\s\S]*1\. \[collision\]/);
  assert.match(critiqueTurn(), /SHIP/);
});

test("extractProgram takes the last fenced block that defines build()", () => {
  assert.equal(extractProgram(`Here.\n\`\`\`js\n${PROG}\n\`\`\``), PROG + "\n");
  const two = `\`\`\`js\nconst a = 1;\n\`\`\`\nthen\n\`\`\`javascript\n${PROG}\n\`\`\``;
  assert.equal(extractProgram(two), PROG + "\n");
  assert.equal(extractProgram("no code here"), null);
  assert.equal(extractProgram("```js\nconst x = 1;\n```"), null);
});

test("SHIP only when there is no program", () => {
  assert.equal(isShip("SHIP"), true);
  assert.equal(isShip("  ship it"), true);
  assert.equal(isShip(`SHIP but also\n\`\`\`js\n${PROG}\n\`\`\``), false);
  assert.equal(isShip("Move the title up."), false);
});

test("edit turn: program + request; changes/selection only when given", async () => {
  const { editTurn, editCritiqueTurn } = await import("./prompt.js");
  const bare = editTurn({ program: PROG, instruction: "polish it", page: { w: 1080, h: 1080 } });
  assert.match(bare, /1080 × 1080/);
  assert.match(bare, /function build/);
  assert.match(bare, /USER REQUEST:\npolish it/);
  assert.match(bare, /vague request/);
  assert.doesNotMatch(bare, /HAND CHANGES|SELECTED/);
  const full = editTurn({ program: PROG, instruction: "x", page: { w: 1, h: 1 }, changes: "- moved", selection: "- text" });
  assert.match(full, /HAND CHANGES[\s\S]*- moved/);
  assert.match(full, /SELECTED[\s\S]*- text/);
  assert.match(editCritiqueTurn("make it blue"), /make it blue[\s\S]*SHIP/);
});

// ---- Phase 1 of tasks/plan-2026-11-07-studio-everywhere.md
import { KIT_LESSON, PLAN_STEP, replyOf, editCritiqueTurn, editTurn } from "./prompt.js";

test("every brain gets the kit lesson (system prompt)", () => {
  const s = designSystem();
  assert.ok(s.includes(KIT_LESSON));
  for (const must of ["world coordinates", "k.below(", "{ box, label, w, h }", "the FRAME", "k.panel", "Printing the same fact twice"]) assert.ok(KIT_LESSON.includes(must), must);
});

test("ADAPT generate asks for a layout plan; the plan never reaches the user", () => {
  const g = generateTurn({ brief: "b", page: { w: 1, h: 1 }, examples: { anchor: { name: "n", presetId: "p", source: PROG } }, adapt: true });
  assert.ok(g.includes(PLAN_STEP) && /each fact exactly once/.test(g));
  const fence = "`".repeat(3);
  assert.equal(replyOf(`1. Here's your flyer.\n2. LAYOUT PLAN:\n- top 30%\n${fence}js\n${PROG}\n${fence}`), "Here's your flyer.");
  assert.equal(replyOf(`Here it is.\n\n**LAYOUT PLAN:**\n- a\n${fence}js\n${PROG}\n${fence}`), "Here it is.");
  assert.equal(replyOf(`Made it bolder.\n${fence}js\n${PROG}\n${fence}`), "Made it bolder.");
  // Claude's generate turn is unchanged (no plan step)
  assert.ok(!generateTurn({ brief: "b", page: { w: 1, h: 1 } }).includes("LAYOUT PLAN"));
});

test("ORIGINAL generate (Orion Nova): no template to copy, own layout in kit code", () => {
  const ex = { anchor: { name: "Anchor", presetId: "p", source: PROG }, inspiration: [{ name: "Insp", presetId: "q", source: PROG }, { name: "Third", presetId: "r", source: PROG }] };
  const g = generateTurn({ brief: "b", page: { w: 1, h: 1 }, examples: ex, original: true, photos: [{ key: "coffee1", desc: "latte" }], icons: ["cup"] });
  assert.ok(!g.includes("TEMPLATE TO ADAPT") && !g.includes("COPYING the template"));
  assert.ok(g.includes("Design an ORIGINAL layout") && g.includes("a plain design is a failed design"));
  assert.ok(!g.includes("TECHNIQUE REFERENCE") && !g.includes("ANCHOR") && !g.includes("INSPIRATION") && !g.includes(PROG.trim()), "no template code reaches Nova");
  assert.ok(g.includes("coffee1: latte") && g.includes("cup") && g.includes(PLAN_STEP));
  // matching photos → a hero photo in a frame (nested clip) is required…
  assert.match(g, /MUST feature one as a hero element/);
  assert.match(g, /nested clip/);
  // …but a logo / business card keeps photos optional
  const logo = generateTurn({ brief: "Logo for Bean There cafe", page: { w: 1, h: 1, presetId: "logo" }, original: true, photos: [{ key: "coffee1", desc: "latte" }] });
  assert.ok(!logo.includes("MUST feature") && logo.includes("optional for a logo"));
  const card = generateTurn({ brief: "Card for a barista", page: { w: 1, h: 1, presetId: "bizcard" }, original: true, photos: [{ key: "coffee1", desc: "latte" }] });
  assert.ok(!card.includes("MUST feature"));
  // nothing fits → type-led, no photo
  assert.match(generateTurn({ brief: "b", page: { w: 1, h: 1 }, original: true, photos: [] }), /no k\.photo/);
});

test("readout goes into repair, edit and look turns; non-Claude looks fix defects only", () => {
  const ro = "Page 1080×1350 px\n#px_1  k.head L4  text  81,81 900×120";
  assert.match(repairTurn({ issues: "1. [collision] A", readout: ro }), /WHAT YOUR CODE DREW[\s\S]*k\.head L4/);
  assert.ok(!repairTurn({ issues: "1. x" }).includes("WHAT YOUR CODE DREW"));
  assert.match(editTurn({ program: PROG, instruction: "polish", page: { w: 1, h: 1 }, readout: ro }), /THE CANVAS NOW[\s\S]*k\.head L4/);
  const adapt = critiqueTurn({ readout: ro, adapt: true });
  assert.match(adapt, /CONCRETE defects only/);
  assert.match(adapt, /Do NOT restyle/);
  assert.match(adapt, /k\.head L4/);
  assert.match(critiqueTurn(), /strict senior art director/);
  assert.match(editCritiqueTurn("make it pop", { adapt: true }), /Do not\s+restyle anything the user didn't ask about/);
  assert.match(editCritiqueTurn("make it pop"), /The user asked: "make it pop"/);
});
