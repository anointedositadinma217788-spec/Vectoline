// Effects tools (rail ▸ Effects ▸ Blur/Shadow): blur model, composed
// blur+shadow filter defs, export, load normalization, and the shared
// apply helpers' undo behaviour.
// Run: node --import ./bench/loader.mjs bench/check-blur.ts
import { readFileSync } from "node:fs";
import { useDoc } from "../src/store/doc.ts";
import { sanitizeBlur, type VecObject } from "../src/canvas/types.ts";
import {
  blurFilterDefXml, collectObjectFilterDefs, objectFilterUrl, shadowFilterId, blurFilterId,
} from "../src/canvas/paint.ts";
import { boundsOf, objectsToSVG } from "../src/canvas/export.ts";
import { applyBlur, applyShadow, blurRadiusForClick, clearBlur, clearShadow, shadowForClick, EFFECT_DEFAULT_SHADOW } from "../src/canvas/effects.ts";
import { TOOL_GROUPS } from "../src/ui/toolGroups.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const st = () => useDoc.getState();
const rect = (id: string, extra: object = {}): VecObject =>
  ({ id, name: id, kind: "rect", x: 0, y: 0, w: 100, h: 80, rx: 0, rotation: 0, fill: "#3366ff", stroke: "none", strokeWidth: 0, opacity: 100, ...extra }) as VecObject;
const reset = (objects: VecObject[] = []) =>
  useDoc.setState({ objects, selection: [], past: [], future: [], pastPage: [], futurePage: [], gestureActive: false });
const SHADOW = { color: "#000000", dx: 0, dy: 6, blur: 10, opacity: 0.45 };

// ---- sanitizeBlur
check("valid radius passes (0.1 steps)", sanitizeBlur(12) === 12 && sanitizeBlur(12.26) === 12.3);
check("0/absent/garbage mean sharp (undefined)", sanitizeBlur(0) === undefined && sanitizeBlur(undefined) === undefined && sanitizeBlur("12") === undefined && sanitizeBlur(NaN) === undefined);
check("over-cap clamps to 100, negative drops", sanitizeBlur(9999) === 100 && sanitizeBlur(-4) === undefined);

// ---- filter defs: blur-only, shadow-only (historic), composed
{
  const blurOnly = blurFilterDefXml({ id: "a", blur: 12 });
  check("blur-only def: feGaussianBlur stdDeviation = radius/2", !!blurOnly && blurOnly.includes(`id="${blurFilterId("a")}"`) && blurOnly.includes('<feGaussianBlur stdDeviation="6"') && !blurOnly.includes("feDropShadow"));
  const both = blurFilterDefXml({ id: "a", blur: 12, shadow: SHADOW });
  check("blur+shadow: ONE filter chaining blur into feDropShadow", !!both && both.includes('result="b"') && both.includes('<feDropShadow in="b"') && (both.match(/<filter /g) ?? []).length === 1);
  check("shadow-only keeps the historic def/id (no blur prim)", collectObjectFilterDefs([{ id: "a", shadow: SHADOW }]).includes(`id="${shadowFilterId("a")}"`) && !collectObjectFilterDefs([{ id: "a", shadow: SHADOW }]).includes("feGaussianBlur"));
  check("garbage blur falls back to shadow-only / none", objectFilterUrl({ id: "a", blur: "x", shadow: SHADOW }) === `url(#${shadowFilterId("a")})` && objectFilterUrl({ id: "a", blur: 99999 }) === `url(#${blurFilterId("a")})` && objectFilterUrl({ id: "a" }) === undefined);
  check("duplicate ids emit one def", (collectObjectFilterDefs([{ id: "a", blur: 8 }, { id: "a", blur: 8 }]).match(/<filter /g) ?? []).length === 1);
}

// ---- export: def + filter attr present, halo padded in bounds
{
  const svg = objectsToSVG([rect("a", { blur: 20 })]);
  check("SVG export carries the blur def and filter attr", svg.includes(`id="${blurFilterId("a")}"`) && svg.includes(`filter="url(#${blurFilterId("a")})"`) && svg.includes("feGaussianBlur"));
  const plain = boundsOf([rect("a")]);
  const blurred = boundsOf([rect("a", { blur: 30 })]);
  check("bounds pad grows by the blur radius", Math.abs(blurred.x - plain.x) === 30 && Math.abs(blurred.w - plain.w) === 60);
  const both = objectsToSVG([rect("a", { blur: 10, shadow: SHADOW })]);
  check("SVG export composes blur+shadow into one filter attr", (both.match(/filter="url\(#/g) ?? []).length === 1 && both.includes("feGaussianBlur") && both.includes("feDropShadow"));
}

// ---- load normalization: .vl round-trip keeps valid blur, drops garbage
{
  reset();
  st().loadDoc({ w: 800, h: 600, name: "A4", presetId: "a4" }, [
    rect("ok", { blur: 18 }), rect("zero", { blur: 0 }), rect("junk", { blur: "soft" } as object), rect("huge", { blur: 5000 }),
  ] as VecObject[]);
  const byId = new Map(st().objects.map((o) => [o.id, o]));
  check("loadDoc sanitizes blur per object", byId.get("ok")?.blur === 18 && byId.get("zero")?.blur === undefined && byId.get("junk")?.blur === undefined && byId.get("huge")?.blur === 100);
}

// ---- apply helpers: one undo step per change, no dead steps, key omitted on clear
{
  reset([rect("a"), rect("b", { locked: true })]);
  const before = st().past.length;
  check("applyBlur sets the radius", applyBlur(["a"], 12) && st().objects[0].blur === 12 && st().past.length === before + 1);
  check("re-applying the same radius is a no-op (no dead undo)", !applyBlur(["a"], 12) && st().past.length === before + 1);
  check("locked objects are never touched", !applyBlur(["b"], 12) && st().objects[1].blur === undefined);
  check("applyBlur(…, 0) clears and omits the key", applyBlur(["a"], 0) && !("blur" in st().objects[0]) && st().past.length === before + 2);
  check("clearBlur on a sharp object is a no-op", !clearBlur(["a"]) && st().past.length === before + 2);
  st().undo();
  check("undo restores the blur exactly", st().objects[0].blur === 12);
}
{
  reset([rect("a")]);
  check("applyShadow/clearShadow round-trip", applyShadow(["a"], { ...SHADOW, dx: 4 }) && st().objects[0].shadow?.dx === 4 && clearShadow(["a"]) && !("shadow" in st().objects[0]));
  check("garbage shadow clears instead of storing", applyShadow(["a"], SHADOW) && applyShadow(["a"], { color: "nope" }) && st().objects[0].shadow === undefined);
}

// ---- click-path defaults: garbage toolOpts can never no-op a click
{
  check("blurRadiusForClick: garbage falls back to the default 12", blurRadiusForClick({ blurRadius: undefined }) === 12 && blurRadiusForClick({ blurRadius: NaN }) === 12 && blurRadiusForClick({ blurRadius: "9" }) === 12 && blurRadiusForClick({ blurRadius: -5 }) === 12 && blurRadiusForClick({}) === 12);
  check("blurRadiusForClick: explicit 0 stays 0 (remove), valid/clamped pass through", blurRadiusForClick({ blurRadius: 0 }) === 0 && blurRadiusForClick({ blurRadius: 20 }) === 20 && blurRadiusForClick({ blurRadius: 9999 }) === 100);
  const sh0 = shadowForClick({});
  check("shadowForClick: empty opts give the documented defaults", sh0.dx === EFFECT_DEFAULT_SHADOW.dx && sh0.dy === EFFECT_DEFAULT_SHADOW.dy && sh0.blur === EFFECT_DEFAULT_SHADOW.blur && sh0.opacity === 0.45 && sh0.color === EFFECT_DEFAULT_SHADOW.color);
  const sh1 = shadowForClick({ shadowDx: 8, shadowDy: NaN, shadowBlur: "x", shadowOpacity: 200 });
  check("shadowForClick: per-field fallback keeps the good fields, clamps the rest", sh1.dx === 8 && sh1.dy === EFFECT_DEFAULT_SHADOW.dy && sh1.blur === EFFECT_DEFAULT_SHADOW.blur && sh1.opacity === 1);
}

// ---- wiring guard: the on-canvas control must shield its drags from the
// canvas gesture layer (the ZoomPill/HistoryPill pattern). Without data-ui +
// stopPropagation, pointerdown bubbles to .vl-canvas: releaseFieldFocus
// blurs the slider mid-drag and the touch layer steals the gesture — the
// "stiff slider" bug (2026-12-15).
{
  const src = readFileSync(new URL("../src/ui/EffectsControl.tsx", import.meta.url), "utf8");
  check("EffectsControl roots carry data-ui (touch layer skips them)", (src.match(/data-ui=""/g) ?? []).length >= 2);
  check("EffectsControl roots stop pointerdown (canvas must not gesture under them)", (src.match(/onPointerDown=\{\(e\) => e\.stopPropagation\(\)\}/g) ?? []).length >= 2);
  check("blur slider uses the shared MAX_BLUR (100) top stop", src.includes("max={MAX_BLUR}") && src.includes("rangeFill(shown, 0, MAX_BLUR)"));
}

// ---- toolbar catalogue: Effects group with Blur + Shadow sub-tools
{
  const fx = TOOL_GROUPS.find((g) => g.id === "effects");
  check("rail has an Effects group with Blur first", !!fx && fx.label === "Effects" && fx.tools[0].id === "blur" && fx.tools.some((t) => t.id === "shadow"));
  const ids = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.id));
  check("tool ids stay unique", new Set(ids).size === ids.length);
  const images = TOOL_GROUPS.find((g) => g.id === "images");
  const stock = images?.tools.find((t) => t.id === "photos");
  check("one Images tool merges Import + Stock (no separate import group)",
    !!images && images.tools.map((t) => t.id).join() === "image,photos" &&
    !!stock && "panel" in stock && stock.panel === "photos" &&
    !TOOL_GROUPS.some((g) => g.id === "import"));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
