# Vectorline Engine and AI Pipeline Review

## Scope

Static source review of the editor store, persistence layer, canvas summary compaction, AI action execution, and server provider flow. No runtime profile or test suite was run for this review. Findings below distinguish code-path defects from performance risks that still need measurements.

## Fixes in This Review

1. **Autosave recovery could delete the only recoverable save.** If reading/parsing the primary autosave threw, recovery attempted a backup and then removed the primary even when the backup write failed. The primary is now removed only after the backup write succeeds or an existing byte-identical backup is confirmed; recovery reports whether the original or backup was preserved.
2. **AI style and transform batches repeated full-canvas work.** Resolving and applying each ref separately scanned the full objects array multiple times. These actions now collect valid updates in one pass and commit them through a bulk store update, retaining the existing single checkpoint and dirty-state behavior.
3. **AI canvas compaction could exceed its advertised payload budget.** It forced at least twelve objects through even when they exceeded the budget and used a fixed overhead estimate. It now computes the JSON envelope size and skips objects that would exceed the configured maximum, keeping selected/recent objects first.

## Remaining Risks to Measure

- Autosave still serializes and synchronously writes the complete document to localStorage after its debounce. The cost will rise with large vector paths and embedded images; measure representative documents before changing storage semantics.
- Undo history keeps deep snapshots of the full object list. This can multiply memory use, but changing the representation risks user-visible undo behavior and needs a separate measured migration.
- The SVG renderer processes the full document. Profile frame time and React commits at realistic object counts before adding culling or virtualization.
- The session JSON store is synchronously rewritten, but it has explicit size and session caps. Capture route latency and event-loop delay before replacing it.
- Import and autosave validate object counts and individual fields, but a consistent whole-file byte budget should be designed alongside the persistence strategy for image-heavy documents.

## Proposed Tool: Layout Blueprint

### Goal

Give human designers and Jimoo one shared, adjustable layout system for margins, columns, gutters, and baseline rhythm. The guides should help people place and align objects directly, while Jimoo receives the same constraints as structured canvas context.

### Human workflow

- Open **Layout Blueprint** from the Vectorline tool rail or layout panel.
- Choose a preset such as poster, social square, story, or business card; adjust margins, columns, gutter, and baseline step.
- Show or hide page-safe, column, and baseline guides at any zoom without exporting them as artwork.
- Select one or more objects and align, distribute, or snap them to a selected guide or cell. Each commit is one undo step.
- Keep the underlying artwork fully editable; guide visibility and snapping can be switched independently.

### Jimoo workflow

- Include the active layout specification and safe region in the compact canvas summary.
- Instruct the model to use the grid for placement when enabled and to preserve the user's grid on edits.
- Let Jimoo propose a grid when none exists, but require confirmation before changing an existing layout specification.
- Use existing move, transform, align, and distribute operations for object changes; add only a small additive layout action if the current action contract cannot represent the user's requested grid configuration.

### Proposed interface

```ts
interface LayoutBlueprint {
  columns: number;
  gutter: number;
  margin: number;
  baseline: number;
  visible: boolean;
}
```

Validate all numbers against page dimensions. Keep guides as editor metadata, not vector objects, so they do not affect export, AI object limits, selection, or artwork history. The first implementation slice adds adjustable columns, gutter, uniform margin, baseline interval, guide visibility, old-file defaults, and shared AI context. Persist this metadata as an optional document field with a backward-compatible default for older `.vl` files. Exclude view-only `visible` state from exported artwork.

### Delivery plan

1. **Contract and compatibility:** define the layout type, preset calculations, bounds, and default behavior for existing documents. *(Implemented in the current slice.)*
2. **Human guide layer:** draw zoom-stable SVG guides outside the artwork layer; add show/hide and preset/edit controls. *(Implemented in the current slice.)*
3. **Direct manipulation:** add guide-aware snapping and explicit align-to-column/baseline actions; preserve pointer responsiveness and single-step undo.
4. **Jimoo integration:** send the blueprint in the canvas summary and add prompt guidance; only add AI actions if existing actions are insufficient. *(Implemented in the current slice.)*
5. **Finish gate:** manually verify export cleanliness, undo/redo, old-file loading, empty and crowded pages, zoom levels, and human/AI placement against the same grid.

### Acceptance criteria

- Guides never appear in exported SVG/PNG/PDF output and never count as artwork objects.
- Existing `.vl` documents load with the default layout and remain editable.
- Snapping is optional, predictable at any zoom, and does not move objects unless a drag or explicit align action commits.
- A human layout operation and a Jimoo layout operation use identical page-centered coordinates and guide geometry.
- Each committed multi-object adjustment has one undo step and redo restores the exact prior positions.
- The canvas summary remains within its payload budget when the layout metadata is present.

### Risks

| Risk | Mitigation |
|---|---|
| Guides become selectable/exported objects | Render them in a separate overlay layer and exclude them from document object arrays. |
| Changing document metadata breaks old files | Make the field optional, validate it at load boundaries, and default missing/invalid layouts safely. |
| Snap behavior feels sticky | Use a zoom-adjusted activation distance and make snapping independently toggleable. |
| AI overwrites a user's grid | Treat an existing layout as user-owned context; require an explicit request before changing it. |
| New summaries exceed request limits | Include only bounded numeric layout metadata and enforce the compaction budget. |
