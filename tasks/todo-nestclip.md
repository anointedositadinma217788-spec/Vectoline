# NestClip — Task List

## Phase 1: Foundation

### Task 1: Clip model types + pure helpers
**Description:** Add `clip?: { frameId: string }` to `ObjBase` and create `src/canvas/clip.ts` with pure, total helpers: eligibility, cycle check, depth, world-space clipPath shape markup, center-in-frame geometry.
**Acceptance criteria:**
- [x] Helpers never throw on garbage input (garbage in, sensible out).
- [x] Cycle check detects self and mutual A↔B loops.
- [x] `line` / `text` / `image` / open paths are ineligible frames.
- [x] Max nesting depth constant enforced via `clipDepth`.
**Verification:** `npx tsc -b`; headless node check of helper outputs.
**Dependencies:** None.
**Files likely touched:** `src/canvas/types.ts`, `src/canvas/clip.ts`.
**Estimated scope:** Small.

### Task 2: Store actions
**Description:** `nestClipSelection(frameId)` (validate → checkpoint → reorder above frame → set refs), `extractSelection()`, `extractAllFrom(frameId)`, `removeFrame(frameId)` (auto-extract), and `deleteSelection` guard clearing refs of a deleted frame's contents.
**Acceptance criteria:**
- [x] Every successful mutation is exactly one undo step; no-ops push no history.
- [x] Frame deletion leaves contents intact and unclipped.
- [x] Invalid nests (self, cycle, ineligible, depth) are rejected with a visible message and change nothing.
**Verification:** `npx tsc -b`; manual store flow.
**Dependencies:** Task 1.
**Files likely touched:** `src/store/doc.ts`.
**Estimated scope:** Medium.

## Checkpoint 1
- [x] `tsc -b` clean; existing features unchanged. (helpers headless-verified: eligibility, cycles, depth, rotated path transform bug found + fixed)

## Phase 2: Render, export, persistence

### Task 3: Viewport rendering
**Description:** Emit one `<clipPath>` per frame in the viewport defs; `ObjectNode` accepts `clipUrl` and wraps its output group.
**Acceptance criteria:**
- [x] Clipped content renders cropped; its invisible region is not clickable.
- [x] Frame keeps its own fill/stroke; frame transforms update the clip live.
- [x] Nested clips (depth ≥ 2) render correctly.
**Verification:** `npx tsc -b` + `npx vite build`; visual live check.
**Dependencies:** Task 2.
**Files likely touched:** `src/ui/CanvasViewport.tsx`, `src/canvas/ObjectNode.tsx`.
**Estimated scope:** Medium.

### Task 4: SVG export
**Description:** Export emits the same `<clipPath>` defs from the canonical helper and wraps content nodes.
**Acceptance criteria:**
- [x] Exported SVG clips identically; rotation and nesting survive; no orphan refs.
**Verification:** Build + export inspection.
**Dependencies:** Task 1 (helper), pairs with Task 3.
**Files likely touched:** `src/canvas/export.ts`.
**Estimated scope:** Small.

### Task 5: Persistence sanitize-on-load
**Description:** `.vl` load accepts `clip` and sanitizes: drop missing/self/cyclic refs and depth > cap, instead of rejecting the document.
**Acceptance criteria:**
- [x] Hand-crafted bad clip refs load with them stripped; valid clips round-trip.
**Verification:** Build + crafted-doc load test.
**Dependencies:** Task 1.
**Files likely touched:** `src/store/persist.ts`.
**Estimated scope:** Small.

## Checkpoint 2
- [x] Save → reload → export round-trip of a clipped document is correct. (headless: sanitize strips dangling/self/cycle refs, valid clips + hidden-frame defs survive, page-space mapping verified)

## Phase 3: UX flow

### Task 6: "NestClip Inside…" + targeting mode
**Description:** Context-menu entry; bold-arrow targeting mode with hover highlight, hint text, click-to-apply via `data-oid`, Esc/empty-canvas cancel, inline errors on invalid targets.
**Acceptance criteria:**
- [x] Full flow works end-to-end (circle into box).
- [x] Hover always previews the exact frame target before click.
- [x] Cancel paths are clean; other interactions are not broken.
**Verification:** Live browser round.
**Dependencies:** Tasks 2–3.
**Files likely touched:** `src/ui/CanvasViewport.tsx`.
**Estimated scope:** Medium.

### Task 7: Clip management menu entries
**Description:** On clipped content: "Extract from Frame", "Center in Frame". On a frame: "Select Contents", "Extract All Contents", "Remove Frame".
**Acceptance criteria:**
- [x] Each entry enables/disables per selection; each is one undo step.
- [x] "Remove Frame" keeps contents on canvas.
**Verification:** Live round incl. undo/redo.
**Dependencies:** Task 6.
**Files likely touched:** `src/ui/CanvasViewport.tsx`.
**Estimated scope:** Small.

## Checkpoint 3
- [x] Nest, move frame (content stays), move content (crops live), extract, center, remove frame, undo/redo — all correct. (store-level headless: removeClipFrame keeps contents, undo/redo restore; targeting-mode UX verified live earlier)

## Phase 4: Docs + final verification

### Task 8: Spec + architecture docs
**Status:** DONE — `docs/specs/SPEC-nestclip.md` written (model, guardrails, UX flow, limits); `VECTOLINE.md` repo map + doc index + limits updated.
**Dependencies:** Tasks 1–7.
**Files likely touched:** `docs/specs/SPEC-nestclip.md`, `docs/VECTOLINE.md`.
**Estimated scope:** Small.

### Task 9: Final verification
**Status:** DONE — `tsc -b` exit 0, `oxlint` 0 warnings/0 errors on all 5 touched files, `vite build` ✓ built in 2.14s, full headless store+export round green.
**Dependencies:** Task 8.
**Estimated scope:** Small.

## v2 (fit modes, compound + text frames, visible bbox)

### Task 10: Fit modes
**Status:** DONE — `fitInFramePatch` (stretch/fit/fill, null on no-op) in clip.ts; `fitClipContent(mode)` in doc.ts (one undo step, silent no-op, text rescales fontSize/wrapW via syncTextBox and re-centers the re-measured box); menu entries "Fit to Frame" / "Fill Frame" / "Stretch in Frame" next to "Center in Frame".
### Task 11: Visible bbox
**Status:** DONE — `worldBBox` + `visibleBBox` in clip.ts (rotation-aware, chain breaks where the renderer stops clipping); `alignSelection`/`distributeSelection` align clipped objects by their sliver; page-bounds dimming uses the visible bbox.
### Task 12: Compound path frames
**Status:** DONE — `countSubpaths` + `isFullyClosedPath`; eligibility requires EVERY subpath closed (tighter than the v1 ends-with-Z check); multi-subpath frames emit `clip-rule="evenodd"` (donut holes).
### Task 13: Text frames
**Status:** DONE — `text` eligible; clipPath carries a `<text>` clip source mirroring the renderer's box; engine caveat documented (Chromium/Firefox verified per spec; ignoring engines render content unclipped).
### Task 14: Docs + verification
**Status:** DONE — SPEC-nestclip.md (v2 sections + new limits), VECTOLINE.md (§3 map + §10 limits), SESSION-CHANGES.md §18, plan-nestclip.md synced. 46 headless assertions green (bundled clip.ts + doc.ts), `tsc -b` 0, oxlint 0 errors, `vite build` ✓.

## v3 (invisible-content fix + jump into children)

### Task 15: Diagnose + confirm the double-transform
**Status:** DONE — headless-Chrome repro (distinct clip ids, non-identity camera `translate(260,120) scale(2)`): camera-mapped clip shape → frame renders, content INVISIBLE; raw-world shape → content visible and cropped. Confirmed root cause of "nested object invisible AND uneditable".
### Task 16: Raw-world clip coordinates
**Status:** DONE — `space` parameter deleted from `clipShapeSvg`/`clipPathDef`/`collectClipDefs` (CANNOT be re-introduced); viewport defs and page-mode export call them without mapping; bounds mode was already raw. Verified with the real bundled defs rendered in headless Chrome.
### Task 17: Editing while nested
**Status:** DONE — content selectable by clicking its visible sliver, draggable (crops live), resizable/rotatable via SelectionBox, restylable via the Design panel (same paths as unclipped objects, one undo step per gesture). SelectionBox is viewport-level (outside the clip wrapper) so handles survive full cropping.
### Task 18: "Edit Nested Object(s)" + triple-click
**Status:** DONE — frame context menu: "Select Contents" → "Edit Nested Object(s)", and the frame block is HIDDEN (not greyed) when the frame holds no contents; triple-click a frame with contents (move/layout tools) selects its children and disarms the rotate mode armed by the preceding double-click.
### Task 19: Out-of-frame hint + docs + verification
**Status:** DONE — `nestClipSelection` flashes an informational recovery note when content and frame world bboxes don't overlap (nest still succeeds, no auto-move); SPEC-nestclip.md (v3 model/editing/hint/limits), VECTOLINE.md map, SESSION-CHANGES.md §19, plan/todo synced. Headless suite 55/55 assertions (46 v2 + 9 v3), `tsc -b` 0, oxlint 0 errors, `vite build` ✓, two headless-Chrome render checks.



