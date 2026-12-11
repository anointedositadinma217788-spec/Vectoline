// evaluation/rank.ts — render one genome through the recording kit, run the
// technical gate, score it. A candidate that fails the gate scores 0 and is
// never shipped (PDF §07: "ship only gate-passing").
import { PALETTES, type Palette } from "../../../canvas/templates/kit/index";
import type { VecObject } from "../../../canvas/types";
import type { Blueprint } from "../blueprint/schema";
import { recordKit } from "../compiler/compileToKit";
import { brandPalette } from "../knowledge/colors";
import { renderGenome, type Genome, type Rendered } from "../layout/grammar";
import { aesthetics, weighted, type Breakdown } from "./aesthetics";
import { technicalCheck, type Technical } from "./technical";

export interface Candidate {
  g: Genome;
  score: number;
  breakdown: Breakdown | null;
  tech: Technical | null;
  objects: VecObject[];
  rendered: Rendered | null;
  program: () => string;
  /** how it came to be: "seed" or "mutate:<parent seed>" */
  lineage: string;
  error?: string;
}

export function paletteOf(g: Genome, bp: Blueprint): Palette {
  return g.palette === "brand" && bp.colors.primary ? brandPalette(bp.colors.primary, bp.colors.background === "dark") : PALETTES[g.palette === "brand" ? "cream" : g.palette];
}

export interface RankCtx {
  bp: Blueprint;
  page: { w: number; h: number };
  photoRank: string[];
  recent?: string[];
}

export function evaluate(g: Genome, x: RankCtx, lineage: string): Candidate {
  const pal = paletteOf(g, x.bp);
  const rec = recordKit(x.page.w, x.page.h, g.palette === "brand" ? pal : g.palette, g.pair);
  try {
    const rendered = renderGenome(rec.k, x.bp, g);
    const objects = rec.objects();
    const tech = technicalCheck(objects, x.page, x.bp, rendered);
    const breakdown = aesthetics({ objects, page: x.page, bp: x.bp, g, r: rendered, tech, photoRank: x.photoRank, recent: x.recent, paletteBg: pal.bg });
    // gate-failing candidates keep a tiny score so a timeout can still report the closest one
    const score = tech.pass ? weighted(breakdown) : Math.max(0, weighted(breakdown) / 100 - tech.errors.length - tech.missing.length);
    return { g, score, breakdown, tech, objects, rendered, program: () => rec.program(), lineage };
  } catch (e) {
    return { g, score: -1, breakdown: null, tech: null, objects: [], rendered: null, program: () => rec.program(), lineage, error: (e as Error)?.message ?? String(e) };
  }
}
