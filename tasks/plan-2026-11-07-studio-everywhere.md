# Studio everywhere — master plan (2026-11-07)

**Goal (user, 2026-11-07):** every brain that can write code designs in Studio — Orion 2.0m Pro (claude),
Orion Pro (openai), Orion 1.5m (gemini), Orion 1.0m (groq), and new NVIDIA-hosted models. The old (classic)
pipeline is cut down to ONE job: quick, light changes on an existing design ("make it red", "move the logo
left", "fix the typo"). It never makes a design again. Also: Orion Pro misplaces things — teach every brain to
understand what its code actually produced.

Status: **Phase 1 + Phase 3 (NVIDIA) built 2026-12-04 (not deployed, not ported to the Vercel copy yet)**; phases 2, 4, 5 not started.
Decisions marked ✅ are locked; ⚠ are open (my recommendation given).

### Phase 1 — what shipped (2026-12-04)
- Sandbox origins: every object knows the kit call + program line that drew it (prelude sends the line,
  host.ts attributes new objects, ProgramResult.origins).
- `src/ai/studio/readout.ts`: the text map (page px, paint order, `#id k.call Lnn kind x,y w×h …`, user-added
  objects marked) + the checker's weak spots. Sent on every repair, edit ("THE CANVAS NOW") and look turn.
- Gate (src/design/gate.ts `consistencyIssues`), all WARNINGS: duplicate (facts, phrases, pieces between
  separators), empty-text, empty-card, dead-zone, near-edge, uneven-gaps. Calibrated on 306 templates vs 29
  Orion Pro bench designs: duplicate 10 % vs 34 %, dead-zone 2 % vs 14 %. Near-equal sizes / size counts were
  built, measured as no signal (templates trip them as often) and removed. Duplicate is not an error: templates
  repeat on purpose (invoices, "20% OFF" badges) — the model judges each.
- Orion Pro (openai) looks: render + readout after every design and edit (defects-only prompt, reasoning low),
  canvas image + readout before edits. Revision kept only if gate passes, hand edits survive and it adds no
  repeats/blanks. Gemini stays text-only and gets one tidy repair when the checker sees repeats/blanks.
- Prompts: KIT_LESSON in the system prompt (coords, return values, the k.photo/k.pill/k.panel traps, mistakes,
  a worked example that check-program runs through the gate); PLAN_STEP (LAYOUT PLAN before code, ADAPT brains,
  stripped from the reply by replyOf); no invented facts.
- Bench: `design-code.ts --app --provider …` runs the REAL app loop (runStudio → handleDesign in process).
- Tests: npm test 118, check-studio 117, check-program + gate checks, check:ai green, build green.

---

## Where we are (facts, 2026-11-07)

| Brain | Studio today | Judge /100 | Gate pass | Cost / design | Median time |
|---|---|---|---|---|---|
| Orion 2.0m Pro (claude) | yes, + render critique | 81.3 | 100 % | ~$0.19 | 51 s |
| Orion Pro (openai, gpt-5.4-mini) | yes, ADAPT, no critique | 70.0 | 97 % (first try 50 %) | ~$0.05 | 41 s |
| Orion 1.5m (gemini) | yes, ADAPT, no critique | 70.3 | — | $0 | 11 s |
| Orion 1.0m (groq, gpt-oss-120b) | **no** (prompt too big for free tier) | — | — | $0 | — |
| Old compose pipeline | everything else | 49.5 | — | — | — |

The classic pipeline currently also runs: new designs when Studio is off / brain unsupported / Studio failed
(silent fallback), big asks on canvases that have no Studio program (templates, hand-made designs, old designs),
chat answers, Review mode.

Orion Pro bench failure modes (30 briefs): half the first drafts fail the gate (overlap/overflow = "misplaced");
~8/30 repeat a fact (date/offer twice); unbalanced empty space; off-topic photos; generic logo marks.

---

## Phase 1 — Teach the code (all brains; fixes Orion Pro misplacement)

The model currently writes blind: it gets TypeScript signatures, never learns where things landed, and only
Claude ever sees a render.

1. **Layout readout.** After the sandbox runs, build a compact text map of what the program produced, in page
   space and reading order: `#id role kind x,y w×h | font size/weight | "text…" | fill`, plus page size and
   margins. Send it with every repair and edit turn ("this is what your code produced"). Text-only, ~300–800
   tokens. Works for every brain. File: new `src/ai/studio/readout.ts`, used by run.ts; server passes it through
   (`readout` field, length-capped in DESIGN_LIMITS).
2. **Plan → code.** Generate turn asks for a 4–6 line LAYOUT PLAN before the code block: zones in % of the
   page, the one dominant element, each fact → exactly one element, photo key + why it matches. The server
   strips the plan from the user-facing reply. Cheap reasoning scaffold for non-reasoning models.
3. **Kit field guide.** New `server/design/kit-guide.md` in the system prompt: 6–8 tiny worked patterns
   (stack with k.below, wrapped text needs width, centre a block with k.centerY, photo + scrim + text, card
   panel, footer pinned with k.pinBottom, logo mark + wordmark) each with "what it returns" and the classic
   mistake. Replaces guessing from signatures.
4. **New gate checks** (src/design/gate.ts, deterministic, all brains): duplicate fact (same date/price/offer
   string twice, normalised); large dead zone (> ~35 % of the page empty in one band while content is cramped);
   orphan element far from every group. Warnings feed repairs; only duplicates are errors.
5. **Orion Pro always looks — no button ✅ (user 2026-11-07: "anytime it wants to make an edit, it should
   view… have an understanding of the current canvas, maybe via code").** User's read: Orion Pro is very good,
   close-ish to 2.0 but not there — inconsistencies, leaves some things blank.
   - **Before every edit:** it gets (a) a render of the canvas as it is now (lift the Claude-only `image` rule in
     route.js for openai; gpt-5.4-mini reads images), (b) the readout of the CURRENT canvas mapped to its code —
     the sandbox records which kit call made each object, so the readout says `#p3_7 ← k.head("Summer Sale")
     at 64,120 420×96` — and (c) the hand changes (already sent). It edits knowing what its code drew and where.
   - **After every edit and every new design:** one look at the new render + readout (the critique turn,
     ADAPT-tuned: "fix blanks, inconsistencies, misplacement or reply SHIP"). Revision kept only if the gate
     still passes and the user's hand edits survive (same rule as Claude's polish).
   - Cost/time: ~+1–2¢ and ~+15–25 s per turn. Each call is its own request, so the 100 s Vercel limit holds;
     the look runs at reasoning effort "low" to keep the wait down. Gemini gets the same if its latency allows
     (free).
6. **Consistency + blank checks** (gate warnings → repairs, all brains), aimed at what the user sees:
   - blanks: a panel/card/frame with nothing inside, a photo frame whose key didn't resolve, empty or
     whitespace-only text, a dead band (> ~35 % of the page empty while content is cramped elsewhere);
   - inconsistency: sibling items (list rows, chips, cards, contact lines) with different font sizes/weights,
     widths or gaps; left edges of a stacked block off by a few px; > 3 text sizes; margins that differ
     left vs right.

Verify: npm test, check-studio, check:ai; **paid bench** Orion Pro 30 briefs (~$1.50) + free Gemini bench.
Target Orion Pro: first-try gate ≥ 75 %, judge ≥ 74, duplicates 0. Claude bench (~$6) only if asked — the
guide + readout change its prompt too, so it must not regress (prompt caching keeps cost per design flat).

### Phase 1 shape — a curriculum, not a longer rulebook (user 2026-11-07: "teach them what each code does")
- **Core lesson (always sent):** page space + k.u, what each call returns, stacking/wrapping, one full design
  annotated line by line.
- **Topic lessons (retrieved per brief, like examples):** photos + frame shapes (the kit's clipping), text on
  photos, cards/panels, lists/menus/pricing, logos, tiny formats, groups, icons, decoration — each with concrete
  "looks good" numbers (radius, shadow, contrast, spacing ratios).
- **Mistakes gallery:** bad code → what it drew (readout) → fixed code.
- **Feedback every turn:** readout + render + gate (items 1, 5, 6).
- **Kit gaps:** a model can't learn what the kit can't do — audit kit vs editor features (clip to any shape,
  repeat, type on path, boolean) and add helpers worth teaching.
- Iterate lessons on free Gemini/NVIDIA benches; confirm once on Orion Pro (paid).

## Phase 2 — Studio Lite prompt (Groq dropped — user 2026-11-07: remove Groq once NVIDIA works)
Keep Studio Lite (smaller, retrieved prompt) for speed and for small NVIDIA models; skip the Groq Studio work
below. Groq stays dormant (chat only) until NVIDIA passes its bench + about a week of real use, then delete it.

Blocker is size, not skill: Groq free tier for gpt-oss-120b ≈ 8k tokens/min, 200k tokens/day, 30 req/min,
**per organisation** (all users share it). Today's lite system prompt is ~7k tokens before the brief, the
anchor template and the reply.

1. **Studio Lite** (`designSystemTiny()`): rules condensed (~1k), only the ~20 most-used kit methods with
   one-line docs (~1k), catalog pre-filtered server-side to 3 palettes + 3 font pairs + ≤ 6 photo keys + ≤ 8
   icons that fit the brief (retrieve.js already ranks these), one short anchor (≤ 60 lines) or none.
   Target ≤ 3.5k tokens system+brief. Repairs send ONLY the gate issues + readout + the program, not the whole
   catalog again.
2. **Groq brain** in providers.js already exists for chat shape; enable `groq` in studioBrain(),
   StudioToggle STUDIO_BRAINS, route.js validation. Repairs: max 2. On 429, wait `retry-after` (≤ 20 s) once,
   then fail over (Phase 4).
3. Bench Groq free (slow: ~1 design/min because of the TPM cap). Expect 55–68; ship if ≥ 60 and gate ≥ 90 %.

⚠ **This is the part that may not hold up:** the 8k TPM / 200k-per-day cap is for the WHOLE app. That is
≈ 1 design a minute and ≈ 25–35 designs a day across every user. Fine for testing and light use; real traffic
needs Groq's paid Developer tier (~250k TPM) or NVIDIA (Phase 3). Studio Lite helps every brain regardless
(faster, cheaper), so it's worth doing either way.

## Phase 3 — NVIDIA (build.nvidia.com) as a new brain

**BUILT 2026-12-04 (not deployed, not ported).** Brain id `nvidia`, placeholder name "Orion Nova".
Studio: providers.js `nvidiaCall` walks `NVIDIA_DESIGN_MODELS` (default ultra → super-vl) on
404/410/429/5xx/timeout/empty; no look step (text-only), gets the tidy pass like Gemini. Classic quick edits:
brain.js `callNvidia` (`NVIDIA_MODEL` ultra, `NVIDIA_VISION_MODEL` super-vl), free chain gemini → nvidia → groq.
`NVIDIA_THINKING` default off (on = 1–8 min a design). Bench (30 briefs, app loop): ultra 66.1 judge / 73 % gate /
35 s median; super-vl 62.4 / 77 % / 21 s; Gemini is 71.7 / 100 % / 7 s. So NVIDIA is the backup free tier,
not a Gemini replacement yet. The bench also caught a kit crash (accent without a word → TypeError), now fixed.

OpenAI-compatible endpoint `https://integrate.api.nvidia.com/v1`, key from the NVIDIA Developer Program.
Reported free limits: ~40 requests/min, ~10k/day per account, no stated token cap.

1. `nvidia` provider in providers.js (chat-completions path, same as openai; key `NVIDIA_API_KEY` — the user
   adds it to .env and Vercel env themselves) with a model pool walked on 404/429/5xx like Gemini's:
   default candidates to bench: `deepseek-ai/deepseek-v4.1-flash`, `z-ai/glm-5.3-flash`,
   `minimaxai/minimax-m3.1-flash`, `nvidia/nemotron-3-ultra-550b-a55b`. Ids churn — keep them in env
   (`NVIDIA_DESIGN_MODELS`), never hard-code one.
2. Brand it as a new Orion tier in the provider switch (name TBD by the user).
3. Free bench, pick the best 1–2 models, then wire into "auto" failover.

⚠ Things to know before relying on it:
- It is a **trial** service: NVIDIA says inputs and outputs are recorded (and may be used to improve models).
  Users' briefs, names and phone numbers would go to NVIDIA. Needs a line in the privacy note at minimum.
- The trial terms are aimed at prototyping, not production — the user must read NVIDIA's API trial terms
  before shipping it to real users. I could not confirm the exact wording.
- Free models get added and dropped often (Kimi dropped 2026-10-15, GLM 5.3 full 2026-10-28) and some new
  keys see 404s on chat — hence the pool + env list.
- Free endpoints can queue under load; latency unknown until benched.

## Phase 4 — Cut the classic pipeline down to quick changes only

1. **Routing (src/ai/studio/trigger.ts):** Studio is no longer opt-in for designing. New design, big ask, or
   anything multi-element → Studio. Only a SMALL ask on an existing design → classic. Small talk / questions →
   chat answer (no design ops). Remove the `enabled`/brain gates that sent new designs to classic.
2. **Hard limit on the classic brain (server/prompt.js + tools.js + src/ai/actions.ts):** quick-edit tool set
   only — style, move, transform, align, distribute, arrange, text edit, delete, duplicate, select, group,
   ungroup, single `add` (one shape/text/icon). Remove from its tools: `compose`, `newProject`, `setPage`
   presets that rebuild, multi-section `headline`/`band`/`well` builds, `chart`? (⚠ keep chart — single
   element). Client guard: a classic turn that adds > 3 objects is rejected and escalated.
3. **Escalation:** if the classic brain decides the ask is too big, it returns `needs_studio` and the client
   re-runs the same message through Studio (one undo step either way). The router's misses self-correct.
4. **No program on the canvas** (templates, hand-made, imported, pre-Studio designs) — today these force
   classic for big asks:
   - **Templates** are already kit programs (corpus). When a template is placed, store its source + run tag on
     the project so Studio can edit it like its own design. Check ids are tagged `p<tag>_n` (run through the
     sandbox) — if not, re-run via runProgram on insert.
   - **Everything else → "transcribe":** a deterministic canvas → program writer (rect/ellipse/text/path/photo/
     star/polygon → kit calls with fixed coordinates; groups/clips/imported SVG kept as-is outside the program).
     Studio edits that program. ⚠ Risk: gradients/clips/boolean shapes won't round-trip exactly; anything it
     can't express stays untouched on the canvas (same as hand-added objects today). Fallback if transcription
     fails: Studio redesigns from a content summary (texts, photos, colours), with a clear note.
5. **Failure safety net (replaces the silent classic fallback):** Studio fails → retry once on the next brain
   in the free chain (Gemini → NVIDIA → Groq) → honest message, nothing changed. Never the old compose path.
6. **Studio button → "Deep think" ⚠ (recommend):** "off" would no longer mean anything, so the button becomes
   Deep think: look-and-polish step, higher effort, 3 repairs (vs 2), Claude/Orion Pro only. Same icon. This is
   where the weekly limit hooks in later (not now).
7. **Delete dead code** once 1–6 are green: compose-slot generation (src/layout/compose.ts paths only the
   generator used, variants for whole designs, server compose recipes/prompts, their tests and bench scripts).
   Keep the ops engine. Run check:ai, check-studio, check-engine, npm test, build.

## Phase 5 — Ship

Port everything to `../vecoline vercel_exp` (RightDock Vercel wording lines stay), run the copy's tests, deploy
**only when the user says deploy**, live-check one design per brain (Gemini/Groq/NVIDIA free, Orion Pro ~3¢).
Update memory + this file's status.

---

## Order & money

1 → bench Orion Pro (~$1.50, ask first) → 2 → Groq bench (free) → 3 (needs the user's NVIDIA key) → 4 → 5.
Phase 1 helps every brain and is the only paid step. Phases 2–3 are free to test.

## Open decisions for the user
- ✅ Orion Pro look step: always, no button — views the canvas (render + code readout) before every edit and
  checks its result after every edit and new design (user, 2026-11-07).
- ⚠ Studio button → Deep think (recommended) / remove it.
- ⚠ NVIDIA: OK with briefs being recorded by NVIDIA's trial? Name for the new tier.
- ⚠ Groq: stay on free tier (≈ 1 design/min app-wide) or move to paid Developer tier later.
