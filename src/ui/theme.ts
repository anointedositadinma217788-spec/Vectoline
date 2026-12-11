// theme.ts — dark / light UI theme. Applied to <html data-theme> BEFORE the
// first render (main.tsx) so the app never flashes the wrong theme. The
// preference lives in settings ("appearance.theme": system | dark | light);
// "system" follows the OS live. Default is light (Prismatic Studio). The design page itself stays white paper in
// both themes — only the app chrome changes.
import { useSyncExternalStore } from "react";
import { useSettings } from "../settings/store";

export type Theme = "dark" | "light";
const listeners = new Set<() => void>();

function system(): Theme {
  try {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch {
    return "light";
  }
}

function resolve(pref: string): Theme {
  return pref === "light" || pref === "dark" ? pref : system();
}

export function getTheme(): Theme {
  const t = document.documentElement.dataset.theme;
  return t === "light" || t === "dark" ? t : resolve(useSettings.getState().values["appearance.theme"]);
}

function apply(t: Theme) {
  const root = document.documentElement;
  if (root.dataset.theme === t) return;
  root.dataset.theme = t;
  root.style.colorScheme = t;
  // browser/PWA chrome follows the APP theme (light-first), not the OS
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", t === "dark" ? "#1d1d20" : "#ffffff"));
  listeners.forEach((fn) => fn());
}

let started = false;
/** Call once before rendering: applies the preference and keeps following it
 *  (settings changes, and OS changes while on "system"). */
export function initTheme() {
  apply(resolve(useSettings.getState().values["appearance.theme"]));
  if (started) return;
  started = true;
  useSettings.subscribe((s, prev) => {
    if (s.values["appearance.theme"] !== prev.values["appearance.theme"]) apply(resolve(s.values["appearance.theme"]));
  });
  try {
    window.matchMedia?.("(prefers-color-scheme: light)").addEventListener("change", () => {
      if (useSettings.getState().values["appearance.theme"] === "system") apply(system());
    });
  } catch {
    // old browsers: system mode just won't follow live changes
  }
}

/** Explicit choice (the quick toggles): stored in settings. */
export function setTheme(t: Theme) {
  useSettings.getState().set("appearance.theme", t);
  apply(t);
}

export function toggleTheme() {
  setTheme(getTheme() === "dark" ? "light" : "dark");
}

/** React hook: re-renders when the theme changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getTheme,
    () => "light"
  );
}
