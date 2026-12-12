// knowledge/typography.ts — headline treatments → font pairs, and the scale
// rules the solver uses (PDF §05). Versioned data, not finished layouts.
import type { PairId } from "../../../canvas/templates/kit/index";
import type { Expression, HeadlineTreatment, Mood } from "../blueprint/schema";

export const TYPOGRAPHY_VERSION = 1;

/** pairs that render each treatment, best first */
export const PAIRS_FOR: Record<HeadlineTreatment, PairId[]> = {
  "heavy-condensed": ["condensed", "impact", "heavy"],
  "elegant-serif": ["elegant", "luxe", "fashion", "modern"],
  "geometric-bold": ["clean", "grotesk", "heavy"],
  "friendly-rounded": ["friendly", "rounded", "clean"],
  "classic-serif": ["classic", "editorial", "vintage"],
  "tech-wide": ["tech", "grotesk", "clean"],
};

/** a pair that suits a mood even when the director picked another treatment */
export const PAIRS_FOR_MOOD: Partial<Record<Mood, PairId[]>> = {
  bold: ["condensed", "impact", "heavy"], energetic: ["impact", "condensed", "heavy"], dramatic: ["condensed", "fashion", "impact"],
  elegant: ["elegant", "luxe", "fashion"], luxury: ["luxe", "royal", "fashion"], calm: ["modern", "elegant", "editorial"],
  playful: ["friendly", "rounded"], friendly: ["friendly", "clean", "rounded"], warm: ["classic", "editorial", "vintage"],
  natural: ["editorial", "modern", "classic"], minimal: ["clean", "grotesk", "modern"], professional: ["clean", "grotesk", "classic"],
  techy: ["tech", "grotesk"], retro: ["vintage", "classic"],
};

/** the hand-lettered face for script kickers (one short phrase, never body copy) */
export const SCRIPT_FACE = { family: "Dancing Script", weight: 700 } as const;

/** display faces that only look right set in capitals */
export const CAPS_DISPLAY = new Set(["Anton", "Bebas Neue", "Archivo Black", "Cinzel", "Unbounded"]);

/** headline cap height as a fraction of the page's short side, per expression */
export const HEADLINE_SCALE: Record<Expression, [number, number]> = {
  oversized: [0.17, 0.27],
  standard: [0.12, 0.18],
  quiet: [0.095, 0.14],
};

/** modular type scale: headline → subhead → body → label (ratios of the headline) */
export const TYPE_RATIOS = { subhead: 0.4, body: 0.27, label: 0.2 };
/** never below these (fractions of the short side) — the gate's min size is 1.8 % */
export const MIN_SIZE = { body: 0.03, label: 0.026 };
