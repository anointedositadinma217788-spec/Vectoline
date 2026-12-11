// Create Outlines: real glyph paths from the bundled .woff files — layout
// (baselines, spans, tracking, rotation, arcs), modes, export and the store
// command. Fonts come straight from node_modules (no Vite, no DOM).
// Run: node --import ./bench/loader.mjs bench/check-outline.ts
import { readFile } from "node:fs/promises";
import { useDoc } from "../src/store/doc.ts";
import { transformObject, type PathObj, type TextObj, type VecObject } from "../src/canvas/types.ts";
import { syncTextBox } from "../src/canvas/text.ts";
import { loadFontsFor, outlineGlyphs, outlineObjects, outlineTextsForExport, setFontLoader } from "../src/canvas/outline.ts";
import { createOutlines } from "../src/canvas/outlineCommand.ts";
import { objectsToSVG } from "../src/canvas/export.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
setFontLoader(async (file) => {
  const pkg = file.replace(/-latin(-ext)?-\d+-normal\.woff$/, "");
  try {
    const b = await readFile(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
});
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const text = (id: string, s: string, extra: object = {}): TextObj => {
  const t = { ...base, id, name: id, kind: "text", x: 0, y: 0, w: 1, h: 1, fill: "#111111", text: s, lines: [s], wrapW: null, fontSize: 100, fontWeight: 400, fontFamily: "Inter", ...extra } as TextObj;
  return { ...t, ...syncTextBox(t) };
};
const box = (ps: VecObject[]) => {
  const x0 = Math.min(...ps.map((p) => p.x)), y0 = Math.min(...ps.map((p) => p.y));
  const x1 = Math.max(...ps.map((p) => p.x + p.w)), y1 = Math.max(...ps.map((p) => p.y + p.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// ---- fonts
const all = [text("a", "x"), text("b", "x", { fontFamily: "Space Grotesk", fontWeight: 700 }), text("c", "x", { fontFamily: "Lobster" })];
const fonts = await loadFontsFor(all);
check("fonts load for every family asked", fonts.size === 3, [...fonts.keys()].join(","));
check("latin-ext rides along", (fonts.get("Inter|400") ?? []).length === 2);

// headless canvas measureText backed by the same font, so text boxes and
// arc lengths match what a browser measures (default is a 0.55em estimate)
{
  const inter = fonts.get("Inter|400")![0];
  let px = 16;
  const ctx = {
    set font(v: string) { px = Number(/(\d+(?:\.\d+)?)px/.exec(v)?.[1] ?? 16); },
    measureText: (s: string) => ({ width: inter.getAdvanceWidth(s, px) }),
  };
  (globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => ctx }) };
}

// ---- straight text geometry
{
  const t = text("t", "HI", { x: 50, y: 20 });
  const { glyphs, missing } = outlineGlyphs(t, fonts);
  check("one glyph per letter", glyphs.length === 2 && missing.length === 0);
  const ps = outlineObjects(t, glyphs, "letters");
  const b = box(ps);
  const base = 20 + 100 * 0.85;
  check("caps sit on the baseline", Math.abs(b.y + b.h - base) < 2, JSON.stringify(b));
  check("cap height ≈ 0.73em above it", Math.abs(base - b.y - 72.7) < 4, String(base - b.y));
  check("starts at the text x (side bearing only)", b.x > 50 && b.x < 62, String(b.x));
  check("ends inside the live text box", b.x + b.w <= t.x + t.w + 1 && b.x + b.w > t.x + t.w - 15, `${b.x + b.w} vs ${t.x + t.w}`);
  check("letters share one group tag", ps.every((p) => p.groupId && p.groupId === ps[0].groupId) && ps.every((p) => p.kind === "path" && /^M /.test((p as PathObj).d)));
  const spaced = box(outlineObjects(text("s", "HI", { letterSpacing: 0.5 }), outlineGlyphs(text("s", "HI", { letterSpacing: 0.5 }), fonts).glyphs, "letters"));
  check("tracking widens the word", Math.abs(spaced.w - b.w - 50) < 1, `${spaced.w} vs ${b.w}`);
  check("spaces draw nothing", outlineGlyphs(text("w", "A  B"), fonts).glyphs.length === 2);
  const two = outlineObjects(text("m", "A\nA"), outlineGlyphs(text("m", "A\nA"), fonts).glyphs, "letters");
  check("second line is one line-height lower", Math.abs(two[1].y - two[0].y - 120) < 0.5, `${two[0].y} ${two[1].y}`);
  const missingRes = outlineGlyphs(text("z", "A你"), fonts);
  check("uncovered characters are reported, not drawn", missingRes.missing.includes("你") && missingRes.glyphs.length === 1);
  const accent = outlineGlyphs(text("e", "Łódź"), fonts);
  check("latin-ext covers accented letters", accent.missing.length === 0 && accent.glyphs.length === 4, accent.missing.join(""));
}

// ---- rotation, spans, merged
{
  const t = text("r", "HHHH", { x: 0, y: 0 });
  const flat = box(outlineObjects(t, outlineGlyphs(t, fonts).glyphs, "merged"));
  const rt = { ...t, rotation: 90 };
  const turned = box(outlineObjects(rt, outlineGlyphs(rt, fonts).glyphs, "merged"));
  check("rotation is baked in (box turns)", Math.abs(turned.w - flat.h) < 1 && Math.abs(turned.h - flat.w) < 1, JSON.stringify({ flat, turned }));
  const sp = text("sp", "AB", { spans: [{ start: 1, end: 2, fill: "#ff0000" }] });
  const merged = outlineObjects(sp, outlineGlyphs(sp, fonts).glyphs, "merged");
  check("merged: one path per fill, first keeps the id", merged.length === 2 && merged[0].id === "sp" && merged[1].fill === "#ff0000" && merged[0].groupId === merged[1].groupId);
  const rep = text("rp", "A", { repeat: { mode: "radial", count: 6, radius: 80, rotate: true } });
  const keep = outlineObjects(rep, outlineGlyphs(rep, fonts).glyphs, "merged");
  check("merged keeps the live repeat", keep[0].repeat?.mode === "radial");
  const big = transformObject(keep[0], keep[0], { x: keep[0].x, y: keep[0].y, w: keep[0].w * 2, h: keep[0].h * 2 }) as PathObj;
  check("outlines resize as curves", big.d !== keep[0].d && /[CQ]/.test(big.d));
}

// ---- text on a path
{
  const arc = text("arc", "ROUND AND ROUND", { curve: 180, x: 0, y: 0 });
  const g = outlineGlyphs(arc, fonts);
  check("arc text outlines every letter", g.glyphs.length === 13, String(g.glyphs.length));
  const ps = outlineObjects(arc, g.glyphs, "letters");
  // half ring arching up: the middle letter sits highest, the ends lowest
  const mid = ps[6], first = ps[0];
  check("arc letters follow the curve", mid.y < first.y - 20, `${mid.y} vs ${first.y}`);
  const on = { ...text("on", "AB"), x: 0, y: 0, w: 400, h: 200, onPath: { d: "M 0 100 L 400 100", offset: 50 } } as TextObj;
  const og = outlineObjects(on, outlineGlyphs(on, fonts).glyphs, "letters");
  check("attached start offset is honoured", og[0].x > 195 && og[0].x < 215, String(og[0].x));
  const off = { ...on, onPath: { d: "M 0 100 L 400 100", offset: 99 } } as TextObj;
  check("letters past the path end are dropped (as SVG does)", outlineGlyphs(off, fonts).glyphs.length === 0);
}

// ---- export
{
  const objs = [text("t1", "Vector", { curve: 90 }), { ...base, id: "r", name: "r", kind: "rect", x: 0, y: 0, w: 5, h: 5, rx: 0, fill: "#000000" } as VecObject];
  const out = await outlineTextsForExport(objs);
  check("export swaps text for paths, keeps the id + order", out.length === 2 && out[0].id === "t1" && out[0].kind === "path" && out[1].id === "r");
  const svg = objectsToSVG(out);
  check("exported SVG needs no font", !/<text|<textPath/.test(svg));
  const unknown = await outlineTextsForExport([text("u", "x", { fontFamily: "Comic Sans" })]);
  check("unknown font stays live text", unknown[0].kind === "text");
}

// ---- store command
{
  useDoc.setState({ objects: [text("t", "OK"), text("u", "NO")], selection: ["t"], past: [], future: [], pastPage: [], futurePage: [] });
  const n = await createOutlines();
  const st = useDoc.getState();
  check("command outlines the selection only", n === 1 && st.objects.length === 3 && st.objects[2].id === "u" && st.objects[0].kind === "path");
  check("command is one undo step + selects the letters", st.past.length === 1 && st.selection.length === 2);
  st.undo();
  check("undo restores the live text", useDoc.getState().objects.length === 2 && useDoc.getState().objects[0].kind === "text");
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
