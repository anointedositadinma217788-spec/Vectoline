# Vectorline vs Adobe Illustrator: Three Features to Add

*Audit date: 2026-10-15. Follows `vectorline-feature-upgrades.md` (SVG import, vector PDF and Brand Kit are already shipped, so they're left out here.)*

## What Vectorline already has that Illustrator also has

| Illustrator | Vectorline equivalent |
|---|---|
| Pen / Pencil / Direct Selection | `bezier`, `pen` (freehand), `node` tools; de Casteljau insert, cusp/smooth/sym nodes |
| Shape tools (rect, ellipse, polygon, star, spiral, line) | All present (`ToolId` in `src/store/doc.ts`) |
| Pathfinder (unite / minus front / intersect / exclude) | `combineSelection` via `polygon-clipping` (`src/canvas/boolean.ts`) |
| Clipping masks | NestClip (`src/canvas/clip.ts`), non-destructive and nestable |
| Group / Ungroup | Flat tag groups (`src/groups/groups.ts`) |
| Align & Distribute | `alignSelection` / `distributeSelection` |
| Stroke panel (caps, joins, dashes) | `strokeCap` / `strokeJoin` / `strokeDash` on `ObjBase` |
| Linear gradient, drop shadow | `Gradient`, `Shadow` (render + export) |
| Eyedropper (with appearance) | `eye` tool + `pickStyle` style transfer |
| Eraser, smart guides | `eraser`, `smart` tool + smart snapping |
| Character styling (per-letter, tracking) | `TextSpan`, `letterSpacing` |
| SVG / PDF in and out | `svgImport.ts`, `downloadSVG`, svg2pdf vector PDF |

## What Illustrator has and Vectorline doesn't

| Missing feature | Value | Cost | Verdict |
|---|---|---|---|
| **Repeat (Radial / Grid / Mirror)** | Very high: mandalas, patterns, symmetric logos | Low–Med: render-only, same pattern as `shadow` | **Pick** |
| **Type on a Path** | Very high: badges, seals, logos, circular text | Low–Med: SVG `<textPath>` is native | **Pick** |
| **Create Outlines (text → paths)** | High: logo work, booleans and node edits on text, makes vector PDF text exact | Med: `opentype.js` + the `.woff` files fontsource already ships | **Pick** |
| Offset Path / Outline Stroke | Medium (sticker outlines) | Med: needs a polygon offsetter (clipper) | Next round |
| Blend modes (Transparency panel) | Medium | Very low, but svg2pdf drops `mix-blend-mode` | Quick win, not a headline |
| Transform Again (Ctrl+D) | Medium | Very low | Quick win |
| Blend tool | Medium | Med–High (shape correspondence) | Later |
| Simplify path | Low–Med | Low | Later |
| Arrowheads | Low–Med | Low (SVG markers) | Later |
| Shape Builder | High | High (planar region detection) | Too complex |
| Image Trace | High | High (potrace port) | Too complex; also rejected on 2026-10-11 |
| Artboards, Symbols, Gradient Mesh, Envelope/Warp | Varies | High | Too complex |

**Why these three:** each one is something you see in Illustrator demos, each fits the code that's already here (render-only object properties plus a "bake" action), and each works well with the others. Text on a path inside a radial repeat makes a seal or badge in seconds, and outlined text can then go into booleans, repeats and exact vector PDF.

---

## Pick 1: Repeat (Radial / Grid / Mirror)

**Illustrator:** Object › Repeat. This is a live, non-destructive copy of an object arranged around a center, in a grid, or across a mirror axis. Change the source and every copy updates.

### Model
A new optional property on `ObjBase` in `src/canvas/types.ts`, following the same contract as `Shadow` (`isRepeat` / `sanitizeRepeat`):

```ts
type Repeat =
  | { mode: "radial"; count: number /*2–64*/; radius: number; rotate: boolean }
  | { mode: "grid"; cols: number; rows: number /*1–20*/; gapX: number; gapY: number }
  | { mode: "mirror"; axis: "x" | "y"; gap: number };
```

### Render
- One helper, `repeatTransforms(o): string[]` (a new `src/canvas/repeat.ts`), returns an SVG transform for each copy. Copy 0 is the source itself.
- `ObjectNode.tsx`: wrap the existing element in a `<g>` and repeat it with `<use href>` (or by cloning the element) for each extra transform.
- `export.ts`: emit the same clones. svg2pdf handles `<use>`, but clones are safer for the vector PDF path.
- Clip: a repeated object that has a `clip` keeps one clip for the whole group, because the clip applies to the outer `<g>`.

### Interaction
- Only the source can be selected or hit. Copies are drawn but ignored by hit tests, and the selection box covers the union bounds so the user can see how big the repeat is.
- Design panel: a new `RepeatGroup.tsx` next to `ShadowGroup.tsx`, with a mode picker and numeric rows. On canvas there's a radial-radius handle (stretch goal).
- **Expand** (context menu) bakes the copies into real objects with a shared `groupId` and clears `repeat`. Booleans, node edits and eraser ask the user to expand first, the same way they already refuse lossy edits.

### Must keep working
- `transformObject`, rotation and mirroring still act on the source only.
- Persist (`doc.ts` ~l.430), the clipboard, duplicate, `pickStyle` and the AI summary (`summary.ts`, as a light `rp` flag like `sh`) all carry `repeat`.
- Caps: the number of copies counts toward `MAX_CANVAS_OBJECTS` on Expand.

### Slices
1. Types + sanitize + render + export (radial, grid, mirror). Add `bench/check-repeat.ts`. *(✅ 2026-10-15: `src/canvas/repeat.ts`, `sanitizeRepeat` in types.ts, copies in ObjectNode/export with ids stripped, load sanitize in `normalizeObjects`, carried by `shapeToPath`/`transformObject`; 34 checks in `check:ai`)*
2. Design panel group + Expand. *(✅ `src/ui/design/RepeatGroup.tsx` in the Arrange tab; "Expand Repeat" in the context menu; `expandRepeatSelection` is one undo step and respects `MAX_CANVAS_OBJECTS`; booleans refuse a live repeat; AI summary carries `rp`)*
3. Union-bounds selection, radius handle, AI `repeat` field on create/modify ops. *(✅ dashed outline around `repeatBounds` when selected; orbit-centre drag handle in `src/canvas/handles.tsx`; `repeat` on add/style validated server-side by `paintRepeat` in `server/tools.js`, and `repeat:null` clears it)*

Behaviour notes: clicking any copy selects the source (copies live inside its `data-oid` wrapper). Radial copies orbit a centre `radius` below the object, clockwise. Mirror is disabled in the panel for text and images, because Expand can't flip glyphs or pixels.

---

## Pick 2: Type on a Path

**Illustrator:** Type on a Path tool. Text follows any path; you can move its start point and flip it to the other side.

### Model
On `TextObj`:
```ts
onPath?: { pathId: string; offset: number /*0–1 start*/; side: "above" | "below" }
      | { arc: number /*-360..360 degrees, Canva-style curve*/ };
```
There are two flavours:
- **Arc (curve text):** no source path is needed. A circular `d` is built from the text box and `arc`. This is the 80% use case (seals, badges) and works without any path.
- **Attached:** follows a real path object by id, using the same id-reference contract as `clip.frameId` (go through an id helper; release it when the path is deleted, as `applyCombine` does for clip refs).

### Render
- `<textPath href="#…" startOffset>` in both `ObjectNode.tsx` and `export.ts`. Arc mode puts a generated `<path>` in `<defs>`.
- Spans: `styledRuns` already gives tspans, and they nest inside `<textPath>`.
- Wrapping is turned off on a path: `lines` collapse to one run.
- svg2pdf supports `textPath`. Check this in slice 1; if it falls short, vector PDF outlines the text (Pick 3).

### Interaction
- Design panel, text section: a "Curve" slider (arc), an "Attach to path" button (select text + path, as in NestClip's two-object flow), a "Flip" toggle, and a "Detach" button.
- Selection box: the bounds of the path plus the font size. Hit testing on the path stroke with font-size padding.
- Editing text works as it does today; the glyphs just follow the path.

### Slices
1. Arc mode end to end: render, export, panel slider, persist. Check svg2pdf. *(✅ `arcLayout`/`textPathD` in text.ts; `syncTextBox` sizes the arc box; the Curve slider keeps the box centred. svg2pdf has **no** textPath support, so vector PDF outlines text first; see Pick 3)*
2. Attach / detach to a path object, with id hygiene on delete/boolean/expand. *(✅ changed design: like Illustrator, attaching **absorbs** the path into `onPath.d` (`src/canvas/textPath.ts`), so there is no cross-object id to go stale. Shapes (an ellipse for circular text) convert on the fly. Release returns the path; Flip reverses it. Text clip frames follow the curve too: `clip.ts` puts the baseline beside the clipPath)*
3. Start-offset handle on canvas; AI `curve` field on text ops. *(✅ `TextPathStartHandle` + Start slider; `curve` on add/style, and `curve:0` straightens)*

---

## Pick 3: Create Outlines (Text → Paths)

**Illustrator:** Type › Create Outlines. This turns live text into compound paths you can edit node by node.

### Why it's worth it here
- It fills the dead end in `CanvasViewport.tsx:1043` ("text → path needs glyph outlines — roadmap").
- It unlocks booleans, node editing, eraser and Repeat Expand for text. That covers logo and wordmark work.
- **It fixes vector PDF text.** Vector PDF is opt-in today because the bundled webfonts can't be embedded. Outlining text at export time makes vector PDF pixel-exact, so it could become the default.

### Implementation
- New dependency: `opentype.js` (about 170 KB, lazy-loaded only on first use). Font source: the `.woff` files that `@fontsource/*` already ships (`inter-latin-400-normal.woff`, and so on). opentype.js parses WOFF but not WOFF2. Import them with Vite `?url` and fetch them on demand.
- `src/canvas/outline.ts`: `outlineText(o: TextObj): Promise<PathObj | null>`.
  - Reuse `textLineMetrics` for line baselines and `styledRuns` for per-span family, weight and size, plus `letterSpacing`, so the outline matches what's on screen exactly.
  - `font.getPath(text, x, baseline, size)` for each run, then join the commands into one absolute `d`. Spans with different fills become separate paths in one group.
  - Text on a path (Pick 2): place each glyph using `getPointAtLength` / the tangent along the path.
  - Result: a compound `PathObj` with no `nodes`. This matches the boolean-result invariant (`editablePathNodes` returns [] for curved compound `d`), so `scaleAbsPathD` handles resizing.
- Entry points: the context menu "Create Outlines" (Ctrl+Shift+O), the BREAK tool on text (replaces the current error), and an export option "Outline text" in vector PDF and SVG.
- Fallback: if a font fails to load, show a flash error and leave the text untouched. Never produce a lossy bbox trace.

### Slices
1. `outline.ts` for single-style, single-line text; context menu action. Add `bench/check-outline.ts` (compare the bbox against `measureTextBlock`). *(✅ opentype.js ^1.3.4 in a lazy chunk; fonts come from the latin + latin-ext .woff files via the `fontUrls.ts` glob; Create Outlines is in the context menu, on Ctrl+Shift+O, on BREAK over text, and in the Text panel)*
2. Multi-line, spans, tracking, all 8 families and their weights. *(✅ plus kerning and baked-in rotation; characters no font covers are reported and skipped, never drawn as .notdef boxes)*
3. Export-time outlining for vector PDF and SVG; consider making vector PDF the default. *(✅ vector PDF always outlines; SVG has an "Outline text" switch. Vector PDF stays opt-in because svg2pdf drops SVG filters, so drop shadows would vanish)*
4. Outlining text on a path (after Pick 2, slice 2). *(✅ glyphs are placed by tangent along a flattened baseline, for both arc and attached text)*

Result shape: **one path per letter, grouped**, as in Illustrator. Merged compound paths (one per fill; the first keeps the text id and repeat) are used for export, and when the text is a NestClip frame or has a repeat. Limitation: booleans still need one closed straight-edged ring, so outlined glyphs (curves, holes) can't be combined yet.

---

## Build order and cost estimate

| Order | Work | Rough size |
|---|---|---|
| 1 | Repeat, slices 1–2 | ~600 lines, no new deps |
| 2 | Type on Path, slice 1 (arc) | ~350 lines |
| 3 | Create Outlines, slices 1–2 | ~400 lines + `opentype.js` |
| 4 | Type on Path, slice 2 (attach) + Outlines slice 3 (PDF) | ~400 lines |
| 5 | AI hooks (repeat/curve fields), handles, polish | ~300 lines |

Repeat goes first because it uses only existing patterns and is the most visible. Arc text comes next. Outlines then makes both export cleanly.

## Verification
Each slice is verified with `npm run build` plus a new `bench/check-*.ts` wired into `check:ai`. No dev server or screenshot rig, per the project rule. The checks cover: sanitize round-trips, export SVG containing the expected clones / `textPath` / path `d`, persist reload, and the engine invariants in `check-engine.ts` staying green.

## Open questions
1. Repeat copies in the AI scene summary: send only a flag (cheap), or send the expanded bounds so the critic can see overlap?
2. Should vector PDF become the default once export-time outlining lands?
3. Arc text first and attach-to-path later (recommended), or both together?
