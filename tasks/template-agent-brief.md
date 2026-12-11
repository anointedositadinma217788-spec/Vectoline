# Brief: remodel one template category (Canva-quality)

Project: `C:\Users\HP Laptop\Documents\protfolio\gimoo` (Vite + React + TS vector editor, **not** a git repo).
The user says the current templates are "ugly, bad, disgusting". Your job: rebuild ONE category file so each
template looks like a polished, professional Canva template. Plan: `tasks/plan-2026-11-05-templates.md`.

## Read first
1. `src/canvas/templates/kit/core.ts` — the kit API (page-space coords, measured text, photos, shapes).
2. `src/canvas/templates/kit/tokens.ts` — 24 palettes and 16 font pairs. You may tweak colours with
   `shade(hex, ±amt)` or build a custom `Palette` object; stick to catalog fonts (see `src/canvas/fontCatalog.ts`).
3. `src/canvas/templates/kit/photos.ts` — 96 curated Unsplash photos (`key`, `alt`, `color`). Use them only via
   `k.photo(key, …)`. Don't add other image sources.
4. `src/canvas/templates/classic.ts` — **the reference**: six finished templates showing the patterns
   (arch photo + badge flyer, full-bleed photo + scrim poster, editorial square, script + display story,
   gradient business card, glow logo). Match or beat this quality.
5. Your category's current file: keep every template's `id`, keep the same COUNT, keep the export name. Reuse each
   template's topic (it's what users search for) but redesign it completely. You may change `name`, `presetId`
   (only ids that exist in `src/canvas/templates/presets.ts`) and `tags`.

Import exactly: `import { kit, linear, radial, shade, softShadow } from "./kit/index";` (the `/index` matters:
the node test loader doesn't resolve directories). Type import: `import type { Template } from "./index";`
(or keep the file's existing local type pattern). The exported array keeps its existing name and element shape.

## Design rules (what makes it look professional)
- One dominant element (headline or photo); at most 3 text sizes per design; generous margins (`k.m`), a clear
  grid; align things to shared edges/centres. Whitespace is good; empty grey boxes are not.
- Max 2 font families + optionally ONE script accent word (Caveat / Dancing Script / Pacifico). Use the pair's
  display face for headlines and body face for everything else. Uppercase eyebrows with tracking (`k.eyebrow`).
- Colour: start from one palette; accent colour used sparingly (one word, a button, a badge, a shape).
- Use the rich tools: real photos in frames (rect/round/arch/circle/blob), gradient scrims under text on photos,
  `linear()` gradient backgrounds, `radial()` glows, soft shadows on cards, blobs/waves/arches, dot grids,
  accent words (`accent:` option), pills/buttons, badges.
- Mix of archetypes: roughly half photo-led, the rest type-led / colour-block / gradient / illustration-from-shapes.
  No two templates in your file should share the same layout + palette. Vary palettes and pairs across the set.
- Realistic, concise copy (brand names, dates, prices, handles). Never "PHOTO", "IMAGE HERE", "LOGO", lorem.
- Text on photos needs a scrim or a solid panel behind it. Stack text with `k.below(prev, gap)` (never guess
  y positions after wrapped text). Give multi-line text a `width` (column) and `align`.
- Scale everything from `k.u` (1% of the short side) so it works at the template's format.
  Text must stay inside the page with a ~2.5% safe margin; min text size ≈ 1.8% of the short side.
- `text.align` (center/right) is supported by the engine (kit sets it; multi-line centred text renders centred).

## Process (mandatory)
1. Rewrite the file. 2. Gate: `node --import ./bench/loader.mjs bench/check-templates.ts <Category>` until
   **all pass** (fix designs, don't weaken the gate). 3. Look: render contact sheets
   `node --import ./bench/loader.mjs bench/tpl/sheet.ts <Category> <your scratch dir> 300` and Read every PNG.
   Critique each template honestly against Canva quality (balance, hierarchy, spacing, crop of photos — use
   `focusX/focusY/zoom` — colour harmony) and iterate. Do at least two look→fix passes. 4. Type-check your file:
   `npx tsc --noEmit -p tsconfig.app.json --incremental false` (ignore errors in files you don't own, report them)
   and `npx oxlint <your file>`.

## Boundaries
- Edit ONLY your category file(s). Do not touch the kit, classic.ts, index.ts, helpers.ts, bench files, other
  categories, or anything else. If the kit lacks something, write a small local helper inside your file, and
  mention it in your report (it may be promoted into the kit).
- No dev servers, browsers or screenshot tools beyond `bench/tpl/sheet.ts`. Don't run `npm run bench`, don't run
  `tsc -b`, never touch `.env`. Several agents work in parallel on other categories.
- Report back: template count, gate result line, the contact-sheet PNG paths, any kit gaps or engine problems you hit.
