# Blur — Task List (2026-12-15)

## Status (2026-12-15, later same day)
- **Effects toolbar group shipped:** rail ▸ **Effects** with **Blur** + **Shadow**
  sub-tools (`toolGroups.ts`, flyout + phone strip), click-to-apply on canvas,
  options-bar strength fields, shared `src/canvas/effects.ts`.
- Task 1 (model/sanitizers, client half) ✅ · Task 2 (canvas render, composed
  filter) ✅ · Task 3 (SVG/PNG export + bounds) ✅ except the vector-PDF
  policy (still open) · Task 4 superseded by the toolbar (no panel
  `BlurGroup` for now) · Task 5 (Gimoo ops lane) ⏳ · Phases 2–3 ⏳.
- Verified: `bench/check-blur.ts` 22/22 (in `check:ai`), full `check:ai` exit 0,
  build clean. `npm test` 125/129 — the 4 failures are pre-existing
  env-dependent provider-routing tests (`deadline`/`openai-routing`/`turn`),
  untouched by this work (no server files changed).
- **Deployed 2026-12-15:** ported `gimoo` → `vecoline vercel_exp` (backup at
  `../vecoline vercel_exp-backup-2026-12-15`), preserving the Vercel
  adaptations (`localSessions`, `server/app.js`, `api/router.js`,
  `server/index.js` wrapper). Full `check:ai` in the copy exit 0 → preview
  `dpl_FzPdgVXYZPZ8KKjvJ9LL1mbkxGDB` verified → production redeploy
  `dpl_2z3EPQj9ZyUs7CvXhNvrKCFWBFpB` READY; aliases `vectoline.vercel.app`,
  `vectorline-studio.vercel.app`, `vectoline-johan217788.vercel.app` all point
  to it; prod `/api/health` ok. Previous prod `dpl_DbT71icGXNusQsKBkGU83ZfR1u8n`
  remains the rollback candidate.

Plan: [`plan-blur.md`](plan-blur.md). Tests: `npm test`, `npm run check:ai` (add
`bench/check-blur.ts`), `npm run build`, `npm run lint` after every task.
Rule per the plan: blur + shadow must compose into one filter before any UI/AI exposes blur,
and object blur is never presented as redaction.

## Phase 1: Object blur (A)

## Task 1: Blur model + sanitizers (client + server mirrors)

**Description:** Add `blur?: number` (radius px, 0–64, `stdDeviation = blur/2`) to `ObjBase`
next to `shadow`/`repeat`, with `sanitizeBlur`/clamp helpers; normalize on load like shadow;
mirror lenient parsing server-side (`paintBlur`, like `paintShadow`); add `blur` to the
`add`/`style` action types.

**Acceptance criteria:**
- [ ] Old documents without `blur` load byte-identical; `blur: 0` is stored as absent.
- [ ] Garbage (NaN, negative, `"abc"`, 9999, strings with `px`, `{radius}`/`{stdDeviation}` forms) clamps or drops — never reaches render; `null` means clear.
- [ ] Server sanitizer and client sanitizer produce identical canonical values for the same inputs.

**Verification:**
- [ ] `npm test` — new `paintBlur` cases in `server/tools.test.js` (valid, clamp, clear-null, junk, `stdDeviation` form).
- [ ] `bench/check-blur.ts` (created here, extended by later tasks) covers `sanitizeBlur`.
- [ ] `npm run build`, `npm run lint`.

**Dependencies:** None. **Files:** `src/canvas/types.ts`, `src/store/doc.ts` (normalizeObjects),
`server/tools.js`, `src/ai/client.ts`. **Scope:** Medium (4 files).

## Task 2: Canvas render — blur defs + composed blur/shadow filter

**Description:** In `paint.ts` add `blurFilterId`, `blurDefXml` (`feGaussianBlur`, expanded
filter region like shadow), `collectBlurDefs`, and `objectFilterUrl`/`objectFilterDefXml`
emitting shadow-only, blur-only, or one filter chaining blur → `feDropShadow`. Wire into
`ObjectNode` (replacing the shadow-only `filter` at `ObjectNode.tsx:63`) and the per-object
defs in `ObjectsLayer.tsx:77`.

**Acceptance criteria:**
- [ ] An object with blur+shadow renders both effects from one filter def; shadow-only output is unchanged from today.
- [ ] Blurred edge halo is not clipped (expanded region); selection outline is never blurred.
- [ ] Repeat copies inherit blur; hi-DPI/zoom do not change world-space radius.

**Verification:**
- [ ] `bench/check-blur.ts`: def XML for the three cases (blur-only, shadow-only, composed) + unique ids.
- [ ] Manual: small rect at max blur shows full halo; drag preserves behaviour.

**Dependencies:** Task 1. **Files:** `src/canvas/paint.ts`, `src/canvas/ObjectNode.tsx`,
`src/canvas/ObjectsLayer.tsx`. **Scope:** Medium (3 files).

## Task 3: Export parity (SVG/PNG/PDF) + bounds padding

**Description:** `export.ts`: collect blur defs in `objectsToSVG`, inject the composed filter
in `node()`, add blur radius to `boundsOf` padding. Decide vector-PDF policy (svg2pdf drops
filters): blurred designs must get raster fallback or an ExportDialog warning — never a
silently sharp vector PDF.

**Acceptance criteria:**
- [ ] SVG export contains the blur def + filter attr; PNG/JPEG raster matches canvas look.
- [ ] No-page export does not crop the halo; page export clips at page like canvas.
- [ ] Vector PDF of a blurred design is either raster-rendered or visibly warned about.

**Verification:**
- [ ] `bench/check-blur.ts`: `objectsToSVG` output assertions (defs, composed filter, bounds).
- [ ] Manual: export SVG/PNG/PDF side-by-side; open SVG in a viewer without the app.

**Dependencies:** Task 2. **Files:** `src/canvas/export.ts`, `src/canvas/paint.ts` (shared
resolver), maybe `src/ui/ExportDialog.tsx`. **Scope:** Medium (2–3 files).

## Checkpoint A1 (core)

- [ ] Canvas = SVG export pixel-look; shadow-only designs unchanged.
- [ ] `npm test`, `check:ai`, build, lint green.

## Task 4: Inspector UI (BlurGroup in Design panel)

**Description:** New `src/ui/design/BlurGroup.tsx` cloned from `ShadowGroup`: On/Off toggle +
radius slider (0–40, one history step per gesture via `SliderRow`), mounted beside Shadow for
every single selection incl. image. Note copy: object blur is reversible and **not** redaction.

**Acceptance criteria:**
- [ ] Toggle and slider work for rect/ellipse/path/text/image; locked object stays read-only.
- [ ] Slider drag = one undo step; toggle off removes the field entirely.
- [ ] Keyboard/aria labels match ShadowGroup standards.

**Verification:**
- [ ] Manual: blur each kind, undo/redo, reload `.vl`.
- [ ] `npm run build`, `npm run lint`; existing `bench/check-editor.ts` still green.

**Dependencies:** Task 2. **Files:** `src/ui/design/BlurGroup.tsx` (new),
`src/ui/design/DesignPanel.tsx`. **Scope:** Small (2 files).

## Task 5: Gimoo ops lane (style/add blur, summary, prompts, Studio cheap parts)

**Description:** `actions.ts`: `buildObject` accepts `blur`; `style` sets/clears it
(`blur: null` clears via the `clearAny` path), allowed for images (per-kind filter keeps it).
Server: `rejectReason` message, `design-system.js` prompt sentence, mock-brain keyword.
Summary reports the blur **amount** when present (`summary.ts` + `scene.ts` wire). Studio:
`diff.ts` tracks blur changes, `readout.ts` notes it, `trigger.ts` SMALL regex gains
`blur|soften|frosted` so tweaks stay on the instant ops lane.

**Acceptance criteria:**
- [ ] "blur the photo" / "unblur it" / "blur it more" work via refs and via current selection, one undo step per turn.
- [ ] Stale/wrong refs produce a dropped reason, not silence; invalid blur values name the field.
- [ ] Studio hand-edit diff sees a manual blur change (no phantom revert).

**Verification:**
- [ ] `npm test` (`tools.test.js` sanitize + rejectReason); `bench/check-blur.ts` actions cases
  (set/clear/adjust-amount/image-kind, mocked summary).
- [ ] `npm run check:ai` still green incl. `check-studio`.

**Dependencies:** Tasks 1, 3. **Files:** `src/ai/actions.ts`, `src/ai/client.ts`,
`src/ai/summary.ts`, `src/ai/scene.ts`, `server/tools.js`, `server/design-system.js`,
`server/mock.js`, `src/ai/studio/{diff,readout,trigger}.ts`. **Scope:** Medium-Large — split
server+prompt from client if it grows past ~5 files in practice.

## Checkpoint A: Object blur complete

- [ ] User: panel blur any object, save/reload, export PNG+SVG, undo.
- [ ] Gimoo: blur/unblur/adjust by ref and by selection, one undo; Studio canvas tweak stays instant.

## Phase 1.5: Toolbar effects that work + one Images tool (2026-12-15)

## Task 12: Harden effect click-path defaults + apply feedback

**Description:** Add pure `blurRadiusForClick(toolOpts)` / `shadowForClick(toolOpts)` in
`effects.ts` (per-field finite fallbacks: blur 12 when garbage/undefined, explicit 0 =
clear; shadow 0/6/10/45). CanvasViewport click and OptionsBar use them; a successful
click-apply flashes a short status (“Blurred — drag the slider to tweak”).

**Acceptance criteria:**
- [ ] Garbage/undefined toolOpts can never no-op a click; explicit radius 0 still clears blur.
- [ ] Clicking an object with Blur/Shadow selects it, applies the effect, and shows status feedback.
- [ ] OptionsBar Radius/X/Y/Blur/Opacity display the same fallbacks (never blank/NaN).

**Verification:** `bench/check-blur.ts` cases for both helpers (garbage, 0, valid);
`npm run build`.

**Dependencies:** Task 5 checkpoint A. **Files:** `src/canvas/effects.ts`,
`src/ui/CanvasViewport.tsx`, `src/ui/OptionsBar.tsx`. **Scope:** Small (3 files).

## Task 13: Tiny on-canvas Effects control (appears on tool pick)

**Description:** New `src/ui/EffectsControl.tsx` mounted beside the zoom/history pills:
visible immediately when Blur/Shadow is active; live strength slider (checkpoint-once
per drag) + presets (Off/Soft/Medium/Strong for blur; X/Y/Blur/Opacity for shadow) +
close (back to Move). Acts on the selection when there is one, otherwise sets the
next-click strength. Styled in `skin.css` (`.vl-effects-ctl`), range fill via `rangeFill`.

**Acceptance criteria:**
- [ ] Picking Blur (rail or shortcut path) instantly shows the control; picking any other tool hides it.
- [ ] Dragging the blur slider tweaks the selected object live in one undo step; with no selection it changes only the click default.
- [ ] Works with touch (≥40px targets) and keyboard (range + buttons labelled).

**Verification:** build + `check-ui-contract` (range fill rule) + focused checks;
manual click-through in dev.

**Dependencies:** Task 12. **Files:** `src/ui/EffectsControl.tsx` (new),
`src/ui/CanvasViewport.tsx` (mount), `src/ui/skin.css`. **Scope:** Medium (3 files).

## Task 14: Merge Import + Stock Photos into one Images tool

**Description:** Replace the `import` rail group and the separate Photos slot with one
**Images** group: sub-tools **Import** (`image` canvas tool) and **Stock** (panel action
opening the Photos dock). `RailTool` gains `panel?: "photos"`; `Slot.pick` and `PhoneBar`
route panel tools to `openPhotos`/`openDock("photos")` without setting a canvas tool;
icons fall back to `PhotosIcon`; distinct `photos` cursor for the cursor check.

**Acceptance criteria:**
- [ ] Rail shows one Images slot; hover/tap flyout lists Import and Stock; main button picks the remembered sub-tool.
- [ ] Stock opens the Photos panel and leaves the active canvas tool unchanged; Import still places images on canvas click.
- [ ] Phone tool strip shows both sub-tools and Stock opens the dock sheet there too.

**Verification:** `check-cursors` (distinct cursors incl. photos), `check-ui-contract`
(icons), `check-mobile`, `check-blur` toolbar assertions; build.

**Dependencies:** None (parallel with 12–13). **Files:** `src/ui/toolGroups.ts`,
`src/ui/LeftRail.tsx`, `src/ui/phone/PhoneBar.tsx`, `src/canvas/cursors.ts`. **Scope:** Medium (4 files).

## Task 15: Re-verify + redeploy (preview → promote)

**Description:** Full `check:ai` + build in `gimoo`; port changed files to
`vecoline vercel_exp` preserving adaptations (backup first); build + `check:ai` there;
preview deploy, verify files/health, production redeploy, verify aliases + prod health.

**Acceptance criteria:**
- [ ] `vectoline.vercel.app` and `vectorline-studio.vercel.app` serve the new build; `/api/health` ok.
- [ ] Blur/Shadow toolbar flow works on the live site (control appears on pick; click applies; slider tweaks).

**Verification:** preview + production deployment READY via Vercel MCP; alias list points
at the new production deployment.

**Dependencies:** Tasks 12–14. **Files:** deployment copy only (+ this todo). **Scope:** Small.

## Task 16: Un-stick the effect sliders + raise blur ceiling to 100 (2026-12-15 report)

**Description:** Root cause (debugging triage): `EffectsControl` roots lacked the
ZoomPill/HistoryPill guards (`data-ui` + `onPointerDown` stopPropagation), so slider
drags bubbled into `.vl-canvas` — `releaseFieldFocus` blurred the slider mid-drag and
the touch layer stole the gesture (stiff, stops mid-drag; Blur and Shadow alike).
Added both guards to both roots. Raised `MAX_BLUR` 64 → 100 (single source in
`types.ts`; slider + options-bar use it).

**Acceptance criteria:**
- [ ] Blur slider drags smoothly 0 → 100 on mouse and touch; Shadow sliders drag full-range.
- [ ] `sanitizeBlur(9999) === 100`; slider `max`/`rangeFill` use `MAX_BLUR`.
- [ ] Regression guard in `check-blur`: both control roots carry `data-ui` + stopPropagation.

**Verification:** `bench/check-blur.ts` (new wiring section), build, `check-ui-contract`,
`check-cursors`; redeploy via Task 15 flow.

**Dependencies:** Task 13. **Files:** `src/ui/EffectsControl.tsx`, `src/canvas/types.ts`,
`src/ui/OptionsBar.tsx`, `bench/check-blur.ts`. **Scope:** Small (4 files).

## Checkpoint: Phase 1.5
- [ ] Click Blur → tiny control appears → drag slider → object softens live → one undo restores.
- [ ] Images tool: one rail slot, Import + Stock sub-tools, phone strip agrees.

## Phase 2: Region blur inside a photo (B), baked

## Task 6: Pure region logic + box-blur pixels

**Description:** New `src/imageedit/blur.ts` (no DOM, like `edit.ts`): `BlurRegion`
(rect|ellipse, `Rect01` in turned-image space, radius/feather as longest-edge fractions),
clamping, crop intersection/renormalization, and separable 3-pass `boxBlurPixels` over a
bbox (alpha preserved, canvas-edge safe).

**Acceptance criteria:**
- [ ] Synthetic-pixels tests: variance drops inside region, pixels outside bbox untouched, ellipse corners untouched, radius 0 = no-op.
- [ ] Regions partially outside image/crop clamp or intersect without negative sizes.

**Verification:**
- [ ] `bench/check-blur.ts` imageedit section green; `npm run build`.

**Dependencies:** Checkpoint A (independent, but sequenced). **Files:**
`src/imageedit/blur.ts` (new), `bench/check-blur.ts`. **Scope:** Small (2 files).

## Task 7: Render pipeline (preview + final, crop-mapped)

**Description:** `render.ts`: apply regions (bbox crop → blur copy → feathered mask built
small with the pure blur → composite) after colour adjust in both `renderPreview` and
`renderFinal`, mapping turned-space regions through the crop rect. `EditState` gains
`regions`; `isUntouched`/`freshEdit` updated. Apply path unchanged (bake, one undo).

**Acceptance criteria:**
- [ ] Preview at ≤1100px and final at ≤2400px show the same region strength (fraction-based radius).
- [ ] Region half outside the crop renders only the inside half; rotated/flipped images blur where drawn.
- [ ] Untouched state (no regions, no other edits) still skips Apply.

**Verification:**
- [ ] `bench/check-blur.ts`: crop-intersection + radius-scaling math (pure parts).
- [ ] Manual: rotate + crop + region combo in the editor; Apply → one Ctrl+Z restores.

**Dependencies:** Task 6. **Files:** `src/imageedit/render.ts`, `src/imageedit/edit.ts`
(`EditState`). **Scope:** Medium (2 files).

## Task 8: Image Editor "Blur" tab UI

**Description:** New tab in `ImageEditor.tsx`: Rect/Ellipse tool, drag-to-draw on the stage
(reusing fit/pointer math), region list, per-region radius + feather sliders, delete/clear,
full-frame "blur whole photo" shortcut. Copy states applied blur is baked (permanent, undo
with Ctrl+Z) — distinct from object blur.

**Acceptance criteria:**
- [ ] Rect and ellipse regions draw, move/resize is out of scope (delete + redraw is v1).
- [ ] Region over a face/plate: exported PNG region is soft; file contains no sharp copy.
- [ ] Esc/Cancel discards all regions; Reset all clears them.

**Verification:**
- [ ] Manual E2E on a photo with alpha (cut-out) and opaque photo; `check-imageedit` green.

**Dependencies:** Task 7. **Files:** `src/ui/ImageEditor.tsx`, `src/ui/imageeditor.css`,
`src/imageedit/store.ts` (tab type). **Scope:** Medium (3 files).

## Checkpoint B: Region blur complete

- [ ] Preview/final/export agree; baked pixels verified; undo restores original exactly.

## Phase 3: Background blur (C) + Gimoo vision assist

## Task 9: "Blur background" composite from the cutout mask

**Description:** Blur tab action: run/reuse background removal (`cutoutCanvas` + consent
flow), composite blurred pixels where alpha≈0 with sharp subject where alpha≈255 (feather
via `cleanAlpha` levels), baked on Apply. Pure composite in `blur.ts`, glue in `render.ts`.

**Acceptance criteria:**
- [ ] Portrait test: subject edges sharp, background uniformly soft, no halo fringe.
- [ ] Empty/failed mask (`judgeMask`) shows a message and changes nothing.

**Verification:**
- [ ] `bench/check-blur.ts`: composite math on synthetic alpha/RGBA.
- [ ] Manual on a person + product photo.

**Dependencies:** Task 8. **Files:** `src/imageedit/blur.ts`, `src/imageedit/render.ts`,
`src/ui/ImageEditor.tsx`. **Scope:** Medium (3 files).

## Task 10: Gimoo proposes a region; user confirms in the editor

**Description:** On "blur her face / the plate / the background behind her" with an image ref
or selected image: use the existing explicit-visual-inspection preview path, model returns a
page-space box, convert with `drawnRect` to image 0–1 space, open the Image Editor on the
Blur tab with the region pre-drawn but **unapplied**. Bad box → editor opens tool-armed with a note.

**Acceptance criteria:**
- [ ] No pixels change until the user presses Apply in the editor.
- [ ] Whole-photo asks ("blur the background photo") still take the instant object-blur path (Task 5), not this flow.
- [ ] Ref resolution failure names what was missing (dropped reason / chat note).

**Verification:**
- [ ] `bench/check-blur.ts`: page→image box conversion cases (letterboxed photo, rotated image).
- [ ] Manual with a live provider if configured; mocked otherwise.

**Dependencies:** Tasks 5, 8. **Files:** `src/ai/client.ts` or new `src/ai/blur-region.ts`,
`src/ai/preview.ts` (reuse), `src/imageedit/store.ts` (preset region). **Scope:** Medium (3 files).

## Checkpoint C: Complete feature

- [ ] "blur her face" → confirm → Apply → exported file verifiably soft, sharp data absent.
- [ ] "blur the background" keeps subject sharp; object blur + Gimoo round-trips still pass.

## Phase 4: Polish & deferred

## Task 11: Carry-through, perf gate, docs, kit decision

**Description:** Eyedropper style-copy carries blur (next to shadow); clipboard/paste carry
verified; measure pan/drag with several large blurred images (simplify only while gesturing
if measured bad); add kit-api `blur` opt + one blurred-glow corpus template only if Phase 1
proves it; record backdrop-blur spike decision (stay with baked "pane over one image").

**Acceptance criteria:**
- [ ] Copy/paste and style-copy preserve blur; perf numbers recorded in the plan file.
- [ ] `tasks/plan-blur.md` status updated; docs/prompt notes consistent with shipped behaviour.

**Verification:**
- [ ] Full gate: `npm test`, `npm run check:ai`, `npm run build`, `npm run lint`.
- [ ] Manual export matrix (SVG/PNG/JPEG/PDF raster + vector) on a fixture with blur+shadow+region blur.

**Dependencies:** Checkpoint C. **Files:** `src/store/doc.ts` (style-copy), possibly
`server/design/kit-api.d.ts` + kit runtime, `tasks/plan-blur.md`. **Scope:** Medium (3–5 files).
