// Calibrate the critic against the hand-built templates (the "pro ceiling").
// Run: node --import ./bench/loader.mjs bench/calibrate.ts
import { TEMPLATES, presetById } from "../src/canvas/templates/index.ts";
import { scoreDesign } from "../src/ai/critic.ts";

const rows: { id: string; score: number; m: Record<string, number> }[] = [];
for (const t of TEMPLATES) {
  const p = presetById(t.presetId);
  if (!p) continue;
  const objs = t.build(p.w, p.h);
  const r = scoreDesign(objs, p);
  rows.push({ id: t.id, score: r.score, m: r.metrics as unknown as Record<string, number> });
}
rows.sort((a, b) => a.score - b.score);
const avg = (k: string) => Math.round(rows.reduce((s, r) => s + (k === "score" ? r.score : r.m[k]), 0) / rows.length);
console.log(`templates scored: ${rows.length}  mean ${avg("score")}  min ${rows[0].score}  max ${rows[rows.length - 1].score}`);
for (const k of Object.keys(rows[0].m)) console.log(`  ${k.padEnd(13)} ${avg(k)}`);
console.log("lowest 5:", rows.slice(0, 5).map((r) => `${r.id}=${r.score}`).join(", "));
