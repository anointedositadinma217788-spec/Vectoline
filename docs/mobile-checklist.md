# Mobile device checklist

Run this on real devices after any change to touch input, the phone shell, sheets, export or storage.
Use the https site (https://vectoline.vercel.app) for the full set. The share sheet, offline mode and
Home Screen install need https. `run.bat lan` over plain http covers everything else.

Record each run in the table at the bottom: device, browser, date, and anything that failed.

## Devices

| Device | Browser | Orientation |
|---|---|---|
| iPhone (iOS 17+) | Safari | portrait and landscape |
| iPhone | Home Screen app (Share, then Add to Home Screen) | portrait |
| Android phone | Chrome | portrait and landscape |
| iPad | Safari | both, with and without the side panel |
| Desktop | Chrome or Edge, window about 600px wide and full size | mouse only |

## 1. Open and lay out

- [ ] Home loads with no sideways scrolling. Template categories scroll in one row.
- [ ] Open a project. The phone layout shows: top bar, canvas, action row, and nav (Tools, Design, Colour, Jimoo, More).
- [ ] Nothing hides under the browser bar, the notch or the home indicator. Rotate and check again.
- [ ] Tapping a text field does not zoom the page.

## 2. Canvas touch

- [ ] Tools: pick Rect from the tool strip and drag to draw it.
- [ ] Drag the shape to move it. Drag a corner handle to resize. Switch to Rotate and drag to rotate.
- [ ] One finger on empty canvas pans. Two fingers pinch-zoom around the fingers.
- [ ] Put a second finger down mid-drag: the drag is undone and the pinch takes over.
- [ ] Long-press a shape: the menu opens, scrolls, and its rows are easy to hit.
- [ ] Double-tap empty canvas fits the page.
- [ ] Multi on, tap two shapes, then Group. Ungroup. Undo and Redo from the top bar.
- [ ] Area on, drag a box: it selects, then Area turns itself off.
- [ ] Beneath picks the object under a full-page background.
- [ ] Bezier: tap points, then Finish. Node tool: tap a node, Delete, then All nodes.
- [ ] Zoom pill: minus, plus, and tapping the percentage fits the page.

## 3. Text

- [ ] Text tool: tap the canvas, the keyboard opens, and the text stays visible above it.
- [ ] Type a few words, then Word and All select, and Done closes the editor.
- [ ] Double-tap an existing text to edit it.
- [ ] The font picker opens as a full sheet and its search does not zoom the page.

## 4. Panels

- [ ] Design opens as a half sheet. The canvas stays usable above it. Drag the grip up to full, down to close.
- [ ] Change the fill and size of a selected shape from Design. Rename it with the pencil button.
- [ ] Colour: tap swatches, use the custom colour picker, drag the opacity slider.
- [ ] Jimoo: send a short brief. Close the sheet mid-turn and reopen it: the reply is still there.
- [ ] In Jimoo, Return adds a new line and the Send button sends.
- [ ] Jimoo model picker opens fully visible.
- [ ] More, then Photos: search, and Add a photo. With a circle selected, Fill puts the photo inside it.
- [ ] Layer eye and lock icons are visible without hovering.

## 5. Save, export, back up

- [ ] Export PNG at 3X on a Story page. The dialog says it was reduced, and the file arrives.
- [ ] On iPhone the share sheet opens and Save Image puts the PNG in Photos.
- [ ] If the dialog shows Save / Share instead, tapping it opens the share sheet.
- [ ] Start an export and press Cancel: the dialog closes and no file arrives.
- [ ] Export PDF and SVG.
- [ ] File menu, then Save .vl file. The file can be saved to Files.
- [ ] More, then Back up all projects. On Home, Open file with that backup restores the projects.

## 5b. Rulers, guides, colour names

- [ ] Desktop: drag a guide from each ruler; move it; drop it back on the ruler to delete it; Ctrl+Z brings it back.
- [ ] Drag a shape near a guide with the Move tool: it snaps. Resize an edge onto a guide: it snaps.
- [ ] Hover a guide: green dots on aligned edges, amber "±N" on near misses. Design → Arrange → Snap all to guide.
- [ ] Drag a shape: distances to the nearest guide / page edge show. Hold Alt over another shape: the gap shows.
- [ ] Phone: More → Show rulers. Design → Arrange → Guides → Left / Centre / … adds guides without dragging.
- [ ] Touch: long-press a guide for its menu. Measure in the touch bar, then tap another shape: gaps show.
- [ ] Colour bar, Fill, Stroke and Brand fields: type "sage", "dusty rose", "dark teal", "terracota" (typo); pick from the list.
- [ ] Type a hex: it applies as before, and the closest name appears beside it.
- [ ] Phone Colour sheet: the name list stays visible above the keyboard.

## 5c. Feel (moving, resizing, motion)

- [ ] Settings → Advanced → Show performance meter on. Drag one shape, then 20: p95 under 17 ms, few long frames.
- [ ] Drag: the shape lifts with a soft shadow, handles step aside, snaps glide in, it settles when dropped.
- [ ] Snap lines don't flicker at the edge of their pull; on a phone a small tick when a snap engages.
- [ ] Ctrl/⌘ while dragging moves freely; Shift locks to one axis; Alt-drag leaves a copy behind; Alt-click selects beneath.
- [ ] Corners keep proportions; Shift frees them and notches catch the original ratio and a square.
- [ ] Rotate with the handle under the selection: dial, notches at 15°/45°, angle pill; Shift rotates freely.
- [ ] Text: side handles re-wrap the text live; corners scale the font.
- [ ] Undo/redo, align, paste, delete glide; Jimoo's new objects appear one after another.
- [ ] Settings → Appearance → Canvas motion: Playful adds a gentle tilt; Off removes all motion.
- [ ] Trackpad: two fingers pan, pinch zooms; mouse wheel zooms smoothly. Shift+2 zooms to the selection.
- [ ] Phone: flick the canvas — it glides to a stop; a touch catches it.

## 6. Install and offline (https only)

- [ ] Add to Home Screen. The app opens full screen with the Vectoline icon, and the top bar clears the status bar.
- [ ] Open the app once, turn on airplane mode, reopen: Home and the editor load. Jimoo and Photos say they are offline.

## 7. Desktop regression (mouse)

- [ ] Draw, move, resize, rotate, marquee, Shift-add, Alt-click beneath, node edit, bezier, eraser.
- [ ] Wheel zoom, Space-drag pan, right-click menu, double-click text edit.
- [ ] Side panel hide and show from the top bar. Export at 3X keeps full size.

## Runs

| Date | Device | Browser | Result | Notes |
|---|---|---|---|---|
| | | | | |
