// variants.ts — free design alternatives (plan-jimoo-2, Pillar F).
// A compose result is a spec, so alternatives are a local recompile: same
// copy, different layout / palette / type. Zero provider calls.
import { PALETTES, TYPE_PAIRS } from "./tokens";
import type { ComposeSpec } from "./compose";

export interface Variant { label: string; spec: ComposeSpec }

interface PageLike { w: number; h: number; presetId?: string }

function layoutsFor(page: PageLike): string[] {
  if (page.presetId === "logo") return ["mark"];
  if (page.presetId === "bizcard") return ["card", "sidebar"];
  if (page.w > page.h * 1.25) return ["sidebar", "split", "magazine", "bento", "bold", "stack"];
  if (Math.abs(page.w - page.h) < page.w * 0.1) return ["split", "bento", "bold", "brutal", "stack", "frame", "band"];
  return ["band", "magazine", "bold", "bento", "split", "brutal", "frame", "stack"];
}

// curated neighbours: a contrasting-but-on-brand alternative for each palette
const PALETTE_ALT: Record<string, string> = {
  "ink-paper": "cream-black", "midnight-gold": "plum-peach", "forest-cream": "olive-bone", "ocean-sand": "steel-blue",
  "electric-night": "rose-noir", "citrus-pop": "mono-red", "berry-blush": "plum-peach", "slate-mint": "ocean-sand",
  "charcoal-lime": "electric-night", "navy-coral": "steel-blue", "terracotta-sand": "citrus-pop", "mono-red": "ink-paper",
  "cream-black": "ink-paper", "sky-sun": "citrus-pop", "plum-peach": "midnight-gold", "olive-bone": "forest-cream",
  "steel-blue": "navy-coral", "rose-noir": "electric-night",
  "cloud-dancer": "cream-black", "mocha-cream": "terracotta-sand", "matcha-sage": "forest-cream",
  "brutal-yellow": "risograph", "dopamine": "citrus-pop", "aurora": "electric-night",
  "chrome-ice": "steel-blue", "risograph": "brutal-yellow",
};
const TYPE_ALT: Record<string, string> = {
  grotesk: "swiss", condensed: "impact", editorial: "classic", classic: "editorial", impact: "condensed",
  swiss: "grotesk", friendly: "editorial", mono: "grotesk",
  "serif-grotesk": "editorial", "retro-tech": "mono", contrast: "condensed",
};

/** Up to 3 alternates that differ visibly from the spec the model chose. */
export function variantsOf(spec: ComposeSpec, page: PageLike): Variant[] {
  const out: Variant[] = [];
  const layouts = layoutsFor(page);
  const curLayout = spec.layout && layouts.includes(spec.layout) ? spec.layout : layouts[0];
  // a brand palette ("brand" / "brand~…") isn't a stock one: never swap it out
  const brand = !!spec.palette && !PALETTES[spec.palette];
  const pal = spec.palette && PALETTES[spec.palette] ? spec.palette : "ink-paper";
  const type = spec.type && TYPE_PAIRS[spec.type] ? spec.type : "grotesk";
  const otherLayouts = layouts.filter((l) => l !== curLayout);
  if (otherLayouts[0]) out.push({ label: `${otherLayouts[0]} layout`, spec: { ...spec, layout: otherLayouts[0] } });
  if (brand) out.push({ label: `${TYPE_ALT[type]} type`, spec: { ...spec, layout: curLayout, type: TYPE_ALT[type] } });
  else out.push({ label: `${PALETTE_ALT[pal]} palette`, spec: { ...spec, layout: curLayout, palette: PALETTE_ALT[pal] } });
  if (otherLayouts[1]) out.push({ label: `${otherLayouts[1]} · ${TYPE_ALT[type]}`, spec: { ...spec, layout: otherLayouts[1], type: TYPE_ALT[type] } });
  else out.push({ label: `${TYPE_ALT[type]} type`, spec: { ...spec, layout: curLayout, type: TYPE_ALT[type], mark: spec.mark === "circle" ? "square" : "circle" } });
  return out.slice(0, 3);
}
