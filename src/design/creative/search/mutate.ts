// search/mutate.ts — local moves on a finalist (PDF §06 step 5): headline
// size, crop, alignment, palette distribution, type treatment, variant.
// Mutations stay inside the search space (fonts already loaded, photos ranked).
import { PAIRS } from "../../../canvas/templates/kit/index";
import { FAMILY_META } from "../knowledge/composition";
import { CAPS_DISPLAY } from "../knowledge/typography";
import type { Genome } from "../layout/grammar";
import type { Rng, Space } from "./generate";

const MOVES = ["scale", "align", "variant", "palette", "pair", "photo", "motif", "offer", "accent", "split", "headStyle", "frame", "layer", "heroOffer"] as const;

export function mutate(g: Genome, sp: Space, r: Rng, seed: number): Genome {
  const m: Genome = { ...g, seed };
  const n = 1 + r.int(2);
  for (let i = 0; i < n; i++) {
    switch (r.pick(MOVES)) {
      case "scale": m.scale = Math.round(Math.max(0.75, Math.min(1.4, m.scale + r.range(-0.14, 0.14))) * 100) / 100; break;
      case "align": if (m.family !== "asymmetric" && m.family !== "modular") m.align = m.align === "left" ? "center" : "left"; break;
      case "variant": m.variant = (m.variant + 1 + r.int(FAMILY_META[m.family].variants - 1)) % FAMILY_META[m.family].variants; break;
      case "palette": m.palette = r.pick(sp.palettes); break;
      case "pair": m.pair = r.pick(sp.pairs); m.caps = CAPS_DISPLAY.has(PAIRS[m.pair].display) || m.caps; break;
      case "photo": if (sp.photos.length > 1 && m.photo) m.photo = r.pick(sp.photos); break;
      case "motif": m.motif = sp.motifs.length && r.chance(0.75) ? (r.pick(sp.motifs) === "sticker" ? null : r.pick(sp.motifs)) : null; break;
      case "offer": m.offer = r.pick(["pill", "badge", "text"] as const); break;
      case "accent": m.accentWord = !m.accentWord; break;
      case "headStyle": m.headStyle = r.pick(["single", "stack", "script"] as const); break;
      case "frame": m.frame = r.pick(["round", "arch", "circle", "blob", "pill", "rect"] as const); break;
      case "layer": m.layer = !!m.photo && !m.layer; break;
      case "heroOffer": m.heroOffer = !m.heroOffer; break;
      case "split": m.split = Math.round(Math.max(0.36, Math.min(0.56, m.split + r.range(-0.06, 0.06))) * 100) / 100; break;
    }
  }
  if (m.motif === "sticker") m.motif = null;
  return m;
}
