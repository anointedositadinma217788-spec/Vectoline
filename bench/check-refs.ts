// Edit-reliability checks against the REAL store (plan: dreamy-moseying-dusk).
// Run: node --import ./bench/loader.mjs bench/check-refs.ts
import { useDoc } from "../src/store/doc.ts";
import { applyAgentActions, resolveRefs } from "../src/ai/actions.ts";
import { readComposition } from "../src/layout/compose.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const reset = () => {
  useDoc.setState({ objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  useDoc.getState().setPage({ w: 1240, h: 1754, name: "Flyer", presetId: "flyer" });
};
const compose = { op: "compose", layout: "band", palette: "steel-blue", type: "impact", kicker: "TrueFlow Plumbing", title: "No leak too small, ever again", accent: "leak", subtitle: "Licensed plumbers in an hour", items: ["Licensed", "Insured", "Fixed prices"], cta: "Call 555-0199", contact: "trueflow.co", badge: "20% off" };
const objs = () => useDoc.getState().objects;
const named = (n: string) => objs().filter((o) => o.name.split("|")[0] === n);

reset();
applyAgentActions([compose as never], { projectIds: new Set() });
const titleLines = named("compose:title");
check("compose produced a multi-line title", titleLines.length >= 2, String(titleLines.length));

// A. resolution
check("role ref 'title' → every title line", resolveRefs(["title"]).length === titleLines.length);
check("role ref 'headline' alias", resolveRefs(["headline"]).length === titleLines.length);
check("role ref 'cta' → label + button", resolveRefs(["cta"]).length === 2, String(resolveRefs(["cta"]).length));
check("name ref returns ALL same-name objects", resolveRefs(["compose:title"]).length === titleLines.length);
check("full title text across split lines", resolveRefs(["No leak too small, ever again"]).length === titleLines.length, String(resolveRefs(["No leak too small, ever again"]).length));
check("partial text resolves to the line(s) holding it", resolveRefs(["too small"]).length >= 1 && resolveRefs(["too small"]).length <= titleLines.length);

// style by role lands (was "no matching objects")
let dropped: string[] = [];
let n = applyAgentActions([{ op: "style", refs: ["title"], fill: "#dc2626" } as never], { projectIds: new Set(), dropped });
check("style refs:[title] recolors every line", n === 1 && named("compose:title").every((o) => o.fill === "#dc2626"), JSON.stringify(dropped));

// F. word-level recolor
dropped = [];
n = applyAgentActions([{ op: "style", refs: ["SMALL"], fill: "#2563eb" } as never], { projectIds: new Set(), dropped });
const host = objs().find((o) => o.kind === "text" && /small/i.test((o as { text: string }).text)) as { text: string; fill: string; spans?: { start: number; end: number; fill?: string }[] } | undefined;
check("word ref recolors only that word (span), line fill kept", n === 1 && !!host?.spans?.some((s) => s.fill === "#2563eb") && host.fill === "#dc2626", JSON.stringify(host?.spans));
dropped = [];
n = applyAgentActions([{ op: "style", match: "insured", fill: "#16a34a" } as never], { projectIds: new Set(), dropped });
check("style match without refs finds the word anywhere", n === 1, JSON.stringify(dropped));

// C. composition readback + patch
const before = readComposition(objs());
check("readComposition recovers recipe + slots", before?.layout === "band" && before?.palette === "steel-blue" && before?.cta === "Call 555-0199" && (before?.items?.length ?? 0) === 3, JSON.stringify(before));
check("summary carries composition", !!buildCanvasSummary().composition);
n = applyAgentActions([{ op: "compose", palette: "midnight-gold" } as never], { projectIds: new Set() });
const after = readComposition(objs());
check("palette patch keeps every slot", after?.palette === "midnight-gold" && after?.cta === "Call 555-0199" && after?.badge?.toUpperCase() === "20% OFF" && after?.title.toLowerCase().includes("leak"), JSON.stringify(after));
applyAgentActions([{ op: "compose", remove: ["badge"] } as never], { projectIds: new Set() });
check("remove:[badge] clears the badge", named("compose:badge").length === 0 && !!readComposition(objs())?.cta);
applyAgentActions([{ op: "compose", layout: "bold" } as never], { projectIds: new Set() });
check("layout patch switches layout", readComposition(objs())?.layout === "bold");

// A. stale remap: re-compose then style an OLD id in the same batch
const oldCta = named("compose:cta")[0].id;
dropped = [];
n = applyAgentActions([{ op: "compose", cta: "Book now" } as never, { op: "style", refs: [oldCta], fill: "#ffffff" } as never], { projectIds: new Set(), dropped });
check("same-batch ref to a replaced piece follows it", n >= 2 && dropped.length === 0, JSON.stringify(dropped));

// B. selection-free, unit-aware align (band: title and list are separate blocks)
reset();
applyAgentActions([compose as never], { projectIds: new Set() });
useDoc.setState({ selection: [] });
const itemsGroup = named("compose:items")[0]?.groupId;
dropped = [];
n = applyAgentActions([{ op: "align", mode: "right", refs: ["items", "title"] } as never], { projectIds: new Set(), dropped });
const bullets = named("compose:bullet");
const texts = named("compose:items");
const gapsKept = bullets.length > 0 && bullets.every((b, k) => Math.abs((texts[k].x - b.x) - (texts[0].x - bullets[0].x)) < 1);
check("align with refs works without a selection", n === 1, JSON.stringify(dropped));
check("aligning a grouped list keeps bullets with their text", !!itemsGroup && gapsKept);
dropped = [];
n = applyAgentActions([{ op: "align", mode: "left" } as never], { projectIds: new Set(), dropped });
check("align with no refs/selection aligns content instead of rejecting", n === 1 || /already aligned/.test(dropped.join()), JSON.stringify(dropped));

// prefix-less compose names + stale group refs after a same-batch re-compose
check("prefix-less name 'cta button' resolves", resolveRefs(["cta button"]).length === 1);
const oldGroup = named("compose:title")[0].groupId as string;
dropped = [];
n = applyAgentActions([{ op: "compose", subtitle: "Same-day fixes" } as never, { op: "move", refs: [`g:${oldGroup}`], dx: 0, dy: 10 } as never], { projectIds: new Set(), dropped });
check("same-batch g:<old group> follows the re-composed section", n >= 2 && dropped.length === 0, JSON.stringify(dropped));

// a later copy patch must not undo an earlier recolor
applyAgentActions([{ op: "style", refs: ["subtitle"], fill: "#ff0000" } as never], { projectIds: new Set() });
applyAgentActions([{ op: "compose", cta: "Call now" } as never], { projectIds: new Set() });
check("recolor survives a later copy patch", named("compose:subtitle").every((o) => o.fill === "#ff0000"), JSON.stringify(named("compose:subtitle").map((o) => o.fill)));
applyAgentActions([{ op: "compose", palette: "forest-cream" } as never], { projectIds: new Set() });
check("a palette patch DOES restyle everything", named("compose:subtitle").every((o) => o.fill !== "#ff0000"));

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
