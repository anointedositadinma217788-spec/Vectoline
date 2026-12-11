// Building a template for real use (preview, "Use template", File › New):
// templates measure their text with the live font metrics, so the faces they
// use must be loaded BEFORE the final build — otherwise every block is laid
// out in the fallback face and re-wraps (or shifts) when the font lands.
import type { VecObject } from "../types";
import { fontCss, fontDef } from "../text";
import { ensureFont } from "../fontLoader";
import { usedFaces } from "../embedFonts";
import { presetById, type PagePreset } from "./presets";
import type { Template } from "./index";
import { trackPhotoUse } from "../../stock/unsplash";

const FONT_WAIT_MS = 5000;

/** Load every face the objects use (catalog fonts from the CDN, bundled
 *  ones through document.fonts). Best-effort, never longer than 5 s. */
export async function loadTemplateFonts(objects: VecObject[]): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const { faces } = usedFaces(objects);
  const waits = faces.map((f) =>
    fontDef(f.family)?.remote
      ? ensureFont(f.family, f.weight)
      : document.fonts.load(`${f.weight} 32px ${fontCss(f.family)}`).catch(() => []),
  );
  let timer = 0;
  await Promise.race([
    Promise.allSettled(waits),
    new Promise<void>((r) => { timer = window.setTimeout(r, FONT_WAIT_MS); }),
  ]);
  window.clearTimeout(timer);
}

/** Build a template with its fonts loaded (one cheap probe build first). */
export async function buildTemplate(t: Template): Promise<{ objects: VecObject[]; preset: PagePreset } | null> {
  const preset = presetById(t.presetId);
  if (!preset) return null;
  try {
    await loadTemplateFonts(t.build(preset.w, preset.h));
    return { objects: t.build(preset.w, preset.h), preset };
  } catch {
    return null;
  }
}

/** Unsplash requires a "used" ping for every photo a user actually adopts. */
export function trackTemplatePhotos(objects: VecObject[]): void {
  const seen = new Set<string>();
  for (const o of objects) {
    if (o.kind !== "image" || o.asset?.provider !== "unsplash" || seen.has(o.asset.id)) continue;
    seen.add(o.asset.id);
    trackPhotoUse(o.asset.id);
  }
}
