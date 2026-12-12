# VECTOLINE — Codebase Architecture & Feature Guide

> Read this first. It exists so any AI (or human) can work in this repo
> without reverse-engineering it. App name on disk is `gimoo`; the product is
> the **Vectoline** vector editor + **Jimoo** AI designer panel.

## 1. What this is

A browser vector-graphics editor (CorelDRAW/Inkscape-class basics: shapes,
text, pen/bezier, node editing, align/distribute, layers, SVG export) with an
AI copilot panel. The user chats ("design a gig poster"); the brain returns
**JSON tool calls**; the client executes them on the canvas. The brain never
touches the DOM — everything goes through a validated op contract.

## 2. Stack, commands, ports

- Frontend: React 19 + TypeScript + Vite 8 + zustand + framer-motion +
  lucide-react + Fontsource fonts. Lint: oxlint.
- Backend: **zero-dependency Node ≥ 20** (`server/*.js`, no framework).
- `run.bat` — canonical boot: kills stale :8787/:5173, `npm install`,
  destroys caches, starts backend (`npm run server` → `node server/index.js`)
  + frontend (`npm run dev -- --force --open`).
- `npx tsc -b` typecheck · `npx vite build` production bundle.
- Ports: backend **:8787**, vite dev **:5173**; vite proxies `/api` → :8787
  (see `vite.config.ts`; honors `PORT`/`JIMOO_PORT`).
- Keys live in `.env` (never committed): `GEMINI_API_KEY`, `GROQ_API_KEY`,
  `OPENAI_API_KEY`, optional provider model variables and
  `AI_PROVIDER=auto|gemini|groq|openai`.

## 3. Repo map

```
server/
  index.js     HTTP routes, SSE streaming, session threading, mock fallback
  brain.js     TRANSPORT: provider calls (Gemini/Groq/OpenAI),
               one governed retry, attempts count
  design-system.js Provider-neutral Vectorline role, canvas, action, and design contract
  prompt.js    PROMPT stage: buildPrompt() + canvas-aware task guidance
  tools.js     CONTRACT: sanitizeResult/sanitizeAction for every provider
  sight.js     FILTER: describeCanvas() prompt inventory + checkPlacements()
               duplicate guard (reasons surface in chat)
  mock.js      Offline deterministic brain (no key / fallback). DO NOT dumb down
  sessions.js  Per-project threads on disk (server/.data/sessions.json, 96KB cap)
  .data/       sessions.json, last-run.log (fallback reasons)
src/
  canvas/      ENGINE core (no React except ObjectNode)
    types.ts     VecObject union (rect/ellipse/line/text/path/polygon/star/image),
                 Gradient type + isGradient/sanitizeGradient, sanitizeCreation,
                 geometry helpers (polygonPoints, bezier, transforms)
    paint.ts     Canonical gradient resolver (viewport + export share it)
    text.ts      Font registry, measure/layout (layoutText, measureTextBlock)
    templates.ts Page presets (portrait, logo, bizcard, yt…) + presetById
    export.ts    objectsToSVG() + downloadSVG (string-built SVG + gradient defs)
    clip.ts      NestClip: frame eligibility (closed shapes, compound paths,
                 text) + validation + shared clipPath emitter (raw-world
                 userSpaceOnUse shapes; viewport defs + SVG export), fit
                 modes, visibleBBox, MAX_CLIP_DEPTH = 8
    ObjectNode.tsx  One object's SVG (memoized); NodeOverlay/SelectionBox = chrome
  store/
    doc.ts       THE store (zustand): objects, selection, page, camera, tools,
                 past/future history (50 steps), palettes, errors. All mutations
                 here: addObject/updateObject/deleteSelection/move/align/…
    persist.ts   .vl save/load + validation guards (widened for gradients)
  ai/          AGENT glue (engine-adjacent, safe to extend)
    client.ts    Loop driver: sendChat (SSE) + runAgentLoop (single-shot) +
                 audit-gated rollback + CanvasAction/StackItem types
    actions.ts   Tool EXECUTOR: applyAgentActions (batch → store calls)
    summary.ts   Canvas serializer: buildCanvasSummary (60 objects cap,
                 free/safe frame, contrast/overlap/off-page audit → issues[])
    visibility-fix.ts  REPAIR: contrast sweep, buried-text lift, straddle nudge
    provider-settings.ts  BRAIN choice persisted (auto|gemini|groq|openai)
  ui/
    CanvasViewport.tsx  SVG canvas, tools, selection, keyboard (Del, Ctrl+Z…),
                        eyedropper, text editing overlay, gradient defs
    RightDock.tsx       Jimoo chat panel: threads, streaming, confirm cards,
                        banners, palette apply, retry
    LeftRail/TopBar/OptionsBar/StatusBar/ContextMenu — chrome + tools
    design/             Detail editors (FillGroup solid-only by design,
                        StrokeGroup, ArrangeGroup, rows)
    jimoo/              Chat atoms (MessageBubble, Composer, JimooCore,
                        ProviderSwitch, SessionRail, PhaseTimeline, PromptCards)
docs/          All design/guide docs (this folder)
```

## 4. Canvas engine essentials

- **Coords are page-centered**: page center = (0,0). Portrait 1080×1350 spans
  x −540…540, y −675…675. All AI geometry uses world coords.
- **Objects**: `{id, name, kind, x, y, w, h, rotation, fill, stroke,
  strokeWidth, opacity, locked?, hidden?}` + kind extras (text: lines/font;
  polygon: sides; star: points+innerRatio; path: d+nodes).
- **Fills**: hex `#rrggbb`, `"transparent"`/`"none"`, or **gradient**
  `{stops:[{offset 0-1,color}…2-5], angle?°}`. Strokes are solid-only (v1).
  Luminance helpers treat gradients by mean stop luminance.
- **Renderer is pure SVG** (`<ObjectNode>` per object; one `<defs>` for grid
  pattern + collected gradients). Export reuses the same resolver.
- **History**: every mutation pushes; agent loops squash to one undo step.

## 5. Backend endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | `{ok, provider, model, keyPresent, providers, uptimeS, lastError, fallbackCount}` |
| GET/POST | `/api/provider` | Read/set default brain (`auto\|gemini\|groq\|openai`) |
| GET | `/api/stock/status` | `{configured, limit, remaining}` for the Unsplash key (never the key itself) |
| GET | `/api/stock/search?q&page&orientation&color` | 24 Unsplash photos per page, cached 15 min (orientation `landscape\|portrait\|square`, Unsplash colour filters) |
| GET | `/api/stock/featured?page` | Popular Unsplash feed (sponsored photos skipped) |
| POST | `/api/stock/:id/use` | Unsplash's required download/usage ping, sent when a photo is inserted |
| GET/POST | `/api/sessions` (+`/:id`, PATCH) | Thread CRUD (brief, messages, palette, opLog) |
| POST | `/api/jimoo/chat` | Main chat. Body: `{messages[], canvas{}, round?, sessionId?, provider?}`. Streams SSE `delta` frames then one `done` payload |

Chat flow: validate → rate-limit (30/min) → merge session thread (stored
first, stored copy wins for assistant turns) → `chatBrain` (one repair pass on
bad JSON only) → on failure, sanitized **mock fallback with banner**
(`fallbackNote`, never persisted into model history) → persist brief/palette/
opLog → stream result.

## 6. AI pipeline stages (each pure-ish, never throws outward)

```
PROMPT (prompt.js) → TRANSPORT (brain.js) → RETRY (governor, ≤1) →
FILTER (sight.js) → CONTRACT (tools.js) → EXECUTE (actions.ts) →
REPAIR (visibility-fix) → JUDGE (client audit+rollback) → RENDER (chat UI)
```

- **Providers**: Auto prefers Gemini `gemini-3.5-flash-lite`, then Groq
  `openai/gpt-oss-120b`; it uses at most two providers per turn and cools down
  repeatedly failing providers. OpenAI is not an automatic fallback unless
  `AI_ALLOW_OPENAI_FALLBACK=true` (which can incur charges); explicit provider
  choices stay fixed. Mock remains the offline fallback.
- **Op contract** (full list): `setPage, band, well, headline, rule, add
  (rect|ellipse|line|polygon|star|text), stack, style, transform, move,
  arrange, align, distribute, select, duplicate(+Selection),
  delete(+Selection), suggestPalette, newProject`. Refs = stable ids
  preferred, summary indexes fallback (mapped fresh each round; stale drop).
- **Guards that must stay**: 20-op cap, 2000-object cap, sanitizer drops with
  reasons, duplicate filter (bypass only on explicit duplicate/copy/clone
  asks), no-text penalty + TEXT retry only when no text exists anywhere,
  gut-rollback only when layout also worsened, contrast sweep before judgment.
- **Loop driver**: single-shot (`MAX_ROUNDS=1`); polish = explicit user
  `continue`. Fresh-canvas gate (`needsConfirm`) on non-empty docs.

## 7. UI panels & state

- `RightDock`: threads (10 max, localStorage), streaming deltas, phase labels,
  fresh-canvas confirm card, fallback banner + Retry, palette cards, per-bubble
  notes/dropped reasons. Chat history sent to server excludes notes/dropped.
- Photos tab (`src/ui/photos/PhotosPanel.tsx`): Unsplash search with
  orientation/colour filters, popular feed, masonry grid, infinite scroll and
  recent searches. Click adds a photo; dragging places it on the canvas,
  replaces an image it's dropped on, or fills a closed shape (NestClip).
  Needs `UNSPLASH_ACCESS_KEY` in `.env` (server-side only, `server/stock.js`).
- Unsplash photos are hotlinked (an Unsplash API rule): the image `src` is an
  `images.unsplash.com` URL and `asset` carries the photographer credit.
  Exports, AI previews and the eyedropper embed them at render time
  (`src/canvas/inlineImages.ts`); offline they show their dominant colour.
  Unsplash's CDN is the only remote `src` a document may contain.
- Jimoo's `assetQuery` shows six Unsplash picks inline with "More in Photos".
  Legacy Openverse images in older documents still load (embedded data URLs).
- Selection drives everything: OptionsBar DEL, ArrangeGroup, ColorBar
  (solid strip; gradients sample first stop), eyedropper.
- `docGen` bumps on new/load/template → chat forks a fresh thread + session.

### 7b. Phones, tablets and touch

Plan and status: `tasks/plan-2026-10-22-mobile.md`. Manual test list: `docs/mobile-checklist.md`.
Regression checks: `bench/check-mobile.ts`, `bench/check-backup.ts` (both in `npm run check:ai`).

- **One classifier.** `src/ui/viewport.ts`: `classifyViewport(w, h, coarse)` gives phone (shortest
  side < 600), tablet (touch, not phone) or desktop. It is mirrored onto `<html data-vp data-coarse>`.
  CSS targets `:root[data-vp="phone"]` and `:root[data-coarse]`. Do not add other breakpoints.
- **Canvas input is pointer events only.** No `onMouse*` handlers and no `e.detail` in the canvas
  layer. Click counts come from `TapCounter` in `src/canvas/gestures.ts`.
- **Touch layer** (CanvasViewport, "touch layer" effect): tracks every pointer. A second finger runs
  `cancelGesture()` (the same rollback Esc uses), then pinch-zooms and pans. A long-press opens the
  context menu. One finger on empty canvas pans; the marquee needs the one-shot "Area" toggle
  (`areaSelect`); the "Multi" toggle (`multiSelect`) stands in for Shift.
- **Buttons for keyboard and right-click commands.** `sendCanvasCmd` in `src/ui/canvasCommands.ts`
  (event `vl:canvas-cmd`). `TouchActions` (floating bar on tablets, contextual row on phones) and
  `ZoomPill` use it. Any UI rendered inside `.vl-canvas` carries `data-ui` and stops pointerdown.
- **Phone shell.** `EditorShell` renders TopBar (compact), CanvasViewport and `ui/phone/PhoneBar`
  (tool strip, contextual row, nav). Panels are the desktop components inside `ui/Sheet.tsx`:
  RightDock with `inSheet`, ColorBar. The dock sheet stays mounted so a Jimoo turn survives closing it.
  `ui/phone/phone.css` is imported from App.tsx before skin.css.
- **Files out.** Every download goes through `deliverFile` in `src/canvas/deliver.ts`: the share sheet
  on touch devices, a download elsewhere. Raster exports cap their size with
  `fitRasterScale(…, rasterAreaLimit())` (16M px on iOS and touch, 100M on desktop).
- **Storage.** "Back up all projects" writes one `.vl-library.json` (`libraryBackup`); Home's Open file
  restores it (`importAnyFile`, `importProjects`). Home warns at 80 % of the ~5 MB localStorage budget.
- **PWA.** `public/manifest.webmanifest` and `public/sw.js` (registered in production on secure origins).
  The worker never caches `/api`. Bump its `VERSION` to drop old caches.
- **LAN testing.** `run.bat lan` serves on the Wi-Fi address; the backend accepts private-network origins
  only then (`server/trust.js`, `JIMOO_LAN=1`).

### 7c. Rulers, guides, colour names

Plan: `tasks/plan-2026-10-31-rulers-colors.md`. Checks: `bench/check-rulers.ts`, `bench/check-colors.ts`.

- **Guides live on the page** (`Page.guides`, `Page.guidesLocked`), in world units like object x/y, so
  they share the page's undo history and every save path. `loadDoc` sanitizes them (`sanitizeGuides`).
  Store actions: `addGuide / moveGuide / removeGuide / clearGuides / setGuidesLocked` (one undo step each).
- **Rulers** (`src/ui/Rulers.tsx`) are screen-space canvases; labels count from the page's top-left corner.
  Drag from the top ruler = horizontal guide, from the left = vertical. Setting `canvas.rulers`
  (auto: hidden on phones), Shift+R, context menu, phone More sheet.
- **GuidesLayer** (`src/canvas/GuidesLayer.tsx`) draws guides (drag to move, drop on a ruler to delete),
  the alignment report for the active/dragged guide (green = on, amber = off by Δ), distances from the
  selection (while dragging, with Alt, or touch Measure) and Alt-hover / Measure gaps.
- **Snapping**: `SmartSources.guides` (setting `snap.guides`) feeds `collectTargets`; the Move tool snaps to
  guides only, resize edges and drawing points use `guideSnap` in CanvasViewport.
- **Design → Arrange → Guides** (`design/GuidesGroup.tsx`): add guides at the selection, exact positions,
  the on/off report and "Snap all to guide".
- **Colour names**: `src/color/names.ts` (pure search, OKLab nearest name, "dark/light/pastel…" modifiers)
  + `names.data.ts` (lazy chunk: 148 CSS names + ~430 design names). `ui/ColorField.tsx` is the one colour
  text field (colour bar, Fill, Stroke, Brand editor): hex as before, letters search names, the closest
  name shows beside the hex.

### 7d. Feel: instant moves and motion

Plan: `tasks/plan-2026-11-02-feel.md`. Checks: `bench/check-feel.ts`.

- **Moves render nothing.** A move translates the dragged elements (`<g data-mv>` wrappers from
  `canvas/ObjectsLayer.tsx`) and the selection box (`<g data-mv-sel>`) on the DOM each frame; the document
  is written once on release, inside `flushSync`, then the translation is removed in the same frame. Clipped
  contents dragged without their frame fall back to store writes (`transientEligible`).
- **Gesture store** (`canvas/gesture.ts`): live delta, snap lines, hover id, readout pill, rotation dial.
  Overlays (SmartHintLayer, FeelOverlays, GuidesLayer, Rulers, the Design transform strip via
  `useLiveOffset`) read it, never `objects`.
- **Canvas split.** `ObjectsLayer` subscribes to ids only; each slot to its own object; `DefsLayer` has one
  definition entry per object. Resize/rotate render in the same frame (`flushSync`). DesignPanel/ColorBar
  select only the selected objects.
- **Motion engine** (`canvas/motion.ts`): one rAF loop, springs, tweens, FLIP; setting
  `appearance.motion` (subtle / playful / off) mirrored to `<html data-motion>`; OS reduce-motion = off.
  Juice never delays the pointer and never writes the document.
- **Feel pieces:** drag animator in CanvasViewport (lift + shadow, snap glide, Playful tilt, settle on drop),
  snap hysteresis (`withHysteresis`), aspect and angle notches (`aspectNotch`, `angleNotch`), new
  SelectionBox (circles, pills, always-on rotate handle, small-object grip, pop-in, anchor ring), glides for
  undo/align/paste/delete/AI builds (`canvas/glide.ts`, installed as the store's glide hook; `withGlide` for
  direct setState changes), live marquee hits, eased wheel zoom + trackpad pan (`canvas/camera.ts`,
  setting `canvas.wheel`), animated fit / zoom to selection (Shift+1 / Shift+2), touch pan momentum.
- **Modifiers:** Move snaps by default (`snap.move`), Ctrl/⌘ moves freely, Shift locks the axis, Ctrl/⌘+Shift
  = grid; corners keep proportions (Shift frees); Alt-drag duplicates (Alt-click still selects beneath);
  touch toggles Lock axis / Free size. Text side handles re-wrap live.
- **Performance meter:** Settings → Advanced → Show performance meter (`ui/PerfMeter.tsx`, `perf/meter.ts`).

## 8. Persistence

- Backend: `server/.data/sessions.json` (bounded 96KB/60 sessions, oldest
  distilled into facts), `last-run.log` (fallback forensics).
- Frontend: localStorage threads (`gimoo.jimoo.threads.v1`), provider choice,
  `.vl` docs via file picker. No accounts, no cloud.

### 8.1 Session hygiene (user practice: change sessions to stay sharp)

The brain degrades as context clusters: long threads dilute attention, grow
tokens (slower calls, faster rate-limit burn), and let stale facts (old
palettes, dead briefs, ghost object refs) steer new builds. The pipeline
bounds every input — last 8 turns × 1200 chars, canvas 6000, brief/project/
issues ≤800 each, sight ≤900, client canvas cap 9000 chars / 60 objects,
server threads distilled past 24 messages into ≤16 facts — but bounds only cap
size, not staleness. **Fresh session = sharp model.** Practice:

- **One task, one thread.** New design direction? New chat thread (＋ button),
  not a 40th message. Old threads/sessions persist and stay revisit-able.
- **New doc auto-forks.** `newDoc`/load/template bumps `docGen` → chat forks
  a fresh empty thread + session automatically (never inherits brief/plan).
- **Prune dead threads.** UI keeps 10; delete finished ones (SessionRail ×).
  Server prunes to 60 sessions / 96KB on its own.
- **When the brain feels "clustered"** (repeats itself, references dead
  objects, ignores the current canvas): don't argue — fork a thread and
  restate the task in one message. Single-shot builds need clean context.
- **Rename threads** to the project (`My Lost Dog Ebook Cover`, not
  `Project 4`) — titles persist to sessions and become `projectTitle` context.
- What resets on fork: messages, brief, op log digest, SIGHT inventory.
  What carries over: nothing (blank slate by design). Provider choice and
  `.vl` docs are global and unaffected.

## 9. Rules for AI agents working here

1. **Never break the op contract silently** — extend `tools.js` +
   `client.ts` types + `actions.ts` executor together; invalid input must
   produce a `dropped` reason, not a crash.
2. **Engine files** (`canvas/`, `store/doc.ts` mutations) need extra care:
   run `tsc` + `vite build` + a live round before calling done.
3. **Helpers stay pure and total** (sight, visibility-fix, paint): garbage in,
   sensible out, never throw — verify with a headless node/esbuild test.
4. **One canonical helper** per concept (paint.ts pattern) — no near-duplicates
   in viewport vs export.
5. **Keep the pipeline stage map (§6) true**: if you add a stage, name it here.
6. **Preservation over destruction (coding sessions)**: when you work on this
   repo, MODIFY and ADD — don't destroy progress. Concretely: extend modules,
   don't rewrite them; keep every existing behavior green unless the user
   explicitly approved its removal; never delete files, endpoints, ops, or
   docs silently (list first, ask before removing); keep `tsc` + `vite build`
   + a live round passing at every step; update the affected spec/doc in the
   same change. (Note: this rule is for YOU, the coding agent — Jimoo, the
   in-app designer, intentionally keeps FULL ACCESS with no permissions.)
7. **Secrets**: `.env` only; never log keys; `/api/health` exposes presence,
   never values. Keys shared in chat for testing stay in memory only.
8. **Spec discipline**: specs live (`SPEC-*.md`); update them when behavior
   changes; keep this file true.

## 10. Known limits / deferred

- Pixel previews are sent for visual review or explicit inspection requests;
  ordinary builds and edits use the compact vector summary to reduce quota use.
- Gradient editor UI, gradient strokes, radial gradients (render-only v1).
- NestClip: closed frames (shapes, fully-closed compound paths with even-odd
  holes, text runs), depth ≤ 8, fit modes (fit/fill/stretch), visible-bbox
  align/dim — see `specs/SPEC-nestclip.md` for the model, guardrails, and limits.
- `attempts` diagnostics wired but not rendered.
- Gemini capacity and account quota limits remain provider-side and vary by
  project, model, and tier. Auto mode can hand a failed Gemini turn to Groq;
  explicit provider choices report the provider error without switching.

## 11. Doc index (this folder)

- `VECTOLINE.md` — this file (architecture for AI onboarding).
- `DESIGN.md` — product design language (Apple-gallery aesthetic tokens).
- `FIX-LAYER.md` — historical: the removed fix-layer era (context only).
- `specs/SPEC-light-brain-update.md` — living spec of the brain rebuild.
- `specs/SPEC-nestclip.md` — non-destructive clipping spec (model, guardrails, limits).
- `SESSION-CHANGES.md` — session-by-session change log.
- `mobile-checklist.md` — manual device test list for phones, tablets and touch.
