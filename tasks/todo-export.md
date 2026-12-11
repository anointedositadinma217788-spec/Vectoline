# Export PDF/PNG/JPEG — Task List (COMPLETE)

All tasks implemented and verified. See `plan-export.md` for the design.

## Phase 1 — Core

### Task 1: Background-aware SVG builder ✅
**Acceptance:** default export byte-compatible (white rect present); `transparent: true` omits only the page rect.
**Verified:** headless checks — transparent differs from default ONLY by the page rect; objects/clips intact.
**Files:** `src/canvas/export.ts`.

### Task 2: PNG/JPEG raster pipeline ✅
**Acceptance:** PNG 1x/2x/3x dims = page×scale; PNG transparent on/off; JPEG always opaque white; quality clamp 0.5–1; filename `untitled-794x1123@2x.png`.
**Verified:** clamps + filename checks pass headless; build clean.
**Files:** `src/canvas/export.ts`.

## Checkpoint: Raster ✅
- [x] 20/20 headless checks pass (`.tmp-verify/export-check.ts`)

## Phase 2 — PDF + UI

### Task 3: PDF via jspdf ✅
**Acceptance:** exact page size in pt (595.5×842.25 for A4 verified empirically), always opaque, lazy import.
**Files:** `package.json` (jspdf@4.2.1), `src/canvas/export.ts`.

### Task 4: Export dialog + TopBar wiring ✅
**Acceptance:** EXPORT → choose PNG/JPEG/PDF → scale → transparent switch (PNG only, disabled+explained elsewhere) → JPEG quality slider → filename preview → download; Esc closes without touching canvas state; errors surface via `jimooError`.
**Files:** `src/ui/ExportDialog.tsx` (new), `src/index.css` (dialog/switch styles), `src/ui/TopBar.tsx`.

## Checkpoint: Complete ✅
- [x] `npm run build` passes
- [x] `npm test` 19/19
- [x] `npm run lint` clean for touched files
- [x] Vite dev transform smoke test (all modules 200)

## Manual browser check (recommended before shipping)
- [ ] Export PNG transparent ON → alpha outside shapes, white page gone
- [ ] Export PNG transparent OFF → white page present
- [ ] Export JPEG → white background, quality slider changes size
- [ ] Export PDF → opens, correct aspect, white background
- [ ] Toggle transparency ON, then export JPEG/PDF → still opaque
