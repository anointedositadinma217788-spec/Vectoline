// blueprint/tidy.ts — content hygiene shared by the director path and the
// offline reading: no fact printed twice (judge: "redundant, repeating the
// offer"), and no meta-text about the format ("PRODUCT LAUNCH POSTER") unless
// the brief itself quotes it.
import type { BlueprintContent } from "./schema";

const META = /\b(?:poster|flyer|instagram|facebook|linkedin|youtube|thumbnail|banner|story|social post|cover photo|template|design)\b/i;
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%$]+/gu, " ").trim();

export function tidyContent(c: BlueprintContent, brief: string, quotes: string[]): BlueprintContent {
  const quoted = (s: string) => quotes.some((q) => key(q) === key(s) || key(q).includes(key(s)));
  const isMeta = (s: string) => META.test(s) && !quoted(s) && !brief.includes(`"${s}"`);
  const out: BlueprintContent = { ...c };
  // meta-text: drop it from labels / support copy; a meta headline gives way to the quote or the brand
  for (const k of ["eyebrow", "subhead", "body"] as const) if (out[k] && isMeta(out[k]!)) delete out[k];
  if (isMeta(out.headline)) out.headline = quotes[0] ?? out.brand ?? out.subhead ?? out.headline;

  // an offer that restates the whole (unquoted) headline and adds to it is the
  // fuller fact: it becomes the headline instead of repeating it below
  if (out.offer && !quoted(out.headline) && key(out.offer) !== key(out.headline) && key(out.offer).includes(key(out.headline)) && out.offer.trim().split(/\s+/).length <= 9) {
    out.headline = out.offer;
    delete out.offer;
  }

  // duplicates: a fact already said by a more prominent role goes (headline > subhead > offer > cta > details > contact > items)
  const said: string[] = [];
  const covered = (s: string) => said.some((p) => p === key(s) || (key(s).length >= 4 && p.includes(key(s))));
  const keep = (s: string | undefined) => { if (!s) return undefined; if (covered(s)) return undefined; said.push(key(s)); return s; };
  said.push(key(out.headline));
  if (out.brand && key(out.brand) === key(out.headline)) delete out.brand;
  out.subhead = keep(out.subhead);
  out.offer = keep(out.offer);
  out.cta = keep(out.cta);
  out.eyebrow = out.eyebrow && covered(out.eyebrow) ? undefined : out.eyebrow;
  out.body = out.body && covered(out.body) ? undefined : out.body;
  for (const k of ["details", "contact", "items"] as const) {
    const list = (out[k] ?? []).filter((s) => keep(s) !== undefined);
    if (list.length) out[k] = list;
    else delete out[k];
  }
  for (const k of Object.keys(out) as (keyof BlueprintContent)[]) if (out[k] === undefined) delete out[k];
  return out;
}
