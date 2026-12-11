// UI contract for the Prismatic Studio redesign: logic code finds UI by class
// name / data attribute (closest, querySelector, classList). A restyle that
// renames or drops one of these silently breaks gestures, menus or the
// glide layer — so every queried hook must still be RENDERED by some
// component, and every class that logic toggles must still be STYLED.
// Run: node --import ./bench/loader.mjs bench/check-ui-contract.ts
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../src", import.meta.url));
let fails = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
};

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = await walk(ROOT);
const read = async (exts: string[]) =>
  (await Promise.all(files.filter((f) => exts.some((x) => f.endsWith(x))).map((f) => readFile(f, "utf8")))).join("\n");
const tsx = await read([".tsx"]);
const ts = await read([".ts", ".tsx"]);
const css = await read([".css"]);

/** class rendered via className (static string or template) */
const renderedClass = (c: string) => new RegExp(`className=\\{?[\`"'][^\`"']*(?<![\\w-])${c}(?![\\w-])`).test(tsx) || new RegExp(`className=\\{[^}]*["'\`][^"'\`]*(?<![\\w-])${c}(?![\\w-])`).test(tsx);
const renderedAttr = (a: string) => new RegExp(`(?<![\\w-])${a}(=|\\s|\\}|>)`).test(tsx) || ts.includes(`setAttribute("${a}"`);
const styled = (c: string) => new RegExp(`\\.${c}(?![\\w-])`).test(css);
const queried = (needle: string) => ts.includes(needle);

check("detector self-test: a missing class / attribute is caught", !renderedClass("vl-no-such-class") && !renderedAttr("data-no-such") && !styled("vl-no-such-class"));

// ---- queried by logic → must still be rendered
const QUERIED_CLASSES: [cls: string, query: string][] = [
  ["vl-canvas", `closest(".vl-canvas"`],
  ["vl-selbox", `querySelector(".vl-selbox"`],
  ["vl-span-bar", ".vl-span-bar, .vl-fp-pop"],
  ["vl-fp-pop", ".vl-span-bar, .vl-fp-pop"],
  ["vl-fp-sheet", ".vl-fp-sheet, [data-ui]"],
  ["vl-touch-acts", ".vl-touch-acts, .vl-phone-ctx"],
  ["vl-phone-ctx", ".vl-touch-acts, .vl-phone-ctx"],
  ["vl-sheet-root", `closest(".vl-sheet-root:not(.open)"`],
  ["vl-slot", `closest(".vl-slot.open"`],
  ["vl-flyout", `classList.contains("vl-flyout"`],
  ["vl-confirm", `".vl-confirm, .vl-export, .vl-ctx, .vl-menu"`],
  ["vl-export", `".vl-confirm, .vl-export, .vl-ctx, .vl-menu"`],
  ["vl-ctx", `".vl-confirm, .vl-export, .vl-ctx, .vl-menu"`],
  ["vl-menu", `".vl-confirm, .vl-export, .vl-ctx, .vl-menu"`],
  ["jm-model-menu", `.jm-model-menu')`],
];
for (const [cls, q] of QUERIED_CLASSES) {
  check(`.${cls}: still queried by logic`, queried(q));
  check(`.${cls}: still rendered by a component`, renderedClass(cls));
}

const QUERIED_ATTRS: [attr: string, query: string][] = [
  ["data-ui", "[data-ui]"],
  ["data-mv", `"[data-mv]"`],
  ["data-mv-sel", `"[data-mv-sel]"`],
  ["data-oid", `"[data-oid]"`],
  ["data-glide-ghosts", `"[data-glide-ghosts]"`],
  ["data-font", `closest("[data-font]"`],
];
for (const [attr, q] of QUERIED_ATTRS) {
  check(`[${attr}]: still queried by logic`, queried(q));
  check(`[${attr}]: still rendered by a component`, renderedAttr(attr));
}
check("#vl-fp-opt-N: font options keep their ids", tsx.includes("vl-fp-opt-") && queried("#vl-fp-opt-"));

// ---- toggled by logic → must still be styled (else the feedback vanishes)
const TOGGLED: [cls: string, query: string][] = [
  ["vl-flash", `classList.add("vl-flash"`],
  ["vl-moving", `classList.add("vl-moving"`],
  ["vl-lift", `classList.add("vl-lift"`],
  ["vl-dock-resizing", `classList.add("vl-dock-resizing"`],
];
for (const [cls, q] of TOGGLED) {
  check(`.${cls}: still toggled by logic`, queried(q));
  check(`.${cls}: still styled`, styled(cls));
}

// ---- Prismatic Studio foundations
const prism = await readFile(join(ROOT, "ui/brand/prism.css"), "utf8");
const app = await readFile(join(ROOT, "App.tsx"), "utf8");
const skin = await readFile(join(ROOT, "ui/skin.css"), "utf8");
check("prism.css loads before every other app sheet", app.indexOf('"./ui/brand/prism.css"') > -1 && app.indexOf('"./ui/brand/prism.css"') < app.indexOf('"./ui/settings/settings.css"'));
check("skin.css loads after every component sheet, prismlab.css last", app.lastIndexOf('import "./ui/') === app.indexOf('import "./ui/brand/prismlab.css"') && app.indexOf('import "./ui/skin.css"') > app.indexOf('import "./ui/phone/phone.css"'));
for (const t of ["--vl-violet: #7955e7", "--vl-ink: #19191b", "--vl-porcelain: #f5f4f1", "--vl-focus: #4c2dbb", "--vl-radius-composer: 18px", "--vl-duration: 220ms"]) {
  check(`token ${t}`, prism.includes(t));
}
check("spectrum runs violet → jade at 115deg", /--vl-spectrum: linear-gradient\(115deg, var\(--vl-violet\), var\(--vl-orchid\), var\(--vl-coral\), var\(--vl-orange\), var\(--vl-yellow\), var\(--vl-jade\)\)/.test(prism));
check("Prism Glass has a solid fallback before @supports blur", prism.indexOf(".vl-prism-glass {") < prism.indexOf("@supports ((backdrop-filter"));
check("reduced motion stops the busy spectrum", /prefers-reduced-motion[\s\S]*vl-prism-edge\[aria-busy="true"\] \{ animation: none/.test(prism));
check("reduced transparency drops the blur", /prefers-reduced-transparency[\s\S]*backdrop-filter: none/.test(prism));
check("light theme accent is violet (teal is no longer the accent)", /:root\[data-theme="light"\] \{[\s\S]*?--accent: #7955e7;[\s\S]*?--cyan: var\(--accent\);/.test(skin));
check("no teal accent left in the theme tokens", !/--cyan:\s*#(3cc8e8|0b7fa6|00f0ff)/.test(skin));
check("brand focus ring", skin.includes(":focus-visible { outline: 2px solid var(--vl-focus); outline-offset: 2px; }"));

const sel = await readFile(join(ROOT, "canvas/selColor.ts"), "utf8");
check("canvas selection is brand violet", sel.includes('export const SEL = "#7955e7"'));

// ---- round 2: workspace chrome + liquid glass
const hist = await readFile(join(ROOT, "ui/HistoryPill.tsx"), "utf8");
const zoom = await readFile(join(ROOT, "ui/ZoomPill.tsx"), "utf8");
const liquid = await readFile(join(ROOT, "ui/brand/liquid.tsx"), "utf8");
const cv = await readFile(join(ROOT, "ui/CanvasViewport.tsx"), "utf8");
check("history pill is canvas UI (data-ui + stops pointerdown)", hist.includes(`data-ui=""`) && hist.includes("onPointerDown={(e) => e.stopPropagation()}"));
check("history pill respects a live gesture", hist.includes("gestureActive"));
check("history + zoom pills mounted in the canvas", cv.includes("<ZoomPill />") && cv.includes("<HistoryPill />"));
check("zoom pill shows on every screen", !zoom.includes("if (!vp.coarse) return null"));
check("liquid glass: no animation loop, no re-render per keystroke", !/requestAnimationFrame|useState/.test(liquid));
check("rail flyouts never get a backdrop blur", !/@supports[^{]*\{\s*\.vl-flyout/.test(skin));
check("canvas pills are clear Prism Glass", hist.includes("vl-history-pill prism-glass") && zoom.includes("vl-zoom-pill prism-glass"));
check("Liquid Glass edge is a masked pseudo-element (glass stays see-through)", /\.vl-liquid-glass::before \{[\s\S]*?mask-composite: exclude;/.test(prism));
check("reduced transparency drops liquid pools", /prefers-reduced-transparency[\s\S]*\.vl-liquid \{ display: none; \}/.test(prism));
check("Jimoo composer flows only while busy", cv.length > 0 && (await readFile(join(ROOT, "ui/jimoo/Composer.tsx"), "utf8")).includes("aria-busy={pending || undefined}"));

// the canvas row must not grow to fit its content: a tall tool capsule once
// pushed the colour + status bars off-screen at 100% browser zoom
{
  const last = skin.lastIndexOf('.vl-shell {\n  /* minmax(0, 1fr)');
  const block = skin.slice(last, skin.indexOf("}", last + 40));
  check("workspace canvas row is minmax(0, 1fr) (bottom bars stay on screen)", last > 0 && /grid-template-rows: 60px 52px minmax\(0, 1fr\) 50px 28px;/.test(block));
  check("safe-area variant also uses minmax(0, 1fr)", skin.includes("calc(60px + env(safe-area-inset-top)) 52px minmax(0, 1fr) 50px"));
  check("rail tightens on short windows", /@media \(max-height: 700px\)[\s\S]*?\.vl-rail > \.vl-slot > \.vl-tool \{ width: 40px; height: 38px;/.test(await readFile(join(ROOT, "ui/brand/prismlab.css"), "utf8")));
}

// ---- Prism Lab 2.0 (editor handoff v2.0)
{
  const lab = await readFile(join(ROOT, "ui/brand/prismlab.css"), "utf8");
  const icons = await readFile(join(ROOT, "ui/toolIcons.tsx"), "utf8");
  const toolIds = [...(await readFile(join(ROOT, "ui/toolGroups.ts"), "utf8")).matchAll(/\{ id: "(\w+)"/g)].map((m) => m[1]);
  check("every rail tool has its own Vector Objects icon", toolIds.length > 15 && toolIds.every((id) => new RegExp(`\\n  ${id}: \\w+Icon,`).test(icons)));
  check("tool icons are original SVG, not lucide", !icons.includes("lucide-react"));
  const iconNames = [...icons.matchAll(/\n  \w+: (\w+Icon),/g)].map((m) => m[1]);
  check("tool icons are distinct", new Set(iconNames).size === iconNames.length);
  check("Focus iris is prismatic (six spectrum wedges)", /const IRIS = SPECTRUM\.map/.test(icons) && /SPECTRUM = \[V, O, C, R, Y, J\]/.test(icons));
  check("light tokens: workspace #e4e3df, panel #faf9f7, ink #222226", /:root\[data-theme="light"\] \{[\s\S]*?--pl-workspace: #e4e3df;[\s\S]*?--pl-panel: #faf9f7;[\s\S]*?--pl-ink: #222226;/.test(lab));
  check("dark tokens: workspace #151519, surface #202024, raised #303037", /--pl-workspace: #151519;[\s\S]*?--pl-surface: #202024;[\s\S]*?--pl-raised: #303037;/.test(lab));
  check("graphite rail in both themes", /:root:not\(\[data-vp="phone"\]\) \.vl-rail \{[\s\S]*?var\(--pl-rail\)/.test(lab) && /--pl-rail: rgb\(37 37 45/.test(lab));
  check("Prism Glass: solid fallback before blur", lab.indexOf(".prism-glass {") < lab.indexOf("@supports ((backdrop-filter"));
  check("Prism Glass: reduced transparency drops the blur", /prefers-reduced-transparency[\s\S]*?\.prism-glass \{ background: var\(--glass-solid\); -webkit-backdrop-filter: none; backdrop-filter: none; \}/.test(lab));
  check("rail flyouts never get a backdrop blur (Prism Lab)", !/\.vl-flyout[^{}]*\{[^}]*backdrop-filter:\s*blur/.test(lab));
  check("halo levels 10 / 18 / 24 %", /--halo-hover:[^;]*\/ 10%/.test(lab) && /--halo-selected:[^;]*\/ 18%/.test(lab) && /--halo-ai:[^;]*\/ 24%/.test(lab));
  const bot = await readFile(join(ROOT, "ui/jimoo/jimoo.css"), "utf8");
  check("Jimoo: Porcelain + Obsidian materials follow the theme", /\.jm-bot \{[\s\S]*?--bot-shell-a: #ffffff;/.test(bot) && /:root\[data-theme="dark"\] \.jm-bot \{[\s\S]*?--bot-shell-a: #4b4b55;/.test(bot));
  check("Jimoo: no looping glow at idle", !/^\.jm-bot-(halo|body|bulb-glow|floor|eyes|pupils) \{[^}]*animation:/m.test(bot));
  check("no cyan left in the mascot", !/#(14e6f8|1fe6f8|7ff6ff|34dcef|05cde2)/i.test(bot + (await readFile(join(ROOT, "ui/jimoo/JimooCore.tsx"), "utf8"))));
}

// ---- Prism Lab atoms: every control speaks the same language
{
  const lab = await readFile(join(ROOT, "ui/brand/prismlab.css"), "utf8");
  const uiTsx = files.filter((f) => f.endsWith(".tsx") && !f.endsWith("PrismColor.tsx") && !f.endsWith("PrismSelect.tsx"));
  const src = (await Promise.all(uiTsx.map((f) => readFile(f, "utf8")))).join("\n");
  check("no native colour inputs (the OS dialog can't be styled)", !/<input[^>]*type="color"/s.test(src));
  check("no native <select> (its open list can't be styled)", !/<select\b/.test(src));
  check("colour picker keeps the native event contract", /onChange\(\{ target: \{ value: v \} \}\)/.test(await readFile(join(ROOT, "ui/PrismColor.tsx"), "utf8")));
  check("colour picker + dropdown are canvas UI (data-ui)", (await readFile(join(ROOT, "ui/PrismColor.tsx"), "utf8")).includes("data-ui=\"\"") && (await readFile(join(ROOT, "ui/PrismSelect.tsx"), "utf8")).includes("data-ui=\"\""));
  check("primary actions + the AI cut-out share the Prism Edge", /\.vl-btn\.primary,\n\.ds-bg-btn,\n\.jm-btn\.primary \{[\s\S]*?var\(--spectrum\) border-box/.test(lab));
  check("sliders fill with the spectrum up to --fill", /::-webkit-slider-runnable-track \{[\s\S]*?var\(--fill, 0%\)[\s\S]*?var\(--vl-spectrum-x\)/.test(lab));
  check("every range input sets its fill", (src.match(/type="range"/g) ?? []).length === (src.match(/style=\{rangeFill\(/g) ?? []).length);
  check("popovers + dialogs fall back to solid without transparency", /prefers-reduced-transparency[\s\S]*?\.ps-pop, \.pc-pop \{ background: var\(--glass-solid\)/.test(lab));
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
if (fails) process.exit(1);
