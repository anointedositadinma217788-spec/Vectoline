// Page background/border (Canva-style page selection) + full-containment
// drag select (tasks/plan-2026-11-05-page-style.md) — the real store, no browser.
// Run: node --import ./bench/loader.mjs bench/check-page-style.ts
import type { VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
const { useDoc } = await import("../src/store/doc.ts");
const { objectsToSVG } = await import("../src/canvas/export.ts");
const { pickInMarquee } = await import("../src/selection/marquee.ts");
const { backgroundAt } = await import("../src/ai/critic.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const rect = (id: string, x: number, y: number, w: number, h: number, extra: object = {}): VecObject =>
  ({ id, name: id, kind: "rect", x, y, w, h, rx: 0, rotation: 0, opacity: 100, fill: "#ff0000", stroke: "none", strokeWidth: 0, ...extra }) as VecObject;
const page = { w: 400, h: 300, name: "t", presetId: "x" };

// ---- the page as a paintable subject
{
  const st = () => useDoc.getState();
  st().loadDoc(page, [rect("a", -50, -50, 20, 20)]);
  st().setPageSelected(true);
  const fillBefore = st().fill;
  st().checkpoint();
  st().applyColor("#0b2545", "fill");
  check("Fill paints the page background (selected page)", st().page.fill === "#0b2545", JSON.stringify(st().page));
  check("…and leaves the new-shape default alone", st().fill === fillBefore);
  check("…and no object", (st().objects[0] as { fill: string }).fill === "#ff0000");
  st().undo();
  check("one undo restores the white page", st().page.fill === undefined);
  st().redo();
  st().applyColor("#ffffff", "fill");
  check("white is the default (no fill stored)", st().page.fill === undefined);
  st().applyColor("transparent", "fill");
  check("a page background stays a colour (transparent ignored)", st().page.fill === undefined);
  st().applyColor("#e4572e", "stroke");
  check("Stroke paints a visible border (2 px)", st().page.stroke === "#e4572e" && st().page.strokeWidth === 2, JSON.stringify(st().page));
  st().clearOutline();
  check("No outline removes the border", st().page.stroke === undefined && st().page.strokeWidth === undefined);
  st().setPagePaint({ strokeWidth: 12 });
  check("a width alone gives a dark border", st().page.strokeWidth === 12 && st().page.stroke === "#111214");
  st().setPagePaint({ strokeWidth: 0 });
  check("width 0 removes it", st().page.strokeWidth === undefined);
  st().setPagePaint({ fill: "#ABC" });
  check("short hex normalizes", st().page.fill === "#aabbcc");

  st().setSelection(["a"]);
  check("selecting an object ends the page selection", st().pageSelected === false);
  st().setSelection([]);
  st().setPageSelected(true);
  st().setSelection(["a"]); // then an object is clicked
  st().applyColor("#00ff00", "fill");
  check("after picking an object, Fill paints the object, not the page",
    st().page.fill === "#aabbcc" && (st().objects[0] as { fill: string }).fill === "#00ff00", JSON.stringify({ p: st().page.fill, o: st().objects[0] }));
  st().newDoc();
  check("a new document ends the page selection", st().pageSelected === false);
}

// ---- load cleaning: bad values drop, never reject
{
  const st = useDoc.getState();
  st.loadDoc({ ...page, fill: "red", stroke: "#123456", strokeWidth: 9999 } as never, []);
  const p = useDoc.getState().page;
  check("load drops a non-hex background", p.fill === undefined, JSON.stringify(p));
  check("load clamps the border width", p.stroke === "#123456" && p.strokeWidth === 200, JSON.stringify(p));
  st.loadDoc({ ...page, strokeWidth: 4 } as never, []);
  check("a width without a colour is no border", useDoc.getState().page.strokeWidth === undefined);
}

// ---- exports draw it
{
  const objs = [rect("r", -10, -10, 20, 20)];
  const plain = objectsToSVG(objs, { w: 400, h: 300 });
  check("a bare page exports white (old behaviour)", plain.includes('fill="#ffffff"'));
  const painted = objectsToSVG(objs, { w: 400, h: 300, fill: "#0b2545", stroke: "#e4572e", strokeWidth: 10 });
  check("export paints the page background", painted.includes('<rect x="0" y="0" width="400" height="300" fill="#0b2545"/>'));
  const border = painted.indexOf('stroke="#e4572e"');
  check("the border sits above the content, inset by half its width", border > painted.indexOf('id="') && painted.includes('x="5" y="5" width="390" height="290"'), painted.slice(-400));
  const clear = objectsToSVG(objs, { w: 400, h: 300, fill: "#0b2545", stroke: "#e4572e", strokeWidth: 10 }, { transparent: true });
  check("transparent export: no background, border kept", !clear.includes('fill="#0b2545"') && clear.includes('stroke="#e4572e"'));
}

// ---- the AI sees the page colour behind text
{
  const bg = backgroundAt([], 0, 0, 0, "#0b2545");
  check("contrast checks read the page colour, not white", bg.hex === "#0b2545");
}

// ---- drag select: the whole object must be inside
{
  const objs = [
    rect("in", 10, 10, 20, 20),
    rect("half", 90, 10, 40, 20),
    rect("g1", 10, 50, 20, 20, { groupId: "G" }),
    rect("g2", 200, 50, 20, 20, { groupId: "G" }),
  ];
  const m = { x: 0, y: 0, w: 100, h: 100 };
  const hits = pickInMarquee(objs, m);
  check("a fully contained object is selected", hits.includes("in"));
  check("a partly covered object is not", !hits.includes("half"), JSON.stringify(hits));
  check("a group sticking out is not (even with a member inside)", !hits.includes("g1"), JSON.stringify(hits));
  check("a group wholly inside is", pickInMarquee(objs, { x: 0, y: 0, w: 300, h: 100 }).filter((id) => id.startsWith("g")).length === 2);
}

// ---- canvas wiring (source checks: the DOM paths)
{
  const { readFile } = await import("node:fs/promises");
  const cv = await readFile(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  check("a click on empty page selects the page", cv.includes("st.setPageSelected(onPageAt(clientX, clientY));"));
  check("a tap on empty page selects it too (touch)", cv.includes("st.setPageSelected(onPageAtRef.current(e.clientX, e.clientY));"));
  check("Esc lets go of the page first", /if \(st\.pageSelected\) \{\s*st\.setPageSelected\(false\);\s*return;/.test(cv));
  check("the canvas draws the page colour", cv.includes("fill={pageFill(page)}"));
  check("the border is drawn above the objects", cv.indexOf("pageBorderRect(page) &&") > cv.indexOf("<ObjectsLayer"));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
