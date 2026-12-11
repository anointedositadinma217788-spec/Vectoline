// Template quality gate (tasks/plan-2026-11-05-templates.md, Phase 5).
// Every template is built with REAL font metrics (bench/tpl/node-fonts.ts)
// and must pass the shared design gate (src/design/gate.ts: on-page text, no
// text collisions, readable contrast, minimum sizes, ≤3 families, no
// placeholder copy, one rich element) plus the template-only checks here:
// unique ids/names, known preset, licensed catalog photos, deterministic output.
//   node --import ./bench/loader.mjs bench/check-templates.ts [category|id,id] [--verbose]
import { buildMeasured } from "./tpl/render.ts";
import { unmeasured } from "./tpl/node-fonts.ts";
import { TEMPLATES, presetById, type Template } from "../src/canvas/templates/index.ts";
import { PHOTOS } from "../src/canvas/templates/kit/photos.ts";
import { isAllowedImageSrc, type VecObject } from "../src/canvas/types.ts";
import { gateDesign } from "../src/design/gate.ts";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const verbose = process.argv.includes("--verbose");
const sel = args[0] ?? "all";
const ids = sel.includes(",") ? new Set(sel.split(",")) : null;
const list = TEMPLATES.filter((t) => (ids ? ids.has(t.id) : sel === "all" || (t.category ?? "Classic").toLowerCase() === sel.toLowerCase() || t.id === sel));
if (!list.length) {
  console.error(`no templates match "${sel}"`);
  process.exit(1);
}

const photoSrcs = new Set(PHOTOS.map((p) => p.full));

interface Issue { id: string; msg: string }
const issues: Issue[] = [];
const warn: Issue[] = [];
const fail = (t: Template, msg: string) => issues.push({ id: t.id, msg });

const seenIds = new Set<string>();
for (const t of list) {
  if (seenIds.has(t.id)) fail(t, "duplicate id");
  seenIds.add(t.id);
  const p = presetById(t.presetId);
  if (!p) { fail(t, `unknown preset ${t.presetId}`); continue; }
  let objs: VecObject[];
  try {
    objs = await buildMeasured(t.build, p.w, p.h);
  } catch (e) {
    fail(t, `build threw: ${(e as Error).message}`);
    continue;
  }
  const again = t.build(p.w, p.h);
  const sig = (os: VecObject[]) => JSON.stringify(os.map((o) => [o.kind, o.x, o.y, o.w, o.h, o.name]));
  if (sig(objs) !== sig(again)) fail(t, "build is not deterministic");

  // licensed photos only: the kit catalog
  for (const o of objs) {
    if (o.kind !== "image") continue;
    if (!isAllowedImageSrc(o.src)) fail(t, `image src not allowed (${o.name})`);
    if (!photoSrcs.has(o.src)) fail(t, `image not from the kit photo catalog (${o.name})`);
  }

  for (const g of gateDesign(objs, p)) {
    const line = `${g.message} — fix: ${g.fix}`;
    if (g.severity === "error") fail(t, line);
    else warn.push({ id: t.id, msg: line });
  }
}

// names unique within a category
const byCat = new Map<string, Set<string>>();
for (const t of list) {
  const c = t.category ?? "Classic";
  const s = byCat.get(c) ?? new Set();
  if (s.has(t.name.toLowerCase())) issues.push({ id: t.id, msg: `duplicate name "${t.name}" in ${c}` });
  s.add(t.name.toLowerCase());
  byCat.set(c, s);
}

if (unmeasured.size) console.warn(`(unmeasured faces, estimates used: ${[...unmeasured].join(", ")})`);
const bad = new Set(issues.map((i) => i.id));
for (const i of issues) console.log(`FAIL  ${i.id}: ${i.msg}`);
if (verbose) for (const i of warn) console.log(`warn  ${i.id}: ${i.msg}`);
console.log(`\n${list.length - bad.size}/${list.length} templates pass${bad.size ? ` — ${bad.size} failing` : ""}`);
process.exit(bad.size ? 1 : 0);
