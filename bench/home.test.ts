// Run: node --import ./bench/loader.mjs --test bench/home.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { guessPreset, titleFromPrompt } from "../src/ui/home/thumbs.ts";
import { useLibrary } from "../src/store/library.ts";
import { presetById } from "../src/canvas/templates/index.ts";

test("guessPreset maps briefs to real presets", () => {
  const cases: [string, string][] = [
    ["Story announcing a summer sale", "story"],
    ["Instagram reel cover for a bakery", "story"], // reel beats instagram
    ["Instagram post for a coffee shop launch", "sq"],
    ["Business card for an architect", "bizcard"],
    ["YouTube thumbnail: 5 tips to design faster", "yt"],
    ["A striking poster for a live music night", "poster"],
    ["A bold gym flyer with a neon accent", "flyer"],
    ["Twitter header for my studio", "xhead"],
    ["Facebook cover for a dentist", "fbcover"],
    ["Logo for a ramen bar", "logo"],
    ["Minimal wedding invite in sage and cream", "a4"],
    ["One-page menu for a modern ramen bar", "a4"],
  ];
  for (const [brief, id] of cases) {
    assert.equal(guessPreset(brief), id, brief);
    assert.ok(presetById(id), `preset ${id} exists`);
  }
});

test("guessPreset matches whole words only", () => {
  assert.equal(guessPreset("a historic storybook illustration"), "a4"); // not "story"
  assert.equal(guessPreset("logotype exploration"), "a4"); // not "logo"
});

test("titleFromPrompt: first clause, trimmed on a word", () => {
  assert.equal(titleFromPrompt("Gym flyer. Neon accents please"), "Gym flyer");
  assert.equal(titleFromPrompt("   "), "Untitled project");
  const long = titleFromPrompt("An elegant black tie gala invitation with gold foil details and a monogram");
  assert.ok(long.endsWith("…") && long.length <= 43, long);
  assert.ok(!long.slice(0, -1).endsWith(" "));
});

test("pending prompt is handed off exactly once", () => {
  const lib = useLibrary.getState();
  lib.setPendingPrompt("  Make a poster  ");
  assert.equal(useLibrary.getState().pendingPrompt, "Make a poster");
  assert.equal(useLibrary.getState().takePendingPrompt(), "Make a poster");
  assert.equal(useLibrary.getState().takePendingPrompt(), null);
  lib.setPendingPrompt("   ");
  assert.equal(useLibrary.getState().pendingPrompt, null);
  lib.setPendingPrompt("x".repeat(3000));
  assert.equal(useLibrary.getState().takePendingPrompt()?.length, 2000);
});
