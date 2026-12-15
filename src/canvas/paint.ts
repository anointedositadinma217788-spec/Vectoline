// paint.ts — canonical gradient helpers (single source; viewport + export
// share these, no near-duplicates). v1: linear gradients on fill only.

import type { Gradient } from "./types";
import { isGradient, isShadow, sanitizeBlur, SHADOW_OPACITY, type Shadow } from "./types";

/** Stable def id per object (object ids are unique; addObject regens on hit). */
export function gradientId(rawId: string): string {
  return `vg-${String(rawId).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

function vector(angle?: number): [number, number, number, number] {
  const rad = ((((angle ?? 135) % 360) + 360) % 360 - 90) * (Math.PI / 180);
  const c = Math.cos(rad) / 2;
  const s = Math.sin(rad) / 2;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return [r(0.5 - c), r(0.5 - s), r(0.5 + c), r(0.5 + s)];
}

function stopsXml(g: Gradient): string {
  return [...g.stops]
    .sort((a, b) => a.offset - b.offset)
    .map((s) => `<stop offset="${s.offset}" stop-color="${s.color}"${typeof s.opacity === "number" && s.opacity < 1 ? ` stop-opacity="${Math.max(0, s.opacity)}"` : ""}/>`)
    .join("");
}

export function gradientDefXml(id: string, g: Gradient): string {
  if (g.type === "radial") return `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stopsXml(g)}</radialGradient>`;
  const [x1, y1, x2, y2] = vector(g.angle);
  return `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopsXml(g)}</linearGradient>`;
}

/** Unique defs for every gradient-filled object (viewport <defs> + export). */
export function collectGradientDefs(objects: { id: string; fill: unknown }[]): string {
  const seen = new Set<string>();
  let out = "";
  for (const o of objects) {
    if (!o || !isGradient(o.fill)) continue;
    const id = gradientId(o.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out += gradientDefXml(id, o.fill);
  }
  return out;
}

/** Renderable paint: url(#…) for gradients, passthrough for strings. */
export function resolveFill(fill: unknown, rawId: string): string {
  if (isGradient(fill)) return `url(#${gradientId(rawId)})`;
  return typeof fill === "string" ? fill : "none";
}

/** Stable filter id per object (mirrors gradientId). */
export function shadowFilterId(rawId: string): string {
  return `vs-${String(rawId).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

export function shadowDefXml(id: string, s: Shadow): string {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="${s.dx}" dy="${s.dy}" stdDeviation="${s.blur / 2}" flood-color="${esc(s.color)}" flood-opacity="${typeof s.opacity === "number" && Number.isFinite(s.opacity) ? Math.min(1, Math.max(0, s.opacity)) : SHADOW_OPACITY}"/></filter>`;
}

/** Unique defs for every shadowed object (viewport <defs> + export). */
export function collectShadowDefs(objects: { id: string; shadow?: unknown }[]): string {
  const seen = new Set<string>();
  let out = "";
  for (const o of objects) {
    if (!o || !isShadow(o.shadow)) continue;
    const id = shadowFilterId(o.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out += shadowDefXml(id, o.shadow);
  }
  return out;
}

/** Filter url for a shadowed object, or undefined. */
export function shadowFilterUrl(o: { id: string; shadow?: unknown }): string | undefined {
  return isShadow(o.shadow) ? `url(#${shadowFilterId(o.id)})` : undefined;
}

// ---- object blur (feGaussianBlur) + blur/shadow composition -----------------
// An object carries ONE `filter` attribute, so blur and shadow must share a
// single def when both are present: blur first, then the drop shadow chained
// off the blurred result. Shadow-only objects keep the historic def/id above
// byte-identical; any blur switches the object to the composed def.

/** Stable blur-filter id per object (mirrors shadowFilterId). */
export function blurFilterId(rawId: string): string {
  return `vb-${String(rawId).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

const stdDev = (radius: number) => Math.round((radius / 2) * 100) / 100;

/** The composed filter def for a blurred object (blur, then shadow if any). */
export function blurFilterDefXml(o: { id: string; blur?: unknown; shadow?: unknown }): string | null {
  const blur = sanitizeBlur(o.blur);
  if (blur === undefined) return null;
  const sh = isShadow(o.shadow) ? o.shadow : null;
  const shadowPrim = sh
    ? `<feDropShadow in="b" dx="${sh.dx}" dy="${sh.dy}" stdDeviation="${stdDev(sh.blur)}" flood-color="${sh.color.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" flood-opacity="${typeof sh.opacity === "number" && Number.isFinite(sh.opacity) ? Math.min(1, Math.max(0, sh.opacity)) : SHADOW_OPACITY}"/>`
    : "";
  return `<filter id="${blurFilterId(o.id)}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${stdDev(blur)}" result="b"/>${shadowPrim}</filter>`;
}

/** Unique defs for every blurred/filtered object (viewport <defs> + export). */
export function collectObjectFilterDefs(
  objects: { id: string; blur?: unknown; shadow?: unknown }[],
): string {
  const seen = new Set<string>();
  let out = "";
  for (const o of objects) {
    if (!o || typeof o.id !== "string") continue;
    const composed = blurFilterDefXml(o);
    const xml = composed ?? (isShadow(o.shadow) ? shadowDefXml(shadowFilterId(o.id), o.shadow) : null);
    if (!xml || seen.has(o.id)) continue;
    seen.add(o.id);
    out += xml;
  }
  return out;
}

/** The one filter url for an object (composed blur def wins over shadow-only). */
export function objectFilterUrl(o: { id: string; blur?: unknown; shadow?: unknown }): string | undefined {
  return sanitizeBlur(o.blur) !== undefined ? `url(#${blurFilterId(o.id)})` : shadowFilterUrl(o);
}
