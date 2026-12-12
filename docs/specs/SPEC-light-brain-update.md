# Spec: Light Brain Update (builds actually land)

## Objective
Jimoo's AI talks but too often changes nothing on screen. Diagnosed causes:
(1) Groq gpt-oss-20b is weak and rate-limits (429) into the dumb mock brain;
(2) the sanitizer can reject every op with zero UI feedback (`dropped` is
parsed, never rendered); (3) the client rollback loop can eat good builds
repeatedly with only "say continue to retry".
This update makes builds reliably land, with visible reasons when they don't.
User: the designer in the Gimoo editor. Success = every brain round either
changes the canvas visibly or says exactly why it didn't.

## Tech Stack
Unchanged: zero-dependency Node 20 server (`server/`), React 19 + Vite 8 +
zustand client (`src/`). Providers: Groq primary, Gemini dormant fallback,
mock offline fallback. No new dependencies, no new packages.

## Commands
- Dev: `run.bat` (backend `node server/index.js` on :8787 + vite)
- Typecheck: `npx tsc -b`
- Build: `npx vite build`
- Health: `GET http://localhost:8787/api/health`
- Live round: `POST http://localhost:8787/api/jimoo/chat`
  `{ messages:[{role:"user",text:"..."}], canvas:{...}, provider:"groq" }`

## Project Structure
```
server/brain.js    → the brain (Groq call, retry governor) — EDIT
server/tools.js    → tool contract (prompt + sanitizer) — TOUCH ONLY IF NEEDED
server/index.js    → routes, sessions, mock fallback — MINOR (forward `dropped`)
server/mock.js     → offline brain — DO NOT TOUCH
server/sessions.js → threads — DO NOT TOUCH
src/ai/client.ts   → loop driver, rollback — EDIT (one-shot + messaging)
src/ai/summary.ts  → audit — DONE (backdrop fix); no further change planned
src/ai/actions.ts  → tool executor (engine) — DO NOT TOUCH
src/ui/RightDock.tsx → chat rendering — EDIT (show rejections/reasons)
```

## Code Style
Match existing: small plain functions, no deps, comments explain WHY.
UI notes render as sub-text under the assistant bubble, e.g.:
```tsx
{msg.dropped?.length ? (
  <div className="jm-note">Ops rejected: {msg.dropped.join("; ")}</div>
) : null}
```

## Testing Strategy
No test framework in repo; verification is live against the real backend:
1. Empty-canvas poster + logo on groq → ≥5 visible ops incl. headline/text.
2. Non-empty canvas polish → no rollback loop; at most one rollback with reasons.
3. Forced garbage (repair path) → low-temp retry, then clean mock fallback.
4. `?mock=1` path unchanged (10-op poster).
5. `npx tsc -b` + `npx vite build` green.

## Boundaries
- Always: verify live (items 1–5) before calling done; keep engine files untouched; modify/add, never destroy progress (extend, don't rewrite; no silent deletions).
- Ask first: changing the op contract (`tools.js` shapes), removing the Gemini path, adding any dependency, deleting any file/feature/doc.
- Never: commit `.env` keys; edit canvas/store rendering; delete failing checks to go green.

## Success Criteria
1. Default Groq model is `openai/gpt-oss-120b`; 4/5 empty-canvas poster trials land ≥5 visible ops with headline/text on the first attempt.
2. Any sanitizer-rejected op appears in chat ("Ops rejected: …") — zero silent drops.
3. Rollback fires at most once per user message and names the blocking issues + next step; no infinite "say continue" loop.
4. A reply claiming typography with no text op triggers exactly one governed retry.
5. Typecheck + production build pass; mock/offline behavior unchanged.

## Open Questions
- gpt-oss-120b free-tier rate limits may be stricter than 20b's — verify live; if 429s dominate, default becomes "20b first, escalate to 120b on weak rounds" (needs approval, small design change).
- Gemini stays dormant; no key rotation planned (503 = capacity, not a bad key).

## Update: sight simulator (shipped)
True vision deferred (no vision model on the account), replaced by
deterministic simulated vision, no key/model required:
- `server/sight.js` (new): `describeCanvas()` (prompt inventory: existing
  texts+bboxes, free frame, no-duplicate rule) + `checkPlacements()` (drops
  exact-duplicate texts vs canvas and within-batch, reasons to UI).
- `server/brain.js`: SIGHT section in every non-empty prompt; post-call
  filter on all three attempts; explicit duplicate/copy/clone asks bypass.
- Rollback penalty case now names itself ("reply promised typography but
  no text op landed", never "0 vs 0 worse").
- Penalty/refinement (lie-detection fix): the no-text penalty and the TEXT
  retry fire only when NO text exists anywhere (post-round canvas client-side,
  pre-call canvas server-side). Moves/styles-only polish of existing text is
  legitimate work — replying about text while rearranging it is not a lie.
  Prompts state this explicitly for both providers.
- Repair-before-judgment (`visibility-fix.repairAllTextContrast`, run in the
  loop before the audit): recolors text stranded by style-flipped backgrounds
  (white-on-white → ink, ink-in-dark → paper; watermarks/locked skipped), so
  light-style rounds get fixed instead of vetoed. Prompt RECOLOR RULE (both
  providers) tells the model to recolor in-round; the sweep is the backstop.
- Delete reliability (intermittent failures were all contextual, functions
  were correct): Del bypasses button-focus guard; wipe regex covers real
  phrasing ("delete everything", "entire canvas"…); empty deletes flash a
  reason instead of silence; digit-string refs ("2") resolve as indexes;
  prompts forbid cover-and-rebuild (the duplicate factory).

## Update: arsenal prompt + pipeline shape + gradient tool (shipped)
- Prompts unshackled: full-arsenal checklist + CRAFT block (focal point,
  layering, depth, repetition, air, density) in GROQ_TOOLS and SYSTEM;
  gradient recipe in both. Prohibitive "sparingly/single-only" language gone;
  contrast/recolor/no-duplicate guardrails kept.
- Pipeline staged: `server/prompt.js` (PROMPT), `brain.js` thinned to
  TRANSPORT+RETRY (shared abort wiring, attempts diagnostics forwarded to
  client), `sight.js` FILTER, `tools.js` CONTRACT unchanged in role.
- Gradient fills (render-only v1): `{stops, angle?}` fill value on
  add/band/well/headline/style; `canvas/paint.ts` canonical resolver shared
  by viewport + SVG export; editor UI stays solid-only; luminance/audit/
  repair/eyedropper/persist paths gradient-aware; spans stay solid.
- Deferred to v2: visual gradient editor, gradient strokes, radial.

## Update: provider truth + executor drops + palette exempt (shipped)
- Provider truth (Slice A): `client.ts` `Provider` now includes `groq`;
  `checkHealth` maps the health `provider` faithfully (groq no longer shows
  as mock). `RightDock` pill/banner/retry copy is provider-agnostic
  (Groq-first titles, "Brain unavailable", `retryBrain`).
- Executor drops (Slice B): `actions.ts` collects stale-ref/no-op reasons
  into `AgentCtx.dropped` (cap 8, same as the sanitizer); `runAgentLoop`
  merges them into `ChatResult.dropped` (rollback rounds included) so the
  existing "Ops rejected" UI names them. Return type unchanged (number).
- Palette exempt (Slice C): `brain.js` skips the zero-visible retry when the
  round already answered a palette ask (`suggestPalette`/palette present) —
  a palette answer is complete work, not a failed build.
- Verified: `tsc` + `vite build` green; live Groq 120b poster 8 ops incl.
  headline+text in 1 attempt; palette ask 1 attempt; `?mock=1` 10-op poster
  unchanged.

## Update: PRO FLYER FORMULA lane (shipped, Tier 1 prompt-only)
- Distilled from 5 pro service-flyer refs into devices, not copies: ZONED
  RHYTHM (header → divider → white body → contact footer), BOUNDARY EVENT
  (one badge/medallion/circle MUST cross a zone divider — the 50%-of-pro
  rule), headline + one accent word + support line, photo well placeholder,
  proof checklist row, swoosh-fake via overlapping translucent circles /
  ±8° tilted bands (no curve tool exists), recolorable 2-hex layouts.
- `tools.js`: flyer recipe line + PRO FLYER FORMULA block + original
  TrueFlow-plumbing few-shot (11 ops in, 12 kept incl. palette seed, 0
  dropped — verified via sanitizer). `prompt.js`: compact FLYER FORMULA
  one-liners in GROQ_TOOLS. No contract/engine/UI changes.
- Verified live on Groq 120b: cleaning flyer 11 ops + plumbing flyer with
  badge centered exactly on its divider, accent word, footer band —
  1 attempt, no fallback. Watch item: proof-row compliance is stochastic;
  if checklists keep dropping, strengthen the formula wording next.
- `?mock=1` 10-op poster unchanged; `tsc` + `vite build` green.

## Update: order controls that actually work + Gemini parity (shipped)
- Reproduced headless against the real store: (1) `bringToFront`/`sendToBack`
  pushed history even when the order was unchanged, so the next Ctrl+Z looked
  dead; (2) `ArrangeGroup act()` pre-pushed `checkpoint()` on top of the
  actions' own history step — every click cost TWO undos. Both fixed:
  no-op guards (order-compare, 0 steps when unchanged) + `act()` calls the
  action directly (matches `OptionsBar`, which never double-pushed).
- One-step reorder added across the whole stack: `bringForward`/`sendBackward`
  in the store (block moves one slot, order-preserving, single step),
  Fwd/Bwd chips in the Order row + context-menu items, `arrange`
  `to: forward|backward` in sanitizer + client type + executor (with an
  "already there" drop reason instead of silence), step-vs-jump wording in
  `SYSTEM` + `GROQ_TOOLS`.
- Proof: 14/14 headless assertions vs the real store (steps, blocks, no-ops,
  single-undo); live Groq round emits `arrange to:forward` with a stable-id
  ref, kept by the sanitizer with zero drops.
- Gemini parity (1 round as scoped): live `gemini-3.5-flash-lite` poster —
  9 ops (palette, page, bands, 2-line headline, texts, well, rule), 1 attempt,
  no fallback. Same SYSTEM/sanitizer/retry path as Groq; Groq stays default.
- `tsc` + `vite build` green; `oxlint` clean on touched files.

## Update: canvas understanding + prompt diet + thinking budget (shipped)
- Canvas sight enriched (T3-T6, 9/9 headless vs real store): shape identity
  (`rx/sides/points/image size`), per-object `cx`, text `nl` + 80-char slice,
  sight inventory 12x60, `coverPct` density, frame+issues ordered BEFORE
  objects so the 6000-char slice never eats guidance, honest `droppedCount`
  accumulation. Typical 3-object wire ~1.4k chars.
- Prompt diet (T7): SYSTEM 17.6k→12.8k (-27%), GROQ_TOOLS 4.3k→3.7k core.
  Task depth moved to intent appendices (`appendixFor`: logo→flyer→poster)
  injected in `buildPrompt` for BOTH providers. Cuts archived in
  `docs/PROMPT-ARCHIVE.md` (nothing unrecoverable).
- Thinking budget (T8, +3s within the 8-10s round budget): Groq
  `reasoning_effort` low→medium (repair stays low), `max_tokens` 8192,
  temp 0.5, plus a lane-neutral quality-gated refine (thin <6 visible ops
  → one additive expansion demand, shares the single-retry budget).
- A/B vs `docs/baseline/` (T9): flyer WIN (formula structure + checklist),
  logo WIN (3-4/5, restrained marks), poster TIE. 5.4-9.5s/round, all live.
  Watch items: badge-ellipse geometry rejections; proof-row stochasticity.
- `tsc` + `vite build` green; `?mock=1` unchanged.

## Update: bug-hunt sweep (shipped — correct-only, no redesigns)
- Op-contract parity: font allowlist, lone-weight resolution, same-round-refs
  warning, align/distribute/select drop reasons, batch-poison fix, transparent
  stroke passthrough, transform page clamp, single-path palette, straight
  contract quotes, no-“Hello” stacks. Guardrails (caps, sanitizer strictness,
  rollback) unchanged in spirit — only broken edges corrected.
- History integrity: eraser 4-array pushes, missing checkpoints added,
  dead-undo guards (newDoc, same-value paints, no-op reorders), stale-redo
  clearing on repair paths, dupe 2000-cap, HISTORY_LIMIT 64 for the 60-op
  budget. Undo/redo semantics otherwise untouched.
- Rule `h:1` rendering 2px accepted as a documented quirk (hit-area floor).
- Verified: 31 headless assertions, `tsc` + `vite build` green, live Groq +
  mock rounds green.

## Non-goals (explicitly deferred)
Thumbnail-to-vision-model path. Dormant until a vision-capable model is
available (Gemini recovery or approved new endpoint).

## Update: Gemini-first routing and visual-preview budget (2026-09)
- Auto prefers Gemini, then Groq. Explicit Gemini/Groq selections try the
  chosen provider first and cross over once on transient outages (such as
  HTTP 5xx); quota and rate-limit responses keep their actionable error.
- Rate-limited and unavailable providers enter an in-memory cooldown. Gemini
  daily quota errors are held until the next Pacific-time quota reset when the
  provider error identifies a daily limit; other failures use bounded
  backoff and honor `Retry-After`.
- OpenAI is not an automatic fallback unless `AI_ALLOW_OPENAI_FALLBACK=true`;
  this avoids silently consuming a potentially paid key. An OpenAI key alone
  remains usable in auto mode.
- Pixel previews are sent for `Review & improve` or an explicit visual
  inspection of an existing canvas. Routine builds use the compact vector
  summary. JPEG encoding uses asynchronous `toBlob` and checks the 1 MB cap
  before converting to base64.
- Quota totals cannot be read authoritatively from these API keys in-app.
  The local cooldown is a request-suppression heuristic, not a display of
  remaining provider quota; actual limits remain visible in provider consoles
  and vary by model, project, and tier.
