// Creative Engine v2 (docs/specs/Jimoo_Creative_Engine_v2_Architecture.pdf) — the
// free, offline contract: blueprint normalization + fact checks, schema parity
// with the server director, deterministic search, every winner passing the
// gate, the compiled program reproducing the design in the QuickJS sandbox,
// and the runStudio v2 path with a mocked /api/design. No network, no spend.
// Run: node --import ./bench/loader.mjs bench/check-creative.ts
import { readFileSync } from "node:fs";
import { installMeasure, preloadFaces, facesOf, unmeasured } from "./tpl/node-fonts.ts";
import type { TextObj, VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
installMeasure();
const { createDesign, engineSupports, blueprintFor } = await import("../src/design/creative/engine.ts");
const { normalizeBlueprint, factsGrounded } = await import("../src/design/creative/blueprint/normalize.ts");
const { BLUEPRINT_SCHEMA_TEXT, FAMILIES, MOODS, MOTIFS, HEADLINE_TREATMENTS } = await import("../src/design/creative/blueprint/schema.ts");
const { tidyContent } = await import("../src/design/creative/blueprint/tidy.ts");
const { validateBlueprint } = await import("../src/design/creative/blueprint/validate.ts");
const server = await import("../server/design/creative-director.js");
const { runProgram } = await import("../src/ai/program/index.ts");
const { gateDesign } = await import("../src/design/gate.ts");
const { presetById } = await import("../src/canvas/templates/presets.ts");
const { runStudio } = await import("../src/ai/studio/index.ts");
const { validateDesignPayload } = await import("../server/design/route.js");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const loadFonts = async (faces: { family: string; weight: number }[]) => { await preloadFaces(faces); unmeasured.clear(); };

// ---------------------------------------------------------------- blueprint
const BRIEF = 'Design a flyer for Sparkle Home Cleaning. Headline: "A spotless home, every time". 15% off your first clean. Services: deep clean, move-out, weekly. Call 555-0142 · sparkleclean.co';
check("schema: server director mirrors the client schema", server.BLUEPRINT_SCHEMA === BLUEPRINT_SCHEMA_TEXT
  && JSON.stringify(server.FAMILIES) === JSON.stringify(FAMILIES) && JSON.stringify(server.MOODS) === JSON.stringify(MOODS)
  && JSON.stringify(server.MOTIFS) === JSON.stringify(MOTIFS) && JSON.stringify(server.HEADLINE_TREATMENTS) === JSON.stringify(HEADLINE_TREATMENTS));
check("facts: grounded phone/url pass", factsGrounded("Call 555-0142 · sparkleclean.co", BRIEF));
check("facts: invented price fails", !factsGrounded("$29 deep clean", BRIEF));
check("facts: invented url fails", !factsGrounded("book at sparkle.com", BRIEF));

const offline = blueprintFor(BRIEF, { w: 630, h: 891, presetId: "flyer" }).blueprint;
check("offline reading: quoted headline verbatim", offline.content.headline === "A spotless home, every time", offline.content.headline);
check("offline reading: brand, items, offer, phone", offline.content.brand === "Sparkle Home Cleaning" && offline.content.items?.length === 3 && !!offline.content.offer && JSON.stringify(offline.content).includes("555-0142"), JSON.stringify(offline.content));
check("offline reading: valid", validateBlueprint(offline, BRIEF).length === 0, validateBlueprint(offline, BRIEF).join("; "));

const model = {
  message: "clean homes", content: { headline: "Sparkling clean homes", offer: "20% off", details: ["Mon-Fri 9am"], cta: "Call now", contact: ["555-9999"] },
  direction: { mood: ["friendly", "nonsense"], energy: "HIGH", density: "airy", dominant: "type" },
  composition: { families: ["typeled", "spiral"], asymmetry: "strong", imageRole: "hero" },
  typography: { headline: "geometric-bold", expression: "oversized" }, colors: { background: "light", primary: "blue" },
  imagery: { subject: "clean home" }, motifs: ["dots", "lasers"],
};
const n = normalizeBlueprint(JSON.stringify(model), BRIEF, "flyer");
check("normalize: quoted headline restored over a paraphrase", n.blueprint.content.headline === "A spotless home, every time", n.blueprint.content.headline);
check("normalize: invented offer / phone / hours dropped", !JSON.stringify(n.blueprint.content).includes("20%") && !JSON.stringify(n.blueprint.content).includes("555-9999") && !JSON.stringify(n.blueprint.content).includes("9am"), JSON.stringify(n.blueprint.content));
check("normalize: the brief's phone + url come back", JSON.stringify(n.blueprint.content).includes("555-0142") && JSON.stringify(n.blueprint.content).includes("sparkleclean.co"), JSON.stringify(n.blueprint.content));
check("normalize: unknown enums filtered, case folded", n.blueprint.direction.mood.join() === "friendly" && n.blueprint.direction.energy === "high" && n.blueprint.composition.families.join() === "typeled" && n.blueprint.motifs.join() === "dots" && !n.blueprint.colors.primary);
check("tidy: an offer that restates the headline becomes the headline", (() => { const t = tidyContent({ headline: "free dental check for pets", offer: "free dental check for pets in February", brand: "Happy Paws" } as never, "vet flyer: free dental check for pets in February", []); return t.headline === "free dental check for pets in February" && !t.offer; })());
check("normalize: garbage → offline reading + warning", (() => { const g = normalizeBlueprint("sorry, I can't", BRIEF, "flyer"); return g.blueprint.content.headline === offline.content.headline && g.warnings.length > 0; })());
check("director: parses fenced JSON with comments + trailing commas", server.parseBlueprintJson('Sure!\n```json\n{"content": {"headline": "Hi",}, // x\n}\n```')?.content?.headline === "Hi");
check("director: shape error on a missing headline", server.blueprintShapeError({ content: {} }) !== null && server.blueprintShapeError({ content: { headline: "x" } }) === null);
check("route: blueprint mode validates", validateDesignPayload({ mode: "blueprint", brief: "x", page: { w: 600, h: 800 } }) === null
  && validateDesignPayload({ mode: "blueprint", provider: "groq", brief: "x", page: { w: 600, h: 800 } }) === null
  && validateDesignPayload({ mode: "blueprint", brief: "", page: { w: 600, h: 800 } }) !== null);
check("engine: logos and cards stay on Studio", !engineSupports({ w: 1080, h: 1080, presetId: "sq" }, "Design a logo for Omi Academy") && !engineSupports({ w: 630, h: 891 }, "business card for Priya") && !engineSupports({ w: 1200, h: 1200, presetId: "logo" }) && !engineSupports({ w: 336, h: 192, presetId: "bizcard" }) && engineSupports({ w: 1080, h: 1080, presetId: "sq" }));

// ---------------------------------------------------------------- type + imagery (round 2)
const { splitHeadline, splitOffer } = await import("../src/design/creative/layout/constraints.ts");
const { renderGenome } = await import("../src/design/creative/layout/grammar.ts");
const { spaceFor, randomGenome, rng } = await import("../src/design/creative/search/generate.ts");
const { photosFor } = await import("../src/design/creative/knowledge/assets.ts");
const { kit } = await import("../src/canvas/templates/kit/index");
check("split: kicker + punch read naturally", JSON.stringify(splitHeadline("Your new morning ritual")) === '["Your new morning","ritual"]' && JSON.stringify(splitHeadline("No leak too small")) === '["No leak","too small"]' && JSON.stringify(splitHeadline("Summer nights, live jazz")) === '["Summer nights,","live jazz"]');
check("split: never a sentence-long kicker or a dangling connector", splitHeadline("All croissants $2 today only at Butter & Bloom") === null && splitHeadline("SOLSTICE") === null && splitHeadline("All croissants $2 today only") === null && splitHeadline("Book your table now") === null && splitHeadline("free dental check for pets") === null);
check("split: hero offer number", JSON.stringify(splitOffer("15% off your first clean")) === '["15%","off your first clean"]' && JSON.stringify(splitOffer("$15 entry")) === '["$15","entry"]' && splitOffer("free first class") === null);
for (const [id, presetId, text] of [["po-jazz", "poster", 'Jazz night poster: "Blue Hour" with the Marcus Lane Quartet. Friday Oct 10, 9pm, The Velvet Room. $15 entry'], ["so-coffee", "sq", 'Instagram post for Daybreak Coffee: new oat-milk honey latte, "Your new morning ritual".'], ["so-fbcover", "fbcover", 'Facebook cover for Coastal Kayak Tours: "Paddle the hidden coast". Tours daily from April.']] as const) {
  const p = presetById(presetId)!;
  const { blueprint } = blueprintFor(text, p);
  const sp = spaceFor(blueprint, p, photosFor(blueprint.imagery.subject, text).map((x) => x.key));
  let errs = 0, missing = "";
  for (const [i, frame] of (["round", "arch", "blob", "circle"] as const).entries()) {
    const g = { ...randomGenome(blueprint, sp, rng(i + 3), i), family: "collage" as const, variant: i % 3, frame, layer: i % 2 === 0, headStyle: (["script", "stack", "single", "script"] as const)[i], heroOffer: true };
    g.photo = sp.photos[0] ?? null; g.photo2 = sp.photos[1] ?? null;
    const k = kit(p.w, p.h, g.palette as never, g.pair as never);
    renderGenome(k, blueprint, g);
    const objs = k.build();
    await loadFonts(facesOf(objs));
    { const ge = gateDesign(objs, { w: p.w, h: p.h }).filter((x) => x.severity === "error" && !/^(contrast|overflow)/.test((x as { code?: string }).code ?? "")); errs += ge.length; for (const e of ge) missing += ` [${frame} ${(e as { code?: string; message?: string }).code ?? ""} ${(e as { message?: string }).message ?? ""}]`; }
    const all = objs.filter((o): o is TextObj => o.kind === "text").map((o) => o.text).join(" ").toLowerCase().replace(/\s+/g, " ");
    for (const w of blueprint.content.headline.toLowerCase().split(/\s+/)) if (!all.includes(w)) missing += ` ${frame}:${w}`;
  }
  check(`${id}: collage + script/stack + frames: no collisions, whole headline (contrast/overflow left to search)`, errs === 0 && !missing, `gate errors ${errs}${missing}`);
}

// ---------------------------------------------------------------- engine
const CASES = [
  { id: "fl-clean", presetId: "flyer", text: BRIEF },
  { id: "po-jazz", presetId: "poster", text: 'Jazz night poster: "Blue Hour" with the Marcus Lane Quartet. Friday Oct 10, 9pm, The Velvet Room. $15 entry' },
  { id: "so-coffee", presetId: "sq", text: 'Instagram post for Daybreak Coffee: new oat-milk honey latte, "Your new morning ritual".' },
  { id: "so-fbcover", presetId: "fbcover", text: 'Facebook cover for Coastal Kayak Tours: "Paddle the hidden coast". Tours daily from April.' },
  { id: "so-story", presetId: "story", text: "Instagram story for a bakery flash sale: all croissants $2 today only at Butter & Bloom." },
];
for (const c of CASES) {
  const p = presetById(c.presetId)!;
  const page = { w: p.w, h: p.h, presetId: p.id };
  const a = await createDesign({ brief: c.text, page, seed: 11, seeds: 24, keep: 6, loadFonts, budgetMs: 20000 });
  if (!a.ok) { check(`${c.id}: engine designs`, false, a.reason); continue; }
  const b = await createDesign({ brief: c.text, page, seed: 11, seeds: 24, keep: 6, loadFonts, budgetMs: 20000 });
  check(`${c.id}: deterministic for a seed`, b.ok && b.program === a.program && JSON.stringify(b.genome) === JSON.stringify(a.genome));
  check(`${c.id}: winner passes the gate`, gateDesign(a.objects, page).filter((i) => i.severity === "error").length === 0);
  const run = await runProgram(a.program, page, { runTag: "t" });
  const same = run.ok && run.objects.length === a.objects.length && run.objects.every((o, i) => o.kind === a.objects[i].kind && Math.abs(o.x - a.objects[i].x) <= 1 && Math.abs(o.y - a.objects[i].y) <= 1 && Math.abs(o.w - a.objects[i].w) <= 1);
  check(`${c.id}: compiled program reproduces it in the sandbox`, same, run.ok ? `${run.objects.length} vs ${a.objects.length}` : run.error.message);
  const texts = (run.ok ? run.objects : []).filter((o): o is TextObj => o.kind === "text").map((t) => t.text.toLowerCase()).join(" ");
  const facts = [a.blueprint.content.headline, a.blueprint.content.offer, ...(a.blueprint.content.contact ?? []), ...(a.blueprint.content.details ?? [])].filter(Boolean) as string[];
  check(`${c.id}: every fact is on the page`, facts.every((f) => texts.includes(f.toLowerCase())), facts.filter((f) => !texts.includes(f.toLowerCase())).join(" | "));
  check(`${c.id}: semantic names on the headline`, (run.ok ? run.objects : []).some((o) => o.kind === "text" && o.name === "headline"));
  check(`${c.id}: program header logs engine + seed`, /^\/\/ Jimoo Creative Engine 2\.\d+\.\d+ · seed 11/.test(a.program));
  check(`${c.id}: real alternatives (finalists span families)`, new Set(a.finalists.map((f) => f.genome.family)).size >= Math.min(3, a.finalists.length), a.finalists.map((f) => f.genome.family).join(","));
}

// ---------------------------------------------------------------- runStudio v2 (mocked /api/design)
{
  const p = presetById("flyer")!;
  const seen: string[] = [];
  const fetchMock = (async (_u: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    seen.push(body.mode);
    if (body.mode === "blueprint") {
      return new Response(JSON.stringify({ blueprint: { ...model, content: { headline: "A spotless home, every time", offer: "15% off your first clean", items: ["deep clean", "move-out", "weekly"], contact: ["555-0142", "sparkleclean.co"] } }, usage: { costUsd: 0.0004 }, model: "mock-director" }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: "studio should not run", code: "UPSTREAM" }), { status: 502 });
  }) as typeof fetch;
  const shown: VecObject[][] = [];
  const r = await runStudio({
    brief: BRIEF, page: { w: p.w, h: p.h, presetId: p.id, name: p.name }, engine: "v2", provider: "gemini",
    onDesign: (o) => shown.push(o),
    deps: { fetch: fetchMock, loadFonts: async (objs) => { await preloadFaces(facesOf(objs)); unmeasured.clear(); } },
  });
  check("runStudio v2: one director call, no Studio generate", seen.join() === "blueprint", seen.join());
  check("runStudio v2: passes, commits once, reports the engine", r.ok && r.passed && shown.length === 1 && !!r.engine && r.engine.director === "mock-director" && r.costUsd > 0, JSON.stringify(r.ok ? r.engine : r));
  // director down → offline reading still designs
  const down = (async () => new Response("nope", { status: 503 })) as typeof fetch;
  const r2 = await runStudio({ brief: BRIEF, page: { w: p.w, h: p.h, presetId: p.id }, engine: "v2", deps: { fetch: down, loadFonts: async () => {} } });
  check("runStudio v2: director down → engine designs offline", r2.ok && r2.engine?.director === "offline", JSON.stringify(r2.ok ? r2.engine : r2));
  // logo → Studio path (no blueprint call)
  const seen3: string[] = [];
  const studioMock = (async (_u: unknown, init?: RequestInit) => { seen3.push(JSON.parse(String(init?.body ?? "{}")).mode); return new Response(JSON.stringify({ error: "x", code: "NO_CLAUDE" }), { status: 503 }); }) as typeof fetch;
  await runStudio({ brief: "Logo for Omi Academy", page: { w: 1200, h: 1200, presetId: "logo" }, engine: "v2", deps: { fetch: studioMock, loadFonts: async () => {} } });
  check("runStudio v2: logos go to Studio", seen3.join() === "generate", seen3.join());
}

const settings = readFileSync("src/settings/schema.ts", "utf8");
check("setting: jimoo.engine exists (v2 | studio)", /"jimoo\.engine": "(v2|studio)"/.test(settings) && /key: "jimoo\.engine"/.test(settings));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall creative engine checks passed");
process.exit(failed ? 1 : 0);
