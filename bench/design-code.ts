// ============================================================================
// bench/design-code.ts — Jimoo 3 Phase 1: does "design as code" beat compose?
// (tasks/plan-2026-11-05-jimoo-3.md). PAID: every brief calls Claude 1–4×.
//
//   brief → retrieve examples → Claude writes a program → QuickJS sandbox (real
//   font metrics) → quality gate → repair (≤ N) → [critique with the render]
//   → render PNG → Gemini judge (same rubric/model as bench/judge.ts)
//
//   node --import ./bench/loader.mjs bench/design-code.ts [--briefs id,id|all] [--label x]
//        [--critique] [--repairs 2] [--effort high] [--budget 15] [--concurrency 3] [--no-judge]
//   node --import ./bench/loader.mjs bench/design-code.ts --app --provider openai|gemini|claude [--no-look] [--no-tidy]
//        (the REAL app loop: runStudio → /api/design in process — readout, plan step, tidy, look)
//   node --import ./bench/loader.mjs bench/design-code.ts --rejudge bench/reports/<compose-report>.json
//        (re-render a compose baseline with the same renderer + judge, for a fair comparison)
// ============================================================================
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { renderPng } from "./tpl/render.ts"; // installs real font metrics first
import { facesOf, preloadFaces, unmeasured } from "./tpl/node-fonts.ts";
import { askJudge, toScore, mean } from "./judge-core.ts";
import { runProgram } from "../src/ai/program/index.ts";
import { gateDesign, formatIssues } from "../src/design/gate.ts";
import { presetById } from "../src/canvas/templates/presets.ts";
import { fontDef } from "../src/canvas/text.ts";
import type { TextObj, VecObject } from "../src/canvas/types.ts";
import { pickExamples, parsePhotoCatalog, suggestPhotos, suggestIcons } from "../server/design/retrieve.js";
import { generateTurn, repairTurn, critiqueTurn, extractProgram, isShip, designSystem, designSystemLite } from "../server/design/prompt.js";
import { designCall } from "../server/design/claude-design.js";
import { designCallOther } from "../server/design/providers.js";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const opt = (n: string, d: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d;
};

type Brief = { id: string; format: string; presetId: string; text: string };
const BRIEFS: Brief[] = JSON.parse(readFileSync("bench/briefs.json", "utf8"));
mkdirSync("bench/renders", { recursive: true });
mkdirSync("bench/reports", { recursive: true });

// ---------- fair baseline: re-render + re-judge a compose report ----------
if (flag("rejudge")) {
  const file = opt("rejudge", "");
  const rep = JSON.parse(readFileSync(file, "utf8"));
  const scores: number[] = [];
  for (const row of rep.rows) {
    const p = presetById(row.page?.presetId ?? BRIEFS.find((b) => b.id === row.id)?.presetId ?? "");
    const objs = row.objectsSnapshot as VecObject[] | undefined;
    if (!p || !objs?.length) continue;
    await preloadFaces(facesOf(objs));
    const png = `bench/renders/rejudge-${rep.summary.label}-${row.id}.png`;
    writeFileSync(png, await renderPng(objs, p.w, p.h, 900));
    const v = await askJudge(png, BRIEFS.find((b) => b.id === row.id)?.text ?? "");
    if ("error" in v) {
      console.log(`${row.id.padEnd(11)} judge error: ${v.error}`);
      continue;
    }
    scores.push(toScore(v));
    console.log(`${row.id.padEnd(11)} judge ${String(toScore(v)).padStart(3)}  ${v.critique}`);
  }
  console.log(`\nREJUDGED ${rep.summary.label}: judge mean ${mean(scores)} over ${scores.length}`);
  process.exit(0);
}

// ---------- the pipeline ----------
const corpus = JSON.parse(readFileSync("server/design/templates.corpus.json", "utf8"));
const PHOTO_CAT = parsePhotoCatalog(readFileSync("server/design/kit-catalog.txt", "utf8"));
const client = new Anthropic({ maxRetries: 2 });
const label = opt("label", "design-code");
const maxRepairs = Number(opt("repairs", "2"));
const effort = opt("effort", "high");
const budget = Number(opt("budget", "15"));
const concurrency = Math.max(1, Number(opt("concurrency", "3")));
const critique = flag("critique");
// --provider claude|groq|gemini|openai|nvidia · --mode create|adapt · --lite (smaller system prompt)
const provider = opt("provider", "claude");
const adapt = opt("mode", "create") === "adapt";
const lite = flag("lite");
const sel = opt("briefs", "all");
const list = sel === "all" ? BRIEFS : BRIEFS.filter((b) => sel.split(",").includes(b.id));
let spent = 0;

/** Run in the sandbox with the fonts the design uses loaded (two passes). */
async function runMeasured(source: string, page: { w: number; h: number }) {
  const first = await runProgram(source, page, { runTag: "b" });
  if (!first.ok) return first;
  await preloadFaces(facesOf(first.objects));
  unmeasured.clear();
  return runProgram(source, page, { runTag: "b" });
}

/** Gate errors + fonts the engine doesn't have (the gate assumes known fonts). */
function check(objects: VecObject[], page: { w: number; h: number }) {
  const issues = gateDesign(objects, page).filter((i) => i.severity === "error");
  const unknown = [...new Set(objects.filter((o): o is TextObj => o.kind === "text").map((t) => t.fontFamily).filter((f) => !fontDef(f)))];
  const fontNote = unknown.length ? `\n${issues.length + 1}. [font] Font(s) not available in Vectorline: ${unknown.join(", ")}. Fix: use the font pair's display/body faces (or Caveat/Dancing Script/Pacifico for one accent).` : "";
  return { count: issues.length + unknown.length, text: (issues.length ? formatIssues(issues, 12) : "") + fontNote };
}

interface Step { kind: "generate" | "repair" | "critique"; ms: number; costUsd: number; outTokens: number; result: string }

async function designOne(b: Brief) {
  const p = presetById(b.presetId)!;
  const page = { w: p.w, h: p.h };
  const ex = pickExamples(corpus, { brief: b.text, presetId: b.presetId });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: generateTurn({ brief: b.text, page: { ...page, name: p.name, presetId: p.id }, examples: ex, adapt, ...(adapt ? { photos: suggestPhotos(PHOTO_CAT, b.text), icons: suggestIcons(b.text) } : {}) }) }];
  const steps: Step[] = [];
  let best: { program: string; objects: VecObject[]; errors: number } | null = null;
  let program: string | null = null;
  const t0 = Date.now();

  // non-Claude brains: free-tier limits → back off and retry on 429 (up to ~2 min)
  const callOther = async (kind: Step["kind"]) => {
    for (let i = 0; ; i++) {
      try {
        return await designCallOther(provider, { system: lite ? designSystemLite() : designSystem(), messages, temperature: kind === "generate" ? 0.4 : 0.2 });
      } catch (e) {
        const st = (e as { status?: number }).status;
        if ((st === 429 || (st ?? 0) >= 500) && i < 6) {
          await new Promise((res) => setTimeout(res, 20000));
          continue;
        }
        throw new Error(`${provider} ${st ?? ""} ${(e as { detail?: string }).detail ?? (e as Error).message}`.slice(0, 240));
      }
    }
  };

  const ask = async (kind: Step["kind"]) => {
    if (spent >= budget) throw new Error(`budget $${budget} reached`);
    const s = Date.now();
    // --dry: no Claude call — the anchor template stands in for the program (free plumbing check)
    const r = flag("dry")
      ? { text: "Dry run.\n```js\n" + (ex.anchor?.source ?? "") + "\n```", content: [{ type: "text", text: "dry" }], usage: { out: 0 }, costUsd: 0, truncated: false }
      : provider === "claude"
        ? await designCall(client, { messages, effort: kind === "generate" ? effort : "medium" })
        : await callOther(kind);
    spent += r.costUsd;
    messages.push({ role: "assistant", content: r.content as Anthropic.Beta.BetaContentBlockParam[] });
    const step: Step = { kind, ms: Date.now() - s, costUsd: r.costUsd, outTokens: r.usage.out, result: "" };
    steps.push(step);
    return { r, step };
  };

  // generate + repair loop
  let { r, step } = await ask("generate");
  for (let attempt = 0; ; attempt++) {
    program = extractProgram(r.text);
    let feedback: string;
    if (!program) {
      step.result = r.truncated ? "truncated" : "no program";
      feedback = repairTurn({ error: { kind: "output", message: r.truncated ? "your reply was cut off — return a shorter complete program" : "no ```js block with function build(w, h) found" } });
    } else {
      const run = await runMeasured(program, page);
      if (!run.ok) {
        step.result = `${run.error.kind}: ${run.error.message.slice(0, 80)}`;
        feedback = repairTurn({ error: run.error });
      } else {
        const c = check(run.objects, page);
        step.result = c.count ? `${c.count} gate issue(s)` : "pass";
        if (!best || c.count < best.errors) best = { program, objects: run.objects, errors: c.count };
        if (!c.count) break;
        feedback = repairTurn({ issues: c.text });
      }
    }
    if (attempt >= maxRepairs) break;
    messages.push({ role: "user", content: feedback });
    ({ r, step } = await ask("repair"));
  }

  // one art-direction pass with the render
  if (critique && best && best.errors === 0 && spent < budget) {
    const png = await renderPng(best.objects, p.w, p.h, 900);
    messages.push({ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } },
      { type: "text", text: critiqueTurn() },
    ] });
    ({ r, step } = await ask("critique"));
    if (isShip(r.text)) step.result = "SHIP";
    else {
      const prog = extractProgram(r.text);
      const run = prog ? await runMeasured(prog, page) : null;
      const c = run?.ok ? check(run.objects, page) : null;
      if (prog && run?.ok && c && c.count === 0) {
        best = { program: prog, objects: run.objects, errors: 0 };
        step.result = "revised (pass)";
      } else step.result = run && !run.ok ? `revision failed: ${run.error.kind}` : `revision kept old (${c?.count ?? "?"} issues)`;
    }
  }

  const row: Record<string, unknown> = {
    id: b.id, format: b.format, presetId: b.presetId, anchor: ex.anchor?.id, inspiration: ex.inspiration.map((t: { id: string }) => t.id),
    passed: best?.errors === 0, gateErrors: best?.errors ?? null, steps, calls: steps.length,
    costUsd: Math.round(steps.reduce((a, s) => a + s.costUsd, 0) * 10000) / 10000, ms: Date.now() - t0,
    program: best?.program ?? program, objectsSnapshot: best?.objects ?? null, page: { ...page, presetId: p.id },
  };
  if (best && !flag("no-judge")) {
    const png = `bench/renders/${label}-${b.id}.png`;
    writeFileSync(png, await renderPng(best.objects, p.w, p.h, 900));
    const v = await askJudge(png, b.text);
    row.judge = "error" in v ? { error: v.error } : { ...v, score: toScore(v) };
  }
  const j = row.judge as { score?: number; critique?: string } | undefined;
  console.log(`${b.id.padEnd(11)} ${String(j?.score ?? "-").padStart(3)}  ${steps.map((s) => `${s.kind[0]}:${s.result}`).join(" → ")}  $${row.costUsd}  ${Math.round((row.ms as number) / 1000)}s  ${j?.critique ?? ""}`);
  return row;
}

// ---------- --app: the REAL app loop (tasks/plan-2026-11-07-studio-everywhere.md) ----------
// runStudio (src/ai/studio/run.ts) against the real /api/design handler in
// process: readouts, plan step, tidy pass and the Orion Pro look step all run
// exactly as in the app. The loop above is the original Phase 1 harness.
async function designApp(b: Brief) {
  const { runStudio, studioCheck } = await import("../src/ai/studio/run.ts");
  const { handleDesign } = await import("../server/design/route.js");
  const p = presetById(b.presetId)!;
  const page = { w: p.w, h: p.h, presetId: p.id, name: p.name };
  const steps: Step[] = [];
  let firstProgram: string | null = null;
  const t0 = Date.now();
  const fetchApp = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (spent >= budget) return new Response(JSON.stringify({ error: `budget $${budget} reached`, code: "UPSTREAM" }), { status: 502 });
    const s = Date.now();
    let out: { status: number; body: Record<string, unknown> };
    // free tiers: back off on 429 / 5xx (up to ~2 min), like the harness above
    for (let i = 0; ; i++) {
      out = await handleDesign(body) as typeof out;
      if ((out.status === 429 || out.status >= 500) && out.body.code !== "BUDGET" && i < 6) {
        await new Promise((res) => setTimeout(res, 20000));
        continue;
      }
      break;
    }
    const cost = Number((out.body.usage as { costUsd?: number } | undefined)?.costUsd) || 0;
    spent += cost;
    const kind = (body.mode === "generate" ? "generate" : body.mode === "critique" ? "critique" : "repair") as Step["kind"];
    if (kind === "generate" && typeof out.body.program === "string") firstProgram = out.body.program;
    steps.push({ kind, ms: Date.now() - s, costUsd: cost, outTokens: (out.body.usage as { out?: number } | undefined)?.out ?? 0, result: out.status === 200 ? (out.body.ship ? "SHIP" : out.body.program ? "program" : "no program") : `${out.status} ${out.body.code}` });
    return new Response(JSON.stringify(out.body), { status: out.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const r = await runStudio({
    brief: b.text, page, provider: provider as "claude" | "gemini" | "openai" | "nvidia",
    maxRepairs: Number.isFinite(maxRepairs) && argv.includes("--repairs") ? maxRepairs : undefined,
    critique: !flag("no-look"), tidy: !flag("no-tidy"),
    deps: {
      fetch: fetchApp,
      loadFonts: async (objs) => { await preloadFaces(facesOf(objs)); unmeasured.clear(); },
      render: async (objs) => ({ mimeType: "image/png" as const, data: (await renderPng(objs, p.w, p.h, 900)).toString("base64") }),
    },
  });
  // first-try pass: the generate program alone, measured the same way
  let firstPass = false;
  if (firstProgram) {
    const fr = await runMeasured(firstProgram, page);
    firstPass = fr.ok && studioCheck(fr.objects, page).count === 0;
  }
  if (steps[0]) steps[0].result = firstPass ? "pass" : steps[0].result;
  const objs = r.ok ? r.objects : r.objects ?? null;
  const { tidyIssues } = await import("../src/ai/studio/readout.ts");
  const row: Record<string, unknown> = {
    id: b.id, format: b.format, presetId: b.presetId, passed: r.ok && r.passed, gateErrors: r.ok ? r.issues : null,
    revised: r.ok ? r.revised : false, tidyLeft: objs ? tidyIssues(objs, page).map((i) => i.code) : null,
    steps, calls: steps.length, costUsd: Math.round(steps.reduce((a, s) => a + s.costUsd, 0) * 10000) / 10000, ms: Date.now() - t0,
    program: r.ok ? r.program : r.program ?? null, objectsSnapshot: objs, page: { w: p.w, h: p.h, presetId: p.id },
    ...(r.ok ? {} : { error: `${r.kind}: ${r.message}` }),
  };
  if (objs?.length && !flag("no-judge")) {
    const png = `bench/renders/${label}-${b.id}.png`;
    writeFileSync(png, await renderPng(objs, p.w, p.h, 900));
    const v = await askJudge(png, b.text);
    row.judge = "error" in v ? { error: v.error } : { ...v, score: toScore(v) };
  }
  const j = row.judge as { score?: number; critique?: string } | undefined;
  console.log(`${b.id.padEnd(11)} ${String(j?.score ?? "-").padStart(3)}  ${steps.map((s) => `${s.kind[0]}:${s.result}`).join(" → ")}  ${r.ok && r.revised ? "revised " : ""}left[${(row.tidyLeft as string[] | null)?.join(",") ?? "-"}]  $${row.costUsd}  ${Math.round((row.ms as number) / 1000)}s  ${j?.critique ?? ""}`);
  return row;
}

const rows: Record<string, unknown>[] = [];
const queue = [...list];
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const b = queue.shift()!;
      try {
        rows.push(await (flag("app") ? designApp(b) : designOne(b)));
      } catch (e) {
        console.log(`${b.id.padEnd(11)} ERROR ${(e as Error).message}${flag("stack") ? "\n" + ((e as Error).stack ?? "").split("\n").slice(1, 6).join("\n") : ""}`);
        rows.push({ id: b.id, format: b.format, error: (e as Error).message });
      }
    }
  }),
);

const judged = rows.map((r) => (r.judge as { score?: number } | undefined)?.score).filter((s): s is number => typeof s === "number");
const byFormat: Record<string, number> = {};
for (const f of [...new Set(rows.map((r) => r.format as string))]) {
  byFormat[f] = mean(rows.filter((r) => r.format === f).map((r) => (r.judge as { score?: number } | undefined)?.score).filter((s): s is number => typeof s === "number"));
}
const summary = {
  label, at: new Date().toISOString(), briefs: rows.length, provider, mode: flag("app") ? "app" : adapt ? "adapt" : "create", lite, critique, effort, maxRepairs,
  ...(flag("app") ? { revised: rows.filter((r) => r.revised).length, tidyLeft: rows.filter((r) => (r.tidyLeft as string[] | null)?.length).length } : {}),
  passRate: Math.round((rows.filter((r) => r.passed).length / Math.max(1, rows.length)) * 100),
  firstTryPass: rows.filter((r) => (r.steps as Step[] | undefined)?.[0]?.result === "pass").length,
  judgeMean: mean(judged), judged: judged.length, byFormat,
  costUsd: Math.round(spent * 100) / 100,
  medianSec: (() => {
    const ms = rows.map((r) => r.ms as number).filter(Number.isFinite).sort((a, b) => a - b);
    return ms.length ? Math.round(ms[Math.floor(ms.length / 2)] / 1000) : 0;
  })(),
};
const out = `bench/reports/${label}-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ summary, rows }, null, 1));
console.log(`\n${JSON.stringify(summary)}\n→ ${out}`);
