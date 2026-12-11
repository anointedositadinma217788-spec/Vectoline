# AI fix layer — why Jimoo was slow and did nothing

Applied as an **additive layer**. `server/gemini.js`, `server/mock.js`,
`src/ai/*` and every UI file are untouched; the only edits to existing files
are 4 small, commented blocks in `server/index.js`.

## The headline bug: the AI literally could not emit actions

`server/gemini.js` sent a `responseSchema` (structured output) in which each
action declared **only** `op`:

```js
actions: { items: { properties: { op: { enum: [...] } }, required: ["op"] } }
```

Structured output constrains decoding to that schema, so `x`, `y`, `w`, `h`,
`refs`, `text`, `lines`… could never be generated. Every op came back
geometry-less, `sanitizeResult()` correctly dropped it, and the model answered
with prose instead — "the AI just talks, no action".

Measured against the live API (same prompt, same model):

| Outgoing config | Actions returned | Latency |
| --- | --- | --- |
| original (`responseSchema`) | **0** | 13.1 s |
| schema with actions required | 0 (hit max tokens) | 19.9 s |
| **no `responseSchema`** | **6–8 (5–7 with geometry)** | **7.3 s** |

## The other bugs found and fixed

| # | Bug | Evidence | Fix |
| --- | --- | --- | --- |
| 1 | No actions ever reached the canvas | table above | `chatBrain()` passes `schema:false`; middleware strips any `responseSchema` |
| 2 | Thinking tokens burned seconds per round | `gemini-3.6-flash` 7.4 s → **3.8 s** with `thinkingBudget:0` | middleware injects `thinkingConfig` per model — later switched to **quality mode** (`1024` main tiers / `256` lite) per user choice; costs ~1–4 s extra per round vs thinking off. Re-enable the speed mode by setting the budgets to `0` in `server/brain-fix.js` `THINKING_BUDGET` |
| 3 | `cachedContents` (SYSTEM cache) failed on every round yet was retried every round | live `429 … limit=0, requested=2985` | negative-cached for 10 min in the middleware |
| 4 | `.env`'s `GEMINI_MODELS` was silently ignored | ESM evaluates `gemini.js`'s ladder before `index.js` loads `.env` | `server/env-fix.js`, imported first |
| 5 | 503 bursts could hang chat ~2 min before falling back | 25 s idle × 90 s budget | 20 s idle / 45 s budget + fast ladder failover |
| 6 | Duplicated user turns in `sessions.json` | dedupe compared stored **tail** vs incoming **head**, capped at k≤4, and broke when a fallback stored different assistant text | role-based walk in `index.js`; verified 2 turns → 2 stored |
| 7 | A chat-only round with `cont:true` kept the client looping | — | `chatBrain()` clears `cont` when a round has no ops |

## Files

**New (the layer — delete these to revert):**

- `server/brain-fix.js` — fetch middleware (thinking, schema strip, pressure,
  cache negative-cache, self-healing) + `chatBrain()` (drop-in for
  `geminiBrainResilient`: same signature, same result shape, same errors) +
  `fixStatus()` diagnostics.
- `server/env-fix.js` — loads `.env` before modules that read it at import time.

**Edited (`server/index.js`, 4 commented blocks):**

1. `import "./env-fix.js";` first.
2. `import { chatBrain, fixStatus }` from the layer.
3. both chat call sites use `chatBrain` with 20 s/45 s budgets.
4. session dedupe walk (bug 6) + `fix: fixStatus()` on `/api/health`.

**Config (`.env`):** ladder ordered by measured latency / tier availability —
`gemini-3.6-flash` (~3.8 s) → `gemini-3.1-flash-lite` (~2.1 s) →
`gemini-flash-latest` → `gemini-3.5-flash-lite`. `gemini-2.5-flash` was dropped:
`NOT_FOUND — no longer available to new users`.

## Verify it yourself

```powershell
npm run server                                   # terminal 1
node .tmp-fix/verify-fix.mjs                     # live provider + middleware
node .tmp-fix/verify-server.mjs                  # HTTP end-to-end (needs the server)
curl http://localhost:8787/api/health            # look at the "fix" block
```

`/api/health` exposes `fix: { rewrites, thinkingInjected, schemasStripped,
cacheSkips, forcedRetries, selfHeals, cacheDead }` so you can see each fix
engaging in real time.

## Measured result

| | before | after |
| --- | --- | --- |
| Ops on a build request | **0** (prose only) | **5–6 with geometry** |
| Round latency | 13–20 s, then mock fallback | **3.5–6.0 s**, live brain |
| Mock fallback | constant (`last-run.log`) | none logged since the fix |

## 2026-09 audit follow-ups (this layer, round 2)

- **Retry governor (`chatBrain`)**: the no-ops retry and the text retry could
  both fire in one round (+2 full cascade walks). Now at most ONE self-heal
  retry per round, and a `repair` pass never spawns another retry.
  Worst-case turn: 45 s cascade + one 24 s retry ≈ 70 s (was ~2 min).
- **Plan-round pressure fix (`patchBody`)**: rounds carrying the
  "Call 1 of 2" marker no longer get ACTION_PRESSURE — demanding ops on
  PLAN-ONLY rounds contradicted the 2-call contract and made the model waste
  tokens on round-1 actions the client drops.
- **`DESIGN_PRESSURE` gated off** (default): the SYSTEM prompt already teaches
  the same rules; the append was ~1.4k dead chars per round. Flip
  `DESIGN_PRESSURE_ENABLED` to re-enable.
- **Server text-position nudge removed**: `repairTextBox` now only fixes
  fills; position repair belongs to the client's `repairFreshText`, which
  sees the live canvas instead of a stale snapshot.
- **`extractJson`**: balanced-brace scan (string-aware) — trailing/leading
  prose no longer triggers the 25 s repair cascade.
- **`providerState()`**: `activeModel` now skips models in quota/capacity
  cooldown so `/api/health` tells the truth.
- **`callGemini` pre-abort fix**: an already-aborted signal used to hit a TDZ
  ReferenceError (`abortKind` declared after its handler) instead of a clean
  `stopped`.
- **`sessions.js`**: `plan` on the PATCH path is whitelist-sanitized
  (`cleanPlan`), and `writeAll` prunes the store past 96 KB / 60 sessions
  (was unbounded — the file had reached 126 KB).
- Offline checks: `node .tmp-fix/audit-tests.mjs`.

## Notes / limits

- The layer never fabricates art. If the provider truly fails (no key, offline,
  hard quota), the existing mock brain still answers and still says so — the
  fix is that this path is now rare instead of routine.
- Free-tier 503 "high demand" spikes still happen; the ladder now fails over
  silently in one round trip instead of stalling.
- Thinking budgets are per model because the lite tiers reject `thinkingBudget:0`
  (`400 INVALID_ARGUMENT`) but accept 256. Unknown models are left untouched,
  and if a model ever rejects the injection the middleware strips it, remembers,
  and replays the request — `gemini.js` never sees the failure.
