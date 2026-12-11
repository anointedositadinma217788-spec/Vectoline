// AI executor regressions from the 2026-10-17 audit: history per batch,
// selection, brand palette on compose patches, mock fallback on a busy canvas.
// Run: node --import ./bench/loader.mjs bench/check-ai-edits.ts
import { useDoc } from "../src/store/doc.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { readComposition, mergeCompose } from "../src/layout/compose.ts";
import { setBrandPalette, PALETTES } from "../src/layout/tokens.ts";
import { sanitizeAction } from "../server/tools.js";

(globalThis as { window?: unknown }).window ??= globalThis;
let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const reset = () => {
  useDoc.setState({ objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  useDoc.getState().setPage({ w: 1240, h: 1754, name: "Flyer", presetId: "flyer" });
  useDoc.setState({ past: [], pastPage: [] });
};
const compose = { op: "compose", layout: "band", palette: "steel-blue", type: "impact", kicker: "TrueFlow Plumbing", title: "No leak too small", subtitle: "Licensed plumbers in an hour", items: ["Licensed", "Insured", "Fixed prices"], cta: "Call 555-0199", contact: "trueflow.co", badge: "20% off" };
const st = () => useDoc.getState();
const recipe = () => st().objects.find((o) => o.name.startsWith("compose:background"))?.name ?? "";

// ---- one compose = one undo step, user history survives
{
  reset();
  // the user's own earlier steps
  for (let i = 0; i < 5; i++) st().addObject({ id: `u${i}`, name: `u${i}`, kind: "rect", x: i * 20, y: 0, w: 10, h: 10, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100 } as never);
  st().setSelection(["u0"]);
  const before = st().past.length;
  const n = applyAgentActions([compose as never], { projectIds: new Set() });
  check("compose added its pieces", n >= 10, String(n));
  check("compose pushed exactly one history step", st().past.length === before + 1, `${before} → ${st().past.length}`);
  check("selection stays the user's", st().selection.join() === "u0", st().selection.join());
  st().undo();
  check("one undo removes the whole compose", st().objects.every((o) => !o.name.startsWith("compose:")) && st().objects.length === 5);
  st().undo();
  check("the user's own step is still there to undo", st().objects.length === 4);
}
{
  // a re-compose (replace) is still one step, and undo restores the old design
  reset();
  applyAgentActions([compose as never], { projectIds: new Set() });
  const firstTitle = readComposition(st().objects)?.title;
  const before = st().past.length;
  applyAgentActions([{ ...compose, title: "Fast fixes, fair prices" } as never], { projectIds: new Set() });
  check("re-compose is one step", st().past.length === before + 1, `${before} → ${st().past.length}`);
  st().undo();
  check("undo brings back the previous composition", readComposition(st().objects)?.title === firstTitle);
}
{
  // add/band/headline/chart in one batch → one step
  reset();
  const before = st().past.length;
  applyAgentActions([
    { op: "band", x: 0, y: 0, w: 1240, h: 300, fill: "#112233" },
    { op: "add", kind: "rect", x: 100, y: 400, w: 200, h: 100, fill: "#ff0000" },
    { op: "headline", x: 100, y: 600, w: 800, lines: [{ text: "BIG", fontSize: 90 }, { text: "small", fontSize: 30 }] },
    { op: "chart", chartType: "bar", x: 100, y: 900, w: 600, h: 400, data: [3, 5, 2] },
  ] as never, { projectIds: new Set() });
  check("mixed add batch is one history step", st().past.length === before + 1, `${before} → ${st().past.length}`);
  check("band still goes to the back", st().objects[0].kind === "rect" && (st().objects[0] as { fill: string }).fill === "#112233");
}

// ---- brand palette survives patches
{
  reset();
  setBrandPalette({ ...PALETTES["steel-blue"], ground: "#101820", accent: "#fee715" });
  applyAgentActions([{ ...compose, palette: "brand" } as never], { projectIds: new Set() });
  const brandRecipe = recipe();
  check("brand compose stores the palette by value", /\|brand~[0-9a-f]{6}(-[0-9a-f]{6}){5}\|/.test(brandRecipe), brandRecipe);
  const echoed = readComposition(st().objects)!.palette!;
  // the server's sanitizer must not cut the echoed value (it used to cap at 32)
  const wire = sanitizeAction({ op: "compose", palette: echoed, layout: "split" }) as { palette?: string };
  check("server keeps the full brand~ value", wire.palette === echoed, String(wire.palette));
  applyAgentActions([wire as never], { projectIds: new Set() });
  check("layout patch keeps the brand palette", recipe().split("|")[2] === echoed && recipe().split("|")[1] === "split", recipe());
  applyAgentActions([{ op: "compose", palette: "brand~ffffff-000000", cta: "Book now" } as never], { projectIds: new Set() });
  check("a broken palette name keeps the current palette", recipe().split("|")[2] === echoed, recipe());
  setBrandPalette(null);
}
{
  const prev = { title: "T", palette: "steel-blue", type: "impact", layout: "band" };
  const m = mergeCompose(prev, { palette: "blurple", type: "fancy", layout: "zigzag", cta: "Go" } as never);
  check("unknown palette/type/layout names are ignored", m.palette === "steel-blue" && m.type === "impact" && m.layout === "band" && m.cta === "Go", JSON.stringify(m));
}

// ---- 2026-11-05 audit: stack bounds, inline clip frame, paste side effects
{
  // stack far off-page: main axis start ≥ page edge, cross axis clamped like buildObject
  reset();
  applyAgentActions([{ op: "stack", dir: "x", x: -90000, y: 90000, gap: 10, items: [{ kind: "rect", w: 100, h: 50 }, { kind: "rect", w: 100, h: 50 }] }] as never, { projectIds: new Set() });
  const xs = st().objects;
  check("stack main axis starts on the page", xs.length === 2 && xs[0].x >= -620, JSON.stringify(xs.map((o) => [o.x, o.y])));
  check("stack cross axis is clamped onto the page bleed", xs.every((o) => o.y <= 1754 / 2 + 96 - 8), JSON.stringify(xs.map((o) => o.y)));
}
{
  // inline clip frame: one step, user's selection kept; a rejected clip leaves nothing
  reset();
  st().addObjects([{ id: "pic", name: "pic", kind: "rect", x: 0, y: 0, w: 100, h: 100, rx: 0, rotation: 0, fill: "#ff0000", stroke: "none", strokeWidth: 0, opacity: 100 } as never], { history: false });
  st().setSelection(["pic"]);
  let n = applyAgentActions([{ op: "clip", refs: ["pic"], frame: { kind: "ellipse", x: 0, y: 0, w: 80, h: 80 } }] as never, { projectIds: new Set() });
  const fr = st().objects.find((o) => o.kind === "ellipse");
  check("inline clip frame lands", n === 1 && !!fr && st().objects.find((o) => o.id === "pic")?.clip?.frameId === fr.id);
  check("inline clip keeps the user's selection", st().selection.join() === "pic", st().selection.join());
  reset();
  const dropped: string[] = [];
  n = applyAgentActions([{ op: "clip", refs: ["ghost"], frame: { kind: "ellipse", x: 0, y: 0, w: 80, h: 80 } }] as never, { projectIds: new Set(), dropped });
  check("rejected inline clip rolls the frame back with no undo step", n === 0 && st().objects.length === 0 && st().past.length === 0 && st().selection.length === 0, `${st().objects.length} ${st().past.length} ${dropped.join()}`);
}
{
  // AI paste: one batch step, selection stays the user's
  reset();
  st().addObjects([{ id: "a", name: "a", kind: "rect", x: 0, y: 0, w: 50, h: 50, rx: 0, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100 } as never], { history: false });
  st().setSelection(["a"]);
  applyAgentActions([{ op: "copy", refs: ["a"] }] as never, { projectIds: new Set() });
  const before = st().past.length;
  applyAgentActions([{ op: "add", kind: "rect", x: 300, y: 300, w: 40, h: 40, fill: "#00ff00" }, { op: "paste", source: "ai", dx: 0, dy: 200 }] as never, { projectIds: new Set() });
  check("add + paste batch is one history step", st().past.length === before + 1, `${before} → ${st().past.length}`);
  check("AI paste keeps the user's selection", st().selection.join() === "a", st().selection.join());
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
