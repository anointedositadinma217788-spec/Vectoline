// Offline brain (Phase 4) headless: brief → offline.js spec → compose → critic.
// Run: node --import ./bench/loader.mjs bench/offline.ts   (writes a report judge.ts can grade)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { composeFromBrief } from "../server/offline.js";
import { compileCompose } from "../src/layout/compose.ts";
import { scoreDesign } from "../src/ai/critic.ts";
import { presetById } from "../src/canvas/templates/index.ts";

const briefs: { id: string; format: string; presetId: string; text: string }[] = JSON.parse(readFileSync("bench/briefs.json", "utf8"));
const rows = [];
for (const b of briefs) {
  const built = composeFromBrief(b.text);
  const p = presetById(built?.presetId ?? b.presetId)!;
  const objs = built ? compileCompose(built.spec, { ...p, presetId: p.id }) : [];
  const r = scoreDesign(objs, p, { brief: b.text });
  rows.push({ id: b.id, format: b.format, score: r.score, metrics: r.metrics, topIssues: r.issues.slice(0, 3).map((i) => i.note), page: p.id, objectsSnapshot: objs, spec: built?.spec });
  console.log(`${b.id.padEnd(11)} ${p.id.padEnd(8)} critic ${String(r.score).padStart(3)}  ${r.issues.slice(0, 2).map((i) => i.note).join(" | ")}`);
}
const mean = rows.reduce((a, r) => a + r.score, 0) / rows.length;
console.log(`\noffline critic mean ${mean.toFixed(1)}`);
mkdirSync("bench/reports", { recursive: true });
writeFileSync(`bench/reports/offline-${Date.now()}.json`, JSON.stringify({ summary: { label: "offline", meanScore: Math.round(mean * 10) / 10 }, rows }, null, 2));
