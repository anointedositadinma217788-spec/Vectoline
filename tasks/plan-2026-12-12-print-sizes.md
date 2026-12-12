# Print sizes (2026-12-12)

Goal: a canvas you choose in inches / feet (cm, px too) prints at exactly that
size — a 5×5 ft flex comes out 5×5 ft, A4 comes out A4 — with a live preview
of the shape before the canvas is created.

## Model
- `Page.print?: { w, h, unit }` — the physical size in the unit the person chose
  (in | ft | cm). Pixels stay the working canvas: 96 px/in (CSS standard, what
  PDF export already assumes) up to a 4800 px long side (persist/AI cap); larger
  prints are designed at a reduced scale and exported at full size.
- `src/canvas/printSize.ts` (pure): unit conversion, canvas px for a print size,
  `physicalOf(page)` (validated `print`, else px / 96), recommended export dpi.

## Presets (researched)
- Print (in): A3, A4, A5, A6, US Letter, Flyer (A5), Business card 3.5×2,
  Invitation 5×7, Poster A2, Poster 18×24, Poster 24×36.
- New "Flex & banners" group (ft): Flex 2×3, 3×4, 4×6, 5×5; Banner 6×3, 8×4,
  10×4; Roll-up 33×79 in; Backdrop 8×8.
- Existing preset px values unchanged (templates + AI keyed on them).

## UI
- `PageSizePanel`: unit tabs (in default · ft · cm · px), W/H, swap orientation,
  live preview at true ratio with a scale reference (person for big formats,
  A4 sheet for small), size readout in all units, canvas px + print scale.
- Home: "+" blank canvas and "Design type" get the panel (custom size).
- Editor: Vectorline menu → Canvas size… uses the panel + "Flex & banners";
  option to scale the design to fit the new size; size chip shows ft/in.

## Export
- PDF page = physical size (in × 72 pt); > 200 in scales down 1:N, named so.
- PNG/JPEG for print pages: dpi choice (72 · 100 · 150 · 300, recommended by
  size) instead of 1×/2×/3×; dpi written into the file (PNG pHYs, JPEG JFIF)
  so the printer's software opens it at the right size.

## Verify
tsc, npm test (+ printSize unit tests), check:ai, vite build; then port to the
Vercel copy and deploy.
