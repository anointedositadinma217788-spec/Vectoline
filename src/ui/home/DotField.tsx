import { useEffect, useRef } from "react";

const GAP = 22; // dot pitch (CSS px) — echoes the editor's dot grid
const REACH = 150; // cursor influence radius
const PUSH = 9; // max displacement away from the cursor

/**
 * Hero backdrop: the editor's dot grid, alive. Dots swell, brighten and lean
 * away from the cursor like a magnet field; with no cursor a slow diagonal
 * swell passes through. One canvas, paused off-screen / in hidden tabs, a
 * single static frame under prefers-reduced-motion.
 */
export default function DotField({ still = false }: { still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const reduce = still || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    let w = 0, h = 0, dpr = 1;
    let raf = 0;
    let visible = true;
    const mouse = { x: -9999, y: -9999, k: 0 }; // k eases 0..1 as the cursor arrives/leaves
    let colors = { dot: "#2a2d34", hot: "#3cc8e8" };

    const readColors = () => {
      const s = getComputedStyle(cv);
      colors = {
        dot: s.getPropertyValue("--home-dot").trim() || colors.dot,
        hot: s.getPropertyValue("--cyan").trim() || colors.hot,
      };
    };
    const resize = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = Math.max(1, Math.round(w * dpr));
      cv.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduce) draw(0);
    };

    function draw(t: number) {
      ctx!.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / GAP) + 1, rows = Math.ceil(h / GAP) + 1;
      const ox = (w - (cols - 1) * GAP) / 2, oy = (h - (rows - 1) * GAP) / 2;
      const wave = reduce ? 0 : t / 1000;
      // two passes (base, then hot) keep fillStyle switches to two per frame
      const hot: [number, number, number, number][] = [];
      ctx!.fillStyle = colors.dot;
      ctx!.beginPath();
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let x = ox + i * GAP, y = oy + j * GAP;
          // idle swell: a soft diagonal band drifting across
          const band = reduce ? 0 : Math.max(0, Math.sin((x + y) * 0.006 - wave * 0.9)) ** 6 * 0.6;
          let f = band;
          if (mouse.k > 0) {
            const dx = x - mouse.x, dy = y - mouse.y;
            const d = Math.hypot(dx, dy);
            if (d < REACH) {
              const m = (1 - d / REACH) ** 2 * mouse.k;
              if (d > 0.01) {
                x += (dx / d) * PUSH * m;
                y += (dy / d) * PUSH * m;
              }
              f = Math.max(f, m);
            }
          }
          const r = 1 + f * 1.6;
          if (f > 0.25) hot.push([x, y, r, f]);
          else {
            ctx!.moveTo(x + r, y);
            ctx!.arc(x, y, r, 0, Math.PI * 2);
          }
        }
      }
      ctx!.fill();
      ctx!.fillStyle = colors.hot;
      for (const [x, y, r, f] of hot) {
        ctx!.globalAlpha = Math.min(1, 0.25 + f * 0.75);
        ctx!.beginPath();
        ctx!.arc(x, y, r, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
    }

    let target = 0;
    const loop = (t: number) => {
      mouse.k += (target - mouse.k) * 0.12;
      draw(t);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      target = mouse.y >= -40 && mouse.y <= r.height + 40 ? 1 : 0;
    };
    const onLeave = () => { target = 0; };

    readColors();
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    io.observe(cv);
    const theme = new MutationObserver(() => { readColors(); if (reduce) draw(0); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);
    // touch screens have no hover: a finger scrolling the page must not
    // drive the dot ripple (and its per-frame work) at all
    const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
    if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [still]);

  return <canvas ref={ref} className="vh-dots" aria-hidden="true" />;
}
