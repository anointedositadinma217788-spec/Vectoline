# Plan: Jimoo 2.0 — the AI computes intent; the engine computes geometry

## Goal
Make the free-tier AI design noticeably better, give it full sight of the
canvas, and make it use the same or fewer provider calls per message.
"100% better" is only claimed against a measured benchmark (Phase 0).

## Why designs are mediocre today (diagnosis from the code)

| # | Limiter | Where | Effect |
|---|---------|-------|--------|
| 1 | The model computes every x/y/w/h itself | `design-system.js` contract, `actions.ts` | Free/small models are weak at arithmetic. Results: overlaps, off-grid placement, sanitizer drops, rollbacks. Most of the safety layers (`sight.js` veto, `layout-repair`, `visibility-fix`, rollback) exist to clean up after this. |
| 2 | Round 1 is blind | `client.ts` `needsCanvasVision` | Pixels go out only on round 2, review, or "look at" phrasing. |
| 3 | Partial scene model | `summary.ts` | No `groupId`, no semantic roles, no image content (only size), 60-object cap, then a 4,000-char prompt cap. `sight.js` lists 12 texts. Crowded canvases are only partly visible to the model. |
| 4 | Tight output budget, verbose ops | `GROQ_MAX_TOKENS=1400`, `GEMINI_MAX_TOKENS=1500` | Full JSON ops with coordinates use about 40–70 tokens each, which limits how much a single call can build. |
| 5 | ~100+ hand-built templates unused by the AI | `src/canvas/templates/*` | Every build starts from zero, while pro layouts sit in the repo unused. |
| 6 | Round 2 always calls the model | `runAgentLoop` | About 2 calls per message, even when nothing visible is wrong. |
| 7 | Offline/mock brain is crude | `server/mock.js` | When quota runs out, quality drops sharply. |

Fix the cause (#1) rather than adding more guards, and use the spare quota
that saves for vision (#2, #3).

---

## Pillar A: Compose op + layout compiler (largest quality gain)

The model describes the design semantically. A deterministic client-side
compiler turns that into objects. The model writes no coordinates.

```json
{"op":"compose","format":"flyer","archetype":"split-hero",
 "palette":"ember-ink","type":"grotesk-serif","density":"airy",
 "sections":[
  {"role":"hero","art":{"query":"plumber at work"},"content":[
    {"role":"kicker","text":"24/7 SERVICE"},
    {"role":"headline","text":"No Leak Too Small","accent":"Leak"},
    {"role":"sub","text":"Licensed plumbers in under an hour"}]},
  {"role":"proof","items":["Licensed","Insured","Fixed price"]},
  {"role":"cta","text":"Call 555-0142","badge":"20% OFF"}]}
```

- **New `src/layout/compose.ts`** compiles the spec using `blueprint.ts`
  columns and baseline, a modular type scale (ratio set by archetype), real
  text measurement (`canvas/text.ts`), and the existing `headline`/`stack`
  logic. It emits ordinary `VecObject`s, auto-grouped per section, so
  everything stays editable and undo stays a single step.
- **Archetypes** (`src/layout/archetypes/`): 6–10 per format (flyer, poster,
  social, logo, card, banner). Each one is a function `(page, spec, tokens) → objects`.
  Seed them by extracting structure from the best existing templates.
- **Design tokens** (`src/layout/tokens.ts`): about 40 named palettes with
  roles (ground/ink/accent/muted, contrast checked when built), 12 font
  pairings across the 8 bundled fonts, and spacing scales. The model picks
  names, so it can't produce an ugly hex combination.
- Raw ops stay for edits and fine control. `compose` is additive, and the
  sanitizer validates names against the token and archetype lists.
- **Effect:** a full flyer takes about 150–250 output tokens instead of
  about 1,200. This fixes #1 and #4 and removes most rollback cases.

## Pillar B: Full canvas vision

1. **Scene graph v2** (`summary.ts`):
   - `groupId`, with groups collapsed to one entry that carries a bbox, a
     member count and roles. This removes the 60-object ceiling on large docs.
   - Inferred roles: background / headline / body / cta / decoration / image / chart.
   - A 3×3 region map (occupancy %, dominant colour, what sits there).
   - Alignment clusters (shared left edges and centers) and a hierarchy rank
     of texts by size.
   - Image content: dominant colours plus the user's asset query or label,
     computed locally. No bytes are sent.
   - A `compose` provenance tag, so the AI can re-flow a section it built
     ("make the hero taller") by editing the spec rather than nudging pixels.
2. **Set-of-marks preview** (`preview.ts`): the JPEG has small numbered
   badges drawn on it that match each object's `i`. The model can then point
   at "#7" from the picture and act on it with a valid ref. This connects
   what it sees to what it can change.
3. **Vision from round 1** on any non-empty canvas when the request goes to
   Gemini, at about 768px. Gemini bills images per tile, so this is
   inexpensive. Groq, which has the 8k TPM ceiling, keeps text-only sight
   unless its budget ledger says the image fits.
   **Verify current Gemini free-tier image token costs before enabling.**
4. **Selection zoom:** when something is selected, attach a second crop of
   the selection at higher resolution, so "fix this" requests are seen in detail.

## Pillar C: Local critic that replaces round 2

New file `src/ai/critic.ts` is deterministic and makes no network calls. It
scores WCAG contrast, margin consistency, grid snap, type-scale ratio
(headline ≥ ~2× body), whitespace balance across the region map, orphaned
elements, off-page items, and text overlap. It absorbs `summary.ts`
`auditIssues`, `layout-repair` and `visibility-fix` into one score.

- Fixable issues (snap, contrast recolor, overlap nudge) are fixed locally
  at no cost.
- Round 2 (the vision fix pass) runs **only when the score is below a
  threshold** after local fixes. It receives the residual issue list along
  with the set-of-marks preview.
- Target: about 1.2–1.3 provider calls per message on average, down from 2.

## Pillar D: Template retrieval and a real offline brain

- **Template index** (`src/canvas/templates/index.ts`, `server/`): tags,
  preset, palette and a structure fingerprint (section roles) for each template.
- On a new build, the server picks the 1–2 nearest templates for the brief
  (keyword/tag match, no embeddings and no extra calls) and puts a compact
  skeleton into the prompt as a starting point. Few-shot from real pro
  layouts makes the biggest difference for small models.
- **Offline brain v2** replaces the hard-coded `mock.js` poster. It takes the
  nearest template, swaps in the user's copy, palette tokens and archetype,
  and compiles it through `compose`. When quota runs out, users still get
  good designs.

## Pillar E: Quota governor v2 (same free tier, more output)

- **Budget ledger:** per provider and model, track RPM/TPM/RPD from response
  headers and tallies (this extends the existing `recordLimits` and
  `DAILY_USAGE`). Estimate the cost of each call before sending it and route
  to the provider with headroom instead of failing over after a 429.
- **Task-tiered routing:** edits and small tweaks go to the lightest model;
  `compose` builds and vision fixes go to the best free model with budget.
  Model names stay env-configurable.
- **Prompt-cache friendliness:** the static system prompt comes first and
  never varies per call, and volatile content comes last, so implicit caching
  can hit where providers offer it. **Verify which free-tier models cache.**
- **Compact wire format:** short keys for scene graph fields, and only the
  appendix and template that match the request.
- **Visible budget meter** in `ProviderSwitch`, based on observed headers
  only and labelled as an estimate, since exact remaining quota can't be read.

## Pillar F: Variations at no quota cost

The design is a spec, so the compiler can render alternatives locally. One AI
call can produce three thumbnails (archetype × palette × type swap), and the
user picks one. This is the most visible improvement and uses no extra calls.
UI goes in `src/ui/jimoo/`, reusing `TemplatePreview.tsx` rendering.

## Pillar G: Prompt v3

Rewrite `design-system.js` around `compose` first and raw ops second. Lists
of names replace long rules about geometry. Many current rules (stacking,
overlap, recolor) become unnecessary because the compiler can't break them.
Keep the response contract and honesty rules. Archive the cut text in
`docs/PROMPT-ARCHIVE.md` per the existing convention.

---

## Phases (each ends green: `npm test`, `npx tsc -b`, `npx vite build`, `?mock=1` working)

### Phase 0: Benchmark first (must exist before claiming "better")
- 30 briefs (10 flyer, 6 poster, 6 social, 4 logo, 4 card) in `docs/bench/`,
  each with exact copy.
- Headless runner: brief → actions → objects → critic score, plus
  calls/tokens used. Optional Gemini-as-judge with the rendered JPEG,
  rubric-scored and run only on demand.
- Record the current pipeline as the baseline (it extends `docs/baseline/`).
- **Done when:** the baseline table exists with score, calls/message,
  tokens/message, and the rollback rate.

### Phase 1: Sight (Pillar B.1 + B.2)
- Scene graph v2, set-of-marks overlay, and group collapse.
- **Done when:** a 200-object doc stays fully represented (via groups) under
  the prompt cap; the overlay numbers match `i`; and the tests cover role
  inference and collapse.

### Phase 2: Critic (Pillar C)
- `critic.ts`, with the old audit and repair modules folded in; round 2 is gated by score.
- **Done when:** bench calls/message ≤ 1.4 and the critic score is
  non-regressed against baseline.

### Phase 3: Compose (Pillars A + G), the core
- Tokens → archetypes (flyer and poster first) → compiler → sanitizer → prompt v3.
- **Done when:** bench design score ≥ +40% over baseline for flyer and
  poster, output tokens per build down ≥ 60%, and the rollback rate under 5%.

### Phase 4: Retrieval + offline brain (Pillar D)
- **Done when:** the offline brain scores within 25% of live on the bench,
  and adding retrieval raises the live score again.

### Phase 5: Vision everywhere + quota v2 (Pillars B.3, B.4, E)
- **Done when:** 50 consecutive bench messages run on free keys with 0
  unhandled 429s, every non-empty-canvas Gemini round carries the preview,
  and the meter shows the observed limits.

### Phase 6: Variations UI (Pillar F) + remaining archetypes
- **Done when:** one message gives 3 selectable variants with exactly 1
  provider call.

**Overall success bar:** bench design score ≥ 2× baseline (the "100%" claim),
calls/message ≤ 1.3, and the rollback rate under 5%. All of it measured on
free keys.

## Decisions needed (per SPEC boundaries, "Ask first")
1. **Op contract change:** add `compose` (additive; raw ops remain).
2. **Round 2 becomes conditional** on the critic score instead of always running.
3. **Vision from round 1** on Gemini for non-empty canvases.
4. **No new dependencies planned.** Everything builds on existing code
   (`blueprint.ts`, `text.ts`, `export.ts`, templates).

## Risks
- Archetypes can make designs look alike. Mitigate with variant knobs
  (asymmetry, density, accent device) and keep raw ops for custom work.
- Free-tier limits and model names change often. All are env-configurable,
  and the ledger reads them live instead of hard-coding.
- Role inference may be wrong on user-made docs. Roles are hints in the
  prompt and never drive destructive actions.

---

## Results (2026-10-08, free keys, 30-brief bench, `npm run bench` + `bench:judge`)

| | Baseline | v4 (all phases) |
|---|---|---|
| Visual judge (gemini-3.1-flash-lite, 0-100) | 44 | **61** |
| Same judge on 12 hand-built pro templates | — | 61.7 (ceiling reference) |
| Critic score | ~93 | 98 |
| Provider calls / message | ~2 | 1.0 (fix pass ran 1/30) |
| Output tokens / build | ~700 (up to 1,300) | 190 |
| Truncated/unreadable replies | 3/30 flyers | 0 |
| Offline brain critic score | 43.7 | 96.5 |

Judge by format (v4): flyer 66, poster 65, card 62.5, social 55, logo 50.
The literal "2x judge score" target (88) is above what this judge gives the repo's own pro templates,
so it is not reachable as stated; v4 reaches template parity (+39% over baseline).

Not verified in a real browser yet: set-of-marks drawing on the live canvas, selection crop, VariantStrip
thumbnails/clicks, provider-switch meter (all typecheck + build green; logic checked headless).
Next ideas by measured weakness: logos (50) and social (55) — richer mark construction and imagery.
