// ============================================================================
// run.ts — Jimoo Studio orchestrator (tasks/plan-2026-11-05-jimoo-3.md §7,
// Phase 2). The client half of "design as code":
//
//   generate ─► run (QuickJS, real font metrics) ─► gate ─► repair (≤ 2)
//            ─► first passing version shown (onDesign) ─► render ─► critique
//            ─► a revision is accepted only if it passes the gate too
//
// Mirrors bench/design-code.ts designOne(), which proved the loop (judge 81 vs
// compose 49). The server (/api/design) is stateless: we keep the Claude
// conversation (`history`) and send it back on every follow-up.
// Every await honours the AbortSignal; a cancelled run reports whether a
// version already reached the canvas (the caller keeps it there).
// ============================================================================
import type { TextObj, VecObject } from "../../canvas/types";
import { fontDef } from "../../canvas/text";
import { gateDesign } from "../../design/gate";
import { runProgram, type ProgramError, type ProgramOrigin, type ProgramResult } from "../program/index";
import { loadTemplateFonts } from "../../canvas/templates/prepare";
import { handChanges, keptEditIssues, type HandChanges } from "./diff";
import { readout, tidyIssues } from "./readout";
import { formatIssues } from "../../design/gate";
import { engineSupports, type EngineResult } from "../../design/creative/engine";

export type StudioStage = "reading" | "editing" | "designing" | "checking" | "fixing" | "polishing";
export type StudioFailureKind = "no-claude" | "budget" | "refusal" | "network" | "cancelled" | "failed";

export interface StudioPage {
  w: number;
  h: number;
  presetId?: string;
  name?: string;
  /** page background (the gate composites contrast over it) */
  fill?: string;
}

export interface StudioImage { mimeType: "image/jpeg" | "image/png"; data: string }

/** Injection points (the check suite runs the real loop headless). */
export interface StudioDeps {
  /** default: globalThis.fetch at call time */
  fetch?: typeof fetch;
  endpoint?: string;
  /** load the faces a first run used (default: loadTemplateFonts) */
  loadFonts?: (objects: VecObject[]) => Promise<void>;
  /** raster for the critique (default: raster.ts, JPEG ≤ 1000 px) */
  render?: (objects: VecObject[], page: StudioPage) => Promise<StudioImage | null>;
}

export interface StudioOptions {
  brief: string;
  page: StudioPage;
  signal?: AbortSignal;
  onStage?: (stage: StudioStage) => void;
  /** a version for the canvas: the first passing one as soon as it exists,
   *  then a polished revision (final) when the critique improves it */
  onDesign?: (objects: VecObject[], info: { final: boolean; program: string }) => void;
  /** which brain designs (default claude); non-Claude brains adapt a template
   *  and get 3 repairs. Claude and OpenAI (Orion Pro) look at the render
   *  after designing; Gemini gets a text-only tidy pass instead */
  provider?: "claude" | "gemini" | "openai" | "nvidia";
  /** gate/runtime repairs after the first program (default 2) */
  maxRepairs?: number;
  /** one look at the render after designing (default true; Claude + OpenAI) */
  critique?: boolean;
  /** one text-only tidy repair for repeats / blanks when no look step runs (default true) */
  tidy?: boolean;
  /** object id tag for this turn's runs (default random; an edit keeps the base's) */
  runTag?: string;
  /** "v2" = Creative Engine v2 for new designs (one director call + the
   *  native layout engine); falls back to the Studio loop when it can't
   *  design the page. Default "studio". Edits always use Studio. */
  engine?: "v2" | "studio";
  /** a follow-up EDIT of the Studio design on the canvas: `brief` is the
   *  user's request, `program`/`tag` the run behind the canvas */
  base?: StudioEditBase;
  deps?: StudioDeps;
}

export interface StudioEditBase {
  program: string;
  tag: string;
  /** the canvas now (hand edits are diffed against a re-run of `program`) */
  canvas: VecObject[];
  /** the selection in words (diff.ts describeSelection) */
  selection?: string;
  /** the current canvas as an image (Claude and OpenAI) */
  image?: StudioImage | null;
}

export interface StudioSuccess {
  ok: true;
  /** the model's one-line reply to the user */
  reply: string;
  program: string;
  objects: VecObject[];
  costUsd: number;
  calls: number;
  /** every gate check passed (false = best effort with `issues` left) */
  passed: boolean;
  issues: number;
  /** the critique produced the version on the canvas */
  revised: boolean;
  model?: string;
  /** the id tag of `objects` (stored with the program for the next edit) */
  runTag: string;
  /** an edit the model found needed no change: nothing to commit */
  unchanged?: boolean;
  /** how many hand edits were sent to the model */
  handEdits?: number;
  /** made by Creative Engine v2 (the run's log: seed, lineage, candidates) */
  engine?: { version: string; family: string; score: number; evaluated: number; passed: number; seed: number; ms: number; director: string };
}

export interface StudioFailure {
  ok: false;
  kind: StudioFailureKind;
  message: string;
  /** a version already went to onDesign (it stays on the canvas) */
  committed: boolean;
  costUsd: number;
  calls: number;
  /** the committed version, when there is one */
  reply?: string;
  program?: string;
  objects?: VecObject[];
}

export type StudioResult = StudioSuccess | StudioFailure;

/** Failures the existing pipeline can absorb when nothing reached the canvas. */
export function studioShouldFallback(r: StudioResult): boolean {
  return !r.ok && !r.committed && (r.kind === "no-claude" || r.kind === "budget" || r.kind === "network");
}

class StudioError extends Error {
  kind: StudioFailureKind;
  constructor(kind: StudioFailureKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

const cancelled = () => new StudioError("cancelled", "stopped");

/** Settle with `p`, or reject as soon as the signal aborts. */
function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(cancelled());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(cancelled());
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => { signal.removeEventListener("abort", onAbort); resolve(v); },
      (e) => { signal.removeEventListener("abort", onAbort); reject(e); },
    );
  });
}

/** Gate errors + fonts the engine doesn't have (the gate assumes known
 *  fonts) — the same check as bench/design-code.ts. */
export function studioCheck(objects: VecObject[], page: StudioPage): { count: number; text: string } {
  const issues = gateDesign(objects, { w: page.w, h: page.h, ...(page.fill ? { fill: page.fill } : {}) }).filter((i) => i.severity === "error");
  const unknown = [...new Set(objects.filter((o): o is TextObj => o.kind === "text").map((t) => t.fontFamily).filter((f) => !fontDef(f)))];
  const fontNote = unknown.length
    ? `\n${issues.length + 1}. [font] Font(s) not available in Vectorline: ${unknown.join(", ")}. Fix: use the font pair's display/body faces (or Caveat/Dancing Script/Pacifico for one accent).`
    : "";
  return { count: issues.length + unknown.length, text: ((issues.length ? formatIssues(issues, 12) : "") + fontNote).trim() };
}

/** Server error code → failure kind (unknown statuses read as transient). */
function failureOf(status: number, body: { error?: unknown; code?: unknown } | null): StudioError {
  const code = typeof body?.code === "string" ? body.code : "";
  const msg = typeof body?.error === "string" ? body.error.slice(0, 200) : `design request failed (${status})`;
  if (code === "NO_CLAUDE") return new StudioError("no-claude", msg);
  if (code === "BUDGET") return new StudioError("budget", msg);
  if (code === "REFUSAL") return new StudioError("refusal", msg);
  if (code === "VALIDATION_ERROR") return new StudioError("failed", msg);
  // UPSTREAM / TIMEOUT / a host without the route (404) / any 5xx
  return new StudioError("network", msg);
}

interface DesignResponse {
  reply: string;
  program: string | null;
  ship: boolean;
  truncated?: boolean;
  history: unknown[];
  usage?: { costUsd?: number };
  model?: string;
}

const randomTag = () => Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, "") || "s";

async function defaultRender(objects: VecObject[], page: StudioPage): Promise<StudioImage | null> {
  const { renderCritiqueImage } = await import("./raster");
  return renderCritiqueImage(objects, page);
}

/** Run one Jimoo Studio turn. Never throws. */
/** layout families shown lately (v2 avoids repeating the last ones) */
const recentBuckets: string[] = [];
const V2_WORDS: Record<string, string> = {
  asymmetric: "an asymmetric split", editorial: "an editorial layout", overlap: "a layered photo layout",
  typeled: "a type-led layout", diagonal: "a diagonal layout", modular: "a modular grid",
};
const v2Reply = (family: string) => `Here's ${V2_WORDS[family] ?? "a design"} — I explored dozens of options and kept the strongest.`;

export async function runStudio(opts: StudioOptions): Promise<StudioResult> {
  const { brief, page, signal } = opts;
  const deps = opts.deps ?? {};
  const endpoint = deps.endpoint ?? "/api/design";
  const provider = opts.provider ?? "claude";
  const maxRepairs = Math.max(0, opts.maxRepairs ?? (provider === "claude" ? 2 : 3));
  const base = opts.base && opts.base.program && /^[A-Za-z0-9]{1,16}$/.test(opts.base.tag) ? opts.base : null;
  const runTag = base ? base.tag : opts.runTag && /^[A-Za-z0-9]{1,16}$/.test(opts.runTag) ? opts.runTag : randomTag();
  const pg = { w: page.w, h: page.h };
  let history: unknown[] = [];
  let costUsd = 0;
  let calls = 0;
  let model: string | undefined;
  let reply = "";
  let best: { program: string; objects: VecObject[]; errors: number; origins: Record<string, ProgramOrigin> } | null = null;
  let committed: { program: string; objects: VecObject[] } | null = null;
  let revised = false;

  const stage = (s: StudioStage) => {
    try { opts.onStage?.(s); } catch { /* UI callbacks never break the run */ }
  };
  const show = (objects: VecObject[], program: string, final: boolean) => {
    committed = { program, objects };
    try { opts.onDesign?.(objects, { final, program }); } catch { /* the canvas write is the caller's */ }
  };
  const checkAbort = () => {
    if (signal?.aborted) throw cancelled();
  };

  const call = async (body: Record<string, unknown>): Promise<DesignResponse> => {
    checkAbort();
    const f = deps.fetch ?? globalThis.fetch;
    let res: Response;
    try {
      res = await f(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    } catch (e) {
      if (signal?.aborted || (e as Error)?.name === "AbortError") throw cancelled();
      throw new StudioError("network", (e as Error)?.message || "network error");
    }
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      if (signal?.aborted) throw cancelled();
      data = null;
    }
    checkAbort();
    const d = data as Partial<DesignResponse> & { error?: unknown; code?: unknown } | null;
    if (!res.ok || !d || !Array.isArray(d.history)) throw failureOf(res.status, d);
    calls++;
    const c = Number(d.usage?.costUsd);
    if (Number.isFinite(c) && c > 0) costUsd += c;
    if (typeof d.model === "string") model = d.model;
    history = d.history;
    return {
      reply: typeof d.reply === "string" ? d.reply : "",
      program: typeof d.program === "string" && d.program.trim() ? d.program : null,
      ship: d.ship === true,
      truncated: d.truncated === true,
      history: d.history,
      usage: d.usage,
      model: d.model,
    };
  };

  const loadFonts = deps.loadFonts ?? loadTemplateFonts;
  /** run with the design's fonts loaded: probe run → load faces → real run */
  const measured = async (source: string): Promise<ProgramResult> => {
    checkAbort();
    const first = await runProgram(source, pg, { runTag });
    checkAbort();
    if (!first.ok) return first;
    try {
      await abortable(loadFonts(first.objects), signal);
    } catch (e) {
      if (e instanceof StudioError) throw e;
      // fonts are best-effort: fall back to the probe's metrics
    }
    checkAbort();
    return runProgram(source, pg, { runTag });
  };

  const errorFor = (e: ProgramError) => ({ kind: e.kind.slice(0, 40), message: (e.message || "error").slice(0, 2000), ...(Number.isInteger(e.line) ? { line: e.line } : {}) });
  const money = () => Math.round(costUsd * 1e5) / 1e5;

  // ---- Creative Engine v2 (docs/specs/Jimoo_Creative_Engine_v2_Architecture.pdf):
  // the model directs (a Blueprint), the engine constructs, scores and compiles.
  // null = the engine couldn't design this page: the Studio loop takes over.
  const creativeV2 = async (): Promise<StudioSuccess | null> => {
    stage("reading");
    let director: unknown;
    let directorModel = "offline";
    try {
      const f = deps.fetch ?? globalThis.fetch;
      const res = await f(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ mode: "blueprint", ...(provider !== "claude" ? { provider } : {}), brief, page: { w: page.w, h: page.h, ...(page.presetId ? { presetId: page.presetId } : {}), ...(page.name ? { name: page.name } : {}) } }),
      });
      const d = await res.json().catch(() => null) as { blueprint?: unknown; usage?: { costUsd?: number }; model?: string } | null;
      if (res.ok && d) {
        calls++;
        const c = Number(d.usage?.costUsd);
        if (Number.isFinite(c) && c > 0) costUsd += c;
        if (d.blueprint) { director = d.blueprint; directorModel = typeof d.model === "string" ? d.model : provider; }
      }
    } catch {
      // no director (offline, no key, busy): the engine reads the brief itself
    }
    checkAbort();
    stage("designing");
    let r: EngineResult;
    try {
      const { createDesign } = await import("../../design/creative/engine");
      r = await createDesign({
        brief, page: { w: page.w, h: page.h, ...(page.presetId ? { presetId: page.presetId } : {}) }, director, recent: recentBuckets.slice(-4), yieldMs: 40,
        loadFonts: (faces) => abortable(loadFonts(faces.map((f) => ({ kind: "text", fontFamily: f.family, fontWeight: f.weight, text: "a", lines: ["a"] }) as unknown as VecObject)), signal),
      });
    } catch (e) {
      if (e instanceof StudioError) throw e;
      return null;
    }
    checkAbort();
    if (!r.ok) return null;
    stage("checking");
    const run = await measured(r.program);
    if (!run.ok || studioCheck(run.objects, page).count > 0) return null;
    recentBuckets.push(`${r.genome.family}:${r.genome.variant}`);
    if (recentBuckets.length > 8) recentBuckets.shift();
    show(run.objects, r.program, true);
    return {
      ok: true, reply: v2Reply(r.genome.family), program: r.program, objects: run.objects, costUsd: money(), calls,
      passed: true, issues: 0, revised: false, runTag, model: directorModel,
      engine: { version: r.log.engine, family: r.genome.family, score: r.score, evaluated: r.log.evaluated, passed: r.log.passed, seed: r.log.seed, ms: r.log.ms, director: directorModel },
    };
  };

  const sameProgram = (a: string, b: string) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
  let hand: HandChanges | null = null;
  /** the brains that look at a render (Gemini's vision edits measured worse, 2026-11-05) */
  const looks = provider === "claude" || provider === "openai";
  const RO_MAX = 16000;
  const mapOf = (objects: VecObject[], origins: Record<string, ProgramOrigin>, warnings = false) =>
    readout(objects, page, origins, { warnings }).slice(0, RO_MAX);

  try {
    let r: DesignResponse;
    if (base) {
      // ---- edit: what the user changed by hand since the program ran
      stage("reading");
      const was = await measured(base.program);
      hand = was.ok ? handChanges(was.objects, base.canvas, runTag) : null;
      if (hand && !hand.reliable) hand = null;
      // the canvas as it is now, each object tied to the line that drew it
      const canvasMap = mapOf(base.canvas, was.ok ? was.origins : {}, true);
      stage("editing");
      r = await call({
        mode: "edit", ...(provider !== "claude" ? { provider } : {}),
        program: base.program, instruction: brief, page: { w: Math.round(page.w), h: Math.round(page.h) },
        ...(hand?.text ? { changes: hand.text.slice(0, 6000) } : {}),
        ...(base.selection ? { selection: base.selection.slice(0, 2000) } : {}),
        readout: canvasMap,
        ...(looks && base.image?.data ? { image: { mimeType: base.image.mimeType, data: base.image.data } } : {}),
      });
      reply = r.reply;
      if ((!r.program && !r.truncated) || (r.program && sameProgram(r.program, base.program))) {
        // the model says nothing needs to change: the canvas stays as it is
        return {
          ok: true, reply: reply || "That's already how it looks — nothing to change.", program: base.program, objects: [],
          costUsd: money(), calls, passed: true, issues: 0, revised: false, runTag, unchanged: true, handEdits: hand?.count ?? 0, ...(model ? { model } : {}),
        };
      }
    } else {
      if (opts.engine === "v2" && engineSupports(page, brief)) {
        const v2 = await creativeV2();
        if (v2) return v2;
      }
      // ---- generate + repair loop
      stage("designing");
      r = await call({ mode: "generate", ...(provider !== "claude" ? { provider } : {}), brief, page: { w: page.w, h: page.h, ...(page.presetId ? { presetId: page.presetId } : {}), ...(page.name ? { name: page.name } : {}) } });
      reply = r.reply;
    }
    let lastProblem = "";
    for (let attempt = 0; ; attempt++) {
      stage("checking");
      let feedback: Record<string, unknown>;
      const program = r.program;
      if (!program) {
        lastProblem = r.truncated ? "the reply was cut off" : "the reply had no program";
        feedback = { error: { kind: "output", message: r.truncated ? "your reply was cut off — return a shorter complete program" : "no ```js block with function build(w, h) found" } };
      } else {
        const run = await measured(program);
        if (!run.ok) {
          lastProblem = `${run.error.kind}: ${run.error.message.slice(0, 120)}`;
          feedback = { error: errorFor(run.error) };
        } else {
          const c = studioCheck(run.objects, page);
          // an edit must also keep what the user changed by hand
          const kept = hand ? keptEditIssues(run.objects, hand) : "";
          const count = c.count + (kept ? kept.split("\n").length : 0);
          if (!best || count < best.errors) best = { program, objects: run.objects, errors: count, origins: run.origins };
          if (!count) break;
          lastProblem = `${count} design check${count === 1 ? "" : "s"} failed`;
          feedback = { issues: [c.text, kept].filter(Boolean).join("\n").slice(0, 8000) || "The design failed the quality gate.", readout: mapOf(run.objects, run.origins) };
        }
      }
      if (attempt >= maxRepairs) break;
      stage("fixing");
      r = await call({ mode: "repair", ...(provider !== "claude" ? { provider } : {}), history, ...feedback });
      if (r.reply && !reply) reply = r.reply;
    }

    if (!best) {
      return { ok: false, kind: "failed", message: `couldn't produce a working design (${lastProblem || "no program"})`, committed: false, costUsd: money(), calls };
    }
    const first = best;
    const wantCritique = looks && opts.critique !== false && first.errors === 0;
    // no look step: one text-only tidy pass when the checker sees repeats or blanks
    const tidyFirst = !wantCritique && opts.tidy !== false && first.errors === 0 ? tidyIssues(first.objects, page) : [];
    show(first.objects, first.program, !wantCritique && !tidyFirst.length);

    if (tidyFirst.length) {
      stage("polishing");
      try {
        const t = await call({
          mode: "repair", ...(provider !== "claude" ? { provider } : {}), history,
          issues: `The design passes every hard check. Tidy these weak spots and keep everything else exactly as it is:\n${formatIssues(tidyFirst, 8)}`.slice(0, 8000),
          readout: mapOf(first.objects, first.origins),
        });
        if (t.program && !sameProgram(t.program, first.program)) {
          const run = await measured(t.program);
          const chk = run.ok ? studioCheck(run.objects, page) : null;
          const keptOk = run.ok && (!hand || !keptEditIssues(run.objects, hand));
          if (run.ok && chk && chk.count === 0 && keptOk && tidyIssues(run.objects, page).length < tidyFirst.length) {
            best = { program: t.program, objects: run.objects, errors: 0, origins: run.origins };
            revised = true;
          }
        }
      } catch (e) {
        // the tidy pass is a bonus: only a stop ends the turn
        if (e instanceof StudioError && e.kind === "cancelled") throw e;
      }
      show(best.objects, best.program, true);
    }

    // ---- one art-direction pass with the render
    if (wantCritique) {
      stage("polishing");
      try {
        const img = await abortable((deps.render ?? defaultRender)(first.objects, page), signal);
        checkAbort();
        if (img && img.data) {
          const c = await call({
            mode: "critique", ...(provider !== "claude" ? { provider } : {}), history, image: { mimeType: img.mimeType, data: img.data },
            readout: mapOf(first.objects, first.origins, true),
            ...(base ? { focus: brief.slice(0, 2000) } : {}),
          });
          if (!c.ship && c.program) {
            const run = await measured(c.program);
            const chk = run.ok ? studioCheck(run.objects, page) : null;
            const keptOk = run.ok && (!hand || !keptEditIssues(run.objects, hand));
            // …and it may not add repeats or blanks the first version didn't have
            const noWorse = run.ok && tidyIssues(run.objects, page).length <= tidyIssues(first.objects, page).length;
            if (run.ok && chk && chk.count === 0 && keptOk && noWorse) {
              best = { program: c.program, objects: run.objects, errors: 0, origins: run.origins };
              revised = true;
              show(run.objects, c.program, true);
            }
          }
        }
      } catch (e) {
        // the polish pass is a bonus: only a stop ends the turn, anything
        // else keeps the passing version already on the canvas
        if (e instanceof StudioError && e.kind === "cancelled") throw e;
      }
    }

    return {
      ok: true, reply: reply || "Here's a design.", program: best.program, objects: best.objects,
      costUsd: money(), calls, passed: best.errors === 0, issues: best.errors, revised, runTag, handEdits: hand?.count ?? 0, ...(model ? { model } : {}),
    };
  } catch (e) {
    const err = e instanceof StudioError ? e : signal?.aborted ? cancelled() : new StudioError("failed", (e as Error)?.message || "design failed");
    const done = committed as { program: string; objects: VecObject[] } | null;
    if (done && err.kind !== "cancelled") {
      // a failure after the first version landed: that version is the result
      const left = best?.errors ?? 0;
      return { ok: true, reply: reply || "Here's a design.", program: done.program, objects: done.objects, costUsd: money(), calls, passed: left === 0, issues: left, revised, runTag, handEdits: hand?.count ?? 0, ...(model ? { model } : {}) };
    }
    return {
      ok: false, kind: err.kind, message: err.message, committed: !!done, costUsd: money(), calls,
      ...(done ? { reply: reply || "Here's a design.", program: done.program, objects: done.objects } : {}),
    };
  }
}
