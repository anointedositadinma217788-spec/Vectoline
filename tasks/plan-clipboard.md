# Plan: Copy / Cut / Paste in the Vectorline engine (+ strict AI access)

## Context
The editor has Duplicate (Ctrl+D) but no clipboard. Users expect Ctrl+C / Ctrl+V / Ctrl+X (Cmd on Mac): to copy,
change the selection or the canvas, paste later, paste repeatedly, and paste across tabs. Jimoo (the AI) should be able
to do the same, but under strict rules so it never surprises the user or corrupts a composed design.

## What exists (reuse, don't rewrite)
- `duplicateSelection` (`src/store/doc.ts` ~line 970) already does the hard parts correctly: deep clone, fresh ids,
  a fresh group tag for wholly-copied groups (partial copies leave the group), and NestClip `clip.frameId` rewiring.
  These rules move into a shared `cloneForInsert()` so duplicate and paste can't drift apart.
- Keyboard handling: one `keydown` listener in `src/ui/CanvasViewport.tsx` (~line 461) that already skips inputs,
  textareas and contentEditable.
- Context menu items are built in `CanvasViewport.tsx` (~line 1503, next to "Duplicate").
- Limits/history conventions: `MAX_CANVAS_OBJECTS = 2000`; one history step per user action; no history push on a no-op.

## Bugs/pitfalls this plan explicitly prevents
1. **Typing gets hijacked.** In the Jimoo chat box, a text field or text editing, Ctrl+C/V must stay native.
   → Use the DOM `copy` / `cut` / `paste` events (not keydown), and bail out when the target is editable.
2. **Copy depends on live objects.** If the user copies, then edits or deletes the originals, paste must still give
   what was copied. → Copy stores a deep-cloned snapshot.
3. **Duplicate ids / group merges / dangling clips.** → Every paste gets fresh ids. A copied whole group gets a new
   group tag per paste (it never merges into the original). Clip refs are rewired to the pasted frame. A clip pointing
   at a frame that was not copied is kept only if that frame still exists, otherwise it is dropped.
4. **Pasting on top of the original** (looks like nothing happened). → Cascade: each repeated paste of the same copy
   offsets +16px more. Paste lands in place if the original was moved or deleted, or when pasting into another document.
5. **Off-page pastes** (copied from a bigger page, or across documents). → If the pasted bbox is fully off the page,
   center it on the page.
6. **Composed-design corruption (latent bug, also in Duplicate today).** Copies keep the `compose:` name, so a later
   re-compose deletes the user's copies, and `readComposition` can read a pasted `compose:background|…` as the recipe.
   → Clones drop the `compose:` prefix (`compose:title` → `title copy`). This fixes Duplicate too.
7. **History.** Paste = one undo step. Cut = one undo step (copy is not undoable, but the deletion is).
   Paste of an empty or invalid clipboard pushes nothing and shows a reason.
8. **Caps.** Respect 2000 objects (paste what fits, then flash "pasted N of M — canvas limit"). Copy is capped at
   500 objects. Large embedded images are fine (same data as the doc).
9. **Locked/hidden/guide objects.** Same rule as Duplicate: not copied. Copying with nothing selected flashes
   "nothing selected", never a silent no-op.
10. **Node tool active.** Ctrl+C/V act on whole objects. Node copy is out of scope (Shift+D already duplicates nodes).
11. **Text editing.** While editing a text object, the input/contentEditable path keeps native text copy/paste.

## Design

### 1. Clipboard core: new `src/canvas/clipboard.ts` (pure, testable)
- `snapshot(objects, selection)` → `{ v: 1, objects: VecObject[] (deep clones), page: {w,h}, docKey }`
  (selected, unlocked, visible, non-guide; max 500).
- `serialize(clip)` → `"gimoo/objects;v1\n" + JSON` for the system clipboard (cross-tab).
  `parse(text)` → clip | null. It validates every object with the same rules persistence uses
  (`src/store/persist.ts` object validator, extracted and exported) and rejects anything malformed.
  Pasted data is untrusted input.
- `prepareInsert(clip, live, {offsetStep})` → `VecObject[]` ready to add. This is the shared logic moved out of
  `duplicateSelection` (ids, groups, clips, compose-prefix strip), plus the off-page recentering.

### 2. Store (`src/store/doc.ts`)
- State: `clipboard: Clip | null` (in-memory only, not persisted), `pasteCount: number`.
- `copySelection()`: sets the clipboard and resets `pasteCount`, with no history push. Returns the count for the UI flash.
- `cutSelection()`: `copySelection()` + delete in ONE history step.
- `pasteClipboard(clip?)`: inserts `prepareInsert(...)` in one history step, selects the pasted objects and bumps
  `pasteCount`.
- `duplicateSelection` is refactored to call `prepareInsert` (behaviour unchanged except the compose-prefix fix).

### 3. Shortcuts + menu (`src/ui/CanvasViewport.tsx`)
- `document` listeners for `copy` / `cut` / `paste`, skipped when the target is an input, textarea, select,
  contentEditable or inside the Jimoo panel.
  - copy/cut: `e.preventDefault()`, `clipboardData.setData("text/plain", serialize(clip))`, plus the in-memory copy.
  - paste: if the text parses as Gimoo objects, paste those. Else, if there is an in-memory clip, paste that (covers
    browsers that block clipboard reads). Else, if it's plain text, create a text object at the page center
    (≤ 2,000 characters). Else flash "nothing to paste".
- The keydown handler keeps Ctrl+D. No new keydown bindings are needed: the browser fires the clipboard events for
  Ctrl/Cmd+C/X/V. The bare `X` key (fill/stroke swap) already ignores Ctrl.
- Context menu: Cut (Ctrl+X), Copy (Ctrl+C), Paste (Ctrl+V; disabled when the clipboard is empty), next to Duplicate.
  The menu Paste uses the in-memory clip (menus can't read the system clipboard without a permission prompt).
- Short status flash ("copied 3", "pasted 3") through the existing `jimooError` flash channel.

### 4. Jimoo (AI) access, under strict rules
New ops in the contract (`server/tools.js` sanitizer, `src/ai/client.ts` types, `src/ai/actions.ts` executor):
- `{"op":"copy","refs":[...]}`: refs are **required** (never "whatever is selected"). Max 100 objects. Stored in an
  **AI-only clipboard** (`aiClipboard`, a separate store field): Jimoo never overwrites or reads the user's system
  clipboard on its own.
- `{"op":"paste","x"?,"y"?,"dx"?,"dy"?,"source"?:"ai"|"user"}`:
  - `source:"ai"` (default) pastes what Jimoo copied in this conversation.
  - `source:"user"` pastes the **user's** clipboard, and is only allowed when the user's latest message explicitly asks
    to paste (regex on the last user turn, checked server-side in `sight.js`, so the model can't decide on its own).
    Otherwise it is dropped with the reason "only when you ask me to paste".
  - Placement is required (x,y or dx,dy). The result is clamped onto the page, and it counts toward the per-turn op
    budget by object count (same weighting as stack/chart in `runAgentLoop`).
  - Paste is refused (with a reason) if it would exceed 2000 objects.
- The summary gets `clipboard: {user: {count, kinds}, ai: {count}}` (counts only, never contents) so Jimoo knows
  whether "paste what I copied" is possible.
- Prompt (`server/design-system.js`), strict rules:
  - Prefer `duplicate` for repeating something on the same canvas.
  - Use copy/paste only when the user says copy, paste or cut.
  - Never paste the user's clipboard unless asked.
  - Never paste pieces of a composed design to fake a new layout (use a compose patch).
  - Always give paste a position.
- Offline brain: "paste what I copied" → `{op:"paste", source:"user", dx:16, dy:16}`.

## Files
- New: `src/canvas/clipboard.ts`, `bench/check-clipboard.ts`
- `src/store/doc.ts` (state + 3 actions + duplicate refactor), `src/store/persist.ts` (export the object validator)
- `src/ui/CanvasViewport.tsx` (events + context menu)
- `src/ai/actions.ts`, `src/ai/client.ts`, `src/ai/summary.ts`, `server/tools.js`, `server/sight.js`,
  `server/design-system.js`, `server/offline.js`/`server/mock.js`

## Verification
1. `bench/check-clipboard.ts` (headless, real store) covers:
   - copy → delete originals → paste restores them with new ids
   - cascade offsets over 3 pastes
   - whole group gets a fresh tag; partial group leaves it; group never merges
   - clip rewired; dangling clip dropped
   - compose prefix stripped, and a re-compose after paste keeps the pasted copy
   - cut is one undo step; paste is one undo step
   - empty paste pushes no history
   - 2000 cap; off-page recentre; serialize/parse round-trip; malformed JSON rejected
   - AI: `copy` needs refs; `paste source:user` dropped without an explicit ask and allowed with one; the AI clipboard
     never touches the user clipboard
2. Server tests: sanitizer for copy/paste, plus the `source:"user"` guard.
3. `npx tsc -b`, `npm test`, `npm run check:ai`, `npx vite build`.
4. Manual in the app (needs you or a browser run):
   - Ctrl+C/V on a shape, a group, and a clipped image.
   - Ctrl+X then Ctrl+Z.
   - Paste in a second tab.
   - Ctrl+V inside the Jimoo chat box still pastes text.
   - Paste plain text from Notepad creates a text object.
