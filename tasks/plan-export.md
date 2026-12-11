# Implementation Plan: Export PDF / PNG / JPEG + PNG Transparent Toggle

## Overview

Replace the single `EXPORT SVG` button with an EXPORT dialog that lets a finished design be saved as PDF, PNG, or JPEG at 1x/2x/3x scale, with a PNG-only on/off transparent-background switch (removes only the white page rect; objects unchanged). JPEG gets a quality control. Filenames follow `untitled-{w}x{h}@{scale}x.{ext}`.

## Architecture Decisions

- **Reuse `objectsToSVG` as the single source of truth.** New `ExportSvgOptions { transparent?: boolean }`; when transparent, the white page `<rect>` at `src/canvas/export.ts` is omitted — the ONLY difference (verified by test).
- **Raster via SVG `Blob` → `Image` → `<canvas>` → `toBlob`.** `scale` multiplies page px. PNG keeps alpha; JPEG/PDF always opaque (white floor painted — avoids black-background JPEG).
- **PDF = high-res opaque PNG embedded via `jspdf` (lazy dynamic import).** Image-inside-PDF accepted for v1; page size mapped CSS px → pt (`×72/96`), orientation passed from aspect (empirically verified no unwanted swap). True vector PDF deferred.
- **Transparent switch shows for all formats but is disabled outside PNG** with an inline explanation; the toggle never affects JPEG/PDF output even if previously on.
- **Existing `COPY` SVG / `downloadSVG` / `.vl` paths untouched** (kept per user).
- **Esc in the dialog uses a capture-phase listener + `stopImmediatePropagation`** so the canvas's window Escape handler doesn't clear selection behind the dialog.

## Task List

### Phase 1 — Core
- [x] Task 1: Background-aware SVG builder (`ExportSvgOptions`, transparent flag)
- [x] Task 2: PNG/JPEG raster pipeline (`objectsToRasterBlob`, `downloadRaster`, scale 1x/2x/3x, JPEG quality clamp 0.5–1, filename helper)

### Checkpoint: Raster
- [x] Transparent omits ONLY the page rect (20/20 headless checks pass)

### Phase 2 — PDF + UI
- [x] Task 3: PDF via jspdf (`downloadPDF`, lazy import, exact page geometry)
- [x] Task 4: Export dialog (`src/ui/ExportDialog.tsx` + `src/index.css` styles + `TopBar` EXPORT button wiring; format PNG/JPEG/PDF, scale, PNG-only transparent switch, JPEG quality slider, filename preview, busy/error states)

### Checkpoint: Complete
- [x] `npm run build` passes (tsc + vite)
- [x] `npm test` 19/19
- [x] `npm run lint` — no issues in touched files
- [x] Vite dev transform smoke test: `/`, ExportDialog.tsx, TopBar.tsx, export.ts, jspdf dep all 200

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Fonts missing in isolated SVG→Image raster | `await document.fonts.ready` before render (best-effort) |
| Remote images taint canvas | Decode failure surfaces `jimooError` message, no corrupt file |
| 3x large-page memory | Scale capped at 3x; dialog button disabled + "WORKING…" while rendering |
| jspdf bundle weight | Lazy `import()` — separate 399 kB chunk, loaded only on PDF export |

## Open Questions

- None outstanding. Resolved: keep SVG COPY path, JPEG quality control needed, filename pattern approved, plan filed as `plan-export.md`/`todo-export.md` to avoid clobbering the in-progress Reliability plan.
