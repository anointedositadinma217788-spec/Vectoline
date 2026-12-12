# SPEC-nestclip — non-destructive clipping

> Status: v3 implemented. One canonical helper module (`src/canvas/clip.ts`);
> viewport, exporter, and store all call into it (paint.ts pattern). v2 added
> fit modes, compound (multi-subpath) + text frames, and visible-bbox align;
> v3 fixed the clip-coordinate double-transform (nested content was invisible
> and uneditable under any pan/zoom) and added frame → children editing.

## Model

- `VecObject.clip?: { frameId: string }` (types.ts) — the ref, nothing else.
  The frame is any OTHER object in the same doc; contents stay siblings on the
  canvas (no reparenting, no groups introduced).
- Rendering: `ObjectNode` wraps a clipped object's node in
  `<g clip-path="url(#vl-clip-<frameId>)">` with NO transform of its own, so
  the clipPath's `userSpaceOnUse` coordinates resolve in the space the
  referencing group lives in — which is WORLD space (the camera/page groups sit
  above it). The wrapper also crops hit-testing — content outside the frame
  can't be clicked through.
- defs: `collectClipDefs()` emits one `<clipPath id="vl-clip-<frameId>"
  clipPathUnits="userSpaceOnUse">` per referenced frame, with the frame shape
  in RAW WORLD coordinates and no mapping applied. **v3 fix**: v1/v2 passed a
  `space` mapping (`translate(camera) scale(zoom)` in the viewport,
  `translate(page.w/2 page.h/2)` in page-mode export) into the shape, on the
  theory that userSpaceOnUse resolves outside the referencing element. It
  resolves INSIDE it (spec §14.3) — so the shape was transformed twice, the
  clip region drifted away from the content, and any pan/zoom rendered the
  content invisible AND (because clip-path crops hit-testing) unclickable.
  Verified empirically with headless Chrome: camera-mapped def → nothing
  renders; raw-world def → content renders cropped. The `space` parameter was
  removed from the helpers so the mistake cannot be re-introduced.
- Export: `node()` injects `clip-path` into the object's `<g>`; frame
  eligibility is computed from the FULL object list, so a hidden frame still
  provides its clipPath (`collectClipDefs(live, all)`).

## Eligibility (isClipFrame)

Closed regions only: rect, ellipse, polygon, star, FULLY-closed paths (v2:
compound multi-subpath paths qualify when EVERY subpath ends on Z — inner
subpaths punch out as holes via `clip-rule="evenodd"` in the emitted clipPath),
and TEXT (v2: the glyph run IS the region — the clipPath holds a `<text>`
mirroring the renderer's box; Chromium/Firefox render it, some engines may
ignore it, in which case content just renders unclipped). Line, paths with an
open subpath, and images are not frames; the frame itself must not be hidden
or already clipped. Rules:

- `MAX_CLIP_DEPTH = 8` — nesting depth cap (clipDepth walks the chain; a
  cycle bottoms out at 0 rather than hanging).
- One content per frame is allowed N times over; one object has ONE clip ref.
- Never auto-center: content keeps its position on nest (explicit
  `centerClipContent` / `fitClipContent` actions exist).

## Validation & sanitization (drop, never reject)

- Store actions (`nestClipSelection`, `removeClipFrame`, …) return a string
  error when rejected; UI surfaces it inline (`nestClipError` flash).
  Rejections: self-ref, target already in that frame, would create a loop,
  ineligible frame ("lines can't be frames — use a closed shape", "open paths
  can't be frames — close every subpath first").
- On load (`normalizeObjects` in store/doc.ts, covering autosave restore AND
  .vl open), bad refs are STRIPPED instead of rejecting the doc: dangling
  refs, self-refs, ineligible frames, cycles, over-depth chains. Eligibility
  there (and in the exporter/viewport) comes from the same `isClipFrame`, so
  text and compound frames round-trip through persistence and export.

## History

Every NestClip action pushes exactly ONE undo step and only when something
changed (a silent no-op with a fresh undo entry reads as a dead Ctrl+Z):
`nestClipSelection`, `extractClipSelection`, `extractAllFromFrame`,
`removeClipFrame` (unclips contents AND deletes the frame in that one step —
content is never silently destroyed), `centerClipContent`, `fitClipContent`
(v2 — no-op fit returns null from `fitInFramePatch` and pushes nothing).
`selectFrameContents` pushes no history (selection only). Content z-order
moves just above its frame on nest.

## v2: fit modes (fitClipContent)

- `"stretch"` — non-uniform: content bbox becomes the frame bbox.
- `"fit"` — uniform scale so the content fits INSIDE the frame (letterbox).
- `"fill"` — uniform scale so the content COVERS the frame (overflow crops).
- All three are bbox-based and center the content on the frame (same
  rotation approximation as `centerInFramePatch`).
- Text content: `fontSize` rescales by the height ratio (the uniform scale
  factor for fit/fill, the vertical ratio for stretch), `wrapW` rescales by
  the width ratio, the text box is re-measured via `syncTextBox`, and the
  re-measured box is re-centered on the frame.
- Menu: on clipped content — "Fit to Frame", "Fill Frame", "Stretch in
  Frame", next to "Center in Frame".

## v2: visible bbox (visibleBBox)

- `visibleBBox(objects, id)` walks the clip chain the way the renderer
  applies it and intersects world bboxes (rotation-aware); a missing or
  ineligible frame ENDS the chain there (content renders unclipped from that
  point). Conservative for rotated shapes (intersection of rotated bounding
  boxes). Returns null when nothing is visible.
- Used by `alignSelection`, `distributeSelection` (clipped objects align by
  their sliver, not their unclipped box; unclipped math is unchanged) and by
  page-bounds dimming in the viewport (content fully cropped into the page
  stays undimmed). Selection chrome intentionally stays unclipped so
  out-of-frame handles remain usable.

## v3: editing nested content (the point of the feature)

- Nested content stays a first-class editable object: click its visible sliver
  to select it, then drag (crops live), resize/rotate via the
  viewport-level `SelectionBox`, or restyle via the Design panel — the same
  code paths as an unclipped object, one undo step per gesture.
- Frame → children entry points (both call `selectFrameContents`, which just
  sets the selection and pushes NO history):
  - Right-click a frame that holds contents → **"Edit Nested Object(s)"**
    (the entry is HIDDEN, not greyed, when the frame holds nothing).
  - **Triple-click** a frame that holds contents (move/layout tools) → the
    children become the selection. The preceding double-click arms rotate
    mode; the selection change (and an explicit `setMode(false)`) disarms it.
- Selection chrome (SelectionBox + handles) is drawn at viewport level,
  OUTSIDE the clip wrapper, so it stays visible even when the content itself
  is fully cropped — that is the recovery affordance.

## v3: out-of-frame recovery hint

A content nested entirely outside the frame renders invisible (cropped) and
its hit area is empty. `nestClipSelection` therefore checks the content vs
frame world-bbox intersection and, when they don't overlap, flashes an
informational note on the existing flash channel: "content is outside the
frame — triple-click the frame (or Edit Nested Object(s) → Center/Fit in
Frame) to bring it into view". The nest still succeeds and nothing is
auto-moved (the no-auto-center decision holds).

## UX flow

Right-click content → "NestClip Inside…" (needs exactly this one unlocked,
non-hidden, non-frame object selected) → bold-arrow crosshair targeting mode:
hover highlights the exact frame (cyan dashed outline + label), click applies,
Esc or empty-canvas click cancels, invalid targets flash a reason and stay
armed. Targeting mode suppresses the tool cursor and selection chrome. Context
menu also offers: on clipped content — "Extract from Frame", "Center in
Frame", "Fit to Frame", "Fill Frame", "Stretch in Frame"; on a frame that
holds contents — "Edit Nested Object(s)", "Extract All Contents", "Remove
Frame" (danger, keeps contents on canvas); on an empty frame these entries are
hidden. Triple-click a frame with contents to jump straight into them.

## Known limits

- Clipped content is only clickable where it is VISIBLE inside the frame (the
  clip crops hit-testing too). Content fully outside the frame therefore can't
  be clicked directly — reach it through the frame ("Edit Nested Object(s)" /
  triple-click), then drag it in or use Center/Fit in Frame.
- Selection chrome stays unclipped, so handles can sit outside the frame; the
  in-node dashed outline is cropped with the content.
- No boolean "intersect/punch" ACROSS objects: one clip ref per object, so a
  second shape can't further intersect the visible area (nesting chains are
  the only multiplication). Compound subpaths DO punch holes within one path
  frame (even-odd).
- Text frames rely on the SVG engine accepting `<text>` inside `<clipPath>`
  (true in Chromium/Firefox); an engine that ignores it renders the content
  unclipped rather than crashing.
- Text fit is approximate: glyph metrics don't scale exactly linearly, so
  the re-measured box may differ from the frame bbox by a few px.
- Rotated frames make visibleBBox an over-approximation (axis-aligned
  intersection of rotated boxes), not the exact sliver.
