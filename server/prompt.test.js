import test from "node:test";
import assert from "node:assert/strict";
import { appendixFor, buildPrompt, GROQ_TOOLS } from "./prompt.js";
import { SYSTEM } from "./tools.js";

test("every provider shares one accurate Vectorline design and tool contract", () => {
  assert.equal(GROQ_TOOLS, SYSTEM);
  for (const capability of [
    "Vectorline", "page-centered", "setPage", "newProject", "add", "headline", "well",
    "band", "rule", "stack", "style", "transform", "arrange", "align", "distribute",
    "group", "ungroup", "boolean", "chart",
    "line", "select", "duplicate", "delete", "duplicateSelection", "deleteSelection",
    "suggestPalette", "logo", "flyer", "poster",
    "business card", "social", "safe", "droppedCount",
  ]) {
    assert.match(SYSTEM, new RegExp(capability, "i"), `missing prompt guidance for ${capability}`);
  }
  assert.doesNotMatch(SYSTEM, /use the FULL arsenal every build|no permissions needed/i);
});

test("large canvas context stays valid JSON and keeps selected objects whole", () => {
  const objects = Array.from({ length: 100 }, (_, i) => ({
    i,
    id: `object-${i}`,
    kind: "text",
    x: i * 3,
    y: i * 2,
    w: 160,
    h: 30,
    text: `Canvas item ${i} — ${"design detail ".repeat(10)}`,
  }));
  const prompt = buildPrompt([{ role: "user", text: "Improve this design" }], {
    page: { w: 1080, h: 1350, presetId: "portrait" },
    count: 100,
    safe: { x: -480, y: -615, w: 960, h: 1230 },
    free: [{ x: 0, y: 100, w: 200, h: 300 }],
    selection: [],
    selIdx: [99],
    objects,
  });
  const encodedCanvas = prompt.match(/CANVAS \(complete JSON;[^:]*\): (\{.*\})\nCONVERSATION/s)?.[1];
  assert.ok(encodedCanvas, "canvas section should end before the conversation section");
  const canvas = JSON.parse(encodedCanvas);
  assert.equal(canvas.truncated, true);
  assert.ok(canvas.droppedCount > 0);
  assert.ok(canvas.objects.some((object) => object.id === "object-99"));
});

test("visual review asks for targeted fixes and permits no-op when the design works", () => {
  const prompt = buildPrompt([{ role: "user", text: "Review this design" }], { count: 2, objects: [] }, {
    preview: { mimeType: "image/jpeg", data: "bounded" },
    mode: "review",
  });
  assert.match(prompt, /LIVE PIXEL PREVIEW attached/);
  assert.match(prompt, /correct only concrete visual defects/);
  assert.match(prompt, /return no actions/);
});

test("fix pass instructs a scoped visual improvement over round one's work", () => {
  const prompt = buildPrompt([{ role: "user", text: "Build a poster" }], { count: 8, objects: [] }, {
    preview: { mimeType: "image/jpeg", data: "bounded" },
    fixPass: true,
  });
  assert.match(prompt, /FIX PASS/);
  assert.match(prompt, /return no actions and say so/);
  const plain = buildPrompt([{ role: "user", text: "Build a poster" }], { count: 0, objects: [] });
  assert.doesNotMatch(plain, /FIX PASS/);
});

test("build guidance fits the brief and avoids arbitrary object density", () => {
  const prompt = buildPrompt([{ role: "user", text: "Build a logo" }], { count: 0, objects: [] });
  assert.match(prompt, /ONE compose op/); // new designs go through the layout engine
  assert.match(prompt, /never text only/i);
  assert.doesNotMatch(prompt, /10\+ visible ops/);
});

test("format guidance gives principles without mandating repetitive flyer and logo tropes", () => {
  const flyer = appendixFor([{ role: "user", text: "Design a flyer for my bakery" }]);
  const logo = appendixFor([{ role: "user", text: "Create a logo for my studio" }]);
  const card = appendixFor([{ role: "user", text: "Make a business card" }]);
  assert.match(flyer, /CTA\/contact/);
  assert.match(flyer, /No fixed zone count, mandatory badge/i);
  assert.match(logo, /small and in monochrome/);
  assert.doesNotMatch(logo, /outer ring|Hollow rings|MUST/i);
  assert.match(card, /print-safe margins/);
});

test("compose token names in the prompt match src/layout (no drift)", async () => {
  const { readFileSync } = await import("node:fs");
  const { VECTORLINE_SYSTEM } = await import("./design-system.js");
  const tokens = readFileSync(new URL("../src/layout/tokens.ts", import.meta.url), "utf8");
  const compose = readFileSync(new URL("../src/layout/compose.ts", import.meta.url), "utf8");
  const palettes = [...tokens.slice(tokens.indexOf("PALETTES"), tokens.indexOf("export interface TypePair")).matchAll(/^\s+"([a-z-]+)": \{/gm)].map((m) => m[1]);
  const types = [...tokens.slice(tokens.indexOf("TYPE_PAIRS")).matchAll(/^\s+"([a-z-]+)": \{/gm)].map((m) => m[1]);
  const layouts = JSON.parse(/LAYOUTS = (\[[^\]]+\])/.exec(compose)[1]);
  assert.ok(palettes.length >= 10 && types.length >= 6 && layouts.length >= 6);
  for (const name of [...palettes, ...types, ...layouts]) assert.ok(VECTORLINE_SYSTEM.includes(`${name} (`) || VECTORLINE_SYSTEM.includes(`${name} |`) || VECTORLINE_SYSTEM.includes(`| ${name}`), `prompt is missing "${name}"`);
});

test("sanitizer keeps a compose op and bounds its slots", async () => {
  const { sanitizeAction } = await import("./tools.js");
  const r = sanitizeAction({ op: "compose", title: "No leak too small", layout: "band", palette: "steel-blue", items: ["a", "", 5, "b"], art: "video", x: 10 });
  assert.equal(r.op, "compose");
  assert.deepEqual(r.items, ["a", "b"]);
  assert.equal(r.art, undefined);
  assert.equal(r.x, undefined);
  assert.equal(sanitizeAction({ op: "compose", title: "  " }), null);
});
