// Template kit + the engine pieces it added (tasks/plan-2026-11-05-templates.md):
// fading/radial gradients, column-box text alignment, photo cover-crop,
// grouped pills, scrim direction, font-first builds and Unsplash pings.
// Run: node --import ./bench/loader.mjs bench/check-template-kit.ts
import { readFile } from "node:fs/promises";
import { isGradient, sanitizeGradient, type ImageObj, type RectObj, type TextObj } from "../src/canvas/types.ts";
import { gradientDefXml } from "../src/canvas/paint.ts";
import { kit, PHOTOS, PALETTES, PAIRS } from "../src/canvas/templates/kit/index.ts";
import { fontDef, syncTextBox } from "../src/canvas/text.ts";
import { contrastRatio } from "../src/ai/critic.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

// ---- gradients: stop opacity + radial
{
  const fade = { angle: 180, stops: [{ offset: 0, color: "#000000", opacity: 0 }, { offset: 1, color: "#000000", opacity: 0.8 }] };
  check("fading gradient is valid", isGradient(fade));
  check("bad stop opacity rejected", !isGradient({ stops: [{ offset: 0, color: "#000000", opacity: 2 }, { offset: 1, color: "#ffffff" }] }));
  check("radial type accepted, junk type rejected", isGradient({ type: "radial", stops: [[0, "#ffffff"], [1, "#000000"]] }) && !isGradient({ type: "conic", stops: [[0, "#ffffff"], [1, "#000000"]] }));
  const s = sanitizeGradient({ type: "radial", stops: [{ offset: 0, color: "#FF0000", opacity: 0.5 }, [1, "#00ff00"]] });
  check("sanitize keeps opacity + radial", !!s && s.type === "radial" && s.stops[0].opacity === 0.5 && s.stops[0].color === "#ff0000");
  const xml = gradientDefXml("g1", fade);
  check("stop-opacity exported", xml.includes('stop-opacity="0"') && xml.includes('stop-opacity="0.8"') && xml.startsWith("<linearGradient"));
  check("opaque stops add no attribute", !gradientDefXml("g2", { stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#ffffff", opacity: 1 }] }).includes("stop-opacity"));
  check("radial exported", gradientDefXml("g3", { type: "radial", stops: [{ offset: 0, color: "#ffffff" }, { offset: 1, color: "#ffffff", opacity: 0 }] }).startsWith("<radialGradient"));
}

// ---- tokens
{
  const fonts = Object.values(PAIRS).flatMap((p) => [p.display, p.body]);
  check("every pair font exists", fonts.every((f) => !!fontDef(f)), fonts.filter((f) => !fontDef(f)).join(","));
  const weak = Object.values(PALETTES).filter((p) => (contrastRatio(p.ink, p.bg) ?? 0) < 7 || (contrastRatio(p.muted, p.bg) ?? 0) < 4.5 || (contrastRatio(p.onAccent, p.accent) ?? 0) < 3);
  check("palettes: ink ≥7, muted ≥4.5, onAccent ≥3", weak.length === 0, weak.map((p) => p.id).join(","));
  check("photo catalog: unique keys + Unsplash CDN", new Set(PHOTOS.map((p) => p.key)).size === PHOTOS.length && PHOTOS.every((p) => p.full.startsWith("https://images.unsplash.com/")));
}

// ---- kit geometry
{
  const k = kit(1000, 800, "cream", "editorial");
  const t = k.text("A centred headline that wraps onto lines", 100, 50, { size: 60, font: "Inter", color: "#111111", width: 500, align: "center" }) as TextObj & { align?: string };
  check("centred wrapped text: box = column", t.x === -400 && t.w === 500 && t.align === "center" && t.wrapW === 500);
  const re = syncTextBox(t);
  check("re-measure keeps the column (no sideways jump)", re.w === 500);
  const l = k.text("Left", 100, 300, { size: 40, font: "Inter", color: "#111111" }) as TextObj & { align?: string };
  check("left text: no align prop", l.align === undefined && l.x === -400);
  const c = k.text("Mid", 500, 400, { size: 40, font: "Inter", color: "#111111", align: "center" });
  check("unwrapped centre anchors on x", Math.abs(c.x + c.w / 2 - 0) <= 1);
  check("below() stacks under a block", k.below(t, 10) === 50 + t.h + 10);

  const pill = k.pill("Book now", 500, 600, { size: 24, anchor: "center" });
  check("pill: box + label grouped", !!pill.box.groupId && pill.box.groupId === pill.label.groupId);
  check("pill: label centred in box", pill.label.x === pill.box.x && pill.label.w === pill.box.w);

  const before = k.objs.length;
  const frame = k.photo(PHOTOS[0].key, 100, 100, 300, 200, { shape: "round" }) as RectObj;
  const img = k.objs[before + 1] as ImageObj;
  check("photo: frame then clipped image", k.objs.length === before + 2 && img.kind === "image" && img.clip?.frameId === frame.id);
  check("photo: image covers the frame", img.x <= frame.x && img.y <= frame.y && img.x + img.w >= frame.x + frame.w && img.y + img.h >= frame.y + frame.h);
  check("photo: aspect kept", Math.abs(img.w / img.h - PHOTOS[0].w / PHOTOS[0].h) < 0.02);
  check("photo: credit + placeholder colour", img.asset?.provider === "unsplash" && frame.fill === PHOTOS[0].color);

  const sc = k.scrim(0, 0, 1000, 400, "#000000", "bottom");
  const g = sc.fill as { angle: number; stops: { opacity?: number }[] };
  // angle 180 runs top → bottom, so the last (most opaque) stop sits at the bottom
  check("scrim from bottom: solid end at the bottom", g.angle === 180 && (g.stops.at(-1)!.opacity ?? 1) > (g.stops[0].opacity ?? 1));
}

// ---- kit v2 helpers (Jimoo 3 Phase 0)
{
  const { ICONS, scalePath, setKitIdSource } = await import("../src/canvas/templates/kit/index.ts");
  const k = kit(1000, 1000, "cream", "editorial");
  const before = k.objs.length;
  const m = k.measure("Measure me please", { size: 40, font: "Inter", color: "#000000", width: 300 });
  check("measure() adds nothing", k.objs.length === before && m.h > 0 && m.lines >= 1);
  const a = k.text("Title", 100, 100, { size: 40, font: "Inter", color: "#000000" });
  const b = k.text("Sub", 100, k.below(a, 10), { size: 20, font: "Inter", color: "#000000" });
  const card = k.panel([a, b], 20);
  check("panel() sits behind its content", k.objs.indexOf(card) === k.objs.indexOf(a) - 1);
  check("panel() wraps content + pad", k.left(card) === 80 && k.top(card) === 80 && card.h === Math.round(k.below(b) - 100 + 40));
  k.centerY([a, b], 500, 900);
  const bb = k.bounds([a, b]);
  check("centerY() centres the block", Math.abs(bb.y + bb.h / 2 - 700) <= 1);
  k.pinBottom([a, b], 950);
  check("pinBottom() pins the block", Math.abs(k.bounds([a, b]).y + k.bounds([a, b]).h - 950) <= 1);
  const pathOk = (d: string) => /^\s*M/.test(d) && !/[^MLCZ\s,0-9eE+.-]/.test(d);
  check("every icon is engine-safe path data", Object.values(ICONS).every(pathOk));
  const ic = k.icon("check", 10, 10, 48, "#111111");
  check("icon scales to its size (stroke, round caps)", pathOk(ic.d) && ic.w === 48 && ic.fill === "transparent" && ic.strokeCap === "round");
  check("filled icons have no stroke", k.icon("play", 0, 0, 24, "#111111").stroke === "none");
  check("scalePath scales x and y separately", scalePath("M1 2 L3 4", 2, 10) === "M2 20 L6 40");
  const st = k.stars(0, 0, 20, "#f2a900", { rating: 3 });
  check("stars(): 5, three filled", st.length === 5 && st[2].fill === "#f2a900" && st[3].fill !== "#f2a900");
  const n0 = k.objs.length;
  const ch = k.chips(["one", "two", "three", "four", "five", "six"], 0, 0, 200, { size: 20 });
  check("chips() wrap inside maxW", ch.w <= 200 && ch.h > 40 && k.objs.length === n0 + 12);
  const bc = k.barcode(0, 0, 200, 50, "#000000");
  check("barcode() stays in its box", pathOk(bc.d) && bc.w === 200);
  const s = k.sticker(500, 500, 80, "NEW", { size: 24 });
  const label = k.objs[k.objs.indexOf(s) + 1];
  check("sticker(): upright disc, tilted grouped label", s.rotation === 0 && label.rotation !== 0 && label.groupId === s.groupId);
  const rt = k.roundTop(0, 0, 100, 40, 12, "#000000");
  check("roundTop() is a closed path", pathOk(rt.d) && rt.d.endsWith("Z"));
  // deterministic ids for program runs
  let n = 0;
  setKitIdSource(() => `p_${n++}`);
  const ids = kit(500, 500).text("x", 0, 0, { size: 20, font: "Inter", color: "#000000" }).id;
  setKitIdSource(null);
  check("id source is swappable + restorable", ids === "p_0" && kit(500, 500).rect(0, 0, 1, 1, "#000000").id !== "p_1");
}

// ---- generated kit reference (the API Jimoo is given) stays in sync + valid
{
  const { execFileSync } = await import("node:child_process");
  let fresh = true;
  try {
    execFileSync(process.execPath, ["scripts/build-kit-api.mjs", "--check"], { stdio: "pipe" });
  } catch {
    fresh = false;
  }
  check("server/design/kit-api.d.ts + kit-catalog.txt are up to date", fresh, "run: node scripts/build-kit-api.mjs");
  const ts = (await import("typescript")).default;
  const prog = ts.createProgram(["server/design/kit-api.d.ts"], { noEmit: true, strict: true, lib: ["lib.es2022.d.ts"], types: [] });
  check("kit-api.d.ts type-checks", ts.getPreEmitDiagnostics(prog).length === 0);
}

// ---- prepare: font-first build + photo pings
{
  const calls: string[] = [];
  (globalThis as { fetch: unknown }).fetch = async (u: string) => {
    calls.push(String(u));
    return new Response("{}");
  };
  const { buildTemplate, trackTemplatePhotos } = await import("../src/canvas/templates/prepare.ts");
  const { TEMPLATES } = await import("../src/canvas/templates/index.ts");
  const flyer = TEMPLATES.find((t) => t.id === "flyer")!;
  const b = await buildTemplate(flyer);
  check("buildTemplate returns objects + preset", !!b && b.objects.length > 0 && b.preset.id === flyer.presetId);
  const img = b!.objects.find((o) => o.kind === "image") as ImageObj;
  trackTemplatePhotos([...b!.objects, { ...img, id: "dup" }]);
  check("photo use pinged once per photo", calls.filter((c) => c.includes("/use")).length === 1, calls.join(" "));
}

// ---- wiring
{
  const prev = await readFile(new URL("../src/ui/TemplatePreview.tsx", import.meta.url), "utf8");
  const bar = await readFile(new URL("../src/ui/TopBar.tsx", import.meta.url), "utf8");
  const thumbs = await readFile(new URL("../src/ui/home/thumbs.ts", import.meta.url), "utf8");
  check("Use template: fonts first + photo pings", prev.includes("buildTemplate(") && prev.includes("trackTemplatePhotos("));
  check("File › template: fonts first + photo pings", bar.includes("buildTemplate(") && bar.includes("trackTemplatePhotos("));
  check("thumbnails embed fonts + inline photos", thumbs.includes("embedFonts(") && thumbs.includes("inlineRemoteImages("));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
