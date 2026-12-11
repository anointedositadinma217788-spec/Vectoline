// ============================================================================
// bench/judge.ts — visual taste judge for bench reports (on demand only).
//
// The deterministic critic is a floor ("not broken"); it cannot tell a good
// design from a merely tidy one. The judge renders each design (bench/render)
// and asks a Gemini vision model to grade it against a fixed rubric at
// temperature 0. One call per design — run it deliberately, not in CI.
//
//   node --import ./bench/loader.mjs bench/judge.ts bench/reports/<file>.json [more.json]
//   node --import ./bench/loader.mjs bench/judge.ts --templates 10   (pro ceiling)
// Env: GEMINI_API_KEY (read from .env), BENCH_JUDGE_MODEL (default below).
// ============================================================================

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderPng } from "./render.ts";
import { TEMPLATES, presetById } from "../src/canvas/templates/index.ts";
import type { VecObject } from "../src/canvas/types.ts";

import { askJudge, toScore, mean } from "./judge-core.ts";

const args = process.argv.slice(2);
const briefs: { id: string; text: string }[] = JSON.parse(readFileSync("bench/briefs.json", "utf8"));
const briefText = (id: string) => briefs.find((b) => b.id === id)?.text ?? "";

if (args[0] === "--templates") {
  // Pro ceiling: judge N templates spread across categories (brief = its name).
  const n = Number(args[1] || "10");
  const step = Math.max(1, Math.floor(TEMPLATES.length / n));
  const picks = TEMPLATES.filter((_, k) => k % step === 0).slice(0, n);
  const scores: number[] = [];
  for (const t of picks) {
    const p = presetById(t.presetId);
    if (!p) continue;
    const png = await renderPng(t.build(p.w, p.h), p, `bench/renders/tpl-${t.id}.png`);
    const v = await askJudge(png, `${t.name} (${t.presetId} template)`);
    if ("error" in v) console.log(`${t.id}: ${v.error}`);
    else {
      scores.push(toScore(v));
      console.log(`${t.id.padEnd(18)} judge ${toScore(v)}  [${v.model}] ${v.critique}`);
    }
    await sleep(4000);
  }
  console.log(`\nTEMPLATE CEILING  judge mean ${mean(scores)} over ${scores.length}`);
  process.exit(0);
}

for (const file of args) {
  const rep = JSON.parse(readFileSync(file, "utf8"));
  const judged: number[] = [];
  for (const row of rep.rows) {
    if (!row.objectsSnapshot?.length) {
      row.judge = null;
      continue;
    }
    const p = presetById(row.page);
    if (!p) continue;
    const png = await renderPng(row.objectsSnapshot as VecObject[], p, `bench/renders/${rep.summary.label}-${row.id}.png`);
    const v = await askJudge(png, briefText(row.id));
    if ("error" in v) {
      row.judge = { error: v.error };
      console.log(`${row.id.padEnd(11)} judge ERROR ${v.error}`);
    } else {
      row.judge = { ...v, score: toScore(v) };
      judged.push(toScore(v));
      console.log(`${row.id.padEnd(11)} critic ${String(row.score).padStart(3)}  judge ${String(toScore(v)).padStart(3)}  ${v.critique}`);
    }
    await sleep(4000);
  }
  rep.summary.judgeMean = mean(judged);
  rep.summary.judgeModel = MODEL;
  rep.summary.judgeByFormat = Object.fromEntries(
    [...new Set(rep.rows.map((r: { format: string }) => r.format))].map((f) => [
      f,
      mean(rep.rows.filter((r: { format: string; judge?: { score?: number } }) => r.format === f && r.judge?.score != null).map((r: { judge: { score: number } }) => r.judge.score)),
    ])
  );
  writeFileSync(file, JSON.stringify(rep, null, 2));
  console.log(`\n${path.basename(file)}: judge mean ${rep.summary.judgeMean} (${judged.length} judged) by format ${JSON.stringify(rep.summary.judgeByFormat)}`);
}
