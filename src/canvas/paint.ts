// paint.ts — canonical gradient helpers (single source; viewport + export
// share these, no near-duplicates). v1: linear gradients on fill only.

import type { Gradient } from "./types";
import { isGradient, isShadow, SHADOW_OPACITY, type Shadow } from "./types";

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
