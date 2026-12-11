// Type on a path (arc + attached): geometry, sync, attach/flip/release,
// export, load sanitize and resize — pure functions + the REAL store.
// Run: node --import ./bench/loader.mjs bench/check-textpath.ts
import { useDoc } from "../src/store/doc.ts";
import { cleanCurve, sanitizeOnPath, transformObject, type TextObj, type VecObject } from "../src/canvas/types.ts";
import { arcLayout, measureTextBlock, syncTextBox, textPathD } from "../src/canvas/text.ts";
import { attachSelectionToPath, attachTextToPath, flipTextPath, releaseTextPath } from "../src/canvas/textPath.ts";
import { parsePathData } from "../src/canvas/svgImport.ts";
import { objectsToSVG } from "../src/canvas/export.ts";
import { collectClipDefs } from "../src/canvas/clip.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const near = (a: number, b: number, eps = 0.6) => Math.abs(a - b) <= eps;
const base = { rotation: 0, stroke: "none", strokeWidth: 0, opacity: 100 };
const text = (id: string, s: string, extra: object = {}): TextObj => {
  const t = { ...base, id, name: id, kind: "text", x: 0, y: 0, w: 1, h: 1, fill: "#111111", text: s, lines: [s], wrapW: null, fontSize: 40, fontWeight: 400, fontFamily: "Inter", ...extra } as TextObj;
  return { ...t, ...syncTextBox(t) };
};
const ellipse = (id: string, x: number, y: number, w: number, h: number): VecObject =>
  ({ ...base, id, name: id, kind: "ellipse", x, y, w, h, fill: "#cccccc" }) as VecObject;
const reset = (objects: VecObject[], selection: string[] = []) => {
  useDoc.setState({ objects, selection, past: [], future: [], pastPage: [], futurePage: [] });
};
const ends = (d: string) => {
  const sub = parsePathData(d)![0];
  return { a: sub.nodes[0], b: sub.nodes[sub.nodes.length - 1] };
};

// ---- clamps
{
  check("curve clamps ±360, tiny → 0", cleanCurve(999) === 360 && cleanCurve(-0.4) === 0 && cleanCurve("x") === 0 && cleanCurve(-90.6) === -91);
  check("onPath rejects foreign commands", sanitizeOnPath({ d: "M 0 0 A 5 5 0 0 1 10 10", offset: 0 }) === null && sanitizeOnPath({ d: "<script>", offset: 0 }) === null);
  const ok = sanitizeOnPath({ d: "M 0 0 L 100 0", offset: 250 });
  check("onPath clamps offset", ok?.offset === 100, JSON.stringify(ok));
}

// ---- arc geometry
{
  const up = arcLayout(300, 40, 180);
  check("arc d is two arc halves", /^M [-\d.]+ [-\d.]+ A .* A /.test(up.d) && (up.d.match(/ A /g) ?? []).length === 2, up.d);
  // a half-circle of length 300: R = 300/π ≈ 95.5, width ≈ 2R + glyph band
  check("half-circle box ≈ 2R wide", up.w > 190 && up.w < 2 * (300 / Math.PI + 40), String(up.w));
  check("sweep follows direction", / 0 0 1 /.test(up.d) && / 0 0 0 /.test(arcLayout(300, 40, -180).d));
  const ring = arcLayout(300, 40, 360);
  check("full ring is finite", Number.isFinite(ring.w) && Number.isFinite(ring.h) && !/NaN/.test(ring.d), ring.d);
  const gentle = arcLayout(300, 40, 10);
  check("gentle arc stays text-wide", gentle.w >= 300 && gentle.w < 330 && gentle.h < 80, `${gentle.w}x${gentle.h}`);
}

// ---- sync + textPathD
{
  const t = text("t", "HELLO\nWORLD", { curve: 120 });
  check("curved text is one line", t.lines.length === 1 && t.lines[0] === "HELLO WORLD");
  const straight = measureTextBlock({ lines: ["HELLO WORLD"], fontSize: 40, fontWeight: 400, fontFamily: "Inter" });
  check("curve box differs from the straight box", t.w !== straight.w || t.h !== straight.h);
  const tp = textPathD(t);
  check("arc text centres on its path", !!tp && tp.arc && tp.offset === 50);
  check("straight text has no path", textPathD(text("s", "plain")) === null);
  const on = { ...t, onPath: { d: "M 0 0 L 100 0", offset: 10 }, w: 222, h: 77 } as TextObj;
  const m = syncTextBox(on);
  check("attached path owns the box", m.w === 222 && m.h === 77 && m.lines.length === 1);
}

// ---- attach / flip / release
{
  const t = text("t", "AROUND THE RING");
  const e = ellipse("e", 100, 100, 200, 200);
  const res = attachTextToPath(t, e);
  check("attach accepts a shape", !("error" in res), JSON.stringify(res).slice(0, 120));
  if (!("error" in res)) {
    check("attached text keeps its id + is single-line", res.id === "t" && res.lines.length === 1 && res.wrapW === null && res.rotation === 0);
    const sub = parsePathData(res.onPath!.d)![0];
    // ring radius 100 around (200,200) world → local = world - box origin
    const w0 = { x: sub.nodes[0].x + res.x, y: sub.nodes[0].y + res.y };
    check("baseline stays in world place", near(Math.hypot(w0.x - 200, w0.y - 200), 100, 1), JSON.stringify(w0));
    check("box pads the path by one font size", res.x <= 100 - 40 && res.y <= 100 - 40 && res.x + res.w >= 300 + 40);
    const f = flipTextPath(res);
    check("flip changes direction", f.onPath!.d !== res.onPath!.d);
    const out = releaseTextPath(res);
    check("release gives path + straight text", out.length === 2 && out[0].kind === "path" && out[1].kind === "text" && !(out[1] as TextObj).onPath);
    const p = out[0] as VecObject & { d: string };
    check("released path hugs its anchors", near(p.x, 100, 1.5) && near(p.y, 100, 1.5) && near(p.w, 200, 1.5) && near(p.h, 200, 1.5), JSON.stringify({ x: p.x, y: p.y, w: p.w, h: p.h }));
  }
  const open = text("o", "OPEN");
  const line = { ...base, id: "p", name: "p", kind: "path", x: 0, y: 0, w: 100, h: 0, fill: "transparent", d: "M 0 0 L 100 0" } as VecObject;
  const a = attachTextToPath(open, line) as TextObj;
  const f = flipTextPath(a);
  const e1 = ends(a.onPath!.d), e2 = ends(f.onPath!.d);
  check("flip reverses an open path", near(e1.a.x, e2.b.x) && near(e1.b.x, e2.a.x), JSON.stringify({ e1, e2 }));
  check("text can't follow text", "error" in attachTextToPath(open, text("x", "x")));
}

// ---- export
{
  const t = text("t", "SEAL & CO", { curve: 200, repeat: { mode: "grid", cols: 2, rows: 1, gapX: 10, gapY: 0 } });
  const svg = objectsToSVG([t]);
  check("export writes a textPath", /<textPath href="#vl-tp-[^"]+"[^>]*startOffset="50%"/.test(svg) && /text-anchor="middle"/.test(svg), svg.slice(0, 500));
  const ids = svg.match(/ id="[^"]*"/g) ?? [];
  check("repeat copies re-key the path ids", new Set(ids).size === ids.length, ids.join(","));
  const hrefs = [...svg.matchAll(/ href="#([^"]+)"/g)].map((m) => m[1]);
  check("every textPath href resolves", hrefs.length === 2 && hrefs.every((h) => ids.includes(` id="${h}"`)), hrefs.join(","));
  check("export escapes text on a path", svg.includes("SEAL &amp; CO"));
}

// ---- curved text as a NestClip frame: the clip follows the curve
{
  const frame = text("f", "PHOTO", { curve: 140 });
  const photo = { ...base, id: "ph", name: "ph", kind: "rect", x: 0, y: 0, w: 50, h: 50, rx: 0, fill: "#00ff00", clip: { frameId: "f" } } as VecObject;
  const defs = collectClipDefs([photo], [frame, photo]);
  const href = /<textPath href="#([^"]+)"/.exec(defs)?.[1];
  check("clip frame text rides its path", !!href && defs.indexOf(`<path id="${href}"`) >= 0 && defs.indexOf(`<path id="${href}"`) < defs.indexOf("<clipPath"), defs.slice(0, 300));
}

// ---- load sanitize + resize
{
  useDoc.getState().loadDoc({ w: 800, h: 600, name: "t", presetId: "x" }, [
    text("a", "A", { curve: 5000 }),
    text("b", "B", { onPath: { d: "M 0 0 Q 5 5 9 9", offset: 0 } }),
  ]);
  const [a, b] = useDoc.getState().objects as TextObj[];
  check("load clamps the curve", a.curve === 360);
  check("load drops a foreign text path", b.onPath === undefined);
  const t = { ...text("r", "RIDE"), onPath: { d: "M 10 10 L 110 10", offset: 0 }, x: 0, y: 0, w: 120, h: 40 } as TextObj;
  const big = transformObject(t, { x: 0, y: 0, w: 120, h: 40 }, { x: 0, y: 0, w: 240, h: 80 }) as TextObj;
  check("resize scales the attached path", /M 20 20 L 220 20/.test(big.onPath!.d), big.onPath!.d);
}

// ---- store command
{
  const t = text("t", "RING");
  reset([ellipse("e", 0, 0, 100, 100), t], ["e", "t"]);
  const ok = attachSelectionToPath();
  const st = useDoc.getState();
  check("attach consumes the path", ok && st.objects.length === 1 && st.objects[0].id === "t" && !!(st.objects[0] as TextObj).onPath);
  check("attach is one undo step", st.past.length === 1);
  st.undo();
  check("undo brings the shape back", useDoc.getState().objects.length === 2);
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
