// ============================================================================
// scene.ts — scene graph v2: what the brain "sees" beyond raw boxes.
//
// Pure functions over summary views (no store, no DOM):
//   inferRoles(views, page)      -> role per view (bg/band/panel/headline/...)
//   regionMap(views, page)       -> 3x3 compact strings: occupancy, ground colour, roles
//   groupSummaries(views)        -> one entry per group (ref "g:<groupId>")
//   collapseForWire(views, ...)  -> fit huge canvases by collapsing whole groups
//   wireObject(view)             -> drop default-valued fields (token diet)
//
// Roles are HINTS for the model, never used to delete or restyle anything.
// ============================================================================

import type { CanvasObjectView } from "./summary";
import { pageFill } from "../canvas/pagePaint";

export type Role =
  | "bg" | "band" | "panel" | "button" | "rule" | "deco" | "image" | "chart"
  | "headline" | "sub" | "body" | "cta" | "label";

/** fill: the page background (pagePaint.ts) — what "nothing" behind a layer is */
export interface PageSize { w: number; h: number; fill?: string }

/** Wire form of an object view: identity always present, defaults omitted. */
export type WireObject = Record<string, unknown> & { i: number; id: string; kind: string };

export interface GroupView {
  /** ref the model uses to address the whole group */
  ref: string;
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  roles: string;
  /** true when members are not listed individually in objects[] */
  collapsed?: boolean;
}

const CTA = /(\b\d{3}[\s.-]\d{4}\b|@|www\.|\.(com|co|io|org|net|app|live|edu)\b|\b(call|book|order|shop|buy|register|apply|visit|tickets?|join|reserve|sign up|learn more|get started|download|rsvp)\b)/i;

const contains = (o: CanvasObjectView, px: number, py: number) => px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h;

/** Covers most of the page: a backdrop, not content. Mirrors summary/critic. */
export function isBackdropView(o: CanvasObjectView, page: PageSize): boolean {
  if (o.kind === "text") return false;
  const area = page.w * page.h;
  if (area <= 0 || o.w * o.h < area * 0.6) return false;
  const ix = Math.max(0, Math.min(page.w / 2, o.x + o.w) - Math.max(-page.w / 2, o.x));
  const iy = Math.max(0, Math.min(page.h / 2, o.y + o.h) - Math.max(-page.h / 2, o.y));
  return ix * iy >= area * 0.55;
}

/** Role per view index (same order as input). Cheap: O(texts × shapes). */
export function inferRoles(views: CanvasObjectView[], page: PageSize): Role[] {
  const roles: Role[] = new Array(views.length).fill("deco");
  const texts = views.map((v, k) => ({ v, k })).filter(({ v }) => v.kind === "text" && !v.hidden);
  const top = texts.reduce((m, { v }) => Math.max(m, v.fontSize ?? 0), 0);
  // charts expand to a group of bars/wedges + labels; mark members by name
  const chartGroups = new Set(views.filter((v) => /^chart/i.test(v.name) && v.g).map((v) => v.g as string));
  views.forEach((v, k) => {
    if (v.kind === "image") roles[k] = "image";
    else if (v.g && chartGroups.has(v.g)) roles[k] = "chart";
    else if (v.kind === "text") {
      const fs = v.fontSize ?? 0;
      const t = v.text ?? "";
      if (top > 0 && fs >= top * 0.8) roles[k] = "headline";
      else if (CTA.test(t)) roles[k] = "cta";
      else if (top > 0 && fs >= top * 0.45) roles[k] = "sub";
      else if (t.length <= 24 && t === t.toUpperCase() && /[A-Z]/.test(t)) roles[k] = "label";
      else roles[k] = "body";
    } else if (isBackdropView(v, page)) roles[k] = "bg";
    else if (v.kind === "line" || v.h <= 8 || v.w <= 8) roles[k] = "rule";
    else if (v.w >= page.w * 0.85 && v.h <= page.h * 0.45) roles[k] = "band";
  });
  // shapes sitting under text: panels, or buttons when they hold a CTA
  views.forEach((v, k) => {
    if (roles[k] !== "deco" || v.kind === "text" || v.hidden) return;
    let holds: Role | null = null;
    for (const { v: t, k: tk } of texts) {
      if (t.i <= v.i) continue; // text must be above the shape
      if (!contains(v, t.x + t.w / 2, t.y + t.h / 2)) continue;
      holds = roles[tk] === "cta" ? "button" : holds ?? "panel";
      if (holds === "button") break;
    }
    if (holds) roles[k] = holds === "button" && v.w * v.h < page.w * page.h * 0.12 ? "button" : "panel";
  });
  return roles;
}

const CELL_NAMES = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];

/** Topmost opaque paint at a point (views are in layer order). */
function groundAt(views: CanvasObjectView[], px: number, py: number, paper: string): string {
  for (let k = views.length - 1; k >= 0; k--) {
    const v = views[k];
    if (v.hidden || v.kind === "text" || v.kind === "line" || v.opacity < 80 || v.fill === "transparent") continue;
    if (!contains(v, px, py)) continue;
    if (v.kind === "image") return "photo";
    // gradient token "gradient(135:#aaa→#bbb)" → first stop, marked as a gradient
    const grad = /^gradient\(\d+:(#[0-9a-f]{3,6})/i.exec(v.fill);
    return grad ? `${grad[1]}(grad)` : v.fill;
  }
  return paper;
}

/** 3x3 page map: "top-left: 35% #1e293b headline,deco". ~350 chars total. */
export function regionMap(views: CanvasObjectView[], roles: Role[], page: PageSize): string[] {
  const out: string[] = [];
  const x0 = -page.w / 2;
  const y0 = -page.h / 2;
  const cw = page.w / 3;
  const ch = page.h / 3;
  const content = views.map((v, k) => ({ v, r: roles[k] })).filter(({ v, r }) => !v.hidden && r !== "bg");
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx0 = x0 + col * cw;
      const cy0 = y0 + row * ch;
      // occupancy: 6x6 sample grid against content boxes
      let hit = 0;
      for (let sy = 0; sy < 6; sy++) {
        for (let sx = 0; sx < 6; sx++) {
          const px = cx0 + ((sx + 0.5) * cw) / 6;
          const py = cy0 + ((sy + 0.5) * ch) / 6;
          if (content.some(({ v }) => contains(v, px, py))) hit++;
        }
      }
      const occ = Math.round((hit / 36) * 100);
      const ground = groundAt(views, cx0 + cw / 2, cy0 + ch / 2, pageFill(page));
      const here = new Set<string>();
      for (const { v, r } of content) {
        const mx = v.x + v.w / 2;
        const my = v.y + v.h / 2;
        if (mx >= cx0 && mx < cx0 + cw && my >= cy0 && my < cy0 + ch) here.add(r);
      }
      const what = here.size ? " " + [...here].slice(0, 4).join(",") : occ === 0 ? " empty" : "";
      out.push(`${CELL_NAMES[row * 3 + col]}: ${occ}% ${ground}${what}`);
    }
  }
  return out;
}

/** One entry per group, largest first. */
export function groupSummaries(views: CanvasObjectView[], roles: Role[]): GroupView[] {
  const by = new Map<string, number[]>();
  views.forEach((v, k) => {
    if (!v.g) return;
    const list = by.get(v.g) ?? [];
    list.push(k);
    by.set(v.g, list);
  });
  const out: GroupView[] = [];
  for (const [g, ks] of by) {
    if (ks.length < 2) continue;
    const xs = ks.map((k) => views[k]);
    const x = Math.min(...xs.map((v) => v.x));
    const y = Math.min(...xs.map((v) => v.y));
    const w = Math.max(...xs.map((v) => v.x + v.w)) - x;
    const h = Math.max(...xs.map((v) => v.y + v.h)) - y;
    const rc = new Map<string, number>();
    for (const k of ks) rc.set(roles[k], (rc.get(roles[k]) ?? 0) + 1);
    const rolesStr = [...rc.entries()].sort((a, b) => b[1] - a[1]).map(([r, c]) => (c > 1 ? `${r}x${c}` : r)).join(",");
    out.push({ ref: `g:${g}`, n: ks.length, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), roles: rolesStr });
  }
  return out.sort((a, b) => b.n - a.n);
}

/**
 * Fit a canvas into `max` wire entries by collapsing whole groups (largest
 * first, never one holding the selection). Returns the views to list and the
 * set of collapsed group ids. Remaining overflow is the caller's tail-trim.
 */
export function collapseForWire(views: CanvasObjectView[], groups: GroupView[], selected: Set<string>, max: number): { listed: CanvasObjectView[]; collapsed: Set<string> } {
  const collapsed = new Set<string>();
  let count = views.length;
  if (count <= max) return { listed: views, collapsed };
  const protectedGroups = new Set(views.filter((v) => v.g && selected.has(v.id)).map((v) => v.g as string));
  for (const g of groups) {
    if (count <= max) break;
    const id = g.ref.slice(2);
    if (protectedGroups.has(id)) continue;
    collapsed.add(id);
    count -= g.n;
  }
  return { listed: views.filter((v) => !v.g || !collapsed.has(v.g)), collapsed };
}

const AUTO_NAME = /^(rect(angle)?|ellipse|circle|line|polygon|star|text|path|image|shape|band|well|rule|headline|chart|bar|slice|dot)(\s*(copy|\d+))*$/i;

/** Drop default-valued fields: the model is told omitted = default. */
export function wireObject(v: CanvasObjectView): WireObject {
  const o: WireObject = { i: v.i, id: v.id, kind: v.kind };
  if (v.role) o.role = v.role;
  if (v.g) o.g = v.g;
  // compose recipe tail ("|band|steel-blue|…") travels in CANVAS.composition, not per object
  const name = v.name?.split("|")[0];
  if (name && !AUTO_NAME.test(name.trim()) && !(v.text && v.text.startsWith(name.slice(0, 12)))) o.name = name;
  o.x = v.x;
  o.y = v.y;
  o.w = v.w;
  o.h = v.h;
  o.cx = v.cx;
  if (v.rotation) o.rotation = v.rotation;
  o.fill = v.fill;
  if (v.stroke && v.stroke !== "none" && v.strokeWidth > 0) {
    o.stroke = v.stroke;
    o.strokeWidth = v.strokeWidth;
  }
  if (v.opacity !== 100) o.opacity = v.opacity;
  if (v.locked) o.locked = true;
  if (v.hidden) o.hidden = true;
  // rp/curve/onPath: without them the model re-added live repeats and arc text as copies
  for (const k of ["text", "fontFamily", "fontSize", "fontWeight", "nl", "rx", "sides", "points", "naturalW", "naturalH", "alt", "sh", "clip", "rp", "curve", "onPath"] as const) {
    if (v[k] !== undefined) o[k] = v[k];
  }
  if (v.wrapW != null) o.wrapW = v.wrapW;
  return o;
}
