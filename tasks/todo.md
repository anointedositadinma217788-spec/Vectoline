# Reliability and Performance Recovery — Task List

## Phase 1: Baseline and data safety

### Task 1: Reproduce autosave recovery failure modes and specify invariants

**Description:** Characterize restore behavior for malformed primary data, storage read failures, and backup write failures. Document expected outcomes before changing persistence.

**Acceptance criteria:**
- [ ] A failed backup write must preserve the primary key.
- [ ] Successful backup and corrupt primary handling are distinguishable from storage being unavailable.

**Verification:** Focused tests use a controllable localStorage stub and assert primary/backup contents.
**Dependencies:** None.
**Files likely touched:** `src/store/persist.ts`, persistence tests.
**Estimated scope:** Small.

### Task 2: Fix autosave backup/delete ordering and recovery feedback

**Description:** Change recovery so the corrupt primary is removed only after its backup is confirmed stored; make unrecoverable storage errors visible without masking the underlying document.

**Acceptance criteria:**
- [ ] Backup failure never removes the primary document.
- [ ] Backup success permits quarantine/removal and communicates recovery status accurately.

**Verification:** Run focused persistence regression tests for success, quota failure, and unavailable storage.
**Dependencies:** Task 1.
**Files likely touched:** `src/store/persist.ts`, persistence tests.
**Estimated scope:** Small.

### Task 3: Define representative document fixtures and performance baseline

**Description:** Establish repeatable small, medium, and large document cases, including embedded images and paths, then record current save and edit latency.

**Acceptance criteria:**
- [ ] Each fixture records object count, serialized bytes, and embedded image bytes.
- [ ] Save duration and drag/node-edit responsiveness are recorded with runtime details.

**Verification:** Repeat each measurement and report median plus worst observed run; this is measurement, not an optimization.
**Dependencies:** None.
**Files likely touched:** `docs/performance/` fixtures and measurement notes.
**Estimated scope:** Medium.

### Task 4: Add persistence boundary regression coverage

**Description:** Cover restore, backup, quota, and import behavior so data-safety changes stay stable.

**Acceptance criteria:**
- [ ] Tests cover valid restore, malformed content, backup failure, and oversized data.
- [ ] Failed import leaves the currently open document unchanged.

**Verification:** Run focused persistence tests and the project test suite.
**Dependencies:** Tasks 1–2.
**Files likely touched:** persistence tests, `src/store/persist.ts` only if test findings require it.
**Estimated scope:** Medium.

## Checkpoint: Safety baseline

- [ ] Failed backup cannot delete the primary document.
- [ ] Baseline results are reproducible and include the tested runtime.

## Phase 2: Canvas and persistence performance

### Task 5: Profile store history and update costs

**Description:** Measure deep-clone and object-update costs during representative drag, node edit, and AI batch flows.

**Acceptance criteria:**
- [ ] The dominant store operation and object-count scaling are identified.
- [ ] Undo/redo and AI squash semantics are documented before proposing changes.

**Verification:** Use a repeatable browser workload and report medians and long stalls.
**Dependencies:** Task 3.
**Files likely touched:** profiling notes/tooling only.
**Estimated scope:** Small.

### Task 6: Profile renderer and React commits

**Description:** Measure canvas frame responsiveness and component commits across increasing object counts.

**Acceptance criteria:**
- [ ] Costs are attributed to rendering, state updates, or overlays with evidence.
- [ ] Any proposed culling/memoization work names expected behavior risks.

**Verification:** Browser performance recording with fixed viewport and fixtures.
**Dependencies:** Task 3.
**Files likely touched:** profiling notes/tooling only.
**Estimated scope:** Small.

### Task 7: Reduce redundant autosave work

**Description:** Coalesce whole-document serialization and storage writes so continuous editing does not repeatedly block the main thread, while preserving recovery flushes.

**Acceptance criteria:**
- [ ] Sustained editing does not cause repeated full writes at the current 600 ms debounce cadence.
- [ ] Visibility and close paths still attempt to persist the latest dirty state.
- [ ] Storage errors leave the editor usable and do not falsely mark the document clean.

**Verification:** Persistence tests plus before/after sustained-drag measurement.
**Dependencies:** Tasks 2–4, 6.
**Files likely touched:** `src/store/persist.ts`, persistence tests, performance notes.
**Estimated scope:** Medium.

### Task 8: Optimize one measured canvas/history hot path

**Description:** Implement one isolated optimization selected from Tasks 5–6, preserving full user-visible editing and undo behavior.

**Acceptance criteria:**
- [ ] The measured end-user bottleneck improves on the same fixtures.
- [ ] No changes to the action contract or undo count occur without explicit tests.

**Verification:** Focused store/editor tests and matched browser performance comparison.
**Dependencies:** Tasks 5–6.
**Files likely touched:** Up to five files in the measured subsystem.
**Estimated scope:** Medium.

## Checkpoint: Interaction performance

- [ ] Core interactions match previous behavior and undo/redo remains predictable.
- [ ] Before/after results use the same device, browser, and fixture.

## Phase 3: Server, import, and operational hardening

### Task 9: Measure session endpoint and event-loop costs

**Description:** Measure session list, append, and patch latency at the current storage cap and with concurrent chat requests.

**Acceptance criteria:**
- [ ] Current bounded JSON-file approach is either retained with evidence or a specific bottleneck is identified.
- [ ] Any migration proposal includes crash consistency and recovery behavior.

**Verification:** Repeatable local load profile; report p50/p95 and event-loop delay.
**Dependencies:** None.
**Files likely touched:** measurement notes/tooling.
**Estimated scope:** Small.

### Task 10: Bound imported and restored document size

**Description:** Set and enforce a clear serialized-size limit before parsing or loading user files and align it with autosave and image budgets.

**Acceptance criteria:**
- [ ] Oversized imports fail before replacing the active document.
- [ ] Error text identifies the size constraint and recovery option.
- [ ] Existing supported `.vl` files remain compatible.

**Verification:** Import boundary tests cover limit, over-limit, and image-heavy cases.
**Dependencies:** Task 3.
**Files likely touched:** `src/store/persist.ts`, import UI, persistence tests.
**Estimated scope:** Medium.

### Task 11: Add session persistence regression coverage

**Description:** Expand server coverage for malformed requests, pruning bounds, interrupted writes, and concurrent session operations.

**Acceptance criteria:**
- [ ] Stored data remains parseable after supported writes and pruning.
- [ ] Invalid data cannot bypass existing caps or unsafe-key defenses.

**Verification:** Run focused session tests and the full server test suite.
**Dependencies:** Task 9.
**Files likely touched:** `server/sessions.js`, `server/sessions.test.js`.
**Estimated scope:** Medium.

### Task 12: Document deployment boundary

**Description:** Record that the current API routes rely on a loopback-only server and define the controls needed before shared/network deployment.

**Acceptance criteria:**
- [ ] Docs state current bind behavior and unauthenticated API assumptions.
- [ ] Non-loopback deployment requires an explicit auth and origin/CSRF design.

**Verification:** Confirm docs match `server/index.js` and `vite.config.ts`.
**Dependencies:** None.
**Files likely touched:** `README.md` or `docs/VECTOLINE.md`.
**Estimated scope:** Small.

## Checkpoint: Complete

- [ ] Focused tests, `npm test`, `npm run build`, and `npm run lint` pass.
- [ ] Manual save/reload/import/export, undo/redo, AI batch/undo, and session reload flows pass.
- [ ] Performance and remaining limitations are documented.

## Phase 4: AI quota balance and vision efficiency

### Task 13: Prefer Gemini in auto mode with a single Groq failover

**Description:** Make Gemini the default auto provider and move a request to Groq only when Gemini is throttled, unavailable, or has a transient transport failure. Keep explicit provider selection pinned.

**Acceptance criteria:**
- [ ] Auto order is Gemini then Groq and spends at most one request per provider per user turn.
- [ ] Explicit Gemini/Groq selections do not switch providers.
- [ ] The assistant note identifies when Groq served after Gemini failed.

**Verification:** Existing provider transport tests plus a focused auto-failover scenario; inspect provider and attempt fields in the streamed response.
**Dependencies:** None.
**Files likely touched:** `server/brain.js`, `src/ai/client.ts`, `src/ui/RightDock.tsx`.
**Estimated scope:** Medium.

### Task 14: Add cooldowns and prevent accidental paid fallback

**Description:** Honor `Retry-After`, temporarily skip unhealthy providers in auto mode, and require explicit configuration before OpenAI can serve as an automatic fallback.

**Acceptance criteria:**
- [ ] 429 and transient failures cool down with bounded retry windows.
- [ ] Identified Gemini daily quota errors cool down to the next Pacific reset.
- [ ] OpenAI is never an automatic fallback unless `AI_ALLOW_OPENAI_FALLBACK=true`.

**Verification:** Simulated provider responses check failover order, `cooldownMs`, and OpenAI opt-in behavior; no live API keys required.
**Dependencies:** Task 13.
**Files likely touched:** `server/brain.js`, `src/ai/client.ts`, `src/ui/jimoo/ProviderSwitch.tsx`, `.env.example`.
**Estimated scope:** Medium.

### Task 15: Reduce unnecessary vision calls and encode previews asynchronously

**Description:** Send JPEG previews for visual reviews and explicit visual inspection of existing artwork, not every ordinary build/edit. Use asynchronous canvas encoding and enforce size before base64 conversion.

**Acceptance criteria:**
- [ ] Empty-canvas builds and routine edits omit the screenshot.
- [ ] Review mode still sends a validated page-only JPEG.
- [ ] Encoding rejects oversized previews before base64 conversion and keeps the 1 MB / 1536px contract.

**Verification:** Preview capture checks for build/review/inspection cases and matched browser timing on the same canvas.
**Dependencies:** None.
**Files likely touched:** `src/ai/client.ts`, `src/ai/preview.ts`, existing vision tests.
**Estimated scope:** Medium.

### Task 16: Verify AI behavior and maintain living docs

**Description:** Run the provider/vision checks, confirm no surprise OpenAI calls, and keep README/spec/provider UI consistent with the actual policy.

**Acceptance criteria:**
- [ ] Provider fallback and preview rules match the UI and documentation.
- [ ] Existing explicit-provider and mock behavior remains intact.
- [ ] No real API keys are required for automated checks.

**Verification:** `npm test`, `npm run build`, `npm run lint`; live provider check only when explicitly configured and paced to respect quotas.
**Dependencies:** Tasks 13–15.
**Files likely touched:** `README.md`, `docs/VECTOLINE.md`, `docs/specs/SPEC-light-brain-update.md`, `docs/SESSION-CHANGES.md`.
**Estimated scope:** Small.
