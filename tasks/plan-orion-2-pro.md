# Plan: Orion 2.0m Pro — the Claude API brain for Jimoo

Status: FINAL 2026-10-18 — user said "make a final plan … start implementing all". Decisions below are locked to the recommended defaults.

## Goal

Add a fourth live brain, **Orion 2.0m Pro**, served by the Claude API
(`claude-opus-5-5`). It is the top tier above Orion Pro (OpenAI), Orion 1.5m
(Gemini) and Orion 1.0m (Groq). It shares the same prompt, action contract,
sanitizer, compose engine, critic, sessions and bench as the other brains, so
the only new code is the transport, the routing entries, the UI entries, and a
spend guard for a metered tier.

Success bar, measured on the 30-brief bench (`npm run bench` + `bench:judge`,
judge stays `gemini-3.1-flash-lite`):

| Metric | Orion Pro (OpenAI, bench/v4-*.log) | Orion 2.0m Pro target |
|---|---|---|
| Visual judge (0–100) | 61 | ≥ 66 (flyer/poster), logo/social ≥ +5 each |
| Provider calls / message | 1.0 | 1.0 |
| Unreadable / truncated replies | 0 / 30 | 0 / 30 |
| Rollback rate | < 5 % | < 5 % |
| Cost / build (estimate, see §Cost) | — | ≤ $0.08 at `medium`, ≤ $0.04 at `low` |

If Claude does not beat OpenAI on the judge at `low` or `medium` effort, it
ships as an opt-in tier only and does not lead auto mode (decision 1 below).

---

## Why a separate transport, not an OpenAI-compatible shim

- The skill rules for this repo require the official SDK (`@anthropic-ai/sdk`)
  for Claude calls; no OpenAI-compatible endpoint is used.
- Claude's request shape differs where it matters for this product: system
  prompt as a cacheable block, images as content blocks before the text,
  adaptive thinking controlled by `output_config.effort`, `stop_reason`
  values (`refusal`, `max_tokens`) instead of `finish_reason`, and the
  `anthropic-ratelimit-*` header family for the budget ledger.
- The existing `callOpenAI` (`server/brain.js:718`) is the template for the
  error/usage/abort contract the new `callClaude` must honour.

## Model and request contract (fixed by the Claude API skill, 2026-10)

| Setting | Value | Why |
|---|---|---|
| Model | `claude-opus-5-5` (env `CLAUDE_MODEL`) | Current Opus, $4 / $20 per MTok, reads images well without extra scaffolding |
| Vision model | same model (env `CLAUDE_VISION_MODEL`, default = `CLAUDE_MODEL`) | no separate vision tier needed |
| Thinking | omit the `thinking` param (adaptive is always on; `disabled` and `budget_tokens` are 400s on Opus 5.5) | API rule |
| Effort | `output_config.effort`: `CLAUDE_EFFORT_BUILD=medium`, `CLAUDE_EFFORT_EDIT=low` (edits, review, fix pass, JSON repair) | default is `medium`; set explicitly, sweep `low`/`medium` on the bench |
| `max_tokens` | `CLAUDE_MAX_TOKENS=16000` | thinking counts toward it; a compose reply is ~200 tokens but thinking needs room |
| Transport | non-streaming `client.beta.messages.create(...).withResponse()` (built 2026-10-18) | 16k max_tokens stays under the SDK non-streaming limit; the 60 s timeout is clamped to the 75 s turn deadline, and the server already streams its own SSE to the browser. Switch to `.stream()` only if long `high`/`xhigh` turns start timing out |
| System | `[{type:"text", text: VECTORLINE_SYSTEM, cache_control:{type:"ephemeral"}}]` | ~4.6k chars ≈ 1.2k tokens > the 512-token minimum, so it caches; cache reads cost $0.20/MTok |
| User turn | `[image(preview)?, image(detail)?, {type:"text", text: buildPrompt(...)}]` | images before text, per docs; the appendix/canvas/history stay in the user turn so the system prefix never changes |
| Sampling | no `temperature` (removed on Opus 5.5) | `opts.repair` lowers effort instead |
| Refusals | check `stop_reason === "refusal"` before reading content; opt into `fallbacks: "default"` with beta `server-side-fallback-2026-07-01` via `client.beta.messages` | a classifier false positive must not become an outage; user can switch it off with `CLAUDE_FALLBACKS=false` |
| SDK retries | `maxRetries: 0`, `timeout` in ms, `signal` passthrough | brain.js already owns retries, cooldowns and fan-out |
| Prefill / forced tool_choice | none | both removed on Opus 5.5; the JSON envelope comes from the prompt (phase 3 tries structured outputs) |

Preserved-thinking rules do not apply: every call is a single user turn and no
thinking blocks are ever replayed.

---

## Phase N: NestClip — nested images must show (bug, shipped first)

Symptom (user, 2026-10-18): "once I nestclip an image to an object the image doesn't show".

Root cause: clip contents paint at their own z-position. `nestClipSelection` (store) and the AI
`clip` op lift contents just above the frame, but the viewport's right-click **Nest into frame**
path (`applyNestClip` in `src/ui/CanvasViewport.tsx`) only set the clip link and centred the
content. A photo that sat BELOW the shape stayed below it and was painted over by the frame's
own fill, so it looked gone. Docs saved that way stayed broken on reload.

- [x] **N.1** `placeAboveFrame()` in `src/canvas/clip.ts`: pure reorder to just above the frame and its
  existing contents. The viewport nest path uses it.
- [x] **N.2** The viewport nest path covers the frame for images (`fitInFramePatch(…, "fill")`), matching the
  AI clip op and Fill-shape-with-photo; other contents still just centre.
- [x] **N.3** `normalizeObjects` (every load path: autosave, .vl open, templates, AI commits) runs
  `keepAboveFrames`, so documents saved with a buried content are repaired on open.
- [x] **N.4** Regression checks in `bench/check-clip.ts` (part of `npm run check:ai`).
- [ ] **N.5** Manual browser check (left to the user; headless export-order checks added to bench/check-clip.ts): place a photo, draw a filled circle over it, right-click the photo →
  Nest into frame → click the circle; the photo shows cropped to the circle. Reload; still shows.

## Phase 0: Transport + unit tests (no routing changes yet)

- [x] **0.1** `npm i @anthropic-ai/sdk` (runtime dependency; server is ESM, Node ≥ 20.6).
- [x] **0.2** New `server/claude.js` exporting `callClaude(prompt, apiKey, opts)` with the
  same return shape as `callOpenAI`: `{ ...sanitizeResult(parsed), model, provider:"claude", usage:{in,out} }`
  and the same thrown-error shape (`status`, `kind`, `transient`, `badJson`, `truncated`, `retryAfterS`, `limits`, `detail`).
  - Client built once per process: `new Anthropic({ apiKey, maxRetries: 0, fetch: globalThis.fetch })`
    so the existing test pattern (swap `globalThis.fetch`) keeps working.
  - Error mapping from SDK typed errors, most specific first:
    `RateLimitError` (429 → kind `capacity`, `retryAfterS` from `retry-after`),
    `AuthenticationError`/`PermissionDeniedError` (401/403 → `auth`),
    402 `billing_error` → `quota`, 413 → `payload`, 529 `overloaded_error` and ≥ 500 → transient,
    `APIConnectionError` → transient, `BadRequestError` → permanent with `detail` logged.
  - `stop_reason === "refusal"` → error kind `refusal` (non-transient, no cooldown; built: auto mode DOES let the next brain answer, explicit picks do not)
    with a user-readable reason from `stop_details`; `stop_reason === "max_tokens"` → `badJson` + `truncated`
    so the existing repair line ("much shorter answer") runs.
  - `usage`: `input_tokens + cache_creation_input_tokens + cache_read_input_tokens` as `in`;
    also return `cacheRead` / `cacheWrite` counts for the meter and the caching test.
- [x] **0.3** `readLimitHeaders` (`server/brain.js:151`) learns the `anthropic-ratelimit-tokens-remaining`,
  `-tokens-limit`, `-tokens-reset` (RFC 3339 timestamp → seconds), `-requests-remaining`, `-requests-limit`,
  `-requests-reset` names next to the `x-ratelimit-*` family. Unit test both families.
- [x] **0.4** `server/claude.test.js` with a mocked `fetch` (JSON body of a `message` object, SSE not needed when
  the mock answers the non-stream shape — if the SDK stream helper insists on SSE, the mock emits the four-event
  SSE body; pick whichever is simpler and keep it in one helper):
  request body has `system[0].cache_control`, images precede text, `output_config.effort` follows build/edit,
  no `thinking`/`temperature` keys; refusal, max_tokens, 429 + retry-after, 529, 401 each map as above.

**Done when:** `npm test` green, nothing in the app changes yet.

## Phase 1: Routing — "claude" becomes a provider

Touch points in `server/brain.js` (every place that lists `gemini|groq|openai` today):

- [x] **1.1** Constants: `CLAUDE_MODEL`, `CLAUDE_VISION_MODEL`, `CLAUDE_MAX_TOKENS`, `CLAUDE_EFFORT_*`,
  `CLAUDE_TIMEOUT_MS`; `hasClaudeKey()` reads `ANTHROPIC_API_KEY`;
  `claudePrimary()` = `AI_CLAUDE_PRIMARY !== "false" && hasClaudeKey()`.
- [x] **1.2** `defaultProvider` (`:225`), `resolveProvider` (`:380`), `providerAvailable` (`:277`),
  `providerLabel` (`:306`), `cooldownKey` (`:243`), `callOnce` (`:811`), `costFor` (`CLAUDE_MAX_TOKENS`),
  `providerBudgets`/`providerInfo` (`:387`, `:405`): add `claude`.
- [x] **1.3** `providerOrder` (`:284`): with Claude primary, auto = `claude → openai → gemini → groq`;
  explicit `claude` fails over like explicit `openai` does (paid tiers fail over to the free tiers, never into
  the other paid tier unless its primary/fallback flag allows it). Keep the "one turn uses at most two providers" rule.
- [x] **1.4** `governedCall` (`:778`): no pacing gap for `claude` (metered, like OpenAI).
  The `previewOptional` stripping rule (`provider !== "gemini"`) must NOT strip previews for `claude`:
  Opus reads the preview well and a 1024² JPEG is ~1.4k tokens (≈ $0.006). Add a `KEEPS_OPTIONAL_PREVIEW` set.
- [x] **1.5** `failureKind`/`rememberFailure` (`:310`, `:334`): new kind `refusal` → no cooldown, no vision rescue,
  no fan-out, reply text explains that the Pro brain declined and offers the other brains.
- [x] **1.6** `server/index.js`: provider validation lists (`:232`, `:392`), `/api/health` model pick (`:348`),
  startup line (`:725`), humanReason for `refusal`.
- [x] **1.7** `.env.example`: `ANTHROPIC_API_KEY=` plus the `CLAUDE_*` and `AI_CLAUDE_PRIMARY` keys with
  one-line comments (the user's real `.env` is never edited by us).
- [x] **1.8** `server/design-system.js:11`: the sentence naming the providers adds Claude (static text, still cached).
- [x] **1.9** `server/claude-routing.test.js` mirroring `openai-routing.test.js`: auto resolves to `claude` when
  its key is set; `AI_CLAUDE_PRIMARY=false` keeps OpenAI first; a 529 on Claude fails over to OpenAI;
  a refusal does not fail over and sets no cooldown; `retry-after` becomes the exact cooldown.

**Done when:** `npm test` green; `curl -X POST /api/jimoo/chat` with `provider:"claude"` and a real key returns a
compose for "spa flyer" (manual, one call); `?mock=1` unaffected.

## Phase 2: Product surface — Orion 2.0m Pro in the UI and bench

- [x] **2.1** `src/ai/provider-settings.ts`: `ProviderChoice` adds `"claude"`;
  `MODELS.claude = { name: "Orion 2.0m Pro", blurb: "Most capable · sees your canvas · paid" }`;
  `brandText` strips `claude-*` model ids and rewrites `Claude`/`Anthropic` to the product name.
- [x] **2.2** `src/ai/client.ts`: `Provider` union, `ProvidersInfo.available.claude`, `claude: {model}|null`,
  `vision.claude`, `setServerProvider` type, health mapping (`:223`). Replace the three-way string unions in
  `src/ui/RightDock.tsx:136,509-529` with one `isLiveProvider(p)` helper so the next brain is a one-line add.
- [x] **2.3** `src/ui/jimoo/ProviderSwitch.tsx`: `ORDER` = auto, claude, openai, gemini, groq; icon `Gem`;
  the "paid tier only appears when configured" filter (`:98`) becomes a `PAID` set `{claude, openai}`.
  `src/ui/settings/SettingsPage.tsx:144` same list.
- [x] **2.4** Budget line in the picker for paid tiers: today's requests and an estimated spend
  (`$` from the price table in §Cost, labelled "estimate") read from `providers.budgets.claude`.
- [x] **2.5** `bench/run.ts` accepts `--provider claude` (no code change beyond the flag's allow-list and label).
- [x] **2.6** `bench/check-*.ts` and `server/*.test.js` still pass with no key set (Claude absent = hidden tier).

**Done when:** `npx tsc -b && npx vite build` green; the picker shows Orion 2.0m Pro only when
`ANTHROPIC_API_KEY` is set; the header pill reads "Orion 2.0m Pro · live".

## Phase 3: Quality, cost and caching (measured)

- [ ] **3.1 Effort sweep:** bench 30 briefs at `low` and at `medium` (bills Anthropic, user says go).
  Record judge, tokens/turn, latency, $/build. Pick the default from the numbers, not from the label.
- [x] **3.2 Cache check:** (live 2026-10-18: call 1 wrote 5,924 cached tokens, call 2 read all 5,924 back; cost per build fell from $0.041 to $0.017) a standing test (mock) that the system block carries `cache_control`, and a live
  assertion in the bench report that the second call of a run shows `cache_read_input_tokens > 0`.
  If it is 0, something upstream rewrote the system prefix (the silent-invalidator table in the caching guide).
- [ ] **3.3 Structured output experiment:** `output_config.format` with a JSON schema for the envelope
  (`reply` string, `actions` array of objects with required `op`, optional `palette`/`assetQuery`/`projectTitle`/
  `brief`/`cont`/`phase`). Verify first against the live docs that free-form action objects are allowed in the
  schema subset; if not, keep the prompt-driven JSON and `extractJson`. Ship only if the bench shows zero
  bad-JSON repairs AND no judge drop (the schema must not make replies shorter or flatter).
- [x] **3.4 Daily spend guard:** `CLAUDE_DAILY_BUDGET_USD` (default 5). The existing `DAILY_USAGE` tally gets a
  `costUsd` field for `claude` computed from usage × price table (input $4, output $20, cache read $0.20,
  cache write $5 per MTok). At the cap, `callOnce` throws kind `quota` before sending, with a reply that names the
  cap and the env key. Shown in the picker budget line (2.4).
- [ ] **3.5 Prompt tuning (Claude only, additive):** Opus 5.5 "responds well to instructions that name specific
  patterns to avoid". The system prompt already names its anti-defaults; after the first bench run, extend the
  list from what Claude actually over-uses. Any Claude-specific line goes in the user turn (`buildPrompt`
  via `opts.providerHints`), never in the system block, so the cached prefix stays byte-identical and the
  other brains are untouched. Judge-measured, archived in `docs/PROMPT-ARCHIVE.md` if cut.
- [~] **3.6 Vision everywhere for Claude:** (built 2026-10-18: `wantsOptionalPreview` in client.ts sends an OPTIONAL image on round 1 of an edit when Claude is picked or auto serves Claude; check: bench/check-vision.ts. The before/after `bench/edits.ts` measurement is still paid and pending.) round 1 on any non-empty canvas sends the preview (the Jimoo 2.0 plan
  reserved this for Gemini because of free-tier budgets; cost on Claude is cents). Measure edits with
  `bench/edits.ts` before and after.

**Done when:** the table at the top is filled in for Orion 2.0m Pro and the chosen effort is the env default.

## Phase 4: Decide the auto order and ship

- [ ] **4.1** (key added 2026-10-18; auto now leads with Claude. Waiting on the 3.1 effort sweep, which needs the user's go) If 3.1 beats Orion Pro: `AI_CLAUDE_PRIMARY` default stays `true` (auto leads with Claude when the key
  is set, OpenAI next, then the free tiers). Otherwise default it to `false` and keep Claude as an explicit pick.
- [x] **4.2** `README.md` "Jimoo vision" paragraph: add the Claude key, the primary rule and the spend guard.
- [ ] **4.3** Memory/plan hygiene: tick this file; record the measured numbers here under "Results".

---

## Cost (estimates, Claude API list prices 2026-10; verify on the first bill)

| Piece | Tokens | $ per call |
|---|---|---|
| System prompt, cached read | ~1,200 | $0.0002 |
| User turn (canvas 4k chars + history + appendix) | ~1,500–2,500 | $0.006–0.010 |
| Preview JPEG 1024² (+ optional selection crop) | ~1,400 (+~700) | $0.006 (+$0.003) |
| Thinking + reply, `low` | ~800–1,500 | $0.016–0.030 |
| Thinking + reply, `medium` | ~1,500–3,000 | $0.030–0.060 |
| **Build, `medium`, with preview** | | **≈ $0.05–0.08** |
| **Edit, `low`, text-only** | | **≈ $0.02–0.04** |

A 30-brief bench run with the fix pass gated by the critic (1.0 calls/message) is roughly $2–3 at `medium`.
The daily guard (3.4) defaults to $5.

## Decisions (locked 2026-10-18, recommended defaults)

1. **Auto order.** Recommended: Claude leads auto when `ANTHROPIC_API_KEY` is set (same rule that put OpenAI first
   on 2026-10-14), opt-out `AI_CLAUDE_PRIMARY=false`. Final default is set by the Phase 3 numbers.
2. **Keep Orion Pro (OpenAI)?** Recommended: keep it as the second paid tier and the first fallback for Claude.
   Retiring it is a separate, later change.
3. **Model.** `claude-opus-5-5` for every task. Using `claude-sonnet-5-5` ($2 / $10) for edits only is a cost
   option the user can choose after 3.1; it is not the default.
4. **Server-side refusal fallbacks** on by default (`fallbacks: "default"`), off via `CLAUDE_FALLBACKS=false`.
5. **Spend guard default** $5/day. Zero disables it.

## Risks

- **Latency.** Opus at `medium` can take 10–30 s on a build; the client timeout is 90 s and the turn deadline 75 s.
  Streaming keeps the connection alive; the picker's blurb should say "slower, best quality".
- **Rate limits.** A new Anthropic account sits on tier 1; the ledger reads `anthropic-ratelimit-*` headers and
  cools down for exactly the `retry-after` value, like Gemini does today.
- **Classifier false positives.** A design brief is almost never flagged, but the fallback opt-in covers it;
  `reasoning_extraction` is never retried.
- **Cost runaway.** The bench and the variant strip bill real money; the daily guard and the "bills Anthropic,
  user says go" rule on every live bench step cover it.
- **Prompt drift.** One provider-neutral system prompt stays the contract (a server test enforces compose names).
  Claude-only hints live in the user turn.

## Order / sizing

| Phase | Slices | Risk | Needs a key |
|---|---|---|---|
| 0 Transport | 4 | low | no (mocked) |
| 1 Routing | 9 | low-med | one manual call |
| 2 UI + bench flag | 6 | low | no |
| 3 Measure | 6 | med | yes, ≈ $5–8 total |
| 4 Ship | 3 | low | no |

Each phase ends green: `npm test`, `npx tsc -b`, `npx vite build`, `?mock=1` working.

## Results

**Live smoke test, 2026-10-18** (temporary backend on port 8788, `provider: "claude"`, empty canvas):

| Brief | Ops | Time | Tokens in / out | Cache | Est. cost |
|---|---|---|---|---|---|
| Bloom Spa flyer, 20% off, phone number | suggestPalette, setPage, compose (band, forest-cream, editorial) | 6.0 s | 6,589 / 421 | wrote 5,924 | $0.041 |
| Kite Coffee logo | setPage, compose | — | 6,568 / 647 | read 5,924 | $0.017 |

All copy was kept verbatim, there was no fallback, and the rate-limit headers were recorded.
