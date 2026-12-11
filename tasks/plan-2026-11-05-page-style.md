# Plan: page background + border, and full-containment drag select (2026-11-05)

The ask (user, 2026-11-05):
1. "Style the white canvas color and stroke, but not change the position, just like Canva": click the page
   background, click a colour. No box to draw, size and send backwards; the page can't be moved or scaled.
2. Drag-select: an object is selected only when the box contains ALL of it (today any overlap selects).

Execute immediately (user said so).

## Feature 1: the page is selectable and paintable

**Model** (`src/store/doc.ts`): `Page` gains optional `fill` (hex), `stroke` (hex) and `strokeWidth` (0–200).
Unset = today's look (white, no border), so old documents, templates and `.vl` files are unchanged.
- [x] P1 Types + load sanitizer (`loadPage`) + persist validator (`persist.ts`) accept them; bad values drop
      to unset, never reject the document.
- [x] P2 Store: `pageSelected` flag. Set by a click on empty page area; cleared by selecting any object,
      a click outside the page, Esc, a document switch. Page edits ride the page undo history.
- [x] P3 `applyColor` / `clearOutline`: with the page selected (nothing else), the colour goes to the page
      (Fill → background, Stroke → border; a border with width 0 gets 2 px). One undo step per pick, like
      objects (ColorBar checkpoints once per gesture).

**Canvas** (`CanvasViewport.tsx`):
- [x] P4 The page rect draws `page.fill`; the border draws inside the page edge (`page.stroke`,
      `page.strokeWidth`), so exports clip nothing.
- [x] P5 Click (mouse) / tap (touch) on empty page → page selected; outside the page → cleared. Page selected
      shows a cyan outline and a small "Page" tag. No handles: it can't move or scale.

**Panels**:
- [x] P6 ColorBar shows and edits the page's colours while it is selected.
- [x] P7 Design panel: a "Page" group (background, border colour, border width) when the page is selected;
      the empty-selection hint says "click the page to colour its background".

**Everything that draws or reads the page** (white today):
- [x] P8 SVG export (`objectsToSVG` page rect + border), raster export, PDF (through the SVG), eyedropper,
      AI canvas preview, Home thumbnails; `transparent` exports still omit the background.
- [x] P9 AI contrast logic (`scene.ts`, `critic.ts`): the default backdrop is the page colour, not white.

## Feature 2: drag select = full containment

- [x] M1 `pickInMarquee` selects an object only when its world box lies entirely inside the drag box
      (live preview uses the same function, so the highlight matches). Groups: a group counts only when ALL
      its visible members are inside (one member inside no longer pulls in a group that sticks out).

## Verify + ship
- [x] V1 Checks: `bench/check-page-style.ts` (store routing, undo, load/sanitize, export markup, containment
      rule) wired into `check:ai`; `npx tsc -b`, `npm test`, `npm run check:ai`, `npx vite build`.
- [x] V2 Port to `../vecoline vercel_exp`, build + test there; deployed 2026-11-05 at the user's request.
