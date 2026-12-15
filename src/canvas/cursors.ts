// Vectorline cursor set (user 2026-12-08: "each activity should have a unique
// cursor — dragging, NestClip, the node tool, Focus…"). Every activity on the
// canvas gets its own SVG cursor, colour-coded by family:
//   select / move / resize / rotate   cyan    (the selection colour)
//   draw tools                        amber
//   text                              indigo
//   node tool                         violet  (the node-handle colour), WHITE arrow
//   NestClip                          green   (red = can't clip here)
//   eraser / break                    red
//   images                            teal
//   Gimoo Focus                       violet ring + cyan iris
//   guides                            pink    (the ruler/guide colour)
// Glyphs are Lucide icon geometry (ISC, already the app's icon set) so a
// cursor matches its toolbar button. Each value is a complete CSS `cursor`
// (url + hotspot + native fallback). White halos keep them readable on any
// artwork. Built once at module load; resize cursors are cached per angle.

const W = 32; // cursor box (px); hotspots must stay inside 0..31

const SEL = "#0ea5e9";
const SEL_DARK = "#0369a1";
const DRAW = "#f59e0b";
const TEXT = "#4f46e5";
const NODE = "#7c3aed";
const CLIP = "#10b981";
const BAD = "#ef4444";
const IMAGE = "#14b8a6";
const FOCUS = "#d853b1";
const IRIS = "#1fe6f8";
const GUIDE = "#ff4f8b";
const SMART = "#f0388f";
const BLUR = "#9333ea";
const SHADOWC = "#475569";
const STOCK = "#0f766e";
const SLATE = "#64748b";
const INK = "#111111";

/** Lucide glyph markup (24-unit grid), copied from lucide-react's icon data */
export const GLYPH = {
  move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  magnet: '<path d="m12 15 4 4"/><path d="M2.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.029-6.029a1 1 0 1 1 3 3l-6.029 6.029a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l6.365-6.367A1 1 0 0 0 8.716 4.282z"/><path d="m5 8 4 4"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  square: '<rect width="18" height="18" x="3" y="3" rx="2"/>',
  circle: '<circle cx="12" cy="12" r="10"/>',
  slash: '<path d="M22 2 2 22"/>',
  hexagon: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  spiral: '<path d="M22 12a1 1 0 0 1-10 0 1 1 0 0 0-10 0"/><path d="M7 20.7a1 1 0 1 1 5-8.7 1 1 0 1 0 5-8.6"/><path d="M7 3.3a1 1 0 1 1 5 8.6 1 1 0 1 0 5 8.6"/><circle cx="12" cy="12" r="10"/>',
  type: '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  waypoints: '<path d="m10.586 5.414-5.172 5.172"/><path d="m18.586 13.414-5.172 5.172"/><path d="M6 12h12"/><circle cx="12" cy="20" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="20" cy="12" r="2"/><circle cx="4" cy="12" r="2"/>',
  pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  penTool: '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"/><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"/><path d="m2.3 2.3 7.286 7.286"/><circle cx="11" cy="11" r="2"/>',
  eraser: '<path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"/><path d="m5.082 11.09 8.828 8.828"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  zoomIn: '<circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="11" x2="11" y1="8" y2="14"/><line x1="8" x2="14" y1="11" y2="11"/>',
  zoomOut: '<circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="8" x2="14" y1="11" y2="11"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  handGrab: '<path d="M18 11.5V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1.4"/><path d="M14 10V8a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 9.9V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v5"/><path d="M6 14a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4 0"/>',
  pipette: '<path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/><path d="m2 22 .414-.414"/>',
  scanEye: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0"/>',
  // Vectorline-own glyphs (same 24-unit grid)
  clipInto: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8l7 7"/><path d="M15 9v6H9"/>',
  noEntry: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  nodePoint: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="#fff"/>',
  handle: '<path d="M4 20 14 10"/><circle cx="17" cy="7" r="4" fill="#fff"/>',
  bend: '<path d="M3 19C7 3 17 3 21 19"/><circle cx="12" cy="7" r="2.6" fill="#fff"/>',
  ring: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="#fff"/>',
  blurDrop: '<path d="M12 3.5c2.6 3.4 5.5 6.4 5.5 9.3a5.5 5.5 0 1 1-11 0C6.5 9.9 9.4 6.9 12 3.5z"/><path d="M12 7.6c1.6 2 3 3.8 3 5.3a3 3 0 1 1-6 0c0-1.5 1.4-3.3 3-5.3z" opacity=".55"/>',
  shadowLayers: '<rect x="9.5" y="9.5" width="10.5" height="10.5" rx="2.5" opacity=".5"/><rect x="4" y="4" width="10.5" height="10.5" rx="2.5"/>',
};

const enc = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const doc = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
/** finished CSS cursor value */
export const cur = (body: string, x: number, y: number, fallback: string) =>
  `${enc(doc(body))} ${Math.round(x)} ${Math.round(y)}, ${fallback}`;

/** a 24-grid glyph drawn at `size` px with its top-left at (x, y) */
const glyph = (g: string, x: number, y: number, size: number, stroke: string, width: number, extra = "") =>
  `<g transform="translate(${x} ${y}) scale(${size / 24})" stroke="${stroke}" stroke-width="${(width * 24) / size}"${extra}>${g}</g>`;
/** glyph with a white halo underneath (readable on dark and light art) */
const halo = (g: string, x: number, y: number, size: number, color: string, w = 1.7) =>
  glyph(g, x, y, size, "#fff", w + 2.6) + glyph(g, x, y, size, color, w);

/** the classic pointer; `hollow` = the node tool's white arrow */
const ARROW_D = "M4 2.5V22l5-4.6 3.4 7.6 3.2-1.5-3.3-7.4h6.6Z";
const arrow = (hollow = false, edge = INK) =>
  hollow
    ? `<path d="${ARROW_D}" fill="#fff" stroke="#fff" stroke-width="3.4"/><path d="${ARROW_D}" fill="#fff" stroke="${edge}" stroke-width="1.6"/>`
    : `<path d="${ARROW_D}" fill="${INK}" stroke="#fff" stroke-width="1.6"/>`;
/** coloured round badge (bottom-right) holding a white glyph */
const badge = (color: string, g: string) =>
  `<circle cx="23.5" cy="23.5" r="7.6" fill="${color}" stroke="#fff" stroke-width="1.6"/>` +
  glyph(g, 18.5, 18.5, 10, "#fff", 1.25);
/** precision crosshair centred on (10,10) with a tinted centre */
const cross = (color: string) => {
  const d = "M10 1.5v5.5M10 13v5.5M1.5 10h5.5M13 10h5.5";
  return `<path d="${d}" stroke="#fff" stroke-width="3.6"/><path d="${d}" stroke="${INK}" stroke-width="1.5"/><circle cx="10" cy="10" r="1.7" fill="${color}" stroke="#fff" stroke-width="1"/>`;
};
const pointer = (color: string, g: string, hollow = false, edge = INK) => cur(arrow(hollow, edge) + badge(color, g), 4, 3, "default");
const drawCross = (color: string, g: string) => cur(cross(color) + badge(color, g), 10, 10, "crosshair");

// ---- select family ---------------------------------------------------------
export const CURSOR = {
  /** Move tool over empty canvas */
  select: cur(arrow(), 4, 3, "default"),
  /** Smart Layout (snapping) and Layout Blueprint tools */
  smart: pointer(SMART, GLYPH.magnet),
  layout: pointer(SLATE, GLYPH.grid),
  /** over an object you can pick up */
  moveObject: pointer(SEL, GLYPH.move),
  /** Alt held over an object: Alt-drag duplicates */
  duplicate: pointer(CLIP, GLYPH.plus),
  /** locked object: can't be picked on canvas */
  locked: pointer(SLATE, GLYPH.lock),
  /** objects being dragged */
  dragging: cur(halo(GLYPH.move, 2, 2, 28, SEL_DARK, 2), 16, 16, "move"),
  /** the rotation pivot / move grip */
  pivot: cur(halo(GLYPH.ring, 4, 4, 24, SEL_DARK, 1.8), 16, 16, "move"),
  /** live-repeat radius / type-on-path start handles */
  adjust: pointer(SEL, GLYPH.ring),
  rotate: cur(
    halo('<path d="M20 12a8 8 0 1 1-8-8c2.2 0 4.3.9 5.9 2.4L20 8.5"/><path d="M20 3.5v5h-5"/>', 4, 4, 24, SEL_DARK, 2),
    16, 16, "grab",
  ),
  // ---- hand (Space / middle-drag) ------------------------------------------
  pan: cur(halo(GLYPH.hand, 3, 3, 26, INK, 1.6), 16, 16, "grab"),
  panning: cur(halo(GLYPH.handGrab, 3, 3, 26, INK, 1.6), 16, 16, "grabbing"),
  // ---- zoom ----------------------------------------------------------------
  zoomIn: cur(halo(GLYPH.zoomIn, 3, 3, 26, INK, 1.8) + `<circle cx="12.5" cy="12.5" r="6" fill="${SEL}" fill-opacity=".18"/>`, 12, 12, "zoom-in"),
  zoomOut: cur(halo(GLYPH.zoomOut, 3, 3, 26, INK, 1.8) + `<circle cx="12.5" cy="12.5" r="6" fill="${BAD}" fill-opacity=".15"/>`, 12, 12, "zoom-out"),
  // ---- draw family ---------------------------------------------------------
  rect: drawCross(DRAW, GLYPH.square),
  ellipse: drawCross(DRAW, GLYPH.circle),
  line: drawCross(DRAW, GLYPH.slash),
  polygon: drawCross(DRAW, GLYPH.hexagon),
  star: drawCross(DRAW, GLYPH.star),
  spiral: drawCross(DRAW, GLYPH.spiral),
  image: drawCross(IMAGE, GLYPH.image),
  /** freehand: pencil, tip = hotspot */
  pen: cur(halo(GLYPH.pencil, 1, 3, 26, "#b45309", 1.8), 2, 28, "crosshair"),
  /** bezier: pen nib, tip = hotspot */
  bezier: cur(halo(GLYPH.penTool, 1, 1, 26, NODE, 1.8), 3, 3, "crosshair"),
  /** text: an I-beam with an indigo T */
  text: cur(
    '<path d="M7 3h3m3 0h-3m0 0v18m-3 0h3m3 0h-3" stroke="#fff" stroke-width="3.6"/><path d="M7 3h3m3 0h-3m0 0v18m-3 0h3m3 0h-3" stroke="#111" stroke-width="1.5"/>' +
      badge(TEXT, GLYPH.type),
    10, 12, "text",
  ),
  // ---- node tool (white arrow, violet) -------------------------------------
  node: cur(arrow(true, NODE), 4, 3, "default"),
  /** over a path: click to edit its nodes (Shift adds) */
  nodeObject: pointer(NODE, GLYPH.waypoints, true, NODE),
  /** over a node: drag it, double-click changes its type */
  nodePoint: pointer(NODE, GLYPH.nodePoint, true, NODE),
  /** over a curve handle */
  nodeHandle: pointer(NODE, GLYPH.handle, true, NODE),
  /** over a segment: drag to bend, double-click adds a node */
  nodeSegment: pointer(NODE, GLYPH.bend, true, NODE),
  /** dragging nodes / handles */
  nodeDragging: cur(halo(GLYPH.move, 2, 2, 28, NODE, 2) + `<rect x="13" y="13" width="6" height="6" rx="1" fill="#fff" stroke="${NODE}" stroke-width="1.6"/>`, 16, 16, "move"),
  /** bending a segment */
  bending: cur(halo(GLYPH.bend, 3, 3, 26, NODE, 2), 16, 10, "grabbing"),
  // ---- paint / modify ------------------------------------------------------
  eyedropper: cur(halo(GLYPH.pipette, 1, 5, 26, INK, 1.7), 2, 29, "crosshair"),
  eraser: cur(halo(GLYPH.eraser, 3, 3, 26, BAD, 1.8), 6, 18, "crosshair"),
  breakApart: cur(halo(GLYPH.scissors, 3, 3, 26, BAD, 1.8), 16, 16, "crosshair"),
  // ---- Effects ---------------------------------------------------------------
  blur: pointer(BLUR, GLYPH.blurDrop),
  shadowTool: pointer(SHADOWC, GLYPH.shadowLayers),
  /** Stock photos is a panel action, never the active canvas tool; it still
   *  gets its own cursor value so every rail entry stays distinct. */
  photos: pointer(STOCK, GLYPH.image),
  // ---- NestClip ------------------------------------------------------------
  /** choosing a frame: over empty canvas */
  clipPick: drawCross(CLIP, GLYPH.clipInto),
  /** over a frame that can take the content */
  clipInto: pointer(CLIP, GLYPH.clipInto),
  /** over something that can't */
  clipNo: pointer(BAD, GLYPH.noEntry),
  // ---- Gimoo Focus ---------------------------------------------------------
  focus: cur(halo(GLYPH.scanEye, 3, 3, 26, FOCUS, 1.9) + `<circle cx="16" cy="16" r="2.6" fill="${IRIS}" stroke="${FOCUS}" stroke-width="1.2"/>`, 16, 16, "pointer"),
  /** over an object: the eye locks on (filled iris) */
  focusOn: cur(
    halo(GLYPH.scanEye, 3, 3, 26, FOCUS, 2.2) + `<circle cx="16" cy="16" r="4" fill="${IRIS}" stroke="${FOCUS}" stroke-width="1.6"/><circle cx="16" cy="16" r="1.4" fill="${INK}"/>`,
    16, 16, "pointer",
  ),
} as const;

export type CursorName = keyof typeof CURSOR;

// ---- resize: a double-headed arrow at the handle's true screen angle ---------
const resizeCache = new Map<string, string>();
/** Two-headed resize arrow pointing along `angle` degrees (0 = east, 90 =
 *  south), so a rotated frame's handles point the right way. Snapped to 15°. */
export function resizeCursor(angle: number, color = SEL_DARK): string {
  const a = ((Math.round(angle / 15) * 15) % 180 + 180) % 180;
  const key = `${a}|${color}`;
  const hit = resizeCache.get(key);
  if (hit) return hit;
  const shaft = "M6 16h20M10 11.5 5.5 16 10 20.5M22 11.5 26.5 16 22 20.5";
  const body =
    `<g transform="rotate(${a} 16 16)"><path d="${shaft}" stroke="#fff" stroke-width="4.6"/><path d="${shaft}" stroke="${INK}" stroke-width="1.8"/></g>` +
    `<circle cx="16" cy="16" r="2.4" fill="${color}" stroke="#fff" stroke-width="1.2"/>`;
  const native = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][Math.round(a / 45) % 4];
  const out = cur(body, 16, 16, native);
  resizeCache.set(key, out);
  return out;
}

/** guides: a pink two-headed arrow across the guide */
export const guideCursor = (axis: "x" | "y") => resizeCursor(axis === "x" ? 0 : 90, GUIDE);

/** the cursor a canvas tool shows over empty canvas */
export function toolCursor(tool: string, opts: { alt?: boolean } = {}): string {
  switch (tool) {
    case "move": return CURSOR.select;
    case "smart": return CURSOR.smart;
    case "layout": return CURSOR.layout;
    case "zoom": return opts.alt ? CURSOR.zoomOut : CURSOR.zoomIn;
    case "rect": return CURSOR.rect;
    case "ellipse": return CURSOR.ellipse;
    case "line": return CURSOR.line;
    case "polygon": return CURSOR.polygon;
    case "star": return CURSOR.star;
    case "spiral": return CURSOR.spiral;
    case "text": return CURSOR.text;
    case "pen": return CURSOR.pen;
    case "bezier": return CURSOR.bezier;
    case "node": return CURSOR.node;
    case "eye": return CURSOR.eyedropper;
    case "eraser": return CURSOR.eraser;
    case "break": return CURSOR.breakApart;
    case "image": return CURSOR.image;
    case "focus": return CURSOR.focus;
    case "blur": return CURSOR.blur;
    case "shadow": return CURSOR.shadowTool;
    case "photos": return CURSOR.photos;
    default: return CURSOR.select;
  }
}

/** the cursor a tool shows over an OBJECT (unlocked / locked) */
export function objectCursor(tool: string, opts: { alt?: boolean; locked?: boolean } = {}): string {
  const select = tool === "move" || tool === "smart" || tool === "layout";
  if (opts.locked) return select ? CURSOR.locked : toolCursor(tool, opts);
  if (select) return opts.alt ? CURSOR.duplicate : CURSOR.moveObject;
  if (tool === "node") return CURSOR.nodeObject;
  if (tool === "focus") return CURSOR.focusOn;
  return toolCursor(tool, opts);
}
