// Mobile regressions (tasks/plan-2026-10-22-mobile.md): the viewport
// classifier, the touch-gesture arithmetic, and the CSS/HTML foundations the
// phone shell relies on.
// Run: node --import ./bench/loader.mjs bench/check-mobile.ts
import { readFile } from "node:fs/promises";
import { classifyViewport, PHONE_BELOW } from "../src/ui/viewport.ts";
import { sheetSnap, keyboardInset } from "../src/ui/sheetMath.ts";
import { TapCounter, isTap, pinchStep, pressMoved, LONG_PRESS_SLOP } from "../src/canvas/gestures.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

// ---- 0.4 one viewport classifier
{
  check("phone portrait (390×844, coarse)", classifyViewport(390, 844, true) === "phone");
  check("phone landscape (844×390, coarse) is still a phone", classifyViewport(844, 390, true) === "phone");
  check("narrow desktop window (500×900, fine) counts as phone layout", classifyViewport(500, 900, false) === "phone");
  check("tablet portrait (820×1180, coarse)", classifyViewport(820, 1180, true) === "tablet");
  check("tablet landscape (1180×820, coarse)", classifyViewport(1180, 820, true) === "tablet");
  check("desktop (1280×800, fine)", classifyViewport(1280, 800, false) === "desktop");
  check("desktop-sized touch screen is a tablet", classifyViewport(1920, 1080, true) === "tablet");
  check("threshold is exclusive", classifyViewport(PHONE_BELOW, PHONE_BELOW, false) === "desktop" && classifyViewport(PHONE_BELOW - 1, 2000, false) === "phone");
}

// ---- 1.2 / 1.4 gesture arithmetic
{
  // pinch: the world point under the old midpoint ends under the new midpoint
  const cam = { x: 40, y: 30, zoom: 1 };
  const a0 = { x: 100, y: 100 }, b0 = { x: 300, y: 100 };
  const a1 = { x: 120, y: 140 }, b1 = { x: 420, y: 140 };
  const st = pinchStep(a0, b0, a1, b1);
  check("pinch scale is the distance ratio", Math.abs(st.k - 1.5) < 1e-9, String(st.k));
  check("pinch midpoint travel", st.dx === 70 && st.dy === 40 && st.cx === 270 && st.cy === 140);
  // apply like the viewport does: panBy then zoomAt (doc.ts zoomAt maths)
  const world = { x: (200 - cam.x) / cam.zoom, y: (100 - cam.y) / cam.zoom }; // under the old midpoint
  let c = { x: cam.x + st.dx, y: cam.y + st.dy, zoom: cam.zoom };
  const k = st.k;
  c = { x: st.cx - (st.cx - c.x) * k, y: st.cy - (st.cy - c.y) * k, zoom: c.zoom * k };
  const sx = c.x + world.x * c.zoom, sy = c.y + world.y * c.zoom;
  check("after pan+zoom that world point sits under the new midpoint", Math.abs(sx - 270) < 1e-9 && Math.abs(sy - 140) < 1e-9, `${sx},${sy}`);
  check("fingers together: pan only", pinchStep({ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 10 }).k === 1);
  // taps + long-press thresholds
  check("tap = short and still", isTap(4, 120) && !isTap(30, 120) && !isTap(4, 900));
  check("long-press slop", !pressMoved(0, 0, 5, 5) && pressMoved(0, 0, LONG_PRESS_SLOP + 1, 0));
  const tc = new TapCounter();
  check("tap counter 1-2-3 like MouseEvent.detail", tc.tap(10, 10, 0) === 1 && tc.tap(12, 11, 200) === 2 && tc.tap(11, 12, 400) === 3);
  check("a late tap restarts at 1", tc.tap(11, 12, 1000) === 1);
  check("a far tap restarts at 1", tc.tap(10, 10, 1100) === 2 && tc.tap(200, 10, 1200) === 1);
}

// ---- 0.3 / 0.5 / 1.6 foundations in the shipped CSS + HTML
{
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const index = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const skin = await readFile(new URL("../src/ui/skin.css", import.meta.url), "utf8");
  const home = await readFile(new URL("../src/ui/home/home.css", import.meta.url), "utf8");
  check("viewport meta covers the safe area", /name="viewport"[^>]*viewport-fit=cover/.test(html));
  check("viewport meta does not lock user zoom", !/user-scalable\s*=\s*(no|0)/.test(html) && !/maximum-scale/.test(html));
  const shell = index.slice(index.indexOf(".vl-shell {"), index.indexOf(".vl-top { grid-area"));
  check(".vl-shell uses 100dvh with a 100vh fallback", /height:\s*100vh;[\s\S]*height:\s*100dvh;/.test(shell));
  const homeShell = index.slice(index.indexOf(".vl-home-shell {"), index.indexOf(".vl-home-shell {") + 160);
  check(".vl-home-shell uses 100dvh", /100dvh/.test(homeShell));
  check(".vh-stage uses 100dvh", /min-height:\s*min\(calc\(100dvh - 220px\), 680px\)/.test(home));
  const canvas = index.slice(index.indexOf(".vl-canvas {"), index.indexOf(".vl-canvas textarea"));
  check(".vl-canvas owns touch gestures", /touch-action:\s*none/.test(canvas) && /-webkit-touch-callout:\s*none/.test(canvas));
  check("html/body block overscroll (pull-to-refresh)", /overscroll-behavior:\s*none/.test(index));
  check("controls skip the double-tap delay", /touch-action:\s*manipulation/.test(index));
  check("coarse pointers get 16px text fields", /:root\[data-coarse\] input:not\(\[type="range"\]\)[\s\S]*font-size:\s*16px/.test(skin));
  check("16px rule also covers textarea + select", skin.includes(':root[data-coarse] textarea,\n:root[data-coarse] select { font-size: 16px; }'));
  check("context menu scrolls on short screens", /\.vl-ctx \{[^}]*max-height:[^}]*overflow-y:\s*auto/.test(skin));
  check("context menu rows are 44px on touch", /:root\[data-coarse\] \.vl-ctx-item \{[^}]*min-height:\s*44px/.test(skin));
}

// ---- 1.1 no mouse-only handlers left in the canvas layer
{
  const files = ["../src/ui/CanvasViewport.tsx", "../src/canvas/ObjectNode.tsx", "../src/canvas/SelectionBox.tsx", "../src/canvas/NodeOverlay.tsx", "../src/canvas/handles.tsx"];
  for (const f of files) {
    const src = await readFile(new URL(f, import.meta.url), "utf8");
    const bad = src.match(/onMouse(Down|Up|Move)=|addEventListener\("mouse(move|up|down)"/g);
    check(`${f.split("/").pop()} uses pointer events only`, !bad, bad?.join(", ") ?? "");
  }
  const cv = await readFile(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  check("CanvasViewport never reads MouseEvent.detail (0 on pointer events)", !/\be\.detail\b/.test(cv));
  // audit 2026-10-22 (touch layer)
  check("gestures follow only the pointer that started them", cv.includes("ownerRef.current !== null && e.pointerId !== ownerRef.current"));
  check("pointercancel rolls back instead of committing", cv.includes('if (e.type === "pointercancel") cancelGestureRef.current();'));
  check("double-tap fires once (not again on the third tap)", cv.includes("clickCountRef.current === 2") && !cv.includes("clickCountRef.current >= 2"));
  check("Multi deselects a tapped selected object", cv.includes("wasSelected: wasSelected && !addKey"));
  check("long-press rolls back the gesture before the menu", /cancelGestureRef\.current\(\);\n\s*pinchBlockRef\.current = true;\n\s*touchBusy\.current = true;/.test(cv));
  check("a new first finger clears stale pointers", cv.includes('if (e.pointerType === "touch" && e.isPrimary) resetTouch();'));
  check("one-shot press actions wait for the tap on touch", (cv.match(/runOrDefer\(/g) ?? []).length >= 7);
  check("the text editor survives the touch bars and the font sheet", cv.includes(".vl-fp-sheet, [data-ui], .vl-touch-acts, .vl-phone-ctx"));
  const sb = await readFile(new URL("../src/canvas/SelectionBox.tsx", import.meta.url), "utf8");
  check("touch handle pads never exceed a third of a small box", sb.includes("Math.min(hit, screenMin / 3)"));
  const hd = await readFile(new URL("../src/canvas/handles.tsx", import.meta.url), "utf8");
  check("handle drags follow only their own pointer", hd.includes("if (ev.pointerId !== id) return;"));
  const vp = await readFile(new URL("../src/ui/viewport.ts", import.meta.url), "utf8");
  check("the layout mode holds while typing (keyboard resize)", vp.includes("next.mode !== current.mode && typing()"));
  const sh = await readFile(new URL("../src/ui/Sheet.tsx", import.meta.url), "utf8");
  check("Escape closes only the topmost sheet", sh.includes("openStack[openStack.length - 1] !== me"));
}

// ---- 2.1 bottom sheet maths
{
  check("grip tap toggles half <-> full", sheetSnap("half", 2, 400) === "full" && sheetSnap("full", -3, 700) === "half");
  check("pull up past 20% expands", sheetSnap("half", -100, 400) === "full" && sheetSnap("half", -60, 400) === "half");
  check("pull down past 30% closes a half sheet", sheetSnap("half", 130, 400) === "closed" && sheetSnap("half", 100, 400) === "half");
  check("pull down on a full sheet collapses to half", sheetSnap("full", 300, 700) === "half");
  check("keyboard inset from visualViewport", keyboardInset(844, 500, 0) === 344 && keyboardInset(844, 844, 0) === 0 && keyboardInset(844, 900, 0) === 0);
}

// ---- 2.2 phone shell wiring
{
  const shell = await readFile(new URL("../src/ui/EditorShell.tsx", import.meta.url), "utf8");
  check("EditorShell branches on the viewport classifier", shell.includes('useViewport().mode === "phone"') && shell.includes("<PhoneBar />"));
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  check("phone.css imported from App.tsx before skin.css", app.indexOf("phone/phone.css") > 0 && app.indexOf("phone/phone.css") < app.indexOf("skin.css"));
  const phoneCss = await readFile(new URL("../src/ui/phone/phone.css", import.meta.url), "utf8");
  check("phone grid is scoped to data-vp=phone", /:root\[data-vp="phone"\] \.vl-shell \{[^}]*grid-template-areas/.test(phoneCss));
  // the File menu lives inside the top bar: clipping the bar hid the menu and left its scrim eating taps
  const topRule = phoneCss.match(/:root\[data-vp="phone"\] \.vl-top \{[^}]*\}/)?.[0] ?? "";
  check("phone top bar never clips its menus", topRule !== "" && !/overflow\s*:\s*(hidden|auto|clip)/.test(topRule), topRule);
  // audit 2026-10-22: overlays above sheets, sheets above the bottom bar, More scrolls
  check("phone overlays stack above the sheets", /:root\[data-vp="phone"\] \.vl-top \{ z-index: 151; \}/.test(phoneCss) && /:root\[data-vp="phone"\] \.vl-ctx \{ z-index: 155; \}/.test(phoneCss) && /:root\[data-vp="phone"\] \.vl-confirm \{ z-index: 153; \}/.test(phoneCss));
  check("non-modal sheets end above the bottom bar", /\.vl-sheet:not\(\.modal\) \{ bottom: var\(--phone-bar-h/.test(phoneCss));
  check("More sheet scrolls", /\.vl-phone-more \{[^}]*overflow-y: auto/.test(phoneCss));
  check("phone File menu is a fixed panel",/:root\[data-vp="phone"\] \.vl-top \.vl-menu \{[^}]*position:\s*fixed/.test(phoneCss));
  check("bottom stack pads the home indicator",/\.vl-phone-bottom \{[^}]*safe-area-inset-bottom/.test(phoneCss));
  const comps = ["../src/ui/RightDock.tsx", "../src/ui/phone/PhoneBar.tsx", "../src/ui/FontPicker.tsx"];
  for (const f of comps) {
    const src = await readFile(new URL(f, import.meta.url), "utf8");
    check(f.split("/").pop() + " imports no CSS (App.tsx owns CSS order)", !/import ["'][^"']+\.css["']/.test(src));
  }
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall mobile checks passed");
