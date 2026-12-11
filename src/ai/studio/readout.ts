// ============================================================================
// readout.ts — "what your code drew" (tasks/plan-2026-11-07-studio-everywhere.md,
// Phase 1). A compact text map of a design in PAGE px (top-left origin, the
// space the program speaks), one line per visible object in paint order, each
// tied to the kit call and program line that drew it:
//
//   #pab_5 k.head L9  text 86,140 908×210  Playfair Display 96/700 #1b1b1b left  "Summer sale"
//
// The model gets it on every repair, edit and look turn, so it fixes and edits
// from facts ("my headline ends at y 350, the photo starts at y 330") instead
// of guessing where its code put things. Objects that no program line drew
// (the user's own additions) are marked as such. Pure: no DOM, no fetch.
// ============================================================================
import { isGradient, type TextObj, type VecObject } from "../../canvas/types";
import { PHOTOS } from "../../canvas/templates/kit/index";
import { gateDesign, formatIssues, type GateIssue } from "../../design/gate";
import type { ProgramOrigin } from "../program/index";

export interface ReadoutPage { w: number; h: number; fill?: string }

let photoKeys: Map<string, string> | null = null;
const keyOfSrc = (src: string) => (photoKeys ??= new Map(PHOTOS.map((p) => [p.full, p.key]))).get(src);

const n = (v: number) => Math.round(v);
const clip = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

function paint(o: VecObject): string {
  const f = (o as { fill?: unknown }).fill;
  if (isGradient(f as never)) {
    const g = f as { type?: string; stops: { color: string }[] };
    return `${g.type === "radial" ? "radial" : "linear"}(${g.stops.map((s) => s.color).join("→")})`;
  }
  return typeof f === "string" ? f : "";
}

/** One object → one line (page px). */
function line(o: VecObject, page: ReadoutPage, origin: ProgramOrigin | undefined, byId: Map<string, VecObject>): string {
  const x0 = -page.w / 2, y0 = -page.h / 2;
  const box = `${n(o.x - x0)},${n(o.y - y0)} ${n(o.w)}×${n(o.h)}`;
  const from = origin ? `${origin.call}${origin.line ? ` L${origin.line}` : ""}` : "not in your code (added by the user)";
  const bits: string[] = [`#${o.id}`, from, o.kind === "image" ? "photo" : o.kind, box];
  if (o.rotation) bits.push(`rot ${n(o.rotation)}°`);
  if (o.opacity < 100) bits.push(`opacity ${n(o.opacity)}`);
  if (o.kind === "text") {
    const t = o as TextObj;
    bits.push(`${t.fontFamily} ${Math.round(t.fontSize * 10) / 10}/${t.fontWeight}`, paint(t), t.align ?? "left");
    if (t.lines?.length > 1) bits.push(`${t.lines.length} lines`);
    bits.push(JSON.stringify(clip(t.text, 60)));
  } else if (o.kind === "image") {
    const src = (o as { src?: string }).src ?? "";
    bits.push(keyOfSrc(src) ? `"${keyOfSrc(src)}"` : "photo");
  } else {
    const p = paint(o);
    if (p) bits.push(p);
    const rx = (o as { rx?: number }).rx;
    if (rx) bits.push(`rx ${n(rx)}`);
    if (o.shadow) bits.push("shadow");
    if (o.name && o.name !== o.kind) bits.push(JSON.stringify(clip(o.name, 30)));
  }
  if (o.clip) {
    const f = byId.get(o.clip.frameId);
    bits.push(`clipped to #${o.clip.frameId}${f ? "" : " (missing)"}`);
  }
  return bits.filter(Boolean).join("  ");
}

export interface ReadoutOptions {
  /** most object lines (default 90; the rest are summarised) */
  max?: number;
  /** add the gate's warnings (blanks, repeats, near-misses) as a closing list */
  warnings?: boolean;
  /** gate issues already computed for this design (else computed here) */
  issues?: GateIssue[];
}

/** The text map of a design. `origins` come from the program run (ids → kit
 *  call + line); anything without one is the user's own object. */
export function readout(objects: readonly VecObject[], page: ReadoutPage, origins: Record<string, ProgramOrigin> = {}, opts: ReadoutOptions = {}): string {
  const max = opts.max ?? 90;
  const byId = new Map(objects.map((o) => [o.id, o]));
  const vis = objects.filter((o) => !o.hidden && !o.guide);
  const head = `Page ${n(page.w)}×${n(page.h)} px (x 0..${n(page.w)}, y 0..${n(page.h)}); safe margin ${n(Math.min(page.w, page.h) * 0.025)} px. Objects in paint order (later = on top): #id  kit call + program line  kind  x,y w×h  details`;
  const rows = vis.slice(0, max).map((o) => line(o, page, origins[o.id], byId));
  if (vis.length > max) rows.push(`… and ${vis.length - max} more objects`);
  const parts = [head, ...rows];
  if (opts.warnings) {
    const issues = (opts.issues ?? gateDesign([...objects], { w: page.w, h: page.h, ...(page.fill ? { fill: page.fill } : {}) })).filter((i) => i.severity === "warn" && i.code !== "unframed-photo");
    if (issues.length) parts.push(`\nWEAK SPOTS the checker found (judge each; fix the real ones):\n${formatIssues(issues, 8)}`);
  }
  return parts.join("\n");
}

/** Warnings worth a tidy pass when no look step will see the design. */
export const TIDY_CODES = new Set(["duplicate", "empty-card", "dead-zone", "empty-text"]);
export function tidyIssues(objects: readonly VecObject[], page: ReadoutPage): GateIssue[] {
  return gateDesign([...objects], { w: page.w, h: page.h, ...(page.fill ? { fill: page.fill } : {}) }).filter((i) => i.severity === "warn" && TIDY_CODES.has(i.code));
}
