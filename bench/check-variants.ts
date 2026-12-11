// Phase 6 check: every variant compiles, renders to SVG, and is collision-free.
// Run: node --import ./bench/loader.mjs bench/check-variants.ts
import { variantsOf } from "../src/layout/variants.ts";
import { compileCompose } from "../src/layout/compose.ts";
import { objectsToSVG } from "../src/canvas/export.ts";
import { scoreDesign } from "../src/ai/critic.ts";
import { presetById } from "../src/canvas/templates/index.ts";
import { composeFromBrief } from "../server/offline.js";
import { readFileSync } from "node:fs";

let failed = 0;
let n = 0;
for (const b of JSON.parse(readFileSync("bench/briefs.json", "utf8"))) {
  const built = composeFromBrief(b.text);
  if (!built) continue;
  const p = presetById(built.presetId)!;
  const page = { ...p, presetId: p.id };
  const vs = variantsOf(built.spec, page);
  if (vs.length < 2) { failed++; console.log(`FAIL ${b.id}: only ${vs.length} variants`); }
  for (const v of vs) {
    n++;
    const objs = compileCompose(v.spec, page);
    const svg = objectsToSVG(objs, page as never);
    const bad = scoreDesign(objs, p).issues.filter((i) => i.type === "overlap" || i.type === "off-page");
    if (objs.length < 2 || !svg.startsWith("<svg") || bad.length) {
      failed++;
      console.log(`FAIL ${b.id} / ${v.label}: objs ${objs.length} ${bad.map((i) => i.note).join("; ")}`);
    }
  }
}
console.log(failed ? `${failed} FAILED of ${n}` : `ALL PASS (${n} variants)`);
process.exit(failed ? 1 : 0);
