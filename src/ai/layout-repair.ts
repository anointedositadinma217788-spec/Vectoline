import { useDoc } from "../store/doc";
import type { TextObj, VecObject } from "../canvas/types";
import { measureTextBlock } from "../canvas/text";
import { clipRefOf } from "../canvas/clip";

/** Overlap fraction of the smaller box — identical math to the summary
 *  audit (summary.ts), so repaired layouts pass judgment. */
function overlapOf(
  A: { x: number; y: number; w: number; h: number },
  B: { x: number; y: number; w: number; h: number }
): number {
  const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
  const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
  if (ox <= 0 || oy <= 0) return 0;
  const smaller = Math.min(A.w * A.h, B.w * B.h);
  return smaller > 0 ? (ox * oy) / smaller : 0;
}

const OVERLAP_LIMIT = 0.35; // same threshold the audit vetoes on

/** Measured height: stored h is usually right (creation measures), but an
 *  AI-guessed h can understate — stack on the larger so glyphs never touch. */
function measuredH(o: TextObj): number {
  try {
    const m = measureTextBlock(o);
    if (Number.isFinite(m.h) && m.h > 0) return Math.max(o.h, m.h);
  } catch {
    // measure never breaks repair
  }
  return o.h;
}

/**
 * Deterministic text de-overlap: cluster overlapping free texts, keep the
 * topmost y, stack the rest below with measured heights + a breathing gap.
 * Only Y changes (x/w/h untouched — no reflow surprises). Skips locked,
 * hidden, clipped, and frame texts (moving those risks clip/frame damage —
 * the audit still judges them, but repair won't make them worse).
 * No history push of its own — the project squash covers it. Pure-ish:
 * reads store, writes positions, returns moved count. Never throws.
 */
export function repairTextOverlaps(
  /** only these texts may move (the AI session's own); every other text
   *  still counts as an obstacle. Omitted: all free texts may move. */
  only?: Set<string>
): { fixed: number } {
  let fixed = 0;
  try {
    const st = useDoc.getState();
    // frames: anything referenced as a clip target stays put
    const frameIds = new Set<string>();
    for (const o of st.objects) {
      const fid = clipRefOf(o);
      if (fid) frameIds.add(fid);
    }
    const free = st.objects.filter(
      (o): o is TextObj =>
        o.kind === "text" && !o.locked && !o.hidden &&
        !clipRefOf(o) && !frameIds.has(o.id) &&
        // compose engine places text by measurement (labels sit inside pills on purpose)
        !o.name.startsWith("compose:")
    );
    if (free.length < 1) return { fixed };
    // union-find clusters over overlap edges (needs 2+ texts)
    const parent = new Map(free.map((o) => [o.id, o.id]));
    const root = (id: string): string => {
      let r = id;
      while (parent.get(r) !== r) r = parent.get(r) as string;
      return r;
    };
    for (let a = 0; a < free.length; a++) {
      for (let b = a + 1; b < free.length; b++) {
        if (overlapOf(free[a], free[b]) > OVERLAP_LIMIT) {
          parent.set(root(free[a].id), root(free[b].id));
        }
      }
    }
    const clusters = new Map<string, TextObj[]>();
    for (const o of free) {
      const r = root(o.id);
      const list = clusters.get(r);
      if (list) list.push(o);
      else clusters.set(r, [o]);
    }
    const updates: { id: string; patch: Partial<VecObject> }[] = [];
    const movable = (t: TextObj) => !only || only.has(t.id);
    for (const group of clusters.values()) {
      if (group.length < 2 || !group.some(movable)) continue;
      // author's order: topmost first, stable by document order on ties
      const order = new Map(st.objects.map((o, i) => [o.id, i]));
      const sorted = [...group].sort(
        (p, q) => p.y - q.y || (order.get(p.id) ?? 0) - (order.get(q.id) ?? 0)
      );
      let bottom = sorted[0].y + measuredH(sorted[0]);
      for (let k = 1; k < sorted.length; k++) {
        const cur = sorted[k];
        const gap = Math.max(8, Math.round(cur.fontSize * 0.3));
        const wantY = Math.round(bottom + gap);
        if (wantY > cur.y && movable(cur)) {
          updates.push({ id: cur.id, patch: { y: wantY } });
          bottom = wantY + measuredH(cur);
        } else {
          bottom = Math.max(bottom, cur.y + measuredH(cur));
        }
      }
    }
    // Second pass: text buried in a small shape below it (>50% of the text
    // covered, shape ≤3x the text so backdrops are ignored — same rule the
    // audit judges by). Nudge the text just below the shape; Y-only.
    try {
      const movedY = new Map<string, number>(updates.map((u) => [u.id, (u.patch.y as number) ?? 0]));
      const idx = new Map(st.objects.map((o, i) => [o.id, i]));
      const yOf = (t: TextObj): number => movedY.get(t.id) ?? t.y;
      const shapes = st.objects.filter(
        (o) =>
          o.kind !== "text" && !o.locked && !o.hidden &&
          o.fill !== "transparent" && (o.opacity ?? 100) >= 80 &&
          !clipRefOf(o) && !frameIds.has(o.id)
      );
      const byTop = free.filter(movable).sort((p, q) => yOf(p) - yOf(q));
      for (const t of byTop) {
        const ty = yOf(t);
        const box = { x: t.x, y: ty, w: t.w, h: measuredH(t) };
        for (const s of shapes) {
          if ((idx.get(s.id) ?? 0) >= (idx.get(t.id) ?? 0)) continue;
          if (s.w * s.h > 3 * Math.max(1, t.w * t.h)) continue;
          if (overlapOf(box, s) > 0.5) {
            const gap = Math.max(8, Math.round(t.fontSize * 0.3));
            const wantY = Math.round(s.y + s.h + gap);
            if (wantY > ty) {
              const prev = movedY.get(t.id);
              if (prev === undefined) updates.push({ id: t.id, patch: { y: wantY } });
              else {
                const u = updates.find((x) => x.id === t.id);
                if (u) u.patch.y = Math.max(prev, wantY);
              }
              movedY.set(t.id, Math.max(ty, wantY));
              box.y = Math.max(ty, wantY);
            }
            break;
          }
        }
      }
    } catch {
      // shape pass never breaks text repair
    }
    if (updates.length > 0) {
      st.updateObjects(updates);
      fixed = updates.length;
    }
  } catch {
    // repair never breaks the batch
  }
  return { fixed };
}
