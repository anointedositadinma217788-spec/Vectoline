# Template remodel — plan (2026-11-05)

Goal: the gallery should look like Canva's templates (polished and professional), not like a flat wireframe.
Ship to Vercel (vectoline.vercel.app) when done.

## Why they look bad today (audit)

There are 306 templates in 11 categories (`src/canvas/templates/*.ts`, ~5,200 lines).

1. **The gallery shows the wrong fonts.**
   - Thumbnails are `objectsToSVG` → `<img src="data:…svg">` with **no embedded fonts** (`ui/home/thumbs.ts`).
   - Playfair, Bebas and Space Grotesk therefore fall back to Times or Arial in every thumbnail and on the hero wall.
   - The preview dialog injects the SVG directly, so it only shows the right font if that font happens to be loaded already.
2. **They are only flat boxes and text.**
   - 0 gradients, 0 shadows, 0 letter-spacing, 0 two-colour headlines, 0 curves or blobs, 0 photos, 0 clipped frames.
   - The engine supports all of these (`Gradient`, `Shadow`, `letterSpacing`, `spans`, `path`, `clip`, `image`).
3. **They use grey placeholder boxes.** "PHOTO", "IMAGE HERE" and "PORTRAIT" wells (`photoWell`) appear in about 20 templates.
4. **They use hard-coded y positions.** Text that wraps to an extra line runs into the next element. Nothing measures the stack.
5. **They have little type variety.** There are 8 fonts, Inter is used 591 times, and the same "bar, headline, body, footer strip" skeleton repeats.

## Approach

Build a **template design kit**, then rebuild every category on top of it, and add a **quality gate** so nothing ugly can ship again.

### Phase 1 — Kit (`src/canvas/templates/kit/`)

- [x] **Type**
  - `stack()` lays elements top to bottom by *measured* height with spacing tokens, so nothing overlaps.
  - `fit()` shrinks a headline until it fits its box.
  - Eyebrows with tracking.
  - Accent words via `spans`.
- [x] **Font pairings** (about 16), all from the 378-font catalog. Examples:
  - Fraunces + Inter
  - DM Serif Display + DM Sans
  - Instrument Serif + Manrope
  - Syne + Inter
  - Anton + Work Sans
  - Archivo Black + Inter
  - Cormorant Garamond + Montserrat
  - Bricolage Grotesque + Outfit
  - Unbounded + Sora
  - Bodoni Moda + Raleway
  - Abril Fatface + Lora
  - Caveat as an accent script
- [x] **Palettes:** about 24 curated, harmonised palettes (bg / surface / ink / muted / accent / accent-2), each contrast-checked.
- [x] **Decoration:** gradients (linear and mesh-like stacks of soft ellipses), soft shadows, blobs, waves, arches and leaves (path generators), dot grids (repeat), pills, buttons, badges, stickers, dividers, frames.
- [x] **Photo frames:** a real photo clipped into a rect, rounded rect, arch, circle or blob. A dominant-colour block shows while the photo loads or when offline.

### Phase 2 — Real photos (Unsplash, licence-compliant)

- [x] Run a one-off script that uses the existing stock engine (~20 searches, under the 50/h demo quota). It curates **about 80 photos**: food, fashion, people, interiors, nature, tech, fitness, travel, events, real estate, beauty and products.
- [x] Save them as a static catalog (`templates/photos.ts`) with id, URLs, photographer credit and colour.
  - Images stay hotlinked, as the Unsplash terms require.
  - "Use template" sends the `/use` download ping for each photo.
  - Credits show where stock credits already show.

### Phase 3 — Gallery shows the real thing

- [x] Thumbnails embed their fonts and inline their photos (small size).
  - Each is rasterised **once** to a small WebP, lazily as it scrolls into view, and cached.
  - A colour placeholder shows until it's ready.
- [x] The same pipeline serves the hero wall, the File › New-from-template menu and the preview dialog. The preview loads its fonts before showing.

### Phase 4 — Rebuild every category

Each format family (square, portrait, story, landscape/banner, print A-sizes, flyer, poster, business card, logo) gets about 25 **layout archetypes**. Examples:

- full-bleed photo with gradient scrim
- split photo / colour
- editorial serif
- giant-type poster
- arch frame
- collage grid
- card stack
- gradient mesh
- minimal luxury
- retro badge
- bento
- magazine cover
- price / product spotlight
- quote card
- event ticket
- receipt / menu list

Each template = archetype + its own copy + palette + font pairing + photo, hand-tuned where it matters.

Order of work: Classic → Social → Marketing → Business → E-commerce → Events → Personal → Print → Web → Entertainment → Niche.

The aim is **about 300 templates, all distinct**. Weak near-duplicates are replaced, not kept. Template ids stay the same, so existing links and tests keep working. Saved projects are not affected, because they store objects, not template references.

### Phase 5 — Quality gate (`bench/check-templates.ts`, added to `check:ai`)

For **every** template:
- [x] no text off the page, no text overlapping other text, nothing outside the 4% safe margin
- [x] contrast ≥ 4.5 for body text and ≥ 3 for large text
- [x] minimum text size per format
- [x] at most 2 font families plus 1 accent
- [x] no placeholder copy ("IMAGE HERE", "PHOTO", …)
- [x] at least one rich element (photo, gradient, shadow or curve)
- [x] `scoreDesign` ≥ 88
- [x] no two templates in a category with the same archetype + palette

`check-scene.ts` (which reads the flyer headline) is updated to match.

### Phase 6 — Verify and ship

- [x] Checks: `tsc`, oxlint, `npm test`, `check:ai`, build.
- [x] Render a contact sheet of all templates to PNG in the scratchpad. This is an offline script, not a dev server or browser rig. I look at every one and fix what looks off.
- [x] Port to the Vercel copy and verify there. Deploy with `vercel --prod`, then check that the live bundle matches.

## Size and cost

- This is the biggest change so far. Expect several long sessions.
- Phases 1–3 are done by me.
- Phase 4 is split across parallel helper agents, one category each, all working from the kit and the gate. That uses noticeably more tokens than usual.
- The gate keeps the quality consistent across agents.

## Status (2026-11-05)
Shipped: all 306 templates rebuilt (10 parallel agents + classic reference), 306/306 pass the gate, live on vectoline.vercel.app.
