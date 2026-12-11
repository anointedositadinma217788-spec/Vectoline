# Vectorline Upgrade Analysis: Two Features

## Scope

Full-codebase capability inventory (src/, server/, bench/) plus market research on vector editors (Inkscape, Figma, Kittl, Boxy SVG, SVG-Edit, Vectr, Paper), AI design tools (Recraft, Canva), and tracing libraries. Goal: pick the **two** features that most drastically upgrade Vectorline, with impact, feasibility, design, and delivery analysis.

## Where Vectorline stands today

Stronger than expected for its size (~27k lines TS/TSX):

- Full drawing suite: rect/ellipse/line/polygon/star/spiral, freehand + bezier pen, node editor with de Casteljau insert, shape-preserving delete, snap, segment bending.
- Boolean ops (union/subtract/intersect/exclude) via `polygon-clipping` (curves flattened).
- Non-destructive clipping masks (NestClip), flat groups, Layout Blueprint guides with smart-snapping.
- Jimoo AI with the compose engine (semantic slots → deterministic geometry), local variants, critic + repair loop, vision preview, sessions.
- ~280 templates, Unsplash integration, autosave + multi-doc library in localStorage.

The identity-level gaps:

| Gap | Severity |
|---|---|
| **No SVG import** (SVGs load as flattened `<img>` data URLs); SVG export is clipboard-copy only; PDF export is a raster PNG in a jsPDF page | A vector editor that can't open or ship vectors |
| **No brand memory** — every design starts from the 6 stock palettes/type pairings; no logo, no saved colors/fonts | The AI output is generic by construction; the judge ceiling reflects it |
| One page per document | Structural, expensive (flat doc model, autosave, AI summary, export all assume one page) |
| No components/symbols, no version history, no collaboration | Big builds, low payoff for a local-first portfolio app |
| Text: no align/line-height/italic, no text-to-outline | Real but incremental polish, not a leap |

---

## Pick 1: Vector Interchange — real SVG import, SVG file export, true vector PDF

### Why this is the drastic one

Vectorline is currently a **closed sandbox**: vectors can be made inside it but nothing vector can come in or leave intact. Among browser editors, this is exactly the line that separates "toy" from "tool" — SVG-Edit and Vectr sit below it; Figma, Kittl, Boxy SVG sit above it. Opening it unlocks, in one move:

1. **Asset ecosystem** — icon sets (Lucide, Tabler, Heroicons…), stock illustrations, and logos drop onto the canvas as *editable* objects. The Photos panel pattern extends naturally to an icons/illustrations tab.
2. **AI vector assets** — the market trend (Recraft V4 Vector, vectorizer plugins) is AI-generated *editable* SVG. Jimoo's `AssetPicker` can start suggesting vector marks and spot illustrations, not just Unsplash photos — but only if the app can parse SVG.
3. **Print-ready output** — current "PDF" is a raster screenshot; a flyer app whose PDF pixelates at print DPI undercuts its whole purpose. jsPDF (already a dependency) has vector path/text APIs, and `svg2pdf.js` is a maintained jsPDF plugin.
4. **Brand Kit dependency** — Pick 2 needs crisp imported logos; SVG import is its prerequisite, which is why these two features compound.

### Design

**Import (`src/canvas/svgImport.ts`):**
- Parse with `DOMParser` (no new dependency). Map a documented subset onto existing `VecObject` kinds: `rect/circle/ellipse/line/polygon → native kinds; `path` → `PathObj` bezier nodes (M/L/C/Q/S/T/Z; convert arcs to cubics); `text` → `TextObj` (best-effort font mapping to the 8 bundled families); `g` → flat tag group with composed transforms baked into objects (matches the existing no-nesting group model); `linearGradient` → existing 2–5 stop fill; unsupported paints (radial, patterns) degrade to nearest solid.
- Transforms: fully compose the CTM per leaf and decompose to x/y/w/h/rotation; skew gets baked into path coordinates.
- Safety: sanitize at the parse boundary — ignore `<script>`, `<foreignObject>`, event attributes, and external hrefs; enforce the existing 2000-object cap and reject oversized node counts with a clear message. SVG from the web is untrusted input.
- Fallback: anything unmappable rasterizes to the current `<img>` behavior with a toast saying which elements were flattened — never silently drop content.

**Export:**
- Wire the existing `downloadSVG()` into `ExportDialog` (it's written but unreachable — cheapest win in the whole plan).
- Vector PDF: render the existing export SVG through `svg2pdf.js` into jsPDF; keep raster PDF as a fallback toggle for documents dominated by photos. Inline remote Unsplash images first (the `inlineImages.ts` pipeline already exists).

**AI integration (additive):** imported objects already flow into the scene summary; optionally teach the asset suggestion path a `vector` asset type later. No contract change required for v1.

### Delivery slices

1. Wire `downloadSVG()` into the export dialog. *(✅ implemented — SVG format in ExportDialog with transparency toggle)*
2. SVG import of shapes/paths/solid fills/transforms via file-picker + drag-drop; fallback-to-raster path. *(✅ implemented — `src/canvas/svgImport.ts`; includes `scaleAbsPathD` in types.ts so curved/multi-subpath paths survive resizing, and a fix for the ellipse→path closing chord)*
3. Gradients, text, groups; import-report warnings. *(✅ implemented — linear gradients incl. href chains, single-line text with font substitution, one group tag per import, warnings to console + toast)*
4. `svg2pdf.js` vector PDF with raster fallback. *(✅ implemented — opt-in "Vector PDF" toggle; raster stays the pixel-exact default because bundled webfonts can't be embedded yet)*
5. Icons tab in the Photos panel backed by a bundled icon set. *(pending)*

### Acceptance criteria

- A Lucide/Tabler icon SVG imports as editable paths; node editor and booleans work on it.
- Round-trip: export SVG → re-import → visually identical, object kinds preserved for the supported subset.
- Vector PDF of a text+shape flyer stays sharp at 400% zoom and selects as text in a PDF viewer.
- A hostile SVG (script, foreignObject, external href) imports with those elements stripped, never executed.
- Import of a 5MB+ pathological SVG fails fast with a message, not a frozen tab.

### Risks

| Risk | Mitigation |
|---|---|
| SVG spec surface is enormous | Commit to a documented subset + graceful raster fallback; never aim for full conformance |
| Arc→cubic and transform decomposition bugs | Golden-file tests: fixture SVGs rendered and diffed in the existing bench headless renderer |
| svg2pdf.js feature mismatch (filters, shadows) | Pre-flight check: objects using unsupported features trigger the raster-PDF fallback with a notice |
| XSS via crafted SVG | Allowlist parser (elements + attributes), never `innerHTML` into the live DOM |

---

## Pick 2: Brand Kit — user palettes, type pairings, and logo, wired into Jimoo

### Why this is the other drastic one

Jimoo's structural weakness is that every design draws from the same 6 palettes and stock type pairings — output is *tidy but generic*, which is exactly what the bench judge plateaus on. Market research says brand consistency is the headline feature of the tools Vectorline emulates: Canva gates Brand Kit behind Pro as its flagship retention feature, and Recraft's differentiator is reusable brand styles for AI generation. For an **AI-first** editor, a brand kit is worth more than in a manual tool: it converts "generate a flyer" into "generate *my* flyer," on every single request, with zero extra prompting.

And the architecture is unusually ready for it:

- `Palette` in `src/layout/tokens.ts` is already semantic (`ground/surface/ink/muted/accent/accentInk/mood`) — a brand palette is just a user-authored entry in that same shape. The compose engine, variants, contrast checks, and critic all consume it unchanged.
- Compose already has a `mark` slot that *generates* a placeholder logo (circle/hex/star + initials) and even a `logo` page preset — the slot's semantics were designed for exactly the thing the brand kit supplies for real.
- Type pairings are tokens too; a brand pairing picks from the 8 bundled fonts in v1.
- `server/design-system.js` prompt names are test-enforced against tokens.ts, so extending tokens is a known, guarded path.

### Design

**Model (`src/brand/kit.ts`):**

```ts
interface BrandKit {
  id: string;
  name: string;
  palette: Palette;            // same semantic shape as tokens.ts
  type: TypePairing;           // display/body from bundled fonts (custom fonts later)
  logo?: { light: VecObject[]; dark?: VecObject[] }; // imported via Pick 1
  voice?: string;              // one line fed to compose as tone guidance
}
```

Stored in localStorage beside the library; a document records `brandId` so reopening keeps the association. Kits are user-owned context: Jimoo may *use* them freely but never edits a kit without an explicit request (same ownership rule the Layout Blueprint review established).

**UI:** a Brand tab beside Photos — create/edit kits, palette roles with live contrast validation (reuse the compose contrast checks), font pairing picker, logo upload (SVG via Pick 1, raster fallback), an "active brand" toggle. An "extract from this design" shortcut builds a kit from the current canvas's dominant colors/fonts — cheap to build on `readComposition`, and a demo-friendly flow.

**Jimoo integration:**
- Active kit's palette + type join the compose token tables for the session; the canvas summary names the active brand; the prompt instructs the model to prefer brand tokens unless the user asks to go off-brand.
- `mark` slot: when a logo exists, `markShape()` places scaled clones of the logo objects instead of generating a placeholder — a contained change at the single call site, honoring the light/dark variant against the band's background.
- Variants (`src/layout/variants.ts`) recompile within brand constraints → every variant strip option is on-brand for free.
- Templates: applying a template with an active brand remaps template palette roles to brand roles — turning all ~280 templates into branded starting points. This multiplies existing content instead of requiring new content.

**Measurability:** this is the rare feature the existing bench can score — run `bench/judge.ts` on briefs with a brand kit active vs. not, and add a `check-brand.ts` headless check asserting brand colors/fonts/logo presence in compose output. The compose-engine history (judge 44→51 from the compose change) sets the precedent of judging upgrades by measurement.

### Delivery slices

1. `BrandKit` model + storage + active-brand state; palette/type entries join the token tables; compose consumes them. *(✅ implemented — `src/brand/kit.ts`; the kit registers under the reserved token name "brand" via `tokens.setBrandPalette`, recipes round-trip it, summary.ts advertises it, server prompt instructs the model to prefer it)*
2. Brand tab UI: create/edit, contrast validation, activate. *(✅ implemented — Brand tab in the right dock; WCAG checks use the same role contract as the stock palettes, with "save anyway" override; includes "From this design" seeding from the live composition)*
3. Logo: import (after Pick 1 slice 2), `mark`-slot placement, light/dark selection. *(pending)*
4. Template palette remapping. *(pending)*
5. "Extract brand from canvas" basic version *(✅ in slice 2)*; `check-brand.ts` in bench + judge comparison run. *(pending — needs API quota)*

### Acceptance criteria

- With a kit active, a "make me a flyer" brief produces compose output using only brand palette roles and brand fonts; the logo appears via the `mark` slot where the layout calls for one.
- Variants stay on-brand; "go off-brand" in a brief is honored.
- Deactivating the kit or opening an old `.vl` file restores stock behavior exactly; documents referencing a deleted kit load safely.
- Brand palettes failing contrast validation can't be activated without an explicit override.
- `check-brand.ts` passes; judge scores on branded briefs ≥ unbranded baseline.

### Risks

| Risk | Mitigation |
|---|---|
| User palettes break compose's contrast assumptions | Validate at kit creation with the same contrast math compose uses; block or warn on activation |
| Prompt bloat in the canvas summary | Brand adds one bounded token entry + a name — same budget discipline as the blueprint metadata |
| Logo objects collide with compose's `compose:mark` recipe | Clones carry the `compose:mark` name prefix so `readComposition`/patches treat them as the mark slot |
| Server prompt / tokens drift | Extend the existing name-consistency server test to cover brand entries |

---

## Options considered and rejected

- **Multi-page/artboards** — highest structural cost: the flat `{page, objects[]}` model, autosave, library thumbnails, AI summary, critic, and export all assume one page. A worthy v3, but it's a refactor, not a leap, and it makes nothing *new* possible for the AI.
- **Raster→vector tracing** (imagetracerjs / VTracer WASM) — attractive and on-trend, but it's an input novelty; it depends on SVG-quality path handling anyway, so it's a natural *follow-up* to Pick 1.
- **Collaboration / cloud / version history** — wrong scale for a local-first, no-accounts portfolio app; CRDT infrastructure dwarfs both picks combined.
- **Components/symbols** — valuable but overlaps with what templates + compose groups already deliver here.
- **Text engine polish** (align, line-height, italic, text-on-path) — real gaps, but incremental; none changes what the product *is*.

## Why these two together

They compound: SVG import gives the brand kit crisp logos; the brand kit gives imported assets a reason to exist beyond one document. One upgrades the **editor's** ceiling (interoperability, print-grade output), the other upgrades the **AI's** ceiling (specific, on-brand generation) — the two halves of the product's pitch. Both are additive to the document model (optional fields, new import paths), so old `.vl` files stay valid, matching the compatibility discipline in `docs/vectorline-engine-ai-review.md`. And both are measurable with tooling that already exists (bench judge, headless checks, golden-file renders).

## Research sources

- Editor feature comparisons: [Colorlib free SVG editors](https://colorlib.com/wp/free-svg-editor-tools/), [Inkscape vs SVG-Edit](https://macmyths.com/inkscape-vs-svg-edit-which-svg-editor-should-you-use/), [Kittl vector suite](https://www.kittl.com/features/vector-suite), [Paper.design SVG roadmap](https://paper.design/docs/svg), [Gitnux SVG software roundup](https://gitnux.org/best/svg-editing-software/)
- AI vector trend: [Recraft × Figma integration](https://www.recraft.ai/recraft-integrations/figma), [Recraft alternatives roundup](https://www.eesel.ai/blog/recraft-ai-alternatives)
- Brand kit value: [PN on Canva Brand Kit](https://www.pn.com.au/blog/3-reasons-why-we-love-canvas-branding-kit/), [Restored316 brand-kit guide](https://restored316designs.com/canva-brand-kits-your-ultimate-design-companion/), [Brenda Cadman on Brand Kit plans](https://brendacadman.com/do-you-really-need-a-canva-brand-kit/)
- Tracing libraries (follow-up option): [imagetracerjs](https://docsearch.algolia.com/mcp/docs/repo/jankovicsandras/imagetracerjs), [VTracer](https://github.com/OneToolsCollection/visioncortex-vtracer), [svgit4me hybrid approach](https://npmjs.com/package/svgit4me)
