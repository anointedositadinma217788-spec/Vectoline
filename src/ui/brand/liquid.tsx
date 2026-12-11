// Liquid Glass motion (prism.css .vl-liquid-glass / .vl-liquid): three soft
// colour pools drift a step with every keystroke and settle when typing
// stops. Styles only move via CSS variables + transitions: no rAF loop, no
// re-render, no blur filter — cheap enough for every composer.
import { useEffect, useRef } from "react";

export function useLiquid<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  const idle = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const n = text.length;
    // deterministic swirl from the text length: every keystroke moves it on
    const a = n * 0.55;
    el.style.setProperty("--l1x", `${Math.round(Math.sin(a) * 18)}%`);
    el.style.setProperty("--l1y", `${Math.round(Math.cos(a * 0.8) * 22)}%`);
    el.style.setProperty("--l2x", `${Math.round(Math.cos(a * 0.9 + 1) * 20)}%`);
    el.style.setProperty("--l2y", `${Math.round(Math.sin(a * 0.7 + 2) * 24)}%`);
    el.style.setProperty("--l3x", `${Math.round(Math.sin(a * 1.2 + 4) * 16)}%`);
    el.style.setProperty("--l3y", `${Math.round(Math.cos(a + 3) * 20)}%`);
    if (n === 0) return;
    el.dataset.flow = "";
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => delete el.dataset.flow, 900);
  }, [text]);
  useEffect(() => () => window.clearTimeout(idle.current), []);
  return ref;
}

/** The colour pools; place as the first child of a .vl-liquid-glass. */
export function LiquidPools() {
  return (
    <div className="vl-liquid" aria-hidden="true">
      <span className="vl-liquid-1" />
      <span className="vl-liquid-2" />
      <span className="vl-liquid-3" />
    </div>
  );
}
