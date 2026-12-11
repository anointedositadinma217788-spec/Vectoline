# Baseline — pre-diet prompt, Groq openai/gpt-oss-120b, empty canvas, 1 attempt each

Recorded before the canvas-understanding + prompt-diet push. A/B slices must beat this.

## flyer.groq (Sparkle cleaning, 15% off) — 15 ops
setPage, band x2, headline(2 lines), 6x add:text, rule, well, ellipse, rule.
Taste 3/5. Structure plausible (bands+well+badge-ish ellipse) but zone/boundary
geometry unverified from op list alone. No palette. No drops.

## logo.groq (Omi Academy) — 9 ops
setPage, band, well, headline(2), ellipse, text, rule, star, text.
Taste 2/5. Off-recipe: logo doctrine says ring + core + wordmark on clean
ground — the model built band + well + star + rule instead (decorative,
disorganized). Prime exhibit for the diet.

## poster.groq (NOISE FEST) — 11 ops
setPage, band x2, headline(2), 4x add:text, well, ellipse, rule.
Taste 3/5. Formula-adjacent (headline + well + rule) but accent-word,
badge-on-boundary and checklist compliance unknown.

## Standing notes
- All rounds live (no fallback), attempts=1, dropped=[].
- Free-tier 429s appear under rapid calls — pace live verification ≥45s apart.
- Backend must be restarted after prompt edits (SYSTEM lives in RAM).

## AFTER — diet + canvas enrichment + thinking budget (same 3 briefs)

### flyer.groq.after — 10 ops kept, 9.5s, 1 attempt
headline(3 lines), stack(checklist!), well, bands, rules, texts; reply names
the colorway ("navy & amber" — appendix influence). Formula structure visible.
Caveat: 3 ellipse badge attempts rejected by the sanitizer (bad geometry) —
watch item: badge-number guidance may need bounds emphasis. Taste 4/5. WIN.

### logo.groq.after — 11 ops, 8.5s, 2 attempts (thin-refine fired)
Mark cluster (ellipses/star/polygon) + 2-line wordmark, no well, no stray
texts. Mid-course correction shipped in this round: the first refine wording
was flyer-flavored ("checklist, CTA band") and contaminated a logo pass —
refine demand is now lane-neutral. Taste 3-4/5. WIN vs baseline 2/5.

### poster.groq.after — 9 ops, 5.4s, 1 attempt
Bands, well, 2-line headline, texts, rule. Same shape as baseline, no worse.
Taste 3/5. TIE (first pass already ≥6 ops, refine correctly stayed out).

Verdict: 2 wins + 1 tie, zero regressions, all live, 5-10s budget held. SHIP.
