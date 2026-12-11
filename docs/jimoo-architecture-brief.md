# Jimoo (Gimoo) — how the AI designer works

**What this is:** Jimoo, the AI designer inside Vectorline (a browser vector editor), and how it turns a prompt into a design.

**The goal:** get good designs out of cheaper or weaker models. Today, quality tracks model strength.

## 1. The core idea: designs are code

Jimoo never outputs pixels or raw coordinates. The model writes a short JavaScript program against Vectorline's
**template kit**. The editor runs that program and checks the result, and the result becomes ordinary editable vector objects.

```js
function build(w, h) {
  const k = kit(w, h, "<paletteId>", "<typePairId>");    // palette + font pair from a fixed catalog
  const t = k.head("Summer sale", k.m, k.m, { size: 9 * k.u, width: k.cw });
  k.body("…", k.m, k.below(t, 2 * k.u), { width: k.cw }); // stack by measured height, never by guess
  k.photo("beach-02", …);                                 // photo keys from a curated catalog
  return k.build();
}
```

- Sizes are relative: `k.u` is 1 % of the page's short side, `k.m` is the margin, and `k.cw` is the content width.
- Text height is known only after the text is built, so the model stacks elements with `k.below()`.
- The kit offers text, panels, pills, framed photos, gradients, shadows, icons and path marks.
  - Its API is generated into `server/design/kit-api.d.ts`.
  - The catalog of palettes, type pairs and photo keys is in `kit-catalog.txt`.

Why code: the classic pipeline had the model emit object operations and slot fills. It judged **49.5 / 100**.
Kit programs judge **64–81 / 100** across all brains.

## 2. The loop

Everything runs in the client (`src/ai/studio/run.ts`). The server is stateless: `POST /api/design` with modes
`generate | repair | critique | edit` (`server/design/route.js`). The client sends the conversation history with each call.

```
brief ─► GENERATE (model writes plan + program)
      ─► RUN in sandbox (real fonts, real text measurement)
      ─► GATE (deterministic quality checks)
           └─ errors? ─► REPAIR turn: issues + readout ─► re-run   (≤2, or 3 for weaker brains)
      ─► first passing version shown to the user
      ─► LOOK (vision): render → image + readout ─► model replies "SHIP" or an improved program
           └─ the revision is kept only if it also passes the gate
```

### Routing

`src/ai/studio/trigger.ts` decides which path a request takes:

- **Generate:** an empty canvas or a new design.
- **Studio edit:** a big change on a canvas Jimoo built ("redesign", "new style").
- **Classic quick-ops pipeline:** small tweaks (colour, size, move, text). These are cheap and instant.

## 3. How it gets ideas (the prompt)

**The system prompt** (`server/design/prompt.js`) has three parts:

- `DESIGN_RULES`:
  - the output contract: one sentence for the user, then one `js` block;
  - the design process: the brief's ONE message, hierarchy, every fact used once, never invent facts.
- `KIT_LESSON`: kit gotchas, for example the two coordinate systems, photo frames vs photos, and `k.panel` timing.
- The kit API and the catalog.

**The generate turn** contains:

- the brief and the page size;
- **retrieved references** (`server/design/retrieve.js`):
  - example programs picked from a corpus of hand-built templates (`templates.corpus.json`);
  - suggested photo keys and icons matching the topic.
- **`PLAN_STEP`**, which makes the model write a `LAYOUT PLAN` before the code:
  - page zones in % of the height and the one dominant element;
  - which element shows each fact, and the photo choice with a reason;
  - how the page gets filled so there are no empty areas.

**Per-brain modes**, where the brain is the model provider:

- **Claude:** examples are references only, and it designs freely.
- **Gemini / OpenAI / Groq: ADAPT.** The model copies the closest template's program and swaps the copy, photos and colours. Weaker models are reliable this way but less original.
- **NVIDIA (Nemotron): ORIGINAL.** No example programs at all, plus a style rule (at least 3 deliberate style moves).

## 4. How it runs the code safely

`src/ai/program/sandbox.ts` runs the program in **QuickJS (wasm)** in the browser:

- The sandbox has no DOM, network, timers or storage.
- Limits: 60 KB of source, 32 MB of memory, 3000 kit calls, about 500 objects, and a time deadline.
- The kit bridge (`host.ts`) is the program's only way out.
- The output is validated like any untrusted document before it reaches the canvas.

## 5. How it "sees"

It sees in two ways: text first, then pixels.

**1. Readout** (`src/ai/studio/readout.ts`) is a compact text map of what the code actually drew, in page pixels.
There is one line per object, tied to the kit call and program line that made it:

```
#pab_5 k.head L9  text 86,140 908×210  Playfair Display 96/700 #1b1b1b left  "Summer sale"
```

It goes into every repair, edit and look turn, so the model fixes things from measured facts, not from what it intended.

**2. Gate** (`src/design/gate.ts`) runs deterministic checks.

- **Errors:**
  - text overflow or collision;
  - off-page or cut-off elements;
  - low contrast against what is behind the text;
  - text too small;
  - unknown fonts.
- **Warnings:**
  - duplicate facts, empty cards and dead zones;
  - elements near the edge, uneven gaps and unframed photos.

The issues are formatted as `[code] message. Fix: …` and fed back to the model.

**3. Vision look:** `raster.ts` renders the design to a JPEG of at most 1000 px. The **critique** turn sends:

- the image and the readout;
- art-director instructions covering hierarchy, spacing, type, colour, brief fit and polish.

The model answers `SHIP` or sends a full improved program.

- Only Claude and OpenAI get vision, because Gemini's vision-driven edits measured worse.
- Brains without the look step get one text-only "tidy" repair when the checker sees repeats or blanks.

## 6. Edits after a design exists

The design's program is stored with the chat message.

1. On an edit, the client re-runs that program with the same id tag, so object ids match.
2. It diffs the result against the canvas (`src/ai/studio/diff.ts`) to capture the user's hand edits.
3. It sends an edit request containing:
   - the program and the instruction;
   - the hand edits and the selection;
   - the readout and the canvas image.
4. The model returns a full new program.

Objects the user added by hand stay in place.

## 7. Models, quality and cost

Benches from Nov–Dec 2026. The judge score is out of 100; the gate rate is how often a design passed the quality checks.

| Brain | Mode | Judge | Gate pass | Cost / design | Time |
|---|---|---|---|---|---|
| Claude (adaptive thinking, effort high on generate) | free + look | **81.3** | 100 % | ~$0.19 | ~51 s |
| Gemini | ADAPT | 70–72 | 100 % | free | ~11 s |
| OpenAI gpt-5.4-mini | ADAPT + look | 70.0 | 97 % | ~$0.05 | ~41 s |
| NVIDIA Nemotron Ultra | ORIGINAL | 62–66 | 67–73 % | free trial | 35–56 s |
| Old classic pipeline | ops/slots | 49.5 | — | — | — |

## 8. Where weaker models fail (the refinement target)

1. **The prompt is long.** The system prompt plus kit API plus catalog is about 9k tokens before the brief, which is too big for small free tiers (Groq's 8k tokens per minute).
2. **The model must invent the layout and write correct code at the same time.** Weak models drift from their own plan, leave areas blank, or stack elements wrongly.
3. **Taste lives in the model.** The kit gives building blocks, not composition, so originality without templates (Nemotron) scores lower.
4. **The repair loop fixes defects, not design quality.** The gate catches broken designs, not dull ones. Only the vision look (strong models) raises quality.
5. **ADAPT trades originality for reliability:** designs look like the source template.

The open question for a refinement architecture: how much of the design thinking (layout choice, hierarchy, spacing rhythm, style moves) can move out of the model and into the deterministic kit and checks? That would leave a small model to make choices instead of writing geometry. Section 1 shows the last time this happened: when the old pipeline left geometry to a deterministic layout engine, it measured better than raw object editing. Kit programs measured better again.

Key files:
- **Server:** `server/design/{prompt,route,retrieve,providers,claude-design}.js`
- **Client loop:** `src/ai/studio/*`
- **Sandbox:** `src/ai/program/*`
- **Checks:** `src/design/gate.ts`
- **Kit:** `src/canvas/templates/kit/`
