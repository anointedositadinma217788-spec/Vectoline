# Session Changes — AI Brain Rebuild

All AI-pipeline work from this session. Engine (canvas/store/renderer) untouched
except where noted. Living spec: `specs/SPEC-light-brain-update.md`.

## 1. Pipeline simplification (deleted ~2,500 lines)
Removed the multi-provider ladder and all fix layers. Deleted:
`server/gemini.js`, `server/groq.js`, `server/cerebras.js`, `server/brain-fix.js`,
`server/provider.js`, `server/env-fix.js`, `server/memory.js` (global brand
memory dropped per your choice), `server/bench-ai.mjs`.
Cerebras removed entirely; sessions kept, brand memory dropped.

New small files (each one job):
- `server/brain.js` — transport (one call per provider, 20s timeout) + single
  retry governor + diagnostics (`attempts`).
- `server/prompt.js` — all prompt assembly (history, brief, project, issues,
  sight, task contract) + `GROQ_TOOLS` compact manual.
- `server/tools.js` — tool contract: full SYSTEM prompt + sanitizer.
- `server/sight.js` — simulated vision (see §4).
- `server/index.js` slimmed (~700 → ~440 lines): health, provider switch
  (`auto|gemini|groq`), sessions CRUD, chat → brain → mock fallback.

## 2. Providers & models (verified live against your keys)
- Groq default: `llama-3.3-70b-versatile` → `openai/gpt-oss-20b` → **`openai/gpt-oss-120b`**
  (old IDs retired; 120b is the smart default, ~1–4s/round in testing).
- Gemini default: `gemini-3.5-flash-lite` (Google's recommendation for new keys;
  2.x models return "no longer available"). Gemini path works (9-op poster in
  2.9s) but 503s often — stays dormant, auto-falls back to Groq.
- Keys tested: OpenAI key you pasted → **401** (rejected; string looked
  truncated, ~60 chars vs ~150 expected). New Gemini key → **403
  `API_KEY_SERVICE_BLOCKED`** (enable Generative Language API on project
  `102253609267`, then re-test). Neither key was written anywhere.
- `.env` keeps your real keys; `.env.example` simplified to the new vars.

## 3. Prompts: unshackled
- Replaced "prefer composites / sparingly / single-line-only" bias with a
  full-arsenal checklist (polygon/star badges, translucent overlaps, tilts,
  stack grids, rhythm via arrange) + CRAFT block (focal point, layering,
  depth, repetition, air, 10–20 op density) in both `GROQ_TOOLS` and SYSTEM.
- Guardrails kept: 2 fonts / 5 colors, contrast, recolor, no-duplicate, JSON-only.
- Task rules added as learned: polish-via-refs counts as work; bg flips must
  recolor text in-round; gradient recipe documented for the model.

## 4. Sight simulator (no model, no key, every round)
- `describeCanvas()`: existing texts+bboxes, object count, free frame, and the
  no-duplicate rule go into every non-empty prompt.
- `checkPlacements()`: drops exact-duplicate texts (vs canvas AND within the
  same batch — kills stacked ghosts), headline lines filtered individually,
  explicit duplicate/copy/clone requests bypass. Reasons surface in chat.
- Proven: dupe test produced zero duplicates; filter unit-tested (case folding,
  intra-batch ghosts, bypass flag, garbage-safe).

## 5. Lie detection (rollback no longer eats good work)
- Penalty (reply promises text, none lands) and TEXT retry fire only when NO
  text exists anywhere — moves/styles polish of existing text is legitimate.
- Gut rule relaxed: fewer objects accepted unless layout also worsened
  (delete-and-rebuild is an authorized pattern; single undo still restores).
- Rollback messages name the real cause + top blockers (fixed the "0 vs 0"
  nonsense); repairs run before judgment (next §).

## 6. Contrast repair sweep
- `repairAllTextContrast()`: post-batch pass recolors stranded text
  (white-on-white → ink, ink-in-dark → paper; watermarks/locked skipped).
  Covers `style`-flipped backgrounds that fresh-object repair never sees.
- Prompt RECOLOR RULE (both providers) tells the model to recolor in-round;
  the sweep is the backstop. Unit-proven (incl. fixing a null-input crash).

## 7. No more silent failures (UI)
- Sanitizer-rejected ops render as "Ops rejected: …" under the bubble
  (previously parsed, never shown).
- Mock-fallback note renders with or without a palette card (was invisible
  without one). Rollback reasons render in full.
- `attempts` count flows server → client (rendering deferred).

## 8. Gradient tool (render-only v1)
- `{stops, angle?}` fill value on add/band/well/headline/style; canonical
  resolver `canvas/paint.ts` shared by viewport + SVG export; editor stays
  solid-only by design. Luminance, audit sampling, eyedropper, and persistence
  are gradient-aware; spans stay solid. Live: Groq poster with gradient band
  (9 ops, first attempt); mock solid regression unchanged.

## 9. Timeouts & loop hygiene
- Provider calls 20s; client 90s (covers attempt + retry + repair for slow Gemini).
- One governed retry per call max (zero-visible → demand; textless → demand).
- Cleaned a 98KB orphaned sessions tmp file; sessions.json holds at ~92KB.

## 10. Environment extras
- Installed Git for Windows (was missing; the skill installer needed it).
- Installed 25 agent skills (`addyosmani/agent-skills`) to `.agents/skills/`.

## Correction: preservation rules target coding sessions, not Jimoo
- Preservation rules briefly added to Jimoo's prompts were reverted —
  Gimoo keeps FULL ACCESS, no permissions needed. The rules live where they
  belong: `VECTOLINE.md` rule 6 + SPEC boundaries, scoped to coding agents
  working on the repo (extend, don't rewrite; no silent deletions; keep
  checks green; update docs in the same change).

## Docs reorganization + session hygiene
- All design/guide docs moved to `docs/` (`VECTOLINE.md` architecture guide,
  `DESIGN.md`, `FIX-LAYER.md`, living spec, this log). Root keeps stock README.
- `VECTOLINE.md §8.1` documents the session-hygiene practice: one task per
  thread, auto-fork on new docs, prune dead threads, fork-don't-argue when the
  brain feels clustered. Context bounds listed so agents know the budgets.

## Current ability
- **Groq 120b brain**: posters, logos, flyers, banners, ebook covers in ~1–4s;
  full tool arsenal incl. gradients; duplicate-proof; self-repairing contrast;
  honest rollback with reasons; mock fallback if providers fail.
- **Gemini**: functional but flaky (capacity 503s); dormant until Google
  recovers or the new key gets its API enabled.
- **Loop safety**: one-undo restores any round; rollbacks explain themselves;
  nothing fails silently anymore — every dead end names its cause in chat.
- **Run it**: `run.bat` (backend :8787 + vite). BRAIN switch: auto/gemini/groq.

## 11. AI→engine pipeline bugfix (provider truth, executor drops, palette exempt)
- `client.ts`: `Provider` gains `groq`; health mapping no longer collapses
  groq→mock. `RightDock`/`PhaseTimeline` copy is provider-agnostic
  (Groq-first, "Brain unavailable", retry renamed `retryBrain`).
- `actions.ts` + `client.ts`: executor stale-ref/no-op drops now reach chat
  via `AgentCtx.dropped` → `ChatResult.dropped` → "Ops rejected" UI
  (rollback rounds included). No op semantics changed; return type unchanged.
- `brain.js`: palette answers skip the zero-visible retry (no more forced
  shapes on pure palette asks).
- Verified live on Groq `openai/gpt-oss-120b`: poster 8 ops (headline+text,
  1 attempt, no fallback); palette ask 1 attempt; `?mock=1` unchanged.

## 12. PRO FLYER FORMULA lane (Tier 1 prompt-only, from 5 flyer refs)
- Extracted the shared DNA as buildable devices: zones, boundary event,
  accent-word headline, photo well, proof row, swoosh-fake, recolorable
  colorways. Taught via SYSTEM block + GROQ_TOOLS one-liners + one original
  TrueFlow few-shot (sanitizer-verified: 0 dropped). No copies of the refs.
- Live: Groq flyer rounds follow the formula (badge on divider, footer
  band), 1 attempt each. Proof-row compliance flagged as watch item.
- Backend restarted so the new prompt is live (old server held it in RAM).

## 13. Order controls fix + one-step reorder + Gemini parity round
- Root causes (proven headless, not guessed): no-op history pushes on
  Front/Back + double-push in `ArrangeGroup act()`. Fixed both; added
  `bringForward`/`sendBackward` end-to-end (store → Order row + context
  menu → `arrange to` contract → executor → SYSTEM/GROQ_TOOLS wording).
- Jimoo "bring forward" asks previously died in the sanitizer (`arrange:
  rejected`) — now a first-class op. No-op reorders report "already there".
- Gemini 1 live round: 9-op poster, parity confirmed; Groq remains default.
- 14/14 store assertions green; `tsc` + `vite build` green.

## 14. Canvas understanding + prompt diet + thinking budget (A/B shipped)
- Sight: shape fields, cx/nl/coverPct, 12x60 inventory, frame-first wire
  order, honest droppedCount (9/9 headless green).
- Diet: SYSTEM -27%, GROQ core -13%, appendices by intent (both providers),
  cuts in `docs/PROMPT-ARCHIVE.md`. Baseline frozen in `docs/baseline/`.
- Think: reasoning medium, 8k tokens, temp 0.5, lane-neutral thin-refine
  (caught + fixed a flyer-flavored refine contaminating a logo mid-A/B).
- A/B: 2 wins + 1 tie, 5-10s rounds, all live, `tsc`+`build` green.

## 15. Gemini quota failures named + actionable
- `brain.js httpError` sniffs quota bodies (quota/RESOURCE_EXHAUSTED/
  rateLimitExceeded → `kind: "quota"`); capacity and key-config errors
  untouched (regex proven headless on realistic bodies).
- `index.js humanReason`: quota → "X quota hit — switch BRAIN to Y or wait
  a minute", rendered verbatim in the existing fallback banner — no client
  change needed. Same-provider retry just burns calls, so the message steers
  to the other brain.
- Slowness: no code change by design — 20s provider timeout + honest mock
  fallback beats hanging; Groq stays the fast default, Gemini opt-in.
- Regression: live Groq star-badge round, 10 ops, thin-refine fired (2
  attempts), no fallback. `tsc` green.

## 16. Bug-hunt sweep: 21 fixes, zero redesigns (P0+P1+P2)
- History (proven headless): eraser now pushes all four history arrays;
  FillGroup hex path checkpoints; agent `move` verifies live targets before
  checkpointing; lone selection-less `move` skips with a reason instead of
  nuking its batch; `newDoc` on empty canvas + same-value color commits push
  no dead undos (Fill/Stroke/ColorBar guards).
- Contract: `align`/`distribute` name their miss; stale `select` keeps prior
  selection; lone `fontWeight` resolves per-text (rect-only weight cleanly
  skipped); same-round-refs warning in SYSTEM + GROQ_TOOLS; `fontFamily`
  allowlisted (8 FONTS — add/headline/stack reject, style ignores the field).
- P1: transparent stroke reaches the canonicalizer (was becoming the default
  color); transform clamped to page bleed like adds; band-lift/sweep clear
  stale redo; palette applies once (executor path, loop fallback only when
  trimmed); rule h:1→2px accepted as known quirk (selection hit-area).
- P2: dupe capped at 2000 (save-quarantine closed); HISTORY_LIMIT 64 (60-op
  budget survives to squash); `select` weight 0; contract quotes straightened;
  stack text-without-text skipped with reason (no more "Hello" ghosts).
- Proof: 31 headless assertions green (7+13+6+5), `tsc` + `vite build` green,
  live Groq round (10 ops, refine gate, 0 drops), `?mock=1` unchanged.

## Known limits / deferred
- Gemini/Groq screenshot vision is wired for explicit visual review; account
  availability and free-tier quotas remain provider-controlled.
- Gradient editor UI, gradient strokes, radial: v2.
- `attempts` diagnostics: wired, not yet rendered.
- Sessions near the 96KB cap by design (pruner holds it).

## 17. Gemini-first quota balance and selective vision previews
- Auto provider order is Gemini → Groq. Auto allows one cross-provider
  failover on throttling, capacity errors, timeouts, or network failures;
  explicit Gemini/Groq choices stay pinned. Cooldowns honor `Retry-After`, use
  bounded backoff, and recognize Gemini daily reset at midnight Pacific when
  the API error identifies a daily limit.
- OpenAI is excluded from automatic failover unless
  `AI_ALLOW_OPENAI_FALLBACK=true`; OpenAI-only configuration remains usable.
- The Auto provider choice now resets the server default to `auto`. Provider
  cooldowns are shown in the selector tooltip.
- Pixel previews are sent for explicit visual inspection of a populated
  canvas or `Review & improve`; routine builds rely on the structured canvas
  summary. JPEG encoding uses asynchronous `toBlob`, checks the size before
  base64 conversion, and preserves the existing 1536px / 1MB server contract.
- Gemini quota limits vary by model, project, and tier. Cooldowns suppress
  repeat failures but do not claim to know the provider's exact remaining
  quota.

## 18. NestClip v2 — fit modes, compound + text frames, visible bbox

- `src/canvas/clip.ts`: `countSubpaths`/`isFullyClosedPath` (every subpath
  must end on Z — fixes paths whose data merely ENDS on Z passing as frames),
  compound path frames emit `clip-rule="evenodd"` (donut holes punch out),
  text frames emit a `<text>` clip source mirroring the renderer's box,
  `fitInFramePatch` (stretch/fit/fill, null on no-op), `worldBBox` +
  `visibleBBox` (rotation-aware clip-chain intersection, chain breaks where
  the renderer stops clipping).
- `src/store/doc.ts`: `fitClipContent(mode)` (one undo step, silent no-op);
  text content rescales `fontSize`/`wrapW` via `syncTextBox` and re-centers
  the re-measured box; `alignSelection`/`distributeSelection` align by the
  VISIBLE bbox for clipped objects (unclipped math byte-identical).
- `src/ui/CanvasViewport.tsx`: "Fit to Frame" / "Fill Frame" / "Stretch in
  Frame" menu entries; page-bounds dimming uses the visible bbox.
- Persistence + export needed no changes: eligibility flows from the same
  `isClipFrame`, so text/compound frames round-trip through `normalizeObjects`
  and `objectsToSVG`.
- Proof: 46 headless assertions green (esbuild-bundled clip.ts + doc.ts:
  eligibility, evenodd markup, fit math, visibleBBox incl. cycles/missing
  frames, store-level nest→fit→undo, text fit, visible-bbox align/distribute,
  undo/redo integrity), `tsc -b` exit 0, oxlint 0 errors on touched files,
  `vite build` ✓.

## 19. NestClip v3 — invisible/uneditable nested content FIXED + jump-into-children

- **Root cause (reported symptom: nested object invisible AND uneditable).**
  Clip shapes were emitted with a `space` mapping — `translate(camera)
  scale(zoom)` in the viewport defs, `translate(page.w/2 page.h/2)` in
  page-mode export — from the v1 assumption that `userSpaceOnUse` resolves
  outside the referencing element. It resolves INSIDE it (the referencing
  wrapper already lives in world space), so every clip region was transformed
  TWICE. At the default camera (`{0,0,1}`, doc.ts) the mapping is identity —
  which is exactly why v1/v2 verification passed — but any pan or zoom moved
  the clip region off the content: the content rendered fully cropped
  (invisible) and, because `clip-path` also crops hit-testing, it could not be
  clicked, so it could not be moved, resized, or restyled.
- **Fix.** Clip shapes are now RAW WORLD coordinates: the `space` parameter was
  deleted from `clipShapeSvg`/`clipPathDef`/`collectClipDefs` (so it cannot
  come back), and the viewport defs + exporter call them without mapping.
- **Empirical proof (headless Chrome screenshots):** same markup, same
  non-identity camera (`translate(260,120) scale(2)`), distinct clip ids —
  camera-mapped def → frame renders, content INVISIBLE; real `collectClipDefs`
  output → content visible and cropped to the frame. (First attempt was
  confounded by duplicate `clipPath` ids in one document — `url(#id)` resolves
  to the first def — so each panel got a unique id.)
- **Editing while nested** confirmed: content is a normal editable object
  (click visible part → drag/resize/rotate/restyle, one undo step per gesture);
  the viewport-level `SelectionBox` is drawn OUTSIDE the clip wrapper, so
  handles stay usable even when the content is fully cropped.
- **Jump into children:** frame context menu entry "Select Contents" →
  **"Edit Nested Object(s)"**, and the whole frame block ("Edit Nested
  Object(s)", "Extract All Contents", "Remove Frame") is now HIDDEN when the
  frame holds no contents instead of greyed out. **Triple-click** a frame with
  contents (move/layout tools) selects its children; the double-click that
  precedes it arms rotate mode, so the handler explicitly disarms it.
- **Out-of-frame recovery hint:** `nestClipSelection` compares content vs
  frame world bboxes and flashes an informational note (globalThis-timer safe,
  on the existing flash channel) when there is no overlap, pointing at
  triple-click / Edit Nested Object(s) → Center or Fit. The nest still succeeds
  and nothing is auto-moved.
- Proof: the headless suite grew 46 → 55 assertions, all green (incl. raw-world
  def assertions for both export modes, outside-nest hint, in-frame nest
  silence, frame-contents selection), `tsc -b` 0, oxlint 0 errors,
  `vite build` ✓, two headless-Chrome render checks (bug repro + real-defs fix).
