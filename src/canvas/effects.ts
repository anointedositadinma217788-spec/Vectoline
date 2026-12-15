// Effects tools (rail ▸ Effects ▸ Blur / Shadow): apply/clear the
// non-destructive object effects. Shared by the canvas click (CanvasViewport)
// and the options bar, so both paths checkpoint and clean up identically:
// one undo step per gesture, and only when something actually changes.
import { useDoc } from "../store/doc";
import { DEFAULT_BLUR, sanitizeBlur, sanitizeShadow, type Shadow, type VecObject } from "./types";

/** The shadow a Shadow-tool click applies when the user hasn't tuned one. */
export const EFFECT_DEFAULT_SHADOW: Shadow = { color: "#111214", dx: 0, dy: 6, blur: 10, opacity: 0.45 };

/**
 * The radius a Blur-tool click applies, from tool options that may be missing
 * or garbage (stale/partial state must never silently no-op a click):
 * a finite in-range value wins (explicit 0 = remove blur), anything else
 * sanitizes, and total garbage falls back to DEFAULT_BLUR.
 */
export function blurRadiusForClick(opts: { blurRadius?: unknown }): number {
  const v = opts?.blurRadius;
  if (typeof v !== "number" || !Number.isFinite(v)) return DEFAULT_BLUR;
  if (v === 0) return 0;
  return sanitizeBlur(v) ?? DEFAULT_BLUR;
}

const finiteOr = (v: unknown, fb: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fb;

/** The shadow a Shadow-tool click applies: per-field finite fallbacks to the
 *  defaults, then the shared sanitizer's clamps. Never null, never a no-op. */
export function shadowForClick(opts: {
  shadowDx?: unknown; shadowDy?: unknown; shadowBlur?: unknown; shadowOpacity?: unknown;
}): Shadow {
  const pct = finiteOr(opts?.shadowOpacity, (EFFECT_DEFAULT_SHADOW.opacity ?? 0.45) * 100);
  const candidate: Shadow = {
    color: EFFECT_DEFAULT_SHADOW.color,
    dx: finiteOr(opts?.shadowDx, EFFECT_DEFAULT_SHADOW.dx),
    dy: finiteOr(opts?.shadowDy, EFFECT_DEFAULT_SHADOW.dy),
    blur: finiteOr(opts?.shadowBlur, EFFECT_DEFAULT_SHADOW.blur),
    opacity: Math.min(100, Math.max(0, pct)) / 100,
  };
  return sanitizeShadow(candidate) ?? { ...EFFECT_DEFAULT_SHADOW };
}

/** Objects an effect may touch: alive, unlocked, visible, not a guide. */
export function effectTargets(ids: string[]): VecObject[] {
  const want = new Set(ids);
  return useDoc.getState().objects.filter(
    (o) => want.has(o.id) && !o.locked && !o.hidden && !o.guide,
  );
}

/** Remove one effect key from the given objects (key omitted, not undefined). */
function omitKey(ids: Set<string>, key: "blur" | "shadow") {
  useDoc.setState((s) => ({
    objects: s.objects.map((o) => {
      if (!ids.has(o.id)) return o;
      const rest = { ...o } as VecObject & Record<string, unknown>;
      delete rest[key];
      return rest as VecObject;
    }),
  }));
}

/**
 * Set (or, at radius 0, clear) blur on the objects. Returns true when anything
 * changed. `checkpoint` is false only for callers that already checkpointed
 * once for the gesture (the options bar's undoable number fields).
 */
export function applyBlur(ids: string[], radiusRaw: number, checkpoint = true): boolean {
  const radius = sanitizeBlur(radiusRaw);
  const targets = effectTargets(ids);
  if (radius === undefined) return clearBlur(ids, checkpoint);
  const changed = targets.filter((o) => o.blur !== radius);
  if (!changed.length) return false;
  if (checkpoint) useDoc.getState().checkpoint();
  useDoc.getState().updateObjects(changed.map((o) => ({ id: o.id, patch: { blur: radius } as Partial<VecObject> })));
  return true;
}

export function clearBlur(ids: string[], checkpoint = true): boolean {
  const changed = effectTargets(ids).filter((o) => o.blur);
  if (!changed.length) return false;
  if (checkpoint) useDoc.getState().checkpoint();
  omitKey(new Set(changed.map((o) => o.id)), "blur");
  return true;
}

/** Set (or clear, when the shadow sanitizes to null) a drop shadow. */
export function applyShadow(ids: string[], shadowRaw: unknown, checkpoint = true): boolean {
  const shadow = sanitizeShadow(shadowRaw);
  if (!shadow) return clearShadow(ids, checkpoint);
  const targets = effectTargets(ids);
  const changed = targets.filter((o) => JSON.stringify(o.shadow ?? null) !== JSON.stringify(shadow));
  if (!changed.length) return false;
  if (checkpoint) useDoc.getState().checkpoint();
  useDoc.getState().updateObjects(changed.map((o) => ({ id: o.id, patch: { shadow } as Partial<VecObject> })));
  return true;
}

export function clearShadow(ids: string[], checkpoint = true): boolean {
  const changed = effectTargets(ids).filter((o) => o.shadow);
  if (!changed.length) return false;
  if (checkpoint) useDoc.getState().checkpoint();
  omitKey(new Set(changed.map((o) => o.id)), "shadow");
  return true;
}
