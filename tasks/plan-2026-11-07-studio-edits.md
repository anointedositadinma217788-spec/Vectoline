# Jimoo Studio edits — every follow-up on a Studio design goes through Studio (plan, 2026-11-07)

Builds on tasks/plan-2026-11-05-jimoo-3.md (this is its Phase 4, "editing").

## The bug

`shouldUseStudio` ([src/ai/studio/trigger.ts](../src/ai/studio/trigger.ts)) only fires when `canvasLooksEmpty(objects)`.
After Studio makes a design the canvas is no longer empty, so every follow-up ("make the title bigger", "use blue",
"polish it") falls through to the classic pipeline (`runAgentLoop` → compose / object ops) in
[src/ui/RightDock.tsx](../src/ui/RightDock.tsx). That pipeline doesn't know the design came from a program. It
edits objects one at a time, which is the ~49-judge path, so the design gets worse. The program is already saved
on the chat message (`JimooMsg.program`, ≤ 60 KB), but nothing ever reads it back.

## Goal

On a canvas that Studio designed, **every build-mode message is a Studio edit**, on all three Studio brains
(Orion 2.0m Pro = claude, Orion Pro = openai, Orion 1.5m = gemini). An edit:

1. starts from the **program behind the canvas**, not from a blank brief;
2. sees what the user **changed by hand** since then and keeps those changes;
3. changes **what was asked and nothing else**: specific requests are done exactly, and a vague "polish it /
   fix it" gets the 1–3 most valuable fixes;
4. goes through the same loop as a new design: **run → gate → repair (≤ 2/3) → show → critique (Claude)**. The
   critique then checks "did the edit land, did anything get worse?";
5. lands as **one undo step**, keeps ids stable (selection survives), and keeps objects the user added.

New designs keep working exactly as now.

## How it works

```
message ─► studioRoute()
             ├─ empty canvas                          → "generate" (today's path)
             ├─ canvas has objects from a stored program → "edit"
             └─ anything else (template, classic design, review mode, small talk) → classic pipeline
edit:
  base program + tag ─► re-run in sandbox (same tag ⇒ same ids) ─► diff vs canvas ─► "hand changes"
  ─► POST /api/design { mode: "edit", program, instruction, changes, selection, page, image? }
  ─► run ─► gate + "kept the user's edits" check ─► repair ─► commit (replace program objects in place)
  ─► critique (Claude: render + "did the edit land?") ─► accepted only if it passes the gate too
```

**Why re-run instead of storing a snapshot:** the sandbox gives ids `p<tag>_<n>` in a fixed order
([src/ai/program/sandbox.ts:112](../src/ai/program/sandbox.ts#L112)), so running the stored program again with the
same tag gives exactly the objects Studio committed. Comparing that run with the canvas shows what the user changed,
moved, deleted or added, with no extra storage. The tag just has to be stored with the program (today it is a random
value thrown away after the turn).

## Phases

### Phase 1 — routing + binding (no AI spend)
- [ ] `runStudio` takes/returns `runTag`. `JimooMsg` gets `programTag`, saved next to `program`.
      `newestProgramOnly` keeps both.
- [ ] `studioBase(msgs, objects)` in `src/ai/studio/base.ts`: the newest `{ program, tag }` in this chat. For
      designs made before this change (no stored tag), take the tag from the canvas: the most common `p<tag>_` id
      prefix. It is valid only while ≥ 1 visible canvas object has that prefix. Otherwise it returns null (the user
      deleted the design, or loaded another doc).
- [ ] Replace `shouldUseStudio` with `studioRoute(t) → "generate" | "edit" | null`. The rules (setting, cooldown,
      build mode, Studio brain, not small talk) stay the same; "edit" = canvas not empty + `studioBase` found.
      Review mode stays classic.
- [ ] Doc binding: the base comes from the thread for `projectKey()` only (threads already carry `docId`). A doc
      switch mid-turn aborts, as now.

### Phase 2 — server `mode: "edit"` (server/design/route.js + prompt.js)
- [ ] Validation: `program` (≤ 60 KB, must contain `function build(`), `instruction` (1–2000), `page {w,h}`,
      optional `changes` (≤ 6000), `selection` (≤ 2000), `image` (png/jpeg, **Claude only**, since measured
      vision on other brains made designs worse), `provider` as today. Add tests in route.test.js.
- [ ] `editTurn({ program, instruction, changes, selection, page })` prompt:
      - "This program is the design on the user's canvas" + the program in a fence + the page.
      - USER REQUEST + what is selected ("they mean these elements").
      - HAND CHANGES since the program ran. "Write these into the program; never undo them."
      - Rules: change only what the request needs; keep the structure, copy, palette and everything else as it is;
        for a vague polish request fix the 1–3 most valuable problems you can see; if the request needs nothing
        changed, reply with one sentence and no program. Return the FULL program.
- [ ] Claude: the edit call also gets a render of the **current canvas** (includes the hand edits), so it sees
      what the user sees. Effort `medium` for edits (faster; the bench decides if `high` is worth it).
- [ ] `editCritiqueTurn(instruction)`: "Here is the result. Was the request done fully? Did anything else get
      worse? SHIP or one sentence + full program."
- [ ] Repair and critique reuse the existing modes. The history now starts with the edit turn, and
      `validHistory` already accepts that.

### Phase 3 — client edit loop (src/ai/studio/run.ts + new diff.ts)
- [ ] `diff.ts`: `handChanges(baseRun, canvas, tag)`. Compare by id on a fixed list of fields (x, y, w, h,
      rotation, text, fontSize, fontFamily, fontWeight, fill, stroke, opacity, hidden, src, radius, image crop),
      both sides run through `normalizeObjects`, with a 0.5 px tolerance. Output plain lines with a cap of 30:
      `headline "Summer Sale" → text "Summer Sale 50%"`, `photo moved 40 px right`, `badge deleted`,
      `user added a rect (#ff0000) at 120,80 200×40`. If the base re-run fails (kit drift), send no changes and
      log it.
- [ ] `selection` text: for selected objects, their kind + text + size + position, so "make this bigger" works.
- [ ] `runStudio({ base: { program, tag, changes, selection, image? } })`: the first call is `edit` instead of
      `generate`, `runTag = base.tag`, and the rest of the loop is unchanged. Two extra checks join the gate:
      - **kept hand edits:** every text the user typed by hand must still appear in the output. If it is missing,
        the repair issue is `[user-edit] keep the user's text "…"`. Text the user deleted must not come back.
      - **no-op:** the program came back identical (ignoring whitespace) or there is no program and no error →
        nothing changes on the canvas, and the model's sentence is the reply.
- [ ] Stage names for edits: Reading · Editing · Checking · Polishing (`studioPhase` gets a `kind`).

### Phase 4 — commit an edit (src/ai/studio/commit.ts)
- [ ] `beginStudioCommit({ replaceTag })`: the first apply builds the full array by dropping every `p<tag>_`
      object, inserting the new program objects at the index of the first one dropped, and leaving every other
      object (user-added, or added by the classic pipeline) exactly where it was. Then it calls
      `commitProject(null, merged, true)`, which replaces everything in one history step. Afterwards it restores
      the selection to ids that still exist (commitProject would otherwise select everything).
- [ ] Polish (the critique version) replaces live with no new undo step, and the user's mid-turn edits still win,
      as today. `finish()` squashes the turn into one step.
- [ ] The edit never changes the page (format changes are listed under Later).

### Phase 5 — panel (src/ui/RightDock.tsx)
- [ ] `send()` switches on `studioRoute`. "edit" builds the base, diff and selection, renders the canvas (Claude),
      and calls `runStudio` with `base`. The new message stores the new `program` + `programTag`.
- [ ] Note under an edit reply: "Edited the design's code · checks passed · Undo restores the previous version".
- [ ] Failures, with the same rule as generate: no-claude / budget / network with nothing committed → the classic
      pipeline takes the turn, plus a cooldown. A failed edit (no working program) → "Nothing was changed", and the
      canvas is untouched. Stop → keep whatever landed.

### Phase 6 — tests, bench, ship
- [ ] check-studio.ts (free, mocked fetch): routing table (empty → generate; Studio canvas → edit; template
      canvas → classic; review → classic; tag taken from the canvas for older chats); diff (text edit, move,
      delete, add, tolerance, kit-drift failure); edit loop (edit → pass; dropped hand text → repair; no-op →
      nothing committed; bad critique rejected); commit (user-added object kept in place, one undo step, selection
      kept, mid-turn user edit wins).
- [ ] prompt.test.js / route.test.js: editTurn contents, validation, image refused for non-Claude.
- [ ] **Paid bench (ask before running):** `bench/design-edit.ts`. 10 designs from the phase-1 reports ×
      3 requests (a specific edit, a vague "polish it", a hand-edit fold-in) × claude / gemini / openai. The judge
      scores (a) whether the request was done and (b) quality ≥ the base design, and we record cost and time.
      Estimate: Claude ~$3–4, OpenAI ~$0.30, Gemini free. Targets: request done ≥ 90 %, no quality drop
      > 3 points, hand edits kept 100 %, Claude median ≤ 30 s.
- [ ] `npm test`, `npm run check:ai`, `npm run build`; live E2E with bench/studio-live.ts extended to
      generate → edit (~$0.25).
- [ ] Port to the Vercel copy (`../vecoline vercel_exp`: server/design + client studio files) and deploy **only
      when the user says deploy**.

## Decisions (recommended defaults, change any)
1. **All build-mode messages on a Studio canvas go to Studio**, including tiny tweaks ("make it red"), as asked.
   The cost: a tweak takes ~15–30 s and ~$0.05–0.10 on Orion 2.0m Pro, where the ops path is instant. If that
   feels slow later, a "quick tweak" ops lane for one selected object is easy to add.
2. **Hand edits are written into the program** (not kept as detached overrides), so the next edit still owns the
   whole design. Objects the user *added* stay as they are and are never sent to the program.
3. **The current-canvas render goes to Claude only**; Gemini/OpenAI edit from code + the text diff.
4. **Effort medium** for Claude edits, **temperature 0.2** for the others; the bench may change this.

## Risks
- **Model drops a hand edit:** handled by the "kept hand edits" check + repair. Moves and colour changes can't be
  checked exactly, so the prompt has to carry them; the bench measures how often that goes wrong.
- **Ids shift** when an edit adds an element mid-program (ids are sequential), so a selection may land on a
  neighbour. Acceptable in v1; stable named ids (`k.id("headline")`) are a later kit change.
- **Kit drift:** a program saved before a kit change may run differently. The diff then shows phantom changes, so
  if more than half the objects "changed", treat the diff as unreliable and send no changes.
- **Cost:** edits are cheaper than generate (no examples, medium effort), but users edit often. The daily cap and
  the Anthropic console limit still apply.

## Later (not in this plan)
- Studio edits for **template** canvases: templates are kit programs too (corpus has their source), if the doc
  records which template it came from.
- Format change by edit ("make it a story"): re-run the program at the new page size, then an edit pass.
- Variants of an edit in the VariantStrip.

## Status
- 2026-11-07: planned.
- 2026-11-07: **Phases 1–5 built and deployed** (vectoline.vercel.app), after the user changed decision 1: Studio does
  NOT take every follow-up. `editNeedsStudio` (trigger.ts) sends big asks (redesign, polish, new style/layout,
  several asks at once) to a Studio edit, and small tweaks (colour, size, move, text swap, delete) to the instant ops
  pipeline. There is also a **Studio switch in the composer** (src/ui/jimoo/StudioToggle.tsx, same `jimoo.studio`
  setting; icon = code brackets + gradient spark). A Studio on/off switch tied to a weekly usage limit comes later.
  Tests: npm test 110 (copy 108), check-studio 106, check:ai green, build green. Live: an edit with a bad program →
  422; a real Gemini edit → 200 in 2.6 s, $0, gate 0 errors, hand-typed text kept, ids keep the base tag.
  Not yet: a paid Claude edit live, the paid edit bench (Phase 6), and a browser run of the button.
