# Jimoo AI — Design Constraints & Capability Notes

> Source note (from Jimoo): "As an AI, I don't 'struggle' with tools in the human sense, but my design process is constrained to vector operations — I cannot perform complex raster effects like drop shadows, blurs, or intricate photo manipulation. Integrating features like live data-driven charts or advanced path manipulation (like boolean union/intersection) would significantly enhance the precision and complexity of the flyers I produce."

## What Jimoo can do today (verified in `server/tools.js` + `src/ai/actions.ts`)

- Vector primitives: `rect`, `ellipse`, `line`, `polygon`, `star`, `text`
- Composites: `band`, `well`, `rule`, `headline` (auto-stacked text), `stack` (measured row/column)
- Edits: `move`, `style`, `transform`, `arrange`, `align`, `distribute`
- Structure: `group` / `ungroup` (flat merge), `select`, `duplicate`, `delete`
- Page: `setPage` / `newProject` presets (a3–logo, social sizes)
- Style channels: hex / `transparent` / gradient fills, stroke, opacity, fonts (8 families)

## What Jimoo cannot do (no op exists)

- Raster effects: drop shadows, blurs, glows, texture filters
- Photo manipulation: cutouts, retouch, smart fill, background remove
- Advanced paths: boolean union / intersection / subtract / exclude, node-level path editing via AI
- Data-driven graphics: live charts, tables bound to data, auto-layout reflow
- Coordinate model: page-centered (`x=-w/2..w/2`), top-left boxes — the model must compute positions manually, aided by `safe` / `free` rects + `blueprint` columns

## Requested enhancements (from the note)

1. Raster-lite effects (shadow/blur) as non-destructive style props
2. Live data-driven charts (bar/line/pie from pasted data)
3. Boolean path ops (union/intersection/subtract) for precise logo/mark work

## Shipped (tool upgrade)

- Boolean combine: `{op:"boolean", mode:"union"|"subtract"|"intersect"|"exclude", refs}` (AI + right-click Combine menu + `combineSelection`). Straight-edge shapes and rotated frames supported; bezier-curve paths, text/image/line excluded; holes dropped in v1 (`src/canvas/boolean.ts`, `polygon-clipping` dep).
- Static vector charts: `{op:"chart", chartType:"bar"|"pie"|"line", x,y,w,h, data[2–12], labels?}` expands to grouped editable bars/wedges/dots + labels (no live binding); manual insert in DESIGN → Arrange → Chart (`src/ui/design/ChartInsert.tsx`).
- Drop shadow: non-destructive `shadow{color,dx,dy,blur}` on every object kind — `add`/`style`/`stack` ops (`shadow:null` clears), DESIGN → Paint → Shadow toggle + sliders, SVG `feDropShadow` in viewport + SVG/PNG/PDF export (`src/canvas/paint.ts`, `ShadowGroup.tsx`).
- Still out of scope: blur-all/retouch/photo cutout, boolean holes + curve-exact paths, live data-bound charts.

## Reply style rule

Per `server/design-system.js` response contract: never expose these internals
(coordinates, grouping mechanics, reflow, undo history) in user-facing replies.
Say what was built in plain words; undo guidance lives in the app chrome.

## Jimoo 2.0 (plan: `tasks/plan-jimoo-2.md`)

- **Compose op**: new designs are `setPage` + one `{op:"compose", layout, palette, type, title, accent?, kicker?, subtitle?, body?, items?, cta?, contact?, badge?, footer?, art?, mark?, initials?}`. `src/layout/compose.ts` computes all geometry/type/contrast and groups each section; names come from `src/layout/tokens.ts` (18 contrast-checked palettes, 8 type pairings, 8 layouts). Re-sending compose replaces the previous composition. Raw ops remain for edits.
- **Scene graph v2** (`src/ai/scene.ts`): per-object `role` + `g` (group), `groups` (collapsed when the canvas exceeds the wire cap), 3×3 `regions`, `hier`; refs accept `"g:<groupId>"`. Default-valued fields are omitted on the wire.
- **Vision**: previews carry numbered `#i` tags (set-of-marks). Populated canvases send an optional preview every round (kept for Gemini, stripped for Groq/OpenAI) plus a selection close-up.
- **Critic** (`src/ai/critic.ts`): deterministic score + local auto-fix; round 2 (vision fix pass) runs only when the critic finds content problems.
- **Quota**: Gemini models pooled per daily quota (`GEMINI_MODEL_POOL`); usage meter in the provider switch (observed estimate only).
- **Offline brain** (`server/offline.js`): brief → compose, so no-key / quota-out still builds an on-brief design.
- **Variations**: compose replies show 3 locally compiled alternatives (zero provider calls), one undo per switch.
- **Measured** with `npm run bench` / `bench:judge` (see `bench/`).
