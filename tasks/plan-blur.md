# Implementation Plan: Blur — user + Gimoo blur objects (2026-12-15)

> Written with `planning-and-task-breakdown` + `incremental-implementation`. Tasks live in
> `tasks/todo-blur.md`. This plan deliberately does **not** overwrite `tasks/plan.md` /
> `tasks/todo.md` (the Reliability plan still has unchecked tasks) — same convention as
> `plan-clipboard.md` / `todo-export.md`.

## Overview

Add blur to Gimoo in three meanings that must not be conflated, shipped as vertical slices:

| # | Meaning | Example request | Mechanism | Reversible? |
|---|---------|-----------------|-----------|-------------|
| A | **Object blur** — the whole object softens | "blur the background photo", "soften that glow ellipse" | Non-destructive `blur` field on any object, SVG `feGaussianBlur` (like `shadow`) | Yes — slider to 0, one undo |
| B | **Region blur inside a photo** — part of a photo softens | "blur her face", "blur the license plate" | Rect/ellipse regions drawn in the Image Editor, **baked** into pixels on Apply (like crop/adjust) | Only via undo (bake) — but the sharp pixels are gone from the file |
| C | **Background blur** — subject sharp, photo background soft | "blur the background behind her" | Blur tab reuses the existing bg-removal cutout mask: blur where alpha = 0, keep subject | Only via undo (bake) |

A frosted-glass **backdrop** blur (a pane that blurs whatever is *behind* it) is explicitly
**not** in v1 — see Risks. It gets a spike decision in Phase 4.

Everything is built the way `shadow`, `repeat`, and `overlay` already work — those are the
template for every layer below: a sanitized render-only field on the object, one filter-def
resolver shared by canvas and export, load normalization, a server sanitizer mirror, an AI
`style` patch, and a Design-panel group cloned from `ShadowGroup`.

## What exists today (verified in source)

- **No object blur exists.** `grep blur` hits only UI chrome (`backdrop-filter` glass in
  `src/ui/brand/*`, `src/ui/skin.css`) and the *shadow's* blur radius. `src/canvas/paint.ts:60`
  already emits `feDropShadow … stdDeviation="${s.blur / 2}"`, and `src/ui/home/Hero.tsx:175`
  shows a plain `feGaussianBlur` def works in this codebase.
- **Object model:** `ObjBase` in `src/canvas/types.ts:149` carries render-only effect fields
  (`shadow`, `repeat`, `clip`, …). Sanitizers `sanitizeShadow` / `sanitizeRepeat` /
  `sanitizeOverlay` live beside it and are applied on load in `normalizeObjects`
  (`src/store/doc.ts:607-615`). A new `blur` field follows exactly this path.
- **Rendering:** `ObjectNode.tsx:63` applies one SVG `filter` via `shadowFilterUrl(o)` to the
  body `<g {...common}>`; per-object defs are injected in `ObjectsLayer.tsx:77`.
  `src/canvas/export.ts` mirrors it: `node()` (`export.ts:214`) injects the filter attr and
  `objectsToSVG` collects defs (`export.ts:286-287`). Raster PNG/JPEG and the Studio critique
  image (`src/ai/studio/raster.ts`) go through `objectsToSVG`, so they inherit blur for free
  once the SVG def exists.
- **Inspector:** `src/ui/design/ShadowGroup.tsx` is the exact pattern (toggle, checkpointed
  sliders via `SliderRow`/`usePickerCheckpoint` in `rows.tsx`), mounted for every single
  selection in `DesignPanel.tsx:593,602`.
- **Image editing:** `src/imageedit/edit.ts` is pure/tested logic (adjustments on raw pixels,
  crop geometry), `render.ts` is canvas glue, `store.ts` bakes on Apply as **one undo step**
  and replaces `src` (`store.ts:57-62`). `ImageEditor.tsx` already has Crop / Adjust /
  Background tabs with a live preview (`PREVIEW_MAX = 1100`) and staged pointer math.
- **AI (Gimoo):** ops path is `server/tools.js` (`paintShadow` at :241, `sanitizeAction`,
  `rejectReason`) → `src/ai/client.ts` `CanvasAction` (`add`/`style` carry `shadow?`/`repeat?`
  at :28-30) → `src/ai/actions.ts` (`buildObject` sanitizes at :384-387; the `style` case
  handles set/clear-null at :852-863, with per-kind field filtering at :870-882). The canvas
  summary already reports shadow presence (`sh: 1`, `src/ai/summary.ts:41,351`), Studio
  hand-edit diff tracks shadow (`src/ai/studio/diff.ts:58`), and the Studio trigger keeps
  shadow tweaks on the instant ops lane (`src/ai/studio/trigger.ts:77` SMALL regex).
- **Checks:** `npm run check:ai` chains `bench/check-*.ts` files; server tests run via
  `npm test`. New work adds `bench/check-blur.ts` to that chain.

## Architecture decisions

1. **Canonical render = SVG `feGaussianBlur`, not CSS `filter: blur()`.** CSS would render on
   canvas but vanish in the string-built export SVG (`export.ts`), in `<img>`-rasterized PNG,
   and in svg2pdf. The shadow precedent (`paint.ts` defs shared by canvas + export) is the only
   correct seam. `feGaussianBlur` in a `<filter>` def, id per object (`vb-<id>`, mirroring
   `vs-<id>`).
2. **Stored value: `blur?: number` — a radius in world px, 0–64, rendered as
   `stdDeviation = blur / 2`** — the same convention as `shadow.blur` (`paint.ts:60`), so users
   and the model already have one mental scale ("Blur 12"). `0`/absent = field dropped on
   sanitize (like `curve: 0`), keeping old `.vl` files byte-identical.
3. **Blur + shadow compose into ONE filter.** An object can have both, but SVG allows one
   `filter` attribute. One resolver (`objectFilterUrl`) emits: shadow-only → today's def,
   blur-only → `feGaussianBlur`, both → one `<filter>` chaining `feGaussianBlur` (result
   `b`) into `feDropShadow in="b"`. This replaces the single-filter assumption in
   `ObjectNode.tsx:63` and `export.ts:214` in the same slice — no half-state where adding blur
   silently kills the shadow.
4. **Expanded filter region.** Default SVG filter region (−10%…120%) clips soft edges. Follow
   shadow's `x="-60%" y="-60%" width="220%" height="220%"` (`paint.ts:60`), and include the
   blur radius in `boundsOf` padding (`export.ts:249-273`, next to `maxShadow`) so a blurred
   glow isn't cropped in no-page exports.
5. **Object blur is NOT redaction — say so in the UI.** The sharp pixels/text remain in the
   document (selecting, copying, or sliding to 0 reveals them). The Design panel note and the
   Phase-2 baked region blur are the privacy-safe path. This distinction is a feature
   requirement, not copy polish: "blur the plate" done as object blur would be a false promise.
6. **Region blur (B) bakes on Apply; no persisted region field in v1.** Regions live only in
   the Image Editor session (`EditState`), exactly like crop/adjust today. Baking reuses
   `applyImageEdit` (one undo, `src` replaced, caps via `encode`) and guarantees the exported
   file — including vector PDF, which drops SVG filters (`export.ts:502-504`) — cannot leak
   the sharp region. A non-destructive region field on `ImageObj` (clipped blurred copy) is
   documented as a rejected-for-v1 alternative: it would put sharp bytes in every `.vl`/SVG
   and silently un-blur in vector PDF.
7. **Region pixels use a pure JS box blur, not `ctx.filter`.** `adjustPixels` (`edit.ts:75`)
   is the precedent: pure, unit-testable in `bench/`, identical everywhere. Canvas2D
   `ctx.filter = blur()` is uneven in Safari. Three box-blur passes ≈ gaussian; applied only
   inside each region's bbox (expanded by radius + feather), composited through a feathered
   mask (mask rendered small, blurred with the same pure function, upscaled).
8. **Region coordinates are in turned-image 0–1 space** (what the user sees on stage, after
   rotate/flip, before crop) — the same space `crop` uses. Radius/feather stored as fractions
   of the longest edge so preview (≤1100px), final (≤2400px), and crop mapping all scale by
   construction. `renderFinal` intersects regions with the crop rect and renormalizes.
9. **AI gets blur in two strengths, honestly separated.**
   - *Ops lane (instant):* `style`/`add` gain `blur: number | null` (set/clear like shadow).
     The model can blur whole objects and adjust amount — the summary must report the value
     (a `blur` number when present, not just a flag) or "blur it more" is impossible.
   - *Vision lane (Phase 3):* "blur her face / the background behind her" needs the model to
     *locate* something inside a photo. v1 does **not** auto-bake from a guessed box: Gimoo
     proposes a region (vision preview → 0–1 box), opens the Image Editor with that region
     pre-drawn **unapplied**, and the user confirms/adjusts. This also solves the async
     boundary: `applyAgentActions` is synchronous (`actions.ts:413`), while image baking is
     async (`loadBase`/`encode`) — the confirm-in-editor flow needs no executor surgery.
10. **Studio (program) lane is deferred, with one cheap exception.** `trigger.ts` SMALL regex
    gains `blur|soften|frosted` so blur asks stay on the instant ops lane even on Studio
    canvases. Teaching the Studio kit (`server/design/kit-api.d.ts` + runtime) a `blur` opt
    is a Phase-4 task, not v1 — ops blur covers the request.

## Phase 1 — Object blur (A): model → render → export → UI → Gimoo

One vertical slice per task (see `tasks/todo-blur.md` for acceptance criteria):

- **Task 1 — Model + sanitizers.** `blur` on `ObjBase`; `sanitizeBlur` in `types.ts`;
  load normalization in `doc.ts`; server mirror `paintBlur` in `server/tools.js` (lenient
  like `paintShadow`: number, `"12px"`, `{radius}`/`{blur}`/`{stdDeviation}`); `CanvasAction`
  types in `client.ts`. Garbage (NaN, negative, string junk, >64) clamps or drops — never
  reaches render. Old files load unchanged.
- **Task 2 — Canvas render + composed filter.** `paint.ts`: `blurFilterId/DefXml`,
  `collectBlurDefs`, and the composed `objectFilterUrl`/`objectFilterDefXml` (decision 3).
  `ObjectNode.tsx` + `ObjectsLayer.tsx` consume it. Selection outline stays outside the
  filtered group (verify), repeat copies inherit via the shared body.
- **Task 3 — Export parity.** `export.ts`: collect blur defs, inject composed filter,
  `boundsOf` pad. Raster inherits via SVG. **Vector PDF policy:** svg2pdf drops filters, so a
  blurred design exported as vector PDF must not silently lose the blur — raster-fallback or
  an ExportDialog warning (decide in-task; test it). This is the same known shadow caveat
  (`export.ts:502-504`); blur makes it user-visible enough to finally handle.
- **Task 4 — Inspector UI.** New `BlurGroup.tsx` cloned from `ShadowGroup` (toggle + radius
  slider 0–40, presets Subtle/Medium/Strong optional), mounted beside Shadow in `DesignPanel`
  for all kinds incl. image; locked objects already read-only. One history step per gesture
  via `SliderRow`. Includes the "not redaction" note (decision 5).
- **Task 5 — Gimoo ops lane.** `actions.ts`: `buildObject` + `style` set/clear (null clears,
  `clearAny` path), allowed for images (per-kind filter at :874 must keep `blur` — images
  delete fill/stroke/text fields but blur applies). Server: `paintBlur` already in Task 1;
  add `rejectReason` message + `design-system.js` prompt sentence + mock-brain keyword
  (`server/mock.js`). Summary: report blur amount (`summary.ts` + `scene.ts` wire passthrough).
  Studio cheap parts: `diff.ts` field, `readout.ts` note, `trigger.ts` SMALL regex.
- **Checkpoint A:** select any object → blur it → undo → save/reload `.vl` → export PNG + SVG
  (identical look) → ask Gimoo "blur the photo a bit / unblur it" on a ref'd object: one undo
  step, amount adjustable by follow-up.

## Phase 2 — Region blur inside a photo (B), baked

- **Task 6 — Pure logic.** New `src/imageedit/blur.ts` (pure, like `edit.ts`): `BlurRegion`
  `{shape: "rect"|"ellipse", rect: Rect01, radius, feather}` (fractions, decision 8),
  `clampRegion`, `intersectRegionCrop`, and `boxBlurPixels(data, w, h, bbox, radiusPx)`
  (separable, 3 passes, alpha-preserving). Bench-tested with synthetic pixels (variance drops
  inside, untouched outside bbox, edges of canvas safe).
- **Task 7 — Render pipeline.** `render.ts`: `applyRegions(canvas, regions, turnedSize)` —
  per region: crop bbox (+radius+feather margin) → box-blur copy → feathered mask (small
  canvas, pure blur, upscale) → composite. Wired into `renderPreview` (after adjust, so the
  softness survives colour) and `renderFinal` (regions mapped through crop, decision 8).
  `EditState` gains `regions`; `isUntouched`/`freshEdit` updated; no `store.ts` change —
  Apply already bakes as one undo.
- **Task 8 — Image Editor "Blur" tab.** New tab beside Background (`ImageEditor.tsx`):
  Rect/Ellipse tool, drag on stage reusing the fit/crop pointer math, region list with
  per-region radius + feather sliders and delete, "blur whole photo" shortcut that just
  sets a full-frame region (and points deep-blur users to object blur instead). Copy states
  applied blur is baked/permanent. Brush/freehand regions deferred (mask serialization cost).

## Phase 3 — Background blur (C) + Gimoo vision assist

- **Task 9 — "Blur background" composite.** In the Blur tab: if no cutout exists, run the
  existing removal flow (`cutoutCanvas`, consent/progress reuse); then composite = original
  pixels blurred where cutout alpha ≈ 0, sharp where alpha ≈ 255, feathered between (reuse
  `cleanAlpha` levels from `bgremove/cutout.ts:70`). Pure composite fn in `blur.ts` +
  canvas glue in `render.ts`; baked on Apply like everything else. Edge case: failed/empty
  mask (`judgeMask`) → message, no change.
- **Task 10 — Gimoo proposes the region, user confirms.** On a blur-a-face/plate/background
  ask with an image ref (or the selected image): send the existing page preview
  (`src/ai/preview.ts` explicit-inspection path), model returns a 0–1 region in **page**
  coords → convert via `drawnRect` (`bgremove/cutout.ts:120`) to image space → open Image
  Editor on the Blur tab with the region pre-drawn, nothing applied. Bad/outside box →
  editor opens with the tool armed and a note instead. No new executor op, no async surgery.
- **Checkpoint C:** "blur her face" → editor opens with the right box → Apply → exported PNG
  region is verifiably soft and the sharp data is not in the file; "blur the background" on a
  portrait keeps the subject sharp.

## Phase 4 — Polish & deferred decisions

- **Task 11 — Carry-through + perf + docs.** Eyedropper style-copy includes blur
  (`doc.ts` copy-style path, next to shadow); clipboard/paste verified to carry the field
  (same normalize path); measure pan/drag cost with several large blurred images — if SVG
  filter repaint hurts, drop the filter only while a gesture is active (selection outline
  already renders unfiltered). Kit API `blur` opt + one corpus template using a real blurred
  glow (replacing an opacity-circle fake) **only if** Phase 1 proves the look. Docs: prompt
  docs already updated in Task 5; add a spec note.
- **Backdrop spike (decision gate, no code committed):** a frosted pane in pure SVG requires
  duplicating everything below it, blurred and clipped to the pane — breaks on reorder/edit
  below, repeats, and NestClip. Options if ever wanted: (a) canvas-only HTML overlay
  (export diverges — rejected), (b) bake-on-export raster composite (heavy, stale previews —
  rejected for now), (c) restrict to "pane over a single image" baked region blur, which is
  just Task 6–8 with the region = pane shape. Recommendation: stay with (c); revisit only on
  user demand.

## Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Filter region clips the blur halo (edges cut off) | Med | Shadow's −60%/220% region (decision 4) + `boundsOf` pad; test a small rect at max blur in `check-blur` |
| Blur + shadow: one `filter` attr silently drops one effect | High | Composed single filter (decision 3) landed in Task 2, before UI/AI expose blur; bench asserts both effects in one def |
| Vector PDF (svg2pdf) drops `feGaussianBlur` → sharp export | High | Task 3 policy: raster fallback or dialog warning; regression check with a blurred fixture |
| Users treat object blur as privacy redaction; sharp data leaks in `.vl`/SVG | High | Decision 5 copy in panel; baked region blur (Phase 2) is the documented private path; bench asserts baked pixels changed and `src` replaced |
| SVG filter repaint cost when panning/zooming many blurred images | Med | Radius cap 64 (UI 40); Task 11 measurement gate before any gesture-time simplification |
| Safari canvas `ctx.filter` gaps | Med | Pure JS box blur (decision 7); no `ctx.filter` dependency |
| AI blurs the wrong object / wrong region | Med | Refs resolve through existing snapshot machinery; dropped reasons surface (`actions.ts` `drop()`); vision regions require user confirm (Task 10) |
| Async image baking vs synchronous `applyAgentActions` | Med | Avoided by design (decision 9): AI proposes, editor applies. Revisit only if auto-apply is ever demanded |
| Blur on text hurts legibility / contrast audits | Low | Allowed (user intent), but summary/critic treat blurred text as-is; no auto-fix touches blur |

## Verification (repo commands)

- `npm run build` (tsc + vite), `npm run lint` (oxlint) after every task.
- `npm test` — server sanitizer tests (`server/tools.test.js` pattern, Task 1/5).
- `npm run check:ai` — add `bench/check-blur.ts` (model/sanitizer cases, composed-filter
  defs, export contains blur def + filter attr, pure box-blur pixel variance, region/crop
  intersection math) and register it in `package.json` `check:ai`.
- Manual per checkpoint: reload-old-`.vl` compatibility, undo/redo counts, PNG/SVG/PDF
  exports side-by-side, one Gimoo blur + unblur round-trip, Image Editor Apply = one undo.

## Status

- 2026-12-15: **Effects toolbar group built** (user decision during planning):
  rail ▸ Effects ▸ Blur (new end-to-end: `blur` field, composed blur/shadow
  SVG filter, export, load normalization, `bench/check-blur.ts`) and Shadow
  (existing effect, now also a click-to-apply sub-tool). Entry point is the
  toolbar + options bar; the Design-panel `BlurGroup` (Task 4) is deferred.
  Still open: Gimoo ops lane (Task 5), vector-PDF filter-drop policy (Task 3),
  region/background blur (Phases 2–3).

## Phase 1.5 fix round (2026-12-15, user report: “click Blur — nothing happens”)

**Diagnosis (verified in source):** the click path exists and the apply helpers pass unit
checks (`bench/check-blur.ts`), and `toolOpts` is not persisted (no stale-state path in
`persist.ts`/settings bridge). The dead feel is UX + fragility:
1. Picking Blur/Shadow only swaps the far-away options-bar fields; with no selection the
   radius field changes nothing visible, and applying to an object gives no feedback.
2. Click-path values (`toolOpts.blurRadius`, `shadowDx…`) are trusted blindly — any
   `undefined`/`NaN` silently no-ops (`sanitizeBlur(undefined)` = clear).

**Fixes (tasks 12–15 in `todo-blur.md`):**
- **Tiny on-canvas Effects control:** a small floating panel appears the moment Blur or
  Shadow is picked (bottom-center of the canvas, like the zoom pill): live strength
  slider + presets + Off. With a selection it tweaks that selection live (one undo step
  per drag); without one it sets the next-click strength. Applying by click also flashes
  a short status so the effect landing is obvious.
- **Hardened click defaults:** `blurRadiusForClick` / `shadowForClick` in `effects.ts`
  fall back per-field to the documented defaults (12; shadow 0/6/10/45) on any
  non-finite value; explicit 0 still means “remove blur”. Unit-tested with garbage input.
- **One Images tool:** merge the Import group and the separate Photos (stock) slot into a
  single rail group **Images** with sub-tools **Import** (canvas image tool) and **Stock**
  (opens the Photos dock panel — an action, not a canvas tool). Same catalogue drives the
  phone strip; frees one rail slot and removes the duplicate image entry points.
- Re-verify (build, lint, `check:ai` incl. new click-path + toolbar checks in
  `check-blur`), then re-port to `vecoline vercel_exp` with the same preview → verify →
  promote sequence as the first deploy.

## Open questions (defaults chosen above — change any before build)

1. **Radius scale:** stored `blur` 0–64 with `stdDeviation = blur/2` (shadow convention),
   UI slider 0–40. Alternative: store stdDeviation directly. Default: shadow convention.
2. **Vector PDF:** raster-fallback silently, or warn in ExportDialog and let the user choose?
   Default: warn + fallback only on conversion failure (matches today's shadow behaviour
   least-surprise), revisit in Task 3.
3. **Region shapes v1:** rect + ellipse only (brush deferred). Default: yes.
4. **Multi-select blur:** panel/ai apply per-object via refs anyway; panel edits single
   selection only (like ShadowGroup). Default: yes.
5. **Studio kit `blur` opt:** Phase 4 optional. Default: defer.
