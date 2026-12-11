# Plan: Vectorline on phones and tablets (2026-10-22)

Source: three read-only audits on 2026-10-22 (canvas input, editor chrome/layout, platform/perf). Code only;
nothing was run on a device, so pixel figures are estimates to confirm in devtools. Applies to this folder
first; every slice is then ported to the Vercel copy (`../vecoline vercel_exp`, see memory), which is the
edition a phone actually reaches over https.

## Where we start (baseline)

- **Canvas gestures are mouse-only.** `CanvasViewport.tsx:3515-3528`, `ObjectNode.tsx:33,63`,
  `SelectionBox.tsx:84-108`, `NodeOverlay.tsx:94-155`, `handles.tsx:18-31` use `onMouse*` / window
  `mousemove`. Touch browsers emit compat mouse events only for a tap, never a drag: on a phone you can
  tap-select and tap-to-add text, but not move, resize, rotate, marquee, draw, pan or pinch.
- **The desktop grid ships to every width.** `skin.css:88,167`: rows `52 40 1fr 52 26`, columns
  `64px 1fr var(--dock-w)` with the dock clamped 240-600 (`RightDock.tsx:33-38`) and never hideable. At
  390px portrait the canvas is ≈26px wide; the TopBar's ≈520px of unshrinkable content pushes Export,
  Settings and part of the dock off-screen (body is `overflow: hidden`). Landscape: canvas 220px tall, rail
  spills past the bottom, Jimoo composer clipped. `.vl-shell` is `100vh` (no `dvh`, no `viewport-fit=cover`).
- **Right-click-only commands.** Group/Ungroup, Combine, NestClip, Cut/Copy/Paste, Create Outlines, Finish
  path, Delete node exist only in the context menu (`CanvasViewport.tsx:1772-2058`), which opens on
  `onContextMenu` only. iOS Safari never fires that on touch; Android does, but the ≈725px menu has no
  max-height and closes on `resize` (URL bar).
- **Modifier-key behaviours with no touch path** (Shift add-to-selection, Alt select-beneath, Alt zoom-out,
  Space/middle pan, Shift node multi-select → Join unreachable). Every keyboard shortcut is unreachable.
- **Chrome is desktop-sized**: nearly every control is 24-34px; inputs are 11-13.5px (iOS zooms on focus);
  hover-only reveals (layer eye/lock `skin.css:476`, photo Replace/Add `photos.css:74`, rail flyouts);
  HTML5 drag-and-drop for photo→shape; OptionsBar/ColorBar scroll sideways with no cue.
- **Platform**: dev server + backend are loopback-only and `trustedRequest()` (`server/index.js:296-310`)
  403s LAN origins; raster export has no pixel cap (iOS canvas limit 16.7M px: Story preset at 3x fails);
  downloads are `<a download>` after long awaits, no Web Share; storage is localStorage only; no manifest,
  theme-color or service worker; bgremove Auto picks the 115 MB model on Apple GPUs.

## Decisions (made once, used everywhere)

1. **One viewport classifier.** `src/ui/viewport.ts` exports `classifyViewport(w, h, coarse)` →
   `"phone" | "tablet" | "desktop"` (phone = shortest side < 600; tablet = coarse pointer and not phone)
   and a `useViewport()` hook that also mirrors the result onto `<html data-vp data-coarse>` so CSS targets
   `:root[data-vp="phone"]` the same way it targets `data-theme`. FontPicker's `SHEET_BELOW` (`:20`) and
   LeftRail's matchMedia (`:117`) move onto it. No other breakpoints get added.
2. **Touch gesture map (coarse pointers only; mouse behaviour is unchanged):**
   - one finger on an object: move; on a handle: resize/rotate; on empty canvas: **pan** (not marquee);
   - two fingers: pinch zoom around the midpoint + pan (any in-flight one-finger gesture rolls back exactly
     like Esc does today, `CanvasViewport.tsx:898-975`);
   - long-press (450 ms, < 8 px travel): context actions; double-tap: same as double-click today, via our
     own tap counter; marquee: a "Select area" toggle in the contextual bar, or long-press then drag on
     empty canvas; add-to-selection: "Multi" toggle in the selection bar (replaces Shift).
3. **Phone shell = canvas + bottom stack.** Top bar 48px (File ≡, name, undo, redo, Export, ⋯). Canvas
   fills. Above the nav a 44px **contextual bar** (tool options or selection actions, scrollable with a
   fade cue). Bottom **nav** 56px + safe-area: Tools · Design · Colour · Jimoo · More. Rail, OptionsBar,
   ColorBar, StatusBar and the dock do not render as grid areas on phones; their contents are reused inside
   sheets. Landscape phone keeps the same stack (sheets capped at 70dvh). Tablets keep the desktop grid with
   a collapsible dock (max 40vw) and the coarse-pointer tweaks.
4. **One `Sheet` component** (`src/ui/Sheet.tsx`, extracted from the FontPicker sheet, `skin.css:794-830`):
   bottom sheet, drag handle, half (45dvh) / full (90dvh) snap, optional scrim (modal) or none (Design and
   Colour stay non-modal so the canvas is live), safe-area padding, `visualViewport`-aware when the keyboard
   is up. Every phone panel, menu and dialog is a Sheet.
5. **No keyboard-shaped UI on touch.** Hints, labels and notes get a coarse variant; every right-click or
   shortcut command gets an on-screen button (selection bar, "More…" sheet) before any layout polish.
6. **Delivery on phones goes through Web Share when files are shareable**, `<a download>` otherwise.

Rules for every phase: one slice = one behaviour change + a regression check (`bench/check-mobile.ts`,
new, wired into `check:ai`), then `npx tsc -b && npm test && npm run check:ai && npx vite build`. Manual
device checks are listed per phase, not automated (no screenshot rigs). Keep `[[gimoo-hardening-plan]]`
invariants: history by reference, `gestureActive` = pointer gesture only, `landsIn(docGen)`, CSS imported
only from `App.tsx`, `{ m as motion }`.

---

## Phase 0: Reach it, and the foundations everything else sits on

- [x] **0.1 LAN testing path.** `run.bat` gains `LAN=1` → `vite --host`; `server/index.js:296-310`
  `trustedRequest` accepts private-range hosts/origins (10/8, 172.16/12, 192.168/16, `*.local`) only when
  `JIMOO_LAN=1`; the proxy in `vite.config.ts:41-43` keeps `Host` as-is for that check. Print the network URL
  on boot. Test: `server/trust.test.js` covers loopback-only by default and LAN opt-in.
- [x] **0.2 Insecure-context guards.** `src/bgremove/worker.ts:29` sets `env.useBrowserCache` only when
  `caches` exists; `run.ts:183-185` maps the "Browser cache is not available" error to a friendly line; the
  three `navigator.clipboard.writeText` sites (`TopBar.tsx:47`, `CanvasViewport.tsx:2512`,
  `OptionsBar.tsx:395`) fall back to a selectable text field instead of silently doing nothing.
- [x] **0.3 Viewport meta + CSS base.** `index.html:8`: `viewport-fit=cover, interactive-widget=resizes-content`
  (no `user-scalable=no`). `.vl-shell` and `.vl-home-shell` `100vh` → `100dvh` with a `100vh` fallback;
  `.vl-menu` max-height likewise. `html, body { overscroll-behavior: none }`; `.vl-canvas`
  `touch-action: none; -webkit-touch-callout: none`; buttons/links `touch-action: manipulation` (kills the
  300 ms/double-tap zoom). All `env(safe-area-inset-*)` start working once `viewport-fit` is set.
- [x] **0.4 `classifyViewport` + `useViewport()`** (decision 1). Migrate FontPicker and LeftRail gates.
  Test: `check-mobile.ts` table of (w, h, coarse) → mode, incl. 844×390 → phone, 820×1180 coarse → tablet,
  1280×800 fine → desktop.
- [x] **0.5 Inputs never trigger iOS zoom.** Under `:root[data-coarse]` every text/number input is ≥ 16px
  (`.vl-opt`, `.vl-hex`, `.ds-num`, `.ds-mini-num`, `.jm-input`, photo/template/rename/settings search,
  `.vl-size-custom`). Check: a `check-mobile.ts` grep over `src/**/*.css` that any `font-size` < 16px on an
  `input`/`textarea` selector lives outside a coarse block (keep it simple: assert the coarse override block
  lists each class).
- [x] **0.6 Settings nav labels** at ≤760 (`SettingsPage.tsx:380-393`): add `aria-label`/`title`; the
  settings store flushes on `visibilitychange` like persist does (`settings/store.ts:135`).

Manual: open the LAN URL on a phone; health shows the active provider; no horizontal page scroll on Home.

## Phase 1: Touch on the canvas (pointer events + gestures)

- [x] **1.1 Pointer-event migration.** Replace every `onMouseDown/Move/Up` and window `mousemove/mouseup`
  listener in `CanvasViewport.tsx` (`:599-608, 1043-1071, 3515-3528`), `ObjectNode.tsx`,
  `SelectionBox.tsx`, `NodeOverlay.tsx`, `handles.tsx` with pointer events; `setPointerCapture` on the
  canvas root at gesture start; `pointercancel` = rollback. Gotcha: pointer events have no reliable
  `e.detail`, so the triple-click frame entry (`:2624`) and word/all selection in live text (`:586-594`)
  move to the tap counter of 1.4. Mouse behaviour must be byte-identical: `check-engine.ts` and
  `check-editor.ts` stay green and a manual mouse pass covers move/resize/rotate/marquee/node/bezier/eraser.
- [x] **1.2 Gesture recognizer** `src/canvas/gestures.ts` (pure, no DOM): tracks active pointers;
  `pinchStep(prev, next)` → `{k, dx, dy, cx, cy}`; a second finger cancels the one-finger gesture with
  rollback, then drives `zoomAt(cx, cy, k)` + `panBy(dx, dy)` (`doc.ts:738-752`) coalesced per rAF like the
  wheel handler (`:1094-1114`). Zoom clamp stays 0.1-8. Test: pinch math (midpoint stays under the fingers),
  cancel/rollback ordering, no history entries written by a pan or pinch.
- [x] **1.3 One-finger pan on empty canvas (coarse only)** per decision 2; marquee behind a toggle and
  long-press-drag. Wheel handler: `ctrlKey` wheel = pinch zoom, plain wheel = pan (desktop trackpads today
  can't pan at all, `:1098`).
- [x] **1.4 Long-press + tap counter.** `LongPress` and `TapCounter` state machines in `gestures.ts` with an
  injected clock (testable). Long-press: `navigator.vibrate?.(10)`, opens the context actions (1.6), swallows
  the following pointerup; native `contextmenu` from touch is `preventDefault`ed so Android and iOS behave
  the same. Double-tap reuses the `onDoubleClick` branches (`:3529-3555`). Test: timing/travel thresholds,
  double vs triple tap, a move cancels the long-press.
- [x] **1.5 Hit targets on coarse pointers.** Invisible hit shapes of `24/zoom` around scale handles
  (`SelectionBox.tsx:64`), rotate handles (`:104`), pivot, nodes (`NodeOverlay.tsx:47`), bezier handles
  (`:48`), repeat/text-path dots (`handles.tsx:34`); line/open-path hit stroke `max(strokeWidth, 16/zoom)`
  (`ObjectNode.tsx:94, 219`); close-bezier and node-insert tolerances 10/12 → 20 px. Visual size unchanged.
  Hover-only reveals get a coarse default: bezier handles shown for all selected nodes (`NodeOverlay.tsx:111`).
- [x] **1.6 Touch-reachable commands.** A **selection bar** (phone: the contextual bar; tablet/desktop coarse:
  a floating strip above the selection) with Duplicate, Delete, Group/Ungroup, Copy, Paste, Multi (toggle
  = Shift), Select beneath (= Alt-click cycle), More… (opens the full context-menu item list as a Sheet
  with 44px rows, scrollable). Tool extras: Finish path / Cancel path (bezier), Delete node + Select all
  nodes (node tool, `OptionsBar.tsx:430-440`), Zoom out (zoom tool, `:1145`), on-canvas zoom pill
  (−, %, +, Fit). ContextMenu (`ContextMenu.tsx`): measure instead of assuming 190×29, `max-height` + scroll,
  don't close on `resize` while a sheet/keyboard transition is happening. Test: item lists of the sheet and
  the desktop menu are built from the same source (no drift).
- [x] **1.7 Text editing on touch.** Hidden textarea (`:3722-3746`) gets `font-size: 16px`; a **Done** button
  in the contextual bar commits (`commitEdit`); a `visualViewport` resize/scroll listener keeps the edited
  text box inside the visible area (pan the camera, never the page); caret drag-select moves to pointer
  events; the per-letter style bar (`:4083-4112`) is reachable via Select word / Select all buttons.
  `releaseFieldFocus()` (`:163-167`) skips blur when the press came from a sheet.
- [x] **1.8 Loupe and cursor cues.** Eyedropper loupe hides on `pointerup` for touch (`:3517-3520` relies
  on `mouseleave`); eyedropper tap = pick (no hover preview). NestClip target highlight: on touch, highlight
  on pointerdown before the tap commits.

Manual (phone + tablet): draw a rect, move, resize, rotate, pinch, pan, long-press menu, double-tap text
edit + Done, group two objects via Multi, undo. Mouse pass on desktop: nothing changed.

## Phase 2: Phone shell (layout)

- [x] **2.1 `Sheet` component** (decision 4) + migrate FontPicker onto it. Test: snap-point math
  (`sheetSnap(dragY, h)`), keyboard inset calculation from a fake `visualViewport`.
- [x] **2.2 Phone grid.** `EditorShell.tsx` branches on `useViewport()`: phone renders `TopBarCompact`,
  `CanvasViewport`, `ContextBar`, `BottomNav`; the grid in `skin.css:88,167` is scoped to tablet/desktop.
  TopBar content gets `min-width: 0` + an overflow ⋯ menu (Home, Copy SVG, Theme, Settings) so it can never
  force the grid wider than the viewport (fixes the ≈520px push on desktop-narrow windows too).
  `.vl-menu` `top: 44px` → `top: 100%` (`index.css:123`).
- [x] **2.3 Tools on phone.** BottomNav "Tools" toggles a horizontal strip of all tools (groups flattened,
  56px cells, icon + label, no flyouts, scroll-snap). LeftRail's group/`rememberTool` logic becomes a shared
  `useToolGroups()` so desktop and phone list the same tools. Fix the coarse flyout double-tap trap
  (`LeftRail.tsx:113-153`) on tablets: first tap always opens the flyout when the group has >1 tool.
- [x] **2.4 Contextual bar** = OptionsBar content per tool + selection bar (1.6), 44px tall, 44px controls,
  scroll fade cue (`mask-image` gradient when overflowing), coarse hint strings (`HINTS`, `OptionsBar.tsx:142`).
  The node-tool bar (≈1600px today) is regrouped into a More… sheet.
- [x] **2.5 Dock tabs as sheets.** Design (non-modal half sheet, inner tabs Paint/Text/Arrange/Layers),
  Colour (ColorBar content as a sheet: swatch grid, hex, native picker, opacity slider outside any scroller,
  eyedropper), Jimoo (sheet, 60-90dvh, composer pinned above the keyboard), More (Photos, Brand, Settings,
  Theme, Home). `RightDock.tsx:676-681` tab contents stay mounted the same way (`display: contents/none`).
- [x] **2.6 Tablet grid.** Dock collapsible (TopBar toggle, remembered in `gimoo.dock.w`'s neighbour key),
  width clamp `min(600, 40vw)`; rail 56px; rail flyouts clamp to the viewport bottom; a `max-height` query
  so a 390px-tall landscape phone never gets the desktop grid (it is "phone" by decision 1 anyway).
- [x] **2.7 Status + zoom.** StatusBar is phone-hidden; its zoom readout lives in the zoom pill (1.6);
  `flashStatus` messages surface as a toast above the BottomNav.

Manual: 390×844 portrait and 844×390 landscape, iOS Safari and Android Chrome: every nav item opens, Export
reachable, no element under the URL bar, keyboard does not hide the composer or the edited text.

### Status 2026-10-22: Phases 0-2 shipped (bench/check-mobile.ts, 50 checks, in check:ai)

Deferred from those slices (small, pick up with Phase 3):
- 1.3: plain wheel still zooms on desktop (ctrl-wheel = pinch, plain = pan) — not changed, it alters mouse behaviour.
- 1.5: bezier handles are not auto-shown for all selected nodes on coarse; the HANDLES: ALL toggle covers it.
- 1.7: releaseFieldFocus() still blurs panel fields on a canvas press.
- 2.2: desktop TopBar has no overflow menu / min-width:0 yet (only the phone bar is compact).
- 2.4: the node-tool options row is not regrouped into a More sheet (it scrolls).
- 2.6: rail stays 64px on tablets.

New files: ui/viewport.ts, canvas/gestures.ts, ui/canvasCommands.ts, ui/TouchActions.tsx, ui/ZoomPill.tsx,
ui/Sheet.tsx + sheetMath.ts, ui/phone/PhoneBar.tsx + phone.css, ui/toolGroups.ts, ui/copyText.ts, server/trust.js.

## Phase 3: Panels, menus and dialogs on touch

- [x] **3.1 44px on coarse.** `:root[data-coarse]` rules for TopBar icons, menu rows (`.vl-menu`,
  `.st-menu`, `.jm-model-menu`), dock tabs, Design controls (`.ds-*`, transform strip wraps to 2 rows at
  < 300px), Photos (dots, card actions), Brand icons, Jimoo (mic, rail icons, `.jm-btn`, model options),
  Export/Confirm buttons, Settings rows. Slider thumbs 16 → 28px hit area.
- [x] **3.2 Hover reveals become always-on under coarse**: layer eye/lock (`skin.css:476-477`), photo
  Replace/Add overlay (`photos.css:74-80`, hint text at `PhotosPanel.tsx:328`), dock resizer highlight,
  eyedropper "Copied" chip reset (`OptionsBar.tsx:396`). Double-click rename (`DesignPanel.tsx:500`) gets
  a Rename row action; dock width reset gets a menu item.
- [x] **3.3 Photo → shape without drag.** With a shape selected, Photos cards show "Fill selected" (same
  path as the drop handler `CanvasViewport.tsx:2557-2577`); Jimoo photo suggestions likewise; AssetPicker
  (`AssetPicker.tsx:57-61`) gets tap-to-insert.
- [x] **3.4 Dialogs fit short screens.** ExportDialog (`index.css:251-263`): `max-height: 90dvh` + scroll,
  Cancel allowed while an export is running once fetches are abortable (5.4), width `min(360px, 100vw-24px)`;
  `.st-menu`, `.jm-model-menu` (clipped by `.vl-dock-body overflow: hidden`, portal it to body), Home
  "start blank" menu, span style bar: measure + clamp.
- [x] **3.5 Jimoo composer**: `<input>` → auto-growing `<textarea>` (Enter sends on fine pointers, newline on
  coarse; Send button is the touch path), 16px, hint "⏎ send" only on fine pointers; phase-timeline error
  row wraps; session rail actions 44px with labels.
- [x] **3.6 Home on phones**: prompt textarea grows without `field-sizing` (JS fallback), DotField skips
  pointermove on coarse, template chips collapse into a horizontal scroller, project card actions 40px.

Manual: Design sheet edits a selected rect's fill while the canvas stays visible; Jimoo turn end-to-end
on a phone; photo fill on a circle; export dialog fully visible in landscape.

## Phase 4: Platform (export, share, storage, PWA, memory)

- [x] **4.1 Raster export cap.** `fitRasterScale(page, scale, maxArea = 16_000_000)` in `export.ts:340-391`
  clamps the effective scale and the dialog (`ExportDialog.tsx:108-122`) shows "reduced to N×M on this
  device"; release canvases (`width = 0`) after `toBlob`; wait on `img.decode()` not just `onload`
  (`export.ts:315-322`). Test: cap math for Story 1080×1920 at 3x, 4800² at 1x, plus "no change" on desktop
  sizes.
- [x] **4.2 Web Share for delivery.** `deliverFile(blob, name)` in `export.ts:393-403` (also used by
  `persist.ts:235-244` saveBlob and jsPDF via `output("blob")` instead of `pdf.save`): if
  `navigator.canShare?.({files})` → share sheet (PNG lands in Photos on iOS), else `<a download>`;
  object URLs revoked after the share/download resolves, not after 1 s. Test: decision table over
  (canShare present, user cancelled, file type).
- [x] **4.3 Fetch timeouts + cancel.** `embedFonts.ts:53-58`, `outline.ts:20-45`, stock JSON fetch: 15 s
  `AbortSignal.timeout` with an outer `signal`; ExportDialog Cancel aborts. Font fallback stays silent.
- [x] **4.4 Storage.** `navigator.storage.persist()` requested once a project is saved; "Back up all
  projects" (File menu + Settings): one `.vl-library.json` through `deliverFile`; import of that file.
  IndexedDB for per-project docs is **not** in this plan (separate decision: it changes `[[gimoo-hardening-plan]]`
  Phase 0 invariants); instead surface the ≈5 MB budget: library header shows used/quota from
  `navigator.storage.estimate()` and warns at 80 %.
- [x] **4.5 PWA shell.** `public/manifest.webmanifest` (name, icons 192/512 maskable, `display: standalone`,
  theme/background colours per theme), `<meta name="theme-color">` ×2 (light/dark), `apple-mobile-web-app-*`
  metas, a minimal service worker that precaches the built shell + bundled fonts and runtime-caches jsDelivr
  fonts (stale-while-revalidate); `/api` never cached. Home Screen install also exempts localStorage from
  iOS 7-day eviction. Build: `vite build` emits the SW via a small plugin or a `scripts/build-sw.mjs` step; no
  new runtime dependency.
- [x] **4.6 Memory on phones.** bgremove Auto picks Fast (13 MB) when `data-vp` is phone or
  `navigator.deviceMemory ≤ 4` (`cutout.ts:37`); image import downscales via `createImageBitmap(file,
  {resizeWidth})` before full decode (`CanvasViewport.tsx:1261`); stock inline cache cap 60M → 16M chars on
  phones (`inlineImages.ts:7`); Unsplash request width 2400 → 1600 on phones (`unsplash.ts:152`).
- [x] **4.7 Startup.** `restoreAutosave()` + `bootEntries()` (`main.tsx:12-19`) stay synchronous but Home
  thumbnails (`projectThumb.ts`) render lazily per card (IntersectionObserver, like TemplateWall).

Manual: export a Story at 3x on an iPhone → share sheet → Photos; install to Home Screen; airplane mode
reopen shows the editor and bundled fonts.

### Status 2026-10-22: Phases 3-4 shipped (bench/check-backup.ts + check-mobile.ts, in check:ai)

How they differ from the slices above:
- 3.4: Export Cancel/Esc work mid-export. The render may finish in the background, but the file is dropped
  (deliver.ts signal). Font fetches cap at 15 s, stock search at 20 s.
- 4.1: the pixel cap depends on the device (rasterAreaLimit): 16M px on iOS/touch, 100M on desktop, so desktop
  exports are unchanged. A capped file is named by its real size (untitled-WxH.png).
- 4.2: when the share sheet refuses because the tap expired, the dialog shows a Save / Share button.
- 4.4: the storage warning measures localStorage directly (storage.estimate() does not count it); warns at 80 %
  of ~5M chars. Backup = one .vl-library.json; Home → Open file restores it (nothing opens).
- 4.5: icons generated with sharp from logoIcon_noBG.png (public/icon-512.png, icon-192-maskable.png). No
  build-time precache of hashed bundles: /assets/* are cached on first load (cache-first). theme-color follows
  the system scheme, not the in-app theme toggle.
- 4.7 was already in place (ProjectCard renders its preview on IntersectionObserver).
- Port note for 5.1: the Vercel copy needs a no-cache header for /sw.js in vercel.json.

## Phase 5: Port, verify, document

- [x] **5.1 Port every slice to `../vecoline vercel_exp`** with the diff-then-copy rule from memory
  (`vectorline-vercel-copy`); `vercel.json` there gets the manifest/SW headers; deploy with `vercel --prod --yes`.
- [ ] **5.2 Device matrix** (manual, recorded in `docs/mobile-checklist.md`): iPhone Safari portrait +
  landscape, Android Chrome, iPad Safari, desktop narrow window (600px). The checklist is the flow
  open → draw → text → colour → Jimoo turn → save → export/share.
- [x] **5.3 Docs**: `docs/VECTOLINE.md` gets a "Mobile shell" section (viewport classifier, gesture map,
  Sheet, selection bar) and the new invariants go to memory.

### Status 2026-10-22: 5.1 and 5.3 done, 5.2 waiting on device runs

- 5.1: ported to ../vecoline vercel_exp and deployed to production (https://vectoline.vercel.app, verified:
  sw.js no-cache, manifest content type, theme-color/viewport metas, /api/health, photo search). The copy keeps
  its own ai/client.ts, localSessions, Vercel wording (RightDock, unsplash) and settings/schema. The background
  remover is NOT in the copy (it never was): its hooks were stripped from CanvasViewport, DesignPanel and
  EditorShell during the port. server/trust.js and run.bat lan are local-edition only. Pre-port backup of the
  copy's src/public/bench/index.html/package.json/vercel.json was taken in the session scratchpad.
- 5.2: docs/mobile-checklist.md written (also in the copy's docs). No device run recorded yet.
- 5.3: docs/VECTOLINE.md section 7b.

### Bug audit 2026-10-22 (after the user reported the phone File menu did nothing)

Cause of the report: the phone top bar had overflow: hidden, which clipped the File menu while its invisible
scrim ate the next tap. Then three read-only audits (phone shell, canvas touch layer, export/storage/PWA)
found 42 more issues; all fixed the same day, regression checks added to check-mobile.ts / check-backup.ts,
ported and deployed. Main ones: gestures now belong to the pointer that started them; pointercancel rolls
back; long-press rolls back before the menu; one-shot press actions (eyedropper, break, image picker, text
editor, node conversion) run on the tap release on touch; touch pads clamp to a third of small boxes;
Multi deselect; stale-pointer reset; overlays stack above sheets and non-modal sheets end above the bottom
bar; the layout mode holds while typing (Android keyboard); Export Cancel truly drops the file; Recover keeps
autosave locked until the file is saved; the service worker no longer deletes the background-removal model
cache and caches the build on the first visit.

## Out of scope (deliberately)

- Native wrappers (Capacitor) and an App Store build.
- Apple Pencil pressure, hover or tilt; palm rejection beyond `pointerType === "pen"` being treated as fine.
- IndexedDB migration of the library (see 4.4).
- Offline AI; the Jimoo panel stays online-only and shows the existing "offline" state.
