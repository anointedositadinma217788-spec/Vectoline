# Universal File Engine: phase 1 (PDF first)

One **Open file…** for every design format. Each importer converts into Vectorline's
own document model (flat `VecObject[]` on one page). There is no second "imported"
model, so imported content works with the same tools, export, undo and Jimoo as
anything drawn by hand.

```
File ─► detect.ts (bytes, not the extension) ─► open.ts router
          │ vl / backup ─► persist.ts (unchanged loaders)
          │ svg         ─► svgImport.ts → new project
          │ png/jpg/webp/gif ─► new project sized to the image
          │ pdf / ai    ─► PdfImportDialog ─► pdf/importPdf.ts
          └ psd/eps/cdr/tiff/ora/legacy ai ─► clear "export it as …" advice

pdf/importPdf.ts (browser orchestrator)
  pdfjs.ts      the ONLY file that knows pdf.js (versioned adapter, lazy load, safe options)
  page.ts       page → operator list + geometry (96 px/in, ≤ 4800 px, /Rotate, CropBox)
  interpret.ts  operator list → scene of device-space items (pure)
  textlayout.ts glyph runs → lines → paragraphs (pure)
  fonts.ts      PDF font → catalogue family/weight (pure)
  build.ts      scene → native objects + image slots + raster tiles (pure)
  raster.ts     image decoding, isolated raster tiles, page render, visual match
```

Every pure stage runs headless in Node against the real pdf.js parser.

## What a PDF page becomes

Each item becomes the most editable object that still draws it faithfully, in the PDF's drawing order.

| PDF content | Becomes | Level |
|---|---|---|
| Rectangles, ellipses (4-arc), lines | native rect / ellipse / line | native |
| Any other path, compound paths | path with editable nodes; even-odd fill rewound to nonzero | native |
| Stroke width, caps, joins, dash | stroke settings (dash in stroke widths) | native |
| Fill/stroke opacity (`ca`/`CA`) | object opacity | native |
| Axial shading (`sh` or shading pattern) | linear gradient, ≤ 5 stops (fitted) | native |
| Radial shading | radial gradient, centre/focus approximated | approximation + warning |
| Rectangular clip | intersected geometry (rects) or crop (images) | native |
| Non-rectangular clip | transparent frame + NestClip (≤ 3 objects per frame) | native |
| Nested non-rect clips | innermost kept | approximation + warning |
| Text (Tj/TJ/'/") | text boxes: lines merged into paragraphs, leading → `lineHeight`, spacing → `letterSpacing`, colour runs → spans, rotation kept | native |
| Fonts | catalogue family + weight (exact, metric-compatible alias, or category fallback) | native / substituted, all listed |
| Italic / oblique | shown upright, counted | approximation |
| Images, inline images, stencil masks | embedded PNG/JPEG at native density (≤ 2400 px), placed, rotated, mirrored or cropped as in the PDF | native |
| Form XObjects | contents inlined with the form matrix + BBox clip | native |
| Optional content (layers) | hidden layers left out, counted | — |
| Page background (first opaque full-page rect) | page colour | native |
| Soft masks, tiling patterns, mesh shadings, knockout groups, Type3 / vertical / text-as-clip, unmapped glyph runs | **isolated raster tile**: only those operators, transparent background, named `Flattened: <reason> (not editable)` | raster fallback |
| Blend modes | drawn normal | approximation + warning |
| Annotations, form fields, comments | not imported, counted | — |
| Invisible text (OCR layer) | not placed, counted | — |
| More objects than one design holds | the overflow becomes one tile ("object limit reached") | raster fallback |
| Page beyond all of the above | whole page as one image (also the explicit "Flat page image" mode) | last resort |

Raster tiles use pdf.js's own renderer with `operationsFilter`: state operators
always run, and paint operators run only when they belong to the tile. Tiles
whose boxes don't overlap share one render pass.

## Reporting (nothing is invented)

The report after each import is built only from numbers counted during
parsing and building: text boxes and characters, vectors, gradients, images,
clip frames, tiles with their reasons, font substitutions (PDF name →
catalogue family, weight, match kind), hidden-layer items, annotations, and
undecodable images.

**Visual match** is the one percentage shown. It is measured, not estimated:
1 − mean absolute RGB difference between pdf.js's render of the page and
Vectorline's render of the imported objects, at 1×. It is only measured on
pages up to 3 MP and is labelled as a pixel comparison. It says nothing about
editability; the counts above it cover that.

## Security and privacy

- Bytes go to the pdf.js worker. There is no URL loading, XFA is off, and the
  scripting sandbox is never loaded (PDF JavaScript is not run).
- cmaps, standard fonts, wasm decoders and the ICC profile are served from our
  own origin at `/pdfjs/`, by a Vite plugin in dev and copied into `dist/pdfjs/`
  at build. The importer makes no third-party requests.
- Encrypted PDFs need their password. Nothing is bypassed, and the password
  stays on the device.
- The caps are 200 MB per file, 40 MP per decoded image, 50 pages per import,
  and 2000 objects per page. Embedded images must fit the document validator's
  8 MB data-URL limit and are shrunk until they do.
- Fonts embedded in the PDF are never extracted or re-embedded. Text is set in
  Vectorline's own catalogue fonts.
- Extracted text is document content. It becomes ordinary text objects and is
  never sent to Jimoo or any provider as an instruction.

## Tests

- `bench/check-pdf.ts`: 70 checks. These are self-generated fixture PDFs
  (`bench/pdf-fixtures.ts`, a tiny writer with correct xref) run through real
  pdf.js 6 in Node. They cover geometry in world space, every mapped construct,
  text merging, leading, spans, rotation anchoring, invisible text, gradients,
  even-odd, clip frames, image placement, form matrices, tiles, mask content,
  /Rotate, layers, scans, the object budget, font resolution, detection and
  malformed files.
- `bench/check-pdf-raster.ts`: 15 checks. These use real pdf.js rendering via
  `@napi-rs/canvas`. They prove that tiles contain only their own construct on
  a transparent background, that image pixels and orientation match pdf.js
  (including mirrored images), that enlarged images stay crisp, and that
  `visualMatch` behaves as it should.
- Both checks are part of `npm run check:ai`.

Not covered headlessly: the dialog UI, `ensureFont` loading, and the measured
visual match against Vectorline's own exporter, which needs a browser. See the
manual checks below.

## Decisions

- **One page = one project.** The document model is single-page. Multi-page
  PDFs import as several projects, and the first one opens.
- **pdf.js 6.5.438**, pinned with `--save-exact`. The operator list is an
  internal pdf.js format, so `pdfjs.ts` checks the major version and every
  operator it uses. To upgrade, re-run the PDF checks, then bump `TESTED_MAJOR`.
- **Fonts resolve to the catalogue.** Embedded PDF fonts are not loaded: that
  would be a licensing risk, and it would make text that can't be edited in
  other fonts.
- `TextObj.lineHeight` (0.6–4, default 1.2 = unchanged) was added to the
  model. Imported paragraphs keep their leading. Old documents are unaffected,
  and the validator accepts the field.

## Not done yet (known limitations)

- OCR ("recover text from a scan"). Scans are detected and said so.
- Adding a PDF page *into* the open design. Today a PDF always creates new
  projects, including from a canvas drop.
- PSD, ORA, EPS, CDR, TIFF and legacy (non-PDF) `.ai` are recognised, and the
  person is told what to export instead.
- No editable gradient strokes (they become solid, with a warning). No
  per-character kerning beyond one fitted letter-spacing per text box.
- AI files: only the PDF-compatible content is read. Illustrator private data is
  ignored, and the dialog says so.
- The Vercel copy (`../vecoline vercel_exp`) has not been updated.

## Changelog

- **2026-12-14 14:50 UTC**: phase 1. Added format detection, the open router,
  the PDF engine (interpreter, text layout, font resolver, builder, raster
  tiles), the PDF import dialog (page picker with thumbnails, editable/flat
  modes, password, progress with cancel, report), the `/pdfjs/` asset plugin,
  `TextObj.lineHeight`, and 85 headless checks. Wired into Home "Open file…",
  the editor File menu "Open file…" and canvas drop.
