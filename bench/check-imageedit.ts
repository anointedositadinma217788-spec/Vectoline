// Image editor (right-click → Edit Image…): crop box, aspect presets, colour
// adjustments, and where the edited image lands on the canvas.
// Run: node --import ./bench/loader.mjs bench/check-imageedit.ts
import { readFileSync } from "node:fs";
import {
  ASPECTS, FILTERS, MIN_CROP, NO_ADJUST, adjustPixels, aspectCrop, clampCrop, dragCrop, freshEdit, isUntouched,
  outputSize, placeEdited, turnedSize, type EditState,
} from "../src/imageedit/edit.ts";
import { imageMayHaveAlpha, sanitizeOverlay, type VecObject } from "../src/canvas/types.ts";
import { objectsToSVG } from "../src/canvas/export.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const inside = (c: { x: number; y: number; w: number; h: number }) => c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9;
const J = (v: unknown) => JSON.stringify(v);

// ---- state
check("a fresh edit changes nothing", isUntouched(freshEdit()));
check("a cut-out alone counts as a change", !isUntouched(freshEdit(), true));
check("quarter turns swap the size", J(turnedSize(400, 300, 90)) === J({ w: 300, h: 400 }) && J(turnedSize(400, 300, 180)) === J({ w: 400, h: 300 }));

// ---- aspect presets
{
  const sq = aspectCrop(1, 400, 200); // wide photo, square crop: full height, centred
  check("1:1 on a 2:1 photo: full height, centred", near(sq.h, 1) && near(sq.w, 0.5) && near(sq.x, 0.25) && near(sq.y, 0));
  const tall = aspectCrop(9 / 16, 1000, 1000);
  check("9:16 on a square: full height", near(tall.h, 1) && near(tall.w, 9 / 16));
  const wide = aspectCrop(16 / 9, 1000, 1000);
  check("16:9 on a square: full width", near(wide.w, 1) && near(wide.h, 9 / 16) && near(wide.y, (1 - 9 / 16) / 2));
  check("aspect presets include Free, Original and the common sizes", ["free", "orig", "1:1", "4:5", "16:9", "9:16"].every((id) => ASPECTS.some((a) => a.id === id)));
}

// ---- dragging the crop box
{
  const full = { x: 0, y: 0, w: 1, h: 1 };
  const moved = dragCrop({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, "move", 0.9, -0.9, null, 100, 100);
  check("move stays inside the image", inside(moved) && near(moved.x, 0.5) && near(moved.y, 0) && near(moved.w, 0.5));
  const e = dragCrop(full, "e", -0.3, 0, null, 100, 100);
  check("dragging the right edge in narrows it", near(e.w, 0.7) && near(e.x, 0) && near(e.h, 1));
  const tiny = dragCrop(full, "se", -5, -5, null, 100, 100);
  check("never smaller than the minimum", tiny.w >= MIN_CROP - 1e-9 && tiny.h >= MIN_CROP - 1e-9 && inside(tiny));
  const over = dragCrop({ x: 0.2, y: 0.2, w: 0.3, h: 0.3 }, "nw", -1, -1, null, 100, 100);
  check("dragging past the edge stops at it", near(over.x, 0) && near(over.y, 0) && near(over.w, 0.5) && near(over.h, 0.5));
  // locked aspect on a 2:1 photo: pixel ratio stays 1:1 whatever the drag
  const iw = 400, ih = 200;
  const start = aspectCrop(1, iw, ih);
  for (const [h, dx, dy] of [["se", -0.1, 0], ["se", 0, -0.2], ["nw", 0.05, 0.1], ["e", -0.1, 0], ["n", 0, 0.2], ["sw", 0.2, -0.1]] as const) {
    const r = dragCrop(start, h, dx, dy, 1, iw, ih);
    check(`aspect lock 1:1 holds on "${h}" drags`, near((r.w * iw) / (r.h * ih), 1, 1e-6) && inside(r), J(r));
  }
  const grow = dragCrop({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, "se", 0.9, 0.9, 1, 100, 100);
  check("aspect lock grows only as far as the image allows", inside(grow) && near(grow.w, grow.h) && near(grow.x, 0.4));
  check("garbage crops are clamped", inside(clampCrop({ x: 2, y: -1, w: NaN, h: 5 })));
}

// ---- colours
{
  const px = () => new Uint8ClampedArray([200, 100, 50, 255, 20, 20, 20, 128]);
  const same = px();
  adjustPixels(same, NO_ADJUST);
  check("no adjustment leaves pixels alone", J([...same]) === J([...px()]));
  const grey = px();
  adjustPixels(grey, { ...NO_ADJUST, saturation: -100 });
  check("saturation −100 makes it grey", grey[0] === grey[1] && grey[1] === grey[2]);
  const bright = px();
  adjustPixels(bright, { ...NO_ADJUST, brightness: 50 });
  check("brightness lifts every channel", bright[0] > 200 && bright[1] > 100 && bright[2] > 50);
  const warm = px();
  adjustPixels(warm, { ...NO_ADJUST, warmth: 60 });
  check("warmth: more red, less blue", warm[0] >= 200 && warm[2] < 50);
  const con = px();
  adjustPixels(con, { ...NO_ADJUST, contrast: 60 });
  check("contrast pushes away from mid-grey", con[0] > 200 && con[4] < 20);
  const fade = px();
  adjustPixels(fade, { ...NO_ADJUST, fade: 100 });
  check("fade lifts the blacks", fade[4] > 20);
  const a = px();
  adjustPixels(a, { brightness: 100, contrast: 100, saturation: 100, warmth: 100, fade: 100 });
  check("alpha is never touched; values stay 0–255", a[3] === 255 && a[7] === 128 && [...a].every((v) => v >= 0 && v <= 255));
  check("every filter preset has a label and in-range values", FILTERS.every((f) => f.label && Object.values(f.adjust).every((v) => v >= -100 && v <= 100)));
}

// ---- output size
{
  const s: EditState = { ...freshEdit(), crop: { x: 0, y: 0, w: 0.5, h: 0.5 } };
  check("output = the crop of the source", J(outputSize(1000, 800, s)) === J({ w: 500, h: 400, scale: 1 }));
  const big = outputSize(6000, 4000, freshEdit(), 2400);
  check("output is capped on the long edge", big.w === 2400 && big.h === 1600);
  check("a quarter turn swaps the output", outputSize(1000, 500, { ...freshEdit(), rot: 90 }).w === 500);
}

// ---- placement: the kept part stays where it was on the canvas
{
  const o = { x: 100, y: 100, w: 400, h: 200, rotation: 0 };
  const right = placeEdited(o, 800, 400, { ...freshEdit(), crop: { x: 0.5, y: 0, w: 0.5, h: 1 } });
  check("cropping to the right half keeps that half in place", J(right) === J({ x: 300, y: 100, w: 200, h: 200 }), J(right));
  const untouched = placeEdited(o, 800, 400, freshEdit());
  check("no crop: same box", J(untouched) === J({ x: 100, y: 100, w: 400, h: 200 }));
  const turnedBox = placeEdited(o, 800, 400, { ...freshEdit(), rot: 90 });
  check("a quarter turn pivots on the centre", J(turnedBox) === J({ x: 200, y: 0, w: 200, h: 400 }), J(turnedBox));
  // letterboxed image (box taller than the photo): placement uses the drawn area
  const lb = placeEdited({ x: 0, y: 0, w: 400, h: 400 }, 800, 400, { ...freshEdit(), crop: { x: 0, y: 0, w: 0.5, h: 1 } });
  check("a letterboxed image crops from what's drawn", J(lb) === J({ x: 0, y: 100, w: 200, h: 200 }), J(lb));
  // rotated object: the new centre turns with it
  const rot = placeEdited({ x: 0, y: 0, w: 200, h: 100, rotation: 90 }, 200, 100, { ...freshEdit(), crop: { x: 0.5, y: 0, w: 0.5, h: 1 } });
  check("a rotated image's kept half stays put", near(rot.x + rot.w / 2, 100) && near(rot.y + rot.h / 2, 100) && rot.w === 100 && rot.h === 100, J(rot));
}

// ---- wiring
{
  const vp = readFileSync(new URL("../src/ui/CanvasViewport.tsx", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../src/ui/EditorShell.tsx", import.meta.url), "utf8");
  const ig = readFileSync(new URL("../src/ui/design/ImageGroup.tsx", import.meta.url), "utf8");
  check("right-click an image → Edit Image…", vp.includes('label: "Edit Image…"') && vp.includes("openImageEditor(o.id)"));
  check("the panel is mounted on desktop and phone", (shell.match(/<ImageEditorHost \/>/g) ?? []).length === 2);
  check("the Design panel has an Edit image button", ig.includes("openImageEditor(o.id)"));
  const store = readFileSync(new URL("../src/imageedit/store.ts", import.meta.url), "utf8");
  check("Apply is one undo step and refuses a changed image", store.includes("commitObjects(next") && store.includes("cur.src !== openedSrc"));
}

// ---- colour overlay (Design panel → under Remove background)
{
  const ok = sanitizeOverlay({ color: "#FF0000", opacity: 140.4 });
  check("overlay: colour lower-cased, intensity clamped to 100", J(ok) === J({ color: "#ff0000", opacity: 100 }), J(ok));
  check("overlay: negative intensity → 0", sanitizeOverlay({ color: "#000000", opacity: -5 })?.opacity === 0);
  check("overlay: junk is dropped", sanitizeOverlay({ color: "red; x", opacity: 40 }) === null && sanitizeOverlay(null) === null && sanitizeOverlay({ color: "#000000", opacity: "a" }) === null);
  check("overlay: alpha-capable srcs are masked", imageMayHaveAlpha("data:image/png;base64,AA") && imageMayHaveAlpha("data:image/webp;base64,AA") && !imageMayHaveAlpha("data:image/jpeg;base64,AA") && !imageMayHaveAlpha("https://x/y.png"));
  const img = { id: "im1", kind: "image", x: 0, y: 0, w: 200, h: 100, rotation: 0, opacity: 100, naturalW: 200, naturalH: 100, name: "Photo", src: "data:image/jpeg;base64,/9j/AA", fill: "none", stroke: "none", strokeWidth: 0 } as unknown as VecObject;
  const plain = objectsToSVG([img]);
  const dark = objectsToSVG([{ ...img, overlay: { color: "#000000", opacity: 40 } } as VecObject]);
  check("export: no overlay → no extra rect", !plain.includes('fill-opacity="0.4"'));
  check("export: overlay rect drawn over the photo", dark.includes('fill="#000000"') && dark.includes('fill-opacity="0.4"'), dark.slice(0, 400));
  const png = objectsToSVG([{ ...img, src: "data:image/png;base64,iVBOR", overlay: { color: "#ffffff", opacity: 50 } } as VecObject]);
  check("export: a cut-out (png) overlay is masked to the subject", png.includes("mask-type:alpha") && png.includes("<mask"));
  const off = objectsToSVG([{ ...img, overlay: { color: "#000000", opacity: 0 } } as VecObject]);
  check("export: 0% intensity draws nothing", !off.includes("fill-opacity=\"0\""));
  const ig = readFileSync(new URL("../src/ui/design/ImageGroup.tsx", import.meta.url), "utf8");
  check("Design panel has overlay controls", ig.includes("<OverlayControls o={o} />") && ig.includes('label="Intensity"'));
  const doc = readFileSync(new URL("../src/store/doc.ts", import.meta.url), "utf8");
  check("loading a saved doc cleans the overlay", doc.includes("sanitizeOverlay("));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
