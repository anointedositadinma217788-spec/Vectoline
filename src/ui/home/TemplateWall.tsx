import { useEffect, useMemo, useRef, useState } from "react";
import type { Template } from "../../canvas/templates";
import { presetById } from "../../canvas/templates/presets";
import { useTemplates } from "../../canvas/templates/load";
import { templateThumb, templateThumbHQ } from "./thumbs";

const ROWS = 3;
const PER_ROW = 7;
const ROW_H = 132; // px; widths follow each template's real aspect ratio

/** Spread picks across categories so the wall shows the range, not one niche. */
function pickTemplates(all: Template[]): Template[][] {
  const byCat = new Map<string, Template[]>();
  for (const t of all) {
    const k = t.category ?? "Classic";
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(t);
  }
  const lists = [...byCat.values()];
  const out: Template[] = [];
  for (let i = 0; out.length < ROWS * PER_ROW && i < 64; i++) {
    for (const l of lists) {
      const t = l[(i * 5) % l.length];
      if (t && !out.includes(t)) out.push(t);
      if (out.length >= ROWS * PER_ROW) break;
    }
  }
  return Array.from({ length: ROWS }, (_, r) => out.slice(r * PER_ROW, (r + 1) * PER_ROW));
}

/**
 * Tilted, slowly drifting wall of real template thumbnails behind the hero
 * (rows alternate direction). Thumbs are built in idle time after first
 * paint; the drift pauses off-screen and is off under reduced motion.
 */
export default function TemplateWall() {
  const all = useTemplates();
  const rows = useMemo(() => (all ? pickTemplates(all) : []), [all]);
  const [srcs, setSrcs] = useState<Record<string, string>>({});
  const [paused, setPaused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const queue = rows.flat();
    const ric = (window as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
    const idle = (cb: () => void) => (ric ? ric.call(window, cb) : window.setTimeout(cb, 16));
    // a few thumbs per idle slice: never a long task on load
    const step = () => {
      if (cancelled) return;
      const batch: Record<string, string> = {};
      for (let i = 0; i < 3 && queue.length; i++) {
        const t = queue.shift()!;
        const url = templateThumb(t);
        if (url) batch[t.id] = url;
        // then swap in the real-fonts + photos render (queued, 2 at a time)
        void templateThumbHQ(t).then((hq) => {
          if (hq && !cancelled) setSrcs((s) => ({ ...s, [t.id]: hq }));
        });
      }
      setSrcs((s) => ({ ...s, ...batch }));
      if (queue.length) idle(step);
    };
    idle(step);
    return () => { cancelled = true; };
  }, [rows]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPaused(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={`vh-wall${paused ? " paused" : ""}`} aria-hidden="true">
      <div className="vh-wall-tilt">
        {rows.map((row, r) => (
          <div key={r} className={`vh-wall-row${r % 2 ? " rev" : ""}`} style={{ animationDuration: `${70 + r * 14}s` }}>
            {/* doubled track: translating by -50% loops seamlessly */}
            {[...row, ...row].map((t, i) => {
              const p = presetById(t.presetId);
              const ar = p ? p.w / p.h : 1;
              const w = Math.round(Math.min(2.6, Math.max(0.5, ar)) * ROW_H);
              const src = srcs[t.id];
              return (
                <div key={`${t.id}-${i}`} className="vh-wall-card" style={{ width: w, height: ROW_H }}>
                  {src && <img src={src} alt="" draggable={false} />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
