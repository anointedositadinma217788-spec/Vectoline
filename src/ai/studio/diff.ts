// What the user changed by hand on a Studio design (plan-2026-11-07 §Phase 3).
// `base` = the stored program re-run with its own tag (the exact objects Studio
// committed), `canvas` = what is on the canvas now. Both are compared by id on
// a fixed field list, with a 0.5 px tolerance, and the differences are turned
// into plain lines for the edit prompt, plus the facts the gate re-checks
// (typed texts must survive, deleted texts must not come back).
import type { VecObject } from "../../canvas/types";
import { isProgramObject } from "./base";

export interface HandChanges {
  /** one line per change, for the prompt ("" = none) */
  text: string;
  count: number;
  /** texts the user typed by hand: the edited design must still contain them */
  typed: string[];
  /** texts of program objects the user deleted: must not come back */
  deleted: string[];
  /** false when most of the design "changed" (kit drift, a different run):
   *  the lines would be noise, so nothing is sent */
  reliable: boolean;
}

const NONE: HandChanges = { text: "", count: 0, typed: [], deleted: [], reliable: true };
const EPS = 0.5;

const short = (s: string, n = 60) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const r = (n: number) => Math.round(n);
const val = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? null));

/** "headline "Summer Sale"" / "photo" / "rect #ff0000" — how a line names an object. */
export function describe(o: VecObject): string {
  if (o.kind === "text") return `text "${short(o.text, 40)}"`;
  const fill = typeof o.fill === "string" && o.fill !== "none" ? ` ${o.fill}` : "";
  const name = o.name && !/^(rect|ellipse|path|image|text|line|polygon|star)\s*\d*$/i.test(o.name) ? ` (${short(o.name, 30)})` : "";
  return `${o.kind === "image" ? "photo" : o.kind}${o.kind === "image" ? "" : fill}${name}`;
}

const place = (o: VecObject) => `at ${r(o.x)},${r(o.y)} ${r(o.w)}×${r(o.h)}`;

function changesOf(a: VecObject, b: VecObject): string[] {
  const out: string[] = [];
  const A = a as unknown as Record<string, unknown>;
  const B = b as unknown as Record<string, unknown>;
  if (a.kind === "text" && b.kind === "text" && a.text !== b.text) out.push(`text → "${short(b.text, 120)}"`);
  const dx = b.x - a.x, dy = b.y - a.y;
  const moved = Math.abs(dx) > EPS || Math.abs(dy) > EPS;
  const sized = Math.abs(b.w - a.w) > EPS || Math.abs(b.h - a.h) > EPS;
  if (sized) out.push(`resized ${r(a.w)}×${r(a.h)} → ${r(b.w)}×${r(b.h)}`);
  if (moved) out.push(`moved to ${r(b.x)},${r(b.y)} (${dx >= 0 ? "+" : ""}${r(dx)}, ${dy >= 0 ? "+" : ""}${r(dy)})`);
  if (Math.abs((b.rotation ?? 0) - (a.rotation ?? 0)) > 0.5) out.push(`rotated to ${r(b.rotation)}°`);
  if (val(a.fill) !== val(b.fill)) out.push(`fill → ${short(val(b.fill), 80)}`);
  if (a.stroke !== b.stroke || Math.abs((b.strokeWidth ?? 0) - (a.strokeWidth ?? 0)) > 0.1) out.push(`stroke → ${b.stroke} ${b.strokeWidth}px`);
  if (Math.abs((b.opacity ?? 100) - (a.opacity ?? 100)) > 0.5) out.push(`opacity → ${r(b.opacity)}%`);
  if (!!a.hidden !== !!b.hidden) out.push(b.hidden ? "hidden" : "shown");
  if (val(a.shadow) !== val(b.shadow)) out.push(b.shadow ? `shadow → ${short(val(b.shadow), 80)}` : "shadow removed");
  for (const k of ["fontSize", "fontWeight", "fontFamily", "align", "letterSpacing", "rx", "src", "d"]) {
    if (!(k in A) && !(k in B)) continue;
    if (val(A[k]) === val(B[k])) continue;
    if (typeof A[k] === "number" && typeof B[k] === "number" && Math.abs((A[k] as number) - (B[k] as number)) < 0.05) continue;
    if (k === "src") out.push("photo replaced");
    else if (k === "d") out.push("shape reshaped");
    else out.push(`${k} → ${short(val(B[k]), 40)}`);
  }
  return out;
}

/** The user's hand edits since `base` ran (both for the same tag). */
export function handChanges(base: readonly VecObject[], canvas: readonly VecObject[], tag: string, cap = 30): HandChanges {
  if (!base.length) return NONE;
  const now = new Map(canvas.map((o) => [o.id, o]));
  const lines: string[] = [];
  const typed: string[] = [];
  const deleted: string[] = [];
  let changed = 0;
  for (const a of base) {
    const b = now.get(a.id);
    if (!b) {
      changed++;
      lines.push(`- deleted ${describe(a)}`);
      // only distinctive texts, and only when no other object still shows it
      const t = a.kind === "text" ? a.text.trim() : "";
      if (t.length >= 4 && !canvas.some((o) => o.kind === "text" && o.text.includes(t))) deleted.push(t);
      continue;
    }
    const c = changesOf(a, b);
    if (!c.length) continue;
    changed++;
    lines.push(`- ${describe(a)}: ${c.join("; ")}`);
    if (a.kind === "text" && b.kind === "text" && a.text !== b.text && b.text.trim()) typed.push(b.text.trim());
  }
  // objects the user added are kept on the canvas as they are; the prompt
  // only needs to know they exist (so the design leaves room for them)
  for (const o of canvas) {
    if (o.hidden || isProgramObject(o, tag) || o.guide) continue;
    lines.push(`- the user added ${describe(o)} ${place(o)} (it stays on the canvas outside the program — keep that area clear)`);
  }
  if (changed > Math.max(3, base.length / 2)) return { ...NONE, reliable: false };
  if (!lines.length) return NONE;
  const shown = lines.slice(0, cap);
  if (lines.length > cap) shown.push(`- …and ${lines.length - cap} more`);
  return { text: shown.join("\n"), count: lines.length, typed, deleted, reliable: true };
}

/** The selection, in words the model can map onto its program. */
export function describeSelection(canvas: readonly VecObject[], ids: readonly string[], cap = 8): string {
  const sel = new Set(ids);
  const picked = canvas.filter((o) => sel.has(o.id));
  if (!picked.length) return "";
  const lines = picked.slice(0, cap).map((o) => `- ${describe(o)} ${place(o)}${o.kind === "text" ? `, ${r(o.fontSize)}px ${o.fontFamily}` : ""}`);
  if (picked.length > cap) lines.push(`- …and ${picked.length - cap} more`);
  return lines.join("\n");
}

/** The edit dropped the user's hand edits: issues for a repair turn. */
export function keptEditIssues(objects: readonly VecObject[], ch: HandChanges): string {
  if (!ch.typed.length && !ch.deleted.length) return "";
  const texts = objects.filter((o) => o.kind === "text").map((o) => (o as { text: string }).text.replace(/\s+/g, " ").trim());
  const has = (s: string) => {
    const n = s.replace(/\s+/g, " ").trim();
    return texts.some((t) => t.includes(n));
  };
  const out: string[] = [];
  for (const t of ch.typed) if (!has(t)) out.push(`[user-edit] The user typed "${short(t, 120)}" by hand — it must stay in the design exactly.`);
  for (const t of ch.deleted) if (has(t) && !ch.typed.some((x) => x.includes(t))) out.push(`[user-edit] The user deleted "${short(t, 80)}" — don't bring it back.`);
  return out.map((s, i) => `${i + 1}. ${s}`).join("\n");
}
