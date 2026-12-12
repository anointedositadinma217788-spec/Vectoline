// ============================================================================
// engine.ts — Jimoo Creative Engine v2 (docs/specs/Jimoo_Creative_Engine_v2_Architecture.pdf).
//
//   "The AI understands and directs; Vectorline constructs, evaluates and refines."
//
//   brief ─▶ director (server, one cheap model call) ─▶ Blueprint (normalized,
//   fact-checked) ─▶ creative search here (seeded candidates through the
//   composition grammar + measured solver, gate, aesthetic ranker, mutation,
//   diversity) ─▶ the winner compiled to a kit program ─▶ caller re-runs it in
//   the QuickJS sandbox and commits.
//
// Pure and synchronous apart from font loading: runs in the browser and in
// node (bench) the same way. Deterministic for a given seed.
// ============================================================================
import { PAIRS } from "../../canvas/templates/kit/index";
import type { VecObject } from "../../canvas/types";
import { blueprintFromBrief, formatOf } from "./blueprint/fromBrief";
import { normalizeBlueprint } from "./blueprint/normalize";
import { BLUEPRINT_VERSION, type Blueprint } from "./blueprint/schema";
import { validateBlueprint } from "./blueprint/validate";
import { COMPILER_VERSION } from "./compiler/compileToKit";
import type { Breakdown } from "./evaluation/aesthetics";
import type { Candidate } from "./evaluation/rank";
import { photosFor } from "./knowledge/assets";
import { spaceFor } from "./search/generate";
import { search } from "./search/optimize";
import { SCRIPT_FACE } from "./knowledge/typography";
import type { Genome } from "./layout/grammar";

export const ENGINE_VERSION = "2.0.0";

export interface EnginePage { w: number; h: number; presetId?: string }

/** Formats v2 designs (PDF §11: flyers, social, posters first). Logos and cards stay on Studio. */
export function engineSupports(page: EnginePage, brief = ""): boolean {
  if (page.presetId === "logo" || page.presetId === "bizcard") return false;
  // a logo / card asked for on any page is a mark, not a layout: Studio draws it
  if (/\b(?:logo|logos|logotype|wordmark|monogram|emblem|business cards?|visiting cards?)\b/i.test(brief)) return false;
  if (Math.min(page.w, page.h) < 240) return false;
  const r = page.w / page.h;
  return r >= 0.45 && r <= 3;
}

export interface EngineOptions {
  brief: string;
  page: EnginePage;
  /** the director's answer (JSON string or parsed); omitted = the offline reading of the brief */
  director?: unknown;
  seed?: number;
  /** wall-clock budget for the search (default 8 s, PDF §10 "exploration 8") */
  budgetMs?: number;
  /** family:variant buckets shown recently (originality) */
  recent?: string[];
  seeds?: number;
  keep?: number;
  mutations?: number;
  finalists?: number;
  /** load font faces before measuring (browser: loadTemplateFonts; bench: preloadFaces) */
  loadFonts?: (faces: { family: string; weight: number }[]) => Promise<void>;
  /** yield to the event loop every ~N ms of search (browser main thread) */
  yieldMs?: number;
  /** optional final pick among the finalists (vision critique); returns an index */
  pick?: (finalists: Candidate[]) => Promise<number>;
}

export interface EngineLog {
  engine: string;
  blueprintVersion: number;
  compiler: number;
  seed: number;
  lineage: string;
  evaluated: number;
  passed: number;
  rejectedWhy: Record<string, number>;
  timedOut: boolean;
  ms: number;
}

export type EngineResult =
  | {
      ok: true; objects: VecObject[]; program: string; blueprint: Blueprint; warnings: string[];
      genome: Genome; score: number; breakdown: Breakdown;
      finalists: { genome: Genome; score: number; program: string; objects: VecObject[] }[];
      log: EngineLog;
    }
  | { ok: false; reason: string; blueprint?: Blueprint; warnings?: string[]; log?: EngineLog };

export function blueprintFor(brief: string, page: EnginePage, director?: unknown): { blueprint: Blueprint; warnings: string[] } {
  const format = formatOf(page);
  if (director === undefined || director === null) return { blueprint: blueprintFromBrief(brief, format), warnings: [] };
  return normalizeBlueprint(director, brief, format);
}

export async function createDesign(o: EngineOptions): Promise<EngineResult> {
  const t0 = Date.now();
  const page = { w: Math.round(o.page.w), h: Math.round(o.page.h) };
  const { blueprint: bp, warnings } = blueprintFor(o.brief, o.page, o.director);
  const errs = validateBlueprint(bp, o.brief);
  if (errs.length) return { ok: false, reason: `invalid blueprint: ${errs.join("; ")}`, blueprint: bp, warnings };

  const photos = photosFor(bp.imagery.subject, o.brief).map((p) => p.key);
  const sp = spaceFor(bp, page, photos);
  if (o.loadFonts) {
    const faces = new Map<string, { family: string; weight: number }>([[`${SCRIPT_FACE.family}@${SCRIPT_FACE.weight}`, { ...SCRIPT_FACE }]]);
    for (const id of sp.pairs) {
      const p = PAIRS[id];
      for (const [family, weight] of [[p.display, p.displayWeight], [p.body, p.bodyWeight], [p.body, p.strongWeight]] as const) faces.set(`${family}@${weight}`, { family, weight });
    }
    try { await o.loadFonts([...faces.values()]); } catch { /* fonts are best effort: fallback metrics */ }
  }

  const seed = (o.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  const res = await search(bp, sp, { bp, page, photoRank: photos, recent: o.recent }, {
    seeds: o.seeds ?? 48, keep: o.keep ?? 12, mutations: o.mutations ?? 2, finalists: o.finalists ?? 4,
    deadline: t0 + (o.budgetMs ?? 8000), seed, yieldMs: o.yieldMs,
  });
  const rejectedWhy: Record<string, number> = {};
  for (const r of res.rejected) for (const w of (r.why || "unknown").split(",")) rejectedWhy[w] = (rejectedWhy[w] ?? 0) + 1;
  const log: EngineLog = {
    engine: ENGINE_VERSION, blueprintVersion: BLUEPRINT_VERSION, compiler: COMPILER_VERSION, seed, lineage: "",
    evaluated: res.evaluated, passed: res.passed, rejectedWhy, timedOut: res.timedOut, ms: 0,
  };
  if (!res.finalists.length) {
    log.ms = Date.now() - t0;
    return { ok: false, reason: `no candidate passed the gate (${res.evaluated} tried)`, blueprint: bp, warnings, log };
  }
  let idx = 0;
  if (o.pick && res.finalists.length > 1) {
    try {
      const i = await o.pick(res.finalists);
      if (Number.isInteger(i) && i >= 0 && i < res.finalists.length) idx = i;
    } catch { /* the ranker's choice stands */ }
  }
  const win = res.finalists[idx];
  const header = [
    `Jimoo Creative Engine ${ENGINE_VERSION} · seed ${seed} · ${win.lineage}`,
    `${win.g.family}/${win.g.variant} · ${win.g.style} · ${win.g.palette} + ${win.g.pair} · score ${win.score}`,
    `brief intent: ${bp.message.replace(/\s+/g, " ").slice(0, 120)}`,
  ].join("\n");
  log.lineage = win.lineage;
  log.ms = Date.now() - t0;
  return {
    ok: true, objects: win.objects, program: withHeader(win.program(), header), blueprint: bp, warnings,
    genome: win.g, score: win.score, breakdown: win.breakdown!,
    finalists: res.finalists.map((f) => ({ genome: f.g, score: f.score, program: f.program(), objects: f.objects })),
    log,
  };
}

const withHeader = (program: string, header: string) => `${header.split("\n").map((l) => `// ${l}`).join("\n")}\n${program}`;
