// ============================================================================
// search/generate.ts — seeded candidate generation (PDF §06 step 2). Every
// discrete choice (family, variant, palette, pair, photo, motif, treatment)
// is sampled INSIDE the knowledge library's ranges for the blueprint's moods,
// so candidates differ in structure, not in random noise.
// ============================================================================
import { PALETTES, PAIRS, type PairId, type PaletteId } from "../../../canvas/templates/kit/index";
import type { Blueprint, FamilyId, Motif } from "../blueprint/schema";
import { aspectOf, FAMILY_META, familiesFor } from "../knowledge/composition";
import { palettesFor } from "../knowledge/colors";
import { stylesFor, type Style } from "../knowledge/styles";
import { CAPS_DISPLAY, PAIRS_FOR, PAIRS_FOR_MOOD } from "../knowledge/typography";
import type { Genome } from "../layout/grammar";

/** mulberry32: small, fast, seedable */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    chance: (p: number) => next() < p,
  };
}
export type Rng = ReturnType<typeof rng>;

/** weighted pick from a ranked list (first items likelier) */
const ranked = <T>(r: Rng, arr: readonly T[]): T => arr[Math.min(arr.length - 1, Math.floor(arr.length * r.next() ** 1.8))];

export interface Space {
  styles: Style[];
  families: FamilyId[];
  pairs: PairId[];
  palettes: (PaletteId | "brand")[];
  photos: string[];
  motifs: Motif[];
}

/** The search space for a blueprint and page (everything a candidate may use). */
export function spaceFor(bp: Blueprint, page: { w: number; h: number }, photoKeys: string[]): Space {
  const styles = stylesFor(bp.direction.mood).slice(0, 3);
  const aspect = aspectOf(page.w, page.h);
  const hasPhoto = photoKeys.length > 0 && bp.composition.imageRole !== "none";
  const families = familiesFor(aspect, bp.composition.imageRole, hasPhoto);
  const avoidPairs = new Set(styles[0].avoid.pairs ?? []);
  const pairs = [...new Set<PairId>([
    ...PAIRS_FOR[bp.typography.headline],
    ...styles.flatMap((s) => s.pairs),
    ...bp.direction.mood.flatMap((m) => PAIRS_FOR_MOOD[m] ?? []),
  ])].filter((p) => !avoidPairs.has(p)).slice(0, 7);
  const byMood = palettesFor(bp.direction.mood, bp.colors.background);
  const wantDark = bp.colors.background === "dark";
  const styled = styles.flatMap((s) => s.palettes).filter((p) => PALETTES[p].dark === wantDark || bp.colors.background === "color");
  const palettes: (PaletteId | "brand")[] = [...(bp.colors.primary ? ["brand" as const] : []), ...new Set([...byMood.slice(0, 4), ...styled])].slice(0, 7);
  const motifs = [...new Set<Motif>([...bp.motifs, ...styles[0].motifs])].filter((m) => !(styles[0].avoid.motifs ?? []).includes(m));
  return { styles, families: families.length ? families : ["typeled"], pairs: pairs.length ? pairs : ["clean"], palettes, photos: hasPhoto ? photoKeys.slice(0, 3) : [], motifs };
}

const SCRIPT_MOODS = new Set<string>(["warm", "playful", "elegant", "friendly", "natural", "luxury", "romantic", "cozy"]);
const FRAMES = ["round", "round", "arch", "circle", "blob", "pill", "rect"] as const;

export function randomGenome(bp: Blueprint, sp: Space, r: Rng, seed: number): Genome {
  const style = ranked(r, sp.styles);
  const preferred = bp.composition.families.filter((f) => sp.families.includes(f));
  const styled = style.families.filter((f) => sp.families.includes(f));
  const family = r.chance(0.5) && preferred.length ? r.pick(preferred) : styled.length && r.chance(0.7) ? r.pick(styled) : r.pick(sp.families);
  const pairPool = style.pairs.filter((p) => sp.pairs.includes(p));
  const pair = r.chance(0.55) ? ranked(r, sp.pairs) : pairPool.length ? r.pick(pairPool) : ranked(r, sp.pairs);
  const palette = sp.palettes[0] === "brand" && r.chance(0.5) ? "brand" : ranked(r, sp.palettes);
  const align = family === "asymmetric" || family === "modular" || family === "editorial" && r.chance(0.6) ? "left" : r.pick(style.align);
  const needsPhoto = FAMILY_META[family].needsImage;
  const photo = sp.photos.length && (needsPhoto || r.chance(0.55)) ? ranked(r, sp.photos) : null;
  const motif = r.chance(0.7) && sp.motifs.length ? r.pick(sp.motifs) : null;
  const offer = !bp.content.offer ? "pill" : motif === "sticker" || r.chance(0.3) ? "badge" : r.chance(0.7) ? "pill" : "text";
  const caps = CAPS_DISPLAY.has(PAIRS[pair].display) || (bp.direction.energy === "high" && r.chance(0.5));
  // expressive type + layered imagery (round 2)
  const warm = bp.direction.mood.some((m) => SCRIPT_MOODS.has(m));
  const headStyle = r.chance(warm ? 0.35 : 0.08) ? "script" : r.chance(0.28) ? "stack" : "single";
  const heroOffer = !!bp.content.offer && /^([$€£]\s?\d|\d[\d.,]*\s?%)/.test(bp.content.offer.trim()) && r.chance(0.5);
  const frame = r.pick(FRAMES);
  const layer = !!photo && r.chance(0.4);
  const photo2 = photo && sp.photos.length > 1 && (family === "collage" || r.chance(0.2)) ? sp.photos.find((p) => p !== photo) ?? null : null;
  return {
    headStyle, heroOffer, frame, layer, photo2,
    family, variant: r.int(FAMILY_META[family].variants), palette, pair, style: style.id,
    scale: Math.round(r.range(style.scale[0], style.scale[1]) * 100) / 100, align, photo, motif: motif === "sticker" ? null : motif,
    offer, caps, accentWord: r.chance(0.5), split: Math.round(r.range(0.38, 0.55) * 100) / 100, seed,
  };
}

export function generate(bp: Blueprint, sp: Space, n: number, seed: number): Genome[] {
  const r = rng(seed);
  const out: Genome[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const g = randomGenome(bp, sp, r, seed + i);
    const key = genomeKey(g);
    if (seen.has(key)) continue; // reject near-duplicate structures
    seen.add(key);
    out.push(g);
  }
  return out;
}

/** structure identity: two genomes with the same key are near-duplicates */
export const genomeKey = (g: Genome) => `${g.family}/${g.variant}/${g.palette}/${g.pair}/${g.photo ?? "-"}/${g.align}/${g.offer}/${g.headStyle ?? "single"}/${g.frame ?? "round"}`;
