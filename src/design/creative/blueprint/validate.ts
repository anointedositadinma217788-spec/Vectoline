// blueprint/validate.ts — structural check of a (normalized) Blueprint. The
// engine refuses to design from one that fails: a missing headline or a fact
// the brief never stated is a hard error, not a style choice.
import { FAMILIES, MOODS, type Blueprint } from "./schema";
import { factsGrounded } from "./normalize";

export function validateBlueprint(bp: Blueprint, brief?: string): string[] {
  const errs: string[] = [];
  if (bp.version !== 1) errs.push(`unsupported blueprint version ${bp.version}`);
  if (!bp.content?.headline?.trim()) errs.push("content.headline is required");
  if (!bp.direction?.mood?.length || bp.direction.mood.some((m) => !(MOODS as readonly string[]).includes(m))) errs.push("direction.mood needs 1–3 known moods");
  if (!bp.composition?.families?.length || bp.composition.families.some((f) => !(FAMILIES as readonly string[]).includes(f))) errs.push("composition.families needs 1–3 known families");
  if (bp.colors?.primary && !/^#[0-9a-f]{6}$/i.test(bp.colors.primary)) errs.push("colors.primary must be #rrggbb");
  if (brief) {
    for (const [k, v] of Object.entries(bp.content)) {
      for (const s of Array.isArray(v) ? v : [v]) if (typeof s === "string" && !factsGrounded(s, brief)) errs.push(`content.${k} states a fact the brief does not: "${s}"`);
    }
  }
  return errs;
}
