// Phase 3 checks: token contract + every layout compiles, fits, and scores.
// Run: node --import ./bench/loader.mjs bench/check-compose.ts [--render]
import { PALETTES, TYPE_PAIRS } from "../src/layout/tokens.ts";
import { variantsOf } from "../src/layout/variants.ts";
import { compileCompose, readComposition, markPathD, LAYOUTS, type ComposeSpec } from "../src/layout/compose.ts";
import { contrastRatio, scoreDesign } from "../src/ai/critic.ts";
import { presetById } from "../src/canvas/templates/index.ts";
import { renderPng } from "./render.ts";

let failed = 0;
const check = (name: string, ok: boolean, extra = "") => {
  if (!ok) console.log(`FAIL  ${name}  ${extra}`);
  if (!ok) failed++;
};

for (const [name, p] of Object.entries(PALETTES)) {
  check(`${name}: ink/ground >= 4.5`, (contrastRatio(p.ink, p.ground) ?? 0) >= 4.5, String(contrastRatio(p.ink, p.ground)));
  check(`${name}: ink/surface >= 4.5`, (contrastRatio(p.ink, p.surface) ?? 0) >= 4.5, String(contrastRatio(p.ink, p.surface)));
  check(`${name}: accentInk/accent >= 4.5`, (contrastRatio(p.accentInk, p.accent) ?? 0) >= 4.5, String(contrastRatio(p.accentInk, p.accent)?.toFixed(2)));
  check(`${name}: muted/ground >= 3`, (contrastRatio(p.muted, p.ground) ?? 0) >= 3, String(contrastRatio(p.muted, p.ground)?.toFixed(2)));
}

const spec: ComposeSpec = {
  kicker: "24/7 emergency service",
  title: "No leak too small",
  accent: "leak",
  subtitle: "Licensed plumbers at your door in under an hour",
  items: ["Licensed & insured", "Fixed upfront prices", "Same-day repairs"],
  cta: "Call (312) 555-0199",
  contact: "trueflow.co · 18 Main St",
  badge: "20% off",
  art: "shape",
};
const brief = 'Make a flyer for TrueFlow Plumbing: "No leak too small". 24/7 emergency service. Call (312) 555-0199';
const render = process.argv.includes("--render");
const rows: string[] = [];
for (const presetId of ["flyer", "sq", "fbcover", "bizcard", "logo"]) {
  const pg = presetById(presetId)!;
  for (const layout of LAYOUTS) {
    const objs = compileCompose({ ...spec, title: presetId === "bizcard" ? "Priya Nair" : presetId === "logo" ? "TrueFlow" : spec.title, layout, palette: "steel-blue", type: "impact" }, { ...pg, presetId });
    const r = scoreDesign(objs, pg, { brief });
    const offPage = r.issues.filter((i) => i.type === "off-page" || i.type === "overlap");
    check(`${presetId}/${layout}: compiles`, objs.length >= 3, String(objs.length));
    check(`${presetId}/${layout}: no off-page/overlap`, offPage.length === 0, offPage.map((i) => i.note).join("; "));
    rows.push(`${presetId.padEnd(8)} ${layout.padEnd(8)} critic ${String(r.score).padStart(3)}  objs ${String(objs.length).padStart(2)}  ${r.issues.slice(0, 2).map((i) => i.note).join(" | ")}`);
    if (render && (presetId === "flyer" || presetId === "sq")) await renderPng(objs, pg, `bench/renders/compose-${presetId}-${layout}.png`, 700);
  }
}

// ---- 2026 upgrade (tasks/plan-design-2026.md)
{
  const pg = presetById("flyer")!;
  const page = { ...pg, presetId: "flyer" };
  // every palette and type pairing has a variant partner (no "undefined palette")
  for (const name of Object.keys(PALETTES)) {
    const labels = variantsOf({ title: "Hello", palette: name, type: "grotesk" }, page).map((v) => v.label);
    check(`${name}: has a variant partner`, labels.every((l) => !/undefined/.test(l)), labels.join(" / "));
  }
  for (const name of Object.keys(TYPE_PAIRS)) {
    const labels = variantsOf({ title: "Hello", palette: "ink-paper", type: name }, page).map((v) => v.label);
    check(`type ${name}: has a variant partner`, labels.every((l) => !/undefined/.test(l)), labels.join(" / "));
  }
  // Bézier marks: closed, finite, inside their own box
  const logo = presetById("logo")!;
  for (const mark of ["arch", "leaf", "spark", "drop"] as const) {
    const objs = compileCompose({ title: "Kite Coffee", layout: "mark", palette: "matcha-sage", type: "serif-grotesk", mark }, { ...logo, presetId: "logo" });
    const m = objs.find((o) => o.name === "compose:mark") as { kind: string; d?: string; w: number; h: number } | undefined;
    const nums = (m?.d ?? "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    check(`mark ${mark}: is a closed path`, m?.kind === "path" && /^M /.test(m.d ?? "") && /Z$/.test(m.d ?? ""), m?.d?.slice(0, 40));
    check(`mark ${mark}: stays inside its box`, nums.length > 4 && nums.every((v) => Number.isFinite(v) && v >= -0.5 && v <= Math.max(m!.w, m!.h) + 0.5), String(nums.slice(0, 6)));
    const r = scoreDesign(objs, logo, {});
    check(`mark ${mark}: no off-page/overlap`, !r.issues.some((i) => i.type === "off-page" || i.type === "overlap"));
  }
  check("markPathD arch starts at the bottom-left corner", markPathD("arch", 100).startsWith("M 0 100 L 0 50 C"));
  // type anatomy: tracked caps kickers, tightened display titles
  const objs = compileCompose({ ...spec, layout: "band", palette: "cloud-dancer", type: "serif-grotesk" }, page);
  const kicker = objs.find((o) => o.name === "compose:kicker") as { letterSpacing?: number } | undefined;
  const title = objs.find((o) => o.name === "compose:title") as { letterSpacing?: number } | undefined;
  check("kicker caps are tracked open", kicker?.letterSpacing === 0.14, String(kicker?.letterSpacing));
  check("mixed-case display title is tracked tight", title?.letterSpacing === -0.015, String(title?.letterSpacing));
  // the recipe round-trips the new layouts
  for (const layout of ["bento", "brutal", "magazine", "aurora"]) {
    const built = compileCompose({ ...spec, layout, palette: "aurora", type: "retro-tech" }, page);
    const back = readComposition(built);
    check(`${layout}: recipe round-trips`, back?.layout === layout && back?.palette === "aurora" && back?.title === spec.title && back?.cta === spec.cta && back?.badge?.toLowerCase() === spec.badge?.toLowerCase(), JSON.stringify(back).slice(0, 160));
  }
}

console.log(rows.join("\n"));
console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
