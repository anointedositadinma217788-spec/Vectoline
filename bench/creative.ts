// ============================================================================
// bench/creative.ts — Creative Engine v2 bench (docs/specs/Jimoo_Creative_Engine_v2_Architecture.pdf §11).
//
//   brief → [director model → Blueprint | offline reading] → engine search
//   (real font metrics) → winner's program re-run in the QuickJS sandbox →
//   gate → render → [Gemini judge, same rubric/model as every other bench]
//
//   node --import ./bench/loader.mjs bench/creative.ts [--briefs id,id|all] [--label x]
//        [--director none|gemini|groq|openai|nvidia|claude] [--judge] [--sheet] [--seed 7]
//        [--seeds 48] [--budget-ms 8000] [--concurrency 2]
// FREE unless --director claude/openai (paid) — --judge uses the Gemini free tier.
// ============================================================================
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { renderPng, contactSheet } from "./tpl/render.ts"; // installs real font metrics first
import { facesOf, preloadFaces, unmeasured } from "./tpl/node-fonts.ts";
import { askJudge, toScore, mean } from "./judge-core.ts";
import { runProgram } from "../src/ai/program/index.ts";
import { gateDesign } from "../src/design/gate.ts";
import { presetById } from "../src/canvas/templates/presets.ts";
import { createDesign, engineSupports } from "../src/design/creative/engine.ts";
import type { VecObject } from "../src/canvas/types.ts";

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
const label = opt("label", "creative-v2");
const director = opt("director", "none");
const sel = opt("briefs", "all");
const list = (sel === "all" ? BRIEFS : BRIEFS.filter((b) => sel.split(",").includes(b.id))).filter((b) => {
  const p = presetById(b.presetId)!;
  return engineSupports({ w: p.w, h: p.h, presetId: p.id });
});
const concurrency = Math.max(1, Number(opt("concurrency", "2")));
let spent = 0;

async function askDirector(brief: string, page: { w: number; h: number; presetId: string; name: string }) {
  if (director === "none") return { director: undefined, ms: 0, cost: 0, model: "offline" };
  const { handleDesign } = await import("../server/design/route.js");
  const t = Date.now();
  for (let i = 0; ; i++) {
    const out = (await handleDesign({ mode: "blueprint", provider: director, brief, page })) as { status: number; body: Record<string, unknown> };
    if ((out.status === 429 || out.status >= 500) && i < 5) { await new Promise((r) => setTimeout(r, 15000)); continue; }
    if (out.status !== 200) return { director: undefined, ms: Date.now() - t, cost: 0, model: `failed ${out.status} ${out.body.error}` };
    const cost = Number((out.body.usage as { costUsd?: number } | undefined)?.costUsd) || 0;
    spent += cost;
    return { director: out.body.blueprint, ms: Date.now() - t, cost, model: String(out.body.model ?? director) };
  }
}

async function one(b: Brief) {
  const p = presetById(b.presetId)!;
  const page = { w: p.w, h: p.h, presetId: p.id };
  const t0 = Date.now();
  const d = await askDirector(b.text, { ...page, name: p.name });
  const r = await createDesign({
    brief: b.text, page, director: d.director, seed: Number(opt("seed", "7")),
    seeds: Number(opt("seeds", "48")), budgetMs: Number(opt("budget-ms", "8000")),
    loadFonts: async (faces) => { await preloadFaces(faces); unmeasured.clear(); },
  });
  const row: Record<string, unknown> = { id: b.id, format: b.format, presetId: b.presetId, director: d.model, directorMs: d.ms, costUsd: d.cost };
  if (!r.ok) {
    console.log(`${b.id.padEnd(11)}  FAIL ${r.reason}  ${JSON.stringify(r.log?.rejectedWhy ?? {})}`);
    return { ...row, error: r.reason, log: r.log, blueprint: r.blueprint };
  }
  // the commit path: the program re-runs in the sandbox, then the gate again
  const run = await runProgram(r.program, page, { runTag: "c" });
  const objs: VecObject[] | null = run.ok ? run.objects : null;
  const sandboxOk = !!objs && objs.length === r.objects.length;
  const gateErrors = objs ? gateDesign(objs, page).filter((i) => i.severity === "error").length : null;
  Object.assign(row, {
    passed: sandboxOk && gateErrors === 0, sandboxOk, gateErrors, score: r.score, breakdown: r.breakdown, genome: r.genome,
    warnings: r.warnings, blueprint: r.blueprint, log: r.log, ms: Date.now() - t0, program: r.program, objectsSnapshot: objs, page,
    ...(run.ok ? {} : { sandboxError: run.error }),
  });
  const final = objs ?? r.objects;
  await preloadFaces(facesOf(final));
  const png = `bench/renders/${label}-${b.id}.png`;
  writeFileSync(png, await renderPng(final, p.w, p.h, 900));
  if (flag("sheet")) {
    const tiles = [];
    for (const f of r.finalists) tiles.push({ png: await renderPng(f.objects, p.w, p.h, 420), label: `${f.genome.family}/${f.genome.variant} ${f.genome.palette}+${f.genome.pair} ${f.score}` });
    await contactSheet(tiles, 4, 420, `bench/renders/${label}-${b.id}-finalists.png`);
  }
  if (flag("judge")) {
    const v = await askJudge(png, b.text);
    row.judge = "error" in v ? { error: v.error } : { ...v, score: toScore(v) };
  }
  const j = row.judge as { score?: number; critique?: string } | undefined;
  console.log(`${b.id.padEnd(11)} ${String(j?.score ?? "-").padStart(3)}  rank ${String(r.score).padStart(5)}  ${r.genome.family}/${r.genome.variant} ${r.genome.palette}+${r.genome.pair}  ${r.log.passed}/${r.log.evaluated} pass  sandbox ${sandboxOk ? "ok" : "MISMATCH"} gate ${gateErrors}  ${r.log.ms}ms${d.ms ? ` dir ${d.ms}ms` : ""}  ${j?.critique ?? ""}`);
  return row;
}

const rows: Record<string, unknown>[] = [];
const queue = [...list];
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) {
    const b = queue.shift()!;
    try { rows.push(await one(b)); } catch (e) {
      console.log(`${b.id.padEnd(11)} ERROR ${(e as Error).message}\n${((e as Error).stack ?? "").split("\n").slice(1, 5).join("\n")}`);
      rows.push({ id: b.id, format: b.format, error: (e as Error).message });
    }
  }
}));

const judged = rows.map((r) => (r.judge as { score?: number } | undefined)?.score).filter((s): s is number => typeof s === "number");
const ms = rows.map((r) => r.ms as number).filter(Number.isFinite).sort((a, b) => a - b);
const summary = {
  label, at: new Date().toISOString(), director, briefs: rows.length,
  passRate: Math.round((rows.filter((r) => r.passed).length / Math.max(1, rows.length)) * 100),
  judgeMean: mean(judged), judged: judged.length,
  rankMean: mean(rows.map((r) => r.score as number).filter(Number.isFinite)),
  medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : 0, p95Ms: ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] : 0,
  costUsd: Math.round(spent * 1000) / 1000,
  families: rows.reduce((a, r) => { const f = (r.genome as { family?: string } | undefined)?.family; if (f) a[f] = (a[f] ?? 0) + 1; return a; }, {} as Record<string, number>),
};
const out = `bench/reports/${label}-${Date.now()}.json`;
writeFileSync(out, JSON.stringify({ summary, rows }, null, 1));
console.log(`\n${JSON.stringify(summary)}\n→ ${out}`);
