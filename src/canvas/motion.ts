// motion.ts — the feel layer's engine (tasks/plan-2026-11-02-feel.md, FX.1).
// One shared requestAnimationFrame loop drives springs and tweens; effects
// write SVG transforms / styles to DOM nodes directly, so an animation frame
// never renders React. Pure maths (springs, easing, FLIP) is exported for
// bench/check-feel.ts.
//
// Rules: juice is decoration, never delay — the object always tracks the
// pointer; effects never write the document; Motion "off" (or the OS
// reduce-motion preference) disables every effect.
import { setting } from "../settings/store";

// ---------- tokens ----------

/** Durations (ms). */
export const DUR = { xs: 80, s: 120, m: 180, l: 240 } as const;

export interface SpringCfg {
  stiffness: number;
  damping: number;
}
/** Critically damped = no overshoot; "pop" overshoots a little (≤ ~8 %). */
export const SPRING = {
  snap: { stiffness: 3600, damping: 120 } as SpringCfg, // critical (2·√3600 = 120): 95 % in ~80 ms
  settle: { stiffness: 380, damping: 30 } as SpringCfg,
  pop: { stiffness: 520, damping: 26 } as SpringCfg,
  tilt: { stiffness: 260, damping: 22 } as SpringCfg,
};

export const easeOutCubic = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

// ---------- motion level ----------

export type MotionLevel = "subtle" | "playful" | "off";

function reducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** The effective level: the setting, forced "off" by the OS reduce-motion preference. */
export function motionLevel(): MotionLevel {
  if (reducedMotion()) return "off";
  const v = setting("appearance.motion");
  return v === "playful" || v === "off" ? v : "subtle";
}

// ---------- springs ----------

export interface SpringState {
  x: number;
  v: number;
}

/**
 * Advance a damped spring toward `target` by dt seconds (semi-implicit Euler).
 * Explicit integration is only stable for short steps (h·damping and
 * h·√stiffness well under 1): one 60 fps step of the stiff snap spring
 * (h·damping = 2) grew 1.6× per frame and flung dragged objects away. Long
 * frames therefore run in substeps; a non-finite result lands on the target.
 */
export function springStep(s: SpringState, target: number, cfg: SpringCfg, dt: number): SpringState {
  if (!(dt > 0)) return s;
  const hMax = 0.5 / Math.max(1, Math.sqrt(cfg.stiffness), cfg.damping);
  const n = Math.min(256, Math.ceil(dt / hMax));
  const h = dt / n;
  let x = s.x, v = s.v;
  for (let i = 0; i < n; i++) {
    v += (-cfg.stiffness * (x - target) - cfg.damping * v) * h;
    x += v * h;
  }
  return Number.isFinite(x) && Number.isFinite(v) ? { x, v } : { x: target, v: 0 };
}

/** At rest: close to the target and nearly still. */
export const springDone = (s: SpringState, target: number, eps = 0.001) => Math.abs(s.x - target) < eps && Math.abs(s.v) < eps * 10;

/** Positions of a spring from → to, sampled at dt, until rest or maxT (tests). */
export function simulateSpring(from: number, to: number, cfg: SpringCfg, dt = 1 / 120, maxT = 3): number[] {
  const out: number[] = [];
  let s: SpringState = { x: from, v: 0 };
  for (let t = 0; t < maxT; t += dt) {
    s = springStep(s, to, cfg, dt);
    out.push(s.x);
    if (springDone(s, to, Math.abs(to - from) * 0.0005 + 1e-6)) break;
  }
  return out;
}

// ---------- the loop ----------

type Tick = (now: number, dt: number) => boolean; // true = finished
const ticks = new Set<Tick>();
let raf = 0;
let lastNow = 0;

function frame(now: number) {
  const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 1 / 60);
  lastNow = now;
  for (const t of [...ticks]) {
    let done = true;
    try {
      done = t(now, dt);
    } catch {
      done = true; // a broken effect never takes the loop down
    }
    if (done) ticks.delete(t);
  }
  raf = ticks.size ? requestAnimationFrame(frame) : 0;
  if (!raf) lastNow = 0;
}

/** Run `tick` every frame until it returns true. Returns a cancel function. */
export function animate(tick: Tick): () => void {
  if (typeof requestAnimationFrame === "undefined") {
    tick(0, 0);
    return () => {};
  }
  ticks.add(tick);
  if (!raf) raf = requestAnimationFrame(frame);
  return () => {
    ticks.delete(tick);
  };
}

/** Tween 0 → 1 over `ms` (eased), calling `update(t)`; `done` at the end. */
export function tween(ms: number, update: (t: number) => void, done?: () => void, ease = easeOutCubic): () => void {
  const start = typeof performance !== "undefined" ? performance.now() : 0;
  return animate((now) => {
    const t = ms <= 0 ? 1 : (now - start) / ms;
    update(ease(t));
    if (t >= 1) {
      done?.();
      return true;
    }
    return false;
  });
}

/** Spring a value from → to, calling `update(x)`; `done` when at rest. */
export function spring(from: number, to: number, cfg: SpringCfg, update: (x: number) => void, done?: () => void): () => void {
  let s: SpringState = { x: from, v: 0 };
  const eps = Math.max(1e-4, Math.abs(to - from) * 0.001);
  return animate((_now, dt) => {
    s = springStep(s, to, cfg, dt);
    if (springDone(s, to, eps)) {
      update(to);
      done?.();
      return true;
    }
    update(s.x);
    return false;
  });
}

// ---------- node ownership ----------

// One animation owns a canvas node's transform at a time (a glide, a drag, the
// settle after a drop). Claiming a node stops its previous owner, which must
// clean up (opacity, timers) without writing the transform again — otherwise
// two loops write the same attribute every frame and a finished glide removes
// the transform in the middle of a drag.
const owners = new WeakMap<Element, () => void>();

/** Make `stop` the owner of `el`, stopping the previous owner. */
export function claimNode(el: Element, stop: () => void): void {
  const prev = owners.get(el);
  owners.set(el, stop);
  if (prev && prev !== stop) prev();
}

/** Stop whatever animates `el` (a drag is about to take it over). */
export function stopNode(el: Element): void {
  const prev = owners.get(el);
  owners.delete(el);
  prev?.();
}

/** Give up ownership (an animation finished), unless someone else took over. */
export function releaseNode(el: Element, stop: () => void): void {
  if (owners.get(el) === stop) owners.delete(el);
}

// ---------- FLIP ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The transform that draws an element now laid out at `last` where it used to
 * be (`first`): translate + scale about last's top-left corner. Playing it
 * back to identity animates the change ("First, Last, Invert, Play").
 */
export function flipInvert(first: Rect, last: Rect): { dx: number; dy: number; sx: number; sy: number } {
  const sx = last.w > 0 ? first.w / last.w : 1;
  const sy = last.h > 0 ? first.h / last.h : 1;
  return { dx: first.x - last.x, dy: first.y - last.y, sx: Number.isFinite(sx) ? sx : 1, sy: Number.isFinite(sy) ? sy : 1 };
}

/** SVG transform string for a FLIP inverse blended toward identity (k = 1 → full inverse, 0 → none). */
export function flipTransform(inv: { dx: number; dy: number; sx: number; sy: number }, last: Rect, k: number): string {
  const dx = inv.dx * k, dy = inv.dy * k;
  const sx = 1 + (inv.sx - 1) * k, sy = 1 + (inv.sy - 1) * k;
  if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4) return `translate(${dx} ${dy})`;
  return `translate(${dx + last.x} ${dy + last.y}) scale(${sx} ${sy}) translate(${-last.x} ${-last.y})`;
}
