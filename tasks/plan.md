# Implementation Plan: Reliability and Performance Recovery

## Overview

Improve the vector editor and Jimoo assistant by first protecting user documents, then establishing reproducible correctness and performance baselines, fixing data and interaction defects, and reducing measured costs in canvas editing, persistence, and server session handling. Keep the existing React/Vite frontend, Zustand document store, native Node server, AI action contract, and local-first storage model.

This plan is based on static review of the current source and project docs. No tests, build, or runtime profiling were run during the review; suspected performance costs must be measured before optimization scope is finalized.

## Review Findings and Initial Priorities

1. **High — autosave recovery can discard the only copy.** In `src/store/persist.ts`, the `restoreAutosave()` exception path attempts a backup but removes the primary key even if backup storage also fails. This contradicts the safer handling in the invalid-document branch. Make backup success a prerequisite to removal and make the recovery state visible.
2. **High — editing large documents can block the main thread.** `startAutosave()` observes object changes and restarts a 600 ms debounce. During a sustained drag or node edit, `flushAutosave()` can repeatedly `JSON.stringify` the complete document and synchronously write it to `localStorage`. Measure with representative large documents, then move expensive persistence off the interaction path or coalesce it without weakening close/visibility recovery.
3. **Medium — history can multiply document memory and CPU costs.** `src/store/doc.ts` deep-clones the full object array for history across many mutations, up to 64 snapshots. This is a likely large-document bottleneck, but any structural change risks undo/redo semantics and must follow benchmark evidence and regression coverage.
4. **Medium — the canvas renderer should be profiled under realistic load.** The viewport renders object SVG nodes and interaction overlays, while canvas movement updates object state at pointer frequency. Establish frame and render baselines before considering culling, event coalescing, or state partitioning.
5. **Medium — server sessions synchronously read, parse, serialize, and rewrite the complete JSON store.** The store is bounded to 96 KB and 60 sessions, limiting current impact. Capture request latency and event-loop delay before deciding whether to replace this simple persistence layer.
6. **Low / follow-up — storage and import boundaries need broader adversarial coverage.** Autosave and `.vl` import validation have many shape constraints but do not enforce a total serialized document byte budget before parse/restore. Define supported file-size and image-embedding behavior, then validate those limits consistently.

## Scope and Architecture Decisions

- Preserve local-first document storage and current `.vl` JSON compatibility; any format change requires versioned migration and backup behavior.
- Keep the Node API loopback-only as currently implemented. Session/provider routes are unauthenticated, but the server listens on `127.0.0.1`; if deployment changes to a shared host, authentication and origin/CSRF protections become a release blocker.
- Preserve the action sanitizer, operation caps, undo guarantees, and the documented one-undo AI project commit behavior.
- Optimize from measured workloads. Avoid replacing the store, renderer, or session backend based on source-level suspicion alone.
- Keep unrelated UI redesign, new AI features, and cloud sync out of scope.

## Task List

### Phase 1: Baseline and data safety

- [ ] Task 1: Reproduce autosave recovery failure modes and specify invariants.
- [ ] Task 2: Fix autosave backup/delete ordering and recovery feedback.
- [ ] Task 3: Define representative small, medium, and large document fixtures and capture current save/interaction timings without changing algorithms.
- [ ] Task 4: Add focused regression coverage for autosave restore, quota/storage errors, valid backup preservation, and corrupt import inputs.

### Checkpoint: Safety baseline

- [ ] A failed backup never deletes the primary saved document.
- [ ] Recovery outcomes are explicit and reproducible in focused tests.
- [ ] Baseline measurements include device/browser, document object count and image bytes, save duration, and drag responsiveness.

### Phase 2: Canvas and persistence performance

- [ ] Task 5: Profile Zustand history snapshots and document updates during drag, node editing, and AI batch application.
- [ ] Task 6: Profile SVG rendering and React commits at representative object counts; identify the dominant interaction cost.
- [ ] Task 7: Reduce redundant autosave serialization/writes while retaining flush-on-hidden and best-effort close recovery.
- [ ] Task 8: Optimize the measured history or canvas hot path in a separate, behavior-preserving change with undo/redo regression coverage.

### Checkpoint: Interaction performance

- [ ] The same scripted interactions remain behaviorally identical, including one-step undo/redo.
- [ ] Before/after timings are reported for the same document and runtime setup.
- [ ] No optimization is accepted solely on a microbenchmark if end-user drag responsiveness does not improve.

### Phase 3: Server, import, and operational hardening

- [ ] Task 9: Measure session endpoint latency and Node event-loop delay at the current store cap and under concurrent chat requests.
- [ ] Task 10: Bound `.vl` import and restored-document serialized size consistently, with a clear user-facing error and no destructive partial load.
- [ ] Task 11: Add server route and session persistence regression coverage for malformed payloads, interrupted writes, pruning, and concurrent requests.
- [ ] Task 12: Document local-only network assumptions and required controls before any non-loopback deployment.

### Phase 4: AI quota balance and vision efficiency

- [ ] Task 13: Make automatic provider selection Gemini-first and allow one safe Gemini/Groq failover.
- [ ] Task 14: Add bounded provider cooldowns that honor upstream retry hints and avoid hidden OpenAI charges.
- [ ] Task 15: Restrict pixel previews to visual inspection and review; reduce synchronous image encoding overhead.
- [ ] Task 16: Verify the provider/vision behavior and update the living AI docs and provider selector.

### Checkpoint: Complete

- [ ] Existing focused tests, typecheck, lint, and production build pass.
- [ ] Core manual flows pass: create/edit/save/reload/import/export, undo/redo, AI batch/undo, and session reload.
- [ ] Performance results and remaining bottlenecks are recorded; no data-loss or session-corruption regressions are known.
- [ ] Auto mode prefers Gemini, uses Groq only as a fallback, and never uses OpenAI as fallback without opt-in.
- [ ] Visual previews are omitted from ordinary build/edit requests and still work for explicit canvas review.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Changing save timing loses recent work on tab close/crash | High | Keep explicit visibility/unload flushes; test rapid edits and navigation; consider periodic flush only if measurements support it. |
| Replacing full-snapshot undo changes object identity or AI squash semantics | High | Add behavioral characterization first; retain the current mechanism until a focused alternative proves equivalent. |
| Browser storage quotas differ by browser and image-heavy document | High | Exercise quota failures and maximum supported embedded-image budgets in browser tests. |
| Performance measurements vary by machine and browser | Medium | Record environment, use repeatable fixtures and multiple runs, compare medians and long-tail interaction stalls. |
| Session persistence is changed despite already being bounded | Medium | Require measured latency/event-loop evidence before selecting a new backend. |
| Future server exposure invalidates loopback security assumptions | High | Keep loopback bind by default; make authentication/origin controls a prerequisite for shared deployment. |
| Provider free quotas are not available as reliable runtime balances | Medium | Use only response status, error details, and retry headers; describe local cooldowns as heuristics, not remaining-quota counters. |

## Verification Approach

- Focused regression tests for persistence recovery, store history, action application, and server session bounds.
- Static checks: `npm test`, `npm run build`, and `npm run lint` after implementation slices.
- Browser verification on save/reload/import/export and high-object-count drag/node-edit flows.
- Repeatable performance comparison for autosave duration, interaction long tasks/frame time, and session API latency.

## Open Questions

- What is the largest document size and object count the product should support smoothly?
- Which browsers and lowest-spec devices are release targets?
- Should imported files above the autosave-safe size be rejected, or supported with a non-localStorage persistence path?
- Is non-loopback deployment planned? If so, its identity model and origin policy must be decided before changing the bind address.
