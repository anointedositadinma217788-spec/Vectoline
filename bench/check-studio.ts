// Jimoo Studio, client side (tasks/plan-2026-11-05-jimoo-3.md Phase 2): the
// orchestrator (generate → run → gate → repair → critique), the one-undo-step
// canvas commit and the trigger rules. The real QuickJS sandbox, gate, store
// and font metrics; /api/design is a mocked fetch — NO network, no AI spend.
// Run: node --import ./bench/loader.mjs bench/check-studio.ts
import { readFileSync } from "node:fs";
import { installMeasure, preloadFaces, facesOf } from "./tpl/node-fonts.ts";
import type { TextObj, VecObject } from "../src/canvas/types.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
installMeasure();
const { useDoc } = await import("../src/store/doc.ts");
const { runStudio, studioCheck, studioShouldFallback, beginStudioCommit, shouldUseStudio, noteStudioUnavailable, resetStudioCooldown, studioPhase } = await import("../src/ai/studio/index.ts");
const { DEFAULTS, SETTING_BY_KEY } = await import("../src/settings/schema.ts");
const { matchPreset, guessPreset } = await import("../src/ui/home/thumbs.ts");
const { presetById } = await import("../src/canvas/templates/presets.ts");

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

// ---------------------------------------------------------------- programs
interface Entry { id: string; presetId: string; source: string }
const corpus = JSON.parse(readFileSync("server/design/templates.corpus.json", "utf8")) as Entry[];
const logo = corpus.find((e) => e.id === "logo");
if (!logo) throw new Error("corpus has no logo template");
const PAGE = { w: 1200, h: 1200, presetId: "logo", name: "Logo master" };
const PASS = logo.source;
// the tagline dropped onto the wordmark: two text blocks overlap
const COLLIDE = PASS.replace("cy + r + u * 19", "cy + r + u * 9.5");
// a polished revision: different accent, same layout
const REVISED = PASS.replace(/#7c5cff/g, "#2f6bff");
const THROWS = `function build(w, h) {\n  const k = kit(w, h, "mono", "tech");\n  k.nope();\n  return k.build();\n}\n`;
if (COLLIDE === PASS || REVISED === PASS) throw new Error("logo template changed: update the test programs");

const loadFonts = async (objs: VecObject[]) => { await preloadFaces(facesOf(objs)); };
const IMG = { mimeType: "image/jpeg" as const, data: "AAAA" };
const render = async () => IMG;

// ---------------------------------------------------------------- mock server
type Body = Record<string, unknown> & { mode: string; history?: unknown[]; issues?: string; error?: { kind: string; message: string } };
type Reply = { status?: number; body: Record<string, unknown> } | ((body: Body, signal?: AbortSignal) => Promise<Response>);
let script: Reply[] = [];
let requests: Body[] = [];
let turn = 0;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const said = (text: string, program: string | null, extra: Record<string, unknown> = {}) => {
  turn++;
  return {
    body: {
      reply: text, program, ship: false, truncated: false,
      history: [{ role: "user", content: `turn ${turn}` }, { role: "assistant", content: [{ type: "text", text: `answer ${turn}` }] }],
      usage: { in: 1000, out: 500, costUsd: 0.05 }, model: "claude-test", anchor: "logo", ...extra,
    },
  };
};
const ship = () => said("SHIP", null, { ship: true });
const fail = (status: number, code: string) => ({ status, body: { error: code.toLowerCase(), code } });

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.endsWith("/api/design")) return json(200, { ok: true }); // e.g. the Unsplash "used" ping
  const body = JSON.parse(String(init?.body ?? "{}")) as Body;
  requests.push(body);
  const next = script.shift();
  if (!next) return json(500, { error: "unscripted request", code: "UPSTREAM" });
  if (typeof next === "function") return next(body, init?.signal ?? undefined);
  return json(next.status ?? 200, next.body);
}) as typeof fetch;

function setup(replies: Reply[]) {
  script = replies;
  requests = [];
}
const brief = "A logo for Vectoline, a design studio";
function studio(extra: Partial<Parameters<typeof runStudio>[0]> = {}) {
  const stages: string[] = [];
  const designs: { objects: VecObject[]; final: boolean; program: string }[] = [];
  const p = runStudio({
    brief, page: PAGE, maxRepairs: 2,
    onStage: (s) => stages.push(s),
    onDesign: (objects, info) => designs.push({ objects, ...info }),
    deps: { loadFonts, render },
    runTag: "t",
    ...extra,
  });
  return { p, stages, designs };
}

// ---------------------------------------------------------------- the gate on its own
{
  const run = await (await import("../src/ai/program/index.ts")).runProgram(PASS, PAGE, { runTag: "x" });
  if (!run.ok) throw new Error(`logo program failed: ${run.error.message}`);
  await loadFonts(run.objects);
  check("the passing program passes the studio check", studioCheck(run.objects, PAGE).count === 0, studioCheck(run.objects, PAGE).text);
  const odd = run.objects.map((o) => (o.kind === "text" ? ({ ...o, fontFamily: "Imaginary Sans" } as TextObj) : o));
  const c = studioCheck(odd, PAGE);
  check("an unknown font is an issue (named, with a fix)", c.count > 0 && /\[font\].*Imaginary Sans/.test(c.text), c.text);
}

// ---------------------------------------------------------------- happy path
{
  setup([said("A clean geometric mark with a tracked wordmark.", PASS), ship()]);
  const { p, stages, designs } = studio();
  const r = await p;
  check("happy: ok + passed", r.ok && r.passed && r.issues === 0, JSON.stringify(r).slice(0, 200));
  check("happy: generate then critique (2 calls)", requests.map((q) => q.mode).join(",") === "generate,critique" && r.calls === 2, requests.map((q) => q.mode).join(","));
  check("happy: stages designing → checking → polishing", stages.join(",") === "designing,checking,polishing", stages.join(","));
  check("happy: the first passing version is shown once, not final (polish pending)", designs.length === 1 && designs[0].final === false && designs[0].program === PASS);
  check("happy: reply is the model's line", r.ok && r.reply === "A clean geometric mark with a tracked wordmark.");
  check("happy: cost adds up", r.ok && Math.abs(r.costUsd - 0.1) < 1e-9, String(r.costUsd));
  const gen = requests[0];
  check("happy: generate sends brief + page", gen.brief === brief && (gen.page as { w: number; presetId: string }).w === 1200 && (gen.page as { presetId: string }).presetId === "logo");
  const crit = requests[1] as Body & { image?: { mimeType: string; data: string } };
  check("happy: critique sends the history back + a jpeg", Array.isArray(crit.history) && crit.history.length === 2 && crit.image?.mimeType === "image/jpeg" && crit.image.data === "AAAA");
  check("happy: program returned", r.ok && r.program === PASS && r.objects.length > 3 && r.objects.every((o) => o.id.startsWith("pt_")));
}

// ---------------------------------------------------------------- collision → repair
{
  setup([said("Here it is.", COLLIDE), said("Fixed the overlap.", PASS), ship()]);
  const { p, stages, designs } = studio();
  const r = await p;
  check("collision: repaired to a pass", r.ok && r.passed, JSON.stringify(r).slice(0, 200));
  check("collision: generate → repair → critique", requests.map((q) => q.mode).join(",") === "generate,repair,critique", requests.map((q) => q.mode).join(","));
  check("collision: the repair carries the gate issue", typeof requests[1].issues === "string" && /collision|overlap/i.test(requests[1].issues!), String(requests[1].issues).slice(0, 200));
  check("collision: stage fixing shown", stages.includes("fixing") && stages.indexOf("fixing") < stages.lastIndexOf("checking"), stages.join(","));
  check("collision: the failing version never reached the canvas", designs.length === 1 && designs[0].program === PASS);
}

// ---------------------------------------------------------------- runtime error → repair
{
  setup([said("Here it is.", THROWS), said("Fixed.", PASS), ship()]);
  const { p, designs } = studio();
  const r = await p;
  check("runtime error: repaired", r.ok && r.passed && designs.length === 1);
  const e = requests[1]?.error;
  check("runtime error: repair carries kind + message + line", requests[1]?.mode === "repair" && e?.kind === "runtime" && /not a function/.test(e.message) && (e as { line?: number }).line === 3, JSON.stringify(e));
}

// ---------------------------------------------------------------- no program at all → repair, then exhausted
{
  setup([said("Sorry.", null), said("Still no code.", null), said("Nope.", null)]);
  const { p, designs } = studio();
  const r = await p;
  check("no program ever: honest failure, nothing shown", !r.ok && r.kind === "failed" && !r.committed && designs.length === 0 && !studioShouldFallback(r), JSON.stringify(r));
  check("no program: two repairs asked (≤ 2)", requests.map((q) => q.mode).join(",") === "generate,repair,repair");
}

// ---------------------------------------------------------------- critique revision
{
  setup([said("Here it is.", PASS), said("Tightened the spacing.", COLLIDE)]);
  const { p, designs } = studio();
  const r = await p;
  check("bad revision: rejected, the passing version stays", r.ok && r.passed && !r.revised && r.program === PASS && designs.length === 1);
}
{
  setup([said("Here it is.", PASS), said("A bolder blue.", REVISED)]);
  const { p, designs } = studio();
  const r = await p;
  check("good revision: accepted and shown as final", r.ok && r.revised && r.program === REVISED && designs.length === 2 && designs[1].final && designs[1].program === REVISED);
}
{
  // the critique call failing (network) keeps the first version: still a success
  setup([said("Here it is.", PASS), fail(502, "UPSTREAM")]);
  const { p, designs } = studio();
  const r = await p;
  check("critique failure: keeps the first version (ok)", r.ok && r.program === PASS && designs.length === 1);
}

// ---------------------------------------------------------------- failures before anything landed
for (const [status, code, kind, fallback] of [
  [503, "NO_CLAUDE", "no-claude", true],
  [429, "BUDGET", "budget", true],
  [502, "UPSTREAM", "network", true],
  [422, "REFUSAL", "refusal", false],
] as const) {
  setup([fail(status, code)]);
  const { p, designs } = studio();
  const r = await p;
  check(`${code}: ${kind}, nothing shown, fallback=${fallback}`, !r.ok && r.kind === kind && !r.committed && designs.length === 0 && studioShouldFallback(r) === fallback, JSON.stringify(r));
}
{
  setup([async () => { throw new TypeError("Failed to fetch"); }]);
  const r = await studio().p;
  check("fetch throws: network → fallback", !r.ok && r.kind === "network" && studioShouldFallback(r));
}

// ---------------------------------------------------------------- cancellation
const hang = (_b: Body, signal?: AbortSignal) =>
  new Promise<Response>((_res, rej) => {
    const err = () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }));
    if (signal?.aborted) err();
    signal?.addEventListener("abort", err, { once: true });
  });
{
  const ctrl = new AbortController();
  setup([hang]);
  const { p, designs } = studio({ signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 20);
  const r = await p;
  check("cancel during generate: cancelled, nothing shown, no fallback", !r.ok && r.kind === "cancelled" && !r.committed && designs.length === 0 && !studioShouldFallback(r));
}
{
  const ctrl = new AbortController();
  setup([said("Here it is.", PASS), hang]);
  const { p, designs } = studio({ signal: ctrl.signal, onDesign: (objects, info) => { designs.push({ objects, ...info }); setTimeout(() => ctrl.abort(), 10); } });
  const r = await p;
  check("cancel during polish: keeps the shown version", !r.ok && r.kind === "cancelled" && r.committed && r.program === PASS && designs.length === 1);
}
{
  const ctrl = new AbortController();
  ctrl.abort();
  setup([said("never", PASS)]);
  const r = await studio({ signal: ctrl.signal }).p;
  check("already aborted: no request sent", !r.ok && r.kind === "cancelled" && requests.length === 0);
}

// ---------------------------------------------------------------- one undo step for the whole turn
{
  const st = () => useDoc.getState();
  const a4 = { w: 794, h: 1123, name: "A4", presetId: "a4" };
  st().loadDoc(a4, []);
  const sq = presetById(matchPreset("an instagram post for Vectoline") ?? "")!;
  check("matchPreset: instagram → sq", sq?.id === "sq");
  const target = { ...st().page, w: sq.w, h: sq.h, name: sq.name, presetId: sq.id };
  const pastBefore = st().past.length;
  const commit = beginStudioCommit({ page: target });
  setup([said("Here it is.", PASS), said("A bolder blue.", REVISED)]);
  const shown: boolean[] = [];
  const r = await runStudio({
    brief, page: { w: sq.w, h: sq.h, presetId: sq.id, name: sq.name }, deps: { loadFonts, render }, runTag: "u",
    onDesign: (objs) => {
      shown.push(commit.apply(objs));
      if (shown.length === 1) check("first version: page preset + objects landed in one step", st().page.presetId === "sq" && st().objects.length === objs.length && st().past.length === pastBefore + 1);
    },
  });
  commit.finish();
  check("turn: both versions written", r.ok && shown.join(",") === "true,true", shown.join(","));
  check("turn: canvas holds the revision", st().objects.length === (r.ok ? r.objects.length : -1) && JSON.stringify(st().objects).includes("#2f6bff"));
  check("turn: exactly ONE undo step", st().past.length === pastBefore + 1, `${pastBefore} → ${st().past.length}`);
  st().undo();
  check("undo restores the empty canvas AND the A4 page", st().objects.length === 0 && st().page.presetId === "a4" && st().page.w === 794 && st().page.h === 1123, JSON.stringify(st().page));
  st().redo();
  check("redo brings the revision back on the square page", st().objects.length > 0 && st().page.presetId === "sq" && JSON.stringify(st().objects).includes("#2f6bff"));
}
{
  // a user edit between the first version and the polish: kept, and still one step
  const st = () => useDoc.getState();
  st().loadDoc({ w: 1200, h: 1200, name: "Logo master", presetId: "logo" }, []);
  const pastBefore = st().past.length;
  const commit = beginStudioCommit({ page: null });
  setup([said("Here it is.", PASS), said("A bolder blue.", REVISED)]);
  const shown: boolean[] = [];
  await runStudio({
    brief, page: PAGE, deps: { loadFonts, render }, runTag: "v",
    onDesign: (objs) => {
      shown.push(commit.apply(objs));
      if (shown.length === 1) {
        const first = st().objects[0];
        st().checkpoint();
        st().updateObject(first.id, { opacity: 50 });
      }
    },
  });
  commit.finish();
  check("user edit mid-turn: the polish is not written over it", shown.join(",") === "true,false" && st().objects[0].opacity === 50 && !JSON.stringify(st().objects).includes("#2f6bff"));
  check("user edit mid-turn: folds into the turn's one undo step", st().past.length === pastBefore + 1, `${pastBefore} → ${st().past.length}`);
  st().undo();
  check("…and undo restores the empty canvas", st().objects.length === 0);
}
{
  // the user switched documents mid-turn: nothing lands in the other one
  const st = () => useDoc.getState();
  st().loadDoc({ w: 1200, h: 1200, name: "Logo master", presetId: "logo" }, []);
  const commit = beginStudioCommit({ page: null });
  st().newDoc();
  const wrote = commit.apply([{ id: "x1", name: "x", kind: "rect", x: 0, y: 0, w: 10, h: 10, rx: 0, rotation: 0, opacity: 100, fill: "#000000", stroke: "none", strokeWidth: 0 } as VecObject]);
  commit.finish();
  check("another document (docGen moved): never written", !wrote && st().objects.length === 0 && !commit.committed());
}

// ---------------------------------------------------------------- trigger + setting
{
  const rect = { id: "r", name: "r", kind: "rect", x: 0, y: 0, w: 10, h: 10, rx: 0, rotation: 0, opacity: 100, fill: "#000000", stroke: "none", strokeWidth: 0 } as VecObject;
  const base = { enabled: true, choice: "claude", active: "gemini", objects: [] as VecObject[], text: "A poster for a jazz night on Friday", mode: "build" as const };
  resetStudioCooldown();
  check("setting default is ON", DEFAULTS["jimoo.studio"] === true && SETTING_BY_KEY["jimoo.studio"]?.section === "jimoo" && SETTING_BY_KEY["jimoo.studio"]?.type === "toggle");
  check("trigger: setting on + Claude + empty canvas → Studio", shouldUseStudio(base));
  check("trigger: setting OFF → existing pipeline", !shouldUseStudio({ ...base, enabled: false }));
  check("trigger: auto counts when the server's brain is Claude", shouldUseStudio({ ...base, choice: "auto", active: "claude" }));
  check("trigger: auto with Groq → no (classic pipeline)", !shouldUseStudio({ ...base, choice: "auto", active: "groq" }));
  check("trigger: groq picked → no; gemini picked → yes", !shouldUseStudio({ ...base, choice: "groq", active: "claude" }) && shouldUseStudio({ ...base, choice: "gemini", active: "claude" }));
  check("trigger: a canvas with visible objects → no (edit)", !shouldUseStudio({ ...base, objects: [rect] }));
  check("trigger: only hidden objects → still a new design", shouldUseStudio({ ...base, objects: [{ ...rect, hidden: true }] }));
  check("trigger: review mode → no", !shouldUseStudio({ ...base, mode: "review" }));
  check("trigger: small talk → no", !shouldUseStudio({ ...base, text: "hi!" }));
  noteStudioUnavailable("no-claude");
  check("trigger: NO_CLAUDE cools Studio down", !shouldUseStudio(base) && shouldUseStudio(base, Date.now() + 11 * 60_000));
  resetStudioCooldown();
  check("matchPreset: no format named → null (guessPreset keeps A4)", matchPreset("something for my cafe") === null && guessPreset("something for my cafe") === "a4");
  const ph = studioPhase("fixing");
  check("timeline: Fixing sits on the Checking step", ph.label === "Fixing…" && ph.i === 2 && ph.steps.join(" · ") === "Designing · Checking · Polishing");
  const dock = readFileSync("src/ui/RightDock.tsx", "utf8");
  check("dock: Studio is gated by the setting and falls back", dock.includes('setting("jimoo.studio")') && dock.includes("studioShouldFallback(") && dock.includes("beginStudioCommit("));
}

// ---------------------------------------------------------------- Gemini / OpenAI brains
{
  const { studioBrain, shouldUseStudio } = await import("../src/ai/studio/trigger.ts");
  check("studioBrain: picked gemini / openai / claude", studioBrain("gemini", null) === "gemini" && studioBrain("openai", "claude") === "openai" && studioBrain("claude", null) === "claude");
  check("studioBrain: auto follows the server's active brain", studioBrain("auto", "gemini") === "gemini" && studioBrain(null, "openai") === "openai");
  check("studioBrain: groq / mock stay on the classic pipeline", studioBrain("groq", null) === null && studioBrain("auto", "groq") === null && studioBrain("auto", "mock") === null);
  check("Studio triggers for a Gemini brain on an empty canvas", shouldUseStudio({ enabled: true, choice: "gemini", active: null, objects: [], text: "Flyer for a yoga studio" }));

  // a non-Claude brain: provider on every request, 3 repairs, never a critique
  setup([said("A", COLLIDE), said("B", COLLIDE), said("C", COLLIDE), said("D", PASS)]);
  const { p, stages } = studio({ provider: "gemini", maxRepairs: undefined });
  const r = await p;
  check("gemini: repaired up to 3 times, then passed", r.ok && requests.length === 4 && requests.slice(1).every((q) => q.mode === "repair"), JSON.stringify(requests.map((q) => q.mode)));
  check("gemini: provider sent on generate and repairs", requests.every((q) => q.provider === "gemini"));
  check("gemini: no critique request, no polishing stage", !requests.some((q) => q.mode === "critique") && !stages.includes("polishing"), stages.join(","));
  check("repairs carry the readout (what the code drew, with program lines)", requests.slice(1).every((q) => typeof q.readout === "string" && /^Page 1200×1200/.test(q.readout as string) && /#pt_\d+  k\.text L\d+/.test(q.readout as string)), String(requests[1]?.readout).slice(0, 200));

  // Orion Pro (openai) looks at every design: critique with the render + readout
  setup([said("A", PASS), ship()]);
  const ol = studio({ provider: "openai" });
  const o = await ol.p;
  const look = requests[1];
  check("openai: looks after the first passing version", o.ok && requests.length === 2 && look?.mode === "critique" && look.provider === "openai" && !!look.image && ol.stages.includes("polishing"), JSON.stringify(requests.map((q) => q.mode)));
  check("openai: the look gets the readout with the checker's weak spots", typeof look?.readout === "string" && /k\.circle L\d+/.test(look.readout as string));
  // a look that adds a repeat is not kept
  const DUP = PASS.replace('"VECTORLINE"', '"DESIGN STUDIO"');
  setup([said("A", PASS), said("B", DUP)]);
  const od = await studio({ provider: "openai" }).p;
  check("openai: a look that prints a phrase twice is rejected", od.ok && !od.revised && od.program === PASS);

  // Orion 1.5m (gemini) doesn't look: a text-only tidy pass when the checker sees a repeat
  setup([said("A", DUP), said("B", PASS)]);
  const gt = studio({ provider: "gemini" });
  const tidy = await gt.p;
  check("gemini: a repeat triggers one tidy repair", tidy.ok && requests.length === 2 && requests[1].mode === "repair" && /Tidy these weak spots/.test(String(requests[1].issues)) && /appears twice/.test(String(requests[1].issues)) && typeof requests[1].readout === "string");
  check("gemini: the tidied version is kept and lands as final", tidy.ok && tidy.revised && tidy.program === PASS && gt.designs.length === 2 && !gt.designs[0].final && gt.designs[1].final);
  check("gemini: tidy shows as the polishing stage, never a critique", gt.stages.includes("polishing") && !requests.some((q) => q.mode === "critique"));
  setup([said("A", DUP), said("B", DUP.replace(/#7c5cff/g, "#2f6bff"))]);
  const same = await studio({ provider: "gemini" }).p;
  check("gemini: a tidy that doesn't remove the repeat is not kept", same.ok && !same.revised && same.program === DUP);
  setup([said("A", DUP)]);
  await studio({ provider: "gemini", tidy: false }).p;
  check("gemini: tidy can be switched off", requests.length === 1);
  setup([said("A", PASS), ship()]);
  await studio().p;
  check("claude (default): no provider field, critique still runs", requests[0].provider === undefined && requests.some((q) => q.mode === "critique"));
}

// ---------------------------------------------------------------- follow-up edits (plan-2026-11-07)
{
  const { editNeedsStudio, studioRoute, studioBase, inferTag, handChanges, keptEditIssues, describeSelection, replaceProgramObjects } = await import("../src/ai/studio/index.ts");
  // the router: big asks → Studio, small tweaks → instant pipeline
  const big = ["redesign it", "make it more premium", "polish the design", "fix it", "it looks boring", "give it a whole new layout", "make it pop",
    "clean it up", "improve the hierarchy", "make it more modern and elegant", "turn this into a minimalist poster", "add a pricing section",
    "can you make the whole thing feel more luxurious with a darker mood", "rework it in a retro style"];
  const small = ["make it red", "make the title bigger", "move the logo left", "change the text to Summer Sale", "delete the badge",
    "make the headline blue", "rotate the star", "center the title", "add a shadow to the button", "fix the typo in the date"];
  const wrongBig = big.filter((t) => !editNeedsStudio(t));
  const wrongSmall = small.filter((t) => editNeedsStudio(t));
  check("router: big asks go to Studio", wrongBig.length === 0, wrongBig.join(" | "));
  check("router: small tweaks stay on the instant pipeline", wrongSmall.length === 0, wrongSmall.join(" | "));
  check("router: a long many-part tweak list reads as a design change", editNeedsStudio("make the title bigger, move the logo left, change the date, make the button green and also add a footer line"));

  const run = await (await import("../src/ai/program/index.ts")).runProgram(PASS, PAGE, { runTag: "e" });
  if (!run.ok) throw new Error("logo program failed");
  const objs = run.objects;
  const t = { enabled: true, choice: "claude", active: null, objects: objs, text: "redesign it", mode: "build" as const };
  resetStudioCooldown();
  check("route: Studio canvas + big ask → edit", studioRoute({ ...t, hasBase: true }) === "edit");
  check("route: Studio canvas + small tweak → classic", studioRoute({ ...t, hasBase: true, text: "make it red" }) === null);
  check("route: canvas without a stored program → classic", studioRoute({ ...t, hasBase: false }) === null);
  check("route: empty canvas → generate", studioRoute({ ...t, objects: [] }) === "generate");
  check("route: Studio off → classic, review → classic, groq → classic",
    studioRoute({ ...t, hasBase: true, enabled: false }) === null && studioRoute({ ...t, hasBase: true, mode: "review" }) === null && studioRoute({ ...t, hasBase: true, choice: "groq" }) === null);
  check("route: works for Orion Pro (openai) and 1.5m (gemini)", studioRoute({ ...t, hasBase: true, choice: "openai" }) === "edit" && studioRoute({ ...t, hasBase: true, choice: "gemini" }) === "edit");

  // which program is behind the canvas
  const user = { id: "ouser1", name: "note", kind: "rect", x: 5, y: 5, w: 50, h: 20, rx: 0, rotation: 0, opacity: 100, fill: "#ff0000", stroke: "none", strokeWidth: 0 } as VecObject;
  check("base: the stored tag is used", studioBase([{ program: PASS, programTag: "e" }], objs)?.tag === "e");
  check("base: older chats infer the tag from the canvas", studioBase([{ program: PASS }], [user, ...objs])?.tag === "e" && inferTag([user]) === null);
  check("base: the newest program wins", studioBase([{ program: "old", programTag: "e" }, { program: PASS, programTag: "e" }], objs)?.program === PASS);
  check("base: the design was deleted → none", studioBase([{ program: PASS, programTag: "e" }], [user]) === null);
  check("base: no program in the chat → none", studioBase([{}], objs) === null);

  // what the user changed by hand
  const texts = objs.filter((o): o is TextObj => o.kind === "text");
  const t0 = texts[0], t1 = texts[1];
  const canvas = objs
    .filter((o) => o.id !== t1.id)
    .map((o) => (o.id === t0.id ? { ...o, text: "NORTHWIND STUDIO", x: o.x + 40 } as VecObject : o));
  canvas.push(user);
  const ch = handChanges(objs, canvas, "e");
  check("diff: text edit + move reported", /NORTHWIND STUDIO/.test(ch.text) && /moved to/.test(ch.text), ch.text);
  check("diff: deletion reported", /deleted text/.test(ch.text), ch.text);
  check("diff: user-added object reported (kept outside the program)", /the user added rect #ff0000/.test(ch.text), ch.text);
  check("diff: typed text tracked", ch.typed.includes("NORTHWIND STUDIO") && ch.reliable);
  check("diff: nothing changed → nothing sent", handChanges(objs, objs, "e").text === "" && handChanges(objs, objs, "e").count === 0);
  check("diff: sub-pixel jitter is not a change", handChanges(objs, objs.map((o) => ({ ...o, x: o.x + 0.2 }) as VecObject), "e").count === 0);
  check("diff: most of the design changed → unreliable, nothing sent", !handChanges(objs, objs.map((o) => ({ ...o, x: o.x + 50 }) as VecObject), "e").reliable);
  check("kept check: the typed text missing → [user-edit] issue", /\[user-edit\].*NORTHWIND STUDIO/.test(keptEditIssues(objs, ch)));
  check("kept check: typed text present → no issue", keptEditIssues(canvas, { ...ch, deleted: [] }) === "");
  check("selection described", /text ".+" at -?\d+,-?\d+/.test(describeSelection(objs, [t0.id])) && describeSelection(objs, []) === "", describeSelection(objs, [t0.id]));

  // the edit loop
  const base = { program: PASS, tag: "e", canvas: objs, selection: "", image: IMG };
  setup([said("Bluer accent.", REVISED), ship()]);
  const ed = studio({ brief: "make the design more premium", base, runTag: undefined });
  const r = await ed.p;
  check("edit: edit → critique (2 calls)", r.ok && requests.map((q) => q.mode).join(",") === "edit,critique", requests.map((q) => q.mode).join(","));
  check("edit: sends program, request, page and the canvas image", requests[0].program === PASS && requests[0].instruction === "make the design more premium" && (requests[0].page as { w: number }).w === 1200 && !!requests[0].image);
  check("edit: critique checks the request (focus)", requests[1].focus === "make the design more premium");
  check("edit: keeps the base tag (ids stay stable)", r.ok && r.runTag === "e" && r.objects.every((o) => o.id.startsWith("pe_")));
  check("edit: stages reading → editing → checking → polishing", ed.stages.join(",") === "reading,editing,checking,polishing", ed.stages.join(","));
  check("edit: phase labels", studioPhase("reading", "edit").label === "Reading the design…" && studioPhase("editing", "edit").i === 2 && studioPhase("polishing", "edit").n === 4);

  setup([said("A", REVISED)]);
  await studio({ brief: "make the design more premium", base: { ...base, canvas, image: IMG }, provider: "gemini", maxRepairs: 0 }).p;
  check("edit (gemini): hand changes sent, no image, no critique", typeof requests[0].changes === "string" && /NORTHWIND/.test(requests[0].changes as string) && !requests[0].image && requests.length === 1 && requests[0].provider === "gemini");
  check("edit (gemini): the canvas readout ties objects to program lines", typeof requests[0].readout === "string" && /#pe_\d+  k\.text L\d+/.test(requests[0].readout as string) && (requests[0].readout as string).includes("NORTHWIND"));

  // Orion Pro edits see the canvas: image + readout in, then a look at the result
  setup([said("A", REVISED), ship()]);
  await studio({ brief: "make the design more premium", base: { ...base, canvas: objs, image: IMG }, provider: "openai", maxRepairs: 0 }).p;
  check("edit (openai): sees the canvas image and readout, then looks", !!requests[0].image && typeof requests[0].readout === "string" && requests[1]?.mode === "critique" && requests[1].provider === "openai" && requests[1].focus === "make the design more premium", JSON.stringify(requests.map((q) => q.mode)));
  const dock2 = readFileSync("src/ui/RightDock.tsx", "utf8");
  check("dock: renders the canvas for Claude and Orion Pro edits", dock2.includes('editing && (brain === "claude" || brain === "openai")'));

  // the edit dropped the user's typed text → a repair names it
  const KEEP = PASS.includes(t0.text) ? PASS.replace(t0.text, "NORTHWIND") : null;
  if (KEEP) {
    // (only the text edit here: the other canvas also deletes a text)
    const typedOnly = objs.map((o) => (o.id === t0.id ? { ...o, text: "NORTHWIND" } as VecObject : o));
    setup([said("A", REVISED), said("B", KEEP), ship()]);
    const k = await studio({ brief: "polish it", base: { ...base, canvas: typedOnly } }).p;
    check("edit: a dropped hand edit is repaired", k.ok && requests[1]?.mode === "repair" && /\[user-edit\]/.test(String(requests[1]?.issues)) && k.ok && k.program === KEEP, JSON.stringify(requests.map((q) => q.mode)) + " " + t0.text + " :: " + String(requests[2]?.issues ?? "").slice(0, 400));
  } else check("edit: test program has the first text literally (update the test)", false, t0.text);

  setup([said("It already looks right.", null)]);
  const noop = studio({ brief: "make it more modern", base });
  const n = await noop.p;
  check("edit: no-change reply → unchanged, nothing shown", n.ok && n.unchanged === true && noop.designs.length === 0 && requests.length === 1);
  setup([said("Same.", PASS)]);
  const same = await studio({ brief: "make it more modern", base }).p;
  check("edit: an identical program → unchanged", same.ok && same.unchanged === true);

  // commit: only the program's objects are replaced, in place, one undo step
  const st = () => useDoc.getState();
  const first = { ...user, id: "ouser0" };
  st().loadDoc({ w: 1200, h: 1200, name: "Logo master", presetId: "logo" }, [first, ...objs, user]);
  st().setSelection([user.id]);
  const merged = replaceProgramObjects(st().objects, "e", objs.slice(0, 2));
  check("replace: user objects keep their places around the new design", merged[0].id === "ouser0" && merged.at(-1)!.id === "ouser1" && merged.length === 4);
  const pastBefore = st().past.length;
  const c = beginStudioCommit({ replaceTag: "e" });
  const rerun = await (await import("../src/ai/program/index.ts")).runProgram(REVISED, PAGE, { runTag: "e" });
  if (!rerun.ok) throw new Error("revised program failed");
  check("commit edit: written", c.apply(rerun.objects));
  c.finish();
  check("commit edit: user-added objects kept, design replaced", st().objects[0].id === "ouser0" && st().objects.at(-1)!.id === "ouser1" && JSON.stringify(st().objects).includes("#2f6bff"));
  check("commit edit: selection kept", st().selection.join(",") === user.id, st().selection.join(","));
  check("commit edit: ONE undo step", st().past.length === pastBefore + 1, `${pastBefore} → ${st().past.length}`);
  st().undo();
  check("commit edit: undo restores the previous design", !JSON.stringify(st().objects).includes("#2f6bff") && st().objects.length === objs.length + 2);

  const dock = readFileSync("src/ui/RightDock.tsx", "utf8");
  check("dock: routes through studioRoute with the stored base, keeps the tag", dock.includes("studioRoute(") && dock.includes("studioBase(msgsAtSend") && dock.includes("programTag: tag") && dock.includes("<StudioToggle"));
}

console.log(failed ? `\n${failed} FAILED` : "\nall studio checks passed");
process.exit(failed ? 1 : 0);
