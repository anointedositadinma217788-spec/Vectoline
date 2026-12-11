// knowledge/styles.ts — the style library (PDF §08): parameter ranges and
// forbidden combinations per style, never finished layouts. The search samples
// inside a style; the ranker scores how well a candidate keeps to it.
import type { PairId, PaletteId } from "../../../canvas/templates/kit/index";
import type { FamilyId, Mood, Motif } from "../blueprint/schema";

export const STYLES_VERSION = 1;

export interface Style {
  id: string;
  /** moods that call for this style (any match counts) */
  moods: Mood[];
  families: FamilyId[];
  pairs: PairId[];
  palettes: PaletteId[];
  motifs: Motif[];
  /** headline size multiplier range over the expression's base */
  scale: [number, number];
  /** alignment the style allows */
  align: ("left" | "center")[];
  /** combinations that break the style */
  avoid: { pairs?: PairId[]; motifs?: Motif[]; families?: FamilyId[] };
}

export const STYLES: Style[] = [
  { id: "brutalist-editorial", moods: ["bold", "dramatic", "energetic"], families: ["typeled", "modular", "asymmetric"], pairs: ["condensed", "impact", "heavy", "grotesk"], palettes: ["noir", "electric", "mono", "sunset"], motifs: ["stripes", "rule", "sticker"], scale: [1.05, 1.3], align: ["left"], avoid: { pairs: ["elegant", "luxe", "rounded"], motifs: ["blob", "wave"] } },
  { id: "quiet-luxury", moods: ["elegant", "luxury", "calm"], families: ["editorial", "asymmetric", "overlap"], pairs: ["elegant", "luxe", "fashion", "modern", "royal"], palettes: ["midnight", "sand", "cream", "espresso", "rose"], motifs: ["rule", "glow"], scale: [0.85, 1.05], align: ["center", "left"], avoid: { pairs: ["impact", "rounded", "tech"], motifs: ["sticker", "stripes", "dots"] } },
  { id: "warm-craft", moods: ["warm", "natural", "friendly", "retro"], families: ["editorial", "asymmetric", "overlap", "modular"], pairs: ["classic", "editorial", "vintage", "friendly"], palettes: ["cream", "espresso", "olive", "tangerine", "sage"], motifs: ["blob", "rule", "sticker", "wave"], scale: [0.9, 1.15], align: ["left", "center"], avoid: { pairs: ["tech"], motifs: ["stripes"] } },
  { id: "swiss-modern", moods: ["minimal", "professional", "techy"], families: ["modular", "asymmetric", "editorial", "typeled"], pairs: ["clean", "grotesk", "modern"], palettes: ["steel", "mono", "sky", "sand", "noir"], motifs: ["rule", "dots"], scale: [0.95, 1.2], align: ["left"], avoid: { pairs: ["vintage", "elegant"], motifs: ["blob", "sticker"] } },
  { id: "neo-tech", moods: ["techy", "dramatic", "energetic"], families: ["diagonal", "overlap", "typeled"], pairs: ["tech", "grotesk", "condensed"], palettes: ["electric", "midnight", "royal"], motifs: ["glow", "dots", "rings"], scale: [1, 1.25], align: ["left", "center"], avoid: { pairs: ["classic", "vintage", "rounded"], motifs: ["blob"] } },
  { id: "playful-pop", moods: ["playful", "friendly", "energetic"], families: ["diagonal", "modular", "typeled", "asymmetric"], pairs: ["friendly", "rounded", "heavy"], palettes: ["bubblegum", "lavender", "sunset", "coral", "sky"], motifs: ["sticker", "blob", "dots", "wave"], scale: [1, 1.25], align: ["left", "center"], avoid: { pairs: ["luxe", "royal", "fashion"] } },
  { id: "fresh-service", moods: ["professional", "friendly", "calm"], families: ["asymmetric", "editorial", "modular", "overlap"], pairs: ["clean", "friendly", "grotesk", "classic"], palettes: ["sky", "mint", "ocean", "steel", "coral"], motifs: ["rule", "blob", "wave", "dots"], scale: [0.95, 1.15], align: ["left"], avoid: { pairs: ["impact", "fashion"], motifs: ["stripes"] } },
  { id: "cinematic", moods: ["dramatic", "bold", "techy", "luxury"], families: ["overlap", "typeled", "diagonal"], pairs: ["condensed", "fashion", "impact", "tech"], palettes: ["noir", "midnight", "royal", "berry"], motifs: ["glow", "rule"], scale: [1.05, 1.3], align: ["center", "left"], avoid: { pairs: ["rounded", "friendly"], motifs: ["sticker", "blob", "dots"] } },
];

/** Styles matching the moods, best first (first mood weighs most). */
export function stylesFor(moods: Mood[]): Style[] {
  const scored = STYLES.map((s) => ({ s, v: moods.reduce((a, m, i) => a + (s.moods.includes(m) ? 3 - i : 0), 0) }));
  const hit = scored.filter((x) => x.v > 0).sort((a, b) => b.v - a.v).map((x) => x.s);
  return hit.length ? hit : [STYLES[6]];
}
