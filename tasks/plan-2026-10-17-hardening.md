# Plan: improve, tune, optimize, fix bugs (2026-10-17)

Source: three read-only audits on 2026-10-17 (editor/store, AI pipeline/server, bundle/UX) + a health run.
Baseline: `tsc -b` clean, `npm test` 54/54, `check:ai` all pass, build OK. Main chunk 1,105 KB (344 KB gz),
CSS 150 KB. Lint is noisy only because it scans leftover `.tmp-verify/`.

Supersedes the open items in `tasks/plan.md` / `tasks/todo.md`: backup-before-delete is already fixed,
Task 13 (Gemini-first) is obsolete (OpenAI primary is intentional), Task 14 is done.

Rules for every phase: one slice = one behaviour change + a regression check (`bench/check-*.ts` or
`server/*.test.js`), then `npx tsc -b && npm test && npm run check:ai && npx vite build`. Manual browser
checks are listed per phase, not automated.

---

## Phase 0: Data loss (do first)

- [x] **0.1 Unsaved library edits lost on New/Open/template/AI fresh project.** Editor edits only reach the
  project's own key via `goHome()`. Add `library.replaceCanvas()` that runs `persistCurrentToLibrary` when
  `openId` is set and dirty; route `TopBar.tsx:66-70,103,121`, `client.ts:746` through it.
- [x] **0.2 Quarantine overwrite.** `persist.ts:165-188`: rejected autosave + failed backup → the next flush
  overwrites the original. Add a `quarantineFailed` flag that pauses writes to `KEY` and offers a download;
  fix the "backup kept" message.
- [x] **0.3 Silent library eviction/failure.** `library.ts:152-162` silently drops the oldest project at 25;
  `:128-178` write failures are silent. Warn/refuse instead, surface errors, and add a download fallback.
- [x] **0.4 Delete project has no confirm/undo** (`HomeScreen.tsx:121`). Add an undo toast.
- [x] **0.5 Persistence tests** (old Task 4): `bench/check-persist.ts` covering restore, corrupt doc, failed
  backup, quota error, oversized `.vl`, replaceCanvas saving the open project.

## Phase 1: AI correctness bugs

- [x] **1.1 Brand palette reset on compose patches.** `tools.js:586` caps palette at 32 chars, but
  `brand~…` is 47. Raise the cap or accept `BRAND_VALUE`. `mergeCompose` (`compose.ts:559`) must ignore
  unknown palette/type/layout names instead of falling back to defaults.
- [x] **1.2 Validators reject instead of normalize** (violates memory invariant). `tools.js` HEX accepts only
  `#rrggbb`: reuse `shadowColor()` for fill/stroke/stops/palette. `opacity: 0.5` becomes 1%: treat 0<x≤1 as
  a fraction. Clamp `move` dx/dy. Default a missing headline `fontSize`.
- [x] **1.3 Compose = N undo steps.** Each piece is a separate `addObject` (`actions.ts:654`), so 30-40
  history entries evict the user's undo stack. Add batch `addObjects` with one checkpoint, and restore the
  selection after the batch.
- [x] **1.4 Duplicate assistant replies in server history merge** (`index.js:582-593`). Take only user and
  client-only messages from `fresh`.
- [x] **1.5 Mock fallback pollutes the session and can delete things** (`index.js:675`, `client.ts:731`).
  Skip `opLogAdd`/palette on fallback. Apply mock actions only on an empty canvas or for compose patches.
- [x] **1.6 Small fixes:** `humanReason` for `*_timeout`/`*_bad_json`/`gemini_pool_spent` (`index.js:98`);
  regex `s*`→`\s*` (`tools.js:649`); `wireObject` drops `rp/curve/onPath` (`scene.ts:210`); `noBrand` flag
  dead (`RightDock.tsx:357`): honour it or remove it; stale "Gemini-first" comment (`index.js:10`).

## Phase 2: Editor bugs + interaction performance

Bugs:
- [x] **2.1 Undo/Delete/Ctrl+D mid-drag corrupts history** (`CanvasViewport.tsx:698-735`). Ignore these
  keys while a gesture is live.
- [x] **2.2 Async image/SVG insert lands in the wrong doc or gets rolled back by Esc**
  (`CanvasViewport.tsx:1073-1149`, `insertImage.ts:87`). Add a `docGen` guard and defer the insert until the
  gesture ends. Same for the eyedropper (`:2322`).
- [x] **2.3 Nudge window swallows unrelated undo steps** (`:339-359`). Use a separate `nudgeBurst` flag.
- [x] **2.4 Status timers wipe newer messages** (`:612,731,1022,1028`). Clear only if the message is unchanged.
- [x] **2.5 Shortcuts leak through the Export dialog** (`ExportDialog.tsx:81`). Stop propagation on its
  keydown. Block close while an export is running.
- [x] **2.6 Raster export likely uses fallback fonts** (`export.ts:345`; an SVG drawn through `<img>` can't
  see webfonts). Verify in the browser, then outline text or embed `@font-face` as data URLs.

Performance (measure on a 500/2000-object fixture before and after):
- [x] **2.7 History holds references, not clones.** `doc.ts:286-294,1508-1534`, `snapshotObjects` on every
  click (`CanvasViewport.tsx:2137`). Updates are already immutable; add dev `Object.freeze` to catch mutation.
  Biggest memory win: image data URLs are duplicated ×128 today.
- [x] **2.8 O(n²) per frame in canvas render** (`:3432` visibleBBox→findObj, `:3379` defs strings). `useMemo`
  an id map, visible boxes, clip/gradient/shadow defs keyed on `objects`.
- [x] **2.9 Zoom re-renders every ObjectNode on each wheel event** (`ObjectNode.tsx:344`, `:968`). Coalesce to
  rAF; pass `zoom` only to selected nodes; non-scaling hit stroke.
- [x] **2.10 Panels re-render on every drag frame.** `RightDock.tsx:695` (select `.length`), `DesignPanel.tsx:231`
  layers (`useShallow` + memo rows), `ColorBar.tsx:67`.
- [x] **2.11 Smaller hot paths:** (resize live-colour map left: the setState after it is O(n) anyway) node-snap targets built per frame (`:2951`; build once on press); selection
  `includes` loops → `Set` (`doc.ts:1470…`, `:3437`); resize map per frame (`:2818`).
- [~] **2.12 Image storage:** (done: JPEG 0.9 for opaque photos. Left: the shared autosave slot and the
  project slot both hold the open doc by design — needs a pointer format, not a tweak; idle flush not needed,
  the debounce never fires mid-drag) re-encode opaque photos as WebP/JPEG 0.9 instead of PNG (`:1135`). Stop
  `goHome` writing the doc twice (`library.ts:233`). Run the autosave flush in idle time and skip it mid-gesture.
- [x] **2.13 Lint warnings:** `FillGroup.tsx:24` setState-in-effect + missing deps. Exclude `.tmp-verify/` from
  oxlint (or delete it, after asking).

## Phase 3: Load performance (target: first-load main chunk ~1.1 MB → ~500 KB)

- [x] **3.1 Font CSS:** use the `latin` subsets for JetBrains Mono, Space Grotesk, Bebas, Lobster
  (`index.css:1-8,21,32`). About 35 KB off the CSS. Narrow the `fontUrls.ts:5` glob to the registered weights.
- [x] **3.2 Templates off the startup path:** import `presets` directly (`actions.ts:7`, `Hero.tsx:5`,
  `PromptBox.tsx:6`, `thumbs.ts:3`), then lazy-load `TEMPLATES` via a `useTemplates()` hook. About 210 KB.
- [x] **3.3 Add an error boundary** (`main.tsx`). None exists; this is required before code splitting.
- [x] **3.4 Split Home and Editor with `React.lazy`** (`App.tsx`), plus lazy Settings and ExportDialog.
  About 400-550 KB off whichever view loads first.
- [x] **3.5 framer-motion → `LazyMotion` + `m` + `domAnimation`** (8 files). About 80 KB.
- [x] **3.6 Lazy `svgImport`** (paste/drop only); split `parsePathData` into its own module. Fix the ineffective
  dynamic import of `outline.ts` (static import in `outlineCommand.ts`).

## Phase 4: AI latency + cost

- [x] **4.1 Turn deadline:** `badJson` gets its own kind (no cooldown, no vision rescue). `chatBrain` gets a
  ~75 s total deadline (today 4 sequential calls can exceed the client's 90 s timeout).
- [x] **4.2 No `detail` image unless the user had a selection before the turn** (saves a paid vision image per
  fix pass).
- [x] **4.3 Idempotency key per user intent, not per `sendChat`** (`client.ts:383`).
- [x] **4.4 Prompt budget:** drop or cap `selection` on the wire and give non-object fields a sub-budget
  (`prompt.js:22-74`). Client `compactCanvas` 9000→4000 to match the server.
- [x] **4.5 Server sessions:** in-memory with debounced write-behind, skip empty appends, unlink `.tmp` on
  rename failure (`sessions.js`). Build the prompt once per call (`brain.js:787,856`).
- [x] **4.6 Per-provider queue, no min gap for OpenAI, abort-aware sleep** (`brain.js:757`). Timeout/abort on
  `ensureSession` (`client.ts:287`).
- [x] **4.7 Client per-round work:** reuse the summary when there is no rollback; reference snapshots instead of
  a JSON deep copy (`client.ts:674-998`); render the preview SVG once for both crops.
- [ ] **4.8 Bench:** (not run: it bills OpenAI; compare against bench/v4-*.log when the user says go) `npm run bench` + `bench:judge` before and after Phase 1+4. Judge score must not drop;
  record tokens/turn and turn latency.

## Phase 5: UX polish (small)

- [x] Template thumb click handler on the button, not a wrapping div (`HomeScreen.tsx:165`). (done in Phase 3)
- [x] Composer Escape (capture phase) shouldn't cancel the AI turn when another popover is open (`Composer.tsx:42`).
- [x] `isComposing` check in the canvas key handler (IME). (done in Phase 2)

---

## Order / sizing

| Phase | Slices | Risk | Why this order |
|---|---|---|---|
| 0 Data loss | 5 | low-med | users lose work today |
| 1 AI bugs | 6 | low | visible wrong results; cheap, testable server-side |
| 2 Editor | 13 | med | 2.1-2.6 bugs first, then perf with fixtures |
| 3 Load | 6 | low-med | independent; 3.3 before 3.4 |
| 4 AI cost | 8 | med | needs bench before/after |
| 5 Polish | 3 | low | anytime |

Manual browser checks at the end: open project → edit → File > New → reopen (0.1); brand-kit poster +
"switch layout" (1.1); PNG export fonts (2.6); pinch-zoom on a large doc (2.9); cold load of Home and Editor
(3.4).

Phase 2 measured (headless, 2000 objects + 3×2 MB photos): 64 undo steps 1132 ms → 22 ms; ~384 MB of
duplicated image strings no longer held. Render-side wins (memo, zoom) need an in-browser check.

Phase 3 measured (vite build, raw bytes): main chunk 1,112 KB → 310 KB. Cold Home = 310 + doc 103 + types 24
+ HomeScreen 20 + SettingsMenu 12 ≈ 470 KB (+220 KB templates chunk after paint, for the gallery).
Cold Editor ≈ 470 + EditorShell 238 + ai 101 ≈ 800 KB. CSS 150 → 113 KB (gz 41 → 20). dist woff 104 → 64.
Skipped on purpose: polygon-clipping lazy (30 KB; combineObjects is a sync store action).

Phase 4 shipped 2026-10-17 (tests: server/turn.test.js, deadline.test.js, budget.test.js). Per-round savings
measured in code, not live: one preview render instead of two, no detail image unless the user selected
something, ~5 KB less canvas upload, prompt built 1× instead of 3×, 0 session file reads/writes on the
request path (was ~4 reads + 2 fsync writes). Turn hard-stops at 75 s (was up to ~130 s of calls).
