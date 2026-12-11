# Implementation Plan: NestClip Frame-Follow ("Grouped Move, Free Child Edit")

## Overview

A clipped child stores only `clip: { frameId }` — a visibility link with no position coupling, so dragging a frame leaves children behind. This upgrade introduces one universal rule: **whenever a frame's center moves by (dx, dy), all transitive contents translate by the same (dx, dy), unless a content was explicitly moved in the same operation (moves exactly once).** Resize never scales contents (reveal-only), rotate never rotates contents (center-slide only), moving a child never moves the parent. Duplicate rewires copied nests to copied frames.

Decisions confirmed with user: rotate = center-slide, resize = reveal-only, duplicate-rewire in scope.

## Task List (COMPLETE — all verified)

### Phase 1 — Foundation
- [x] Task 1: `clipFollowSet()` + `clipFollowDeltas()` + `clipFollowLeaders()` in `src/canvas/clip.ts` (22/22 headless checks pass)

### Phase 2 — Translate paths
- [x] Task 2: `moveSelection` follow (arrow nudge) — `src/store/doc.ts`
- [x] Task 3: canvas drag gesture follow (orig-map expansion at dragstart) — `src/ui/CanvasViewport.tsx`
- [x] Task 4: align/distribute carry contents via `withClipFollow` diff helper — `src/store/doc.ts`
- [x] Task 5: rotate slides contents (leader center-delta, rotation untouched) — `src/ui/CanvasViewport.tsx`

### Checkpoint: Move parity ✅
- [x] Drag, nudge, align, distribute, rotate carry contents; one undo step each; Esc rolls back (snapshot covers full array)

### Phase 3 — Editors + duplicate
- [x] Task 6: `setObjectPosition` store action (own undo step) + TransformStrip X/Y repointed — `src/store/doc.ts`, `src/ui/design/DesignPanel.tsx`
- [x] Task 7: `duplicateSelection` rewires duped clip refs to duped frames — `src/store/doc.ts`

### Checkpoint: Complete ✅
- [x] `npm run build` ✓ · `npm test` 19/19 ✓ · `npm run lint` clean on touched files ✓ · headless 22/22 ✓ · Vite dev transforms all 200 ✓

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Double-move when frame + content both selected | High | `clipFollowSet` excludes explicitly-moved ids; Task 1 tests + Task 2/3 acceptance |
| Live drag perf | Low | O(1) map lookups, same write path; measure on 200-object doc |
| Stale follow set mid-gesture | Med | Resolved once at gesture start; clip refs can't change mid-drag |
| Locked content detaching | Low | Deliberate — lock means don't move, app-wide consistency |

## Out of scope

Resize-scaling contents, rotating content geometry, auto-centering on nest, z-order changes, render/export changes.
