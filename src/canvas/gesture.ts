// gesture.ts — the live state of a canvas gesture (tasks/plan-2026-11-02-feel.md,
// F1.1). While you move, resize or rotate, the overlays (snap lines, distance
// labels, rulers, readout pill, panels) read this tiny store instead of the
// document, so the document is written once, when the gesture ends.
import { useEffect, useState } from "react";
import { create } from "zustand";
import type { SmartResult } from "./smart";
import type { VecObject } from "./types";
import { clipRefOf } from "./clip";

export type GestureKind = "move" | "resize" | "rotate";

interface GestureState {
  kind: GestureKind | null;
  /** objects the gesture moves (a move: the dragged set incl. frame followers) */
  ids: string[];
  /** live move offset in world units (move gestures) */
  dx: number;
  dy: number;
  /** live snap lines / spacing marks (Smart tool, guides) */
  snap: SmartResult | null;
  /** the object under the mouse (hover outline), when no gesture runs */
  hoverId: string | null;
  /** readout pill: text + where (canvas-relative screen px) */
  readout: { text: string; x: number; y: number } | null;
  /** rotation dial: centre (world), radius (world) and the live angle (deg) */
  dial: { cx: number; cy: number; r: number; angle: number } | null;
  begin: (kind: GestureKind, ids: string[]) => void;
  setHover: (id: string | null) => void;
  setReadout: (r: { text: string; x: number; y: number } | null) => void;
  setDial: (d: { cx: number; cy: number; r: number; angle: number } | null) => void;
  setDelta: (dx: number, dy: number) => void;
  setSnap: (snap: SmartResult | null) => void;
  end: () => void;
}

export const useGesture = create<GestureState>((set) => ({
  kind: null,
  ids: [],
  dx: 0,
  dy: 0,
  snap: null,
  hoverId: null,
  readout: null,
  dial: null,
  begin: (kind, ids) => set({ kind, ids, dx: 0, dy: 0, snap: null, hoverId: null }),
  setHover: (hoverId) => set((s) => (s.hoverId === hoverId ? s : { hoverId })),
  setReadout: (readout) => set((s) => (s.readout?.text === readout?.text && s.readout?.x === readout?.x && s.readout?.y === readout?.y ? s : { readout })),
  setDial: (dial) => set({ dial }),
  setDelta: (dx, dy) => set((s) => (s.dx === dx && s.dy === dy ? s : { dx, dy })),
  setSnap: (snap) => set((s) => (s.snap === snap || (!s.snap && !snap) ? s : { snap })),
  end: () => set({ kind: null, ids: [], dx: 0, dy: 0, snap: null, readout: null, dial: null }),
}));

/**
 * A move can be shown by translating the dragged elements on screen (no
 * document writes per frame) unless it drags clipped contents without their
 * frame: their clip region is drawn in world space from the frame, so moving
 * the element would wrongly carry the clip along. Those keep the old path.
 */
export function transientEligible(objects: VecObject[], ids: Iterable<string>): boolean {
  const moving = new Set(ids);
  for (const id of moving) {
    const o = objects.find((x) => x.id === id);
    if (!o) continue;
    const frame = clipRefOf(o);
    if (frame && !moving.has(frame)) return false;
  }
  return true;
}

/** World box moved by the live gesture offset (identity when not moving those ids). */
export function offsetBox<T extends { x: number; y: number }>(box: T, dx: number, dy: number): T {
  return dx === 0 && dy === 0 ? box : { ...box, x: box.x + dx, y: box.y + dy };
}

/**
 * The live move offset for one object, at most `hz` updates per second — for
 * panels that show X/Y during a drag without re-rendering every frame. Returns
 * [0, 0] when that object isn't being moved.
 */
export function useLiveOffset(id: string, hz = 15): [number, number] {
  const [v, setV] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (s: GestureState): [number, number] => (s.kind === "move" && s.ids.includes(id) ? [s.dx, s.dy] : [0, 0]);
    const push = () => {
      last = performance.now();
      const next = read(useGesture.getState());
      setV((p) => (p[0] === next[0] && p[1] === next[1] ? p : next));
    };
    const unsub = useGesture.subscribe((s) => {
      // the final [0, 0] at release lands at once; frames in between are throttled
      if (s.kind === null) {
        if (timer) clearTimeout(timer);
        timer = undefined;
        push();
        return;
      }
      const wait = 1000 / hz - (performance.now() - last);
      if (wait <= 0) push();
      else if (!timer) timer = setTimeout(() => { timer = undefined; push(); }, wait);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [id, hz]);
  return v;
}
