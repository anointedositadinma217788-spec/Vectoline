// Text alignment (TextObj.align: left / center / right): per-line offsets in
// the canvas-shared helper, SVG export (also PNG/PDF/thumbnails), clip frames,
// Create Outlines, the live-edit caret, the box rules and load sanitizing.
// Unset align must stay byte-identical to the old output.
// Run: node --import ./bench/loader.mjs bench/check-text-align.ts
import { readFile } from "node:fs/promises";
import type { TextObj, VecObject } from "../src/canvas/types.ts";

// ---- browser shims (before the stores load: they read storage at import)
const g = globalThis as Record<string, unknown>;
const store = new Map<string, string>();
g.localStorage = {
  get length() { return store.size; },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};
g.window ??= globalThis;
(g.window as Record<string, unknown>).addEventListener ??= () => {};

const { useDoc } = await import("../src/store/doc.ts");
const { isValidObjectList } = await import("../src/store/persist.ts");
const { objectsToSVG } = await import("../src/canvas/export.ts");
const { clipShapeSvg } = await import("../src/canvas/clip.ts");
const { syncTextBox, lineOffsets, alignedBoxX, richLineWidth } = await import("../src/canvas/text.ts");
const { caretLayout, caretRect, indexAtPoint } = await import("../src/canvas/textCaret.ts");
const { loadFontsFor, outlineGlyphs, setFontLoader } = await import("../src/canvas/outline.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const near = (a: number, b: number, eps = 0.02) => Math.abs(a - b) <= eps;
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const text = (id: string, s: string, extra: object = {}): TextObj => {
  const t = { ...base, id, name: id, kind: "text", x: 10, y: 20, w: 1, h: 1, fill: "#111111", text: s, lines: [s], wrapW: null, fontSize: 20, fontWeight: 400, fontFamily: "Inter", ...extra } as TextObj;
  return { ...t, ...syncTextBox(t) };
};
const page = { w: 400, h: 300 };
/** export markup with the content-hashed page clip id masked out */
const svgOf = (objs: VecObject[]) => objectsToSVG(objs, page).replace(/vl-page-\w+/g, "vl-page-#");
/** x of every line tspan in an exported text, in order */
const tspanXs = (svg: string) => [...svg.matchAll(/<tspan x="([^"]+)" y=/g)].map((m) => Number(m[1]));
const textX = (svg: string) => Number(/<text x="([^"]+)"/.exec(svg)?.[1]);
// headless measure (no canvas): 0.55 em per char — widths are deterministic
const W = (s: string, fs = 20) => s.length * fs * 0.55;

// ---- the shared offsets
{
  const t = text("t", "Hi\nHello world");
  check("multi-line box is the widest line", t.w === Math.ceil(W("Hello world")), String(t.w));
  const left = lineOffsets(t, t.lines);
  check("unset align: every offset is 0", left.every((v) => v === 0), JSON.stringify(left));
  check("explicit left: every offset is 0", lineOffsets({ ...t, align: "left" }, t.lines).every((v) => v === 0));
  check("garbage align: every offset is 0", lineOffsets({ ...t, align: "diagonal" }, t.lines).every((v) => v === 0));
  const c = lineOffsets({ ...t, align: "center" }, t.lines);
  check("center: (w - lineW) / 2", near(c[0], (t.w - W("Hi")) / 2) && near(c[1], (t.w - W("Hello world")) / 2), JSON.stringify(c));
  const r = lineOffsets({ ...t, align: "right" }, t.lines);
  check("right: w - lineW", near(r[0], t.w - W("Hi")) && near(r[1], t.w - W("Hello world")), JSON.stringify(r));
  const single = text("s", "Solo", { align: "center" });
  check("single line: offset 0 (w == lineW)", near(lineOffsets(single, single.lines)[0], 0, 0.5), String(lineOffsets(single, single.lines)[0]));
  const trail = text("tr", "Hi \nHello world", { align: "center" });
  check("trailing whitespace doesn't push a centred line left", near(lineOffsets(trail, trail.lines)[0], c[0]));
  // tracking + spans are honoured
  const ls = text("ls", "ab\nabcdef", { letterSpacing: 0.1, align: "right" });
  const lsOff = lineOffsets(ls, ls.lines);
  const lsW0 = richLineWidth("ab", 0, undefined, { fontSize: 20, fontWeight: 400, fontFamily: "Inter", letterSpacing: 0.1 });
  check("right honours letter spacing", near(lsOff[0], ls.w - lsW0) && lsW0 > W("ab"), JSON.stringify({ lsOff, lsW0, w: ls.w }));
  const sp = text("sp", "ab\nabcd", { spans: [{ start: 0, end: 2, fontSize: 40 }], align: "center" });
  const spOff = lineOffsets(sp, sp.lines);
  check("center honours span sizes (big first line)", near(spOff[0], (sp.w - W("ab", 40)) / 2), JSON.stringify({ spOff, w: sp.w }));
}

// ---- SVG export (PNG/PDF/thumbnails go through the same markup)
{
  const plain = text("p", "Hi\nHello world");
  const svgPlain = objectsToSVG([plain], page);
  const xsPlain = tspanXs(svgPlain);
  check("unset align: lines start at the box x (old output)", xsPlain.length === 2 && xsPlain.every((x) => x === 10) && textX(svgPlain) === 10, JSON.stringify(xsPlain));
  check("unset align: markup identical to explicit left", svgOf([{ ...plain, align: "left" }]) === svgOf([plain]));
  check("unset align: no align attributes added", !/text-anchor|align/.test(svgPlain.replace(/<g id="[^"]*"/g, "")));

  const c = { ...plain, align: "center" as const };
  const xc = tspanXs(objectsToSVG([c], page));
  check("center export: short line offset by (w - lineW) / 2", near(xc[0], 10 + (plain.w - W("Hi")) / 2), JSON.stringify(xc));
  check("center export: widest line at the box x", near(xc[1], 10 + (plain.w - W("Hello world")) / 2) && near(xc[1], 10, 0.5), JSON.stringify(xc));
  check("center export: <text x> matches line 1", near(textX(objectsToSVG([c], page)), xc[0]));
  const r = { ...plain, align: "right" as const };
  const xr = tspanXs(objectsToSVG([r], page));
  check("right export: lines end at the box's right edge", near(xr[0] + W("Hi"), 10 + plain.w) && near(xr[1] + W("Hello world"), 10 + plain.w), JSON.stringify(xr));

  const three = text("3", "a\nbbb\ncc", { align: "center" });
  const x3 = tspanXs(objectsToSVG([three], page));
  check("center export: every line centred on the same axis",
    x3.length === 3 && near(x3[0] + W("a") / 2, x3[1] + W("bbb") / 2) && near(x3[2] + W("cc") / 2, 10 + three.w / 2), JSON.stringify(x3));

  // type on a path ignores alignment
  const arc = text("arc", "curved", { curve: 120 });
  check("arc text ignores align", svgOf([{ ...arc, align: "right" }]) === svgOf([arc]));
}

// ---- wrap boxes keep their width (no sideways jump while editing)
{
  const wrapped = text("w", "one two three four five", { wrapW: 150 });
  const wc = text("wc", "one two three four five", { wrapW: 150, align: "center" });
  check("left wrap box still hugs the glyphs", wrapped.w < 150, String(wrapped.w));
  check("centred wrap box keeps the wrap width", wc.w === 150, String(wc.w));
  check("same line breaks either way", wc.lines.join("|") === wrapped.lines.join("|"));
}

// ---- box anchoring for edits
{
  check("left/unset keeps x", alignedBoxX({ x: 100 }, 50, 80) === 100 && alignedBoxX({ x: 100, align: "left" }, 50, 80) === 100);
  check("center grows around the middle", alignedBoxX({ x: 100, align: "center" }, 50, 80) === 85);
  check("right grows around the right edge", alignedBoxX({ x: 100, align: "right" }, 50, 80) === 70);
  check("path text never re-anchors", alignedBoxX({ x: 100, align: "center", curve: 90 }, 50, 80) === 100);
}

// ---- clip frames (text as the clip shape)
{
  const t = text("ct", "Hi\nHello world");
  const plainClip = clipShapeSvg(t);
  check("clip: unset align unchanged", tspanXs(plainClip).every((x) => x === 10) && clipShapeSvg({ ...t, align: "left" }) === plainClip);
  const xs = tspanXs(clipShapeSvg({ ...t, align: "center" }));
  check("clip: centred lines use the renderer's offsets", near(xs[0], 10 + (t.w - W("Hi")) / 2) && near(xs[1], 10, 0.5), JSON.stringify(xs));
}

// ---- live-edit caret follows the offsets
{
  const t = text("cr", "Hi\nHello world", { align: "right" });
  const L = caretLayout(t);
  const off = lineOffsets(t, t.lines);
  check("caret at a line start sits at its offset", near(caretRect(t, 0, L).x, t.x + off[0]), JSON.stringify(caretRect(t, 0, L)));
  check("click at a right-aligned line's first letter lands on it", indexAtPoint(t, t.x + off[0] + 1, t.y + 2, L) === 0);
  check("click left of a right-aligned line clamps to its start", indexAtPoint(t, t.x, t.y + 2, L) === 0);
  const plain = text("cp", "Hi\nHello world");
  check("unset align: caret at the box x", caretRect(plain, 0).x === plain.x && caretLayout(plain).offsets.every((v) => v === 0));
}

// ---- Create Outlines: glyph x includes the line offset
{
  setFontLoader(async (file) => {
    const pkg = file.replace(/-latin(-ext)?-\d+-normal\.woff$/, "");
    try {
      const b = await readFile(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    } catch {
      return null;
    }
  });
  const t = text("ol", "I\nIIIII", { fontSize: 100 });
  const fonts = await loadFontsFor([t]);
  const minX = (o: TextObj) => {
    const gl = outlineGlyphs(o, fonts).glyphs;
    return gl.map((gg) => Math.min(...gg.cmds.filter((c) => c.p.length).map((c) => c.p[0])));
  };
  const left = minX(t);
  const centred = { ...t, align: "center" as const };
  const mid = minX(centred);
  const off = lineOffsets(centred, centred.lines);
  check("outlines: glyph count unchanged", left.length === 6 && mid.length === 6, `${left.length}/${mid.length}`);
  check("outlines: line 1 glyph shifted by its offset", off[0] > 0 && near(mid[0] - left[0], off[0]), JSON.stringify({ d: mid[0] - left[0], off }));
  check("outlines: line 2 glyphs shifted by theirs", near(mid[1] - left[1], off[1]) && near(mid[5] - left[5], off[1]), JSON.stringify({ d: mid[1] - left[1], off }));
  const plainSame = JSON.stringify(outlineGlyphs(t, fonts)) === JSON.stringify(outlineGlyphs({ ...t, align: "left" }, fonts));
  check("outlines: unset align identical to left", plainSame);
}

// ---- persistence: valid kept, garbage dropped (never a quarantine)
{
  const pg = { w: 400, h: 300, name: "t", presetId: "x" };
  const objs = [
    text("a", "A", { align: "center" }),
    text("b", "B", { align: "right" }),
    text("c", "C", { align: "left" }),
    text("d", "D", { align: "diagonal" }),
    text("e", "E", { align: 5 }),
    text("f", "F"),
  ] as unknown as VecObject[];
  check("validator accepts aligned + garbage align (no quarantine)", isValidObjectList(objs));
  useDoc.getState().loadDoc(pg, objs);
  const got = Object.fromEntries(useDoc.getState().objects.map((o) => [o.id, (o as TextObj).align]));
  check("load keeps center/right/left", got.a === "center" && got.b === "right" && got.c === "left", JSON.stringify(got));
  check("load drops garbage align", got.d === undefined && got.e === undefined, JSON.stringify(got));
  const keys = (id: string) => Object.keys(useDoc.getState().objects.find((o) => o.id === id) ?? {});
  check("unset/garbage align leaves no align key behind", !keys("f").includes("align") && !keys("d").includes("align"));
  const roundTrip = JSON.parse(JSON.stringify(useDoc.getState().objects)) as VecObject[];
  useDoc.getState().loadDoc(pg, roundTrip);
  check("align survives a save/load round trip", (useDoc.getState().objects[0] as TextObj).align === "center");
}

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall text-align checks passed");
process.exit(failed ? 1 : 0);
