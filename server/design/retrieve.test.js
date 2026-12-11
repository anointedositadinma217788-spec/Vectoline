import { test } from "node:test";
import assert from "node:assert/strict";
import { pickExamples, tokenize } from "./retrieve.js";

const T = (id, name, category, presetId, tags, copy = "") => ({ id, name, category, presetId, tags, source: `function build(w, h) { k.head("${copy}"); }` });
const corpus = [
  T("nic-iron", "Gym join poster", "Niche", "portrait", ["gym", "fitness", "poster"], "Stronger every day"),
  T("nic-week", "Yoga studio schedule", "Niche", "portrait", ["yoga", "schedule", "studio"], "This week on the mat"),
  T("prt-bistro", "Bistro dinner menu", "Print", "letter", ["menu", "restaurant", "dinner"], "Seasonal plates from the coast"),
  T("nic-smash", "Pizza combo flyer", "Niche", "portrait", ["pizza", "restaurant", "offer"], "Two large pizzas"),
  T("evt-wed", "Wedding invitation", "Events", "a5", ["wedding", "invite"], "Together with their families"),
  T("soc-flash", "Flash sale post", "Social", "sq", ["sale", "discount"], "Flash sale today only"),
  T("web-hero", "SaaS landing hero", "Web", "hd", ["saas", "landing"], "Ship calm projects together"),
];

test("tokenize drops stop words, numbers and punctuation", () => {
  assert.deepEqual(tokenize("Make a flyer for Nonna's Pizzeria: 2 large pizzas!"), ["flyer", "nonna", "pizzeria", "large", "pizzas"]);
});

test("anchor is the topical match; synonyms count", () => {
  assert.equal(pickExamples(corpus, { brief: "Flyer for IronWorks gym, no joining fee", presetId: "portrait" }).anchor.id, "nic-iron");
  assert.equal(pickExamples(corpus, { brief: "Nonna's Pizzeria — 2 pizzas for $25", presetId: "flyer" }).anchor.id, "nic-smash");
  assert.equal(pickExamples(corpus, { brief: "Save the date for our marriage", presetId: "a5" }).anchor.id, "evt-wed");
  assert.equal(pickExamples(corpus, { brief: "Summer discount 50% off", presetId: "sq" }).anchor.id, "soc-flash");
});

test("inspiration comes from other categories first and never repeats", () => {
  const r = pickExamples(corpus, { brief: "yoga class flyer", presetId: "portrait" }, { n: 3 });
  assert.equal(r.anchor.id, "nic-week");
  assert.equal(r.inspiration.length, 2);
  assert.ok(r.inspiration.every((t) => t.id !== r.anchor.id));
  assert.notEqual(r.inspiration[0].category, "Niche");
});

test("shape matters: a business card brief anchors on a card-shaped template", () => {
  const c = [...corpus, T("biz-card", "Minimal business card", "Business", "bizcard", ["card", "contact"])];
  assert.equal(pickExamples(c, { brief: "Business card for a wedding photographer", presetId: "bizcard" }).anchor.id, "biz-card");
});

test("no topic → best format match, flagged", () => {
  const r = pickExamples(corpus, { brief: "zzz qqq", presetId: "hd" });
  assert.equal(r.anchor.id, "web-hero");
  assert.equal(r.topicMatch, false);
});

test("deterministic and tolerant of garbage", () => {
  const a = pickExamples(corpus, { brief: "restaurant menu", presetId: "letter" });
  const b = pickExamples(corpus, { brief: "restaurant menu", presetId: "letter" });
  assert.deepEqual([a.anchor.id, ...a.inspiration.map((t) => t.id)], [b.anchor.id, ...b.inspiration.map((t) => t.id)]);
  assert.deepEqual(pickExamples(null, { brief: "x" }), { anchor: null, inspiration: [] });
  assert.deepEqual(pickExamples([{ id: "x" }], {}), { anchor: null, inspiration: [] });
});

test("real corpus: bench briefs find their topic", async () => {
  const { readFileSync } = await import("node:fs");
  const real = JSON.parse(readFileSync(new URL("./templates.corpus.json", import.meta.url), "utf8"));
  const briefs = JSON.parse(readFileSync(new URL("../../bench/briefs.json", import.meta.url), "utf8"));
  const want = { "fl-yoga": "nic-week", "fl-gym": "nic-iron", "fl-realty": "nic-tour", "fl-sale": "prt-clear", "po-run": "evt-5k", "po-jazz": "ent-blue", "po-film": "prt-noir", "so-hiring": "biz-hire", "so-webinar": "soc-webinar" };
  for (const [id, tpl] of Object.entries(want)) {
    const b = briefs.find((x) => x.id === id);
    assert.equal(pickExamples(real, { brief: b.text, presetId: b.presetId }).anchor.id, tpl, id);
  }
  // pizza flyer: the pizza template is among the examples
  const pz = briefs.find((x) => x.id === "fl-pizza");
  const r = pickExamples(real, { brief: pz.text, presetId: pz.presetId });
  assert.ok([r.anchor, ...r.inspiration].some((t) => t.id === "nic-smash"));
  // business-card briefs anchor on card-shaped templates
  for (const b of briefs.filter((x) => x.presetId === "bizcard")) {
    assert.equal(real.find((t) => t.id === pickExamples(real, { brief: b.text, presetId: b.presetId }).anchor.id).presetId, "bizcard", b.id);
  }
});
