// Phase 1 acceptance: scene graph v2 against the REAL store.
// Run: node --import ./bench/loader.mjs bench/check-scene.ts
import { useDoc } from "../src/store/doc.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";
import { resolveRefs } from "../src/ai/actions.ts";
import { TEMPLATES, presetById } from "../src/canvas/templates/index.ts";
import { buildPrompt } from "../server/prompt.js";
import type { VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;

let failed = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

const load = (objects: VecObject[], page = { w: 794, h: 1123, name: "A4", presetId: "a4" }) =>
  useDoc.setState({ objects, selection: [], page, past: [], future: [], pastPage: [], futurePage: [] });

// 1. Roles on a real pro template
const tpl = TEMPLATES.find((t) => t.presetId === "flyer")!;
const p = presetById(tpl.presetId)!;
load(tpl.build(p.w, p.h), { w: p.w, h: p.h, name: p.name, presetId: p.id });
let s = buildCanvasSummary();
const roles = s.objects.map((o) => o.role);
check("template: headline role present", roles.includes("headline"), JSON.stringify(roles));
check("template: regions is 3x3", s.regions?.length === 9, JSON.stringify(s.regions));
check("template: hier lists largest text first", !!s.hier?.[0] && /GRAND OPENING/i.test(s.hier[0]), JSON.stringify(s.hier));
console.log("   regions:", s.regions?.slice(0, 3).join(" | "));

// 2. Wire diet: default-valued fields are omitted
const firstRect = s.objects.find((o) => o.kind === "rect");
check("wire omits default opacity/rotation/locked", !!firstRect && !("locked" in firstRect) && !("rotation" in firstRect && firstRect.rotation === 0), JSON.stringify(firstRect));

// 3. 200 objects in 10 groups of 20 → fully represented via groups
const big: VecObject[] = [];
for (let g = 0; g < 10; g++) {
  for (let k = 0; k < 20; k++) {
    big.push({
      id: `o${g}_${k}`, name: "rect", kind: "rect", rx: 0,
      x: -300 + k * 25, y: -500 + g * 100, w: 20, h: 20, rotation: 0,
      fill: "#335577", stroke: "none", strokeWidth: 0, opacity: 100, groupId: `grp${g}`,
    } as VecObject);
  }
}
load(big);
s = buildCanvasSummary();
const collapsed = (s.groups ?? []).filter((g) => g.collapsed);
check("200 objs: wire list within cap", s.objects.length <= 60, String(s.objects.length));
check("200 objs: nothing silently dropped (listed + collapsed = count)", s.objects.length + (s.collapsedCount ?? 0) + (s.droppedCount ?? 0) === 200 && (s.droppedCount ?? 0) === 0, JSON.stringify({ listed: s.objects.length, collapsedCount: s.collapsedCount, dropped: s.droppedCount }));
check("200 objs: collapsed groups summarised with refs", collapsed.length >= 7 && collapsed.every((g) => g.ref.startsWith("g:") && g.n === 20), JSON.stringify(collapsed.slice(0, 2)));

// 4. Prompt fits: groups + regions survive the server's char budget
const prompt = buildPrompt([{ role: "user", text: "make it pop" }], s, {});
check("prompt carries groups + regions", /"groups":\[/.test(prompt) && /"regions":\[/.test(prompt));
check("prompt canvas under budget", prompt.length < 9000, String(prompt.length));

// 5. g: ref resolves to every live member
const ids = resolveRefs(["g:grp3"]);
check("g: ref resolves whole group", ids.length === 20 && ids.every((id) => id.startsWith("o3_")), String(ids.length));
check("g: unknown group resolves to nothing", resolveRefs(["g:nope"]).length === 0);

// 6. Wire size: typical template, chars per object
load(tpl.build(p.w, p.h), { w: p.w, h: p.h, name: p.name, presetId: p.id });
s = buildCanvasSummary();
const perObj = Math.round(JSON.stringify(s.objects).length / Math.max(1, s.objects.length));
console.log(`   wire: ${s.objects.length} objects, ~${perObj} chars/object, scene extras ${JSON.stringify({ regions: s.regions, hier: s.hier, groups: s.groups }).length} chars`);

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
