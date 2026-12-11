// Rulers, guides and the alignment check (tasks/plan-2026-10-31-rulers-colors.md, Phase R).
// Run: node --import ./bench/loader.mjs bench/check-rulers.ts
import { readFile } from "node:fs/promises";
import {
  alignmentReport, boxGaps, fixFor, fromRulerLabel, guideAtBox, nearestGuide, rulerStep, rulerTicks,
  sanitizeGuides, sideDistances, snapToGuides, toRulerLabel, MAX_GUIDES, type Guide,
} from "../src/canvas/rulers.ts";
import { collectTargets, snapMove, DEFAULT_SMART_SOURCES } from "../src/canvas/smart.ts";
import { useDoc } from "../src/store/doc.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const page = { w: 800, h: 600, name: "Custom", presetId: "custom" };
const st = () => useDoc.getState();

// ---- R.1 ruler maths
{
  check("step grows as you zoom out", rulerStep(8) < rulerStep(1) && rulerStep(1) < rulerStep(0.1), `${rulerStep(8)} ${rulerStep(1)} ${rulerStep(0.1)}`);
  check("steps are 1/2/5 × 10ⁿ", [0.1, 0.3, 1, 2.7, 8].every((z) => /^(1|2|5)0*$/.test(String(rulerStep(z)).replace(".", "").replace(/^0+/, ""))));
  for (const z of [0.1, 1, 8]) {
    const t = rulerTicks(500, z, 1200, -page.w / 2);
    const gaps = t.major.slice(1).map((m, i) => m.px - t.major[i].px);
    check(`labels never closer than 56 px at zoom ${z}`, gaps.every((g) => g >= 55.9), gaps.slice(0, 3).join(","));
  }
  // the page's left edge (world -400) reads 0 at any pan
  const t = rulerTicks(500, 1, 1000, -400);
  const zero = t.major.find((m) => m.label === 0);
  check("page left edge is labelled 0", !!zero && Math.abs(zero.px - (500 - 400)) < 1e-9);
  check("label ↔ world round trip", Math.abs(fromRulerLabel(toRulerLabel(-123.4, -400), -400) + 123.4) < 1e-9);
}

// ---- R.3 guides in the document
{
  useDoc.setState({ page: { ...page }, objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  const id = st().addGuide("x", 100.04)!;
  check("addGuide adds one rounded guide", st().page.guides?.length === 1 && st().page.guides![0].pos === 100);
  check("adding the same line again reuses it", st().addGuide("x", 100) === id && st().page.guides!.length === 1);
  check("one undo step per guide change", st().past.length === 1);
  st().moveGuide(id, 150);
  check("moveGuide", st().page.guides![0].pos === 150 && st().past.length === 2);
  st().undo();
  check("undo restores the guide position", st().page.guides![0].pos === 100);
  st().redo();
  check("redo re-applies it", st().page.guides![0].pos === 150);
  st().setPage({ w: 1000, h: 700 });
  check("a page resize keeps the guides", st().page.guides?.length === 1);
  st().removeGuide(id);
  check("removeGuide", (st().page.guides ?? []).length === 0);
  st().loadDoc({ ...page, guides: [{ id: "a", axis: "x", pos: 10 }, { id: "a", axis: "y", pos: 5 }, { id: "b", axis: "z", pos: 1 }, { id: "c", axis: "y", pos: Infinity }, null] } as never, []);
  check("loading a file sanitizes guides", st().page.guides?.length === 1 && st().page.guides![0].id === "a");
  check("sanitize caps the count", sanitizeGuides(Array.from({ length: 150 }, (_, i) => ({ id: `g${i}`, axis: "x", pos: i }))).length === MAX_GUIDES);
  check("garbage guides → empty list", sanitizeGuides("nope").length === 0 && sanitizeGuides([{ pos: 3 }]).length === 0);
}

// ---- R.5 snapping
{
  const guides: Guide[] = [{ id: "g", axis: "x", pos: 100 }, { id: "h", axis: "y", pos: -50 }];
  check("nearest guide within tolerance", nearestGuide(guides, "x", 104, 6) === 100 && nearestGuide(guides, "x", 110, 6) === null);
  const s = snapToGuides(guides, "x", [20, 70, 96], 6);
  check("the closest candidate snaps", s.delta === 4 && s.at === 100);
  const targets = collectTargets([], { ...page, guides }, null, new Set(), { ...DEFAULT_SMART_SOURCES, objects: false, page: false, grid: false, spacing: false });
  const res = snapMove({ x: 97, y: 0, w: 40, h: 40 }, targets, 6);
  check("smart snapping pulls a box edge onto a guide", res.dx === 3, String(res.dx));
  const off = collectTargets([], { ...page, guides }, null, new Set(), { ...DEFAULT_SMART_SOURCES, objects: false, page: false, grid: false, spacing: false, guides: false });
  check("snap.guides off: no pull", snapMove({ x: 97, y: 0, w: 40, h: 40 }, off, 6).dx === 0);
}

// ---- R.6 alignment report
{
  const guide: Guide = { id: "g", axis: "x", pos: 100 };
  const boxes = [
    { id: "on-left", box: { x: 100, y: 0, w: 50, h: 20 } },
    { id: "on-centre", box: { x: 75, y: 40, w: 50, h: 20 } },
    { id: "off-right", box: { x: 48.5, y: 80, w: 50, h: 20 } }, // right edge 98.5
    { id: "far", box: { x: 300, y: 0, w: 10, h: 10 } },
  ];
  const r = alignmentReport(boxes, guide, 16);
  const by = (id: string) => r.find((h) => h.id === id);
  check("exact edge = on", by("on-left")?.on === true && by("on-left")?.anchor === "start");
  check("exact centre = on", by("on-centre")?.on === true && by("on-centre")?.anchor === "center");
  check("near miss reports its delta", by("off-right")?.on === false && by("off-right")?.delta === -1.5 && by("off-right")?.anchor === "end");
  check("out of reach is left out", !by("far"));
  check("on-guide items come first", r[0].on && r[1].on && !r[2].on);
  check("fix moves it exactly onto the guide", 98.5 + fixFor(by("off-right")!) === 100);
}

// ---- R.7 distances
{
  const box = { x: -100, y: -50, w: 100, h: 40 };
  const d = sideDistances(box, [{ id: "g", axis: "x", pos: 50 }], page);
  const side = (s: string) => d.find((x) => x.side === s);
  check("right side measures to the guide", side("right")?.to === "guide" && side("right")?.gap === 50);
  check("left side measures to the page edge", side("left")?.to === "page" && side("left")?.gap === 300);
  check("top/bottom to page edges", side("top")?.gap === 250 && side("bottom")?.gap === 310);
  const g = boxGaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 30, y: 25, w: 10, h: 10 });
  check("gaps between two boxes", g.dx === 20 && g.dy === 15);
  check("overlapping boxes have no gap", boxGaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }).dx === 0);
  check("guide at selection anchors", guideAtBox(box, "center").pos === -50 && guideAtBox(box, "bottom").axis === "y" && guideAtBox(box, "bottom").pos === -10);
}

// ---- wiring
{
  const read = (p: string) => readFile(new URL(p, import.meta.url), "utf8");
  const cv = await read("../src/ui/CanvasViewport.tsx");
  check("canvas renders rulers + guides", cv.includes("<Rulers selBox={selBox} />") && cv.includes("<GuidesLayer"));
  check("Shift+R toggles rulers before the R tool key", cv.indexOf('e.key === "R" && e.shiftKey') < cv.indexOf('v: "move", z: "zoom", r: "rect"'));
  check("move, resize and drawing snap to guides", cv.includes("guidesOnly") && cv.includes('guideSnap("x", b.x + b.w + dx)') && cv.includes('guideSnap("x", end0.wx)'));
  check("long-press works on guides", cv.includes('"[data-oid], [data-guide]"'));
  const rulers = await read("../src/ui/Rulers.tsx");
  check("top ruler makes horizontal guides", rulers.includes('strip("y", topRef'));
  check("rulers are UI the canvas ignores", rulers.includes('data-ui=""'));
  const panel = await read("../src/ui/design/DesignPanel.tsx");
  check("guides panel in Arrange and with nothing selected", (panel.match(/<GuidesGroup \/>/g) ?? []).length === 2);
  const schema = await read("../src/settings/schema.ts");
  check("settings: rulers + snap to guides", schema.includes('"canvas.rulers"') && schema.includes('"snap.guides"'));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall ruler checks passed");
