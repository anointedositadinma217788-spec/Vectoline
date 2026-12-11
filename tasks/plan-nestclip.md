# Implementation Plan: NestClip (PowerClip-style non-destructive clipping)

## Overview

Add NestClip to Vectoline: select object(s) → right-click → "NestClip Inside…" → bold-arrow
targeting mode → click a parent (frame) object → content is non-destructively clipped to the
frame's shape. Content keeps its exact position (no auto-center, per user decision). Contents
stay directly selectable/editable; SVG clipPath provides cropping and click-through.

Tracked here (this file + `tasks/todo-nestclip.md`). The pre-existing `tasks/plan.md` /
`tasks/todo.md` (Reliability and Performance Recovery) are untouched and remain unchecked work.

## Architecture Decisions

- Flat model preserved: `clip?: { frameId: string }` reference field on `ObjBase`; no groups.
- One canonical clip helper module (`src/canvas/clip.ts`) shared by viewport defs and export.
- ClipPath geometry computed in world space (incl. frame rotation transform) so any element
  referencing it clips correctly regardless of its own transforms.
- Frame eligibility: rect / ellipse / polygon / star / closed path only.
- No destructive fit modes in v1; only non-destructive "Center in Frame".
- Frame deletion auto-extracts contents (safer than CorelDRAW); load-time sanitization strips
  dangling/cyclic/deep refs instead of rejecting the document.
- Mistake guardrails: no auto-center; unlocked-by-design; closed-simple frames only; cycle +
  depth-8 cap; hover-highlight targeting; no groups introduced.

## Task List

### Phase 1: Foundation
- [x] Task 1: Clip model types + pure helpers (types.ts, clip.ts)
- [x] Task 2: Store actions (doc.ts)

### Checkpoint 1: tsc clean, no behavior change for existing features � PASSED (headless helper verification: cycle/depth/eligibility OK; rotated-path clipPath transform bug found and fixed)

### Phase 2: Render, export, persistence
- [x] Task 3: Viewport rendering (CanvasViewport defs + ObjectNode clipUrl)
- [x] Task 4: SVG export (export.ts, canonical helper shared)
- [x] Task 5: Persistence sanitize-on-load (persist.ts)

### Checkpoint 2: save → reload → export round-trip correct

### Phase 3: UX flow
- [x] Task 6: "NestClip Inside…" + targeting mode
- [x] Task 7: Clip management menu entries (extract / center / select contents / remove frame)

### Checkpoint 3: full manual flow incl. undo/redo

### Phase 4: Docs + final verification
- [x] Task 8: SPEC-nestclip.md + VECTOLINE.md updates
- [x] Task 9: Final verification (tsc, build, lint, live round)

### Phase 5 (v2): fit modes, compound + text frames, visible bbox — DONE
- [x] Task 10: fitInFramePatch (stretch/fit/fill) + fitClipContent store action
       (+ text fontSize/wrapW rescale) + "Fit to Frame"/"Fill Frame"/
       "Stretch in Frame" menu entries
- [x] Task 11: visibleBBox + visible-bbox align/distribute/page-dim
- [x] Task 12: compound path frames (all subpaths closed, clip-rule="evenodd")
- [x] Task 13: text frames (<text> clip source; documented engine caveat)
- [x] Task 14: SPEC/VECTOLINE/SESSION-CHANGES updates + 46-assertion headless
       verification (tsc 0, oxlint 0 errors, vite build ✓)

### Phase 6 (v3): invisible-nested-content fix + jump-into-children — DONE
- [x] Task 15: Diagnose + empirically confirm the clip-coordinate
       double-transform with headless Chrome (camera-mapped def → content
       invisible; raw-world def → content visible/cropped)
- [x] Task 16: Fix — clip shapes in raw world coords; `space` parameter
       deleted from clipShapeSvg/clipPathDef/collectClipDefs; viewport defs +
       page-mode export no longer map (bounds mode unchanged)
- [x] Task 17: Verify nested content stays editable (click visible sliver →
       drag/resize/restyle; SelectionBox drawn outside the clip wrapper)
- [x] Task 18: "Edit Nested Object(s)" menu entry (hidden when the frame has
       no contents) + TRIPLE-CLICK a frame to select its children
- [x] Task 19: Out-of-frame recovery hint on nest + SPEC/VECTOLINE/
       SESSION-CHANGES updates + 55-assertion headless suite green

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Clip-path user-space vs rotated frames mismatch | Med | World-space clipPath incl. rotation transform; verify rotated frames live |
| Dangling refs after frame deletion | High | Store delete guard + load-time sanitize |
| Targeting conflicts with existing mousedown dispatch | Med | Modeled on the proven `eye`-tool branch |
| History pollution from failed nests | Low | Validate before `checkpoint()` |

## Open Questions

- None. Default confirmed: content keeps position on nest (no auto-center).



