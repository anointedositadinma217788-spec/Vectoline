// glide.ts — changes you didn't drag glide instead of teleporting
// (tasks/plan-2026-11-02-feel.md, FX.9–FX.12). Installed by the canvas as the
// store's glide hook: it applies the change in one synchronous render, then
// animates the difference on the DOM with FLIP —
//   moved / resized / rotated objects slide from their old box to the new one,
//   new objects fade + rise in (staggered in reading order for batch inserts),
//   removed objects fade out as ghosts (copies in an overlay; the document is
//   already final), a group/ungroup flashes the selection once.
// Capped at 60 objects (bigger changes apply instantly); Motion "off" = instant.
import { flushSync } from "react-dom";
import { setGlideHook, useDoc, type GlideOpts } from "../store/doc";
import type { VecObject } from "./types";
import { byIdOf } from "./objectIndex";
import { DUR, claimNode, easeOutCubic, motionLevel, releaseNode, tween } from "./motion";

export const GLIDE_MAX = 60;

interface Geo { x: number; y: number; w: number; h: number; r: number }
const geoOf = (o: VecObject): Geo => ({ x: o.x, y: o.y, w: o.w, h: o.h, r: o.rotation || 0 });
const sameGeo = (a: Geo, b: Geo) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.r === b.r;

/** What changed between two object lists (pure; tested). */
export function diffObjects(before: VecObject[], after: VecObject[]) {
  const b = byIdOf(before), a = byIdOf(after);
  const moved: { id: string; from: Geo; to: Geo }[] = [];
  const added: VecObject[] = [];
  const removed: VecObject[] = [];
  for (const o of after) {
    const p = b.get(o.id);
    if (!p) added.push(o);
    else if (p !== o) {
      const from = geoOf(p), to = geoOf(o);
      if (!sameGeo(from, to)) moved.push({ id: o.id, from, to });
    }
  }
  for (const o of before) if (!a.has(o.id)) removed.push(o);
  return { moved, added, removed };
}

/** SVG transform that draws an object now at `to` as if at `from`, blended by k (1 → from, 0 → to). */
export function glideTransform(from: Geo, to: Geo, k: number): string {
  const fcx = from.x + from.w / 2, fcy = from.y + from.h / 2;
  const tcx = to.x + to.w / 2, tcy = to.y + to.h / 2;
  const cx = tcx + (fcx - tcx) * k, cy = tcy + (fcy - tcy) * k;
  const sx = 1 + ((to.w > 0 ? from.w / to.w : 1) - 1) * k;
  const sy = 1 + ((to.h > 0 ? from.h / to.h : 1) - 1) * k;
  let dr = from.r - to.r;
  while (dr > 180) dr -= 360;
  while (dr < -180) dr += 360;
  const r = dr * k;
  return `translate(${cx} ${cy}) rotate(${r}) scale(${Number.isFinite(sx) ? sx : 1} ${Number.isFinite(sy) ? sy : 1}) translate(${-tcx} ${-tcy})`;
}

/** Reading order for staggered reveals: top to bottom, then left to right (rows of ~24 px). */
export function readingOrder(objs: VecObject[]): VecObject[] {
  return [...objs].sort((p, q) => Math.round(p.y / 24) - Math.round(q.y / 24) || p.x - q.x);
}

export function installGlide(getRoot: () => Element | null): () => void {
  let depth = 0;
  const run = <T,>(apply: () => T, opts?: GlideOpts): T => {
    const root = getRoot();
    // nested changes (an action calling another) and Motion off: just apply
    if (depth > 0 || !root || motionLevel() === "off" || useDoc.getState().gestureActive) return apply();
    depth++;
    try {
      const before = useDoc.getState().objects;
      const nodesBefore = new Map<string, Element>();
      root.querySelectorAll("[data-mv]").forEach((el) => nodesBefore.set(el.getAttribute("data-mv") ?? "", el));
      let result!: T;
      flushSync(() => {
        result = apply();
      });
      const after = useDoc.getState().objects;
      if (after === before) {
        if (opts?.flash) flashSelection(root);
        return result;
      }
      const { moved, added, removed } = diffObjects(before, after);
      if (moved.length + added.length + removed.length > GLIDE_MAX) return result;
      const node = (id: string) => root.querySelector(`[data-mv="${CSS.escape(id)}"]`);
      // moved / resized / rotated: FLIP back to the old box, then play to identity
      // each animation claims its node: a newer glide, the settle after a drop or
      // a drag takes over cleanly instead of fighting it frame by frame
      for (const m of moved) {
        const el = node(m.id);
        if (!el) continue;
        let cancel = () => {};
        const stop = () => cancel();
        claimNode(el, stop);
        el.setAttribute("transform", glideTransform(m.from, m.to, 1));
        cancel = tween(DUR.m, (t) => el.setAttribute("transform", glideTransform(m.from, m.to, 1 - t)), () => {
          el.removeAttribute("transform");
          releaseNode(el, stop);
        });
      }
      // added: fade + rise in (staggered for batch inserts)
      const order = opts?.stagger ? readingOrder(added) : added;
      const step = order.length > 1 ? Math.min(20, 600 / order.length) : 0;
      order.forEach((o, i) => {
        const el = node(o.id) as SVGGElement | null;
        if (!el) return;
        const delay = opts?.stagger ? i * step : 0;
        const rise = opts?.stagger ? 6 : 0;
        const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
        const set = (k: number) => {
          el.style.opacity = String(k);
          el.setAttribute("transform", `translate(0 ${rise * (1 - k)}) translate(${cx} ${cy}) scale(${0.96 + 0.04 * k}) translate(${-cx} ${-cy})`);
        };
        let timer: number | undefined;
        let cancel = () => {};
        // taken over before the reveal finished: show the object fully (the new owner sets the transform)
        const stop = () => {
          if (timer !== undefined) window.clearTimeout(timer);
          cancel();
          el.style.opacity = "";
        };
        claimNode(el, stop);
        set(0);
        const start = () => {
          timer = undefined;
          cancel = tween(DUR.m, set, () => {
            el.style.opacity = "";
            el.removeAttribute("transform");
            releaseNode(el, stop);
          });
        };
        if (delay > 0) timer = window.setTimeout(start, delay);
        else start();
      });
      // removed: ghosts fade + shrink out of an overlay
      const layer = root.querySelector("[data-glide-ghosts]");
      if (layer) {
        for (const o of removed) {
          const src = nodesBefore.get(o.id);
          if (!src) continue;
          const ghost = src.cloneNode(true) as SVGGElement;
          ghost.removeAttribute("data-mv");
          ghost.querySelectorAll("[data-oid]").forEach((n) => n.removeAttribute("data-oid"));
          ghost.setAttribute("pointer-events", "none");
          layer.appendChild(ghost);
          const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
          tween(DUR.s, (t) => {
            ghost.style.opacity = String(1 - t);
            ghost.setAttribute("transform", `translate(${cx} ${cy}) scale(${1 - 0.08 * t}) translate(${-cx} ${-cy})`);
          }, () => ghost.remove(), easeOutCubic);
        }
      }
      if (opts?.flash) flashSelection(root);
      return result;
    } finally {
      depth--;
    }
  };
  setGlideHook(run as Parameters<typeof setGlideHook>[0]);
  return () => setGlideHook(null);
}

/** One soft flash of the selection outline (group / ungroup). */
function flashSelection(root: Element) {
  requestAnimationFrame(() => {
    const sel = root.querySelector(".vl-selbox");
    if (!sel) return;
    sel.classList.remove("vl-flash");
    void (sel as SVGGElement).getBBox?.();
    sel.classList.add("vl-flash");
    window.setTimeout(() => sel.classList.remove("vl-flash"), 450);
  });
}
