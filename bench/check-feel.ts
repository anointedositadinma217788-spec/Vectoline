// Feel + speed regressions (tasks/plan-2026-11-02-feel.md).
// Run: node --import ./bench/loader.mjs bench/check-feel.ts
import { readFile } from "node:fs/promises";
import type { VecObject } from "../src/canvas/types.ts";
import { percentile, summarize, FRAME_MS } from "../src/perf/meter.ts";
import { offsetBox, transientEligible, useGesture } from "../src/canvas/gesture.ts";
import { byIdOf, nodeZoom } from "../src/canvas/objectIndex.ts";
import { simulateSpring, springStep, SPRING, flipInvert, flipTransform, easeOutCubic, claimNode, releaseNode, stopNode } from "../src/canvas/motion.ts";
import { diffObjects, glideTransform, readingOrder, GLIDE_MAX } from "../src/canvas/glide.ts";
import { withHysteresis } from "../src/canvas/smart.ts";
import { aspectNotch, angleNotch } from "../src/canvas/resizeBox.ts";
import { cameraToFit, wheelIntent, wheelZoomFactor, queueZoom, ZOOM_NOTCH, MAX_QUEUED_ZOOM } from "../src/canvas/camera.ts";
import { useDoc, withGlide } from "../src/store/doc.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const read = (p: string) => readFile(new URL(p, import.meta.url), "utf8");
const rect = (id: string, extra: object = {}): VecObject =>
  ({ id, name: id, kind: "rect", x: 0, y: 0, w: 10, h: 10, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;

// ---- F0 meter statistics
{
  check("percentile nearest-rank", percentile([5, 1, 3, 2, 4], 50) === 3 && percentile([1, 2, 3, 4, 100], 95) === 100);
  check("empty percentile is 0", percentile([], 95) === 0);
  const s = summarize([10, 12, 16, 30, 8]);
  check("summary counts long frames (>1.5 frames)", s.long === 1 && s.frames === 5 && FRAME_MS > 16 && FRAME_MS < 17);
}

// ---- F1 gesture store + transient eligibility
{
  const g = useGesture.getState();
  g.begin("move", ["a", "b"]);
  g.setDelta(5, -3);
  check("gesture store tracks a move", useGesture.getState().kind === "move" && useGesture.getState().dx === 5 && useGesture.getState().ids.length === 2);
  const before = useGesture.getState();
  g.setDelta(5, -3);
  check("same delta does not notify", useGesture.getState() === before);
  g.end();
  check("end clears it", useGesture.getState().kind === null && useGesture.getState().dx === 0);
  const frame = rect("f");
  const content = rect("c", { clip: { frameId: "f" } });
  check("plain objects move by translation", transientEligible([rect("a"), rect("b")], ["a", "b"]));
  check("frame + contents move by translation", transientEligible([frame, content], ["f", "c"]));
  check("contents without their frame use the document path", !transientEligible([frame, content], ["c"]));
  check("offsetBox", offsetBox({ x: 1, y: 2, w: 3, h: 4 }, 10, 20).x === 11 && offsetBox({ x: 1, y: 2 }, 0, 0).y === 2);
}

// ---- F2.1 per-object rendering helpers
{
  const objs = [rect("a"), rect("b")];
  check("id map is built once per array", byIdOf(objs) === byIdOf(objs) && byIdOf(objs).get("b") === objs[1]);
  check("a new array gets a new map", byIdOf([...objs]) !== byIdOf(objs));
  check("unselected rects ignore camera zoom", nodeZoom(objs[0], false, 3) === 1 && nodeZoom(objs[0], true, 3) === 3);
}

// ---- FX.1 motion maths
{
  const crit = simulateSpring(0, 100, SPRING.snap);
  check("critically damped spring never overshoots", Math.max(...crit) <= 100.0001, String(Math.max(...crit)));
  const at95 = crit.findIndex((x) => x >= 95) / 120;
  check("snap glide covers 95 % within 0.1 s", at95 > 0 && at95 < 0.1, String(at95));
  const pop = simulateSpring(0, 100, SPRING.pop);
  check("pop spring overshoots a little (≤ 12 %)", Math.max(...pop) > 100 && Math.max(...pop) <= 112, String(Math.max(...pop)));
  // regression: the snap spring stepped once per 60 fps frame diverged (×1.6 a frame)
  // and flung dragged objects; every spring must settle at any real frame rate
  for (const [name, cfg] of Object.entries(SPRING)) {
    for (const fps of [20, 30, 60, 90, 120, 144, 240]) {
      let s = { x: 100, v: 0 }, peak = 0;
      for (let i = 0; i < fps * 2; i++) {
        s = springStep(s, 0, cfg, 1 / fps);
        peak = Math.max(peak, Math.abs(s.x));
      }
      check(`${name} spring stable at ${fps} fps`, peak <= 100.0001 && Math.abs(s.x) < 1, `peak ${peak} end ${s.x}`);
    }
  }
  check("snap spring: 60 fps frames match fine steps", Math.abs(springStep({ x: 10, v: 0 }, 0, SPRING.snap, 1 / 60).x - [0, 1, 2, 3].reduce((s) => springStep(s, 0, SPRING.snap, 1 / 240), { x: 10, v: 0 }).x) < 1e-9);
  check("spring with a zero step is unchanged", springStep({ x: 3, v: 1 }, 0, SPRING.snap, 0).x === 3);
  {
    const fake = {} as Element;
    const log: string[] = [];
    const a = () => log.push("a"), b = () => log.push("b");
    claimNode(fake, a);
    claimNode(fake, b);
    releaseNode(fake, a); // a stale owner can't release b's claim
    stopNode(fake);
    stopNode(fake);
    check("claiming a node stops its previous animation once", log.join(",") === "a,b", log.join(","));
  }
  check("ease-out cubic", easeOutCubic(0) === 0 && easeOutCubic(1) === 1 && easeOutCubic(0.5) > 0.5);
  const inv = flipInvert({ x: 0, y: 0, w: 100, h: 50 }, { x: 40, y: 10, w: 50, h: 50 });
  check("FLIP inverse", inv.dx === -40 && inv.dy === -10 && inv.sx === 2 && inv.sy === 1);
  check("FLIP at k=0 is identity", flipTransform(inv, { x: 40, y: 10, w: 50, h: 50 }, 0) === "translate(0 0)");
}

// ---- FX.9 glide diff + transforms
{
  const a = rect("a"), b = rect("b", { x: 50 }), c = rect("c");
  const moved = { ...b, x: 80 };
  const d = diffObjects([a, b, c], [a, moved, rect("n")]);
  check("diff finds moved / added / removed", d.moved.length === 1 && d.moved[0].id === "b" && d.added.length === 1 && d.removed.length === 1 && d.removed[0].id === "c");
  check("an untouched object is not 'moved'", diffObjects([a], [{ ...a }]).moved.length === 0);
  const g1 = glideTransform({ x: 0, y: 0, w: 10, h: 10, r: 0 }, { x: 20, y: 0, w: 10, h: 10, r: 0 }, 1);
  check("glide starts at the old position", g1.startsWith("translate(5 5)") && g1.endsWith("translate(-25 -5)"));
  check("reading order is rows then columns", readingOrder([rect("r2", { x: 0, y: 100 }), rect("r1b", { x: 50, y: 0 }), rect("r1a", { x: 0, y: 2 })]).map((o) => o.id).join() === "r1a,r1b,r2");
  check("glide cap", GLIDE_MAX === 60);
  check("without a canvas the glide hook just applies", withGlide(() => 7) === 7);
}

// ---- F3.4 snap hysteresis
{
  const box = { x: 103, y: 0, w: 10, h: 10 };
  const none = { dx: 0, dy: 0, guides: [], gaps: [] };
  const held = withHysteresis(box, none, { x: 100, y: null }, 2);
  check("a held line keeps pulling within 1.6× tolerance", held.res.dx === -3 && held.held.x === 100, JSON.stringify(held));
  const gone = withHysteresis({ ...box, x: 104 }, none, { x: 100, y: null }, 2);
  check("…and lets go beyond it", gone.res.dx === 0 && gone.held.x === null);
  const fresh = withHysteresis(box, { dx: -1, dy: 0, guides: [{ axis: "x", pos: 102, a: 0, b: 10 }], gaps: [] }, { x: 100, y: null }, 2);
  check("a fresh snap wins over the held one", fresh.held.x === 102 && fresh.res.dx === -1);
}

// ---- FX.7 / FX.8 notches
{
  const n = aspectNotch({ x: 0, y: 0, w: 200, h: 101 }, "se", [2, 1], 2);
  check("aspect notch snaps to the original ratio", n.ratio === 2 && n.box.h === 100);
  const top = aspectNotch({ x: 0, y: 10, w: 100, h: 98 }, "ne", [1], 3);
  check("top-edge notch keeps the bottom fixed", top.box.h === 100 && top.box.y === 8);
  check("side handles have no aspect notch", aspectNotch({ x: 0, y: 0, w: 200, h: 101 }, "e", [2], 2).ratio === null);
  check("angle notch at 15° steps", angleNotch(31.5).angle === 30 && angleNotch(31.5).notched);
  check("stronger pull at 45°", angleNotch(48.5).angle === 45 && !angleNotch(34).notched);
}

// ---- F5 / FX.14 camera
{
  const c = cameraToFit({ x: -100, y: -50, w: 200, h: 100 }, 1000, 600, 50, 8);
  check("fit centres the box", Math.abs(c.x - 500) < 1e-9 && Math.abs(c.y - 300) < 1e-9 && c.zoom === 4.5);
  check("fit caps the zoom", cameraToFit({ x: 0, y: 0, w: 1, h: 1 }, 1000, 600, 50, 4).zoom === 4);
  check("ctrl+wheel (pinch) zooms", wheelIntent({ ctrlKey: true, deltaMode: 0, deltaX: 0, deltaY: 3.2 }) === "zoom");
  check("trackpad scroll pans", wheelIntent({ ctrlKey: false, deltaMode: 0, deltaX: 4, deltaY: 12 }) === "pan" && wheelIntent({ ctrlKey: false, deltaMode: 0, deltaX: 0, deltaY: 7.5 }) === "pan");
  check("mouse wheel notches zoom", wheelIntent({ ctrlKey: false, deltaMode: 0, deltaX: 0, deltaY: 100 }) === "zoom" && wheelIntent({ ctrlKey: false, deltaMode: 1, deltaX: 0, deltaY: 3 }) === "zoom");
  check("setting overrides", wheelIntent({ ctrlKey: false, deltaMode: 0, deltaX: 0, deltaY: 100 }, "pan") === "pan");
  // zoom speed: a ctrl+mouse detent used to jump e^1 ≈ 2.7× per click
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const notch = (ctrlKey: boolean, deltaY: number, deltaMode = 0) => wheelZoomFactor({ ctrlKey, deltaMode, deltaX: 0, deltaY });
  check("ctrl+wheel detent is one calm step", near(notch(true, -100), ZOOM_NOTCH) && near(notch(true, 100), 1 / ZOOM_NOTCH) && ZOOM_NOTCH <= 1.15);
  check("detent step ignores OS delta size", near(notch(true, -120), ZOOM_NOTCH) && near(notch(true, -250), ZOOM_NOTCH) && near(notch(false, -100), ZOOM_NOTCH));
  check("Firefox line-mode detent = same step", near(notch(true, -3, 1), ZOOM_NOTCH));
  check("pinch stays fine-grained", notch(true, -2.5) > 1 && notch(true, -2.5) < 1.03);
  check("pinch per-event clamp", notch(true, -500.5) < 1.3);
  check("fast spin queue is capped", queueZoom(2.9, 1.12) === MAX_QUEUED_ZOOM && queueZoom(1 / 2.9, 1 / 1.12) === 1 / MAX_QUEUED_ZOOM);
}

// ---- F4.4 in-place duplicate (store)
{
  useDoc.setState({ objects: [rect("a"), rect("b", { x: 30 })], selection: ["a"], past: [], future: [], pastPage: [], futurePage: [] });
  const ids = useDoc.getState().duplicateInPlace();
  const st = useDoc.getState();
  check("duplicate in place: same position, selected, no undo step", ids.length === 1 && st.objects.length === 3 && st.objects[2].x === 0 && st.selection[0] === ids[0] && st.past.length === 0);
}

// ---- wiring (source checks: the DOM paths)
{
  const cv = await read("../src/ui/CanvasViewport.tsx");
  check("moves render nothing: translated elements, no store write per frame", cv.includes("applyTransientMove(d, dx, dy);") && cv.includes('el.setAttribute("transform", t)'));
  check("release writes once, synchronously, then clears the translation", /flushSync\(\(\) => \{\n\s*useDoc\.setState[\s\S]{0,300}lastDx/.test(cv) || cv.includes("const { orig, lastDx: dx, lastDy: dy } = dg;"));
  // order matters: nulling dragRef first handed clearTransientMove a null
  const cancelBody = cv.slice(cv.indexOf("const cancelGesture = () => {"), cv.indexOf("cancelGestureRef.current = cancelGesture;"));
  check("cancel clears the translation (before dropping the drag)", /clearTransientMove\(dragRef\.current\);\s*\n\s*dragRef\.current = null;/.test(cancelBody));
  check("blur rolls a held gesture back", /const onBlurReset = \(\) => \{[\s\S]{0,600}cancelGestureRef\.current\(\)/.test(cv));
  check("the eraser is a pointer gesture", /const beginErase[\s\S]{0,500}setGestureActive\(true\)/.test(cv));
  check("resize + rotate stop glides on their nodes", (cv.match(/stopSelNodes\(\);/g) ?? []).length === 2);
  check("wheel waits for a live move/resize/rotate", /const onWheel[\s\S]{0,300}dragRef\.current \|\| resizeRef\.current \|\| rotateRef\.current/.test(cv));
  const gd = await read("../src/canvas/GuidesLayer.tsx");
  check("a dragged guide keeps its hit line (pointer capture)", !gd.includes("if (draft?.id === g.id) return null"));
  check("resize and rotate render in the same frame", (cv.match(/flushSync\(/g) ?? []).length >= 4);
  check("snap hints live outside the canvas render", cv.includes("<SmartHintLayer") && !/const \[smartHint, setSmartHint\]/.test(cv));
  check("canvas no longer maps every object itself", cv.includes("<ObjectsLayer") && cv.includes("<DefsLayer />") && !cv.includes("scene.gradDefs"));
  const layer = await read("../src/canvas/ObjectsLayer.tsx");
  check("the list subscribes to ids only", layer.includes("s.objects.map((o) => o.id)"));
  check("each slot is the move target", layer.includes("<g data-mv={id}>"));
  const dp = await read("../src/ui/design/DesignPanel.tsx");
  const cb = await read("../src/ui/ColorBar.tsx");
  check("drag animator: lift, snap glide, tilt, settle", cv.includes("runDragVisual(d)") && cv.includes("settleAfterDrop(dg)") && cv.includes('classList.add("vl-lift")'));
  check("release commits the exact target, not the animated value", cv.includes("d.lastDx = dx; // what release commits"));
  check("only the smart-snap pull glides; axis lock and grid are followed exactly", cv.includes("d.rawDx = dx - snapX;") && cv.includes("{ dy = 0; snapY = 0; }"));
  check("a drag takes its nodes over from running glides / settles", cv.includes("for (const el of d.nodes) stopNode(el);") && cv.includes("claimNode(el, stop)"));
  const gl = await read("../src/canvas/glide.ts");
  check("glides claim their nodes", (gl.match(/claimNode\(el, stop\)/g) ?? []).length === 2 && gl.includes("releaseNode(el, stop)"));
  check("hover outline, dial and readout are overlays", cv.includes("<HoverOutline") && cv.includes("<RotationDial") && cv.includes("<ReadoutPill />"));
  check("glides installed + ghost layer", cv.includes("installGlide(() => boxRef.current)") && cv.includes("data-glide-ghosts"));
  check("Move snaps by default, Ctrl/⌘ frees, Shift locks the axis", cv.includes('setting("snap.move")') && cv.includes("const noSnap = e.ctrlKey") && cv.includes("st.lockAxis"));
  check("corners keep proportions, Shift frees", cv.includes("const uniform = corner ? !free : e.shiftKey;"));
  check("Alt-drag duplicates, Alt-click still selects beneath", cv.includes("duplicateInPlace()") && cv.includes("selectBeneathAt(apr.sx, apr.sy, apr.add)"));
  check("text side handles re-wrap live", cv.includes("const sideText ="));
  check("viewport uses the shared zoom step", cv.includes("wheelZoomFactor(e)") && cv.includes("queueZoom(") && !cv.includes("e.ctrlKey ? 0.01 : 0.0015"));
  check("eased wheel + trackpad pan + animated fit + pan momentum", cv.includes("wheelIntent(e, setting(\"canvas.wheel\"))") && cv.includes("animateCamera(") && cv.includes("const k = Math.exp(-dt * 4.5);"));
  const css = await read("../src/ui/skin.css");
  check("Motion off disables the CSS effects", css.includes(':root[data-motion="off"] [data-mv] { transition: none; }'));
  const sb = await read("../src/canvas/SelectionBox.tsx");
  check("handles: circles, pills, rotate handle, grip", sb.includes("ROTATE_GLYPH") && sb.includes("MOVE_GLYPH") && sb.includes("pillL"));
  check("Design panel + colour bar follow the selection only", !dp.includes("const objects = useDoc((s) => s.objects);") && !cb.includes("const objects = useDoc((s) => s.objects);"));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall feel checks passed");
