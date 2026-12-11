# Plan: Design Output 2026 — trend-aware layouts on foundational rules

Status: started 2026-10-18 (user: "use this to plan a massive upgrade in gimoo design output, plan, immediately implement").

Sources named by the user: G2 "Graphic design trends 2026", Wacom "Design trends 2026", Jukebox Print
"20 design trends for 2026", Envato "Font trends 2026", Wixel typography trends, plus foundational rules
(Gestalt, type anatomy, grids, colour harmonies, print bleed, Bézier construction). The pasted list was cut
off, so the trend set below is the overlap those sources share as of the model's knowledge (cutoff June 2026),
not a quote from each article.

## Where design quality comes from

Every new Jimoo design goes through ONE path: the model picks names → `src/layout/compose.ts` computes all
geometry → the critic scores it. So the upgrade lives in the token set (`src/layout/tokens.ts`), the layout
compiler, the mark builder, and the prompt names (`server/design-system.js`). The model never draws
coordinates, so every new look is automatically aligned, contrast-checked and editable.

Measured weak spots (tasks/plan-jimoo-2.md results): logo 50 and social 55 on the visual judge, against
flyer 66 and poster 65. Layout variety is 8 layouts, so designs repeat.

## Trend → engine mapping

| 2026 trend (shared across the sources) | Engine change | Foundational rule enforced |
|---|---|---|
| Bento / modular grids | layout `bento`: rounded tiles on one gutter | Gestalt common region + proximity; one gutter, one radius |
| Neo-brutalism (thick outlines, hard offset shadows, flat loud colour) | layout `brutal` | figure-ground through outline weight; one shadow offset for every block |
| Expressive editorial type, serif revival, oversized headlines | layout `magazine` + type pair `serif-grotesk` | modular type scale; hairline rules on the grid; caps tracked, display tightened |
| Aurora / mesh gradients, soft glow, glass panels | layout `aurora` | text only on a solid panel (contrast stays measurable) |
| Retro-futurism / Y2K chrome, tech mono | palette `chrome-ice`, type pair `retro-tech` | complementary accent pair |
| Earthy, calm, "Cloud Dancer" whites, mocha | palettes `cloud-dancer`, `mocha-cream`, `matcha-sage` | analogous harmonies, one accent |
| Dopamine colour / maximalism | palette `dopamine` | split-complementary accent2 |
| Tactile print, risograph | palette `risograph` | two-ink duotone (spot-colour logic) |
| Contrast pairing (condensed display + serif text) | type pair `contrast` | x-height contrast between display and text |
| Distinctive geometric marks (logos lag) | marks `leaf`, `spark`, `drop`, true `arch` | Bézier construction: circle arcs with κ = 0.5523, tangent-continuous joins |

## Typography foundations (all layouts)

- Caps kickers get +0.14 em tracking (all-caps needs open spacing; type anatomy).
- Large mixed-case display titles get −0.015 em tracking; caps display faces get +0.02 em.
- Tracking is measured during fitting (measureLineWidth already includes it), so lines never overflow.

## Phases

### Phase 1: Tokens (palettes, type pairs, harmony accent2) — implement now
- [x] 1.1 `Palette.accent2?` — a second harmony colour for decoration only (never text), with `harmony` noted in mood.
- [x] 1.2 Eight palettes: cloud-dancer, mocha-cream, matcha-sage, brutal-yellow, dopamine, aurora, chrome-ice, risograph.
  Each passes the existing contrast contract (bench/check-compose.ts).
- [x] 1.3 Three type pairs on the bundled fonts: serif-grotesk, retro-tech, contrast.

### Phase 2: Layouts — implement now
- [x] 2.1 `bento` (portrait, square and landscape tile plans; empty slots collapse their tile).
- [x] 2.2 `brutal` (outlined cards, one hard shadow offset, square CTA block, outlined badge).
- [x] 2.3 `magazine` (masthead rule, oversized title, two-column deck, footer rule).
- [x] 2.4 `aurora` (gradient ground, gradient glows, solid glass panel holding all copy).
- [x] 2.5 Every new layout passes check-compose on flyer, sq, fbcover, bizcard and logo pages.

### Phase 3: Marks (Bézier) — implement now
- [x] 3.1 Path marks `leaf`, `spark`, `drop`; `arch` becomes a true arch (square base, semicircle top).

### Phase 4: Wiring — implement now
- [x] 4.1 Prompt names + a named-pattern "avoid" line (server/design-system.js); the drift test keeps them in sync.
- [x] 4.2 Sanitizer mark enum (server/tools.js).
- [x] 4.3 Offline brain + live style hint: trend moods pick the new palettes/layouts (server/offline.js).
- [x] 4.4 Variants rotate through the new layouts; every palette/type has an alternate (src/layout/variants.ts).

### Phase 5: Measure (needs the user's go — the live bench and judge spend quota/credits)
- [x] 5.1 `npm run bench:offline` (free): critic mean 96.5 before and after; no title split mid-word (see Results).
- [ ] 5.2 Live bench on Orion 2.0m Pro + Gemini judge, compare against bench/v4-judge.log by format.
- [ ] 5.3 Manual look at the four new layouts in the app.

### Later (not in this pass)
- New font families (a variable serif, an ink-trap grotesk, a blackletter for display) — new @fontsource
  dependencies plus fontUrls/outline/export wiring; ask first.
- Grain / paper texture (needs an SVG filter in render + export + preview raster; perf check on pan/zoom).
- Print bleed: extend backgrounds 3 mm past print presets and export with a bleed box (export clips to the page today).
- Critic: Gestalt checks (proximity ratio inside vs between groups, common alignment edges) as scored metrics.

## Results (2026-10-18)

**Bug found and fixed while measuring:** the text fitter broke a too-wide single word into characters
before trying a smaller size, so big one-word titles came out split ("ORBI / TAL", "GREENEDG / E").
`fitText` in src/layout/compose.ts now shrinks first and only breaks characters at the minimum size.

| Check | Result |
|---|---|
| Offline bench, 30 briefs, critic mean | 96.5 → 96.5 (webinar post now bento: 96 → 99) |
| Title lines that are word fragments | 0 |
| check-compose: 12 layouts × 5 page sizes, 26 palettes, 11 type pairs, 4 Bézier marks | all pass |
| Server tests / headless checks / build | 82 pass / 318 pass / pass |

**Live smoke test on Orion 2.0m Pro** (3 calls, temporary backend on 8788, compiled + scored locally):

| Brief | Claude chose | Critic | Est. cost |
|---|---|---|---|
| AI writing app launch poster | aurora · aurora · retro-tech · spark | 97 | $0.042 |
| Streetwear zine drop flyer | brutal · brutal-yellow · impact | 97 | $0.011 |
| Matcha bar Instagram post with a menu | bento · matcha-sage · serif-grotesk · leaf | 100 | $0.013 |

Open: aurora counts 8 colours (gradient stops + harmony stroke), a small palette-metric penalty.
