// ============================================================================
// bench/run.ts — Jimoo design benchmark (plan-jimoo-2, Phase 0+).
//
// Mirrors the app's agent loop (src/ai/client.ts runAgentLoop) headlessly:
//   round 1: blank doc at the brief's preset → POST /api/jimoo/chat → apply via
//            the REAL executor → contrast + overlap repair → critic autoFix
//   gate:    critic fixPassGate decides whether the vision fix pass runs
//   round 2: tagged JPEG (bench/render, Edge/Chrome headless) + critique →
//            fixPass call → apply → repairs
// Every round is scored by the deterministic critic; bench/judge.ts adds the
// visual taste score afterwards.
//
// Run (backend up: `npm run server`, or JIMOO_PORT=8788 for an isolated one):
//   node --import ./bench/loader.mjs bench/run.ts [flags]
// Flags:
//   --provider auto|claude|gemini|groq|openai|mock   (default auto)
//   --only flyer|poster|social|logo|card      --ids fl-clean,po-fest
//   --limit N   --gap MS (pause between calls, default 6000)
//   --fixpass gate|always|never               (default gate — the app's behaviour)
//   --label NAME   --url http://127.0.0.1:8787
//
// Stated limits: headless text measurement uses the 0.55em width estimate
// (the browser measures real glyphs), so wrap/height can differ slightly.
// ============================================================================

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { useDoc } from "../src/store/doc.ts";
import { presetById } from "../src/canvas/templates/index.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { repairAllTextContrast } from "../src/ai/visibility-fix.ts";
import { repairTextOverlaps } from "../src/ai/layout-repair.ts";
import { scoreDesign, autoFix, fixPassGate } from "../src/ai/critic.ts";
import { renderPng } from "./render.ts";

// actions.ts flashes errors through window timers — harmless no-ops headless.
(globalThis as { window?: unknown }).window ??= globalThis;

interface Brief { id: string; format: string; presetId: string; text: string }

const args = process.argv.slice(2);
const flag = (name: string, fallback = "") => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const provider = flag("provider", "auto");
const only = flag("only");
const ids = flag("ids").split(",").filter(Boolean);
const limit = Number(flag("limit", "0")) || 0;
const gap = Number(flag("gap", "6000"));
const label = flag("label", provider);
const base = flag("url", "http://127.0.0.1:8787");
const fixMode = flag("fixpass", "gate") as "gate" | "always" | "never";

let briefs: Brief[] = JSON.parse(readFileSync(new URL("./briefs.json", import.meta.url), "utf8"));
if (only) briefs = briefs.filter((b) => b.format === only);
if (ids.length) briefs = briefs.filter((b) => ids.includes(b.id));
if (limit > 0) briefs = briefs.slice(0, limit);

interface Done {
  reply?: string;
  actions?: { op: string }[];
  dropped?: string[];
  fallback?: boolean;
  errorKind?: string;
  reason?: string;
  model?: string;
  provider?: string;
  attempts?: number;
  usage?: { in: number; out: number; cacheRead?: number; cacheWrite?: number; costUsd?: number };
}

async function chat(payload: Record<string, unknown>): Promise<Done> {
  const q = provider === "mock" ? "?mock=1" : "";
  const res = await fetch(`${base}/api/jimoo/chat${q}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: provider === "mock" ? "auto" : provider, mode: "build", ...payload }),
  });
  if (!res.ok) return { errorKind: `http_${res.status}`, reason: (await res.text()).slice(0, 200) };
  const body = await res.text();
  let done: Done = {};
  for (const part of body.split(/(?=data:)/g)) {
    const t = part.trim();
    if (!t.startsWith("data:")) continue;
    try {
      const ev = JSON.parse(t.slice(5).trim());
      if (ev.done) done = ev;
    } catch {
      // partial frame
    }
  }
  return done;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function resetDoc(presetId: string) {
  const p = presetById(presetId);
  if (!p) throw new Error(`unknown preset ${presetId}`);
  useDoc.setState({ objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  useDoc.getState().setPage({ w: p.w, h: p.h, name: p.name, presetId: p.id });
}

/** Apply one round exactly like runAgentLoop: executor → contrast → overlap → autoFix. */
function applyRound(done: Done, projectIds: Set<string>, snapshot?: Map<number, string>): { applied: number; dropped: string[]; autoFixed: number } {
  const dropped: string[] = [];
  let applied = 0;
  let autoFixed = 0;
  try {
    const acts = (done.actions ?? []).filter((a) => a && a.op !== "newProject");
    applied = applyAgentActions(acts as never, { strict: false, projectIds, snapshot, dropped });
    if (applied > 0) {
      const swept = repairAllTextContrast(useDoc.getState().objects);
      if (swept.fixed > 0) useDoc.setState({ objects: swept.objects });
      repairTextOverlaps();
      const cur = useDoc.getState();
      const fix = autoFix(cur.objects, cur.page, projectIds);
      if (fix.fixed.length > 0) useDoc.setState({ objects: fix.objects });
      autoFixed = fix.fixed.length;
    }
  } catch (e) {
    dropped.push(`executor threw: ${(e as Error).message}`);
  }
  return { applied, dropped, autoFixed };
}

const rows: Record<string, unknown>[] = [];
const started = new Date().toISOString();
console.log(`bench: ${briefs.length} briefs · provider=${provider} · fixpass=${fixMode} · gap=${gap}ms`);

for (let n = 0; n < briefs.length; n++) {
  const b = briefs[n];
  resetDoc(b.presetId);
  const projectIds = new Set<string>();
  const t0 = Date.now();
  let done: Done;
  try {
    done = await chat({ messages: [{ role: "user", text: b.text }], canvas: buildCanvasSummary() });
  } catch (e) {
    done = { errorKind: "network", reason: (e as Error).message };
  }
  const ms1 = Date.now() - t0;
  const r1 = applyRound(done, projectIds);
  let st = useDoc.getState();
  const report1 = scoreDesign(st.objects, st.page, { brief: b.text });
  const objects1 = st.objects;

  // ---- gate + round 2 (vision fix pass) ----------------------------------
  const gate = fixPassGate(report1, undefined, { composed: st.objects.some((o) => o.name.startsWith("compose:")) });
  const live1 = !done.fallback && !done.errorKind;
  const wantFix = live1 && r1.applied > 0 && st.objects.length > 0 && (fixMode === "always" || (fixMode === "gate" && gate.run));
  let round2: Record<string, unknown> | null = null;
  let calls = done.errorKind && !done.fallback ? 0 : 1;
  if (wantFix) {
    await sleep(gap);
    const summary = buildCanvasSummary();
    if (gate.critique.length) summary.critique = gate.critique;
    const snapshot = new Map<number, string>(summary.objects.map((o) => [o.i, o.id]));
    const marks = summary.objects.map((o) => ({ i: o.i, x: Number(o.x), y: Number(o.y), w: Number(o.w), h: Number(o.h), role: typeof o.role === "string" ? o.role : undefined }));
    const jpg = await renderPng(st.objects, st.page, `bench/renders/${label}-${b.id}-r1.jpg`, 896, marks);
    const t2 = Date.now();
    const done2 = await chat({
      messages: [{ role: "user", text: b.text }, { role: "assistant", text: (done.reply || "Built the first draft.").slice(0, 1000) }],
      canvas: summary,
      round: 2,
      loop: true,
      fixPass: true,
      preview: { mimeType: "image/jpeg", data: readFileSync(jpg).toString("base64") },
    });
    calls++;
    const r2 = applyRound(done2, projectIds, snapshot);
    st = useDoc.getState();
    const report2 = scoreDesign(st.objects, st.page, { brief: b.text });
    round2 = {
      ms: Date.now() - t2,
      ops: done2.actions?.length ?? 0,
      applied: r2.applied,
      dropped: [...(done2.dropped ?? []), ...r2.dropped].slice(0, 6),
      score: report2.score,
      delta: report2.score - report1.score,
      usage: done2.usage ?? null,
      model: done2.model ?? null,
      fallback: !!done2.fallback,
      errorKind: done2.errorKind ?? null,
      reply: (done2.reply ?? "").slice(0, 240),
    };
  }
  const final = scoreDesign(st.objects, st.page, { brief: b.text });
  const row = {
    id: b.id,
    format: b.format,
    score: final.score,
    score1: report1.score,
    metrics: final.metrics,
    topIssues: final.issues.slice(0, 4).map((i) => i.note),
    objects: st.objects.length,
    ops: done.actions?.length ?? 0,
    applied: r1.applied,
    autoFixed: r1.autoFixed,
    dropped: (done.dropped?.length ?? 0) + r1.dropped.length,
    droppedNotes: [...(done.dropped ?? []), ...r1.dropped].slice(0, 6),
    ms: ms1,
    calls,
    gate: { run: gate.run, reason: gate.reason, critique: gate.critique },
    round2,
    provider: done.provider ?? null,
    model: done.model ?? null,
    attempts: done.attempts ?? null,
    usage: done.usage ?? null,
    fallback: !!done.fallback,
    // ?mock=1 reports errorKind "no_key" by design — not an error for the mock lane
    errorKind: provider === "mock" && done.errorKind === "no_key" ? null : done.errorKind ?? null,
    reason: done.reason ?? null,
    page: st.page.presetId,
    objectsRound1: round2 ? objects1 : undefined,
    objectsSnapshot: st.objects,
  };
  rows.push(row);
  const u = done.usage ? `${done.usage.in}/${done.usage.out}tok` : "-";
  const r2s = round2 ? `  r2 ${round2.delta as number >= 0 ? "+" : ""}${round2.delta} (${round2.applied} ops)` : gate.run ? "" : "  r2 skipped";
  console.log(
    `${String(n + 1).padStart(2)}. ${b.id.padEnd(11)} score ${String(final.score).padStart(3)}  objs ${String(st.objects.length).padStart(3)}  drop ${row.dropped}  ${String(ms1).padStart(6)}ms  ${u}  ${done.model ?? ""}${done.fallback ? "  [FALLBACK]" : ""}${row.errorKind && !done.fallback ? `  [${row.errorKind}]` : ""}${r2s}`
  );
  if (n < briefs.length - 1) await sleep(gap);
}

// ---- summary --------------------------------------------------------------
const live = rows.filter((r) => !r.fallback && !r.errorKind);
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
const byFormat: Record<string, number> = {};
for (const f of [...new Set(rows.map((r) => r.format as string))]) {
  byFormat[f] = mean(live.filter((r) => r.format === f).map((r) => r.score as number));
}
const metricKeys = live.length ? Object.keys(live[0].metrics as object) : [];
const metricMeans = Object.fromEntries(metricKeys.map((k) => [k, mean(live.map((r) => (r.metrics as Record<string, number>)[k]))]));
const r2rows = live.filter((r) => r.round2);
const summary = {
  label,
  provider,
  fixMode,
  started,
  finished: new Date().toISOString(),
  briefs: rows.length,
  liveRounds: live.length,
  fallbacks: rows.filter((r) => r.fallback).length,
  errors: rows.filter((r) => r.errorKind && !r.fallback).length,
  meanScore: mean(live.map((r) => r.score as number)),
  meanScoreRound1: mean(live.map((r) => r.score1 as number)),
  byFormat,
  metricMeans,
  callsPerMessage: mean(live.map((r) => r.calls as number)),
  fixPassRan: r2rows.length,
  fixPassMeanDelta: mean(r2rows.map((r) => (r.round2 as { delta: number }).delta)),
  meanDropped: mean(live.map((r) => r.dropped as number)),
  zeroObjectRounds: live.filter((r) => (r.objects as number) === 0).length,
  meanMs: mean(live.map((r) => r.ms as number)),
  meanInTokens: mean(live.filter((r) => r.usage).map((r) => (r.usage as { in: number }).in)),
  meanOutTokens: mean(live.filter((r) => r.usage).map((r) => (r.usage as { out: number }).out)),
  // paid tier (Orion 2.0m Pro): estimated $ per message and whether the
  // cached system prompt is actually being read back (0 = an invalidator)
  meanCostUsd: mean(live.filter((r) => (r.usage as { costUsd?: number } | null)?.costUsd !== undefined).map((r) => (r.usage as { costUsd: number }).costUsd)),
  totalCostUsd: live.reduce((s, r) => s + ((r.usage as { costUsd?: number } | null)?.costUsd ?? 0), 0),
  cacheReadRuns: live.filter((r) => ((r.usage as { cacheRead?: number } | null)?.cacheRead ?? 0) > 0).length,
  notes: "critic scores; run bench/judge.ts on this report for the visual taste score",
};
console.log("\n" + JSON.stringify(summary, null, 2));
mkdirSync(new URL("./reports/", import.meta.url), { recursive: true });
const file = new URL(`./reports/${label}-${Date.now()}.json`, import.meta.url);
writeFileSync(file, JSON.stringify({ summary, rows }, null, 2));
console.log(`report: ${file.pathname}`);
