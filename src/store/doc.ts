import type { PrintSize } from "../canvas/printSize";
import { create } from "zustand";
import type { VecObject, TextObj } from "../canvas/types";
import { uid, isClosedPath } from "../canvas/types";
import {
  MAX_CLIP_DEPTH,
  nestManyError,
  centerInFramePatch,
  clipChainHas,
  clipDepth,
  clipFollowDeltas,
  clipFollowSet,
  clipRefOf,
  fitInFramePatch,
  isClipFrame,
  visibleBBox,
  worldBBox,
  type FitMode,
} from "../canvas/clip";
import { DEFAULT_FONT, isFontKey, nearestWeight, syncTextBox } from "../canvas/text";
import { groupIdOf } from "../groups/groups";
import { snapshot, prepareInsert, type Clip } from "../canvas/clipboard";
import { sanitizeBlur, sanitizeShadow, sanitizeOverlay, sanitizeRepeat, cleanCurve, cleanTextAlign, sanitizeOnPath, cleanLineHeight } from "../canvas/types";
import { expandRepeat } from "../canvas/repeat";
import { applyCombine, combineObjects } from "../canvas/boolean";
import { defaultLayoutBlueprint, normalizeLayoutBlueprint, type LayoutBlueprint } from "../layout/blueprint";
import { DEFAULT_SMART_SOURCES, type SmartSources } from "../canvas/smart";
import { MAX_GUIDES, sanitizeGuides, type Guide, type GuideAxis } from "../canvas/rulers";
import { isHex as isPickHex, normHex as normPickHex, objectPaintHex, transferStyle } from "../canvas/eyedropper";
import { cleanPagePaint, hex6, MAX_PAGE_BORDER, PAGE_FILL } from "../canvas/pagePaint";

export type ToolId =
  | "move" | "zoom" | "pen" | "bezier" | "line" | "rect" | "ellipse"
  | "polygon" | "star" | "spiral" | "text" | "image" | "layout" | "smart"
  | "break" | "node" | "eraser" | "eye" | "focus" | "blur" | "shadow";

/** Most objects Gimoo can be pinned to at once (Focus tool). */
export const MAX_AI_FOCUS = 8;

export interface Camera { x: number; y: number; zoom: number }

export interface Page {
  w: number; h: number; name: string; presetId: string;
  /** physical size for print (canvas/printSize.ts); unset = px / 96 in */
  print?: PrintSize;
  /** ruler guides (world units, like object x/y); part of the page, so they
   *  ride its undo history and every save path (rulers.ts sanitizes them) */
  guides?: Guide[];
  /** guides can't be moved or deleted on canvas while locked */
  guidesLocked?: boolean;
  /** page background (#rrggbb; unset = white) — canvas/pagePaint.ts */
  fill?: string;
  /** page border colour + width (drawn inside the edge, above the objects) */
  stroke?: string;
  strokeWidth?: number;
}

export interface ToolOpts {
  rectRx: number;
  polySides: number;
  starPoints: number;
  spiralTurns: number;
  textSize: number;
  eraserSize: number;
  /** Effects tools: the radius / shadow a click applies (and the options-bar defaults) */
  blurRadius: number;
  shadowDx: number;
  shadowDy: number;
  shadowBlur: number;
  shadowOpacity: number; // 0–100
}

export type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom";

// 64 covers the 60-op agent budget plus margin, so the pre-project snapshot
// survives to squash time and one Ctrl+Z still removes the whole project.
export const HISTORY_LIMIT = 64;
export const MAX_CANVAS_OBJECTS = 2000;

/** A page as loaded from storage: guides sanitized, empty lists dropped. */
function withCleanGuides(page: Page): Page {
  const guides = sanitizeGuides(page.guides);
  const { guides: _g, guidesLocked, fill: _f, stroke: _s, strokeWidth: _w, ...rest } = page;
  void _g; void _f; void _s; void _w;
  return {
    ...rest,
    ...cleanPagePaint(page),
    ...(guides.length ? { guides } : {}),
    ...(guidesLocked ? { guidesLocked: true } : {}),
  };
}

/** One undo step that changes only the page (guides): objects ride along by
 *  reference, so undo/redo restore page and objects together as always. */
function pageStep(set: (fn: (s: DocState) => Partial<DocState>) => void, page: Page) {
  set((s) => ({
    page,
    past: [...s.past, s.objects].slice(-HISTORY_LIMIT),
    pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
    future: [],
    futurePage: [],
    dirty: true,
  }));
}
/** Show a status line for ms, then clear it — only if it is still this
 *  message (an unconditional clear erased newer AI/autosave errors early). */
export function flashStatus(m: string, ms = 3000) {
  useDoc.setState({ jimooError: m });
  setTimeout(() => {
    if (useDoc.getState().jimooError === m) useDoc.setState({ jimooError: "" });
  }, ms);
}
/** For async inserts (decoded image, parsed SVG): wait until no pointer
 *  gesture is live, then true when the same document is still open. An
 *  insert mid-drag got no undo step and Esc's rollback deleted it; one that
 *  finished after Home → another project landed in that project. */
export async function landsIn(docGen: number): Promise<boolean> {
  if (useDoc.getState().gestureActive) {
    await new Promise<void>((resolve) => {
      const un = useDoc.subscribe((s) => {
        if (!s.gestureActive) { un(); resolve(); }
      });
    });
  }
  return useDoc.getState().docGen === docGen;
}

let objectLimitErrorTimer: ReturnType<typeof setTimeout> | undefined;

function flashObjectLimitError() {
  useDoc.setState({ jimooError: `canvas is full (${MAX_CANVAS_OBJECTS} objects max)` });
  if (objectLimitErrorTimer) clearTimeout(objectLimitErrorTimer);
  objectLimitErrorTimer = setTimeout(() => {
    if (useDoc.getState().jimooError === `canvas is full (${MAX_CANVAS_OBJECTS} objects max)`) {
      useDoc.setState({ jimooError: "" });
    }
  }, 3000);
}

let clipErrorTimer: ReturnType<typeof setTimeout> | undefined;
/** Visible rejection for invalid nests — validation never crashes silently. */
function flashClipError(msg: string) {
  useDoc.setState({ jimooError: `nestclip: ${msg}` });
  if (clipErrorTimer) clearTimeout(clipErrorTimer);
  clipErrorTimer = setTimeout(() => {
    if (useDoc.getState().jimooError === `nestclip: ${msg}`) {
      useDoc.setState({ jimooError: "" });
    }
  }, 3000);
}

let clipNoteTimer: ReturnType<typeof setTimeout> | undefined;
/** Informational nest hint on the same flash channel (auto-clears, no-op
 *  timers resolved via globalThis so the store stays testable headless). */
function flashClipNote(msg: string) {
  const full = `nestclip: ${msg}`;
  useDoc.setState({ jimooError: full });
  if (clipNoteTimer) clearTimeout(clipNoteTimer);
  clipNoteTimer = setTimeout(() => {
    if (useDoc.getState().jimooError === full) {
      useDoc.setState({ jimooError: "" });
    }
  }, 3000);
}

let orderNoteTimer: ReturnType<typeof setTimeout> | undefined;
/** Visible reorder no-op reasons on the shared flash channel. Silent no-ops
 *  are the #1 "reorder is broken" report: say why nothing moved. Timers via
 *  globalThis (never bare `window`) so the store stays testable headless. */
function flashOrderNote(msg: string) {
  const full = `order: ${msg}`;
  useDoc.setState({ jimooError: full });
  if (orderNoteTimer) clearTimeout(orderNoteTimer);
  orderNoteTimer = setTimeout(() => {
    if (useDoc.getState().jimooError === full) {
      useDoc.setState({ jimooError: "" });
    }
  }, 3000);
}

interface DocState {
  tool: ToolId;
  camera: Camera;
  cursor: { x: number; y: number };
  objects: VecObject[];
  layoutBlueprint: LayoutBlueprint;
  selection: string[];
  past: VecObject[][];
  future: VecObject[][];
  pastPage: Page[];
  futurePage: Page[];
  // color bar state
  colorTarget: "fill" | "stroke";
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  // font used for newly placed text (font key from FONTS registry)
  textFont: string;
  setTextFont: (f: string) => void;
  recents: string[];
  jimooPalette: string[];
  jimooError: string;
  setJimooError: (m: string) => void;
  // document generation: bumps on every newDoc/loadDoc/applyTemplate so the
  // AI panel can fork to a fresh blank-slate context (new session + thread).
  docGen: number;
  // page (white design canvas)
  page: Page;
  setPage: (p: Partial<Page>) => void;
  /** Canva-style: a click on empty page area selects the page itself. Then
   *  colour picks paint its background (fill) / border (stroke); it has no
   *  handles, so it never moves or scales. Off as soon as anything else is
   *  selected or the document changes. */
  pageSelected: boolean;
  setPageSelected: (v: boolean) => void;
  /** Design panel page fields. Live apply like applyColor: callers
   *  checkpoint() once per gesture. stroke "none" removes the border. */
  setPagePaint: (p: { fill?: string; stroke?: string; strokeWidth?: number }) => void;
  // ---- ruler guides (one page-history step per change; drags commit once)
  addGuide: (axis: GuideAxis, pos: number) => string | null;
  moveGuide: (id: string, pos: number) => void;
  removeGuide: (id: string) => void;
  clearGuides: () => void;
  setGuidesLocked: (v: boolean) => void;
  /** a guide being dragged (new from a ruler: id null) — drawn, not yet saved */
  guideDraft: { id: string | null; axis: GuideAxis; pos: number } | null;
  setGuideDraft: (d: { id: string | null; axis: GuideAxis; pos: number } | null) => void;
  /** the guide whose alignment report is shown (hovered / last touched) */
  activeGuide: string | null;
  setActiveGuide: (id: string | null) => void;
  /** touch "Measure": the next tapped object shows its gaps to the selection */
  measureMode: boolean;
  setMeasureMode: (v: boolean) => void;
  /** Focus tool: objects Gimoo's next commands are aimed at (not saved;
   *  cleared on a new/opened project). Order = the order they were picked. */
  aiFocus: string[];
  setAiFocus: (ids: string[]) => void;
  /** add / remove one object (Shift+click with the Focus tool) */
  toggleAiFocus: (id: string) => void;
  measureTarget: string | null;
  setMeasureTarget: (id: string | null) => void;
  newDoc: () => void;
  applyTemplate: (page: Page, objects: VecObject[]) => void;
  /** Agent project commit: append (or replace-all when fresh) objects plus
   *  an optional page swap in exactly ONE history step. Selection = new ids. */
  commitProject: (page: Page | null, objects: VecObject[], fresh: boolean) => void;
  /** Live replace of every object with NO history entry: a later version
   *  inside an AI turn whose first write already took the undo step. */
  setObjectsLive: (objects: VecObject[]) => void;
  loadDoc: (page: Page, objects: VecObject[], layoutBlueprint?: LayoutBlueprint) => void;
  setLayoutBlueprint: (patch: Partial<LayoutBlueprint>) => void;
  dirty: boolean;
  setDirty: (v: boolean) => void;
  markClean: () => void;
  // per-tool creation options
  toolOpts: ToolOpts;
  setToolOpt: (k: keyof ToolOpts, v: number) => void;
  // arrange actions push their own history, and only when something changed
  alignSelection: (mode: AlignMode) => void;
  /** Move the selection (as one block) so its box sits in the middle of the
   *  page (Corel's P). Clipped contents ride along. One undo step; false =
   *  nothing to move. */
  centerSelectionOnPage: () => boolean;
  distributeSelection: (axis: "x" | "y") => void;
  // rail flyout memory: group id -> last used tool
  railMemory: Record<string, ToolId>;
  rememberTool: (group: string, t: ToolId) => void;

  setTool: (t: ToolId) => void;
  setCamera: (c: Partial<Camera>) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAt: (sx: number, sy: number, factor: number) => void;
  resetCamera: () => void;
  setCursor: (x: number, y: number) => void;

  addObject: (o: VecObject) => boolean;
  /** Batch insert: one history step (or none with history:false, when the
   *  caller already checkpointed), selection untouched unless select:true.
   *  Returns the objects as added (ids regenerated on collision). */
  addObjects: (objs: VecObject[], opts?: { history?: boolean; select?: boolean }) => VecObject[];
  updateObject: (id: string, patch: Partial<VecObject>) => void;
  updateObjects: (updates: { id: string; patch: Partial<VecObject> }[]) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  /** Alt-drag: copy the editable selection in place, select the copies; no
   *  history (the drag that follows records ONE step from before the copy) */
  duplicateInPlace: () => string[];
  /** touch stand-ins for modifier keys: lock the move axis (Shift) / free a corner resize (Shift) */
  lockAxis: boolean;
  setLockAxis: (v: boolean) => void;
  freeResize: boolean;
  setFreeResize: (v: boolean) => void;
  /** in-memory clipboard (not persisted): the user's copy, and Jimoo's own
   *  separate one — the AI never reads/overwrites the user's clipboard */
  clipboard: Clip | null;
  aiClipboard: Clip | null;
  /** repeated pastes of the same copy cascade by 16px each */
  pasteCount: number;
  /** copy the editable selection (+ contents clipped into copied frames); returns count, no history */
  copySelection: () => number;
  /** copy + delete exactly the copied objects in ONE history step; returns count */
  cutSelection: () => number;
  /** paste a clip (default: the user clipboard) as one history step; returns count pasted */
  pasteClipboard: (clip?: Clip | null, place?: { dx?: number; dy?: number; x?: number; y?: number }) => number;
  // context-menu actions (each owns its own history step, pushed only when
  // the order actually changed — a no-op push makes the next Ctrl+Z look dead)
  bringToFront: () => void;
  sendToBack: () => void;
  /** one-step reorder: move the selection block a single slot toward the
   *  front (higher index) / back, preserving internal order */
  bringForward: () => void;
  sendBackward: () => void;
  selectAll: () => void;
  setSelection: (ids: string[]) => void;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  moveSelection: (dx: number, dy: number) => void;
  /** Absolute placement with frame-follow: moves `id` to (x, y) and carries
   *  its contents by the same delta. Owns one history step. */
  setObjectPosition: (id: string, x: number, y: number) => void;
  checkpoint: () => void;
  squashProjectHistory: (keep: number) => void;
  pushHistory: (snapshot: VecObject[]) => void;
  // true while a transform gesture (move/resize/rotate/node/handle) is in
  // flight: color inputs join the gesture's undo step instead of pushing
  gestureActive: boolean;
  setGestureActive: (v: boolean) => void;
  // touch: the next one-finger drag on empty canvas rubber-bands instead of
  // panning (one-shot; the contextual bar's "Select area" toggle sets it)
  areaSelect: boolean;
  setAreaSelect: (v: boolean) => void;
  // touch: taps add to / remove from the selection (the Shift key's job)
  multiSelect: boolean;
  setMultiSelect: (v: boolean) => void;
  // true while the canvas text editor is live (the phone bar shows Done/Word/All)
  textEditing: boolean;
  // right dock shown (tablet/desktop; the phone shell ignores it)
  dockOpen: boolean;
  setDockOpen: (v: boolean) => void;
  // rotate-handle mode for the move tool (double-click or options bar)
  rotateMode: boolean;
  setRotateMode: (v: boolean) => void;
  // node tool: show bezier handles for every node, not only selected/hovered
  nodeHandlesAll: boolean;
  setNodeHandlesAll: (v: boolean) => void;
  // node tool: selected nodes published for the options bar readout/editors
  nodeSelInfo: { objId: string; idx: number[] } | null;
  setNodeSelInfo: (v: { objId: string; idx: number[] } | null) => void;
  // node tool: magnetic snapping (grid + other nodes' nodes)
  nodeSnap: boolean;
  setNodeSnap: (v: boolean) => void;
  // smart tool: which snap sources attract a dragged selection
  smartSources: SmartSources;
  setSmartSources: (patch: Partial<SmartSources>) => void;
  // eyedropper: averaging block (1 = exact pixel, 3/5 = NxN average) and
  // the last colour it picked (options-bar chip)
  eyeSize: 1 | 3 | 5;
  setEyeSize: (v: 1 | 3 | 5) => void;
  eyeLast: string | null;
  setEyeLast: (v: string | null) => void;
  /** Eyedropper colour: paints the selection's active channel (`swap` = the
   *  other one) or, with nothing selected, the default for new objects.
   *  One history step, pushed only when an object actually changed. */
  pickColor: (hex: string, swap?: boolean) => void;
  /** Eyedropper style (Alt): copy `srcId`'s paint/outline/opacity/shadow (and
   *  typeface text→text) onto the editable selection; no selection = the
   *  source's paint becomes the default. Same history rule as pickColor. */
  pickStyle: (srcId: string) => void;
  /** Right dock tab (lifted here so the rail and Jimoo can open Photos). */
  dockTab: "jimoo" | "design" | "photos" | "brand";
  setDockTab: (t: "jimoo" | "design" | "photos" | "brand") => void;
  /** Photos search request from elsewhere ("Open in Photos"); n bumps per
   *  request so asking for the same query twice still re-runs it. */
  photosQuery: { q: string; n: number } | null;
  openPhotos: (q?: string) => void;
  undo: () => void;
  redo: () => void;

  // NestClip: non-destructive clipping (model + validation in src/canvas/clip.ts).
  // Each action below pushes exactly one history step and only when it changed
  // something — a silent no-op with a fresh undo entry reads as a dead Ctrl+Z.
  /** Clip every selected object into `frameId`. Content keeps its position
   *  (no auto-center, by design); z-order moves contents just above the frame. */
  nestClipSelection: (frameId: string) => void;
  /** Remove the clip ref from every selected object (geometry untouched). */
  extractClipSelection: () => void;
  /** Unclip every object clipped to `frameId`. */
  extractAllFromFrame: (frameId: string) => void;
  /** Unclip the frame's contents and delete the frame in ONE undo step —
   *  content is never silently destroyed (unlike CorelDRAW Frame type→None). */
  removeClipFrame: (frameId: string) => void;
  /** Non-destructive translate-only centering of selected contents in frames. */
  centerClipContent: () => void;
  /** CorelDRAW-style fit of selected contents (v2): "stretch" scales the
   *  content bbox onto the frame bbox, "fit" scales uniformly to fit inside,
   *  "fill" scales uniformly to cover. One undo step, no-op pushes nothing. */
  fitClipContent: (mode: FitMode) => void;
  /** Select every object clipped to `frameId` (no history push). */
  selectFrameContents: (frameId: string) => void;

  // Grouping: flat logical groups via `groupId` (see src/groups/groups.ts).
  // Each action pushes exactly one history step and only when it changed
  // something — same no-op discipline as NestClip above.
  /** Assign one fresh shared `groupId` to the editable selection (>= 2). Merges. */
  groupSelection: () => void;
  /** Strip `groupId` from every group touched by the selection. */
  ungroupSelection: () => void;
  /** Boolean combine of the editable selection (>= 2 combinable shapes).
   *  Replaces sources with one editable path in a single history step. */
  combineSelection: (mode: "union" | "subtract" | "intersect" | "exclude") => void;
  /** Live repeat → real objects (source + copies, one group tag). */
  expandRepeatSelection: () => void;

  setColorTarget: (t: "fill" | "stroke") => void;
  /** `channel` overrides colorTarget for this one paint (eyedropper Shift-click) */
  applyColor: (hex: string, channel?: "fill" | "stroke") => void;
  clearOutline: () => void;
  setOpacity: (v: number) => void;
  setStrokeWidth: (v: number) => void;
  setJimooPalette: (colors: string[]) => void;
}

/** Freeze an object graph (dev/test only): history shares objects with the
 *  live canvas, so an in-place edit anywhere would silently rewrite undo. */
function deepFreeze(v: unknown) {
  if (!v || typeof v !== "object" || Object.isFrozen(v)) return;
  Object.freeze(v);
  for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
}
const FREEZE =
  (typeof import.meta !== "undefined" && (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true) ||
  (globalThis as { __VL_FREEZE_HISTORY__?: boolean }).__VL_FREEZE_HISTORY__ === true;

let selCache: { sel: string[]; set: Set<string> } | null = null;
/** Membership in a selection array via a Set cached per array: selection-wide
 *  ops (and live slider drags) ran includes() per object — O(n·k), ~4M steps
 *  per tick for select-all on a 2000-object canvas. */
function inSel(sel: string[], id: string): boolean {
  if (selCache?.sel !== sel) selCache = { sel, set: new Set(sel) };
  return selCache.set.has(id);
}

/** History snapshot = the objects array itself. Every store update is
 *  immutable (map + spread), so a snapshot can share objects with the live
 *  canvas. Deep clones duplicated each image data URL (up to 8 MB) per step,
 *  ×128 steps, and cost a full-document copy on every click. */
const clone = (o: VecObject[]): VecObject[] => {
  if (FREEZE) for (const x of o) deepFreeze(x);
  return o;
};

/** Undo/redo across a page-size change rebuilds the grid for that size, the
 *  same way setPage does (history holds objects + page, not the grid). */
function blueprintAcrossPage(bp: LayoutBlueprint, from: Page, to: Page): LayoutBlueprint {
  if (from.w === to.w && from.h === to.h) return bp;
  return { ...defaultLayoutBlueprint(to), visible: bp.visible };
}

/** Clip contents paint at their own z-position, so one sent below its frame
 *  is hidden by it: lift any such content back to just above its frame. */
function keepAboveFrames(objects: VecObject[]): VecObject[] {
  const out = [...objects];
  for (let i = 0; i < out.length; i++) {
    const fid = clipRefOf(out[i]);
    if (!fid) continue;
    const fi = out.findIndex((o) => o.id === fid);
    if (fi > i) {
      const [c] = out.splice(i, 1);
      out.splice(fi, 0, c); // frame shifted down one: fi is now just above it
      i--;
    }
  }
  return out;
}

/** Reorder set: the picked ids plus everything clipped to a picked frame, so
 *  a frame never ends up painted over its own contents. */
function withClipContents(objects: VecObject[], ids: string[]): Set<string> {
  const out = new Set(ids);
  for (const id of clipFollowSet(objects, ids)) out.add(id);
  return out;
}

/** Value-equal object lists (map() rebuilds untouched objects too): a paint
 *  that changed nothing must not push a dead undo step. */
function sameObjects(a: VecObject[], b: VecObject[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((o, i) => o === b[i] || JSON.stringify(o) === JSON.stringify(b[i]));
}

/**
 * Frame-follow for arrange actions: diffs new positions against prev and
 * carries each moved frame's contents by that frame's own delta (nearest
 * moved ancestor wins — see clipFollowDeltas). Returns `next` untouched
 * when nobody moved or nobody follows.
 */
function withClipFollow(prev: VecObject[], next: VecObject[]): VecObject[] {
  const before = new Map(prev.map((o) => [o.id, o]));
  const deltas = new Map<string, { dx: number; dy: number }>();
  for (const o of next) {
    const b = before.get(o.id);
    if (!b) continue;
    const dx = o.x - b.x, dy = o.y - b.y;
    if (dx !== 0 || dy !== 0) deltas.set(o.id, { dx, dy });
  }
  if (deltas.size === 0) return next;
  const follow = clipFollowDeltas(prev, deltas);
  if (follow.size === 0) return next;
  return next.map((o) => {
    const d = follow.get(o.id);
    return d ? { ...o, x: o.x + d.dx, y: o.y + d.dy } : o;
  });
}

/** Text objects from older saves may predate fontFamily/spans: fill in
 *  defaults, snap weights to what the family actually ships, and clamp
 *  spans to the current text length so rendering can never index out. */
const normalizeText = (o: TextObj): TextObj => {
  // total input: file/AI payloads can carry mistyped text/spans — coerce,
  // never throw (downstream render/export guards assume strings).
  const text = typeof o.text === "string" ? o.text : "";
  const family = isFontKey(o.fontFamily) ? o.fontFamily : DEFAULT_FONT;
  const spans = Array.isArray(o.spans)
    ? o.spans
        .filter(
          (sp) =>
            sp &&
            typeof sp === "object" &&
            Number.isFinite(sp.start) &&
            Number.isFinite(sp.end) &&
            sp.end > sp.start &&
            sp.start >= 0
        )
        .map((sp) => {
          const out = {
            ...sp,
            start: Math.min(Math.floor(sp.start), text.length),
            end: Math.min(Math.floor(sp.end), text.length),
          };
          // a letter font must be a registry key (else it renders as the
          // default font); its weight snaps to what that family ships
          if (sp.fontFamily !== undefined && !isFontKey(sp.fontFamily)) delete out.fontFamily;
          if (typeof out.fontWeight === "number") out.fontWeight = nearestWeight(out.fontFamily ?? family, out.fontWeight);
          return out;
        })
        .filter((sp) => sp.end > sp.start)
    : undefined;
  // alignment: a valid value is kept, garbage drops (renders left)
  const { align: rawAlign, ...rest } = o;
  const align = cleanTextAlign(rawAlign);
  return {
    ...rest,
    ...(align ? { align } : {}),
    text,
    fontFamily: family,
    fontWeight: nearestWeight(family, typeof o.fontWeight === "number" ? o.fontWeight : 400),
    ...(spans && spans.length > 0 ? { spans } : { spans: undefined }),
    // type on a path: bad arcs straighten, bad attached paths drop
    curve: cleanCurve(o.curve) || undefined,
    onPath: sanitizeOnPath(o.onPath) ?? undefined,
    lineHeight: cleanLineHeight(o.lineHeight),
  };
};

const normalizeObjects = (objects: VecObject[]): VecObject[] => {
  // total input: a malformed file/AI payload must sanitize to an empty
  // document, never throw out of the store.
  if (!Array.isArray(objects)) return [];
  // NestClip sanitize-on-load (drop, never reject): refs to missing frames,
  // self-refs, ineligible frames, cycles and over-deep chains are stripped
  // here so every load path (autosave restore, .vl open) is covered.
  const ids = new Set(objects.filter((o) => o && typeof o === "object").map((o) => o.id));
  const frames = new Set(objects.filter((f) => isClipFrame(f)).map((f) => f.id));
  const clipOk = (o: VecObject): boolean => {
    const fid = clipRefOf(o);
    if (!fid) return true;
    return (
      fid !== o.id &&
      ids.has(fid) &&
      frames.has(fid) &&
      !clipChainHas(objects, fid, o.id) &&
      clipDepth(objects, fid) + 1 <= MAX_CLIP_DEPTH
    );
  };
  // a content saved BELOW its frame (the old right-click nest path left it
  // there) is hidden under the frame's fill: lift it back above on load
  return keepAboveFrames(objects.filter((o) => o && typeof o === "object").map((o) => {
    const num = (v: unknown, fb: number) =>
      typeof v === "number" && Number.isFinite(v) ? v : fb;
    const base = {
      // NaN/Infinity geometry poisons renderer, export, and align math —
      // fall back to a 1px box at origin (identity on all valid input).
      x: num(o.x, 0),
      y: num(o.y, 0),
      w: num(o.w, 1),
      h: num(o.h, 1),
      rotation: typeof o.rotation === "number" && Number.isFinite(o.rotation) ? o.rotation : 0,
      opacity: typeof o.opacity === "number" && Number.isFinite(o.opacity) ? o.opacity : 100,
      strokeWidth:
        typeof o.strokeWidth === "number" && Number.isFinite(o.strokeWidth) ? o.strokeWidth : 2,
      locked: !!o.locked,
      hidden: !!o.hidden,
    };
    const clean = clipOk(o) ? o : { ...o, clip: undefined };
    // GROUP-LAYER: strip malformed group tags on load (valid = short string).
    const g = (clean as { groupId?: unknown }).groupId;
    const grouped =
      typeof g === "string" && g.length > 0 && g.length <= 128
        ? clean
        : { ...clean, groupId: undefined };
    const shadow = sanitizeShadow((grouped as { shadow?: unknown }).shadow) ?? undefined;
    const blur = sanitizeBlur((grouped as { blur?: unknown }).blur);
    const repeat = sanitizeRepeat((grouped as { repeat?: unknown }).repeat) ?? undefined;
    // text gets the same clip/group cleaning (it skipped both before)
    if (o.kind === "text") return { ...normalizeText(grouped as TextObj), ...base, kind: "text", shadow, blur, repeat } as VecObject;
    if (o.kind === "image") {
      const overlay = sanitizeOverlay((grouped as { overlay?: unknown }).overlay) ?? undefined;
      return { ...grouped, ...base, shadow, blur, repeat, overlay } as VecObject;
    }
    return { ...grouped, ...base, shadow, blur, repeat } as VecObject;
  }));
};

export const useDoc = create<DocState>((set, get) => ({
  tool: "move",
  camera: { x: 0, y: 0, zoom: 1 },
  cursor: { x: 0, y: 0 },
  objects: [],
  selection: [],
  past: [],
  future: [],
  pastPage: [],
  futurePage: [],
  colorTarget: "fill",
  fill: "#111214",
  stroke: "#00f0ff",
  strokeWidth: 2,
  opacity: 100,
  textFont: DEFAULT_FONT,
  setTextFont: (textFont) => set({ textFont }),
  recents: ["#0a0a0a", "#111214", "#f4f4f4", "#00f0ff", "#7c3aed"],
  jimooPalette: [],
  jimooError: "",
  setJimooError: (jimooError) => set({ jimooError }),
  docGen: 0,
  page: { w: 794, h: 1123, name: "A4", presetId: "a4" },
  layoutBlueprint: defaultLayoutBlueprint({ w: 794, h: 1123, name: "A4", presetId: "a4" }),
  addGuide: (axis, pos) => {
    const s = get();
    const list = s.page.guides ?? [];
    if (list.length >= MAX_GUIDES || !Number.isFinite(pos)) return null;
    const id = uid();
    const rounded = Math.round(pos * 10) / 10;
    // the same line twice is noise: reuse the existing guide
    const dup = list.find((g) => g.axis === axis && Math.abs(g.pos - rounded) < 0.05);
    if (dup) return dup.id;
    pageStep(set, { ...s.page, guides: [...list, { id, axis, pos: rounded }] });
    return id;
  },
  moveGuide: (id, pos) => {
    const s = get();
    const list = s.page.guides ?? [];
    const g = list.find((x) => x.id === id);
    const rounded = Math.round(pos * 10) / 10;
    if (!g || !Number.isFinite(pos) || g.pos === rounded) return;
    pageStep(set, { ...s.page, guides: list.map((x) => (x.id === id ? { ...x, pos: rounded } : x)) });
  },
  removeGuide: (id) => {
    const s = get();
    const list = s.page.guides ?? [];
    if (!list.some((g) => g.id === id)) return;
    pageStep(set, { ...s.page, guides: list.filter((g) => g.id !== id) });
    if (s.activeGuide === id) set({ activeGuide: null });
  },
  clearGuides: () => {
    const s = get();
    if (!(s.page.guides ?? []).length) return;
    pageStep(set, { ...s.page, guides: [] });
    set({ activeGuide: null });
  },
  setGuidesLocked: (v) => set((s) => (!!s.page.guidesLocked === v ? s : { page: { ...s.page, guidesLocked: v }, dirty: true })),
  guideDraft: null,
  setGuideDraft: (guideDraft) => set({ guideDraft }),
  activeGuide: null,
  setActiveGuide: (activeGuide) => set((s) => (s.activeGuide === activeGuide ? s : { activeGuide })),
  aiFocus: [],
  setAiFocus: (ids) => set({ aiFocus: [...new Set(ids.filter((x) => typeof x === "string"))].slice(0, MAX_AI_FOCUS) }),
  toggleAiFocus: (id) =>
    set((s) => ({
      aiFocus: s.aiFocus.includes(id) ? s.aiFocus.filter((x) => x !== id) : [...s.aiFocus, id].slice(0, MAX_AI_FOCUS),
    })),
  measureMode: false,
  setMeasureMode:(measureMode) => set(measureMode ? { measureMode } : { measureMode, measureTarget: null }),
  measureTarget: null,
  setMeasureTarget: (measureTarget) => set({ measureTarget }),
  pageSelected: false,
  setPageSelected: (pageSelected) => set((s) => (s.pageSelected === pageSelected ? s : { pageSelected })),
  setPagePaint: (p) => {
    const s = get();
    const next: Page = { ...s.page };
    if (p.fill !== undefined) {
      const f = hex6(p.fill);
      if (!f) return;
      if (f === PAGE_FILL) delete next.fill; // white = the default page
      else next.fill = f;
    }
    if (p.stroke !== undefined) {
      if (p.stroke === "none" || p.stroke === "transparent") {
        delete next.stroke;
        delete next.strokeWidth;
      } else {
        const c = hex6(p.stroke);
        if (!c) return;
        next.stroke = c;
        if (!next.strokeWidth) next.strokeWidth = 2; // a visible border, not a 0-width one
      }
    }
    if (p.strokeWidth !== undefined) {
      if (!Number.isFinite(p.strokeWidth)) return;
      const w = Math.min(MAX_PAGE_BORDER, Math.max(0, Math.round(p.strokeWidth * 10) / 10));
      if (w === 0) delete next.strokeWidth;
      else {
        next.strokeWidth = w;
        if (!next.stroke) next.stroke = "#111214";
      }
    }
    if (next.fill === s.page.fill && next.stroke === s.page.stroke && next.strokeWidth === s.page.strokeWidth) return;
    set({ page: next, dirty: true });
  },
  setPage: (p) =>
    set((s) => {
      const next = { ...s.page, ...p };
      if (next.w === s.page.w && next.h === s.page.h && next.name === s.page.name && next.presetId === s.page.presetId
        && JSON.stringify(next.print) === JSON.stringify(s.page.print))
        return s;
      if (!next.print) delete next.print;
      return {
        page: next,
        // A grid tuned for one format can leave a tiny or lopsided safe area
        // after a preset change. Start from the new page's proportions while
        // keeping the user's guide visibility preference.
        layoutBlueprint: {
          ...defaultLayoutBlueprint(next),
          visible: s.layoutBlueprint.visible,
        },
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
        dirty: true,
      };
    }),
  newDoc: () =>
    set((s) => ({
      objects: [],
      selection: [],
      // blank canvas → blank canvas pushes a dead undo; skip it
      past: s.objects.length > 0 ? [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT) : s.past,
      pastPage: s.objects.length > 0 ? [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT) : s.pastPage,
      future: [],
      futurePage: [],
      dirty: true,
      // blank slate: palette + errors don't carry to the new document;
      // docGen tells the AI panel to fork a fresh thread/session (no brand,
      // no brief/plan/messages). Undo still restores old pixels only.
      jimooPalette: [],
      jimooError: "",
      docGen: s.docGen + 1,
      aiFocus: [],
    })),
  applyTemplate: (page, objects) =>
    set((s) => ({
      page,
      layoutBlueprint: { ...defaultLayoutBlueprint(page), visible: s.layoutBlueprint.visible },
      objects: normalizeObjects(objects),
      selection: objects.map((o) => o.id),
      past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
      pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
      future: [],
      futurePage: [],
      dirty: true,
      jimooPalette: [],
      jimooError: "",
      docGen: s.docGen + 1,
      aiFocus: [],
    })),
  commitProject: (page, objects, fresh) => {
    let truncated = false;
    set((s) => {
      const incoming = normalizeObjects(objects);
      const room = fresh ? MAX_CANVAS_OBJECTS : Math.max(0, MAX_CANVAS_OBJECTS - s.objects.length);
      const committed = incoming.slice(0, room);
      truncated = committed.length < incoming.length;
      if (committed.length === 0 && !fresh) return s;
      const nextPage = page ?? s.page;
      const pageChanged = nextPage.w !== s.page.w || nextPage.h !== s.page.h || nextPage.presetId !== s.page.presetId;
      return {
        page: nextPage,
        ...(pageChanged ? {
          layoutBlueprint: { ...defaultLayoutBlueprint(nextPage), visible: s.layoutBlueprint.visible },
        } : {}),
        objects: fresh ? committed : [...s.objects, ...committed],
        selection: committed.map((o) => o.id),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
        dirty: true,
      };
    });
    if (truncated) flashObjectLimitError();
  },
  setObjectsLive: (objects) =>
    set((s) => {
      const next = normalizeObjects(objects).slice(0, MAX_CANVAS_OBJECTS);
      const alive = new Set(next.map((o) => o.id));
      return { objects: next, selection: s.selection.filter((id) => alive.has(id)), future: [], futurePage: [], dirty: true };
    }),
  loadDoc: (page, objects, layoutBlueprint) =>
    set((s) => ({
      // saved guides are checked like everything else in a file
      page: withCleanGuides(page),
      guideDraft: null,
      activeGuide: null,
      measureTarget: null,
      layoutBlueprint: normalizeLayoutBlueprint(layoutBlueprint, page),
      objects: normalizeObjects(objects),
      selection: [],
      past: [],
      future: [],
      pastPage: [],
      futurePage: [],
      dirty: false,
      jimooPalette: [],
      jimooError: "",
      docGen: s.docGen + 1,
      aiFocus: [],
    })),
  dirty: false,
  setDirty: (dirty) => set({ dirty }),
  markClean: () => set({ dirty: false }),
  setLayoutBlueprint: (patch) => set((s) => {
    const next = normalizeLayoutBlueprint({ ...s.layoutBlueprint, ...patch }, s.page);
    if (
      next.columns === s.layoutBlueprint.columns &&
      next.gutter === s.layoutBlueprint.gutter &&
      next.margin === s.layoutBlueprint.margin &&
      next.baseline === s.layoutBlueprint.baseline &&
      next.visible === s.layoutBlueprint.visible
    ) return s;
    return { layoutBlueprint: next, dirty: true };
  }),
  toolOpts: { rectRx: 0, polySides: 6, starPoints: 5, spiralTurns: 3, textSize: 32, eraserSize: 14, blurRadius: 12, shadowDx: 0, shadowDy: 6, shadowBlur: 10, shadowOpacity: 45 },
  setToolOpt: (k, v) => set((s) => ({ toolOpts: { ...s.toolOpts, [k]: v } })),
  alignSelection: (mode) =>
    set((s) => {
      const sel = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      );
      if (sel.length < 2) return s;
      // NestClip v2: align by the VISIBLE bbox — a clipped object's sliver
      // counts, not its unclipped box. Identical math when unclipped
      // (visibleBBox returns null and the plain box is used).
      const boxes = new Map(
        sel.map((o) => [
          o.id,
          visibleBBox(s.objects, o.id) ?? { x: o.x, y: o.y, w: o.w, h: o.h },
        ])
      );
      const minX = Math.min(...sel.map((o) => boxes.get(o.id)!.x));
      const maxX = Math.max(...sel.map((o) => boxes.get(o.id)!.x + boxes.get(o.id)!.w));
      const minY = Math.min(...sel.map((o) => boxes.get(o.id)!.y));
      const maxY = Math.max(...sel.map((o) => boxes.get(o.id)!.y + boxes.get(o.id)!.h));
      const ids = new Set(sel.map((o) => o.id));
      let changed = false;
      const objects = s.objects.map((o) => {
        if (!ids.has(o.id)) return o;
        const b = boxes.get(o.id)!;
        let nx = o.x, ny = o.y;
        switch (mode) {
          case "left": nx = o.x + (minX - b.x); break;
          case "centerX": nx = Math.round(o.x + (minX + (maxX - minX) / 2 - (b.x + b.w / 2))); break;
          case "right": nx = o.x + (maxX - (b.x + b.w)); break;
          case "top": ny = o.y + (minY - b.y); break;
          case "centerY": ny = Math.round(o.y + (minY + (maxY - minY) / 2 - (b.y + b.h / 2))); break;
          case "bottom": ny = o.y + (maxY - (b.y + b.h)); break;
        }
        if (nx !== o.x || ny !== o.y) {
          changed = true;
          return { ...o, x: nx, y: ny };
        }
        return o;
      });
      if (!changed) return s;
      return {
        objects: withClipFollow(s.objects, objects),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  centerSelectionOnPage: () => {
    let moved = false;
    set((s) => {
      const sel = s.objects.filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden);
      if (sel.length === 0) return s;
      // the page is centred on the world origin; a clipped object counts by
      // what is visible (like align), rotation by its world box
      const boxes = sel.map((o) => visibleBBox(s.objects, o.id) ?? worldBBox(o));
      const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.w));
      const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
      const dx = Math.round((-(x0 + x1) / 2) * 10) / 10;
      const dy = Math.round((-(y0 + y1) / 2) * 10) / 10;
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) return s;
      const ids = new Set(sel.map((o) => o.id));
      const objects = s.objects.map((o) => (ids.has(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o));
      moved = true;
      return {
        objects: withClipFollow(s.objects, objects),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
        dirty: true,
      };
    });
    return moved;
  },
  distributeSelection: (axis) =>
    set((s) => {
      const sel = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      );
      if (sel.length < 3) return s;
      // NestClip v2: distribute by the VISIBLE bbox center (same fallback as align)
      const boxes = new Map(
        sel.map((o) => [
          o.id,
          visibleBBox(s.objects, o.id) ?? { x: o.x, y: o.y, w: o.w, h: o.h },
        ])
      );
      const c = (o: VecObject) => {
        const b = boxes.get(o.id)!;
        return axis === "x" ? b.x + b.w / 2 : b.y + b.h / 2;
      };
      const sorted = [...sel].sort((a, b) => c(a) - c(b));
      const lo = c(sorted[0]), hi = c(sorted[sorted.length - 1]);
      const step = (hi - lo) / (sorted.length - 1);
      if (step === 0) return s;
      const target = new Map(sorted.map((o, i) => [o.id, Math.round(lo + step * i)]));
      let changed = false;
      const objects = s.objects.map((o) => {
        const t = target.get(o.id);
        if (t === undefined) return o;
        const b = boxes.get(o.id)!;
        const nn =
          axis === "x"
            ? { ...o, x: Math.round(o.x + t - (b.x + b.w / 2)) }
            : { ...o, y: Math.round(o.y + t - (b.y + b.h / 2)) };
        if (nn.x !== o.x || nn.y !== o.y) {
          changed = true;
          return nn;
        }
        return o;
      });
      if (!changed) return s;
      return {
        objects: withClipFollow(s.objects, objects),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  railMemory: {},
  rememberTool: (group, t) =>
    set((s) => ({ railMemory: { ...s.railMemory, [group]: t } })),

  setTool: (tool) => set({ tool }),
  setCamera: (c) => set((s) => ({ camera: { ...s.camera, ...c } })),
  panBy: (dx, dy) =>
    set((s) => ({ camera: { ...s.camera, x: s.camera.x + dx, y: s.camera.y + dy } })),
  zoomAt: (sx, sy, factor) =>
    set((s) => {
      const next = Math.min(8, Math.max(0.1, s.camera.zoom * factor));
      const k = next / s.camera.zoom;
      return {
        camera: {
          zoom: next,
          x: sx - (sx - s.camera.x) * k,
          y: sy - (sy - s.camera.y) * k,
        },
      };
    }),
  resetCamera: () => set({ camera: { x: 0, y: 0, zoom: 1 } }),
  setCursor: (x, y) => set({ cursor: { x, y } }),

  addObject: (o) => {
    let added = false;
    set((s) => {
      if (s.objects.length >= MAX_CANVAS_OBJECTS) return s;
      const ids = new Set(s.objects.map((x) => x.id));
      let id = o.id;
      // ~32-bit short ids can collide on large docs / AI batches — regen
      while (ids.has(id)) id = uid();
      const obj = id === o.id ? o : ({ ...o, id } as VecObject);
      added = true;
      return {
        objects: [...s.objects, obj],
        selection: [obj.id],
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (!added) flashObjectLimitError();
    return added;
  },
  addObjects: (list, opts) => {
    const added: VecObject[] = [];
    let truncated = false;
    set((s) => {
      const room = Math.max(0, MAX_CANVAS_OBJECTS - s.objects.length);
      truncated = list.length > room;
      if (room === 0 || list.length === 0) return s;
      const ids = new Set(s.objects.map((x) => x.id));
      for (const o of list.slice(0, room)) {
        let id = o.id;
        while (ids.has(id)) id = uid();
        ids.add(id);
        added.push(id === o.id ? o : ({ ...o, id } as VecObject));
      }
      return {
        objects: [...s.objects, ...added],
        ...(opts?.select ? { selection: added.map((o) => o.id) } : {}),
        ...(opts?.history === false ? {} : {
          past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
          pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        }),
        future: [],
        futurePage: [],
      };
    });
    if (truncated) flashObjectLimitError();
    return added;
  },
  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as VecObject) : o)),
    })),
  updateObjects: (updates) =>
    set((s) => {
      // total input: malformed batches (non-array, sparse entries) apply
      // nothing instead of throwing out of the store.
      if (!Array.isArray(updates) || updates.length === 0) return s;
      const patches = new Map(
        updates
          .filter((u) => u && typeof u === "object" && typeof u.id === "string" && u.patch && typeof u.patch === "object")
          .map(({ id, patch }) => [id, patch])
      );
      if (patches.size === 0) return s;
      return {
        objects: s.objects.map((o) => {
          const patch = patches.get(o.id);
          return patch ? ({ ...o, ...patch } as VecObject) : o;
        }),
      };
    }),
  deleteSelection: () =>
    set((s) => {
      const ids = new Set(
        s.objects.filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden).map((o) => o.id)
      );
      if (ids.size === 0) return s;
      // NestClip safety: deleting a frame auto-extracts its contents instead
      // of letting dangling refs clip content to a ghost (same policy as
      // removeClipFrame, folded into this single history step).
      const objects = s.objects
        .filter((o) => !ids.has(o.id))
        .map((o) => {
          const fid = clipRefOf(o);
          return fid && ids.has(fid) ? { ...o, clip: undefined } : o;
        });
      const alive = new Set(objects.map((o) => o.id));
      return {
        objects,
        selection: s.selection.filter((id) => alive.has(id)),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  nestClipSelection: (frameId) => {
    // NOTE: never setState inside the updater below — zustand merges the
    // updater's stale return over newer state and clobbers it (see
    // bringToFront). Rejection/hint messages are stashed and flashed after.
    // (Plain strings, not a union: TS narrows `| null` to never here.)
    let noteKind = "";
    let noteMsg = "";
    set((s) => {
      const frame = s.objects.find((o) => o.id === frameId);
      if (!frame) return s;
      const contentIds = s.selection.filter((id) => id !== frameId);
      if (contentIds.length === 0) return s;
      // validate ALL contents BEFORE checkpoint: a rejected nest must not
      // leave a dead undo step or a half-applied state behind.
      // every content nestable + the frame's cap (MAX_FRAME_CONTENTS) counted together
      {
        const err = nestManyError(s.objects, contentIds, frameId);
        if (err) {
          noteKind = "error";
          noteMsg = err;
          return s;
        }
      }
      // v3 recovery hint: content nested entirely OUTSIDE the frame renders
      // invisible (cropped) and its hit area is empty — surface the way back
      // (select via frame → Center/Fit, or drag the selection box in) instead
      // of a mystery vanish. Informational: the nest still succeeds, and we
      // never auto-move (no-auto-center decision holds).
      const fb = worldBBox(frame);
      const outside = contentIds.filter((id) => {
        const o = s.objects.find((x) => x.id === id);
        if (!o) return false;
        const b = worldBBox(o);
        return b.x + b.w <= fb.x || b.x >= fb.x + fb.w ||
               b.y + b.h <= fb.y || b.y >= fb.y + fb.h;
      });
      if (outside.length > 0) {
        noteKind = "note";
        noteMsg =
          outside.length === 1
            ? "content is outside the frame — triple-click the frame (or Edit Nested Object(s) → Center/Fit in Frame) to bring it into view"
            : `${outside.length} contents are outside the frame — triple-click the frame (or Edit Nested Object(s) → Center/Fit in Frame) to bring them into view`;
      }
      const contentSet = new Set(contentIds);
      // contents render just above the frame (paint order), keeping their
      // relative stacking order; everything else stays put.
      const rest = s.objects.filter((o) => !contentSet.has(o.id));
      const frameIdx = rest.findIndex((o) => o.id === frameId);
      const contents = s.objects.filter((o) => contentSet.has(o.id));
      const next = [
        ...rest.slice(0, frameIdx + 1),
        ...contents,
        ...rest.slice(frameIdx + 1),
      ].map((o) =>
        contentSet.has(o.id) ? ({ ...o, clip: { frameId } } as VecObject) : o
      );
      return {
        objects: next,
        // content keeps its exact position — no auto-center, by design
        selection: contentIds,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (noteMsg) {
      if (noteKind === "error") flashClipError(noteMsg);
      else flashClipNote(noteMsg);
    }
  },
  extractClipSelection: () =>
    set((s) => {
      const ids = new Set(
        s.objects
          .filter((o) => inSel(s.selection, o.id) && clipRefOf(o))
          .map((o) => o.id)
      );
      if (ids.size === 0) return s;
      return {
        objects: s.objects.map((o) =>
          ids.has(o.id) ? { ...o, clip: undefined } : o
        ),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  extractAllFromFrame: (frameId) =>
    set((s) => {
      const ids = new Set(
        s.objects.filter((o) => clipRefOf(o) === frameId).map((o) => o.id)
      );
      if (ids.size === 0) return s;
      return {
        objects: s.objects.map((o) =>
          ids.has(o.id) ? { ...o, clip: undefined } : o
        ),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  removeClipFrame: (frameId) =>
    set((s) => {
      const frame = s.objects.find((o) => o.id === frameId);
      if (!frame || frame.locked || frame.hidden) return s;
      const contentIds = s.objects
        .filter((o) => clipRefOf(o) === frameId)
        .map((o) => o.id);
      // ONE undo step: unclip contents + delete the frame together, so a
      // halfway state (frame gone, refs dangling) can never exist in history.
      const objects = s.objects
        .filter((o) => o.id !== frameId)
        .map((o) => (clipRefOf(o) === frameId ? { ...o, clip: undefined } : o));
      return {
        objects,
        selection: contentIds, // leave the user holding the extracted contents
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  centerClipContent: () =>
    set((s) => {
      const patches = new Map<string, { x: number; y: number }>();
      for (const o of s.objects) {
        if (!inSel(s.selection, o.id) || o.locked || o.hidden) continue;
        const fid = clipRefOf(o);
        if (!fid) continue;
        const frame = s.objects.find((f) => f.id === fid);
        if (!frame) continue;
        const p = centerInFramePatch(o, frame);
        if (p) patches.set(o.id, p);
      }
      if (patches.size === 0) return s;
      return {
        objects: s.objects.map((o) => {
          const p = patches.get(o.id);
          return p ? ({ ...o, x: p.x, y: p.y } as VecObject) : o;
        }),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  fitClipContent: (mode) =>
    set((s) => {
      const patches = new Map<
        string,
        Partial<TextObj> & { x: number; y: number; w: number; h: number }
      >();
      for (const o of s.objects) {
        if (!inSel(s.selection, o.id) || o.locked || o.hidden) continue;
        const fid = clipRefOf(o);
        if (!fid) continue;
        const frame = s.objects.find((f) => f.id === fid);
        if (!frame) continue;
        const p = fitInFramePatch(o, frame, mode);
        if (!p) continue;
        if (o.kind === "text") {
          // glyphs don't follow the bbox: rescale the text box itself. The
          // height ratio is the fontSize factor in every mode (uniform modes
          // have p.h/o.h == scale; stretch picks the vertical ratio), the
          // width ratio rescales the wrap width, and the re-measured box is
          // re-centered on the frame.
          const fontSize = Math.max(4, Math.round(o.fontSize * (p.h / Math.max(1, o.h))));
          const wrapW =
            o.wrapW == null
              ? null
              : Math.max(1, Math.round(o.wrapW * (p.w / Math.max(1, o.w)) * 10) / 10);
          const synced = syncTextBox({
            text: o.text,
            lines: o.lines,
            wrapW,
            fontSize,
            fontWeight: o.fontWeight,
            fontFamily: o.fontFamily,
            letterSpacing: o.letterSpacing,
            align: o.align,
            curve: o.curve,
            onPath: o.onPath,
            w: o.w,
            h: o.h,
          });
          patches.set(o.id, {
            ...p,
            fontSize,
            wrapW,
            lines: synced.lines,
            w: synced.w,
            h: synced.h,
            x: Math.round(frame.x + frame.w / 2 - synced.w / 2),
            y: Math.round(frame.y + frame.h / 2 - synced.h / 2),
          });
        } else {
          patches.set(o.id, p);
        }
      }
      if (patches.size === 0) return s;
      return {
        objects: s.objects.map((o) => {
          const p = patches.get(o.id);
          return p ? ({ ...o, ...p } as VecObject) : o;
        }),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  selectFrameContents: (frameId) =>
    set((s) => ({
      selection: s.objects
        .filter((o) => clipRefOf(o) === frameId)
        .map((o) => o.id),
    })),
  // GROUP-LAYER: flat grouping. Group merges (no nesting): every editable
  // selected object gets one fresh groupId. Ungroup dissolves all touched
  // groups whole (one undo step each).
  groupSelection: () =>
    set((s) => {
      const ids = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      ).map((o) => o.id);
      if (new Set(ids).size < 2) return s;
      const gid = uid();
      const target = new Set(ids);
      return {
        objects: s.objects.map((o) =>
          target.has(o.id) ? ({ ...o, groupId: gid } as VecObject) : o
        ),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  ungroupSelection: () =>
    set((s) => {
      const gids = new Set<string>();
      for (const o of s.objects) {
        if (!inSel(s.selection, o.id)) continue;
        const g = (o as { groupId?: unknown }).groupId;
        if (typeof g === "string" && g.length > 0) gids.add(g);
      }
      if (gids.size === 0) return s;
      return {
        objects: s.objects.map((o) => {
          const g = (o as { groupId?: unknown }).groupId;
          if (typeof g === "string" && gids.has(g)) {
            const { groupId: _drop, ...rest } = o as VecObject & { groupId?: unknown };
            return rest as VecObject;
          }
          return o;
        }),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  combineSelection: (mode) => {
    // never setState inside the updater (see bringToFront) — stash the note
    let note = "";
    set((s) => {
      const ids = s.selection.filter((id) =>
        s.objects.some((o) => o.id === id && !o.locked && !o.hidden)
      );
      if (new Set(ids).size < 2) {
        note = "select 2+ shapes to combine";
        return s;
      }
      const res = combineObjects(s.objects, ids, mode, s.objects.length + 1);
      if ("error" in res) {
        note = res.error;
        return s;
      }
      return {
        objects: applyCombine(s.objects, res),
        selection: [res.object.id],
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  expandRepeatSelection: () => {
    let note = "";
    set((s) => {
      const targets = s.objects.filter(
        (o) => inSel(s.selection, o.id) && o.repeat && !o.locked && !o.hidden
      );
      if (targets.length === 0) {
        note = "nothing to expand — select an object with a repeat";
        return s;
      }
      const baked = new Map(targets.map((o) => [o.id, expandRepeat(o)]));
      let added = 0;
      for (const list of baked.values()) added += list.length - 1;
      if (s.objects.length + added > MAX_CANVAS_OBJECTS) {
        note = `expand needs ${added} objects — canvas max is ${MAX_CANVAS_OBJECTS}`;
        return s;
      }
      // copies land right above their source: z-order stays as drawn
      const objects = s.objects.flatMap((o) => baked.get(o.id) ?? [o]);
      const selection = [...s.selection, ...[...baked.values()].flatMap((l) => l.slice(1).map((c) => c.id))];
      return {
        objects,
        selection,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  duplicateSelection: () =>
    set((s) => {
      const src = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      );
      if (src.length === 0) return s;
      // persist validation quarantines docs over 2000 objects — never grow
      // past the cap here (AI adds already respect it in buildObject).
      if (s.objects.length >= MAX_CANVAS_OBJECTS) return s;
      // GROUP-LAYER: a fully-duplicated group stays a group under a fresh tag;
      // a partial copy leaves the group. NestClip: contents whose frame was
      // also copied point at the new frame. Shared with paste (clipboard.ts).
      const srcIds = new Set(src.map((o) => o.id));
      const wholeGroups = new Set(
        [...new Set(src.map(groupIdOf).filter((g): g is string => !!g))].filter((g) =>
          s.objects.filter((x) => groupIdOf(x) === g).every((x) => srcIds.has(x.id))
        )
      );
      const dupes = prepareInsert(src, s.objects, { dx: 16, dy: 16, wholeGroups, room: MAX_CANVAS_OBJECTS - s.objects.length });
      return {
        objects: [...s.objects, ...dupes],
        selection: dupes.map((d) => d.id),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  clipboard: null,
  aiClipboard: null,
  pasteCount: 0,
  copySelection: () => {
    const s = useDoc.getState();
    const clip = snapshot(s.objects, s.selection, s.page);
    if (!clip) return 0;
    // copy is not an edit: no history, no dirty flag
    set({ clipboard: clip, pasteCount: 0 });
    return clip.objects.length;
  },
  cutSelection: () => {
    const s = useDoc.getState();
    const clip = snapshot(s.objects, s.selection, s.page);
    if (!clip) return 0;
    // delete EXACTLY what was copied (incl. contents of copied frames), so
    // cut→paste never leaves a second copy behind; one history step
    const gone = new Set(clip.objects.map((o) => o.id));
    set((st) => {
      const objects = st.objects
        .filter((o) => !gone.has(o.id))
        .map((o) => {
          const fid = clipRefOf(o);
          return fid && gone.has(fid) ? { ...o, clip: undefined } : o;
        });
      return {
        clipboard: clip,
        pasteCount: 0,
        objects,
        selection: st.selection.filter((id) => !gone.has(id)),
        past: [...st.past, clone(st.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...st.pastPage, { ...st.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
        dirty: true,
      };
    });
    return clip.objects.length;
  },
  pasteClipboard: (clip, place) => {
    const s = useDoc.getState();
    const c = clip ?? s.clipboard;
    if (!c || c.objects.length === 0) return 0;
    const room = MAX_CANVAS_OBJECTS - s.objects.length;
    if (room <= 0) return 0;
    let dx: number;
    let dy: number;
    if (place && (Number.isFinite(place.x) || Number.isFinite(place.y))) {
      // explicit placement: the clip bbox top-left lands at (x, y)
      const x0 = Math.min(...c.objects.map((o) => o.x));
      const y0 = Math.min(...c.objects.map((o) => o.y));
      dx = Number.isFinite(place.x) ? (place.x as number) - x0 : 0;
      dy = Number.isFinite(place.y) ? (place.y as number) - y0 : 0;
    } else if (place && (Number.isFinite(place.dx) || Number.isFinite(place.dy))) {
      dx = place.dx ?? 0;
      dy = place.dy ?? 0;
    } else {
      // cascade: paste beside the original while it still sits there, in place
      // once it moved/was deleted (or in another document)
      const byId = new Map(s.objects.map((o) => [o.id, o]));
      const originalsHere = c.objects.some((o) => {
        const live = byId.get(o.id);
        return !!live && live.x === o.x && live.y === o.y;
      });
      const step = 16 * (s.pasteCount + (originalsHere ? 1 : 0));
      dx = step;
      dy = step;
    }
    const pasted = prepareInsert(c.objects, s.objects, {
      dx: Math.round(dx),
      dy: Math.round(dy),
      wholeGroups: new Set(c.wholeGroups),
      room,
      page: s.page,
    });
    if (pasted.length === 0) return 0;
    set((st) => ({
      objects: [...st.objects, ...pasted],
      selection: pasted.map((o) => o.id),
      past: [...st.past, clone(st.objects)].slice(-HISTORY_LIMIT),
      pastPage: [...st.pastPage, { ...st.page }].slice(-HISTORY_LIMIT),
      future: [],
      futurePage: [],
      dirty: true,
      // only the user's auto-placed pastes cascade
      pasteCount: !clip && !place ? st.pasteCount + 1 : st.pasteCount,
    }));
    return pasted.length;
  },
  // reordering moves the selection as a block, keeping its internal order.
  // No-op calls return the state untouched (no history push): an unchanged
  // order with a fresh history entry makes the next Ctrl+Z look dead, which
  // is exactly how "bring to front does nothing" reports happen.
  bringToFront: () => {
    // NOTE: never setState inside the updater below — zustand merges the
    // updater's stale return over newer state and would clobber it. No-op
    // reasons are collected in `note` and flashed after set() returns.
    let note = "";
    set((s) => {
      const picked = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      );
      if (picked.length === 0) {
        note = "nothing selected — click an object first";
        return s;
      }
      const moving = withClipContents(s.objects, picked.map((o) => o.id));
      const sel = s.objects.filter((o) => moving.has(o.id));
      const rest = s.objects.filter((o) => !moving.has(o.id));
      if (rest.length === 0) return s; // selection is the whole canvas
      const next = [...rest, ...sel];
      if (next.map((o) => o.id).join(",") === s.objects.map((o) => o.id).join(",")) {
        note = "already at front";
        return s; // already front
      }
      return {
        objects: next,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  sendToBack: () => {
    let note = "";
    set((s) => {
      const picked = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden
      );
      if (picked.length === 0) {
        note = "nothing selected — click an object first";
        return s;
      }
      const moving = withClipContents(s.objects, picked.map((o) => o.id));
      const sel = s.objects.filter((o) => moving.has(o.id));
      const rest = s.objects.filter((o) => !moving.has(o.id));
      if (rest.length === 0) return s; // selection is the whole canvas
      const next = keepAboveFrames([...sel, ...rest]);
      if (next.map((o) => o.id).join(",") === s.objects.map((o) => o.id).join(",")) {
        note = "already at back";
        return s; // already back
      }
      return {
        objects: next,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  bringForward: () => {
    let note = "";
    set((s) => {
      const picked = s.objects.filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden).map((o) => o.id);
      if (picked.length === 0) {
        note = "nothing selected — click an object first";
        return s;
      }
      const sel = withClipContents(s.objects, picked);
      const next = [...s.objects];
      let moved = false;
      // top-first so every selected item moves exactly one slot up
      const idxs = next.map((o, i) => (sel.has(o.id) ? i : -1)).filter((i) => i >= 0).sort((a, b) => b - a);
      for (const i of idxs) {
        if (i + 1 < next.length && !sel.has(next[i + 1].id)) {
          const t = next[i];
          next[i] = next[i + 1];
          next[i + 1] = t;
          moved = true;
        }
      }
      if (!moved) {
        note = "already in front";
        return s;
      }
      return {
        objects: next,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  sendBackward: () => {
    let note = "";
    set((s) => {
      const picked = s.objects.filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden).map((o) => o.id);
      if (picked.length === 0) {
        note = "nothing selected — click an object first";
        return s;
      }
      const sel = withClipContents(s.objects, picked);
      const next = [...s.objects];
      let moved = false;
      // bottom-first so every selected item moves exactly one slot down
      const idxs = next.map((o, i) => (sel.has(o.id) ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
      for (const i of idxs) {
        if (i - 1 >= 0 && !sel.has(next[i - 1].id)) {
          const t = next[i];
          next[i] = next[i - 1];
          next[i - 1] = t;
          moved = true;
        }
      }
      const fixed = keepAboveFrames(next);
      if (moved && fixed.map((o) => o.id).join(",") === s.objects.map((o) => o.id).join(",")) moved = false;
      next.splice(0, next.length, ...fixed);
      if (!moved) {
        note = "already at back";
        return s;
      }
      return {
        objects: next,
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    });
    if (note) flashOrderNote(note);
  },
  selectAll: () =>
    set((s) => ({
      selection: s.objects.filter((o) => !o.locked && !o.hidden).map((o) => o.id),
    })),
  setSelection: (selection) =>
    set((s) => {
      const ids = new Set(s.objects.map((o) => o.id));
      return { selection: selection.filter((id) => ids.has(id)) };
    }),
  toggleSelect: (id) =>
    set((s) => {
      if (!s.objects.some((o) => o.id === id)) return s;
      return {
        selection: s.selection.includes(id)
          ? s.selection.filter((x) => x !== id)
          : [...s.selection, id],
      };
    }),
  clearSelection: () => set({ selection: [] }),
  gestureActive: false,
  setGestureActive: (gestureActive) => set({ gestureActive }),
  areaSelect: false,
  setAreaSelect: (areaSelect) => set({ areaSelect }),
  multiSelect: false,
  lockAxis: false,
  setLockAxis: (lockAxis) => set({ lockAxis }),
  freeResize: false,
  setFreeResize: (freeResize) => set({ freeResize }),
  duplicateInPlace: () => {
    const s = get();
    const src = s.objects.filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden);
    if (src.length === 0 || s.objects.length >= MAX_CANVAS_OBJECTS) return [];
    const srcIds = new Set(src.map((o) => o.id));
    const wholeGroups = new Set(
      [...new Set(src.map(groupIdOf).filter((g): g is string => !!g))].filter((g) =>
        s.objects.filter((x) => groupIdOf(x) === g).every((x) => srcIds.has(x.id))
      )
    );
    const dupes = prepareInsert(src, s.objects, { dx: 0, dy: 0, wholeGroups, room: MAX_CANVAS_OBJECTS - s.objects.length });
    set({ objects: [...s.objects, ...dupes], selection: dupes.map((d) => d.id) });
    return dupes.map((d) => d.id);
  },
  setMultiSelect: (multiSelect) => set({ multiSelect }),
  textEditing: false,
  dockOpen: true,
  setDockOpen: (dockOpen) => set({ dockOpen }),
  rotateMode: false,
  setRotateMode: (rotateMode) =>
    set((s) => (s.rotateMode === rotateMode ? s : { rotateMode })),
  nodeHandlesAll: false,
  setNodeHandlesAll: (nodeHandlesAll) => set({ nodeHandlesAll }),
  nodeSelInfo: null,
  setNodeSelInfo: (nodeSelInfo) => set({ nodeSelInfo }),
  nodeSnap: true,
  setNodeSnap: (nodeSnap) => set({ nodeSnap }),
  smartSources: DEFAULT_SMART_SOURCES,
  setSmartSources: (patch) => set((s) => ({ smartSources: { ...s.smartSources, ...patch } })),
  eyeSize: 1,
  setEyeSize: (eyeSize) => set({ eyeSize }),
  eyeLast: null,
  setEyeLast: (eyeLast) => set({ eyeLast }),
  dockTab: "jimoo",
  setDockTab: (dockTab) => set({ dockTab }),
  photosQuery: null,
  openPhotos: (q) =>
    set((s) => ({
      dockTab: "photos",
      ...(typeof q === "string" ? { photosQuery: { q: q.trim().slice(0, 100), n: (s.photosQuery?.n ?? 0) + 1 } } : null),
    })),
  pickColor: (hex, swap) => {
    if (!isPickHex(hex)) return;
    const paint = normPickHex(hex);
    const st = get();
    const channel = swap ? (st.colorTarget === "fill" ? "stroke" : "fill") : st.colorTarget;
    const before = st.objects;
    st.applyColor(paint, channel);
    if (!st.gestureActive && !sameObjects(before, get().objects)) st.pushHistory(before);
    set({ eyeLast: paint });
  },
  pickStyle: (srcId) => {
    const st = get();
    const src = st.objects.find((o) => o.id === srcId);
    if (!src || src.hidden) return;
    const targets = new Set(
      st.objects
        .filter((o) => inSel(st.selection, o.id) && o.id !== srcId && !o.locked && !o.hidden)
        .map((o) => o.id),
    );
    const ink = objectPaintHex(src);
    if (targets.size === 0) {
      // nothing to paint: the source's look becomes the default for new objects
      const fill = typeof src.fill === "string" ? src.fill : src.fill.stops[0]?.color;
      const strokeOnly = src.kind === "line" || (src.kind === "path" && !isClosedPath(src.d));
      set({
        ...(src.kind !== "image" && !strokeOnly && isPickHex(fill) ? { fill: normPickHex(fill) } : null),
        ...(src.kind !== "image"
          ? { stroke: src.stroke === "transparent" ? "none" : src.stroke, strokeWidth: src.strokeWidth }
          : null),
        opacity: src.opacity,
        eyeLast: ink,
      });
      return;
    }
    const before = st.objects;
    const objects = before.map((o) => (targets.has(o.id) ? transferStyle(src, o) : o));
    if (sameObjects(before, objects)) {
      set({ eyeLast: ink });
      return;
    }
    if (!st.gestureActive) st.pushHistory(before);
    set((s) => ({
      objects,
      eyeLast: ink,
      recents: ink ? [ink, ...s.recents.filter((c) => c.toLowerCase() !== ink)].slice(0, 6) : s.recents,
    }));
  },
  checkpoint: () =>
    set((s) => ({
      past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
      pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
      future: [],
      futurePage: [],
    })),
  // agent loop: collapse every history entry pushed since `keep` into the
  // single pre-project snapshot, so one Ctrl+Z removes the whole project.
  // keep = past.length captured before the loop's first mutation.
  squashProjectHistory: (keep: number) =>
    set((s) => ({
      past: s.past.length > keep ? s.past.slice(0, keep + 1) : s.past,
      pastPage: s.pastPage.length > keep ? s.pastPage.slice(0, keep + 1) : s.pastPage,
      future: [],
      futurePage: [],
    })),
  // push a caller-owned snapshot (gestures that manage their own history)
  pushHistory: (snapshot) =>
    set((s) => ({
      past: [...s.past, clone(snapshot)].slice(-HISTORY_LIMIT),
      pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
      future: [],
      futurePage: [],
    })),
  moveSelection: (dx, dy) =>
    set((s) => {
      // Frame-follow: contents of moved frames ride the same delta (grouped
      // move), unless explicitly selected themselves (double-move guard lives
      // in clipFollowSet). No history push here — callers checkpoint.
      const explicit = new Set(
        s.objects
          .filter((o) => inSel(s.selection, o.id) && !o.locked && !o.hidden)
          .map((o) => o.id)
      );
      if (explicit.size === 0) return s;
      const follow = clipFollowSet(s.objects, explicit);
      return {
        objects: s.objects.map((o) =>
          explicit.has(o.id) || follow.has(o.id)
            ? { ...o, x: o.x + dx, y: o.y + dy }
            : o
        ),
      };
    }),
  setObjectPosition: (id, x, y) =>
    set((s) => {
      const o = s.objects.find((v) => v.id === id);
      if (!o || o.locked || o.hidden) return s;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return s;
      const dx = x - o.x, dy = y - o.y;
      if (dx === 0 && dy === 0) return s;
      const follow = clipFollowSet(s.objects, [id]);
      return {
        objects: s.objects.map((v) =>
          v.id === id
            ? { ...v, x, y }
            : follow.has(v.id)
              ? { ...v, x: v.x + dx, y: v.y + dy }
              : v
        ),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: [],
        futurePage: [],
      };
    }),
  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const prev = clone(s.past[s.past.length - 1]);
      const prevPage = s.pastPage.length > 0 ? s.pastPage[s.pastPage.length - 1] : s.page;
      const alive = new Set(prev.map((o) => o.id));
      return {
        objects: prev,
        page: { ...prevPage },
        layoutBlueprint: blueprintAcrossPage(s.layoutBlueprint, s.page, prevPage),
        selection: s.selection.filter((id) => alive.has(id)),
        past: s.past.slice(0, -1),
        pastPage: s.pastPage.slice(0, -1),
        future: [clone(s.objects), ...s.future].slice(0, HISTORY_LIMIT),
        futurePage: [{ ...s.page }, ...s.futurePage].slice(0, HISTORY_LIMIT),
      };
    }),
  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const [nextRaw, ...rest] = s.future;
      const [nextPageRaw, ...restPage] = s.futurePage;
      const next = clone(nextRaw);
      const alive = new Set(next.map((o) => o.id));
      return {
        objects: next,
        page: nextPageRaw ? { ...nextPageRaw } : s.page,
        layoutBlueprint: nextPageRaw ? blueprintAcrossPage(s.layoutBlueprint, s.page, nextPageRaw) : s.layoutBlueprint,
        selection: s.selection.filter((id) => alive.has(id)),
        past: [...s.past, clone(s.objects)].slice(-HISTORY_LIMIT),
        pastPage: [...s.pastPage, { ...s.page }].slice(-HISTORY_LIMIT),
        future: rest,
        futurePage: restPage,
      };
    }),

  setColorTarget: (colorTarget) => set({ colorTarget }),
  // Live apply: no history push. Callers checkpoint() once per gesture.
  // Invisible channels reroute exactly like the ColorBar effTarget:
  // lines/open paths have no fill. Text has no inline stroke: the stroke
  // channel paints its outline instead (and enables outlineOn).
  applyColor: (hex, channel) =>
    set((s) => {
      const target = channel ?? s.colorTarget;
      // total input: non-string paints (AI/color-bar garbage) must say why,
      // never throw out of the store.
      if (typeof hex !== "string") {
        return { jimooError: "invalid color" } as Partial<DocState>;
      }
      const norm = (v: string) =>
        v.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3").toLowerCase();
      const okHex = /^#([0-9a-f]{6})$/i.test(norm(hex));
      const allowed = hex === "none" || hex === "transparent";
      if (!okHex && !allowed) {
        return { jimooError: `invalid color ${hex}` } as Partial<DocState>;
      }
      const paint = okHex ? norm(hex) : hex;
      // the page itself is selected: Fill paints its background, Stroke its
      // border (the defaults for new shapes stay as they are)
      if (s.pageSelected && s.selection.length === 0) {
        const page: Page = { ...s.page };
        if (target === "fill") {
          if (!okHex) return s; // a page background is always a colour
          if (paint === PAGE_FILL) delete page.fill;
          else page.fill = paint;
        } else if (!okHex) {
          delete page.stroke;
          delete page.strokeWidth;
        } else {
          page.stroke = paint;
          if (!page.strokeWidth) page.strokeWidth = 2;
        }
        return {
          page,
          dirty: true,
          recents: okHex ? [paint, ...s.recents.filter((c) => c.toLowerCase() !== paint)].slice(0, 6) : s.recents,
        };
      }
      const selObjs = s.objects.filter((o) => inSel(s.selection, o.id));
      const allLines = selObjs.length > 0 && selObjs.every((o) => o.kind === "line");
      const allOpenPath =
        selObjs.length > 0 &&
        selObjs.every((o) => o.kind === "path" && !isClosedPath(o.d ?? ""));
      const key =
        (allOpenPath || allLines) && target === "fill"
          ? "stroke"
            : target === "fill"
              ? "fill"
              : "stroke";
      const isColor = okHex;
      const hollow = (v: string) => v === "none" || v === "transparent";
      let paintsFill = false;
      let paintsStroke = false;
      const objects =
        s.selection.length === 0
          ? s.objects
          : s.objects.map((o) =>
              inSel(s.selection, o.id) && !o.locked && !o.hidden && o.kind !== "image"
                ? o.kind === "line"
                  ? (paintsStroke = true, { ...o, stroke: paint })
                  : o.kind === "text"
                    ? key === "fill"
                      ? (paintsFill = true, { ...o, fill: paint } as VecObject)
                      : (
                          paintsStroke = true,
                          // stroke channel on text = its outline; picking a
                          // visible color turns the outline on, none turns it off
                          { ...o, stroke: paint, outlineOn: !hollow(paint) } as VecObject
                        )
                    : o.kind === "path" && !isClosedPath(o.d ?? "") && key === "fill"
                      ? (paintsStroke = true, { ...o, stroke: paint } as VecObject)
                      : (key === "fill" ? (paintsFill = true) : (paintsStroke = true),
                    ({
                      ...o,
                      [key]: paint,
                      // repainting a hollow stroke restores a visible width
                      ...(key === "stroke" && hollow(o.stroke) && o.strokeWidth === 0
                        ? { strokeWidth: s.strokeWidth || 2 }
                        : null),
                    } as VecObject))
                : o
            );
      return {
        ...(paintsFill ? { fill: paint } : null),
        ...(paintsStroke ? { stroke: paint } : null),
        ...(s.selection.length === 0
          ? target === "fill"
            ? { fill: paint }
            : { stroke: paint }
          : null),
        objects,
        recents: isColor
          ? [paint, ...s.recents.filter((c) => c.toLowerCase() !== paint)].slice(0, 6)
          : s.recents,
      };
    }),
  // Canonical "no outline": stroke none + width 0 together. Caller checkpoints.
  // Selection-only: with nothing selected it leaves future objects alone.
  // Text joins in too: outlineOn is dropped along with the stroke.
  clearOutline: () =>
    set((s) => {
      if (s.pageSelected && s.selection.length === 0) {
        if (!s.page.stroke && !s.page.strokeWidth) return s;
        const { stroke: _s, strokeWidth: _w, ...page } = s.page;
        void _s; void _w;
        return { page, dirty: true };
      }
      if (s.selection.length === 0) return s;
      const targets = s.objects.filter(
        (o) => inSel(s.selection, o.id) && !o.locked && !o.hidden && o.kind !== "image"
      );
      if (targets.length === 0) return s;
      const ids = new Set(targets.map((o) => o.id));
      return {
        stroke: "none",
        strokeWidth: 0,
        objects: s.objects.map((o) =>
          ids.has(o.id)
            ? o.kind === "text"
              ? ({ ...o, stroke: "none", strokeWidth: 0, outlineOn: false } as VecObject)
              : ({ ...o, stroke: "none", strokeWidth: 0 } as VecObject)
            : o
        ),
      };
    }),
  setOpacity: (opacity) =>
    set((s) => {
      if (s.selection.length === 0) return { opacity };
      return {
        opacity,
        objects: s.objects.map((o) =>
          inSel(s.selection, o.id) && !o.locked && !o.hidden ? { ...o, opacity } : o
        ),
      };
    }),
  // Live apply: no history push. Callers checkpoint() once per gesture.
  // Images carry no stroke: selection-only width edits skip them.
  setStrokeWidth: (strokeWidth) =>
    set((s) => ({
      strokeWidth,
      objects:
        s.selection.length === 0
          ? s.objects
          : s.objects.map((o) =>
              inSel(s.selection, o.id) && !o.locked && !o.hidden && o.kind !== "image"
                ? { ...o, strokeWidth }
                : o
            ),
    })),
  setJimooPalette: (jimooPalette) => set({ jimooPalette }),
}));

export const selectedObjects = (s: DocState): VecObject[] =>
  s.objects.filter((o) => inSel(s.selection, o.id));

/**
 * History anchors for "squash everything since here into one undo step".
 * The stack is capped at HISTORY_LIMIT and shifts left as entries arrive, so
 * a recorded LENGTH goes stale on a full stack (nothing squashed, or a
 * mid-operation snapshot kept). Anchor on the top entry's identity instead.
 */
export interface HistoryAnchor { marker: VecObject[][][number] | undefined; len: number }
export function historyAnchor(): HistoryAnchor {
  const past = useDoc.getState().past;
  return { marker: past[past.length - 1], len: past.length };
}
export function squashSince(a: HistoryAnchor) {
  const past = useDoc.getState().past;
  let keep: number;
  if (a.marker === undefined) keep = Math.min(a.len, past.length);
  else {
    const at = past.lastIndexOf(a.marker);
    keep = at >= 0 ? at + 1 : 0;
  }
  useDoc.getState().squashProjectHistory(keep);
}

// ---------- glide hook (feel layer, tasks/plan-2026-11-02-feel.md FX.9–FX.12) ----------
// Changes you didn't drag — undo/redo, align, distribute, duplicate, paste,
// delete, group, AI inserts — run through a hook the canvas installs: it can
// capture the before/after state and animate the difference (FLIP). Without
// the canvas (tests, server) the hook just applies the change.
export interface GlideOpts {
  /** new objects appear one after another (AI builds, batch inserts) */
  stagger?: boolean;
  /** flash the selection once (group / ungroup) */
  flash?: boolean;
}
type GlideRun = <T>(apply: () => T, opts?: GlideOpts) => T;
let glideHook: GlideRun = (apply) => apply();
export function setGlideHook(fn: GlideRun | null) {
  glideHook = fn ?? ((apply) => apply());
}
/** Run a document change through the glide hook (for changes made with setState directly). */
export function withGlide<T>(apply: () => T, opts?: GlideOpts): T {
  return glideHook(apply, opts);
}
{
  const st = useDoc.getState();
  const wrap = (k: keyof DocState, opts?: GlideOpts) => {
    const orig = st[k] as unknown as (...a: unknown[]) => unknown;
    useDoc.setState({ [k]: (...a: unknown[]) => glideHook(() => orig(...a), opts) } as Partial<DocState>);
  };
  for (const k of ["undo", "redo", "alignSelection", "distributeSelection", "duplicateSelection", "pasteClipboard", "deleteSelection"] as const) wrap(k);
  wrap("groupSelection", { flash: true });
  wrap("ungroupSelection", { flash: true });
  wrap("addObjects", { stagger: true });
  wrap("commitProject", { stagger: true });
}

// The page selection is a single-subject state: selecting anything else, or a
// new document, ends it (every selection path, not just the canvas clicks).
useDoc.subscribe((s, prev) => {
  if (s.pageSelected && (s.selection.length > 0 || s.docGen !== prev.docGen)) useDoc.setState({ pageSelected: false });
});