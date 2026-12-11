// GuidesLayer — ruler guides on the canvas and the alignment check
// (tasks/plan-2026-10-31-rulers-colors.md, R.4/R.6/R.7). Rendered inside the
// camera group (world units). Drag a guide to move it, drop it on a ruler to
// delete it (long-press / right-click for the menu). While a guide is
// hovered, dragged or last touched, every object edge/centre near it is
// marked: green dot = exactly on, amber "±Δ" = a near miss. With one object
// selected, distances to the nearest guide/page edge show while dragging,
// with Alt held, or in touch Measure mode; Alt-hover / Measure tap shows the
// gaps to another object.
import { memo, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { useDoc } from "../store/doc";
import type { Box, VecObject } from "./types";
import { visibleBBoxOf, worldBBox } from "./clip";
import { alignmentReport, boxGaps, sideDistances, type Guide, type GuideAxis } from "./rulers";
import { touchBusy } from "./gestures";
import { guideCursor } from "./cursors";
import { offsetBox, useGesture } from "./gesture";

const GUIDE = "#ff4f8b";
const ON = "#22c55e";
const OFF = "#f59e0b";

interface Props {
  zoom: number;
  /** visible world area: guides are drawn across it */
  view: Box;
  selBox: Box | null;
  coarse: boolean;
  /** screen size of the rulers (0 = hidden): dropping a guide there deletes it */
  ruler: number;
  /** show distance labels (drag in progress, Alt held, touch Measure) */
  showDistances: boolean;
  /** object to measure the selection against (Alt-hover / Measure tap) */
  measureId: string | null;
}

function Label({ x, y, text, zoom, color }: { x: number; y: number; text: string; zoom: number; color: string }) {
  const fs = 11 / zoom;
  const w = (text.length * 6.6 + 10) / zoom;
  return (
    <g pointerEvents="none">
      <rect x={x - w / 2} y={y - fs * 0.95} width={w} height={fs * 1.6} rx={fs * 0.5} fill={color} />
      <text x={x} y={y + fs * 0.12} textAnchor="middle" fontSize={fs} fontFamily="Inter, system-ui, sans-serif" fontWeight={600} fill="#ffffff">{text}</text>
    </g>
  );
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

function GuidesLayerInner({ zoom, view, selBox, coarse, ruler, showDistances, measureId }: Props) {
  const { page, draft, activeId, objects, selection } = useDoc(
    useShallow((s) => ({ page: s.page, draft: s.guideDraft, activeId: s.activeGuide, objects: s.objects, selection: s.selection }))
  );
  // a move is drawn by translating elements (no document writes): follow its live offset
  const mv = useGesture(useShallow((s) => (s.kind === "move" ? { dx: s.dx, dy: s.dy, ids: s.ids } : null)));
  const guides = page.guides ?? [];
  const locked = !!page.guidesLocked;
  const gRef = useRef<SVGGElement>(null);
  const drag = useRef<{ id: string; axis: GuideAxis; pointer: number; sx: number; sy: number; moved: boolean } | null>(null);

  // the guide whose alignment is reported: the one being dragged, else the active one
  const reported: Guide | null = useMemo(
    () => (draft ? { id: draft.id ?? "__draft", axis: draft.axis, pos: draft.pos } : (page.guides ?? []).find((g) => g.id === activeId) ?? null),
    [draft, page.guides, activeId]
  );
  // object boxes only when something needs them (they cost a pass over every object)
  const needBoxes = !!reported || showDistances || !!measureId;

  const boxes = useMemo(() => {
    if (!needBoxes) return [];
    const byId = new Map(objects.map((o) => [o.id, o] as const));
    const out: { id: string; box: Box }[] = [];
    for (const o of objects) {
      if (o.hidden || o.guide) continue;
      const b = visibleBBoxOf(o, (fid) => byId.get(fid)) ?? worldBBox(o);
      if (Number.isFinite(b.x) && Number.isFinite(b.y)) out.push({ id: o.id, box: b });
    }
    if (mv && (mv.dx || mv.dy)) {
      const moving = new Set(mv.ids);
      return out.map((b) => (moving.has(b.id) ? { id: b.id, box: offsetBox(b.box, mv.dx, mv.dy) } : b));
    }
    return out;
  }, [objects, needBoxes, mv]);

  const report = useMemo(() => (reported ? alignmentReport(boxes, reported, 16 / zoom) : []), [boxes, reported, zoom]);

  // ---- dragging a guide
  const toWorld = (clientX: number, clientY: number) => {
    const m = gRef.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const overRuler = (axis: GuideAxis, clientX: number, clientY: number) => {
    if (!ruler) return false;
    const svg = gRef.current?.ownerSVGElement?.getBoundingClientRect();
    if (!svg) return false;
    return axis === "y" ? clientY - svg.top < ruler : clientX - svg.left < ruler;
  };
  const onDown = (g: Guide) => (e: React.PointerEvent<SVGLineElement>) => {
    e.stopPropagation();
    e.preventDefault();
    useDoc.getState().setActiveGuide(g.id);
    if (locked || e.button !== 0 || touchBusy.current) return;
    (e.currentTarget as SVGLineElement).setPointerCapture(e.pointerId);
    drag.current = { id: g.id, axis: g.axis, pointer: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    if (touchBusy.current) { // a pinch or long-press took over
      drag.current = null;
      useDoc.getState().setGuideDraft(null);
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
    d.moved = true;
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    const pos = Math.round((d.axis === "x" ? w.x : w.y) * 10) / 10;
    useDoc.getState().setGuideDraft({ id: d.id, axis: d.axis, pos });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    drag.current = null;
    const st = useDoc.getState();
    const draftNow = st.guideDraft;
    st.setGuideDraft(null);
    if (e.type === "pointercancel" || !d.moved || !draftNow) return;
    if (overRuler(d.axis, e.clientX, e.clientY)) st.removeGuide(d.id);
    else st.moveGuide(d.id, draftNow.pos);
  };

  const line = (axis: GuideAxis, pos: number) =>
    axis === "x"
      ? { x1: pos, y1: view.y, x2: pos, y2: view.y + view.h }
      : { x1: view.x, y1: pos, x2: view.x + view.w, y2: pos };

  // ---- selection distances + measure gaps
  const single = selBox && selection.length > 0 ? (mv ? offsetBox(selBox, mv.dx, mv.dy) : selBox) : null;
  const dists = showDistances && single ? sideDistances(single, guides, page) : [];
  const target = measureId && single && !selection.includes(measureId) ? boxes.find((b) => b.id === measureId)?.box ?? null : null;
  const gaps = target && single ? boxGaps(single, target) : null;

  return (
    <g ref={gRef} className="vl-guides">
      {guides.map((g) => {
        // while dragged it's drawn as the draft below — but the hit line holds
        // the pointer capture, so it must stay mounted
        const dragging = draft?.id === g.id;
        const active = g.id === activeId;
        return (
          <g key={g.id}>
            {!dragging && <line {...line(g.axis, g.pos)} stroke={GUIDE} strokeWidth={(active ? 1.6 : 1) / zoom} opacity={active ? 1 : 0.85} pointerEvents="none" />}
            <line
              {...line(g.axis, g.pos)}
              data-guide={g.id}
              stroke="transparent"
              strokeWidth={(coarse ? 24 : 8) / zoom}
              style={{ pointerEvents: "stroke", cursor: locked ? "default" : guideCursor(g.axis === "x" ? "x" : "y") }}
              onPointerDown={onDown(g)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerEnter={() => useDoc.getState().setActiveGuide(g.id)}
            />
          </g>
        );
      })}
      {draft && (
        <line {...line(draft.axis, draft.pos)} stroke={GUIDE} strokeWidth={1.4 / zoom} strokeDasharray={`${6 / zoom} ${4 / zoom}`} pointerEvents="none" />
      )}
      {/* alignment check: on = green dot, near miss = amber delta */}
      {reported &&
        report.map((h) => {
          const b = boxes.find((x) => x.id === h.id)?.box;
          if (!b) return null;
          const along = reported.axis === "x" ? b.y + b.h / 2 : b.x + b.w / 2;
          const anchorPos = reported.pos + h.delta;
          const [ax, ay] = reported.axis === "x" ? [anchorPos, along] : [along, anchorPos];
          const [gx, gy] = reported.axis === "x" ? [reported.pos, along] : [along, reported.pos];
          return h.on ? (
            <circle key={h.id} cx={gx} cy={gy} r={4 / zoom} fill={ON} stroke="#ffffff" strokeWidth={1.2 / zoom} pointerEvents="none" />
          ) : (
            <g key={h.id} pointerEvents="none">
              <line x1={ax} y1={ay} x2={gx} y2={gy} stroke={OFF} strokeWidth={1.4 / zoom} />
              <circle cx={ax} cy={ay} r={3 / zoom} fill={OFF} />
              <Label
                x={reported.axis === "x" ? (ax + gx) / 2 : gx + 18 / zoom}
                y={reported.axis === "x" ? ay - 12 / zoom : (ay + gy) / 2}
                text={`${h.delta > 0 ? "+" : "−"}${fmt(Math.abs(h.delta))}`}
                zoom={zoom}
                color={OFF}
              />
            </g>
          );
        })}
      {/* distances from the selection to the nearest guide / page edge */}
      {dists.map((d) => {
        if (!single || d.gap <= 0) return null;
        const midX = single.x + single.w / 2, midY = single.y + single.h / 2;
        const p =
          d.side === "left" ? { x1: d.at, y1: midY, x2: single.x, y2: midY }
          : d.side === "right" ? { x1: single.x + single.w, y1: midY, x2: d.at, y2: midY }
          : d.side === "top" ? { x1: midX, y1: d.at, x2: midX, y2: single.y }
          : { x1: midX, y1: single.y + single.h, x2: midX, y2: d.at };
        const color = d.to === "guide" ? GUIDE : "#3b82f6";
        return (
          <g key={d.side} pointerEvents="none">
            <line {...p} stroke={color} strokeWidth={1 / zoom} strokeDasharray={`${3 / zoom} ${3 / zoom}`} />
            <Label x={(p.x1 + p.x2) / 2} y={(p.y1 + p.y2) / 2} text={fmt(d.gap)} zoom={zoom} color={color} />
          </g>
        );
      })}
      {/* gaps to a measured object */}
      {gaps && single && target && (
        <g pointerEvents="none">
          {gaps.dx > 0 && (() => {
            const y = (Math.max(single.y, target.y) + Math.min(single.y + single.h, target.y + target.h)) / 2;
            const yy = Number.isFinite(y) && Math.max(single.y, target.y) < Math.min(single.y + single.h, target.y + target.h) ? y : single.y + single.h / 2;
            return (
              <>
                <line x1={gaps.x1} y1={yy} x2={gaps.x2} y2={yy} stroke="#a855f7" strokeWidth={1.2 / zoom} />
                <Label x={(gaps.x1 + gaps.x2) / 2} y={yy - 10 / zoom} text={fmt(gaps.dx)} zoom={zoom} color="#a855f7" />
              </>
            );
          })()}
          {gaps.dy > 0 && (() => {
            const overlap = Math.max(single.x, target.x) < Math.min(single.x + single.w, target.x + target.w);
            const x = overlap ? (Math.max(single.x, target.x) + Math.min(single.x + single.w, target.x + target.w)) / 2 : single.x + single.w / 2;
            return (
              <>
                <line x1={x} y1={gaps.y1} x2={x} y2={gaps.y2} stroke="#a855f7" strokeWidth={1.2 / zoom} />
                <Label x={x + 18 / zoom} y={(gaps.y1 + gaps.y2) / 2} text={fmt(gaps.dy)} zoom={zoom} color="#a855f7" />
              </>
            );
          })()}
          <rect x={target.x} y={target.y} width={target.w} height={target.h} fill="none" stroke="#a855f7" strokeWidth={1 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} />
        </g>
      )}
    </g>
  );
}

export default memo(GuidesLayerInner);

/** Objects whose edge/centre sits off a guide by a little: what "Snap all" moves. */
export function nearMisses(objects: VecObject[], guide: Guide, tol: number) {
  const byId = new Map(objects.map((o) => [o.id, o] as const));
  const boxes = objects
    .filter((o) => !o.hidden && !o.locked && !o.guide)
    .map((o) => ({ id: o.id, box: visibleBBoxOf(o, (fid) => byId.get(fid)) ?? worldBBox(o) }));
  return alignmentReport(boxes, guide, tol).filter((h) => !h.on);
}
