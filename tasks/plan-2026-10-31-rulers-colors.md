# Plan: rulers + guides for checking alignment, colour search by name (2026-10-31)

Two features the user asked for:
1. "A ruler mechanic we can use to check alignments."
2. "Search for a colour from just the name, and keep the hex there."

Applies to this folder first, then ported to the Vercel copy (`../vecoline vercel_exp`) with the
diff-then-copy rule (memory: vectorline-vercel-copy). Desktop, tablet and phone are all in scope:
every interaction has a mouse path and a touch path (memory: vectorline-mobile-plan invariants).

## What exists today (baseline)

- **No rulers, no user guides.** Alignment help is the Smart tool's snapping (`src/canvas/smart.ts`:
  `collectTargets` → edges/centres of objects, page, Layout Blueprint grid; `snapMove` returns guides and
  equal-gap marks shown while dragging) and the Layout Blueprint columns/baselines
  (`src/layout/blueprint.ts`). Nothing lets you place your own reference line, and nothing reports
  "these edges are 2 px apart" after the drag is over.
- `VecObject.guide` exists, but it is a *construction shape* (dashed, skipped on export), not a guide line.
- Page state has its own undo history (`pastPage` in `src/store/doc.ts`), and the page travels with every
  save path (autosave, library, .vl file, backup).
- **Colour entry is hex only.** `HexInput` in `src/ui/ColorBar.tsx:20-57` accepts `#rgb/#rrggbb`, `none`,
  `transparent`. Separate hex fields exist in `src/ui/design/FillGroup.tsx:96`, `StrokeGroup.tsx:92` and
  `src/ui/brand/BrandPanel.tsx:93`. No colour-name data anywhere in `src/` or `server/`. Swatches are
  labelled by hex only (`aria-label={c}`).

## Decisions

1. **Guides live on the page:** `Page.guides?: { id: string; axis: "x" | "y"; pos: number }[]` in page
   coordinates (origin = page top-left, px). Because the page already has undo history and is saved
   everywhere, guides get undo/redo, autosave, library, .vl files, backups and the Vercel copy with no
   new persistence plumbing. Validators must keep the field (and cap it: ≤ 100 guides, finite pos within
   ±10 000 px). Never exported; never sent to the AI (out of scope).
2. **Rulers are screen-space chrome**, not SVG objects: a top and a left strip (18 px desktop, 22 px touch)
   drawn on one `<canvas>` each, following camera pan/zoom, ticks in page px with adaptive steps
   (1/2/5 × 10ⁿ so labels stay ≥ 50 px apart). They show the cursor position and the selection's extent as
   a highlighted band.
3. **"Check alignment" = guides + a live alignment report.** When a guide is placed, dragged or hovered,
   every object edge/centre within the snap tolerance is listed: *exactly on* (≤ 0.5 px, green tick) or
   *off by N px* (amber, with a one-tap "Snap to guide" fix). With one object selected, distances to the
   nearest guide/page edge on each side are labelled on the canvas.
4. **Guides are snap targets** (new setting `snap.guides`, on by default) for move, resize and drawing, via
   `collectTargets` — one source of truth with the Smart tool.
5. **Colour names: one shared `ColorField`** replaces the four hex inputs. Type a hex and it works exactly
   as today; type letters and a suggestion list appears (swatch · name · hex). The field always shows the
   hex; the nearest colour name sits beside it as a quiet label ("#9CAF88 · Sage").
6. **Name data:** the 148 CSS named colours plus a curated list of common design names (~1 200:
   sage, terracotta, mustard, navy, blush, charcoal…), in a lazy chunk loaded on first focus. Source must be
   MIT/CC0 (candidate: `color-name-list`, MIT, trimmed at build time by `scripts/build-color-names.mjs`
   into `src/color/names.data.ts`; never the full 30k list in the bundle). Nearest-name uses OKLab distance.

Rules for every slice: one behaviour change + a regression check (`bench/check-rulers.ts`,
`bench/check-colors.ts`, both in `npm run check:ai`), then `npx tsc -b && npm test && npm run check:ai &&
npx vite build`. Manual device checks are listed per phase (no screenshot rigs).

---

## Phase R — Rulers and guides

- [x] **R.1 Ruler maths (pure).** `src/canvas/rulers.ts`: `rulerTicks(camOffset, zoom, lengthPx)` →
  major/minor ticks + labels; `screenToPage` / `pageToScreen` for one axis. Test: steps at zoom 0.1, 1, 8;
  labels never closer than 50 px; origin at the page's top-left at any pan.
- [x] **R.2 Rulers on screen.** `src/ui/Rulers.tsx` inside `.vl-canvas` (carries `data-ui`, stops
  pointerdown): top and left strips + corner square; redraw per camera change (rAF), cursor marker,
  selection band. Setting `canvas.rulers` (default on for desktop/tablet, off for phones), toggled by
  Shift+R, the TopBar overflow, and the phone More sheet. Dark/light theme colours from CSS tokens.
- [x] **R.3 Guides in the document.** `Page.guides` (decision 1); store actions `addGuide`, `moveGuide`,
  `removeGuide`, `clearGuides` (each one page-history step; a drag = one step via the existing
  checkpoint pattern). Validators in `persist.ts` keep and cap them. Test: add/move/undo/redo, save →
  reload round trip, .vl import, backup round trip, a bad guide list is dropped not fatal.
- [x] **R.4 Make and move guides.** Drag out of a ruler creates a guide that follows the pointer
  (pointer events, owned by the starting pointer); drag a guide to move it; drag it back onto the ruler
  to delete. Context menu on a guide: Delete, Set position… (numeric), Lock guides, Clear all. Touch:
  long-press a guide for the same menu; plus buttons that need no drag — "Guide at selection: left /
  centre / right / top / middle / bottom" in the touch bar's More, so phones can place exact guides.
- [x] **R.5 Guides snap.** `collectTargets` takes `page.guides` (new `SmartSources.guides`, setting
  `snap.guides`). Move, resize and creation snap to them with the same tolerance; the Smart tool shows
  the guide highlight when snapping. Test: a box dragged within tolerance lands exactly on the guide;
  off when the setting is off.
- [x] **R.6 Alignment report.** `alignmentReport(objects, guide, tol)` (pure): for each object, its
  left/centre/right (or top/middle/bottom) against the guide → `on` | `off by Δ`. Canvas shows ticks on
  aligned edges and amber Δ labels on near misses while a guide is hovered, dragged or selected; a panel
  row in Design → Arrange lists them with "Snap all to guide" (one undo step). Test: on / off-by-1.5 /
  out-of-tolerance classification; rotated objects use their visible box (`visibleBBox`).
- [x] **R.7 Distance labels.** With one object selected and rulers on: distances to the nearest guide or
  page edge on all four sides; holding Alt (desktop) over another object shows the gap to it (Figma-style).
  Touch: a "Measure" toggle in the touch bar does the same for the next tapped object.
- [x] **R.8 Docs + checklist.** VECTOLINE.md section, `docs/mobile-checklist.md` rows for rulers/guides.

Manual: desktop (drag guides, snap, report, undo), iPad (drag from ruler with a finger, long-press menu),
phone (rulers toggle, "Guide at selection" buttons, report readable).

## Phase C — Colour search by name

- [x] **C.1 Name data.** `scripts/build-color-names.mjs` → `src/color/names.data.ts` (name, hex), CSS
  names first, then the curated list, deduped by name and near-identical hex. Licence noted in the file
  header. Lazy: `loadColorNames()` dynamic import, cached. Test: count, no duplicates, every hex valid.
- [x] **C.2 Lookup (pure).** `src/color/names.ts`: `findColors(query, limit)` ranks exact name, then
  prefix, then word prefix ("navy" finds "Navy blue"), then substring, then a small typo tolerance
  (1 edit for ≥ 5 letters); accepts hex input too. `nearestName(hex)` via OKLab ΔE. Test: "sage",
  "terracota" (typo), "light blue", "#1f9e9a" → nearest "Teal"-ish, ties stable.
- [x] **C.3 `ColorField` component.** `src/ui/ColorField.tsx`: combobox (ARIA like FontPicker), shows the
  hex; typing letters opens suggestions (swatch, name, hex, max 8); arrows/Enter/Esc; Enter on a hex
  commits as today; `none`/`transparent` kept where the old field allowed them. Desktop: dropdown
  portalled and clamped to the viewport. Phone/coarse: the list renders inline under the field inside the
  Colour sheet, 48 px rows, 16 px text. Nearest-name label next to the hex.
- [x] **C.4 Replace the four hex inputs** (ColorBar, FillGroup, StrokeGroup, Brand editor) with
  `ColorField`, keeping each one's commit/undo behaviour (ColorBar's `checkpointIfSel`, gradient stops).
  Test: same commits as before for hex input (no extra undo steps).
- [x] **C.5 Names everywhere colours are shown.** Swatch `aria-label`/`title` and the eyedropper's
  last-pick chip use "Name · #hex"; recent colours keep their hex. Optional modifiers in search:
  "dark …" / "light …" adjust OKLCH lightness of the base name.
- [x] **C.6 Docs + checklist** (desktop + phone rows).

Manual: type "sage", "dusty rose", "#ff6600" in the colour bar, a fill field and the Brand editor; phone
Colour sheet with the keyboard up (list stays visible).

## Status 2026-10-31: both phases shipped

The user said "begin" without answering the open questions, so the planned defaults apply: guides are
undoable and saved with the design, rulers use px, the list is the larger one. Differences from the slices:
- C.1: the npm registry was unreachable, so no external list: `names.data.ts` holds the 148 CSS names plus
  ~430 design names written for Vectoline (no build script). Modifiers ("dark", "light", "pale", "pastel",
  "deep", "bright", "vivid", "muted", "soft", "dusty") cover the shades in between.
- R.3: guides are stored in world units (same space as object x/y and the X/Y fields); rulers label from the
  page's top-left corner. The X/Y fields still show world values, so they differ from ruler labels by half
  the page size; changing the fields is a separate decision.
- R.4: "Set position…" is the number field per guide in Design → Arrange → Guides (no prompt dialog).
- R.7: distances show while dragging/resizing, with Alt held, or in touch Measure mode (not permanently).

## Order and size

C first (smaller, self-contained, immediately useful), then R.1–R.5 (rulers, guides, snapping), then
R.6–R.7 (the alignment report and distances — the "check alignments" part). Then port + deploy.

## Out of scope

- Sending guides or colour names to Jimoo (the AI already understands colour words; sharing this list
  with `server/tools.js` so "make it sage" maps to the same hex is a follow-up).
- Per-object rulers, angle guides, units other than px (mm/in on print presets is a follow-up).
- The full 30k colour-name list.

## Open questions for the user

- Should guides be undoable (planned: yes) and saved in the file (planned: yes)?
- Ruler units: px only, or mm/in for print presets?
- Colour names: about 1 200 common design names, or the CSS 148 only?
