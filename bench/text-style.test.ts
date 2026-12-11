// Run: node --import ./bench/loader.mjs --test bench/text-style.test.ts
// Per-letter styling (span merge, scaling, live-edit caret geometry) and the
// font catalog / search. Headless: text widths use the 0.55em estimate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applySpanStyle, scaleSpans, styleAt, FONTS, fontDef, isFontKey, nearestWeight, LINE_H } from "../src/canvas/text.ts";
import { caretRect, indexAtPoint, lineEdge, selectionRects, verticalMove, wordAt } from "../src/canvas/textCaret.ts";
import { searchFonts } from "../src/canvas/fontSearch.ts";
import { remoteFontUrl } from "../src/canvas/fontLoader.ts";
import { transformObject, type TextSpan, type VecObject } from "../src/canvas/types.ts";
import { useDoc } from "../src/store/doc.ts";

const W = 20 * 0.55; // one letter at 20px, headless estimate

const text = (over: Record<string, unknown> = {}) =>
  ({
    id: "t", name: "t", kind: "text", x: 100, y: 50, w: 200, h: 24, rotation: 0,
    fill: "#111111", stroke: "none", strokeWidth: 0, opacity: 100,
    text: "hello world", lines: ["hello world"], wrapW: null, fontSize: 20, fontWeight: 400, fontFamily: "Inter",
    ...over,
  }) as Extract<VecObject, { kind: "text" }>;

// ---- span merging

test("restyling letters keeps their other styles", () => {
  let spans = applySpanStyle(undefined, 0, 1, { fontSize: 60 });
  spans = applySpanStyle(spans, 0, 1, { fill: "#ff0000" });
  assert.deepEqual(spans, [{ start: 0, end: 1, fontSize: 60, fill: "#ff0000" }]);
});

test("a range across styled and plain letters merges per piece", () => {
  const spans = applySpanStyle([{ start: 0, end: 2, fontSize: 40 }], 1, 4, { fill: "#00ff00" });
  assert.deepEqual(spans, [
    { start: 0, end: 1, fontSize: 40 },
    { start: 1, end: 2, fontSize: 40, fill: "#00ff00" },
    { start: 2, end: 4, fill: "#00ff00" },
  ]);
});

test("undefined clears an override; empty spans disappear", () => {
  const s1 = applySpanStyle([{ start: 0, end: 3, fontSize: 40, fill: "#ff0000" }], 0, 3, { fontSize: undefined });
  assert.deepEqual(s1, [{ start: 0, end: 3, fill: "#ff0000" }]);
  const s2 = applySpanStyle(s1, 0, 3, { fill: undefined });
  assert.deepEqual(s2, []);
});

test("neighbouring identical spans compact into one", () => {
  let spans: TextSpan[] = [];
  for (let i = 0; i < 5; i++) spans = applySpanStyle(spans, i, i + 1, { fill: "#ff0000" });
  assert.deepEqual(spans, [{ start: 0, end: 5, fill: "#ff0000" }]);
});

test("styleAt reads the letter's effective style", () => {
  const o = text({ spans: [{ start: 0, end: 1, fontSize: 60, fontFamily: "Roboto" }] });
  assert.deepEqual(styleAt(o, 0), { fill: "#111111", fontSize: 60, fontWeight: 400, fontFamily: "Roboto" });
  assert.deepEqual(styleAt(o, 1), { fill: "#111111", fontSize: 20, fontWeight: 400, fontFamily: "Inter" });
});

// ---- scaling

test("resizing a text scales its big letters with it", () => {
  const o = text({ spans: [{ start: 0, end: 1, fontSize: 60 }, { start: 1, end: 2, fill: "#ff0000" }] });
  const t = transformObject(o, { x: 100, y: 50, w: 200, h: 24 }, { x: 100, y: 50, w: 400, h: 48 }) as typeof o;
  assert.equal(t.fontSize, 40);
  assert.deepEqual(t.spans, [{ start: 0, end: 1, fontSize: 120 }, { start: 1, end: 2, fill: "#ff0000" }]);
});

test("scaleSpans follows a font size change, inside the 1–1000 bounds", () => {
  assert.deepEqual(scaleSpans([{ start: 0, end: 1, fontSize: 30 }], 0.5), [{ start: 0, end: 1, fontSize: 15 }]);
  assert.deepEqual(scaleSpans([{ start: 0, end: 1, fontSize: 900 }], 2), [{ start: 0, end: 1, fontSize: 1000 }]);
  const same = [{ start: 0, end: 1, fill: "#000" }];
  assert.equal(scaleSpans(same, 1), same);
});

// ---- live editing caret

test("caret sits after the measured letters", () => {
  const o = text();
  assert.deepEqual(caretRect(o, 0), { x: 100, y: 50, h: 20 * LINE_H });
  assert.ok(Math.abs(caretRect(o, 3).x - (100 + 3 * W)) < 1e-9);
});

test("a big letter pushes the caret further and makes the line taller", () => {
  const o = text({ spans: [{ start: 0, end: 1, fontSize: 60 }] });
  const r = caretRect(o, 1);
  assert.ok(Math.abs(r.x - (100 + 60 * 0.55)) < 1e-9);
  assert.equal(r.h, 60 * LINE_H);
});

test("clicking picks the nearest gap between letters", () => {
  const o = text();
  assert.equal(indexAtPoint(o, 100 + 2 * W + 1, 60), 2);
  assert.equal(indexAtPoint(o, 100 + 2.6 * W, 60), 3);
  assert.equal(indexAtPoint(o, 0, 60), 0);
  assert.equal(indexAtPoint(o, 9999, 60), o.text.length);
});

test("multi-line: rows, selection rects, up/down, home/end", () => {
  const o = text({ text: "ab\ncdef", lines: ["ab", "cdef"] });
  assert.equal(indexAtPoint(o, 100, 50 + 20 * LINE_H + 2), 3); // start of line 2
  const rects = selectionRects(o, 1, 5);
  assert.equal(rects.length, 2);
  assert.equal(rects[1].y, 50 + 20 * LINE_H);
  assert.equal(verticalMove(o, 1, 1), 4); // b → after c (same x)
  assert.equal(verticalMove(o, 4, -1), 1);
  assert.equal(verticalMove(o, 1, -1), 0); // above the first line: start
  assert.equal(verticalMove(o, 4, 1), 7); // below the last line: end
  assert.equal(lineEdge(o, 5, "start"), 3);
  assert.equal(lineEdge(o, 5, "end"), 7);
});

test("double-click selects the word", () => {
  assert.deepEqual(wordAt("hello world", 2), { start: 0, end: 5 });
  assert.deepEqual(wordAt("hello world", 5), { start: 0, end: 5 });
  assert.deepEqual(wordAt("hello world", 8), { start: 6, end: 11 });
});

// ---- fonts

test("over 300 fonts, unique, every one with real weights", () => {
  assert.ok(FONTS.length >= 300, `${FONTS.length} fonts`);
  assert.equal(new Set(FONTS.map((f) => f.key)).size, FONTS.length);
  for (const f of FONTS) {
    assert.ok(f.weights.length > 0 && f.weights.every((w) => w % 100 === 0 && w >= 100 && w <= 900), f.key);
    assert.ok(!/'/.test(f.key), `quote-safe css: ${f.key}`);
  }
  const cats = new Set(FONTS.map((f) => f.category));
  for (const c of ["sans", "serif", "display", "handwriting", "mono"]) assert.ok(cats.has(c as never), c);
  assert.ok(fontDef("Roboto")?.remote && !fontDef("Inter")?.remote);
});

test("search: prefix first, category words, category tabs", () => {
  assert.equal(searchFonts("rob", "all")[0].key, "Roboto");
  assert.ok(searchFonts("script", "all").every((f) => f.category === "handwriting"));
  assert.ok(searchFonts("", "serif").every((f) => f.category === "serif"));
  assert.ok(searchFonts("playfair", "all").some((f) => f.key === "Playfair Display"));
  assert.deepEqual(searchFonts("zzzzqq", "all"), []);
});

test("catalog fonts resolve to Fontsource CDN files", () => {
  assert.equal(remoteFontUrl("roboto-latin-700-normal.woff"), "https://cdn.jsdelivr.net/npm/@fontsource/roboto@5/files/roboto-latin-700-normal.woff");
  assert.equal(remoteFontUrl("not-a-font.txt"), null);
});

test("loading a doc keeps valid letter fonts and drops unknown ones", () => {
  useDoc.getState().loadDoc({ w: 800, h: 600, name: "t", presetId: "custom" }, [
    text({ fontFamily: "Pacifico", fontWeight: 700, spans: [{ start: 0, end: 1, fontFamily: "Roboto", fontWeight: 650 }, { start: 1, end: 2, fontFamily: "Nope Sans" }] }),
  ]);
  const o = useDoc.getState().objects[0] as ReturnType<typeof text>;
  assert.equal(o.fontFamily, "Pacifico");
  assert.equal(o.fontWeight, nearestWeight("Pacifico", 700));
  assert.equal(o.spans?.[0].fontFamily, "Roboto");
  assert.equal(o.spans?.[0].fontWeight, 600); // snapped to a shipped weight
  assert.equal(o.spans?.[1].fontFamily, undefined);
  assert.ok(isFontKey("Pacifico") && !isFontKey("Nope Sans"));
});
