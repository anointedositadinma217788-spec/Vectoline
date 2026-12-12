// knowledge/composition.ts — the composition grammar's families (PDF §04):
// which aspect ratios and image roles each supports, and what it suits.
import type { Density, FamilyId, ImageRole } from "../blueprint/schema";

export const COMPOSITION_VERSION = 1;

export type Aspect = "tall" | "portrait" | "square" | "wide";
export const aspectOf = (w: number, h: number): Aspect => {
  const r = w / h;
  return r < 0.62 ? "tall" : r < 0.9 ? "portrait" : r <= 1.15 ? "square" : "wide";
};

export interface FamilyMeta {
  id: FamilyId;
  /** primitives it is built from (documentation for the director + tests) */
  primitives: string[];
  aspects: Aspect[];
  /** needs a photo to work */
  needsImage: boolean;
  /** densities it holds without crowding */
  density: Density[];
  /** variants the generator can pick (mirror, image side, band angle…) */
  variants: number;
}

export const FAMILY_META: Record<FamilyId, FamilyMeta> = {
  asymmetric: { id: "asymmetric", primitives: ["split layout", "full-bleed image", "offset column", "asymmetric balance"], aspects: ["tall", "portrait", "square", "wide"], needsImage: true, density: ["airy", "balanced", "dense"], variants: 4 },
  editorial: { id: "editorial", primitives: ["image band", "editorial columns", "hairline rules", "negative space"], aspects: ["tall", "portrait", "square"], needsImage: true, density: ["airy", "balanced", "dense"], variants: 3 },
  overlap: { id: "overlap", primitives: ["full-bleed image", "scrim", "layered panel", "hero focal point"], aspects: ["tall", "portrait", "square", "wide"], needsImage: true, density: ["airy", "balanced"], variants: 4 },
  typeled: { id: "typeled", primitives: ["oversized type", "negative space", "accent shape", "info bar"], aspects: ["tall", "portrait", "square", "wide"], needsImage: false, density: ["airy", "balanced", "dense"], variants: 4 },
  diagonal: { id: "diagonal", primitives: ["diagonal section", "framed image", "angled band"], aspects: ["tall", "portrait", "square", "wide"], needsImage: false, density: ["airy", "balanced"], variants: 4 },
  collage: { id: "collage", primitives: ["layered photos", "framed images", "offset depth", "type column"], aspects: ["tall", "portrait", "square", "wide"], needsImage: true, density: ["airy", "balanced"], variants: 3 },
  modular: { id: "modular", primitives: ["offset grid", "tiles", "framed image", "info modules"], aspects: ["tall", "portrait", "square"], needsImage: true, density: ["balanced", "dense"], variants: 3 },
};

export function familiesFor(aspect: Aspect, imageRole: ImageRole, hasPhoto: boolean): FamilyId[] {
  return (Object.keys(FAMILY_META) as FamilyId[]).filter((f) => {
    const m = FAMILY_META[f];
    return m.aspects.includes(aspect) && (!m.needsImage || (hasPhoto && imageRole !== "none"));
  });
}
