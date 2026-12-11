// viewport.ts — the ONE place that decides whether the app is on a phone, a
// tablet or a desktop, and whether the primary pointer is a finger.
//
//   phone   = shortest viewport side under PHONE_BELOW (a phone in either
//             orientation: 390×844 and 844×390 are both "phone")
//   tablet  = coarse pointer and not a phone (iPad, Android tablet)
//   desktop = everything else (a narrow desktop window stays "desktop")
//
// The result is mirrored onto <html data-vp="…" data-coarse> so CSS targets
// `:root[data-vp="phone"]` / `:root[data-coarse]` the way it targets
// data-theme, and components read it through useViewport(). Nothing else in
// the app may add its own breakpoint or pointer query.
import { useSyncExternalStore } from "react";

export type ViewportMode = "phone" | "tablet" | "desktop";
export interface Viewport {
  mode: ViewportMode;
  coarse: boolean;
  w: number;
  h: number;
}

/** Shortest-side threshold under which the layout is the phone shell. */
export const PHONE_BELOW = 600;

export function classifyViewport(w: number, h: number, coarse: boolean): ViewportMode {
  if (Math.min(w, h) < PHONE_BELOW) return "phone";
  return coarse ? "tablet" : "desktop";
}

const hasWindow = typeof window !== "undefined" && typeof document !== "undefined";
const COARSE_QUERY = "(pointer: coarse)";

function coarsePointer(): boolean {
  if (!hasWindow) return false;
  try {
    return !!window.matchMedia?.(COARSE_QUERY).matches;
  } catch {
    return false;
  }
}

export function readViewport(): Viewport {
  if (!hasWindow) return { mode: "desktop", coarse: false, w: 1280, h: 800 };
  const w = window.innerWidth, h = window.innerHeight;
  const coarse = coarsePointer();
  return { mode: classifyViewport(w, h, coarse), coarse, w, h };
}

let current: Viewport = readViewport();
const listeners = new Set<() => void>();
let started = false;

function applyAttrs(v: Viewport) {
  const el = document.documentElement;
  el.dataset.vp = v.mode;
  if (v.coarse) el.dataset.coarse = "";
  else delete el.dataset.coarse;
}

/** A text field has focus: a resize now is (almost always) the soft keyboard. */
function typing(): boolean {
  const a = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
}

function refresh() {
  let next = readViewport();
  // Android shrinks the window for the keyboard (interactive-widget=resizes-
  // content): a landscape tablet then measures like a phone. Switching shells
  // would unmount the field being typed in, close the keyboard and switch
  // back — so the layout mode holds while someone is typing.
  if (next.mode !== current.mode && typing()) next = { ...next, mode: current.mode };
  if (next.mode === current.mode && next.coarse === current.coarse && next.w === current.w && next.h === current.h) return;
  current = next;
  applyAttrs(next);
  for (const l of listeners) l();
}

/** Mirror the viewport onto <html> and keep it fresh. Call once at boot. */
export function startViewportSync() {
  if (!hasWindow || started) return;
  started = true;
  current = readViewport();
  applyAttrs(current);
  window.addEventListener("resize", refresh);
  window.addEventListener("orientationchange", refresh);
  document.addEventListener("focusout", () => setTimeout(refresh, 0));
  try {
    window.matchMedia?.(COARSE_QUERY).addEventListener?.("change", refresh);
  } catch {
    // old WebViews: no change events; resize still covers rotation
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const getSnapshot = () => current;

/** React view of the viewport. Re-renders only when mode/coarse/size change. */
export function useViewport(): Viewport {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Outside React (event handlers, stores). */
export function viewport(): Viewport {
  return current;
}
