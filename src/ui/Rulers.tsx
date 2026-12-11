// Rulers — the top and left measuring strips over the canvas
// (tasks/plan-2026-10-31-rulers-colors.md, R.2/R.4). Screen-space chrome
// drawn on two <canvas> elements; labels count from the page's top-left
// corner. Drag out of a ruler to place a guide (top ruler → horizontal guide,
// left ruler → vertical guide); drag a guide back onto a ruler to delete it
// (GuidesLayer). Shows the cursor position and the selection's extent.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDoc } from "../store/doc";
import { useSettings } from "../settings/store";
import type { Box } from "../canvas/types";
import { rulerTicks, type GuideAxis } from "../canvas/rulers";
import { useViewport } from "./viewport";
import { offsetBox, useGesture } from "../canvas/gesture";
import { useTheme } from "./theme";

/** Rulers shown? Setting "auto" = desktop + tablet yes, phones no. */
export function useRulersVisible(): boolean {
  const pref = useSettings((s) => s.values["canvas.rulers"]);
  const mode = useViewport().mode;
  return pref === "on" || (pref === "auto" && mode !== "phone");
}

/** Shift+R / menus: flip what is shown now (stored as an explicit on/off). */
export function toggleRulers(visibleNow: boolean) {
  useSettings.getState().set("canvas.rulers", visibleNow ? "off" : "on");
}

export const rulerSize = (coarse: boolean) => (coarse ? 22 : 18);

const css = (name: string, fallback: string) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
};

/** Snap a dragged guide to the page edges/centre and the selection's anchors. */
function snapGuide(axis: GuideAxis, pos: number, page: { w: number; h: number }, sel: Box | null, tol: number): number {
  const c: number[] = axis === "x" ? [-page.w / 2, 0, page.w / 2] : [-page.h / 2, 0, page.h / 2];
  if (sel) {
    if (axis === "x") c.push(sel.x, sel.x + sel.w / 2, sel.x + sel.w);
    else c.push(sel.y, sel.y + sel.h / 2, sel.y + sel.h);
  }
  let best = pos, d = tol;
  for (const v of c) if (Math.abs(v - pos) <= d) { d = Math.abs(v - pos); best = v; }
  return Math.round(best * 10) / 10;
}

export default function Rulers({ selBox: selBox0 }: { selBox: Box | null }) {
  // follow a live move (drawn by translation, the document is unchanged until release)
  const mvKind = useGesture((s) => s.kind);
  const mvDx = useGesture((s) => s.dx);
  const mvDy = useGesture((s) => s.dy);
  const selBox = selBox0 && mvKind === "move" ? offsetBox(selBox0, mvDx, mvDy) : selBox0;
  const visible = useRulersVisible();
  const coarse = useViewport().coarse;
  const R = rulerSize(coarse);
  const camera = useDoc((s) => s.camera);
  const page = useDoc((s) => s.page);
  const cursor = useDoc((s) => s.cursor);
  const draft = useDoc((s) => s.guideDraft);
  const theme = useTheme();
  const wrapRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const leftRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // the touch bar and other in-canvas chrome move clear of the rulers
  useEffect(() => {
    if (!visible) return;
    document.documentElement.dataset.rulers = "";
    return () => {
      delete document.documentElement.dataset.rulers;
    };
  }, [visible]);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !visible) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible]);

  // draw both strips (cheap: a few hundred ticks; runs on camera/cursor change)
  useEffect(() => {
    if (!visible || size.w === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const colors = {
      bg: css("--panel", "#16181d"), line: css("--line", "#2a2d34"), text: css("--faint", "#80848c"),
      band: css("--cyan", "#00f0ff"), cursor: "#ff4f8b", guide: "#ff4f8b",
    };
    const ox = -page.w / 2, oy = -page.h / 2;
    const draw = (cv: HTMLCanvasElement | null, horizontal: boolean) => {
      if (!cv) return;
      const len = (horizontal ? size.w : size.h) - R;
      if (len <= 0) return;
      const W = horizontal ? len : R, H = horizontal ? R : len;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      const g = cv.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = colors.bg;
      g.fillRect(0, 0, W, H);
      const cam = (horizontal ? camera.x : camera.y) - R;
      const z = camera.zoom;
      const toPx = (world: number) => cam + world * z;
      // selection extent
      if (selBox) {
        const a = toPx(horizontal ? selBox.x : selBox.y), b = toPx(horizontal ? selBox.x + selBox.w : selBox.y + selBox.h);
        g.globalAlpha = 0.22;
        g.fillStyle = colors.band;
        if (horizontal) g.fillRect(a, 0, Math.max(1, b - a), R);
        else g.fillRect(0, a, R, Math.max(1, b - a));
        g.globalAlpha = 1;
      }
      const t = rulerTicks(cam, z, len, horizontal ? ox : oy);
      g.strokeStyle = colors.text;
      g.lineWidth = 1;
      g.beginPath();
      for (const m of t.minor) {
        const p = Math.round(m) + 0.5;
        if (horizontal) { g.moveTo(p, R - 4); g.lineTo(p, R); } else { g.moveTo(R - 4, p); g.lineTo(R, p); }
      }
      for (const m of t.major) {
        const p = Math.round(m.px) + 0.5;
        if (horizontal) { g.moveTo(p, R - 9); g.lineTo(p, R); } else { g.moveTo(R - 9, p); g.lineTo(R, p); }
      }
      g.stroke();
      g.fillStyle = colors.text;
      g.font = `${coarse ? 10 : 9.5}px "JetBrains Mono", ui-monospace, monospace`;
      g.textBaseline = "top";
      for (const m of t.major) {
        const label = String(Math.round(m.label));
        if (horizontal) g.fillText(label, Math.round(m.px) + 3, 2);
        else {
          g.save();
          g.translate(2, Math.round(m.px) - 3);
          g.rotate(-Math.PI / 2);
          g.fillText(label, 0, 0);
          g.restore();
        }
      }
      // guides on this ruler (triangles) + the one being dragged
      const axis: GuideAxis = horizontal ? "x" : "y";
      const marks = [...(page.guides ?? []).filter((x) => x.axis === axis).map((x) => x.pos)];
      if (draft && draft.axis === axis) marks.push(draft.pos);
      g.fillStyle = colors.guide;
      for (const pos of marks) {
        const p = toPx(pos);
        g.beginPath();
        if (horizontal) { g.moveTo(p - 4, R - 6); g.lineTo(p + 4, R - 6); g.lineTo(p, R); }
        else { g.moveTo(R - 6, p - 4); g.lineTo(R - 6, p + 4); g.lineTo(R, p); }
        g.fill();
      }
      // cursor position
      const cp = toPx(horizontal ? cursor.x : cursor.y);
      if (cp >= 0 && cp <= len) {
        g.strokeStyle = colors.cursor;
        g.beginPath();
        if (horizontal) { g.moveTo(Math.round(cp) + 0.5, 0); g.lineTo(Math.round(cp) + 0.5, R); }
        else { g.moveTo(0, Math.round(cp) + 0.5); g.lineTo(R, Math.round(cp) + 0.5); }
        g.stroke();
      }
      // edge line toward the canvas
      g.strokeStyle = colors.line;
      g.beginPath();
      if (horizontal) { g.moveTo(0, R - 0.5); g.lineTo(W, R - 0.5); } else { g.moveTo(R - 0.5, 0); g.lineTo(R - 0.5, H); }
      g.stroke();
    };
    draw(topRef.current, true);
    draw(leftRef.current, false);
  }, [visible, size, camera, page, cursor, selBox, draft, R, coarse, theme]);

  // ---- drag a new guide out of a ruler
  const drag = useRef<{ axis: GuideAxis; id: number } | null>(null);
  const worldAt = (axis: GuideAxis, clientX: number, clientY: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    const cam = useDoc.getState().camera;
    return axis === "x" ? (clientX - r.left - cam.x) / cam.zoom : (clientY - r.top - cam.y) / cam.zoom;
  };
  const insideCanvas = (axis: GuideAxis, clientX: number, clientY: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return axis === "x" ? clientX - r.left > R && clientX < r.right : clientY - r.top > R && clientY < r.bottom;
  };
  const onDown = (axis: GuideAxis) => (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    drag.current = { axis, id: e.pointerId };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const st = useDoc.getState();
    const pos = snapGuide(d.axis, worldAt(d.axis, e.clientX, e.clientY), st.page, selBox, 6 / st.camera.zoom);
    st.setGuideDraft(insideCanvas(d.axis, e.clientX, e.clientY) ? { id: null, axis: d.axis, pos } : null);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const st = useDoc.getState();
    const draftNow = st.guideDraft;
    st.setGuideDraft(null);
    if (e.type === "pointercancel" || !draftNow || !insideCanvas(d.axis, e.clientX, e.clientY)) return;
    const id = st.addGuide(d.axis, draftNow.pos);
    if (id) st.setActiveGuide(id);
  };

  if (!visible) return null;
  const strip = (axis: GuideAxis, ref: React.RefObject<HTMLCanvasElement | null>, cls: string, title: string) => (
    <canvas
      ref={ref}
      className={cls}
      title={title}
      onPointerDown={onDown(axis)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );
  return (
    <div ref={wrapRef} className="vl-rulers" data-ui="" style={{ ["--ruler" as string]: `${R}px` }} aria-hidden="true">
      {strip("y", topRef, "vl-ruler top", "Drag down to place a horizontal guide")}
      {strip("x", leftRef, "vl-ruler left", "Drag right to place a vertical guide")}
      <div className="vl-ruler-corner">px</div>
    </div>
  );
}
