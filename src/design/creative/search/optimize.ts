// ============================================================================
// search/optimize.ts — the creative search funnel (PDF §06):
//   seeds (48) → reject hard failures → rank → 12 diverse → mutate ×2 →
//   re-rank → 4 diverse finalists → 1.
// Budgeted: past the deadline it stops and keeps the best so far.
// ============================================================================
import type { Blueprint } from "../blueprint/schema";
import { evaluate, type Candidate, type RankCtx } from "../evaluation/rank";
import { diverse } from "./diversity";
import { generate, genomeKey, rng, type Space } from "./generate";
import { mutate } from "./mutate";

export interface SearchOptions {
  seeds: number;
  keep: number;
  mutations: number;
  finalists: number;
  deadline: number;
  seed: number;
  /** give the event loop a turn every ~this many ms of work (browser: keep the UI alive) */
  yieldMs?: number;
}

export interface SearchResult {
  finalists: Candidate[];
  evaluated: number;
  passed: number;
  rejected: { key: string; why: string }[];
  timedOut: boolean;
}

const why = (c: Candidate) => c.error ? `error: ${c.error}` : [
  ...(c.tech?.errors.map((e) => e.code) ?? []), ...(c.tech?.missing.length ? ["missing"] : []), ...(c.tech?.overflow ? ["overflow"] : []), ...(c.tech?.unknownFonts.length ? ["font"] : []),
].join(",");

export async function search(bp: Blueprint, sp: Space, x: RankCtx, o: SearchOptions): Promise<SearchResult> {
  const now = () => Date.now();
  const pool: Candidate[] = [];
  const rejected: SearchResult["rejected"] = [];
  const seen = new Set<string>();
  let timedOut = false;
  let slice = now();
  const breathe = async () => {
    if (o.yieldMs && now() - slice > o.yieldMs) {
      await new Promise((res) => setTimeout(res, 0));
      slice = now();
    }
  };
  const run = (g: Candidate["g"], lineage: string) => {
    const key = `${genomeKey(g)}/${g.scale}/${g.motif}/${g.accentWord}/${g.split}`;
    if (seen.has(key)) return;
    seen.add(key);
    const c = evaluate(g, x, lineage);
    if (c.tech?.pass) pool.push(c);
    else rejected.push({ key: genomeKey(g), why: why(c) });
  };

  for (const g of generate(bp, sp, o.seeds, o.seed)) {
    if (now() > o.deadline) { timedOut = true; break; }
    run(g, "seed");
    await breathe();
  }
  const r = rng(o.seed ^ 0x9e3779b9);
  const parents = diverse(pool, o.keep, 2);
  let mseed = o.seed + 10_000;
  for (const p of parents) {
    for (let i = 0; i < o.mutations; i++) {
      if (now() > o.deadline) { timedOut = true; break; }
      run(mutate(p.g, sp, r, ++mseed), `mutate:${p.g.seed}`);
      await breathe();
    }
  }
  return { finalists: diverse(pool, o.finalists, 1), evaluated: seen.size, passed: pool.length, rejected, timedOut };
}
