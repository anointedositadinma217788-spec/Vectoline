// GuidesGroup — guides in Design → Arrange (tasks/plan-2026-10-31-rulers-colors.md,
// R.4/R.6): add guides at the selection's edges or centre (the touch path —
// no dragging from a ruler needed), see each guide's position in ruler units,
// type an exact position, check what lines up with the active guide, and
// snap the near misses onto it in one undo step.
import { useShallow } from "zustand/react/shallow";
import { Lock, LockOpen, Trash2 } from "lucide-react";
import { useDoc, flashStatus, withGlide } from "../../store/doc";
import { selectionBox } from "../../canvas/smart";
import { alignmentReport, fixFor, fromRulerLabel, guideAtBox, toRulerLabel, type Guide } from "../../canvas/rulers";
import { nearMisses } from "../../canvas/GuidesLayer";
import { visibleBBoxOf, worldBBox } from "../../canvas/clip";
import { useRulersVisible, toggleRulers } from "../Rulers";

const AT = [
  ["left", "Left"], ["center", "Centre"], ["right", "Right"],
  ["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"],
] as const;

export default function GuidesGroup() {
  const { page, selection, objects, activeId } = useDoc(
    useShallow((s) => ({ page: s.page, selection: s.selection, objects: s.objects, activeId: s.activeGuide }))
  );
  const rulers = useRulersVisible();
  const guides = page.guides ?? [];
  const sel = selection.length > 0 ? selectionBox(objects, selection) : null;
  const active = guides.find((g) => g.id === activeId) ?? null;
  const origin = (g: Guide) => (g.axis === "x" ? -page.w / 2 : -page.h / 2);

  const tol = 16; // world px: what counts as a near miss in the panel
  const report = (() => {
    if (!active) return null;
    const byId = new Map(objects.map((o) => [o.id, o] as const));
    const boxes = objects.filter((o) => !o.hidden && !o.guide).map((o) => ({ id: o.id, box: visibleBBoxOf(o, (fid) => byId.get(fid)) ?? worldBBox(o) }));
    const hits = alignmentReport(boxes, active, tol);
    return { on: hits.filter((h) => h.on).length, off: hits.filter((h) => !h.on).length };
  })();

  const snapAll = () => {
    if (!active) return;
    const st = useDoc.getState();
    const misses = nearMisses(st.objects, active, tol);
    if (misses.length === 0) return;
    const shift = new Map(misses.map((h) => [h.id, fixFor(h)] as const));
    st.checkpoint();
    withGlide(() => useDoc.setState((s) => ({
      objects: s.objects.map((o) => {
        const d = shift.get(o.id);
        if (d === undefined) return o;
        return active.axis === "x" ? { ...o, x: Math.round((o.x + d) * 10) / 10 } : { ...o, y: Math.round((o.y + d) * 10) / 10 };
      }),
    })));
    flashStatus(`${misses.length} object${misses.length === 1 ? "" : "s"} snapped to the guide`, 2500);
  };

  return (
    <div className="ds-guides">
      <div className="ds-subhead">Guides</div>
      {!rulers && (
        <button type="button" className="ds-chip-btn" onClick={() => toggleRulers(false)}>Show rulers</button>
      )}
      {sel && (
        <div className="ds-guides-add" role="group" aria-label="Add a guide at the selection">
          {AT.map(([k, label]) => (
            <button
              key={k}
              type="button"
              className="ds-chip-btn"
              title={`Add a guide at the selection's ${label.toLowerCase()}`}
              onClick={() => {
                const g = guideAtBox(sel, k);
                const id = useDoc.getState().addGuide(g.axis, g.pos);
                if (id) useDoc.getState().setActiveGuide(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {guides.length === 0 ? (
        <div className="ds-note">No guides yet — drag from a ruler, or add one at the selection above.</div>
      ) : (
        <ul className="ds-guide-list">
          {guides.map((g) => (
            <li key={g.id} className={`ds-guide-row${g.id === activeId ? " active" : ""}`}>
              <button type="button" className="ds-guide-pick" onClick={() => useDoc.getState().setActiveGuide(g.id)} title="Check what lines up with this guide">
                {g.axis === "x" ? "│ X" : "— Y"}
              </button>
              <input
                className="ds-num ds-num-sm"
                type="number"
                step={1}
                defaultValue={toRulerLabel(g.pos, origin(g))}
                key={`${g.id}-${g.pos}`}
                aria-label={`${g.axis === "x" ? "Vertical" : "Horizontal"} guide position (px from the page ${g.axis === "x" ? "left" : "top"})`}
                disabled={page.guidesLocked}
                onKeyDown={(e) => {
                  const el = e.target as HTMLInputElement;
                  if (e.key === "Enter") el.blur();
                  if (e.key === "Escape") {
                    el.value = String(toRulerLabel(g.pos, origin(g)));
                    el.blur();
                  }
                }}
                onBlur={(e) => {
                  // an emptied field is no position (Number("") is 0): restore it
                  const raw = e.target.value.trim();
                  const v = Number(raw);
                  if (raw === "" || !Number.isFinite(v)) {
                    e.target.value = String(toRulerLabel(g.pos, origin(g)));
                    return;
                  }
                  if (v !== toRulerLabel(g.pos, origin(g))) useDoc.getState().moveGuide(g.id, fromRulerLabel(v, origin(g)));
                }}
              />
              <button type="button" className="ds-guide-del" aria-label="Delete guide" disabled={page.guidesLocked} onClick={() => useDoc.getState().removeGuide(g.id)}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {active && report && (
        <div className="ds-guide-report" role="status">
          <span><b className="on">{report.on}</b> on the guide · <b className="off">{report.off}</b> just off</span>
          <button type="button" className="ds-chip-btn" disabled={report.off === 0} onClick={snapAll}>Snap all to guide</button>
        </div>
      )}
      {guides.length > 0 && (
        <div className="ds-guides-add">
          <button type="button" className="ds-chip-btn" onClick={() => useDoc.getState().setGuidesLocked(!page.guidesLocked)}>
            {page.guidesLocked ? <LockOpen size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />} {page.guidesLocked ? "Unlock guides" : "Lock guides"}
          </button>
          <button type="button" className="ds-chip-btn" onClick={() => useDoc.getState().clearGuides()}>Clear all</button>
        </div>
      )}
    </div>
  );
}
