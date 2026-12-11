# Plan: project memory — each project keeps its own chats, nothing leaks between projects (2026-11-02)

The ask: "a massive upgrade and fix on the memory: each project has its own chat history, remove memory across
projects, make it organized, local browser storage even on the Vercel version, no login."

Goals:
1. **One project, one memory.** A project's chats, brief, palette, notes and build log belong to that project.
   They open with it, are deleted with it, and are never shown to the AI while you work on another project.
2. **Nothing global.** No chat list or memory spans projects. A new project starts with a blank memory.
3. **Stored in the browser, in both editions.** No login, no account, no server-side storage. The local edition
   (`run.bat`) stops writing `server/.data/sessions.json`; the server becomes stateless like the Vercel one.
4. **Organized and visible.** You can see what Jimoo remembers about a project, edit it, and clear it. Settings
   shows how much space each project's memory uses.

Applies to this folder first, then the Vercel copy (`../vecoline vercel_exp`, `port2.cjs`), then deploy.

---

## What happens today (read from the code, 2026-11-02)

A conversation is stored **twice**, in two different places, joined by a `sessionId`:

| | Panel threads (what you see) | Session store (what the AI gets) |
|---|---|---|
| Where | `localStorage["gimoo.jimoo.threads.v1"]` (`src/ui/RightDock.tsx:74`) | Local: `server/.data/sessions.json` (`server/sessions.js`). Vercel: `localStorage["gimoo.ai.sessions.v1"]` (`src/ai/localSessions.ts`) |
| Scope | **One list for all projects** | All projects, keyed by session id (`docKey` = thread id, not the project) |
| Caps | 10 threads total, 20 messages each | 60 sessions, 96 KB total, oldest pruned silently |
| Holds | Messages + UI extras (palette chips, notes, variants) | Messages, brief, palette, build log (`opLog`), "memory facts" |

`mergeThread` (`server/thread.js`, ported in `localSessions.ts`) reconciles the two copies by matching recent user
messages.

**Problems this causes:**
1. **Chats from every project share one list.** The session rail (`src/ui/jimoo/SessionRail.tsx`) shows all of
   them. Choosing project B's chat while project A is open sends B's brief, palette and build log to the AI with
   A's canvas. That is the cross-project memory.
2. **Ten chats in total, for all projects.** The 11th chat evicts the oldest, whichever project it belonged to.
   The server copy is pruned to 60 sessions / 96 KB without telling anyone.
3. **Reopening a project never resumes its chat.** `openEntry` → `loadDoc` bumps `docGen`, and the panel forks a
   new empty chat on every `docGen` change (`RightDock.tsx:290`). The old chat is still in the global list, mixed
   with other projects' chats.
4. **Chats of unsaved documents lose their project.** A chat started on an unsaved canvas gets `docId: null`. After
   the first save the project has an id but the chat still says `null`, so after a reload the first-mount check
   (`RightDock.tsx:307`) decides it belongs elsewhere and forks again.
5. **"Memory facts" are written and never read.** `distillOldMessages` turns messages beyond the 24th into
   one-line facts "injected into every future prompt", but nothing sends `memory.facts` to the model
   (`server/index.js:565` sends title, palette and build log only; `prompt.js` never mentions facts). Since the
   prompt carries only the last 3 turns (`PROMPT_HISTORY_TURNS`), anything older is simply gone.
6. **Deleting a project leaves its chats behind**, in both stores. Duplicating a project, backups and `.vl`
   exports ignore chats.
7. **The project palette is lost on reopen.** `loadDoc` clears `jimooPalette` and nothing restores it.
8. **The local edition stores chats on the server's disk**, shared by every browser that uses that server.
9. **Everything competes for localStorage's ~5 MB** with the documents themselves (`library.ts` stores every
   design there). Chat history can push designs into "storage is full".

---

## Decisions (★ = answered by you on 2026-11-03, see Open questions)

1. **One record per project, in IndexedDB.** A `ProjectMemory` record holds the project's chats and its memory.
   IndexedDB (not localStorage): far larger quota, async (no main-thread stalls), and it stops chats from eating
   the documents' 5 MB. Fallback chain: IndexedDB → localStorage → in-memory (private mode), with a visible note
   when memory can't be kept.
2. ★ **Several chats per project, one shared project memory.** The rail lists only the open project's chats.
   Brief, palette, notes and build log are per project, so a second chat in the same project still knows the
   design.
3. **A project has an id from the moment it exists.** Unsaved canvases get a draft id at creation; the library
   adopts that id when it first saves the canvas. Chats are never "unassigned" again.
4. **One copy of the conversation.** The panel and the AI read the same stored chat. `mergeThread` and the
   `sessionId` hand-shake go away.
5. **The server is stateless in both editions.** Each chat request carries the project context (brief, palette,
   notes, build log digest, recent turns), as the Vercel build already does. The local server stops writing
   sessions; `/api/sessions` stays only to export old data once (decision 9), then returns 410.
6. **Memory the AI actually uses.** Notes (pinned by you or distilled from old turns) go into the prompt as a
   budgeted `MEMORY (this project)` block. Old turns are summarised into notes instead of being dropped.
7. **Memory follows the project's life:**
   - delete → memory goes to the trash with the project; undo restores both; purge removes both;
   - ★ duplicate → the copy gets everything: all chats, brief, palette, notes and build log (new chat ids);
   - backups (`libraryBackup`) include memory; restoring a backup restores it;
   - `.vl` file export stays design-only (shareable without your chats).
8. ★ **Brand Kit stays shared across projects.** It's a library you apply on purpose, not memory. Settings stay
   global too. Nothing else is.
9. ★ **Old data is migrated, not mixed.** Old chats with a known project move into that project. Chats whose project
   is unknown go to a read-only "Unfiled chats" archive (Settings → Data). There you can export them, move one into
   a project, or delete them. They are never sent to the AI. The local edition imports `sessions.json` once through
   the old endpoint.
10. **No silent loss.** Per-project caps with summarising instead of eviction. When storage runs low, Settings
    shows which projects use the most and offers to clear their old chats.

---

## The data model

```ts
// src/ai/projectMemory.ts (shared by both editions)
interface ProjectMemory {
  v: 1;
  projectId: string;                 // library entry id (or the draft id before the first save)
  updatedAt: string;
  activeChatId: string | null;
  chats: Chat[];                     // newest first, ≤ 20
  memory: {
    brief: Record<string, string>;   // ≤ 20 keys (what the brain already returns as `brief`)
    palette: string[];               // ≤ 6 hex
    notes: Note[];                   // ≤ 24: { id, text ≤ 200, pinned, source: "you" | "jimoo" | "summary", at }
    buildLog: OpLogEntry[];          // ≤ 200, same shape and sanitizer as today's opLog
  };
}
interface Chat {
  id: string; title: string; createdAt: string; updatedAt: string;
  messages: ChatMsg[];               // ≤ 200 per chat; older ones are summarised into notes, then dropped
}
// ChatMsg = today's JimooMsg (role, text, note, palette, dropped, assetQuery, variants*, gen)
//  *variants are stored without their rendered thumbnails (recomputed or dropped on load)
```

Storage: IndexedDB database `vectorline`, object store `projectMemory` (key `projectId`), plus a small
`meta` store (schema version, migration status). Size budget: about 300 KB per project, warning at 80 %.

---

## Phase M0: Lock the bugs down first

- [ ] **M0.1** `bench/check-memory.ts` (wired into `check:ai`), with failing checks for today's leaks:
  - opening project B shows none of project A's chats;
  - reopening a project resumes its last chat;
  - a chat started before the first save is still that project's after a save and a reload;
  - a request for project A carries no brief, palette or notes from project B;
  - notes reach the prompt.
- [ ] **M0.2** Measure what exists on this machine: sizes of the two thread keys, `sessions.json`, and the
  library, to size the caps and the migration.

## Phase M1: The storage layer

- [ ] **M1.1** `src/ai/projectMemory.ts`:
  - `getMemory(projectId)`, `updateMemory(projectId, fn)` (one read-modify-write per transaction);
  - `deleteMemory`, `copyMemory(from, to)`, `listUsage()`;
  - sanitizers ported from `localSessions.ts` (same untrusted-data rules: unsafe keys, lengths, hex
    palettes, op whitelist).
- [ ] **M1.2** Backends: IndexedDB (no new dependency, a thin promise wrapper), localStorage fallback,
  in-memory fallback. One `storageMode` flag for the UI note.
- [ ] **M1.3** A zustand slice `useProjectMemory` holds the open project's record in memory. Writes go out
  debounced (300 ms) and are flushed on `pagehide` / `visibilitychange`.
- [ ] **M1.4** Several tabs: a `BroadcastChannel("vl-memory")` tells other tabs that a project changed so they
  reload it. Chats merge by id, last `updatedAt` wins.
- [ ] **M1.5** Caps: past 200 messages in a chat, the oldest 40 are summarised into one `summary` note
  (local, no AI call: first user ask + outcome + key facts, ≤ 200 chars). Past 24 notes, unpinned
  summaries merge first. Pinned notes are never removed automatically.

## Phase M2: Project identity and life cycle

- [ ] **M2.1** `useLibrary.draftId`: a fresh id for every new/unsaved canvas (`newDoc`, templates, Jimoo's
  fresh projects, boot without an open entry). `persistCurrentToLibrary` uses the draft id instead of
  `uid()` when it creates the entry, so the memory key never changes.
- [ ] **M2.2** `currentProjectId()` = `openId ?? draftId`, the only key the chat panel uses.
- [ ] **M2.3** Hooks:
  - `deleteEntry` marks the memory as trashed (kept for undo);
  - `undoDelete` restores it;
  - purging the trash deletes it (`purgeStaleTrash` too);
  - `duplicateEntry` copies the whole memory, chats included (fresh chat ids);
  - a blank draft discarded by `stashCanvas` drops its empty memory.
- [ ] **M2.4** Backups: `libraryBackup` / restore include each project's memory (version bump, old backups still
  restore). The backup dialog says it includes chats.

## Phase M3: The chat panel, per project

- [ ] **M3.1** `RightDock.tsx`: threads come from `useProjectMemory`. Remove:
  - the global `THREADS_KEY` / `ACTIVE_THREAD_KEY` state;
  - `forkThread`, the `docGen` fork effect and the first-mount docId check;
  - `ensureSession`.

  Switching projects simply shows that project's chats and its active chat.
- [ ] **M3.2** The Home → Jimoo hand-off starts a new chat in the new project (as today, but by project id).
- [ ] **M3.3** `SessionRail`: header "Chats in ‹project name›", with new, rename and delete. Deleting the last chat
  leaves an empty one.
- [ ] **M3.4** Reopening a project restores its palette chips (`jimooPalette` from `memory.palette`).
- [ ] **M3.5** A turn that outlives its project (you switch projects mid-turn) is still aborted, as today. Its
  messages land in the chat it started in, never in the newly open project.

## Phase M4: A stateless brain in both editions

- [ ] **M4.1** `src/ai/client.ts`: every chat request sends `context`, which carries:
  - `{ brief, project: { title, palette, digest }, notes }`, built from the open project's memory;
  - the chat's recent messages.

  Results write back to the same record: assistant reply, `brief` updates, palette, `opLogAdd`, notes.
  **After this, `client.ts` is identical in both editions**, which removes the biggest port difference.
- [ ] **M4.2** `server/index.js` (local edition): takes `context` (`cleanContext`, as `server/app.js` does) and stops
  calling `sessions.js` on chat. `/api/sessions` GET stays for the one-time export (M6), and writes return 410.
- [ ] **M4.3** `server/prompt.js`: a `MEMORY (this project)` block. Pinned notes come first, then summaries, ≤ 600
  chars inside the existing budget. Tests in `prompt.test.js`, plus a check that it never appears without
  context.
- [ ] **M4.4** Jimoo can propose a note ("remember: the client wants teal, no gradients") through the existing
  `brief`/`memoryAdd` result fields. It lands as `source: "jimoo"`, unpinned and visible in the memory sheet.

## Phase M5: Seeing and controlling memory

- [ ] **M5.1** **Project memory sheet**, reached from the chat header ("What Jimoo remembers"):
  - brief fields, palette and build log summary;
  - notes: pin, edit, delete, add your own;
  - "Clear this chat" and "Forget this project's memory" (with confirm and undo toast).

  Works as a bottom sheet on phones (existing `Sheet`).
- [ ] **M5.2** **Settings → Data & memory:**
  - storage mode (browser storage / this tab only);
  - per-project memory size, with "clear old chats" per project;
  - export all memory (JSON) and import;
  - "Unfiled chats" archive (M6);
  - "Delete all chats and memory".
- [ ] **M5.3** Home: a small chat count on project cards (optional, cheap).

## Phase M6: Migration (one time, safe)

- [ ] **M6.1** On first boot of the new version, read everything into memory before writing:
  - `gimoo.jimoo.threads.v1`;
  - `gimoo.ai.sessions.v1` (Vercel);
  - `GET /api/sessions` + each session (local edition, if the server answers).
- [ ] **M6.2** Matching:
  - a thread with a `docId` that exists in the library → that project (messages from the panel copy; brief,
    palette, opLog and facts from its session, with facts becoming `summary` notes);
  - `docId` null or undefined, or a deleted project → Unfiled archive.
- [ ] **M6.3** Write the new records. Verify each by reading it back. Then mark the migration done in `meta`. The old
  keys stay for 30 days as `*.migrated` copies, then go. On the local edition, `sessions.json` is renamed to
  `sessions.migrated.json`, never deleted by code.
- [ ] **M6.4** Checks with fixtures:
  - mixed projects;
  - orphans;
  - corrupt JSON;
  - quota failure mid-migration (old data untouched, retried next boot).

## Phase M7: Verify and ship

- [ ] **M7.1** `npx tsc -b`, `npm test`, `npm run check:ai` (with `check-memory`), `npx vite build`, `node --test
  server` for prompt/context tests.
- [ ] **M7.2** Docs:
  - a "Project memory" section in `docs/VECTOLINE.md`;
  - rows in `docs/mobile-checklist.md`;
  - update memory notes.
- [ ] **M7.3** Port to the Vercel copy. `localSessions.ts` and `check-local-sessions.ts` are replaced by the
  shared module, so the expected differences shrink to `server/app.js` vs `server/index.js`, plus wording.
  Then deploy and verify live.

---

## Order and why

M0 first, so every leak has a failing check. M1 and M2 come next because everything keys on a stable project id
and one store. M3 and M4 change behaviour, and land together so the panel and the AI read the same record.
M5 is the visible part. M6 must run before the first release that drops the old keys, so it ships in the same
release as M3/M4. M7 ships it.

Rough size: M1–M2 are a day of work, M3–M4 a day, and M5–M6 a day, plus verification. It is one release; old data is
migrated on first load.

## Risks

- **Losing chats in migration.** Mitigation: read everything first, write and verify, keep the old keys 30 days, never
  delete `sessions.json`.
- **IndexedDB unavailable or evicted** (private mode, Safari's 7-day eviction for sites not added to the home
  screen). Mitigations:
  - fall back to localStorage;
  - `navigator.storage.persist()` (already requested on save);
  - backups include memory;
  - a clear note in Settings when memory is tab-only.
- **Async storage in a sync codebase.** The open project's record is loaded into the zustand slice before the panel
  renders its chats (a short "Loading chats…" state). Writes are debounced and flushed on `pagehide`.
- **Prompt size.** Notes are budgeted inside the existing caps; the free-tier token budget is unchanged.
- **Two tabs, same project.** BroadcastChannel reloads; chats merge by id. The worst case is the other tab's last
  unsent draft, not a lost chat.

## Open questions for you

**Answered 2026-11-03:** 1 → several chats per project; 2 → Unfiled archive; 3 → copy everything, chats included.
Question 4 not answered yet: the plan keeps the Brand Kit shared unless you say otherwise.


1. ★ **Chats per project:** several chats per project sharing one memory (recommended), or exactly one continuous
   chat per project?
2. ★ **Old chats whose project is unknown:** keep them in a read-only "Unfiled chats" archive you can export or
   delete (recommended), or delete them during migration?
3. ★ **Duplicating a project:** copy its memory (brief, palette, notes) but not its chats (recommended), copy
   everything, or copy nothing?
4. ★ **Brand Kit:** keep it shared across projects as an explicit library (recommended), or make it per project too?
