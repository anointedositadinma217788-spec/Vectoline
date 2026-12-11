// search/diversity.ts — keep finalists across diversity buckets (PDF §06
// step 4): the best of each family / light-dark bucket first, then the rest by
// score, so the finalists are real alternatives, not four copies of one idea.
import { PALETTES } from "../../../canvas/templates/kit/index";
import type { Genome } from "../layout/grammar";

export const bucketOf = (g: Genome) => `${g.family}:${g.palette !== "brand" && PALETTES[g.palette].dark ? "dark" : "light"}`;

export function diverse<T extends { g: Genome; score: number }>(pool: T[], n: number, perBucket = 1): T[] {
  const sorted = [...pool].sort((a, b) => b.score - a.score);
  const out: T[] = [];
  const count = new Map<string, number>();
  for (const c of sorted) {
    if (out.length >= n) break;
    const b = bucketOf(c.g);
    if ((count.get(b) ?? 0) >= perBucket) continue;
    count.set(b, (count.get(b) ?? 0) + 1);
    out.push(c);
  }
  for (const c of sorted) {
    if (out.length >= n) break;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}
