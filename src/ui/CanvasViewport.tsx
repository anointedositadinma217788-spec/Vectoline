import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openDesignFile, looksLikePdf } from "../fileengine/open";
import { useDoc, HISTORY_LIMIT, flashStatus, landsIn, type Page, type ToolId } from "../store/doc";
import { uid, isPlainPolylineD, freehandToPath, spiralPoints, bezierToPath, parsePathPoints, transformObject, editablePathNodes, renormPath, shapeToPath, isClosedPath, sanitizeCreation, polygonPoints, starPoints, insertNodeMidpoint, insertNodeAtT, setNodesType, deleteNodesKeepShape, duplicateNodes, joinNodes, alignNodes, reversePathNodes, dragSegment, pathNodeWorld, worldToPathLocal, snapWorldPoint, nodeTypeOf, type BezNode, type Box, type PathObj, type VecObject } from "../canvas/types";
import { alignedBoxX, syncTextBox, LINE_H, lineHeightOf, fontCss, nearestWeight, fontWeights, applySpanStyle, remapSpansAfterEdit, styleAt, type SpanPatch } from "../canvas/text";
import { caretLayout, caretRect, indexAtPoint, lineEdge, selectionRects, verticalMove, wordAt } from "../canvas/textCaret";
import FontPicker from "./FontPicker";
import { useBgRemoval } from "../bgremove/store";
import { removeBackgrounds } from "../bgremove/run";
import { openImageEditor } from "../imageedit/store";
import { clipFollowLeaders, clipFollowSet, clipPickTarget, clipRefOf, isClipFrame, MAX_FRAME_CONTENTS, nestInto, nestManyError, visibleBBox, worldBBox } from "../canvas/clip";
// MARQUEE-LAYER: additive object rubber-band selection (Task 1). Pure geometry
// lives in src/selection/marquee.ts; this file only hosts refs/state/hooks.
import { MARQUEE_MIN_PX, marqueeWorldFromScreen, mergeMarqueeSelection, pickInMarquee, screenDragDist } from "../selection/marquee";
// GROUP-LAYER: flat logical groups (Task 2). Pure helpers in
// src/groups/groups.ts; store actions live in src/store/doc.ts.
import { expandToGroups, groupIdOf, memberIds } from "../groups/groups";
import SelectionBox, { type ScaleHandle, scaleCursor } from "../canvas/SelectionBox";
import { CURSOR, objectCursor, toolCursor } from "../canvas/cursors";
import NodeOverlay from "../canvas/NodeOverlay";
import { resizeBox } from "../canvas/resizeBox";
import ContextMenu, { type CtxItem } from "./ContextMenu";
import { attachSelectionToPath, releaseSelectionTextPath } from "../canvas/textPath";
import { createOutlines } from "../canvas/outlineCommand";
import { serialize, parseClip, CLIP_HEADER } from "../canvas/clipboard";
import { isValidObjectList, saveProject, saveVLFile } from "../store/persist";
import { text as makeText } from "../canvas/templates/helpers";
import { blueprintGeometry } from "../layout/blueprint";
import { collectTargets, selectionBox, snapMove, type SmartResult, type SmartTargets } from "../canvas/smart";
import { buildSampler, refineSample, rgbToHex, sampleAt, type Sampler } from "../canvas/eyedropper";
import { setting, useSettings } from "../settings/store";
import { encodeForEmbed, fillShapeWithImage, insertImage, photoTargetFor, replaceImage } from "../canvas/insertImage";
import { SVG_MAX_BYTES } from "../canvas/pathData";
import { PHOTO_DND_TYPE, parseDroppedPhoto, photoSource, trackPhotoUse } from "../stock/unsplash";
import { SEL, SEL_FILL, SEL_FILL_SOFT, HANDLE } from "../canvas/selColor";
import { pageBorderRect, pageFill } from "../canvas/pagePaint";
import { copyText } from "./copyText";
import { useViewport, viewport } from "./viewport";
import { LONG_PRESS_MS, LONG_PRESS_SLOP, MOUSE_MULTI_CLICK_MS, MOUSE_MULTI_CLICK_SLOP, TapCounter, isTap, pinchStep, pressMoved, touchBusy } from "../canvas/gestures";
import { flushSync } from "react-dom";
import { transientEligible, useGesture } from "../canvas/gesture";
import SmartHintLayer from "../canvas/SmartHintLayer";
import { HoverOutline, ReadoutPill, RotationDial } from "../canvas/FeelOverlays";
import { SPRING, motionLevel, springStep, animate, tween, DUR, claimNode, releaseNode, stopNode } from "../canvas/motion";
import { cameraToFit, queueZoom, wheelIntent, wheelZoomFactor } from "../canvas/camera";
import { withHysteresis, type HeldSnap } from "../canvas/smart";
import { aspectNotch, angleNotch } from "../canvas/resizeBox";
import { installGlide } from "../canvas/glide";
import { DefsLayer, ObjectsLayer } from "../canvas/ObjectsLayer";
import { applyBlur, applyShadow, blurRadiusForClick, shadowForClick } from "../canvas/effects";
import { useCommitCounter } from "./PerfMeter";
import { guideAtBox, nearestGuide } from "../canvas/rulers";
import GuidesLayer from "../canvas/GuidesLayer";
import Rulers, { rulerSize, toggleRulers, useRulersVisible } from "./Rulers";
import { CANVAS_CMD_EVENT, type CanvasCmd } from "./canvasCommands";
import TouchActions from "./TouchActions";
import ZoomPill from "./ZoomPill";
import EffectsControl from "./EffectsControl";
import HistoryPill from "./HistoryPill";
import PrismColorInput from "./PrismColor";
import PrismSelect from "./PrismSelect";

const GRID = 24;

// visible world rect (with margin) for the grid: constant raster cost at any zoom
function visibleWorld(camera: { x: number; y: number; zoom: number }, vw: number, vh: number) {
  const m = 48;
  return {
    x: (0 - camera.x) / camera.zoom - m,
    y: (0 - camera.y) / camera.zoom - m,
    w: vw / camera.zoom + m * 2,
    h: vh / camera.zoom + m * 2,
  };
}
/** Focus tool ring: Gimoo violet (distinct from the cyan selection) */
const AI_FOCUS_COL = "#d853b1"; // orchid: distinct from violet selection
// tools that select/move objects like the Move tool (Smart adds snapping)
const SELECT_TOOLS: ToolId[] = ["move", "layout", "smart"];
const SMART_COLOR = "#f0388f";
const DRAW_TOOLS: ToolId[] = ["rect", "ellipse", "line", "polygon", "star", "spiral", "text", "pen"];

interface Preview { x0: number; y0: number; x1: number; y1: number; shift: boolean }

// eraser helpers (module scope: pure geometry)
function sampleNodes(nodes: BezNode[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (i === 0) {
      out.push({ x: nodes[0].x, y: nodes[0].y });
      continue;
    }
    const p = nodes[i - 1], c = nodes[i];
    // one handle is a curve too (matches bezierToPath)
    if (p.h2 || c.h1) {
      const c1x = p.x + (p.h2?.x ?? 0), c1y = p.y + (p.h2?.y ?? 0);
      const c2x = c.x + (c.h1?.x ?? 0), c2y = c.y + (c.h1?.y ?? 0);
      for (let k = 1; k <= 12; k++) {
        const t = k / 12, u = 1 - t;
        out.push({
          x: u * u * u * p.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * c.x,
          y: u * u * u * p.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * c.y,
        });
      }
    } else {
      out.push({ x: c.x, y: c.y });
    }
  }
  return out;
}

/** Subdivide a polyline so no step exceeds `step` (capped point count): the
 *  eraser hit-tests sample points, so long straight runs need inner ones. */
function densify(pts: { x: number; y: number }[], step: number): { x: number; y: number }[] {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const st = Math.max(step, total / 4000);
  const out = pts.length ? [pts[0]] : [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / st));
    for (let j = 1; j <= k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k });
  }
  return out;
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Resize ONE rotated object in its own frame. Its handles are drawn on that
 * rotated frame, so the handle is already local: rotate the drag delta into
 * the frame, resize there, then re-anchor so the opposite edge (or the
 * centre, with Alt) stays put in world space despite the centre pivot moving.
 */
function resizeRotated(
  o: VecObject, handle: ScaleHandle, dx: number, dy: number, uniform: boolean, symmetric: boolean
): VecObject {
  const a = (o.rotation * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const toLocal = (x: number, y: number) => ({ x: x * cos + y * sin, y: -x * sin + y * cos });
  const toWorld = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  const ld = toLocal(dx, dy);
  const lb = { x: o.x, y: o.y, w: o.w, h: o.h };
  const { box: nb, mx, my } = resizeBox(lb, handle, ld.x, ld.y, uniform, symmetric);
  // anchor fraction: the edge opposite the handle (mirrors swap sides)
  const ax0 = symmetric ? 0.5 : sx > 0 ? 0 : sx < 0 ? 1 : 0.5;
  const ay0 = symmetric ? 0.5 : sy > 0 ? 0 : sy < 0 ? 1 : 0.5;
  const ax1 = mx ? 1 - ax0 : ax0, ay1 = my ? 1 - ay0 : ay0;
  const world = (b: Box, fx: number, fy: number) => {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const r = toWorld(b.x + fx * b.w - cx, b.y + fy * b.h - cy);
    return { x: cx + r.x, y: cy + r.y };
  };
  const before = world(lb, ax0, ay0), after = world(nb, ax1, ay1);
  const placed = { ...nb, x: nb.x + before.x - after.x, y: nb.y + before.y - after.y };
  // local-frame flip: the object mirrors along its own axis, angle unchanged
  return { ...transformObject({ ...o, rotation: 0 } as VecObject, lb, placed, { mx, my }), rotation: o.rotation } as VecObject;
}

/** Shift constraint for drag-created shapes: squares, or 45° lines. */
function constrainDrag(tool: ToolId, x0: number, y0: number, x1: number, y1: number, shift: boolean) {
  if (!shift) return { x1, y1 };
  if (tool === "line") {
    const dx = x1 - x0, dy = y1 - y0;
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const len = Math.hypot(dx, dy);
    return { x1: x0 + Math.cos(ang) * len, y1: y0 + Math.sin(ang) * len };
  }
  const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return { x1: x0 + Math.sign(x1 - x0 || 1) * s, y1: y0 + Math.sign(y1 - y0 || 1) * s };
}

/**
 * preventDefault on canvas presses also cancels the browser's focus change,
 * so a panel field kept focus: Delete/arrows/Ctrl+V went to the field, and a
 * half-typed value later blurred onto the NEXT selected object. Blur fields
 * outside the canvas (this commits them to the object they were meant for).
 */
function releaseFieldFocus() {
  const ae = document.activeElement as HTMLElement | null;
  if (!ae || ae === document.body || ae.closest(".vl-canvas")) return;
  if (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT" || ae.isContentEditable) ae.blur();
}

/** The zoom an ObjectNode renders with. Only selection chrome, guides and the
 *  fat hit-strokes of lines/open paths/path text depend on zoom: everything
 *  else gets a constant, so a zoom frame skips re-rendering it (memo). Those
 *  hit-strokes take zoom in √2 steps — a padded click target needn't track
 *  every frame. */

export default function CanvasViewport() {
  const camera = useDoc((s) => s.camera);
  const tool = useDoc((s) => s.tool);
  const showGrid = useSettings((s) => s.values["canvas.grid"]);
  const gridStrength = useSettings((s) => s.values["canvas.gridStrength"]);
  const objects = useDoc((s) => s.objects);
  // images whose background is being removed get a shimmer on the canvas
  const bgJobs = useBgRemoval((s) => s.jobs);
  const selection = useDoc((s) => s.selection);
  const page = useDoc((s) => s.page);
  const pageSelected = useDoc((s) => s.pageSelected);
  // Per-document render data, rebuilt only when objects/page change — never
  // on a pan/zoom/hover frame. visibleBBox did a linear find per object per
  // render (O(n²): ~4M comparisons a frame at 2000 objects), and the defs
  // strings were re-serialized every frame.
  const selectedIds = useMemo(() => new Set(selection), [selection]);
  const layoutBlueprint = useDoc((s) => s.layoutBlueprint);
  const setCursor = useDoc((s) => s.setCursor);
  const zoomAt = useDoc((s) => s.zoomAt);

  const boxRef = useRef<HTMLElement>(null);
  // ---------- touch layer (see the "touch layer" effect below) ----------
  const vp = useViewport();
  const coarse = vp.coarse;
  /** every pointer currently down on the canvas, with where it began */
  const pointersRef = useRef(new Map<number, { x: number; y: number; sx: number; sy: number; t: number; type: string }>());
  /** two-finger pinch in flight: the pointer ids and their last applied positions */
  const pinchRef = useRef<{ a: number; b: number; la: { x: number; y: number }; lb: { x: number; y: number } } | null>(null);
  /** after a pinch or long-press, a finger that stays down must not start a new gesture */
  const pinchBlockRef = useRef(false);
  const lastPointerTypeRef = useRef("mouse");
  /** click count of the current press (pointer events have no usable detail) */
  const clickCountRef = useRef(1);
  const tapCounterRef = useRef(new TapCounter());
  const mouseCounterRef = useRef(new TapCounter(MOUSE_MULTI_CLICK_MS, MOUSE_MULTI_CLICK_SLOP));
  /** the pointer that started the current canvas gesture: other pointers'
   *  moves/ups (a second finger tapping a button elsewhere) never drive it */
  const ownerRef = useRef<number | null>(null);
  /** touch: one-shot press actions (eyedropper, break, image picker, text
   *  editor, node conversion) run on the tap's release, never on the first
   *  finger of a pinch (and the release carries the user activation the file
   *  picker and the keyboard need) */
  const deferTapRef = useRef<(() => void) | null>(null);
  /** bezier node count when the current touch began (a pinch keeps the path) */
  const bezLenAtDownRef = useRef(0);
  const trimBezierRef = useRef<(n: number) => void>(() => {});
  const clearNodeSelRef = useRef<() => void>(() => {});
  const runOrDefer = (fn: () => void) => {
    if (lastPointerTypeRef.current === "touch") deferTapRef.current = fn;
    else fn();
  };
  const longPressRef = useRef<{ id: number; timer: number } | null>(null);
  /** a one-finger press on empty canvas: a tap (no travel) clears the selection */
  const touchTapClearRef = useRef(false);
  const cancelGestureRef = useRef<() => unknown>(() => {});
  /** onPageAt for the touch layer's mount-time listeners */
  const onPageAtRef = useRef<(clientX: number, clientY: number) => boolean>(() => false);
  const openCtxAtRef = useRef<(target: Element | null, x: number, y: number) => void>(() => {});
  const handleDoubleRef = useRef<(target: Element | null, x: number, y: number) => void>(() => {});
  const canvasCmdRef = useRef<(cmd: CanvasCmd) => void>(() => {});
  const panRef = useRef<{ sx: number; sy: number; cx: number; cy: number } | null>(null);
  const createRef = useRef<{ sx: number; sy: number; wx: number; wy: number } | null>(null);
  const dragRef = useRef<{
    sx: number; sy: number;
    orig: Map<string, { x: number; y: number }>;
    wasSelected: boolean; moved: boolean;
    /** what a plain click (no drag) narrows the selection to */
    clicked: string[];
    /** dragged set's box at press: Shift snaps its edge onto the grid */
    box: Box | null;
    snapshot: VecObject[];
    // smart tool: targets collected once at press, and the dragged box
    smart?: { targets: SmartTargets; box: Box };
    /** shown by translating the dragged elements (no document write per frame) */
    transient: boolean;
    /** last applied offset (committed on release) */
    lastDx: number;
    lastDy: number;
    /** DOM nodes translated during the move (dragged objects + selection box) */
    nodes: Element[] | null;
    /** snap lines held by hysteresis, and whether any is engaged (haptic on engage) */
    held?: HeldSnap;
    engaged?: boolean;
    /** pointer offset without snapping, and the snap correction on top */
    rawDx?: number;
    rawDy?: number;
    snapDx?: number;
    snapDy?: number;
    /** feel layer state while the drag animator runs */
    visual?: { gx: number; gvx: number; gy: number; gvy: number; s: number; sv: number; t: number; tv: number; vx: number; prevRaw: number; running: boolean };
  } | null>(null);
  const resizeRef = useRef<{
    handle: ScaleHandle; sx: number; sy: number;
    box: Box; objs: VecObject[]; snapshot: VecObject[]; moved: boolean;
    /** several objects incl. text: every handle scales proportionally */
    keepAspect: boolean;
    /** NestClip: contents of resized frames (they scale with the frame) */
    followers: VecObject[];
  } | null>(null);
  const rotateRef = useRef<{
    px: number; py: number; startAngle: number;
    startRot: Map<string, number>;
    origPos: Map<string, { x: number; y: number }>;
    // frame-follow: follower id -> top-left origin, plus its leader's id.
    // Each tick the follower slides by its leader's center delta; its own
    // rotation is never touched (center-slide, not orbit).
    followOrig: Map<string, { x: number; y: number }>;
    followLeader: Map<string, string>;
    snapshot: VecObject[]; moved: boolean;
  } | null>(null);
  const pivotDragRef = useRef(false);
  const rotateModeRef = useRef(false);
  const penRef = useRef<{ x: number; y: number }[]>([]);
  const zoomRef = useRef<{ sx: number; sy: number } | null>(null);
  const bezHoldRef = useRef<{ index: number } | null>(null);
  const bezLiveRef = useRef<BezNode[]>([]);
  const eraserRef = useRef<{
    pts: { x: number; y: number }[];
    radius: number;
    snapshot: VecObject[];
  } | null>(null);
  const imageFileRef = useRef<HTMLInputElement>(null);
  const imageAtRef = useRef<{ x: number; y: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  // Alt held: distance labels + Alt-hover measuring (rulers on)
  const [altHeld, setAltHeld] = useState(false);
  const [measureHover, setMeasureHover] = useState<string | null>(null);
  const rulersVisible = useRulersVisible();
  const gestureActiveNow = useDoc((s) => s.gestureActive);
  const measureModeNow = useDoc((s) => s.measureMode);
  const measureTargetNow = useDoc((s) => s.measureTarget);
  const aiFocusNow = useDoc((s) => s.aiFocus);
  const rulersVisibleRef = useRef(rulersVisible);
  useEffect(() => {
    rulersVisibleRef.current = rulersVisible;
  }, [rulersVisible]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.key === "Alt") setAltHeld(true); };
    const up = (e: KeyboardEvent) => { if (e.key === "Alt") { setAltHeld(false); setMeasureHover(null); } };
    const blur = () => { setAltHeld(false); setMeasureHover(null); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const [panning, setPanning] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [penLive, setPenLive] = useState<{ x: number; y: number }[]>([]);
  const [zoomBox, setZoomBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [bezLive, setBezLive] = useState<BezNode[]>([]);
  const [bezRubber, setBezRubber] = useState<{ x: number; y: number } | null>(null);
  const [eraserLive, setEraserLive] = useState<{ x: number; y: number }[]>([]);
  const [editing, setEditing] = useState<{
    id: string; draft: string; fresh: boolean; checkpointed: boolean;
  } | null>(null);
  const editingRef = useRef<typeof editing>(null);
  const [nodeSel, setNodeSel] = useState<{ objId: string; idx: number[] } | null>(null);
  const nodeSelRef = useRef<typeof nodeSel>(null);
  const deleteNodesRef = useRef<(keepShape: boolean) => boolean>(() => false);
  // node-op dispatcher for the options bar (options bar → canvas event bridge)
  const nodeOpRef = useRef<(op: string | { op: string; x?: number | null; y?: number | null }) => void>(() => {});
  // rubber-band selection of nodes (node tool)
  const [nodeMarquee, setNodeMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const nodeMarqueeRef = useRef<{ sx: number; sy: number; add: boolean; base: number[] } | null>(null);
  // MARQUEE-LAYER: object rubber-band selection (move/layout tools, empty canvas).
  // Screen-px rect mirrors nodeMarquee/zoomBox; selection commits on release.
  const [objMarquee, setObjMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const objMarqueeRef = useRef<{ sx: number; sy: number; add: boolean; base: string[] } | null>(null);
  // segment dragging: the segment follows the cursor (Phase 4)
  const segDragRef = useRef<{
    objId: string; si: number; orig: BezNode[]; snapshot: VecObject[];
    moved: boolean; sx: number; sy: number;
  } | null>(null);
  // snapping indicator: world point where a node just snapped (Phase 5)
  const [snapHint, setSnapHint] = useState<{ x: number; y: number } | null>(null);
  // smart tool: guides + equal-gap markers for the drag in flight
  // the handle being dragged: pressed look, its opposite drawn as the anchor
  const [activeHandle, setActiveHandle] = useState<ScaleHandle | "rotate" | null>(null);
  // a notch (aspect / angle) engaged on the last frame: haptic tick only on engage
  const notchRef = useRef(false);
  // <html data-motion>: CSS effects (handle pop, hover grow, lift shadow) follow the Motion setting
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.motion = motionLevel();
    };
    apply();
    const un = useSettings.subscribe(apply);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", apply);
    return () => {
      un();
      mq?.removeEventListener?.("change", apply);
    };
  }, []);
  // changes you didn't drag (undo, align, paste, AI builds…) glide instead of teleporting
  useEffect(() => installGlide(() => boxRef.current), []);
  // snap lines live in the gesture store: a changing hint re-renders SmartHintLayer, not the canvas
  const setSmartHint = (r: SmartResult | null) => useGesture.getState().setSnap(r);
  useCommitCounter("Canvas");
  const nodeDragRef = useRef<{
    objId: string; idx: number[]; orig: BezNode[]; snapshot: VecObject[]; moved: boolean;
    sx: number; sy: number;
    /** node-snap targets, built once per drag (other paths can't move mid-drag) */
    snapTargets?: { x: number; y: number }[];
  } | null>(null);
  const handleDragRef = useRef<{
    objId: string; index: number; which: "h1" | "h2";
    orig: BezNode[]; snapshot: VecObject[]; moved: boolean;
    sx: number; sy: number;
  } | null>(null);
  // rotate-handle mode lives in the store so the options bar can drive it too
  const rotateMode = useDoc((s) => s.rotateMode);
  const spiralTurns = useDoc((s) => s.toolOpts.spiralTurns);
  const nodeHandlesAll = useDoc((s) => s.nodeHandlesAll);
  const [pivot, setPivot] = useState<{ x: number; y: number } | null>(null);
  const [dragCursor, setDragCursor] = useState<string | null>(null);
  // right-click context menu (tool- and target-aware, see openContextMenu)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: CtxItem[] } | null>(null);
  // NestClip targeting: source id while "NestClip Inside…" is armed, plus the
  // frame currently under the cursor (mirrored to a ref for window handlers)
  const [nestClipSrc, setNestClipSrc] = useState<string[] | null>(null);
  const [nestHoverId, setNestHoverId] = useState<string | null>(null);
  const nestClipSrcRef = useRef<string[] | null>(null);
  /** Clipped content the user deliberately went INTO (double-click, Ctrl/⌘+
   *  click, triple-click). Only these keep plain clicks inside; being selected
   *  is not enough — after a clip the content is selected, and clicks kept
   *  grabbing it instead of the parent (live report 2026-12-04). */
  const clipEnteredRef = useRef<Set<string>>(new Set());
  nestClipSrcRef.current = nestClipSrc;
  // per-letter styling: the textarea's selected character range while editing
  const [editSel, setEditSel] = useState<{ start: number; end: number } | null>(null);
  const editSelRef = useRef<typeof editSel>(null);
  // coalesces a styling burst on one selection into a single undo step
  const spanSnapRef = useRef<{ key: string; snapshot: VecObject[] } | null>(null);
  // live (WYSIWYG) editing: the real text stays on the canvas with its letter
  // styles; an invisible textarea takes the typing and the caret/selection
  // are drawn from the text's own layout
  const editAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingCaretRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const finishRef = useRef<(x: number, y: number, altKey?: boolean, shiftKey?: boolean) => void>(() => {});
  const spaceHeldRef = useRef(false);
  const arrowBurstRef = useRef<{ timer: number | undefined; kind?: string; marker?: unknown }>({ timer: undefined });
  // coalesce an arrow-key burst into one undo step: checkpoint once, then
  // keep nudging into it until 800ms of quiet. Any other history step in
  // between (undo/redo, a panel edit — the newest past entry changed) or a
  // switch between object and node nudges starts a fresh step. It never sets
  // gestureActive: that told every panel/colour/image edit made within the
  // window to skip its own checkpoint, merging it into the nudge.
  const beginNudge = (kind: "obj" | "node") => {
    const st = useDoc.getState();
    const b = arrowBurstRef.current;
    const newest = () => useDoc.getState().past[useDoc.getState().past.length - 1];
    if (b.timer && (b.kind !== kind || b.marker !== newest())) {
      window.clearTimeout(b.timer);
      b.timer = undefined;
    }
    if (!b.timer) {
      st.checkpoint();
      b.kind = kind;
      b.marker = newest();
    } else {
      window.clearTimeout(b.timer);
    }
    b.timer = window.setTimeout(() => {
      b.timer = undefined;
    }, 800);
  };
  // a pointer gesture (drag, resize, rotate, node/handle drag, slider) owns
  // the document until release
  const pointerGestureLive = () => useDoc.getState().gestureActive;
  // frame pipeline: coalesce native pointer rate to one flush per frame
  const rafRef = useRef(0);
  interface StashedMove { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean; ctrlKey: boolean }
  const pendingMoveRef = useRef<StashedMove | null>(null);
  const queueMoveRef = useRef<(x: number, y: number, shift: boolean, alt: boolean, ctrl: boolean) => void>(() => {});
  // cached canvas rect: getBoundingClientRect once per layout, not per pixel
  const rectCache = useRef<DOMRect | null>(null);
  const lastCursorRef = useRef({ x: 0, y: 0, t: 0 });

  const setMode = (v: boolean) => {
    rotateModeRef.current = v;
    useDoc.getState().setRotateMode(v);
  };
  // mirror store-driven changes (options bar buttons) into the gesture ref
  useEffect(() => {
    rotateModeRef.current = rotateMode;
  }, [rotateMode]);

  // reset transform mode when the selection membership or tool changes
  const selKey = selection.join(",");
  useEffect(() => {
    setMode(false);
    setPivot(null);
    setNodeSel((cur) => {
      const keep = cur && selKey.split(",").includes(cur.objId) ? cur : null;
      nodeSelRef.current = keep;
      return keep;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey, tool]);

  useEffect(() => {
    nodeSelRef.current = nodeSel;
    // publish for the options bar (readout + X/Y editors)
    useDoc.getState().setNodeSelInfo(
      nodeSel && nodeSel.idx.length > 0 ? { objId: nodeSel.objId, idx: [...nodeSel.idx] } : null
    );
  }, [nodeSel]);

  // ---------- bezier commit (stable: refs + store only) ----------
  const commitBezier = useCallback((closed: boolean, dropLast = false) => {
    let nodes = [...bezLiveRef.current];
    if (dropLast && nodes.length >= 2) {
      // only drop when the double-click really duplicated the last node
      const a = nodes[nodes.length - 1], b = nodes[nodes.length - 2];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 3) nodes.pop();
    }
    bezLiveRef.current = [];
    setBezLive([]);
    setBezRubber(null);
    bezHoldRef.current = null;
    if (nodes.length < 2) return;
    const st = useDoc.getState();
    // bbox unions node centers AND handle overhang
    const xs = nodes.flatMap((n) => [
      n.x,
      n.h1 ? n.x + n.h1.x : n.x,
      n.h2 ? n.x + n.h2.x : n.x,
    ]);
    const ys = nodes.flatMap((n) => [
      n.y,
      n.h1 ? n.y + n.h1.y : n.y,
      n.h2 ? n.y + n.h2.y : n.y,
    ]);
    const bx = Math.min(...xs), by = Math.min(...ys);
    const rel: BezNode[] = nodes.map((n) => ({
      ...n,
      x: Math.round((n.x - bx) * 10) / 10,
      y: Math.round((n.y - by) * 10) / 10,
    }));
    const n = st.objects.length + 1;
    const paint = sanitizeCreation(st.fill, st.stroke, st.strokeWidth, "stroke");
    st.addObject({
      id: uid(), name: `curve ${n}`, kind: "path",
      x: Math.round(bx), y: Math.round(by),
      w: Math.max(1, Math.round((Math.max(...xs) - bx) * 10) / 10),
      h: Math.max(1, Math.round((Math.max(...ys) - by) * 10) / 10),
      rotation: 0, fill: paint.fill, stroke: paint.stroke,
      strokeWidth: paint.strokeWidth, opacity: st.opacity,
      d: bezierToPath(rel, closed), nodes: rel,
    });
  }, []);

  useEffect(() => {
    bezLiveRef.current = bezLive;
  }, [bezLive]);

  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);

  // ---------- inline text editing ----------
  const commitEdit = useCallback(() => {
    const ed = editingRef.current;
    if (!ed) return;
    setEditing(null);
    // close the per-letter style bar and its undo coalescing session
    editSelRef.current = null;
    setEditSel(null);
    spanSnapRef.current = null;
    const st = useDoc.getState();
    const o = st.objects.find((x) => x.id === ed.id);
    if (!o || o.kind !== "text") return;
    if (!ed.draft && ed.fresh) {
      // typed nothing into a fresh box: remove without adding history.
      // Never pop past blindly — an interleaved history push (AI, autosave
      // consumers) would corrupt the stack. Leaving the creation step is
      // a harmless no-op undo.
      useDoc.setState((s) => ({
        objects: s.objects.filter((x) => x.id !== o.id),
        selection: s.selection.filter((id) => id !== o.id),
      }));
    }
  }, []);

  // changing tools commits any open edit
  useEffect(() => {
    commitEdit();
  }, [tool, commitEdit]);

  const onEditChange = (draft: string) => {
    const ed = editingRef.current;
    if (!ed) return;
    const st = useDoc.getState();
    const o = st.objects.find((x) => x.id === ed.id);
    if (!o || o.kind !== "text") return;
    let cpd = ed.checkpointed;
    if (!cpd && !ed.fresh) {
      // selection gestures snapshot without pushing, so the first keystroke
      // always owns exactly one undo step — no stringify comparison needed
      st.checkpoint();
      cpd = true;
    }
    // shift letter spans so they keep styling the same characters; they also
    // size the box (a bigger word widens/heightens its line)
    const spans = remapSpansAfterEdit(o.spans, o.text, draft);
    const m = syncTextBox({ ...o, text: draft, spans });
    // centred / right text grows around its middle / right edge
    const x = alignedBoxX(o, o.w, m.w);
    st.updateObject(o.id, {
      text: draft, lines: m.lines, w: m.w, h: m.h,
      ...(x !== o.x ? { x } : {}),
      ...(spans ? { spans } : { spans: undefined }),
    });
    setEditing({ ...ed, draft, checkpointed: cpd });
  };

  /** `at` = the click that opened the editor: the caret lands there (live
   *  editing places it once the hidden textarea has mounted). */
  const openEditor = (id: string, draft: string, fresh: boolean, at?: { clientX: number; clientY: number }) => {
    commitEdit();
    pendingCaretRef.current = at ?? null;
    setEditing({ id, draft, fresh, checkpointed: false });
    useDoc.getState().setSelection([id]);
  };

  /** Apply a style override to the selected character range. The first apply
   *  per selection pushes one undo snapshot; a burst of tweaks (color-drag,
   *  size nudges) then collapses into that single step. */
  const applyStyleToSel = (patch: SpanPatch) => {
    const ed = editingRef.current;
    const sel = editSelRef.current;
    if (!ed || !sel || sel.end <= sel.start) return;
    const st = useDoc.getState();
    const o = st.objects.find((x) => x.id === ed.id);
    if (!o || o.kind !== "text") return;
    const key = `${ed.id}:${sel.start}:${sel.end}`;
    if (!spanSnapRef.current || spanSnapRef.current.key !== key) {
      spanSnapRef.current = { key, snapshot: snapshotObjects() };
      st.pushHistory(spanSnapRef.current.snapshot);
    }
    const spans = applySpanStyle(o.spans, sel.start, sel.end, patch);
    // size/weight/font spans change the glyph extents: re-measure the box
    st.updateObject(o.id, { spans, ...syncTextBox({ ...o, spans }) });
  };

  const syncEditSel = (t: HTMLTextAreaElement) => {
    const s = { start: t.selectionStart ?? 0, end: t.selectionEnd ?? 0 };
    const prev = editSelRef.current;
    if (prev && prev.start === s.start && prev.end === s.end) return;
    editSelRef.current = s;
    setEditSel(s);
  };
  const onEditSelect = (e: React.UIEvent<HTMLTextAreaElement>) => syncEditSel(e.currentTarget);

  /** Live editing: select [anchor, focus) in the hidden textarea (the
   *  direction keeps Shift+arrows extending from the anchor). */
  const setEditRange = (anchor: number, focus: number) => {
    const ta = editAreaRef.current;
    if (!ta) return;
    ta.setSelectionRange(Math.min(anchor, focus), Math.max(anchor, focus), focus < anchor ? "backward" : "forward");
    syncEditSel(ta);
  };

  const liveText = () => {
    const ed = editingRef.current;
    const o = ed ? useDoc.getState().objects.find((x) => x.id === ed.id) : undefined;
    return o && o.kind === "text" ? o : undefined;
  };

  /** Caret index under the pointer, undoing the text's rotation. */
  const liveIndexAt = (clientX: number, clientY: number): number | null => {
    const o = liveText();
    if (!o) return null;
    const { wx, wy } = toWorld(clientX, clientY);
    let px = wx, py = wy;
    if (o.rotation) {
      const a = (-o.rotation * Math.PI) / 180;
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      const dx = wx - cx, dy = wy - cy;
      px = cx + dx * Math.cos(a) - dy * Math.sin(a);
      py = cy + dx * Math.sin(a) + dy * Math.cos(a);
    }
    return indexAtPoint(o, px, py);
  };

  const onLiveMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault(); // keep focus in the textarea
    const ta = editAreaRef.current;
    const o = liveText();
    const i = liveIndexAt(e.clientX, e.clientY);
    if (!ta || !o || i === null) return;
    ta.focus();
    if (clickCountRef.current === 2) {
      const w = wordAt(o.text, i);
      setEditRange(w.start, w.end);
      return;
    }
    if (clickCountRef.current >= 3) {
      setEditRange(0, o.text.length);
      return;
    }
    const anchor = e.shiftKey
      ? ta.selectionDirection === "backward" ? ta.selectionEnd : ta.selectionStart
      : i;
    setEditRange(anchor, i);
    const move = (ev: MouseEvent) => {
      const j = liveIndexAt(ev.clientX, ev.clientY);
      if (j !== null) setEditRange(anchor, j);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** Up/Down/Home/End follow the canvas layout, not the hidden textarea's
   *  own wrapping (which knows nothing of big or differently-set letters). */
  const onLiveKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return false;
    const o = liveText();
    if (!o) return false;
    const ta = e.currentTarget;
    const back = ta.selectionDirection === "backward";
    const anchor = back ? ta.selectionEnd : ta.selectionStart;
    const focus = back ? ta.selectionStart : ta.selectionEnd;
    const L = caretLayout(o);
    const next =
      e.key === "ArrowUp" ? verticalMove(o, focus, -1, L)
        : e.key === "ArrowDown" ? verticalMove(o, focus, 1, L)
          : lineEdge(o, focus, e.key === "Home" ? "start" : "end", L);
    e.preventDefault();
    setEditRange(e.shiftKey ? anchor : next, next);
    return true;
  };

  // a freshly opened live editor puts the caret where the user clicked
  // (else at the end, like the old text box)
  const editingId = editing?.id;
  useEffect(() => {
    const at = pendingCaretRef.current;
    pendingCaretRef.current = null;
    const ta = editAreaRef.current;
    if (!editingId || !ta) return;
    const i = at ? liveIndexAt(at.clientX, at.clientY) : null;
    const n = i ?? ta.value.length;
    setEditRange(n, n);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened editor
  }, [editingId]);

  /** Blur-commit only when focus truly leaves the editor: clicking the
   *  span-style bar's controls keeps the edit session open. */
  const onEditBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    const rt = e.relatedTarget;
    // (the font picker's popover is portalled to <body>, outside the bar)
    // the touch action bars (Done / Word / All) act on the open editor
    if (rt instanceof Element && rt.closest(".vl-span-bar, .vl-fp-pop, .vl-fp-sheet, [data-ui], .vl-touch-acts, .vl-phone-ctx")) return;
    commitEdit();
  };

  // ---------- fit page (stable) ----------
  const getRect = (): DOMRect =>
    rectCache.current ?? boxRef.current?.getBoundingClientRect() ?? new DOMRect();

  /** Glide the camera to a target (instant when Motion is off). */
  const cameraAnimRef = useRef<(() => void) | null>(null);
  /** pointer velocity while panning (px/ms), for touch momentum */
  const panVelRef = useRef({ vx: 0, vy: 0, x: 0, y: 0, t: 0 });
  // a coasting pan / camera glide must not keep writing after unmount (it
  // would move the next document's camera)
  useEffect(() => () => { cameraAnimRef.current?.(); cameraAnimRef.current = null; }, []);
  const animateCamera = useCallback((to: { x: number; y: number; zoom: number }, instant = false) => {
    cameraAnimRef.current?.();
    cameraAnimRef.current = null;
    const st = useDoc.getState();
    if (instant || motionLevel() === "off") {
      st.setCamera(to);
      return;
    }
    const from = { ...st.camera };
    // zoom interpolates geometrically (feels even at every scale); the world
    // point at the view centre travels in screen space
    cameraAnimRef.current = tween(DUR.l, (t) => {
      const z = from.zoom * Math.pow(to.zoom / from.zoom, t);
      useDoc.getState().setCamera({ zoom: z, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }, () => { cameraAnimRef.current = null; });
  }, []);

  const fitPage = useCallback((instant = false) => {
    const r = getRect();
    if (r.width === 0) return;
    const st = useDoc.getState();
    animateCamera(cameraToFit({ x: -st.page.w / 2, y: -st.page.h / 2, w: st.page.w, h: st.page.h }, r.width, r.height, 48, 8), instant);
  }, [animateCamera]);

  /** Frame the selection (Shift+2, menus). */
  const zoomToSelection = useCallback(() => {
    const st = useDoc.getState();
    const b = selectionBox(st.objects, st.selection);
    const r = getRect();
    if (!b || r.width === 0) return;
    animateCamera(cameraToFit(b, r.width, r.height, 72, 4));
  }, [animateCamera]);

  // center on the page at startup
  useEffect(() => {
    fitPage(true);
  }, [fitPage]);

  useEffect(() => {
    spaceHeldRef.current = spaceHeld;
  }, [spaceHeld]);

  // bezier live state: ref is truth, state mirrors for render
  const setBez = (nodes: BezNode[]) => {
    bezLiveRef.current = nodes;
    setBezLive(nodes);
  };

  // switching tools commits doc gestures and drops previews (never orphans).
  // placed after setBez so every callee is defined above this effect.
  useEffect(() => {
    commitDocGestures();
    setBez([]);
    setBezRubber(null);
    bezHoldRef.current = null;
    penRef.current = [];
    setPenLive([]);
    createRef.current = null;
    setPreview(null);
    zoomRef.current = null;
    setZoomBox(null);
    // MARQUEE-LAYER: never carry an object marquee across tool switches.
    objMarqueeRef.current = null;
    setObjMarquee(null);
    eraserRef.current = null;
    setEraserLive([]);
    imageAtRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);

  // ---------- clipboard (Ctrl/Cmd + C / X / V) ----------
  // DOM clipboard events, not keydown: they fire for Ctrl and Cmd, carry
  // clipboardData without a permission prompt, and leave native copy/paste
  // alone wherever the user is typing or has highlighted text.
  useEffect(() => {
    const editable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    const hasTextSelection = () => {
      const sel = window.getSelection();
      return !!sel && !sel.isCollapsed && sel.toString().trim().length > 0;
    };
    const flash = (m: string) => {
      flashStatus(m, 2200);
    };
    const onCopyOrCut = (e: ClipboardEvent) => {
      if (editable(e.target) || hasTextSelection()) return; // native text copy
      const st = useDoc.getState();
      if (st.selection.length === 0) return; // nothing of ours: leave the event alone
      const isCut = e.type === "cut";
      const n = isCut ? st.cutSelection() : st.copySelection();
      if (n === 0) { flash("nothing copyable selected — locked and hidden objects are skipped"); return; }
      e.preventDefault();
      const clip = useDoc.getState().clipboard;
      // system clipboard too, so another tab can paste; the in-memory copy is
      // the fallback when the browser refuses
      try { if (clip) e.clipboardData?.setData("text/plain", serialize(clip)); } catch { /* in-memory only */ }
      flash(`${isCut ? "cut" : "copied"} ${n} object${n === 1 ? "" : "s"}`);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (editable(e.target)) return; // pasting into a field stays native
      const st = useDoc.getState();
      const text = e.clipboardData?.getData("text/plain") ?? "";
      // our own copy round-tripping through the system clipboard is the SAME
      // clip: keep it (and its cascade count) instead of a fresh parse that
      // would stack every paste on one spot
      const ownCopy = !!st.clipboard && text === serialize(st.clipboard);
      const fromSystem = ownCopy ? st.clipboard : parseClip(text, isValidObjectList);
      // our own clip (this tab or another), else the in-memory copy
      const clip = fromSystem ?? (text && !text.startsWith(CLIP_HEADER) && text.trim() ? null : st.clipboard);
      if (clip) {
        e.preventDefault();
        // a system clip from another tab becomes the clipboard (cascade + menu paste)
        if (fromSystem && fromSystem !== st.clipboard) useDoc.setState({ clipboard: fromSystem, pasteCount: 0 });
        const n = useDoc.getState().pasteClipboard();
        flash(n > 0 ? `pasted ${n} object${n === 1 ? "" : "s"}${n < clip.objects.length ? ` of ${clip.objects.length} — canvas limit` : ""}` : "canvas is full (2000 objects)");
        return;
      }
      const plain = text.trim();
      if (plain) {
        // plain text from another app → one text object centered on the page
        e.preventDefault();
        const content = plain.slice(0, 2000);
        const fontSize = Math.max(16, Math.round(Math.min(st.page.w, st.page.h) * 0.04));
        const obj = makeText(0, 0, content, fontSize, "#111214", "Pasted text", { fontWeight: 400, fontFamily: "Inter", wrapW: content.length > 40 ? Math.round(st.page.w * 0.6) : null });
        obj.x = Math.round(-obj.w / 2);
        obj.y = Math.round(-obj.h / 2);
        if (st.addObject(obj)) flash("pasted text");
        return;
      }
      if (!st.clipboard) flash("nothing to paste — copy objects with Ctrl+C first");
    };
    document.addEventListener("copy", onCopyOrCut);
    document.addEventListener("cut", onCopyOrCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopyOrCut);
      document.removeEventListener("cut", onCopyOrCut);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  /** Roll back any in-flight gesture (Esc, or a second finger landing):
   *  live mutations return to their snapshot with no history push, every
   *  gesture ref drops, cursor and mode reset. Returns what was cancelled so
   *  the Esc handler can decide what else to do. */
  const cancelGesture = () => {
    // Cancel any in-flight gesture: roll back live mutations to their
    // snapshot (no history push), drop every ref, reset mode/cursor.
    const hadBez = bezLiveRef.current.length > 0;
    const hadZoom = !!zoomRef.current;
    const hadEraser = !!eraserRef.current;
    const hadCreate = !!createRef.current;
    const hadMarquee = !!nodeMarqueeRef.current || !!objMarqueeRef.current;
    const hadRotateMode = rotateModeRef.current;
    const hadPan = !!panRef.current || pivotDragRef.current;
    const rollbacks: VecObject[][] = [];
    if (dragRef.current?.snapshot) rollbacks.push(dragRef.current.snapshot);
    if (resizeRef.current?.snapshot) rollbacks.push(resizeRef.current.snapshot);
    if (rotateRef.current?.snapshot) rollbacks.push(rotateRef.current.snapshot);
    if (nodeDragRef.current?.snapshot) rollbacks.push(nodeDragRef.current.snapshot);
    if (handleDragRef.current?.snapshot) rollbacks.push(handleDragRef.current.snapshot);
    if (segDragRef.current?.snapshot) rollbacks.push(segDragRef.current.snapshot);
    // eraser/bezier/creation snapshots are discarded, not committed
    const restore = rollbacks[rollbacks.length - 1];
    if (restore) {
      const snap = restore;
      useDoc.setState({ objects: snap });
    }
    // a move drawn by translation: drop it (nothing was written)
    clearTransientMove(dragRef.current);
    dragRef.current = null;
    setSmartHint(null);
    altPressRef.current = null;
    useGesture.getState().end();
    setActiveHandle(null);
    resizeRef.current = null;
    rotateRef.current = null;
    nodeDragRef.current = null;
    handleDragRef.current = null;
    segDragRef.current = null;
    nodeMarqueeRef.current = null;
    setNodeMarquee(null);
    // MARQUEE-LAYER: Esc drops the object box and restores the base selection
    // (no doc mutation happened yet, so just clear the refs).
    objMarqueeRef.current = null;
    setObjMarquee(null);
    panRef.current = null;
    setPanning(false);
    pivotDragRef.current = false;
    createRef.current = null;
    setPreview(null);
    penRef.current = [];
    setPenLive([]);
    zoomRef.current = null;
    setZoomBox(null);
    eraserRef.current = null;
    setEraserLive([]);
    bezLiveRef.current = [];
    setBezLive([]);
    setBezRubber(null);
    bezHoldRef.current = null;
    imageAtRef.current = null;
    useDoc.getState().setGestureActive(false);
    setDragCursor(null);
    return { restore, hadBez, hadZoom, hadEraser, hadCreate, hadMarquee, hadRotateMode, hadPan };
  };
  cancelGestureRef.current = cancelGesture;

  // ---------- keyboard ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Ctrl+S saves the project, Ctrl+Shift+S a .vl file — from anywhere in
      // the editor (text fields too), and never the browser's Save page dialog
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (e.repeat || pointerGestureLive()) return;
        if (e.shiftKey) void saveVLFile();
        else saveProject();
        return;
      }
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      // A focused button keeps activation keys (Space/Enter/Escape) — but
      // buttons consume Delete/Backspace natively NEVER, so stealing those
      // back is safe. Blocking them stranded keyboard-delete after any
      // button click (Send, DEL…) until the user clicked the canvas — which
      // clears the very selection they meant to delete.
      if (
        t &&
        t.tagName === "BUTTON" &&
        (e.key === "Escape" || e.key === "Enter" || e.code === "Space")
      )
        return;
      if (e.isComposing) return; // IME composition keys are text, not shortcuts
      const st = useDoc.getState();
      if (e.code === "Space") { e.preventDefault(); spaceHeldRef.current = true; setSpaceHeld(true); return; }
      // Mid-drag, undo/delete/duplicate/nudge/tool keys mutated the document
      // under the gesture, and the release then pushed its stale pre-drag
      // snapshot (mixed state, redo lost). Only Esc (cancel) and modifiers
      // (snap/duplicate-on-drag) act until the button is released.
      if (pointerGestureLive() && e.key !== "Escape" && !["Shift", "Alt", "Control", "Meta"].includes(e.key)) {
        e.preventDefault();
        return;
      }
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) { fitPage(); return; }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === "Digit2" || e.key === "@")) { zoomToSelection(); return; }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.code === "Digit1" || e.key === "!") && st.tool !== "node") { fitPage(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === "0") { e.preventDefault(); fitPage(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); st.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); st.redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); st.duplicateSelection(); return; }
      // GROUP-LAYER: Ctrl+G groups the editable selection, Ctrl+Shift+G
      // dissolves every touched group (both are no-ops when inapplicable).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g" && !e.shiftKey) { e.preventDefault(); st.groupSelection(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g" && e.shiftKey) { e.preventDefault(); st.ungroupSelection(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o" && e.shiftKey) { e.preventDefault(); void createOutlines(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        // node tool: Ctrl+A selects all nodes of the active path
        if (st.tool === "node") {
          const o = activeNodePath();
          if (o && o.kind === "path") {
            setNodeSel({ objId: o.id, idx: editablePathNodes(o).map((_, i) => i) });
            return;
          }
        }
        st.selectAll();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        // node tool: Del removes NODES, never whole objects — a missed node
        // selection must hint, not fall through to object delete (data loss).
        if (st.tool === "node") {
          if (!deleteNodesRef.current(!e.ctrlKey)) {
            flashErr("select nodes first — Del removes nodes, not objects");
          }
          return;
        }
        // Silent no-ops are the #1 "delete is broken" report: say why.
        if (st.selection.length === 0) {
          flashStatus("nothing selected — click an object first", 3000);
          return;
        }
        st.deleteSelection();
        return;
      }
      if ((e.key === "PageUp" || e.key === "PageDown") && st.selection.length > 0) {
        e.preventDefault();
        if (e.key === "PageUp") {
          if (e.ctrlKey || e.metaKey) st.bringToFront();
          else st.bringForward();
        } else if (e.ctrlKey || e.metaKey) {
          st.sendToBack();
        } else {
          st.sendBackward();
        }
        return;
      }
      if (st.tool === "node" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // node ops off the keyboard (Inkscape/Corel conventions)
        if (e.key === "Insert") { e.preventDefault(); nodeOpRef.current("insert"); return; }
        if (e.key === "D" && e.shiftKey) { nodeOpRef.current("dup"); return; }
        if (e.key === "J" && e.shiftKey) { nodeOpRef.current("join"); return; }
        if (e.key === "!") { nodeOpRef.current("toggleType"); return; }
        if (e.key === "Tab") {
          e.preventDefault();
          const cur = nodeSelRef.current;
          const o = cur ? getPath(cur.objId) : activeNodePath();
          if (!o || o.kind !== "path") return;
          const n = editablePathNodes(o).length;
          if (n === 0) return;
          if (!cur || cur.objId !== o.id || cur.idx.length === 0) {
            setNodeSel({ objId: o.id, idx: [0] });
            return;
          }
          const sorted = [...cur.idx].sort((a, b) => a - b);
          const next = e.shiftKey ? sorted[0] - 1 : sorted[sorted.length - 1] + 1;
          setNodeSel({ objId: o.id, idx: [(next + n) % n] });
          return;
        }
      }
      if (e.key === "Escape") {
        if (st.activeGuide || st.measureMode) {
          st.setActiveGuide(null);
          st.setMeasureMode(false);
        }
        // the page selection is the first thing Esc lets go of
        if (st.pageSelected) {
          st.setPageSelected(false);
          return;
        }
        // NestClip targeting: Esc backs out before anything else — the
        // generic rollback below clears selection + resets the tool, which
        // used to make this check dead code.
        if (nestClipSrcRef.current) {
          setNestClipSrc(null);
          setNestHoverId(null);
          return;
        }
        // node tool: first Esc clears the node selection, then cancels gestures
        if (
          st.tool === "node" &&
          nodeSelRef.current && nodeSelRef.current.idx.length > 0 &&
          !nodeDragRef.current && !handleDragRef.current
        ) {
          setNodeSel({ objId: nodeSelRef.current.objId, idx: [] });
          return;
        }
        const { restore, hadBez, hadZoom, hadEraser, hadCreate, hadMarquee, hadRotateMode, hadPan } = cancelGesture();
        if (hadRotateMode) {
          setMode(false);
          return;
        }
        if (restore || hadBez || hadZoom || hadEraser || hadCreate || hadMarquee || hadPan) return;
        st.clearSelection(); st.setTool("move"); return;
      }
      if (e.key === "Enter" && st.tool === "bezier" && bezLiveRef.current.length >= 2) {
        commitBezier(false);
        return;
      }
      // node tool: arrows nudge the selected nodes, not the whole objects
      if (e.key.startsWith("Arrow") && st.tool === "node" && (nodeSelRef.current?.idx.length ?? 0) > 0) {
        e.preventDefault();
        const cur = nodeSelRef.current!;
        const o = getPath(cur.objId);
        if (o) {
          const step = e.shiftKey ? setting("tools.nudgeBig") : setting("tools.nudge");
          let dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          let dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
          // rotation-aware: screen steps are rotated into the object's frame
          if (o.rotation) {
            const a = (-o.rotation * Math.PI) / 180;
            const rx = dx * Math.cos(a) - dy * Math.sin(a);
            const ry = dx * Math.sin(a) + dy * Math.cos(a);
            dx = rx; dy = ry;
          }
          beginNudge("node");
          const nodes = editablePathNodes(o).map((n, i) =>
            cur.idx.includes(i) ? { ...n, x: n.x + dx, y: n.y + dy } : n
          );
          st.updateObject(o.id, renormPath(o, nodes));
        }
        return;
      }
      if (e.key.startsWith("Arrow") && st.selection.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? setting("tools.nudgeBig") : setting("tools.nudge");
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (dx !== 0 || dy !== 0) {
          beginNudge("obj");
          st.moveSelection(dx, dy);
        }
        return;
      }
      if (e.key === "R" && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        toggleRulers(rulersVisibleRef.current);
        return;
      }
      const map: Record<string, ToolId> = {
        v: "move", z: "zoom", r: "rect", o: "ellipse", l: "line", t: "text",
        p: "pen", b: "bezier", n: "node", i: "eye", u: "polygon", e: "eraser",
        s: "smart", g: "focus",
      };
      // P with something selected: push it to the centre of the page (Corel's
      // P). With nothing selected P still picks the Pen tool.
      if (e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && st.selection.length > 0 && SELECT_TOOLS.includes(st.tool)) {
        e.preventDefault();
        st.centerSelectionOnPage();
        return;
      }
      const hit = map[e.key.toLowerCase()];
      if (hit && !e.ctrlKey && !e.metaKey && !e.altKey) st.setTool(hit);
      if (e.key.toLowerCase() === "x" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        useDoc.setState((s) => ({ colorTarget: s.colorTarget === "fill" ? "stroke" : "fill" }));
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") { spaceHeldRef.current = false; setSpaceHeld(false); }
    };
    // Alt+Tab while holding Space never delivers the keyup: without this,
    // every click kept panning instead of selecting until Space was pressed again
    const blur = () => { spaceHeldRef.current = false; setSpaceHeld(false); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [commitBezier, fitPage, zoomToSelection]);

  // window release always lands: leaving the canvas can never orphan a gesture
  useEffect(() => {
    const up = (e: PointerEvent) => {
      // another pointer (a finger tapping a button elsewhere) never ends this gesture
      if (ownerRef.current !== null && e.pointerId !== ownerRef.current) return;
      ownerRef.current = null;
      // a system cancel (palm, OS gesture) rolls back instead of committing
      if (e.type === "pointercancel") cancelGestureRef.current();
      else finishRef.current(e.clientX, e.clientY, e.altKey, e.shiftKey);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  // ---------- touch layer ----------
  // Multi-pointer bookkeeping that the React handlers below can't see (object
  // presses stop propagation): a capture-phase pointerdown on the canvas plus
  // window move/up. Touch rules (tasks/plan-2026-10-22-mobile.md, decision 2):
  //   - a second finger cancels the one-finger gesture (rolled back like Esc)
  //     and the pair pinch-zooms around its midpoint / pans while it moves;
  //   - a long-press (LONG_PRESS_MS, < LONG_PRESS_SLOP travel) opens the
  //     context menu, with a haptic tick where the device offers one;
  //   - taps are counted here (pointer events report detail = 0 everywhere):
  //     a quick second tap runs the double-click actions, a third enters a
  //     frame's contents (see onObjectDown).
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const clearLong = () => {
      if (longPressRef.current) {
        window.clearTimeout(longPressRef.current.timer);
        longPressRef.current = null;
      }
    };
    let raf = 0;
    const applyPinch = () => {
      raf = 0;
      const pinch = pinchRef.current;
      if (!pinch) return;
      const a = pointersRef.current.get(pinch.a), b = pointersRef.current.get(pinch.b);
      if (!a || !b) return;
      const step = pinchStep(pinch.la, pinch.lb, a, b);
      pinch.la = { x: a.x, y: a.y };
      pinch.lb = { x: b.x, y: b.y };
      const r = el.getBoundingClientRect();
      const st = useDoc.getState();
      if (step.dx || step.dy) st.panBy(step.dx, step.dy);
      if (step.k !== 1) st.zoomAt(step.cx - r.left, step.cy - r.top, step.k);
    };
    const resetTouch = () => {
      for (const [pid, p] of pointersRef.current) if (p.type === "touch") pointersRef.current.delete(pid);
      pinchRef.current = null;
      pinchBlockRef.current = false;
      touchBusy.current = false;
      deferTapRef.current = null;
      clearLong();
    };
    const down = (e: PointerEvent) => {
      const target = e.target as Element;
      // UI drawn inside the canvas (touch bar, zoom pill, menu, span bar) owns
      // its presses: never counted, tracked or treated as a second finger
      if (target.closest?.(".vl-ctx, .vl-span-bar, [data-ui]")) return;
      lastPointerTypeRef.current = e.pointerType;
      cameraAnimRef.current?.(); // a touch catches a coasting pan / camera glide
      cameraAnimRef.current = null;
      // the first finger of a new touch: anything left from a lost pointerup
      // (an element removed under the finger) must not turn it into a pinch
      if (e.pointerType === "touch" && e.isPrimary) resetTouch();
      const now = performance.now();
      if (e.button === 0) {
        clickCountRef.current = (e.pointerType === "mouse" ? mouseCounterRef.current : tapCounterRef.current).tap(e.clientX, e.clientY, now);
      }
      if (pointersRef.current.size === 0) bezLenAtDownRef.current = bezLiveRef.current.length;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now, type: e.pointerType });
      if (ownerRef.current === null) ownerRef.current = e.pointerId;
      if (e.pointerType !== "touch") return;
      clearLong();
      if (pointersRef.current.size === 2 && !pinchRef.current) {
        const [[ida, pa], [idb, pb]] = [...pointersRef.current.entries()];
        deferTapRef.current = null;
        // a pinch while drawing a bezier keeps the path: only the node this
        // touch placed goes; anything else in flight rolls back like Esc
        if (useDoc.getState().tool === "bezier" && bezLiveRef.current.length > 0) trimBezierRef.current(bezLenAtDownRef.current);
        else cancelGestureRef.current();
        touchTapClearRef.current = false;
        pinchRef.current = { a: ida, b: idb, la: { x: pa.x, y: pa.y }, lb: { x: pb.x, y: pb.y } };
        pinchBlockRef.current = true;
        touchBusy.current = true;
        return;
      }
      if (pointersRef.current.size !== 1 || pinchBlockRef.current) return;
      // long-press = context menu on an object or the empty canvas only (not
      // on handles, nodes or live text, and not while placing bezier nodes)
      if (target.closest?.(".vl-text-edit, [data-live-text]")) return;
      if (useDoc.getState().tool === "bezier") return;
      const ds = (target as HTMLElement | SVGElement).dataset;
      if (!target.closest?.("[data-oid], [data-guide]") && !(ds && (ds.bg || ds.page))) return;
      const { clientX: x, clientY: y, pointerId: id } = e;
      longPressRef.current = {
        id,
        timer: window.setTimeout(() => {
          longPressRef.current = null;
          if (pinchRef.current || !pointersRef.current.has(id)) return;
          // the finger stays down: what it started is rolled back (lifting it
          // must not commit a drag, a shape, a marquee or a zoom)
          deferTapRef.current = null;
          cancelGestureRef.current();
          pinchBlockRef.current = true;
          touchBusy.current = true;
          touchTapClearRef.current = false;
          try { navigator.vibrate?.(10); } catch { /* not every browser */ }
          openCtxAtRef.current(target, x, y);
        }, LONG_PRESS_MS),
      };
    };
    const move = (e: PointerEvent) => {
      const p = pointersRef.current.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (longPressRef.current?.id === e.pointerId && pressMoved(p.sx, p.sy, e.clientX, e.clientY, LONG_PRESS_SLOP)) clearLong();
      const pinch = pinchRef.current;
      if (pinch && (e.pointerId === pinch.a || e.pointerId === pinch.b) && !raf) raf = requestAnimationFrame(applyPinch);
    };
    const up = (e: PointerEvent) => {
      const p = pointersRef.current.get(e.pointerId);
      pointersRef.current.delete(e.pointerId);
      if (longPressRef.current?.id === e.pointerId) clearLong();
      const pinch = pinchRef.current;
      const inPinch = !!pinch && (e.pointerId === pinch.a || e.pointerId === pinch.b);
      if (inPinch) pinchRef.current = null;
      const wasBlocked = pinchBlockRef.current;
      if (pointersRef.current.size === 0) {
        pinchBlockRef.current = false;
        touchBusy.current = false;
      }
      const deferred = deferTapRef.current;
      deferTapRef.current = null;
      if (!p || p.type !== "touch" || e.type === "pointercancel" || inPinch || wasBlocked) {
        touchTapClearRef.current = false;
        return;
      }
      if (isTap(Math.hypot(e.clientX - p.sx, e.clientY - p.sy), performance.now() - p.t)) {
        // synchronous render: the text editor's focus and the file picker
        // must happen inside this release to get the keyboard / dialog
        if (deferred) flushSync(deferred);
        if (touchTapClearRef.current) {
          const st = useDoc.getState();
          // like a mouse click: Multi keeps the selection, the node tool only
          // drops its node selection
          if (st.tool === "node") clearNodeSelRef.current();
          else if (!st.multiSelect) {
            st.clearSelection();
            // a tap on empty page selects the page (Canva), off it clears
            st.setPageSelected(onPageAtRef.current(e.clientX, e.clientY));
          }
        }
        // exactly the second tap (a mouse fires dblclick once, not on the third)
        if (clickCountRef.current === 2) {
          handleDoubleRef.current(document.elementFromPoint(e.clientX, e.clientY), e.clientX, e.clientY);
        }
      }
      touchTapClearRef.current = false;
    };
    // app switch / OS dialogs: no pointerup arrives, start clean next time
    const onBlurReset = () => {
      resetTouch();
      ownerRef.current = null;
      // a held drag/resize/eraser never gets its pointerup: roll it back, or
      // it keeps following the cursor with no button down
      if (
        dragRef.current || resizeRef.current || rotateRef.current || altPressRef.current ||
        nodeDragRef.current || handleDragRef.current || segDragRef.current || eraserRef.current ||
        objMarqueeRef.current || nodeMarqueeRef.current || panRef.current || pivotDragRef.current
      ) cancelGestureRef.current();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") onBlurReset();
    };
    window.addEventListener("blur", onBlurReset);
    document.addEventListener("visibilitychange", onVis);
    el.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      clearLong();
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", onBlurReset);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // while any gesture is in flight, feed moves from the window as well: the
  // canvas handler alone misses fast cursors crossing the rails/docks or
  // leaving the window, which used to freeze drags mid-gesture
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (ownerRef.current !== null && e.pointerId !== ownerRef.current) return;
      const g =
        dragRef.current || resizeRef.current || rotateRef.current || altPressRef.current ||
        panRef.current || nodeDragRef.current || handleDragRef.current ||
        segDragRef.current ||
        eraserRef.current || createRef.current || zoomRef.current ||
        objMarqueeRef.current || nodeMarqueeRef.current || bezHoldRef.current || pivotDragRef.current;
      if (!g) return;
      queueMoveRef.current(e.clientX, e.clientY, e.shiftKey, e.altKey, e.ctrlKey || e.metaKey);
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => {
      rectCache.current = el.getBoundingClientRect();
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // wheel zoom-to-cursor (native, non-passive so we can preventDefault)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    // one camera update per frame: a trackpad pinch fires ~120 wheel events
    // a second, and each one re-rendered the canvas
    // zoom eases toward the wheel's target (each frame covers ~35 % of what is
    // left) so notches glide instead of stepping; trackpad two-finger scroll pans
    let pending: { sx: number; sy: number; k: number } | null = null;
    let panX = 0, panY = 0;
    let raf = 0;
    const smooth = () => motionLevel() !== "off";
    const pump = () => {
      raf = 0;
      if (panX || panY) {
        useDoc.getState().panBy(panX, panY);
        panX = 0;
        panY = 0;
      }
      const p = pending;
      if (!p) return;
      const stepK = smooth() ? Math.exp(Math.log(p.k) * 0.35) : p.k;
      zoomAt(p.sx, p.sy, stepK);
      p.k /= stepK;
      if (Math.abs(Math.log(p.k)) > 0.002) raf = requestAnimationFrame(pump);
      else pending = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // move/resize/rotate deltas are screen-based: panning or zooming under
      // a live one would detach the object from the pointer
      if (
        dragRef.current || resizeRef.current || rotateRef.current ||
        nodeDragRef.current || handleDragRef.current || segDragRef.current
      ) return;
      cameraAnimRef.current?.();
      const r = getRect();
      const intent = wheelIntent(e, setting("canvas.wheel"));
      if (intent === "pan") {
        panX -= e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
        panY -= e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        if (!raf) raf = requestAnimationFrame(pump);
        return;
      }
      // one mouse detent = one calm fixed step (Ctrl or not); pinch stays
      // proportional; a fast spin can't queue more than MAX_QUEUED_ZOOM
      const k = wheelZoomFactor(e);
      pending = { sx: e.clientX - r.left, sy: e.clientY - r.top, k: queueZoom(pending?.k ?? 1, k) };
      if (!raf) raf = requestAnimationFrame(pump);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [zoomAt]);

  /** Snap one world coordinate to a ruler guide (snap.guides on, guides placed). */
  const guideSnap = (axis: "x" | "y", v: number): number => {
    const st = useDoc.getState();
    const guides = st.page.guides;
    if (!guides?.length || !st.smartSources.guides) return v;
    const g = nearestGuide(guides, axis, v, setting("snap.tolerance") / st.camera.zoom);
    return g ?? v;
  };
  const toWorld = (clientX: number, clientY: number) => {
    const r = getRect();
    const sx = clientX - r.left;
    const sy = clientY - r.top;
    const cam = useDoc.getState().camera;
    return { sx, sy, wx: (sx - cam.x) / cam.zoom, wy: (sy - cam.y) / cam.zoom };
  };

  const beginZoom = (clientX: number, clientY: number) => {
    zoomRef.current = { sx: clientX, sy: clientY };
    setZoomBox({ x0: clientX, y0: clientY, x1: clientX, y1: clientY });
  };

  const commitZoom = (clientX: number, clientY: number, alt: boolean) => {
    const z = zoomRef.current;
    zoomRef.current = null;
    setZoomBox(null);
    if (!z) return;
    const r = getRect();
    if (r.width === 0) return;
    const dx = clientX - z.sx, dy = clientY - z.sy;
    const st = useDoc.getState();
    if (Math.hypot(dx, dy) < 6) {
      // click: zoom in (alt = out) centered on cursor
      st.zoomAt(z.sx - r.left, z.sy - r.top, alt ? 1 / 1.5 : 1.5);
      return;
    }
    // marquee: fit world rect to viewport
    const w0 = (Math.min(z.sx, clientX) - r.left - st.camera.x) / st.camera.zoom;
    const w1 = (Math.max(z.sx, clientX) - r.left - st.camera.x) / st.camera.zoom;
    const h0 = (Math.min(z.sy, clientY) - r.top - st.camera.y) / st.camera.zoom;
    const h1 = (Math.max(z.sy, clientY) - r.top - st.camera.y) / st.camera.zoom;
    const next = Math.min(8, Math.max(0.1, Math.min(r.width / (w1 - w0), r.height / (h1 - h0))));
    st.setCamera({
      zoom: next,
      x: r.width / 2 - ((w0 + w1) / 2) * next,
      y: r.height / 2 - ((h0 + h1) / 2) * next,
    });
  };

  /** short status for menu clipboard actions ("copied 3 objects") */
  const clipFlash = (verb: string, n: number) => {
    flashStatus(n > 0 ? `${verb} ${n} object${n === 1 ? "" : "s"}` : verb === "pasted" ? "nothing pasted — canvas full or clipboard empty" : "nothing copyable selected", 2200);
  };

  // ---------- node tool ----------
  const flashErr = (m: string) => {
    flashStatus(m, 3000);
  };

  const getPath = (id: string): PathObj | undefined => {
    const o = useDoc.getState().objects.find((x) => x.id === id);
    return o && o.kind === "path" ? o : undefined;
  };

  // ---------- break tool: shape -> editable path (one undo step) ----------
  const breakObject = (id: string) => {
    const st = useDoc.getState();
    const o = st.objects.find((x) => x.id === id);
    if (!o || o.locked || o.hidden) return;
    if (o.kind === "path") {
      flashErr("already an editable path — use the node tool");
      return;
    }
    if (o.kind === "text") {
      // BREAK on text = Create Outlines (real glyph paths from the font files)
      st.setSelection([id]);
      void createOutlines([id]);
      return;
    }
    if (o.kind === "image") {
      st.setSelection([id]);
      flashErr("images can't be node-edited");
      return;
    }
    const p = shapeToPath(o);
    if (!p) return;
    st.checkpoint();
    useDoc.setState((s) => ({
      objects: s.objects.map((x) => (x.id === id ? p : x)),
      selection: [id],
    }));
    setNodeSel({ objId: id, idx: [] });
    st.setTool("node");
  };

  // ---------- image tool ----------
  const openImagePicker = (wx: number, wy: number) => {
    imageAtRef.current = { x: Math.round(wx), y: Math.round(wy) };
    imageFileRef.current?.click();
  };

  const onImageFile = async (f: File | undefined) => {
    const at = imageAtRef.current;
    imageAtRef.current = null;
    if (!f) return;
    const gen = useDoc.getState().docGen;
    const gone = () => flashErr("import dropped — a different document is open now");
    // SVG: parse to EDITABLE vector objects first; the raster path below is
    // the fallback for files whose content the importer can't represent.
    const isSvg = f.type === "image/svg+xml" || /\.svg$/i.test(f.name);
    if (isSvg) {
      if (f.size > SVG_MAX_BYTES) {
        flashErr("SVG too large (3 MB max)");
        return;
      }
      try {
        // the importer is its own chunk: SVG files are rare, the parser is big
        const [{ parseSVG, insertSvgObjects }, svgText] = await Promise.all([import("../canvas/svgImport"), f.text()]);
        const parsed = parseSVG(svgText, f.name.replace(/\.[^.]+$/, "").slice(0, 32));
        if (parsed && !(await landsIn(gen))) return gone();
        if (parsed) {
          const res = insertSvgObjects(parsed, { at: at ?? { x: 0, y: 0 } });
          if (res.count > 0) {
            const extra = res.count < res.total ? ` of ${res.total} — canvas limit` : "";
            flashErr(`imported ${res.count} editable object${res.count === 1 ? "" : "s"}${extra}`);
            if (parsed.warnings.length) console.info("[svg import]", parsed.warnings);
            useDoc.getState().setTool("move");
            return;
          }
          if (res.total > 0) {
            flashErr("canvas is full (2000 objects)");
            return;
          }
        }
      } catch {
        // fall through to the raster import
      }
    }
    if (!f.type.startsWith("image/")) {
      flashErr("that file is not an image");
      return;
    }
    if (f.size > 12_000_000) {
      flashErr("image too large (12 MB max)");
      return;
    }
    try {
      const url = URL.createObjectURL(f);
      try {
        // one decode only (an extra createImageBitmap of a 48 MP phone photo
        // just to read its size doubled the peak memory)
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("decode"));
          img.src = url;
        });
        const iw = img.naturalWidth, ih = img.naturalHeight;
        if (!iw || !ih) throw new Error("decode");
        const MAX = 1600;
        const k = Math.min(1, MAX / Math.max(iw, ih));
        const dw = Math.max(1, Math.round(iw * k));
        const dh = Math.max(1, Math.round(ih * k));
        const canvas = document.createElement("canvas");
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas");
        ctx.drawImage(img, 0, 0, dw, dh);
        const src = encodeForEmbed(canvas, ctx);
        canvas.width = 0; // release the bitmap memory right away (Safari caps it per page)
        canvas.height = 0;
        if (src.length > 8_000_000) {
          flashErr("image too large after decode — try a smaller file");
          return;
        }
        if (!(await landsIn(gen))) return gone();
        const st = useDoc.getState();
        const n = st.objects.length + 1;
        // shared insert path (one undo step); file imports keep their decoded
        // size, land where clicked, on top, at the current default opacity
        insertImage(
          { src, naturalW: iw, naturalH: ih, name: f.name.replace(/\.[^.]+$/, "").slice(0, 32) || `image ${n}` },
          { at: at ?? { x: 0, y: 0 }, onTop: true, opacity: st.opacity, size: { w: dw, h: dh } },
        );
        if (isSvg) flashErr("SVG had unsupported content — imported as a flat image");
        st.setTool("move");
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      flashErr("could not read that image");
    }
  };

  // OptionsBar "IMPORT" button reuses the canvas picker (page center)
  useEffect(() => {
    const onImport = () => {
      if (useDoc.getState().tool !== "image") return;
      openImagePicker(0, 0);
    };
    window.addEventListener("vl:import-image", onImport);
    return () => window.removeEventListener("vl:import-image", onImport);
  }, []);

  // options-bar node controls → node operations (same bridge as image import)
  useEffect(() => {
    const onNodeOp = (e: Event) => {
      const detail = (e as CustomEvent<string | { op: string; x?: number; y?: number }>).detail;
      if (useDoc.getState().tool !== "node") return;
      nodeOpRef.current(detail);
    };
    window.addEventListener("vl:node-op", onNodeOp);
    const onCmd = (e: Event) => canvasCmdRef.current((e as CustomEvent<CanvasCmd>).detail);
    window.addEventListener(CANVAS_CMD_EVENT, onCmd);
    return () => {
      window.removeEventListener("vl:node-op", onNodeOp);
      window.removeEventListener(CANVAS_CMD_EVENT, onCmd);
    };
  }, []);

  const writeNodesLive = (id: string, nodes: BezNode[]) => {
    const o = getPath(id);
    if (!o) return;
    useDoc.getState().updateObject(id, {
      nodes,
      d: nodes.length >= 2 ? bezierToPath(nodes, isClosedPath(o.d)) : "",
    });
  };

  const onNodeDown = (e: React.MouseEvent, objId: string, index: number) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    releaseFieldFocus();
    const o = getPath(objId);
    if (!o) return;
    if (e.altKey) {
      // Alt-click deletes the node (closed needs 3+, open 2+)
      const nodes = editablePathNodes(o);
      const min = isClosedPath(o.d) ? 3 : 2;
      if (nodes.length <= min) {
        flashErr(`a path needs at least ${min} nodes`);
        return;
      }
      const st = useDoc.getState();
      const snapshot = snapshotObjects();
      st.updateObject(objId, renormPath(o, nodes.filter((_, i) => i !== index)));
      st.pushHistory(snapshot);
      setNodeSel({ objId, idx: [] });
      return;
    }
    const cur = nodeSelRef.current;
    const idx =
      (e.shiftKey || useDoc.getState().multiSelect) && cur?.objId === objId
        ? cur.idx.includes(index)
          ? cur.idx.filter((i) => i !== index)
          : [...cur.idx, index]
        : [index];
    setNodeSel({ objId, idx });
    nodeDragRef.current = {
      objId, idx, orig: editablePathNodes(o), snapshot: snapshotObjects(),
      moved: false, sx: e.clientX, sy: e.clientY,
    };
    setDragCursor(CURSOR.nodeDragging);
    useDoc.getState().setGestureActive(true);
  };

  const onHandleDown = (
    e: React.MouseEvent, objId: string, index: number, which: "h1" | "h2"
  ) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    releaseFieldFocus();
    const o = getPath(objId);
    if (!o) return;
    handleDragRef.current = {
      objId, index, which, orig: editablePathNodes(o),
      snapshot: snapshotObjects(), moved: false, sx: e.clientX, sy: e.clientY,
    };
    setDragCursor(CURSOR.nodeDragging);
    useDoc.getState().setGestureActive(true);
  };

  const onNodeDouble = (e: React.MouseEvent, objId: string, index: number) => {
    e.stopPropagation();
    if (lastPointerTypeRef.current === "touch") return; // the touch layer's double-tap runs toggleNodeType
    toggleNodeType(objId, index);
  };
  const toggleNodeType = (objId: string, index: number) => {
    const o = getPath(objId);
    if (!o) return;
    const nodes = editablePathNodes(o);
    const n = nodes[index];
    if (!n) return;
    const st = useDoc.getState();
    const snapshot = snapshotObjects();
    const closed = isClosedPath(o.d);
    // single source of truth for cusp<->smooth so dbl-click matches the
    // options-bar buttons and always stamps t correctly
    const target = nodeTypeOf(n) === "cusp" ? "smooth" : "cusp";
    st.updateObject(objId, renormPath(o, setNodesType(nodes, [index], target, closed)));
    st.pushHistory(snapshot);
  };

  useEffect(() => {
    deleteNodesRef.current = deleteSelectedNodes;
    nodeOpRef.current = runNodeOp;
  });

  /** Double-click on a path body inserts a corner node at the nearest point. */
  const insertNodeAt = (objId: string, clientX: number, clientY: number): boolean => {
    const o = getPath(objId);
    if (!o) return false;
    const r = getRect();
    const cam = useDoc.getState().camera;
    const wx = (clientX - r.left - cam.x) / cam.zoom;
    const wy = (clientY - r.top - cam.y) / cam.zoom;
    // into object-local frame (unrotate about bbox center)
    let lx = wx - o.x, ly = wy - o.y;
    if (o.rotation) {
      const a = (-o.rotation * Math.PI) / 180;
      const cx = o.w / 2, cy = o.h / 2;
      const dx = lx - cx, dy = ly - cy;
      lx = cx + dx * Math.cos(a) - dy * Math.sin(a);
      ly = cy + dx * Math.sin(a) + dy * Math.cos(a);
    }
    const nodes = editablePathNodes(o);
    if (nodes.length < 1) return false;
    const closed = isClosedPath(o.d);
    const segs: [number, number][] = [];
    for (let i = 0; i < nodes.length - 1; i++) segs.push([i, i + 1]);
    if (closed && nodes.length >= 3) segs.push([nodes.length - 1, 0]);
    const tol = (viewport().coarse ? 20 : 12) / cam.zoom;
    // best point on the path under the cursor, plus the segment parameter t
    // so the split can rebuild the curve without changing its shape
    const nearest = (): { si: number; dist: number; px: number; py: number; t: number } | null => {
      let best: { si: number; dist: number; px: number; py: number; t: number } | null = null;
      const consider = (
        si: number, ax: number, ay: number, bx: number, by: number, t0: number, t1: number
      ) => {
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        // project the click onto the piece: the node lands where clicked,
        // not at the segment midpoint
        const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((lx - ax) * dx + (ly - ay) * dy) / len2));
        const px = ax + t * dx, py = ay + t * dy;
        const d = Math.hypot(lx - px, ly - py);
        if (!best || d < best.dist) {
          best = { si, dist: d, px, py, t: t0 + t * (t1 - t0) };
        }
      };
      segs.forEach(([a, b], si) => {
        const p = nodes[a], c = nodes[b];
        if (p.h2 || c.h1) {
          const c1x = p.x + (p.h2?.x ?? 0), c1y = p.y + (p.h2?.y ?? 0);
          const c2x = c.x + (c.h1?.x ?? 0), c2y = c.y + (c.h1?.y ?? 0);
          let px = p.x, py = p.y;
          for (let k = 1; k <= 16; k++) {
            const t = k / 16, u = 1 - t;
            const qx = u * u * u * p.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * c.x;
            const qy = u * u * u * p.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * c.y;
            consider(si, px, py, qx, qy, (k - 1) / 16, k / 16);
            px = qx; py = qy;
          }
        } else {
          consider(si, p.x, p.y, c.x, c.y, 0, 1);
        }
      });
      return best;
    };
    const found = nearest();
    if (!found || found.dist > tol) return false;
    const st = useDoc.getState();
    const snapshot = snapshotObjects();
    // exact de Casteljau split at the clicked parameter: a curved segment
    // keeps its shape instead of collapsing to straight lines
    const split = insertNodeAtT(nodes, segs[found.si][0], found.t, closed);
    if (split.index < 0) return false;
    st.updateObject(objId, renormPath(o, split.nodes));
    st.pushHistory(snapshot);
    // select the path so the node overlay (and the new node) is visible
    st.setSelection([objId]);
    setNodeSel({ objId, idx: [split.index] });
    return true;
  };

  const deleteSelectedNodes = (keepShape = true): boolean => {
    const cur = nodeSelRef.current;
    if (!cur || cur.idx.length === 0) return false;
    const o = getPath(cur.objId);
    if (!o) return false;
    const nodes = editablePathNodes(o);
    const closed = isClosedPath(o.d);
    const min = closed ? 3 : 2;
    // keep-shape (Del) re-aims the neighbors over the hole; Ctrl+Del is plain
    const keep = keepShape
      ? deleteNodesKeepShape(nodes, cur.idx, closed)
      : nodes.filter((_, i) => !cur.idx.includes(i));
    if (keep.length < min) {
      flashErr(`a path needs at least ${min} nodes`);
      return true;
    }
    const st = useDoc.getState();
    const snapshot = snapshotObjects();
    st.updateObject(cur.objId, renormPath(o, keep));
    st.pushHistory(snapshot);
    setNodeSel({ objId: cur.objId, idx: [] });
    return true;
  };

  /** The path the node tool is editing: the node selection's owner, else the
   *  single selected path (multi-select falls back to the first path so the
   *  marquee / Ctrl+A / Tab keep working instead of silently doing nothing). */
  const activeNodePath = (): PathObj | undefined => {
    const st = useDoc.getState();
    const cur = nodeSelRef.current;
    const owned = cur ? getPath(cur.objId) : undefined;
    if (owned) return owned;
    const paths = st.objects.filter(
      (o): o is PathObj =>
        st.selection.includes(o.id) && o.kind === "path" && !o.locked && !o.hidden
    );
    return paths.length >= 1 ? paths[0] : undefined;
  };

  /** Node operations shared by the options bar, right-click menu and keys.
   *  Payload ops carry coordinates (e.g. the X/Y fields in the options bar);
   *  every op writes one undo step and keeps the selection meaningful. */
  interface NodeOpPayload { op: string; x?: number | null; y?: number | null }
  const runNodeOp = (opOr: string | NodeOpPayload) => {
    const op = typeof opOr === "string" ? opOr : opOr.op;
    const cur = nodeSelRef.current;
    if (!cur || cur.idx.length === 0) { flashErr("select nodes first"); return; }
    const o = getPath(cur.objId);
    if (!o) return;
    const nodes = editablePathNodes(o);
    const closed = isClosedPath(o.d);
    const st = useDoc.getState();
    const snapshot = snapshotObjects();
    const idxs = [...cur.idx].sort((a, b) => a - b);
    switch (op) {
      case "cusp":
      case "smooth":
      case "sym":
        st.updateObject(o.id, renormPath(o, setNodesType(nodes, idxs, op, closed)));
        break;
      case "toggleType": {
        const allSmooth = idxs.every((i) => nodes[i] && nodeTypeOf(nodes[i]) !== "cusp");
        st.updateObject(
          o.id,
          renormPath(o, setNodesType(nodes, idxs, allSmooth ? "cusp" : "smooth", closed))
        );
        break;
      }
      case "insert": {
        let next = nodes;
        const born: number[] = [];
        let shift = 0;
        for (let k = 0; k < idxs.length - 1; k++) {
          if (idxs[k + 1] - idxs[k] !== 1) continue; // adjacent pairs only
          const r = insertNodeMidpoint(next, idxs[k] + shift, closed);
          if (r.index < 0) continue;
          next = r.nodes;
          born.push(r.index);
          shift++;
        }
        // closed path: the last node and node 0 are adjacent too (closing
        // segment); its new node lands at the end, so nothing shifts
        if (closed && nodes.length > 2 && idxs.includes(0) && idxs.includes(nodes.length - 1)) {
          const r = insertNodeMidpoint(next, nodes.length - 1 + shift, closed);
          if (r.index >= 0) {
            next = r.nodes;
            born.push(r.index);
          }
        }
        if (born.length === 0) {
          flashErr("select two adjacent nodes to insert between them");
          return;
        }
        st.updateObject(o.id, renormPath(o, next));
        setNodeSel({ objId: o.id, idx: born });
        break;
      }
      case "dup": {
        const next = duplicateNodes(nodes, idxs);
        const born = idxs.map((i, k) => i + 1 + k); // copies follow originals
        st.updateObject(o.id, renormPath(o, next));
        setNodeSel({ objId: o.id, idx: born });
        break;
      }
      case "join": {
        const r = joinNodes(nodes, idxs);
        if (!r) { flashErr("select exactly two nodes to join"); return; }
        st.updateObject(o.id, renormPath(o, r.nodes));
        setNodeSel({ objId: o.id, idx: [r.index] });
        break;
      }
      case "alignH":
        st.updateObject(o.id, renormPath(o, alignNodes(nodes, idxs, "h")));
        break;
      case "alignV":
        st.updateObject(o.id, renormPath(o, alignNodes(nodes, idxs, "v")));
        break;
      case "reverse":
        st.updateObject(o.id, renormPath(o, reversePathNodes(nodes)));
        setNodeSel({ objId: o.id, idx: [] });
        break;
      case "closePath": {
        if (closed) return; // idempotent: no history when already closed
        st.updateObject(o.id, renormPath({ ...o, d: `${o.d ?? ""} Z` }, nodes));
        break;
      }
      case "openPath": {
        if (!closed) return; // idempotent: no history when already open
        st.updateObject(o.id, renormPath({ ...o, d: (o.d ?? "").replace(/\s*Z\s*$/i, "") }, nodes));
        break;
      }
      case "moveNodeTo": {
        // options-bar X/Y: world-space target for the first selected node;
        // unedited axes arrive as null and keep their live value. Typed
        // entries are exact (no magnetic snap); rotation is honored by
        // routing through world<->local so rotated paths move correctly.
        const target: { x?: number | null; y?: number | null } =
          typeof opOr === "object" ? opOr : {};
        const head = nodes[idxs[0]];
        if (!head) return;
        const hw = pathNodeWorld(o, head);
        const tx = typeof target.x === "number" ? target.x : hw.x;
        const ty = typeof target.y === "number" ? target.y : hw.y;
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
        const local = worldToPathLocal(o, tx, ty);
        const dx = Math.round((local.x - head.x) * 10) / 10;
        const dy = Math.round((local.y - head.y) * 10) / 10;
        if (dx === 0 && dy === 0) return;
        const idxSet = new Set(idxs);
        const moved = nodes.map((n, i) =>
          idxSet.has(i) ? { ...n, x: n.x + dx, y: n.y + dy } : n
        );
        st.updateObject(o.id, renormPath(o, moved));
        break;
      }
      default:
        return;
    }
    st.pushHistory(snapshot);
  };

  /** Rubber-band node selection: every node of the active path inside the
   *  dragged rectangle is selected (Shift adds to the current set). */
  const finishNodeMarquee = (clientX: number, clientY: number) => {
    if (useDoc.getState().areaSelect) useDoc.getState().setAreaSelect(false); // touch "Area" is one-shot
    const g = nodeMarqueeRef.current;
    nodeMarqueeRef.current = null;
    setNodeMarquee(null);
    if (!g) return;
    const o = activeNodePath();
    if (!o || o.kind !== "path") return;
    const r = getRect();
    const cam = useDoc.getState().camera;
    const wx0 = (Math.min(g.sx, clientX) - r.left - cam.x) / cam.zoom;
    const wy0 = (Math.min(g.sy, clientY) - r.top - cam.y) / cam.zoom;
    const wx1 = (Math.max(g.sx, clientX) - r.left - cam.x) / cam.zoom;
    const wy1 = (Math.max(g.sy, clientY) - r.top - cam.y) / cam.zoom;
    // into the object's local frame (axis-aligned bounds of the rotated box)
    let lx0 = wx0 - o.x, ly0 = wy0 - o.y, lx1 = wx1 - o.x, ly1 = wy1 - o.y;
    if (o.rotation) {
      const a = (-o.rotation * Math.PI) / 180;
      const cx = o.w / 2, cy = o.h / 2;
      const rot = (px: number, py: number) => {
        const dx = px - cx, dy = py - cy;
        return {
          x: cx + dx * Math.cos(a) - dy * Math.sin(a),
          y: cy + dx * Math.sin(a) + dy * Math.cos(a),
        };
      };
      const corners = [rot(lx0, ly0), rot(lx1, ly0), rot(lx1, ly1), rot(lx0, ly1)];
      lx0 = Math.min(...corners.map((p) => p.x));
      lx1 = Math.max(...corners.map((p) => p.x));
      ly0 = Math.min(...corners.map((p) => p.y));
      ly1 = Math.max(...corners.map((p) => p.y));
    }
    const hit = editablePathNodes(o)
      .map((n, i) => (n.x >= lx0 && n.x <= lx1 && n.y >= ly0 && n.y <= ly1 ? i : -1))
      .filter((i) => i >= 0);
    const idx = g.add ? Array.from(new Set([...g.base, ...hit])) : hit;
    setNodeSel({ objId: o.id, idx });
  };

  /** Press on a segment: select its two endpoint nodes, then (if the pointer
   *  moves) drag the segment itself — a straight one bows into a curve, a
   *  curved one bulges, with the segment's midpoint tracking the cursor. */
  const onSegDown = (e: React.MouseEvent, objId: string, si: number) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault();
    const o = getPath(objId);
    if (!o) return;
    const nodes = editablePathNodes(o);
    if (nodes.length < 2) return;
    const segs: [number, number][] = [];
    for (let i = 0; i < nodes.length - 1; i++) segs.push([i, i + 1]);
    if (isClosedPath(o.d) && nodes.length >= 3) segs.push([nodes.length - 1, 0]);
    const seg = segs[si];
    if (!seg) return;
    const cur = nodeSelRef.current;
    const idx =
      (e.shiftKey || useDoc.getState().multiSelect) && cur?.objId === objId
        ? Array.from(new Set([...cur.idx, seg[0], seg[1]]))
        : [seg[0], seg[1]];
    setNodeSel({ objId, idx });
    segDragRef.current = {
      objId, si, orig: nodes, snapshot: snapshotObjects(),
      moved: false, sx: e.clientX, sy: e.clientY,
    };
    setDragCursor(CURSOR.bending);
    useDoc.getState().setGestureActive(true);
  };

  // ---------- right-click context menu (tool- and target-aware) ----------
  // ---------- NestClip targeting (context menu → click a frame) ----------
  const applyNestClip = (targetId: string) => {
    const srcIds = nestClipSrcRef.current;
    setNestClipSrc(null);
    setNestHoverId(null);
    if (!srcIds || srcIds.length === 0 || srcIds.includes(targetId)) return;
    const st = useDoc.getState();
    // 1–3 objects at once; a frame holds at most MAX_FRAME_CONTENTS
    const err = nestManyError(st.objects, srcIds, targetId);
    if (err) {
      flashErr(err);
      return;
    }
    // the content stays selected after the clip, but the next click must pick the parent
    clipEnteredRef.current.clear();
    st.checkpoint();
    // one undo step covers the clip links + placement: one photo covers the
    // frame, one shape centres, several keep their layout centred as a block;
    // all paint just above the frame (one left BELOW it hid under its fill)
    useDoc.setState((s) => ({ objects: nestInto(s.objects, srcIds, targetId) }));
    // the parent is the selection afterwards: the box sits on the frame, not
    // on the clipped content (user: "the box still persists" on the child)
    useDoc.getState().setSelection([targetId]);
  };

  const openContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // touch: the long-press in the touch layer opens the menu (Android's own
    // contextmenu event would double it; iOS never sends one)
    const pt = (e.nativeEvent as PointerEvent).pointerType;
    const keyboardMenu = e.clientX === 0 && e.clientY === 0;
    if (pt === "touch" || (lastPointerTypeRef.current === "touch" && !keyboardMenu && !pt)) return;
    openContextMenuAt(e.target as Element, e.clientX, e.clientY);
  };
  const openContextMenuAt = (target: Element | null, clientX: number, clientY: number) => {
    let st = useDoc.getState();
    const guideId = target?.closest?.("[data-guide]")?.getAttribute("data-guide");
    if (guideId) {
      const locked = !!st.page.guidesLocked;
      st.setActiveGuide(guideId);
      setCtxMenu({
        x: clientX, y: clientY,
        items: [
          { label: "Delete Guide", danger: true, disabled: locked, run: () => useDoc.getState().removeGuide(guideId) },
          { label: locked ? "Unlock Guides" : "Lock Guides", run: () => useDoc.getState().setGuidesLocked(!locked) },
          { label: "Clear All Guides", run: () => useDoc.getState().clearGuides() },
          { sep: true, label: "" },
          { label: rulersVisibleRef.current ? "Hide Rulers" : "Show Rulers", hint: "Shift+R", run: () => toggleRulers(rulersVisibleRef.current) },
        ],
      });
      return;
    }
    const oidEl = target?.closest?.("[data-oid]");
    const rawOid = oidEl?.getAttribute("data-oid") ?? null;
    // NestClip: right-click on clipped content targets its PARENT frame (the
    // menu then offers "Edit Nested Object(s)") unless the user is inside
    const oid = rawOid ? clipPickTarget(st.objects, rawOid, st.selection.filter((s) => clipEnteredRef.current.has(s))) : null;
    const o = oid ? st.objects.find((x) => x.id === oid) : undefined;
    // right-press selects what's under the cursor, like a first left click
    if (o && !o.locked && !o.hidden && !st.selection.includes(o.id)) {
      st.setSelection([o.id]);
      // re-read: the menu's enabled/disabled states must reflect the NEW
      // selection (the old snapshot greyed out NestClip, enabled Group wrongly)
      st = useDoc.getState();
    }
    const items: CtxItem[] = [];

    // shared background entries: selection, zoom, page fit
    const bgItems = (): CtxItem[] => {
      const out: CtxItem[] = [];
      out.push({ label: rulersVisibleRef.current ? "Hide Rulers" : "Show Rulers", hint: "Shift+R", run: () => toggleRulers(rulersVisibleRef.current) });
      if ((st.page.guides ?? []).length > 0) {
        out.push(
          { label: st.page.guidesLocked ? "Unlock Guides" : "Lock Guides", run: () => useDoc.getState().setGuidesLocked(!st.page.guidesLocked) },
          { label: "Clear All Guides", run: () => useDoc.getState().clearGuides() },
        );
      }
      out.push({ sep: true, label: "" });
      if (st.objects.length > 0) {
        out.push({ label: "Select All", hint: "Ctrl+A", run: () => useDoc.getState().selectAll() });
      }
      if (st.selection.length > 0) {
        out.push({ label: "Deselect", run: () => useDoc.getState().clearSelection() });
      }
      if (st.clipboard) {
        out.push({ label: "Paste", hint: "Ctrl+V", run: () => clipFlash("pasted", useDoc.getState().pasteClipboard()) });
      }
      out.push(
        { sep: true, label: "" },
        {
          label: "Zoom In",
          run: () => { const r = getRect(); useDoc.getState().zoomAt(r.width / 2, r.height / 2, 1.5); },
        },
        {
          label: "Zoom Out",
          run: () => { const r = getRect(); useDoc.getState().zoomAt(r.width / 2, r.height / 2, 1 / 1.5); },
        },
        { label: "Fit Page", hint: "Shift+1", run: () => fitPage() },
        ...(st.selection.length > 0 ? [{ label: "Zoom to Selection", hint: "Shift+2", run: () => zoomToSelection() }] : []),
      );
      return out;
    };

    // node tool: node-level operations on paths, conversion for shapes
    if (st.tool === "node") {
      if (o) {
        if (o.kind === "path") {
          items.push({
            label: "Insert Node Here",
            run: () => { insertNodeAt(o.id, clientX, clientY); },
          });
          const ns = nodeSelRef.current;
          if (ns && ns.objId === o.id && ns.idx.length > 0) {
            items.push(
              {
                label: ns.idx.length === 1 ? "Delete Node" : `Delete ${ns.idx.length} Nodes`,
                hint: "Del",
                danger: true,
                run: () => { deleteSelectedNodes(true); },
              },
              {
                label: "Insert at Midpoints",
                hint: "Ins",
                run: () => { runNodeOp("insert"); },
              },
              {
                label: "Duplicate Nodes",
                hint: "Shift+D",
                run: () => { runNodeOp("dup"); },
              },
              { sep: true, label: "" },
              {
                label: "Make Cusp (corner)",
                run: () => { runNodeOp("cusp"); },
              },
              {
                label: "Make Smooth",
                run: () => { runNodeOp("smooth"); },
              },
              {
                label: "Make Symmetrical",
                run: () => { runNodeOp("sym"); },
              },
              { sep: true, label: "" },
              {
                label: ns.idx.length === 2 ? "Join Nodes" : "Join Nodes (2)",
                hint: "Shift+J",
                disabled: ns.idx.length !== 2,
                run: () => { runNodeOp("join"); },
              },
              { sep: true, label: "" },
              {
                label: "Align Nodes Horizontally",
                disabled: ns.idx.length < 2,
                run: () => { runNodeOp("alignH"); },
              },
              {
                label: "Align Nodes Vertically",
                disabled: ns.idx.length < 2,
                run: () => { runNodeOp("alignV"); },
              },
              {
                label: "Reverse Path Direction",
                run: () => { runNodeOp("reverse"); },
              },
              isClosedPath(o.d)
                ? { label: "Open Path", run: () => { runNodeOp("openPath"); } }
                : { label: "Close Path", run: () => { runNodeOp("closePath"); } },
            );
          }
        } else if (o.kind !== "text" && o.kind !== "image") {
          items.push({
            label: "Convert to Path",
            run: () => {
              const s = useDoc.getState();
              const cur = s.objects.find((x) => x.id === o.id);
              if (!cur || cur.kind === "path" || cur.kind === "text" || cur.kind === "image") return;
              const p = shapeToPath(cur);
              if (!p) return;
              s.checkpoint();
              useDoc.setState((u) => ({
                objects: u.objects.map((x) => (x.id === o.id ? p : x)),
              }));
            },
          });
        }
      }
      items.push(...bgItems());
      setCtxMenu({ x: clientX, y: clientY, items });
      return;
    }

    // bezier in progress: finish or close the live path
    if (st.tool === "bezier" && bezLiveRef.current.length >= 2) {
      items.push(
        { label: "Finish Path", hint: "Enter", run: () => commitBezier(false) },
        { label: "Close Path", run: () => commitBezier(true) },
      );
      setCtxMenu({ x: clientX, y: clientY, items });
      return;
    }

    // object under the cursor: the standard object menu
    if (o) {
      const editable = !o.locked && !o.hidden;
      if (o.kind === "text" && (SELECT_TOOLS.includes(st.tool) || st.tool === "text")) {
        items.push({ label: "Edit Text", run: () => openEditor(o.id, o.text, false) });
      }
      if (o.kind === "image") {
        // every selected image when the clicked one is part of the selection
        const ids = st.selection.includes(o.id) ? st.selection : [o.id];
        const busy = Object.keys(useBgRemoval.getState().jobs).length > 0;
        items.push({
          label: "Edit Image…",
          disabled: !editable,
          run: () => openImageEditor(o.id),
        });
        items.push({
          label: "Remove Background",
          disabled: !editable || busy,
          run: () => void removeBackgrounds(ids),
        });
      }
      items.push(
        {
          label: "Duplicate", hint: "Ctrl+D", disabled: !editable,
          run: () => useDoc.getState().duplicateSelection(),
        },
        // menu clipboard = the in-memory copy (menus can't read the system
        // clipboard without a permission prompt; Ctrl+V also reads other tabs)
        { label: "Cut", hint: "Ctrl+X", disabled: !editable, run: () => clipFlash("cut", useDoc.getState().cutSelection()) },
        { label: "Copy", hint: "Ctrl+C", disabled: !editable, run: () => clipFlash("copied", useDoc.getState().copySelection()) },
        { label: "Paste", hint: "Ctrl+V", disabled: !useDoc.getState().clipboard, run: () => clipFlash("pasted", useDoc.getState().pasteClipboard()) },
        {
          label: "Push to Centre", hint: "P", disabled: !editable,
          run: () => { useDoc.getState().centerSelectionOnPage(); },
        },
        {
          label: "Bring to Front", disabled: !editable,
          run: () => useDoc.getState().bringToFront(),
        },
        {
          label: "Bring Forward", disabled: !editable,
          run: () => useDoc.getState().bringForward(),
        },
        {
          label: "Send to Back", disabled: !editable,
          run: () => useDoc.getState().sendToBack(),
        },
        {
          label: "Send Backward", disabled: !editable,
          run: () => useDoc.getState().sendBackward(),
        },
        {
          // 1–3 selected objects (user 2026-12-07: up to 3 in one frame)
          label: st.selection.length > 1 ? `NestClip ${st.selection.length} Inside…` : "NestClip Inside…",
          disabled: !editable || !st.selection.includes(o.id) || st.selection.length > MAX_FRAME_CONTENTS ||
            st.objects.some((x) => st.selection.includes(x.id) && (x.locked || x.hidden)),
          run: () => setNestClipSrc([...st.selection]),
        },
        // GROUP-LAYER: flat grouping (Corel/Canva). Group merges the editable
        // selection into one group; Ungroup dissolves every touched group.
        {
          label: "Group",
          hint: "Ctrl+G",
          disabled: st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden).length < 2,
          run: () => useDoc.getState().groupSelection(),
        },
        {
          label: "Ungroup",
          hint: "Ctrl+Shift+G",
          disabled: !st.objects.some((x) => st.selection.includes(x.id) && groupIdOf(x)),
          run: () => useDoc.getState().ungroupSelection(),
        },
        {
          label: "Create Outlines",
          hint: "Ctrl+Shift+O",
          disabled: !st.objects.some((x) => st.selection.includes(x.id) && x.kind === "text" && !x.locked && !x.hidden),
          run: () => { void createOutlines(); },
        },
        {
          label: "Type on Path",
          disabled: (() => {
            const sel = st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden);
            return sel.length !== 2 || sel.filter((x) => x.kind === "text").length !== 1 || !sel.some((x) => x.kind !== "text" && x.kind !== "image");
          })(),
          run: () => { attachSelectionToPath(); },
        },
        {
          label: "Release Text Path",
          disabled: !st.objects.some((x) => st.selection.includes(x.id) && x.kind === "text" && (x.onPath || x.curve)),
          run: () => releaseSelectionTextPath(),
        },
        {
          label: "Expand Repeat",
          disabled: !st.objects.some((x) => st.selection.includes(x.id) && x.repeat && !x.locked && !x.hidden),
          run: () => useDoc.getState().expandRepeatSelection(),
        },
        {
          label: "Combine: Union",
          disabled: st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden).length < 2,
          run: () => useDoc.getState().combineSelection("union"),
        },
        {
          label: "Combine: Subtract",
          disabled: st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden).length < 2,
          run: () => useDoc.getState().combineSelection("subtract"),
        },
        {
          label: "Combine: Intersect",
          disabled: st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden).length < 2,
          run: () => useDoc.getState().combineSelection("intersect"),
        },
        {
          label: "Combine: Exclude",
          disabled: st.objects.filter((x) => st.selection.includes(x.id) && !x.locked && !x.hidden).length < 2,
          run: () => useDoc.getState().combineSelection("exclude"),
        },
        // on clipped content: extraction + centering (selection-driven)
        ...(clipRefOf(o)
          ? [
              {
                label: "Extract from Frame",
                run: () => useDoc.getState().extractClipSelection(),
              },
              {
                label: "Center in Frame",
                run: () => useDoc.getState().centerClipContent(),
              },
              {
                label: "Fit to Frame",
                run: () => useDoc.getState().fitClipContent("fit"),
              },
              {
                label: "Fill Frame",
                run: () => useDoc.getState().fitClipContent("fill"),
              },
              {
                label: "Stretch in Frame",
                run: () => useDoc.getState().fitClipContent("stretch"),
              },
            ]
          : []),
        // on a frame WITH contents: jump into the children (they become the
        // selection, ready to move/resize/style). Hidden when the frame holds
        // nothing — per spec, "only shows for object with nested objects".
        ...(isClipFrame(o) && st.objects.some((x) => clipRefOf(x) === o.id)
          ? [
              {
                label: "Edit Nested Object(s)",
                run: () => {
                  useDoc.getState().selectFrameContents(o.id);
                  clipEnteredRef.current = new Set(useDoc.getState().selection);
                },
              },
              {
                label: "Extract All Contents",
                run: () => useDoc.getState().extractAllFromFrame(o.id),
              },
              {
                label: "Remove Frame",
                danger: true,
                run: () => useDoc.getState().removeClipFrame(o.id),
              },
            ]
          : []),
        {
          label: o.hidden ? "Show" : "Hide",
          run: () => {
            const s = useDoc.getState();
            s.checkpoint();
            s.updateObject(o.id, { hidden: !o.hidden });
            if (!o.hidden) s.setSelection(s.selection.filter((x) => x !== o.id));
          },
        },
        {
          label: "Guides at Selection Edges",
          run: () => {
            const s2 = useDoc.getState();
            const b = selectionBox(s2.objects, s2.selection);
            if (!b) return;
            for (const k of ["left", "right", "top", "bottom"] as const) { const g = guideAtBox(b, k); s2.addGuide(g.axis, g.pos); }
          },
        },
        {
          label: "Guides at Selection Centre",
          run: () => {
            const s2 = useDoc.getState();
            const b = selectionBox(s2.objects, s2.selection);
            if (!b) return;
            for (const k of ["center", "middle"] as const) { const g = guideAtBox(b, k); s2.addGuide(g.axis, g.pos); }
          },
        },
        { sep: true, label: "" },
        {
          label: "Delete", hint: "Del", danger: true, disabled: !editable,
          run: () => useDoc.getState().deleteSelection(),
        },
      );
      setCtxMenu({ x: clientX, y: clientY, items });
      return;
    }

    setCtxMenu({ x: clientX, y: clientY, items: bgItems() });
  };

  openCtxAtRef.current = openContextMenuAt;

  // changing tools closes any open context menu (and the one-shot Area toggle)
  useEffect(() => {
    setCtxMenu(null);
    if (useDoc.getState().areaSelect) useDoc.getState().setAreaSelect(false);
  }, [tool]);

  // TOUCH: the soft keyboard shrinks the visual viewport; pan the camera so
  // the text being edited stays visible (never the page: body can't scroll)
  const liveEditId = editing?.id ?? null;
  useEffect(() => {
    if (!liveEditId || !coarse) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const st = useDoc.getState();
      const o = st.objects.find((x) => x.id === liveEditId);
      if (!o) return;
      const r = getRect();
      const cam = st.camera;
      const top = r.top + cam.y + o.y * cam.zoom;
      const bottom = top + o.h * cam.zoom;
      const visTop = vv.offsetTop + 64; // room for the action bar
      const visBottom = vv.offsetTop + vv.height - 16;
      let dy = 0;
      if (bottom > visBottom) dy = visBottom - bottom;
      if (top + dy < visTop) dy = visTop - top;
      if (Math.abs(dy) > 1) st.panBy(0, dy);
    };
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    const t = window.setTimeout(fit, 350); // after the keyboard animation
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveEditId, coarse]);

  const placeBezierNode = (wx: number, wy: number) => {
    const st = useDoc.getState();
    const live = bezLiveRef.current;
    const rwx = Math.round(wx * 10) / 10, rwy = Math.round(wy * 10) / 10;
    if (live.length >= 3) {
      const f = live[0];
      if (Math.hypot(rwx - f.x, rwy - f.y) < (viewport().coarse ? 20 : 10) / st.camera.zoom) {
        commitBezier(true);
        return;
      }
    }
    const next = [...live, { x: rwx, y: rwy, h1: null, h2: null }];
    setBez(next);
    setBezRubber(null);
    bezHoldRef.current = { index: next.length - 1 };
  };

  // ---------- eraser: splits line/path strokes along the gesture ----------
  const beginErase = (wx: number, wy: number) => {
    const st = useDoc.getState();
    eraserRef.current = {
      pts: [{ x: Math.round(wx), y: Math.round(wy) }],
      // screen-constant radius from the eraser's own SIZE, not outline WIDTH
      radius: st.toolOpts.eraserSize / st.camera.zoom,
      snapshot: st.objects, // a reference: the stroke writes nothing until release
    };
    // a pointer gesture: keys (undo, delete) and async inserts wait for it
    st.setGestureActive(true);
    setEraserLive([...eraserRef.current.pts]);
  };

  const applyErase = () => {
    const g = eraserRef.current;
    eraserRef.current = null;
    setEraserLive([]);
    if (!g || g.pts.length === 0) return;
    const st = useDoc.getState();
    const es = g.pts;
    // rotation-aware: unrotate eraser stroke + test point into the object's
    // local frame (bbox origin, unrotated about bbox center)
    const toLocalPts = (o: VecObject): { x: number; y: number }[] => {
      if (!o.rotation) return es.map((p) => ({ x: p.x - o.x, y: p.y - o.y }));
      const a = (-o.rotation * Math.PI) / 180;
      const cos = Math.cos(a), sin = Math.sin(a);
      const cx = o.w / 2, cy = o.h / 2;
      return es.map((p) => {
        const lx = p.x - o.x, ly = p.y - o.y;
        const dx = lx - cx, dy = ly - cy;
        return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
      });
    };
    const hitLocal = (o: VecObject, les: { x: number; y: number }[], x: number, y: number) => {
      void o;
      for (let i = 0; i < les.length; i++) {
        const a = les[Math.max(0, i - 1)], b = les[i];
        if (distToSeg(x, y, a.x, a.y, b.x, b.y) < g.radius) return true;
      }
      return false;
    };
    const removeIds = new Set<string>();
    const add: VecObject[] = [];
    // perimeter sampler for closed shapes: any touch deletes the whole
    // shape (splitting fills is out of scope); open strokes split below.
    const samplePerimeter = (o: VecObject): { x: number; y: number }[] | null => {
      const PER = 10;
      const edge = (ax: number, ay: number, bx: number, by: number): { x: number; y: number }[] => {
        const out: { x: number; y: number }[] = [];
        for (let k = 0; k <= PER; k++) {
          out.push({ x: ax + ((bx - ax) * k) / PER, y: ay + ((by - ay) * k) / PER });
        }
        return out;
      };
      switch (o.kind) {
        case "rect":
          return [
            ...edge(0, 0, o.w, 0),
            ...edge(o.w, 0, o.w, o.h),
            ...edge(o.w, o.h, 0, o.h),
            ...edge(0, o.h, 0, 0),
            { x: o.w / 2, y: o.h / 2 },
          ];
        case "ellipse": {
          const out: { x: number; y: number }[] = [];
          for (let k = 0; k < 40; k++) {
            const a = (k / 40) * Math.PI * 2;
            out.push({
              x: o.w / 2 + (o.w / 2) * Math.cos(a),
              y: o.h / 2 + (o.h / 2) * Math.sin(a),
            });
          }
          out.push({ x: o.w / 2, y: o.h / 2 });
          return out;
        }
        case "polygon":
        case "star": {
          const raw =
            o.kind === "polygon"
              ? polygonPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.sides)
              : starPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.points, o.innerRatio);
          const verts = raw.split(" ").map((s) => {
            const [vx, vy] = s.split(",").map(Number);
            return { x: vx, y: vy };
          });
          const out: { x: number; y: number }[] = [];
          for (let i = 0; i < verts.length; i++) {
            out.push(...edge(verts[i].x, verts[i].y, verts[(i + 1) % verts.length].x, verts[(i + 1) % verts.length].y));
          }
          out.push({ x: o.w / 2, y: o.h / 2 });
          return out;
        }
        default:
          return null;
      }
    };
    for (const o of st.objects) {
      if (o.locked || o.hidden) continue;
      // closed shapes + text + images: whole-object delete on any touch.
      // text/images erase by body hit; geometric shapes by perimeter or fill.
      // all tests run in the object's local (unrotated) frame.
      const les = toLocalPts(o);
      if (o.kind === "rect" || o.kind === "ellipse" || o.kind === "polygon" || o.kind === "star") {
        const samples = samplePerimeter(o);
        if (samples && samples.some((p) => hitLocal(o, les, p.x, p.y))) removeIds.add(o.id);
        continue;
      }
      if (o.kind === "text" || o.kind === "image") {
        const inside =
          les.some((p) => p.x >= -g.radius && p.x <= o.w + g.radius && p.y >= -g.radius && p.y <= o.h + g.radius) ||
          hitLocal(o, les, o.w / 2, o.h / 2);
        if (inside) removeIds.add(o.id);
        continue;
      }
      let local: { x: number; y: number }[] | null = null;
      if (o.kind === "line") {
        local = [{ x: 0, y: 0 }, { x: o.w, y: o.h }];
      } else if (o.kind === "path") {
        // curved/compound d without nodes would be flattened into garbage
        if (!o.nodes && !isPlainPolylineD(o.d)) continue;
        const pts = o.nodes ? sampleNodes(o.nodes) : parsePathPoints(o.d ?? "");
        if (pts.length >= 2) local = pts;
      }
      if (!local) continue;
      local = densify(local, Math.max(1, g.radius / 2));
      const erased = local.map((p) => hitLocal(o, les, p.x, p.y));
      if (!erased.some(Boolean)) continue;
      // split in local frame, then lift runs back to world for new objects
      const toWorldPt = (p: { x: number; y: number }) => {
        if (!o.rotation) return { x: p.x + o.x, y: p.y + o.y };
        const a = (o.rotation * Math.PI) / 180;
        const cos = Math.cos(a), sin = Math.sin(a);
        const cx = o.w / 2, cy = o.h / 2;
        const dx = p.x - cx, dy = p.y - cy;
        return { x: o.x + cx + dx * cos - dy * sin, y: o.y + cy + dx * sin + dy * cos };
      };
      const worldLocal = local.map(toWorldPt);
      const runs: { x: number; y: number }[][] = [];
      let cur: { x: number; y: number }[] = [];
      for (let i = 0; i < worldLocal.length; i++) {
        if (!erased[i]) cur.push(worldLocal[i]);
        else {
          if (cur.length >= 2) runs.push(cur);
          cur = [];
        }
      }
      if (cur.length >= 2) runs.push(cur);
      if (runs.length === 0) {
        // fully erased -> object goes; a surviving fragment too small
        // to split keeps the original (no silent data loss)
        if (erased.every(Boolean)) removeIds.add(o.id);
        continue;
      }
      removeIds.add(o.id);
      for (const run of runs) {
        const xs = run.map((p) => p.x), ys = run.map((p) => p.y);
        const bx = Math.min(...xs), by = Math.min(...ys);
        const rel = run.map((p) => ({
          x: Math.round((p.x - bx) * 10) / 10,
          y: Math.round((p.y - by) * 10) / 10,
        }));
        add.push({
          id: uid(), name: `${o.name}+`, kind: "path",
          x: Math.round(bx), y: Math.round(by),
          w: Math.max(1, Math.round((Math.max(...xs) - bx) * 10) / 10),
          h: Math.max(1, Math.round((Math.max(...ys) - by) * 10) / 10),
          rotation: 0, fill: "transparent",
          stroke: o.stroke, strokeWidth: o.strokeWidth, opacity: o.opacity,
          d: freehandToPath(rel),
        } as VecObject);
      }
    }
    if (removeIds.size === 0) return; // untouched: no history written
    // the state just before this erase (not the press-time one): history
    // never rewinds past anything that landed during the stroke
    const snapshot = useDoc.getState().objects;
    const snapshotPage = { ...useDoc.getState().page };
    useDoc.setState((s) => ({
      objects: [...s.objects.filter((o) => !removeIds.has(o.id)), ...add],
      selection: add.map((a) => a.id),
      past: [...s.past, snapshot].slice(-HISTORY_LIMIT),
      pastPage: [...s.pastPage, snapshotPage].slice(-HISTORY_LIMIT),
      future: [],
      futurePage: [],
      dirty: true,
    }));
  };

  // ---------- selection box (transformable objects only) ----------
  const editableSel = objects.filter(
    (o) => selectedIds.has(o.id) && !o.locked && !o.hidden
  );
  const selBox: Box | null = (() => {
    if (!SELECT_TOOLS.includes(tool) || editableSel.length === 0) return null;
    const pts: { x: number; y: number }[] = [];
    for (const o of editableSel) {
      if (!o.rotation) {
        pts.push({ x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h });
        continue;
      }
      const a = (o.rotation * Math.PI) / 180;
      const cos = Math.cos(a), sin = Math.sin(a);
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      for (const [lx, ly] of [[o.x, o.y], [o.x + o.w, o.y], [o.x + o.w, o.y + o.h], [o.x, o.y + o.h]] as const) {
        const dx = lx - cx, dy = ly - cy;
        pts.push({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
      }
    }
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  })();
  // one rotated object: handles sit on its own (rotated) frame, not the
  // world bounding box (rotate mode keeps the world box for the pivot)
  const soloRot =
    editableSel.length === 1 && editableSel[0].rotation % 360 !== 0 && !rotateMode ? editableSel[0] : null;
  const pivotPt =
    pivot ?? (selBox ? { x: selBox.x + selBox.w / 2, y: selBox.y + selBox.h / 2 } : { x: 0, y: 0 });

  // store objects are immutable: the live array IS the snapshot (no clone
  // on every press — that copied every image data URL per click)
  const snapshotObjects = (): VecObject[] => useDoc.getState().objects;

  const onScaleDown = (e: React.MouseEvent, handle: ScaleHandle) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    releaseFieldFocus();
    if (!selBox || editableSel.length === 0) return;
    stopSelNodes();
    resizeRef.current = {
      handle,
      sx: e.clientX, sy: e.clientY,
      box: { ...selBox },
      objs: structuredClone(editableSel),
      snapshot: snapshotObjects(),
      moved: false,
      keepAspect: editableSel.length > 1 && editableSel.some((o) => o.kind === "text"),
      // NestClip: a resized frame carries its contents (user: they must stay
      // inside the parent) — they get the same box mapping as the frame
      followers: (() => {
        const all = useDoc.getState().objects;
        const ids = clipFollowSet(all, editableSel.map((o) => o.id));
        return structuredClone(all.filter((o) => ids.has(o.id)));
      })(),
    };
    useGesture.getState().begin("resize", editableSel.map((o) => o.id));
    setActiveHandle(handle);
    notchRef.current = false;
    setDragCursor(scaleCursor(handle, soloRot?.rotation));
    useDoc.getState().setGestureActive(true);
  };

  /** Resize/rotate own the selection's transforms from the press: stop a
   *  drop-settle or undo glide still running on those nodes (as moves do). */
  const stopSelNodes = () => {
    const root = boxRef.current;
    if (!root) return;
    const ids = new Set(editableSel.map((o) => o.id));
    for (const el of root.querySelectorAll("[data-mv]")) if (ids.has(el.getAttribute("data-mv") ?? "")) stopNode(el);
    const sel = root.querySelector("[data-mv-sel]");
    if (sel) stopNode(sel);
  };

  const onRotateDown = (e: React.MouseEvent) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    releaseFieldFocus();
    if (editableSel.length === 0) return;
    stopSelNodes();
    const { wx, wy } = toWorld(e.clientX, e.clientY);
    const startRot = new Map<string, number>();
    const origPos = new Map<string, { x: number; y: number }>();
    for (const o of editableSel) {
      startRot.set(o.id, o.rotation);
      origPos.set(o.id, { x: o.x + o.w / 2, y: o.y + o.h / 2 });
    }
    // frame-follow: contents of rotated frames slide by their leader's
    // center delta (resolved once — clip refs can't change mid-gesture)
    const st0 = useDoc.getState();
    const followLeader = clipFollowLeaders(st0.objects, startRot.keys());
    const followOrig = new Map<string, { x: number; y: number }>();
    for (const fid of followLeader.keys()) {
      const f = st0.objects.find((x) => x.id === fid);
      if (f) followOrig.set(fid, { x: f.x, y: f.y });
    }
    rotateRef.current = {
      px: pivotPt.x, py: pivotPt.y,
      startAngle: (Math.atan2(wy - pivotPt.y, wx - pivotPt.x) * 180) / Math.PI,
      startRot,
      origPos,
      followOrig,
      followLeader,
      snapshot: snapshotObjects(),
      moved: false,
    };
    useGesture.getState().begin("rotate", editableSel.map((o) => o.id));
    setActiveHandle("rotate");
    notchRef.current = false;
    setDragCursor(CURSOR.rotate);
    useDoc.getState().setGestureActive(true);
  };

  const onPivotDown = (e: React.MouseEvent) => {
    if (pinchRef.current || pinchBlockRef.current) { e.stopPropagation(); return; } // second finger / after a pinch
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    releaseFieldFocus();
    pivotDragRef.current = true;
    setDragCursor(CURSOR.pivot);
  };

  // ---------- shared pan starter (background AND objects) ----------
  const beginPan = (clientX: number, clientY: number) => {
    cameraAnimRef.current?.();
    cameraAnimRef.current = null;
    panVelRef.current = { vx: 0, vy: 0, x: clientX, y: clientY, t: performance.now() };
    const cam = useDoc.getState().camera;
    panRef.current = { sx: clientX, sy: clientY, cx: cam.x, cy: cam.y };
    setPanning(true);
    setDragCursor(CURSOR.panning);
  };

  // ---------- eyedropper ----------
  // One raster per document state, shared by the loupe and clicks. `shown`
  // is the newest finished raster: the loupe keeps using it while a rebuild
  // runs, clicks always await the raster of the state they were made on.
  const samplerRef = useRef<{ objects: VecObject[]; page: Page; promise: Promise<Sampler | null> } | null>(null);
  const shownSamplerRef = useRef<Sampler | null>(null);
  const loupeRef = useRef<HTMLDivElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const loupeHexRef = useRef<HTMLSpanElement>(null);
  const loupeChipRef = useRef<HTMLSpanElement>(null);
  const loupePosRef = useRef<{ x: number; y: number } | null>(null);

  const getSampler = (): Promise<Sampler | null> => {
    const { objects: objs, page: pg } = useDoc.getState();
    const cur = samplerRef.current;
    if (cur && cur.objects === objs && cur.page === pg) return cur.promise;
    const entry = {
      objects: objs,
      page: pg,
      promise: buildSampler(objs, pg)
        .then((s) => {
          if (samplerRef.current === entry) {
            shownSamplerRef.current = s;
            const p = loupePosRef.current;
            if (p) drawLoupe(p.x, p.y);
          }
          return s;
        })
        .catch(() => null),
    };
    samplerRef.current = entry;
    return entry.promise;
  };

  const hideLoupe = () => {
    loupePosRef.current = null;
    if (loupeRef.current) loupeRef.current.style.display = "none";
  };

  const LOUPE_CELLS = 11;
  const LOUPE_CELL = 10;
  const drawLoupe = (clientX: number, clientY: number) => {
    loupePosRef.current = { x: clientX, y: clientY };
    const box = loupeRef.current, cv = loupeCanvasRef.current;
    const s = shownSamplerRef.current;
    if (!box || !cv) return;
    if (!s || !s.data) {
      box.style.display = "none";
      return;
    }
    const { wx, wy } = toWorld(clientX, clientY);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const size = LOUPE_CELLS * LOUPE_CELL;
    const half = Math.floor(LOUPE_CELLS / 2);
    const px = Math.floor((wx - s.ox) * s.scale), py = Math.floor((wy - s.oy) * s.scale);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1b1c20"; // empty canvas reads as the workspace, not white
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(s.canvas, px - half, py - half, LOUPE_CELLS, LOUPE_CELLS, 0, 0, size, size);
    ctx.strokeStyle = "rgba(127,127,127,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < LOUPE_CELLS; i++) {
      ctx.moveTo(i * LOUPE_CELL + 0.5, 0); ctx.lineTo(i * LOUPE_CELL + 0.5, size);
      ctx.moveTo(0, i * LOUPE_CELL + 0.5); ctx.lineTo(size, i * LOUPE_CELL + 0.5);
    }
    ctx.stroke();
    // sample-size block, outlined in black + white so it reads on any colour
    const n = useDoc.getState().eyeSize;
    const o = (half - Math.floor(n / 2)) * LOUPE_CELL;
    ctx.strokeStyle = "#000"; ctx.lineWidth = 3;
    ctx.strokeRect(o + 0.5, o + 0.5, n * LOUPE_CELL - 1, n * LOUPE_CELL - 1);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1;
    ctx.strokeRect(o + 0.5, o + 0.5, n * LOUPE_CELL - 1, n * LOUPE_CELL - 1);
    const c = sampleAt(s, wx, wy, n);
    // same refinement as a click, so the loupe shows exactly what will be picked
    const hitId = topObjectAt(clientX, clientY);
    const hex = refineSample(c ? rgbToHex(c) : null, hitId ? useDoc.getState().objects.find((x) => x.id === hitId) ?? null : null);
    if (loupeHexRef.current) loupeHexRef.current.textContent = hex ?? "—";
    if (loupeChipRef.current) loupeChipRef.current.style.background = hex ?? "transparent";
    // sit below-right of the cursor, flipping at the window edges
    const w = size + 2, h = size + 30;
    const left = clientX + 22 + w > window.innerWidth ? clientX - 22 - w : clientX + 22;
    const top = clientY + 22 + h > window.innerHeight ? clientY - 22 - h : clientY + 22;
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.display = "block";
  };

  /** Topmost visible object under a screen point (unfilled shapes miss clicks). */
  const topObjectAt = (clientX: number, clientY: number): string | null => {
    if (typeof document === "undefined") return null;
    const objs = useDoc.getState().objects;
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      const oid = (el as Element).closest?.("[data-oid]")?.getAttribute("data-oid");
      if (oid && objs.some((o) => o.id === oid && !o.hidden)) return oid;
    }
    return null;
  };

  /** Click: colour as rendered (Shift = other channel). Alt: exact style. */
  const eyePick = async (clientX: number, clientY: number, shift: boolean, alt: boolean, hitId: string | null) => {
    const srcId = hitId ?? topObjectAt(clientX, clientY);
    if (alt) {
      if (!srcId) {
        flashErr("eyedropper: Alt-click an object to copy its style");
        return;
      }
      useDoc.getState().pickStyle(srcId);
      afterEyePick(useDoc.getState().eyeLast);
      return;
    }
    const { wx, wy } = toWorld(clientX, clientY);
    const before = useDoc.getState();
    const s = await getSampler();
    const st = useDoc.getState();
    // the raster resolves later: a click paints what was selected at click
    // time, in the document it was made in — or nothing
    if (st.docGen !== before.docGen || st.selection.join() !== before.selection.join()) return;
    const c = s ? sampleAt(s, wx, wy, st.eyeSize) : null;
    // edges/glyphs snap to the hit object's exact paint; a tainted raster
    // falls back to that paint outright
    const hit = srcId ? st.objects.find((x) => x.id === srcId) ?? null : null;
    const hex = refineSample(c ? rgbToHex(c) : null, hit);
    if (!hex) {
      flashErr("eyedropper: nothing to sample here");
      return;
    }
    st.pickColor(hex, shift);
    afterEyePick(hex);
  };

  /** Eyedropper settings: copy the hex, and/or hand back to the Move tool. */
  const afterEyePick = (hex: string | null) => {
    if (hex && setting("eye.copyHex")) void copyText(hex);
    if (setting("eye.afterPick") === "move") useDoc.getState().setTool("move");
  };

  // ---------- drag & drop: Unsplash photos + image files ----------
  // Drop onto an image → replace its photo; onto a closed shape → fill it
  // (clip); onto a shape already holding a photo → replace that photo;
  // anywhere else → add at the drop point. Each is one undo step.
  const [dropHint, setDropHint] = useState<{ id: string; box: Box; mode: "fill" | "replace" } | null>(null);
  const dropTargetAt = (clientX: number, clientY: number): { id: string; mode: "fill" | "replace" } | null => {
    const id = topObjectAt(clientX, clientY);
    return id ? photoTargetFor(useDoc.getState().objects, id) : null;
  };
  const onDragOverCanvas = (e: React.DragEvent) => {
    const types = Array.from(e.dataTransfer?.types ?? []);
    const photo = types.includes(PHOTO_DND_TYPE);
    if (!photo && !types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!photo) return;
    const t = dropTargetAt(e.clientX, e.clientY);
    const objs = useDoc.getState().objects;
    const o = t ? objs.find((x) => x.id === t.id) : undefined;
    const next = t && o ? { id: t.id, mode: t.mode, box: visibleBBox(objs, t.id) ?? worldBBox(o) } : null;
    setDropHint((prev) => (prev?.id === next?.id && prev?.mode === next?.mode ? prev : next));
  };
  // a drag cancelled with Esc (or dropped elsewhere) never reaches onDrop
  useEffect(() => {
    const clear = () => setDropHint(null);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, []);
  const onDropCanvas = (e: React.DragEvent) => {
    setDropHint(null);
    const dt = e.dataTransfer;
    if (!dt) return;
    const raw = dt.getData(PHOTO_DND_TYPE);
    const { wx, wy } = toWorld(e.clientX, e.clientY);
    if (raw) {
      e.preventDefault();
      const p = parseDroppedPhoto(raw);
      if (!p) {
        flashErr("that photo couldn't be read — drag it from the Photos tab");
        return;
      }
      const src = photoSource(p);
      const t = dropTargetAt(e.clientX, e.clientY);
      const ok =
        t?.mode === "replace" ? replaceImage(t.id, src)
        : t?.mode === "fill" ? !!fillShapeWithImage(t.id, src)
        : !!insertImage(src, { at: { x: wx, y: wy }, onTop: true });
      if (ok) trackPhotoUse(p.id);
      return;
    }
    // a PDF / Illustrator file opens the import dialog (new projects)
    const doc = Array.from(dt.files ?? []).find(looksLikePdf);
    if (doc) {
      e.preventDefault();
      void openDesignFile(doc, "editor").then((r) => r.error && flashErr(r.error));
      return;
    }
    const file = Array.from(dt.files ?? []).find(
      (f) => f.type.startsWith("image/") || /\.svg$/i.test(f.name)
    );
    if (file) {
      e.preventDefault();
      imageAtRef.current = { x: Math.round(wx), y: Math.round(wy) };
      void onImageFile(file);
    }
  };

  // raster lifecycle: prebuilt while the eyedropper is active (debounced so
  // a drag elsewhere never rebuilds per frame), dropped when it is not
  useEffect(() => {
    if (tool !== "eye") {
      hideLoupe();
      samplerRef.current = null;
      shownSamplerRef.current = null;
      return;
    }
    const t = window.setTimeout(() => void getSampler(), 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, objects, page]);

  // memoised object slots get one stable handler that always calls the latest closure
  const objectDownRef = useRef<(e: React.MouseEvent, id: string) => void>(() => {});
  /** Alt pressed on an object: a release selects beneath, a drag duplicates (F4.4) */
  const altPressRef = useRef<{ id: string; sx: number; sy: number; add: boolean } | null>(null);
  const stableObjectDown = useCallback((e: React.PointerEvent | React.MouseEvent, id: string) => objectDownRef.current(e as React.MouseEvent, id), []);
  // ---------- object press (select / drag / pick) ----------
  const onObjectDown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    e.preventDefault(); // gesture starts must never start a text selection
    if (pinchRef.current || pinchBlockRef.current) return; // second finger / after a pinch or long-press
    releaseFieldFocus();
    if (e.button === 2) return; // right press: the context menu owns it
    {
      const m = useDoc.getState();
      if (m.measureMode && m.selection.length > 0 && !m.selection.includes(id)) {
        m.setMeasureTarget(id);
        return;
      }
    }
    if (editingRef.current) commitEdit();
    // NestClip targeting: the press applies (or rejects) the frame target
    if (nestClipSrcRef.current) {
      applyNestClip(id);
      return;
    }
    const st = useDoc.getState();
    // touch "Multi" toggle = the Shift key (taps add to / remove from the selection)
    const addKey = e.shiftKey || st.multiSelect;
    if (spaceHeldRef.current || e.button === 1) {
      beginPan(e.clientX, e.clientY);
      return;
    }
    // NestClip v3: TRIPLE-click a frame that holds contents to jump into its
    // children (they become the selection — move/resize/style directly). The
    // preceding double-click armed rotate mode; the selection change resets it
    // (and setMode(false) here keeps it explicit).
    if (clickCountRef.current >= 3 && SELECT_TOOLS.includes(st.tool)) {
      const frameObj = st.objects.find((x) => x.id === id);
      if (
        frameObj && !frameObj.locked && !frameObj.hidden &&
        isClipFrame(frameObj) &&
        st.objects.some((x) => clipRefOf(x) === frameObj.id)
      ) {
        setMode(false);
        useDoc.getState().selectFrameContents(frameObj.id);
        clipEnteredRef.current = new Set(useDoc.getState().selection);
        return;
      }
    }
    if (st.tool === "zoom") { beginZoom(e.clientX, e.clientY); return; }
    if (st.tool === "eraser") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      beginErase(wx, wy);
      return;
    }
    if (st.tool === "node") {
      const o = st.objects.find((x) => x.id === id);
      if (!o || o.locked || o.hidden) return;
      if (o.kind === "text" || o.kind === "image") {
        if (addKey) st.toggleSelect(id);
        else st.setSelection([id]);
        flashErr(
          o.kind === "text"
            ? "text has no nodes — Create Outlines first (Ctrl+Shift+O or BREAK)"
            : "images can't be node-edited"
        );
        return;
      }
      const enterNodeEdit = () => {
        if (o.kind !== "path") {
          // geometric shapes auto-convert (one undo step), like Inkscape
          const p = shapeToPath(o);
          if (!p) return;
          st.checkpoint();
          useDoc.setState((s) => ({
            objects: s.objects.map((x) => (x.id === id ? p : x)),
          }));
        }
        if (addKey) st.toggleSelect(id);
        else st.setSelection([id]);
        setNodeSel({ objId: id, idx: [] });
        if (o.kind === "path" && editablePathNodes(o).length === 0) {
          flashErr("this path's curves/subpaths can't be node-edited yet (imported compound path)");
        }
      };
      runOrDefer(enterNodeEdit);
      return;
    }
    if (st.tool === "bezier") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      placeBezierNode(wx, wy);
      return;
    }
    if (st.tool === "break") {
      runOrDefer(() => breakObject(id));
      return;
    }
    if (st.tool === "image") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      runOrDefer(() => openImagePicker(wx, wy));
      return;
    }
    if (st.tool === "eye") {
      const { clientX: ex, clientY: ey, shiftKey: es, altKey: ea } = e;
      runOrDefer(() => void eyePick(ex, ey, es, ea, id));
      return;
    }
    // Focus tool: pin Gimoo to this object (Shift adds/removes). A click on
    // nested content pins the parent frame, like a normal click; Ctrl/⌘ pins
    // the content itself. The chat opens showing the focus chip.
    if (st.tool === "focus") {
      const target = e.ctrlKey || e.metaKey ? id : clipPickTarget(st.objects, id, []);
      const o = st.objects.find((x) => x.id === target);
      if (!o || o.hidden) return;
      runOrDefer(() => {
        const d = useDoc.getState();
        if (addKey) d.toggleAiFocus(target);
        else d.setAiFocus([target]);
        if (d.dockTab !== "jimoo") d.setDockTab("jimoo");
        if (!d.dockOpen) d.setDockOpen(true);
      });
      return;
    }
    // Effects tools (rail ▸ Effects): click applies the effect at the
    // options-bar strength and selects what it hit (Shift adds to the
    // selection and applies to the whole resulting set). Radius 0 removes
    // blur again, like the panel's Off switch.
    if (st.tool === "blur" || st.tool === "shadow") {
      const o = st.objects.find((x) => x.id === id);
      if (!o || o.hidden || o.guide) return;
      if (o.locked) {
        flashErr("unlock the object to add an effect");
        return;
      }
      runOrDefer(() => {
        const d = useDoc.getState();
        const ids = addKey ? [...new Set([...d.selection, id])] : [id];
        d.setSelection(ids);
        if (st.tool === "blur") {
          const radius = blurRadiusForClick(d.toolOpts);
          if (applyBlur(ids, radius)) {
            flashStatus(radius > 0 ? "Blurred — drag the slider to tweak" : "Blur removed", 2200);
          }
        } else if (applyShadow(ids, shadowForClick(d.toolOpts))) {
          flashStatus("Shadow added — drag the sliders to tweak", 2200);
        }
      });
      return;
    }
    // creation tools draw over existing artwork (backgrounds cover the page)
    if (DRAW_TOOLS.includes(st.tool)) {
      const hit = st.tool === "text" ? st.objects.find((x) => x.id === id) : undefined;
      if (hit && hit.kind === "text" && !hit.locked && !hit.hidden) {
        const at = { clientX: e.clientX, clientY: e.clientY };
        runOrDefer(() => {
          useDoc.getState().setSelection([id]);
          openEditor(id, hit.text, false, at);
        });
        return;
      }
      onBackgroundDown(e);
      return;
    }
    if (!SELECT_TOOLS.includes(st.tool)) return;
    // Alt+click: cycle selection through the stack under the cursor
    // (Inkscape-style select-beneath — reaches content buried under big
    // backgrounds that swallow every normal click). Select only, no drag.
    if (e.altKey) {
      // wait: released in place → select beneath; dragged → duplicate and drag the copies
      altPressRef.current = { id, sx: e.clientX, sy: e.clientY, add: addKey };
      return;
    }
    // NestClip: clipped content covers its frame, so a plain click picks the
    // PARENT (outermost frame) — moving it no longer drags the content out of
    // place. Double-click steps inside; Ctrl/⌘+click goes straight to the
    // content; once inside (content selected) clicks and drags stay there.
    if (e.ctrlKey || e.metaKey) clipEnteredRef.current = new Set([id]);
    else {
      const entered = st.selection.filter((s) => clipEnteredRef.current.has(s));
      id = clipPickTarget(st.objects, id, entered);
      if (!entered.includes(id)) clipEnteredRef.current.clear();
    }
    const o = st.objects.find((x) => x.id === id);
    if (!o || o.hidden) return;
    // locked objects are not selectable on canvas (use Layers to unlock);
    // pressing one acts like the background: marquee / clear selection
    if (o.locked) { onBackgroundDown(e); return; }
    const wasSelected = st.selection.includes(id);
    // GROUP-LAYER: one click selects the whole group (Corel/Canva). Alt+click
    // above stays single-pick so buried members remain reachable. Shift
    // toggles the whole group, not just the clicked member.
    const members = memberIds(st.objects, id);
    if (members.length > 0) {
      if (addKey) {
        const allIn = members.every((m) => st.selection.includes(m));
        if (allIn) st.setSelection(st.selection.filter((x) => !members.includes(x)));
        else st.setSelection([...st.selection, ...members.filter((m) => !st.selection.includes(m))]);
      } else if (!members.every((m) => st.selection.includes(m))) {
        st.setSelection(members);
      }
    } else if (addKey) st.toggleSelect(id);
    else if (!wasSelected) st.setSelection([id]);
    // origins cover editable objects only: locked/hidden never ride along.
    // Frame-follow: contents of dragged frames ride the same delta (they
    // join orig, NOT the selection — box/handles still show only the frame).
    const fresh = useDoc.getState();
    const orig = new Map<string, { x: number; y: number }>();
    for (const obj of fresh.objects) {
      if (fresh.selection.includes(obj.id) && !obj.locked && !obj.hidden) {
        orig.set(obj.id, { x: obj.x, y: obj.y });
      }
    }
    for (const fid of clipFollowSet(fresh.objects, orig.keys())) {
      const f = fresh.objects.find((x) => x.id === fid);
      if (f) orig.set(fid, { x: f.x, y: f.y });
    }
    // smart tool: build the sorted snap targets once per drag, culled to the
    // visible area; the dragged set and its frame followers never attract
    let smart: { targets: SmartTargets; box: Box } | undefined;
    // Move/Layout: snap like the Smart tool (objects, page, spacing, guides) unless
    // "Snap while moving" is off — then ruler guides only. The Smart tool adds the layout grid.
    const moveSnap = fresh.tool !== "smart" && setting("snap.move");
    const guidesOnly = fresh.tool !== "smart" && !moveSnap && !!fresh.page.guides?.length && fresh.smartSources.guides;
    if (fresh.tool === "smart" || moveSnap || guidesOnly) {
      const box = selectionBox(fresh.objects, fresh.selection.filter((sid) => orig.has(sid)));
      if (box) {
        const r = rectCache.current;
        const view = visibleWorld(fresh.camera, r ? r.width : 1200, r ? r.height : 800);
        const bp = fresh.layoutBlueprint.visible ? blueprintGeometry(fresh.page, fresh.layoutBlueprint) : null;
        // Move/Layout tools: ruler guides are the only magnet (the Smart tool adds the rest)
        const sources = guidesOnly
          ? { objects: false, page: false, grid: false, spacing: false, guides: true }
          : moveSnap ? { ...fresh.smartSources, grid: false } : fresh.smartSources;
        const targets = collectTargets(fresh.objects, fresh.page, bp, new Set(orig.keys()), sources, view);
        smart = { targets, box };
      }
    }
    dragRef.current = {
      sx: e.clientX, sy: e.clientY, orig,
      wasSelected: wasSelected && !addKey,
      clicked: members.length > 0 ? members : [id],
      // the selection only: clipped followers may overhang their frame
      box: selectionBox(fresh.objects, fresh.selection.filter((sid) => orig.has(sid))),
      moved: false,
      snapshot: snapshotObjects(),
      smart,
      transient: transientEligible(fresh.objects, orig.keys()),
      lastDx: 0,
      lastDy: 0,
      nodes: null,
    };
    useGesture.getState().begin("move", [...orig.keys()]);
    setDragCursor(CURSOR.dragging);
    st.setGestureActive(true);
  };

  objectDownRef.current = onObjectDown;

  // ---------- background press ----------
  const onBackgroundDown = (e: React.MouseEvent) => {
    e.preventDefault(); // never let background drags select the empty-state text
    if (pinchRef.current || pinchBlockRef.current) return; // second finger / after a pinch or long-press
    if (useDoc.getState().activeGuide) useDoc.getState().setActiveGuide(null);
    releaseFieldFocus();
    if (e.button === 2) return; // right press: the context menu owns it
    // NestClip targeting: a background click cancels the mode
    if (nestClipSrcRef.current) {
      setNestClipSrc(null);
      setNestHoverId(null);
      return;
    }
    if (editingRef.current) commitEdit();
    if (spaceHeldRef.current || e.button === 1) {
      beginPan(e.clientX, e.clientY);
      return;
    }
    const st = useDoc.getState();
    if (st.tool === "zoom") { beginZoom(e.clientX, e.clientY); return; }
    // Focus tool: empty canvas clears the focus (Shift keeps it)
    if (st.tool === "focus") {
      if (!e.shiftKey && !st.multiSelect) runOrDefer(() => useDoc.getState().setAiFocus([]));
      return;
    }
    if (st.tool === "eraser") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      beginErase(wx, wy);
      return;
    }
    if (st.tool === "bezier") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      placeBezierNode(wx, wy);
      return;
    }
    // TOUCH: one finger on empty canvas pans (two fingers pinch); the
    // rubber-band is reached through the "Select area" toggle (one-shot). A
    // tap without travel still clears the selection (touch layer pointerup).
    if (lastPointerTypeRef.current === "touch" && !st.areaSelect && (SELECT_TOOLS.includes(st.tool) || st.tool === "node")) {
      touchTapClearRef.current = true;
      beginPan(e.clientX, e.clientY);
      return;
    }
    if (st.tool === "node") {
      // rubber-band node selection over the active path (Inkscape-style)
      nodeMarqueeRef.current = {
        sx: e.clientX, sy: e.clientY,
        add: e.shiftKey || st.multiSelect,
        base: nodeSelRef.current?.idx ?? [],
      };
      setNodeMarquee({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
      return;
    }
    if (st.tool === "eye") {
      // background still samples: the white page, unfilled shapes' interiors,
      // and whatever an object without hit area paints there
      const { clientX: ex, clientY: ey, shiftKey: es, altKey: ea } = e;
      runOrDefer(() => void eyePick(ex, ey, es, ea, null));
      return;
    }
    if (st.tool === "break" || st.tool === "blur" || st.tool === "shadow") {
      // acts on objects only: background clicks do nothing
      return;
    }
    if (st.tool === "image") {
      const { wx, wy } = toWorld(e.clientX, e.clientY);
      runOrDefer(() => openImagePicker(wx, wy));
      return;
    }
    if (DRAW_TOOLS.includes(st.tool)) {
      const w0 = toWorld(e.clientX, e.clientY);
      const wx = guideSnap("x", w0.wx), wy = guideSnap("y", w0.wy);
      createRef.current = { sx: e.clientX, sy: e.clientY, wx, wy };
      if (st.tool === "pen") {
        penRef.current = [{ x: Math.round(wx), y: Math.round(wy) }];
        setPenLive([...penRef.current]);
      } else {
        setPreview({ x0: wx, y0: wy, x1: wx, y1: wy, shift: e.shiftKey });
      }
      return;
    }
    // MARQUEE-LAYER: arm object rubber-band selection (Corel/Canva-style).
    // Plain drag replaces the selection on release; Shift-drag unions with it.
    // A plain click without drag still clears (see finishObjectMarquee).
    if (SELECT_TOOLS.includes(st.tool)) {
      objMarqueeRef.current = {
        sx: e.clientX, sy: e.clientY,
        add: e.shiftKey || st.multiSelect,
        base: [...st.selection],
      };
      setObjMarquee({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
      return;
    }
  };

  // pointer rate (120Hz+) coalesced to one store flush per frame
  const queueMove = (clientX: number, clientY: number, shiftKey: boolean, altKey: boolean, ctrlKey = false) => {
    if (pinchRef.current || pinchBlockRef.current) return; // the touch layer owns the pointers
    pendingMoveRef.current = { clientX, clientY, shiftKey, altKey, ctrlKey };
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const ev = pendingMoveRef.current;
        pendingMoveRef.current = null;
        if (ev) handleMove(ev);
      });
    }
  };
  const onMove = (e: React.MouseEvent) => {
    // NestClip targeting: track the frame under the cursor for the live
    // highlight; skip normal move gestures while the mode is armed
    if (nestClipSrcRef.current) {
      const oid = (e.target as SVGElement).closest?.("[data-oid]")?.getAttribute("data-oid") ?? null;
      setNestHoverId(oid);
      return;
    }
    if (nestHoverId) setNestHoverId(null);
    overCanvasRef.current = true;
    // hover outline (mouse only, nothing in flight, selection tools)
    {
      const pt = (e as React.PointerEvent).pointerType;
      const g = useGesture.getState();
      if (pt === "mouse" && !g.kind && SELECT_TOOLS.includes(useDoc.getState().tool)) {
        const hid = (e.target as SVGElement).closest?.("[data-oid]")?.getAttribute("data-oid") ?? null;
        // NestClip: hovering clipped content outlines what a click would pick (the parent frame)
        const ds = useDoc.getState();
        g.setHover(hid && !e.ctrlKey && !e.metaKey ? clipPickTarget(ds.objects, hid, ds.selection.filter((s) => clipEnteredRef.current.has(s))) : hid);
      } else if (g.hoverId) g.setHover(null);
    }
    if (e.altKey && rulersVisibleRef.current) {
      const oid = (e.target as SVGElement).closest?.("[data-oid]")?.getAttribute("data-oid") ?? null;
      const sel = useDoc.getState().selection;
      setMeasureHover(oid && sel.length > 0 && !sel.includes(oid) ? oid : null);
    } else if (measureHover) setMeasureHover(null);
    const pid = (e as React.PointerEvent).pointerId;
    if (ownerRef.current !== null && pid !== undefined && pid !== ownerRef.current) return;
    queueMove(e.clientX, e.clientY, e.shiftKey, e.altKey, e.ctrlKey || e.metaKey);
  };
  // eyedropper loupe only follows the pointer over the canvas, never the UI
  const overCanvasRef = useRef(false);
  // window-level indirection: the always-on listener below must reach the
  // latest closure, not the one captured at mount (same pattern as finishRef)
  queueMoveRef.current = queueMove;

  const handleMove = (e: StashedMove) => {
    if (useDoc.getState().tool === "eye" && overCanvasRef.current) drawLoupe(e.clientX, e.clientY);
    const { wx, wy } = toWorld(e.clientX, e.clientY);
    // status cursor: rounded, change-checked, ~12Hz max — never a render storm
    const cxr = Math.round(wx), cyr = Math.round(wy);
    const now = performance.now();
    const lc = lastCursorRef.current;
    if ((cxr !== lc.x || cyr !== lc.y) && now - lc.t > 80) {
      lastCursorRef.current = { x: cxr, y: cyr, t: now };
      setCursor(cxr, cyr);
    }
    const p = panRef.current;
    if (p) {
      const now = performance.now();
      const pv = panVelRef.current;
      if (pv.t) {
        const dt = Math.max(1, now - pv.t);
        pv.vx = pv.vx * 0.6 + ((e.clientX - pv.x) / dt) * 0.4;
        pv.vy = pv.vy * 0.6 + ((e.clientY - pv.y) / dt) * 0.4;
      }
      pv.x = e.clientX; pv.y = e.clientY; pv.t = now;
      useDoc.setState((s) => ({
        camera: { ...s.camera, x: p.cx + (e.clientX - p.sx), y: p.cy + (e.clientY - p.sy) },
      }));
      return;
    }
    const st = useDoc.getState();
    // zoom marquee
    if (zoomRef.current) {
      const z = zoomRef.current;
      setZoomBox({ x0: z.sx, y0: z.sy, x1: e.clientX, y1: e.clientY });
      return;
    }
    // node marquee (rubber-band node selection)
    if (nodeMarqueeRef.current) {
      setNodeMarquee((m) => (m ? { ...m, x1: e.clientX, y1: e.clientY } : m));
      return;
    }
    // MARQUEE-LAYER: object rubber-band box follows the cursor (screen px).
    if (objMarqueeRef.current) {
      setObjMarquee((m) => (m ? { ...m, x1: e.clientX, y1: e.clientY } : m));
      return;
    }
    // creation preview
    if (createRef.current && st.tool !== "pen" && st.tool !== "text") {
      const c = createRef.current;
      setPreview({ x0: c.wx, y0: c.wy, x1: guideSnap("x", wx), y1: guideSnap("y", wy), shift: e.shiftKey });
      return;
    }
    // pen tracing
    if (createRef.current && st.tool === "pen") {
      const last = penRef.current[penRef.current.length - 1];
      if (!last || Math.hypot(wx - last.x, wy - last.y) > 3 / st.camera.zoom) {
        penRef.current.push({ x: Math.round(wx), y: Math.round(wy) });
        setPenLive([...penRef.current]);
      }
      return;
    }
    // bezier: pull handles while held, rubber-band when free
    // Alt-drag = cusp (independent outgoing handle), plain drag = smooth mirror
    if (st.tool === "bezier" && bezLiveRef.current.length > 0) {
      const live = bezLiveRef.current;
      const hold = bezHoldRef.current;
      const hn = hold ? live[hold.index] : undefined;
      if (hn) {
        const dx = Math.round((wx - hn.x) * 10) / 10;
        const dy = Math.round((wy - hn.y) * 10) / 10;
        if (Math.hypot(dx, dy) > 2 / st.camera.zoom) {
          const upd = [...live];
          upd[hold!.index] = e.altKey
            ? { ...hn, h2: { x: dx, y: dy }, t: "cusp" }
            : { ...hn, h2: { x: dx, y: dy }, h1: { x: -dx, y: -dy }, t: "smooth" };
          setBez(upd);
        }
      } else {
        setBezRubber({ x: Math.round(wx * 10) / 10, y: Math.round(wy * 10) / 10 });
      }
      return;
    }
    // eraser tracing
    if (st.tool === "eraser" && eraserRef.current) {
      const pts = eraserRef.current.pts;
      const last = pts[pts.length - 1];
      if (Math.hypot(wx - last.x, wy - last.y) > 2 / st.camera.zoom) {
        pts.push({ x: Math.round(wx), y: Math.round(wy) });
        setEraserLive([...pts]);
      }
      return;
    }
    // pivot drag
    if (pivotDragRef.current) {
      setPivot({ x: Math.round(wx), y: Math.round(wy) });
      return;
    }
    // resize drag
    const rs = resizeRef.current;
    if (rs) {
      let dx = (e.clientX - rs.sx) / st.camera.zoom;
      let dy = (e.clientY - rs.sy) / st.camera.zoom;
      // the moving edge snaps to ruler guides (unrotated boxes; rotated ones
      // resize in their own frame where world guides don't line up)
      const rotatedSolo = rs.objs.length === 1 && rs.objs[0].rotation % 360 !== 0;
      if (!rotatedSolo && st.page.guides?.length) {
        const b = rs.box;
        if (rs.handle.includes("e")) dx = guideSnap("x", b.x + b.w + dx) - (b.x + b.w);
        else if (rs.handle.includes("w")) dx = guideSnap("x", b.x + dx) - b.x;
        if (rs.handle.includes("s")) dy = guideSnap("y", b.y + b.h + dy) - (b.y + b.h);
        else if (rs.handle.includes("n")) dy = guideSnap("y", b.y + dy) - b.y;
      }
      const corner = rs.handle.length === 2;
      const free = e.shiftKey || st.freeResize;
      const uniform = corner ? !free : e.shiftKey;
      const r0 = resizeBox(rs.box, rs.handle, dx, dy, uniform, e.altKey, rs.keepAspect);
      const { mx, my } = r0;
      let nb = r0.box;
      // gentle notches at the original proportions and at a square (free corner resize)
      let notchLabel = "";
      if (!rotatedSolo && corner && !uniform && !rs.keepAspect && rs.box.w > 0 && rs.box.h > 0) {
        const n = aspectNotch(nb, rs.handle, [rs.box.w / rs.box.h, 1], 4 / st.camera.zoom);
        nb = n.box;
        if (n.ratio !== null && !notchRef.current) haptic(5);
        notchRef.current = n.ratio !== null;
        notchLabel = n.ratio === null ? "" : n.ratio === 1 ? " · square" : " · original ratio";
      }
      const solo = rs.objs.length === 1 ? rs.objs[0] : null;
      const rotated = solo && solo.rotation % 360 !== 0 ? resizeRotated(solo, rs.handle, dx, dy, uniform, e.altKey) : null;
      // a rotated object's own size, not its world bounding box
      const shown = rotated ?? nb;
      showReadout(`${Math.round(Math.abs(shown.w))} × ${Math.round(Math.abs(shown.h))}${notchLabel}`, e.clientX, e.clientY);
      // text: side handles change the box width and re-wrap LIVE (Canva); corners
      // scale the font (measure finalised at gesture end)
      // geometry comes from the frozen snapshot, but paint is re-sourced live
      // every frame so a color edit mid-drag survives the next flush
      const liveColors = new Map(st.objects.map((o) => [o.id, o] as const));
      const byId = new Map(
        rs.objs.map((o) => {
          const sideText = !rotated && rs.objs.length === 1 && o.kind === "text" && (rs.handle === "e" || rs.handle === "w") && !o.onPath && !o.curve;
          const t: VecObject = sideText && o.kind === "text"
            ? (() => {
                const w = Math.max(20, Math.abs(nb.w));
                const wrapped = syncTextBox({ ...o, wrapW: w });
                return { ...o, x: rs.handle === "w" ? nb.x + nb.w - w : nb.x, wrapW: w, ...wrapped, w } as VecObject;
              })()
            : rotated ?? transformObject(o, rs.box, nb, { mx, my });
          const lv = liveColors.get(o.id);
          if (lv) {
            t.fill = lv.fill;
            t.stroke = lv.stroke;
            t.strokeWidth = lv.strokeWidth;
            t.opacity = lv.opacity;
          }
          return [o.id, t] as const;
        })
      );
      // NestClip followers: same mapping as the box (a rotated solo frame
      // resizes in its own frame: contents slide by its centre instead)
      if (rs.followers.length > 0) {
        const lead = solo && rotated ? byId.get(solo.id) : null;
        const cdx = lead && solo ? lead.x + lead.w / 2 - (solo.x + solo.w / 2) : 0;
        const cdy = lead && solo ? lead.y + lead.h / 2 - (solo.y + solo.h / 2) : 0;
        for (const f of rs.followers) {
          byId.set(f.id, lead ? ({ ...f, x: f.x + cdx, y: f.y + cdy } as VecObject) : transformObject(f, rs.box, nb, { mx, my }));
        }
      }
      // judge by the objects, not the box/mirror flags: text and images
      // ignore a flip, and that no-op must not record an undo step
      const geo = (o: VecObject) =>
        `${o.kind}|${o.x}|${o.y}|${o.w}|${o.h}|${o.rotation}|${o.kind === "path" ? o.d : ""}`;
      if (rs.objs.some((o) => geo(byId.get(o.id)!) !== geo(o))) rs.moved = true;
      // render in this frame (a store write from rAF is otherwise scheduled
      // as a later task and can miss the paint: one frame of lag)
      flushSync(() => {
        useDoc.setState((s) => ({
          objects: s.objects.map((o) => byId.get(o.id) ?? o),
        }));
      });
      return;
    }
    // rotate drag: each center orbits the pivot, angles follow
    const rt = rotateRef.current;
    if (rt) {
      // dead zone at the pivot: angle undefined there, hold last pose
      if (Math.hypot(wx - rt.px, wy - rt.py) < 8 / st.camera.zoom) return;
      const ang = (Math.atan2(wy - rt.py, wx - rt.px) * 180) / Math.PI;
      let d = ang - rt.startAngle;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      if (Math.abs(d) > 0.5) rt.moved = true;
      // magnetic notches on the resulting angle (every rotate step, stronger at
      // 45° multiples); Shift rotates freely
      const base = rt.startRot.values().next().value ?? 0;
      if (!e.shiftKey) {
        const n = angleNotch(base + d, setting("canvas.rotateStep"));
        if (n.notched) d = n.angle - base;
        if (n.notched && !notchRef.current) haptic(5);
        notchRef.current = n.notched;
      }
      {
        const final = ((((base + d) % 360) + 540) % 360) - 180;
        useGesture.getState().setDial({ cx: rt.px, cy: rt.py, r: Math.hypot(wx - rt.px, wy - rt.py), angle: base + d });
        showReadout(`${Math.round(final)}°`, e.clientX, e.clientY);
      }
      const rad = (d * Math.PI) / 180;
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const updates = new Map<string, { x: number; y: number; rotation: number }>();
      for (const [id, r0] of rt.startRot) {
        const p0 = rt.origPos.get(id);
        if (!p0) continue;
        updates.set(id, {
          x: rt.px + (p0.x - rt.px) * cos - (p0.y - rt.py) * sin,
          y: rt.py + (p0.x - rt.px) * sin + (p0.y - rt.py) * cos,
          // normalised to -180..180 (same look): unbounded spins pushed rotation past
          // the autosave validator's ±3600 limit and the whole doc was rejected on reload
          rotation: Math.round(((((r0 + d) % 360) + 540) % 360 - 180) * 10) / 10,
        });
      }
      // frame-follow: each follower slides by its leader's center delta;
      // follower rotation is never touched (center-slide, not orbit)
      const fUpdates = new Map<string, { x: number; y: number }>();
      for (const [fid, leader] of rt.followLeader) {
        const f0 = rt.followOrig.get(fid);
        const p0 = rt.origPos.get(leader);
        const u = updates.get(leader);
        if (!f0 || !p0 || !u) continue;
        fUpdates.set(fid, {
          x: Math.round((f0.x + (u.x - p0.x)) * 10) / 10,
          y: Math.round((f0.y + (u.y - p0.y)) * 10) / 10,
        });
      }
      flushSync(() => useDoc.setState((s) => ({
        objects: s.objects.map((o) => {
          const u = updates.get(o.id);
          if (u) {
            // updates store centers: convert back to top-left
            return {
              ...o,
              x: Math.round((u.x - o.w / 2) * 10) / 10,
              y: Math.round((u.y - o.h / 2) * 10) / 10,
              rotation: u.rotation,
            };
          }
          const f = fUpdates.get(o.id);
          return f ? { ...o, x: f.x, y: f.y } : o;
        }),
      })));
      return;
    }
    // segment drag: the segment's midpoint follows the cursor exactly
    const sd = segDragRef.current;
    if (sd) {
      const o0 = getPath(sd.objId);
      if (!o0) return;
      const z = st.camera.zoom;
      let dx = (e.clientX - sd.sx) / z, dy = (e.clientY - sd.sy) / z;
      if (o0.rotation) {
        const a = (-o0.rotation * Math.PI) / 180;
        const rx = dx * Math.cos(a) - dy * Math.sin(a);
        const ry = dx * Math.sin(a) + dy * Math.cos(a);
        dx = rx; dy = ry;
      }
      if (Math.hypot(e.clientX - sd.sx, e.clientY - sd.sy) > 2) sd.moved = true;
      if (sd.moved) {
        writeNodesLive(sd.objId, dragSegment(sd.orig, sd.si, isClosedPath(o0.d), dx, dy));
      }
      return;
    }
    // node drag (screen delta rotated into the object's local frame)
    const nd = nodeDragRef.current;
    if (nd) {
      const z = st.camera.zoom;
      let dx = (e.clientX - nd.sx) / z, dy = (e.clientY - nd.sy) / z;
      const o0 = useDoc.getState().objects.find((x) => x.id === nd.objId);
      const rot = o0?.rotation ?? 0;
      if (rot) {
        const a = (-rot * Math.PI) / 180;
        const rx = dx * Math.cos(a) - dy * Math.sin(a);
        const ry = dx * Math.sin(a) + dy * Math.cos(a);
        dx = rx; dy = ry;
      }
      if (e.ctrlKey) {
        // Ctrl constrains the node to one axis (dominant direction wins)
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      if (Math.hypot(e.clientX - nd.sx, e.clientY - nd.sy) > 2) nd.moved = true;
      if (nd.moved) {
        let upd = nd.orig.map((n, i) =>
          nd.idx.includes(i) ? { ...n, x: n.x + dx, y: n.y + dy } : n
        );
        // magnetic snapping: measured on the first selected node, applied to
        // the whole selection so multi-node drags stay rigid
        let hint: { x: number; y: number } | null = null;
        if (o0 && o0.kind === "path" && useDoc.getState().nodeSnap) {
          const first = upd[nd.idx[0]];
          if (first) {
            const w = pathNodeWorld(o0, first);
            // re-parsing every path's d per frame was O(all nodes) per pixel;
            // the moving path's other nodes stay put in world space (renormPath)
            if (!nd.snapTargets) {
              const moving = new Set(nd.idx);
              const targets: { x: number; y: number }[] = [];
              for (const oo of st.objects) {
                if (oo.hidden || oo.kind !== "path") continue;
                const ns = editablePathNodes(oo);
                for (let i = 0; i < ns.length; i++) {
                  if (oo.id === o0.id && moving.has(i)) continue; // moving
                  targets.push(pathNodeWorld(oo, ns[i]));
                }
              }
              nd.snapTargets = targets;
            }
            const s = snapWorldPoint(w.x, w.y, 6 / z, nd.snapTargets);
            if (s.snapped) {
              const back = worldToPathLocal(o0, s.x, s.y);
              const adx = back.x - first.x, ady = back.y - first.y;
              upd = upd.map((n, i) =>
                nd.idx.includes(i) ? { ...n, x: n.x + adx, y: n.y + ady } : n
              );
              hint = { x: s.x, y: s.y };
            }
          }
        }
        setSnapHint(hint);
        writeNodesLive(nd.objId, upd);
      }
      return;
    }
    // bezier-handle drag (Alt = independent, plain = mirrored)
    const hd = handleDragRef.current;
    if (hd) {
      const o = getPath(hd.objId);
      if (o) {
        const z = st.camera.zoom;
        let dx = (e.clientX - hd.sx) / z, dy = (e.clientY - hd.sy) / z;
        if (o.rotation) {
          const a = (-o.rotation * Math.PI) / 180;
          const rx = dx * Math.cos(a) - dy * Math.sin(a);
          const ry = dx * Math.sin(a) + dy * Math.cos(a);
          dx = rx; dy = ry;
        }
        if (Math.hypot(e.clientX - hd.sx, e.clientY - hd.sy) > 2) hd.moved = true;
        if (hd.moved) {
          const base = hd.orig[hd.index];
          const start = base[hd.which] ?? { x: 0, y: 0 };
          let nh = { x: start.x + dx, y: start.y + dy };
          if (e.ctrlKey) {
            // Ctrl: 15° angle steps around the node, length preserved
            const len = Math.hypot(nh.x, nh.y);
            const step = Math.PI / 12;
            const ang = Math.round(Math.atan2(nh.y, nh.x) / step) * step;
            nh = { x: Math.cos(ang) * len, y: Math.sin(ang) * len };
          }
          const upd = [...hd.orig];
          upd[hd.index] = e.altKey
            ? { ...base, [hd.which]: nh, t: "cusp" }
            : { ...base, h1: hd.which === "h1" ? nh : { x: -nh.x, y: -nh.y }, h2: hd.which === "h2" ? nh : { x: -nh.x, y: -nh.y }, t: "smooth" };
          writeNodesLive(hd.objId, upd);
        }
      }
      return;
    }
    // Alt-drag: duplicate in place, then drag the copies (one undo step in all)
    const ap = altPressRef.current;
    if (ap && !dragRef.current) {
      if (Math.hypot(e.clientX - ap.sx, e.clientY - ap.sy) <= 3) return;
      altPressRef.current = null;
      const st0 = useDoc.getState();
      const o0 = st0.objects.find((x) => x.id === ap.id);
      if (!o0 || o0.locked || o0.hidden) return;
      if (!st0.selection.includes(ap.id)) st0.setSelection(memberIds(st0.objects, ap.id).length ? memberIds(st0.objects, ap.id) : [ap.id]);
      const before = useDoc.getState().objects;
      const ids = useDoc.getState().duplicateInPlace();
      if (ids.length === 0) return;
      clickCountRef.current = 1;
      const fake = {
        clientX: ap.sx, clientY: ap.sy, button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false,
        preventDefault() {}, stopPropagation() {},
      } as unknown as React.MouseEvent;
      flushSync(() => onObjectDown(fake, ids[0]));
      const started = dragRef.current as unknown as { snapshot: VecObject[]; moved: boolean } | null;
      if (started) {
        started.snapshot = before; // undo/Esc remove the copies too
        // the copies exist already: a release without another move still
        // records them as an undo step
        started.moved = true;
      }
      return;
    }
    // dragging selection
    const d = dragRef.current;
    if (d) {
      let dx = (e.clientX - d.sx) / st.camera.zoom;
      let dy = (e.clientY - d.sy) / st.camera.zoom;
      const noSnap = e.ctrlKey; // Ctrl or ⌘ (both arrive as ctrl here)
      if (noSnap && e.shiftKey) {
        // magnetic grid (Ctrl/⌘+Shift): the box edge (not the drag offset) sticks to a grid
        // line when near one, never teleports
        const t = 6 / st.camera.zoom;
        const g = setting("snap.shiftGrid");
        const mag = (v: number, edge: number) => {
          const r = Math.round((edge + v) / g) * g - edge;
          return Math.abs(v - r) <= t ? r : Math.round(v * 10) / 10;
        };
        dx = mag(dx, d.box?.x ?? 0);
        dy = mag(dy, d.box?.y ?? 0);
      }
      // smart tool: magnetic pull to edges/centres/page/grid/spacing.
      // Shift keeps the 8px grid above; Alt drops snapping for this move.
      // the smart-snap pull, kept apart: the drag animator glides only this part
      let snapX = 0, snapY = 0;
      if (d.smart && !noSnap) {
        const b = d.smart.box;
        const tol = setting("snap.tolerance") / st.camera.zoom;
        const raw = { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h };
        // hysteresis: engage at the pull distance, let go only well past it (no flicker)
        const { res, held } = withHysteresis(raw, snapMove(raw, d.smart.targets, tol), d.held ?? { x: null, y: null }, tol);
        const engaged = held.x !== null || held.y !== null;
        if (engaged && !d.engaged) haptic(5);
        d.engaged = engaged;
        d.held = held;
        snapX = res.dx;
        snapY = res.dy;
        dx += res.dx;
        dy += res.dy;
        setSmartHint(res.guides.length > 0 || res.gaps.length > 0 ? res : null);
      } else if (d.smart) {
        d.held = { x: null, y: null };
        d.engaged = false;
        setSmartHint(null);
      }
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
      // below the drag threshold nothing moves: a click (or jitter) must never
      // shift/snap objects, since only a real drag records an undo step
      if (!d.moved) return;
      // Shift (touch: "Lock axis") keeps the move on its dominant axis
      if ((e.shiftKey && !noSnap) || st.lockAxis) {
        if (Math.abs(e.clientX - d.sx) >= Math.abs(e.clientY - d.sy)) { dy = 0; snapY = 0; }
        else { dx = 0; snapX = 0; }
      }
      if (d.box) showReadout(`X ${Math.round(d.box.x + dx)} · Y ${Math.round(d.box.y + dy)}`, e.clientX, e.clientY);
      if (d.transient) {
        // zero React renders: translate the dragged elements + selection box
        // on screen, in this frame; the document is written once, on release.
        // Base = pointer with the hard constraints (grid, axis lock) applied —
        // followed exactly; only the smart-snap pull glides in on top.
        d.rawDx = dx - snapX;
        d.rawDy = dy - snapY;
        d.snapDx = snapX;
        d.snapDy = snapY;
        d.lastDx = dx; // what release commits: exact, never the animated value
        d.lastDy = dy;
        if (motionLevel() === "off") applyTransientMove(d, dx, dy);
        else runDragVisual(d);
        return;
      }
      const orig = d.orig;
      flushSync(() => {
        useDoc.setState((s) => ({
          objects: s.objects.map((o) => {
            const o0 = orig.get(o.id);
            return o0
              ? { ...o, x: Math.round((o0.x + dx) * 10) / 10, y: Math.round((o0.y + dy) * 10) / 10 }
              : o;
          }),
        }));
      });
      useGesture.getState().setDelta(0, 0);
    }
  };

  /** Readout pill next to the pointer (above the finger on touch). */
  const showReadout = (text: string, clientX: number, clientY: number) => {
    const r = getRect();
    const touch = lastPointerTypeRef.current === "touch";
    const x = Math.min(Math.max(8, clientX - r.left + 16), Math.max(8, r.width - 140));
    const y = Math.min(Math.max(8, clientY - r.top + (touch ? -64 : 18)), Math.max(8, r.height - 36));
    useGesture.getState().setReadout({ text, x: Math.round(x), y: Math.round(y) });
  };
  const haptic = (ms = 5) => {
    if (lastPointerTypeRef.current !== "touch") return;
    try { navigator.vibrate?.(ms); } catch { /* not every browser */ }
  };

  /** Move gesture: translate the dragged elements on screen (no React render). */
  const applyTransientMove = (d: NonNullable<typeof dragRef.current>, dx: number, dy: number) => {
    const nodes = ensureMoveNodes(d);
    const t = `translate(${dx} ${dy})`;
    for (const el of nodes) el.setAttribute("transform", t);
    d.lastDx = dx;
    d.lastDy = dy;
    useGesture.getState().setDelta(dx, dy);
  };
  /** Collect the move's DOM nodes once; lift the dragged objects (feel layer). */
  const ensureMoveNodes = (d: NonNullable<typeof dragRef.current>) => {
    if (d.nodes) return d.nodes;
    const root = boxRef.current;
    d.nodes = root ? Array.from(root.querySelectorAll("[data-mv]")).filter((el) => d.orig.has(el.getAttribute("data-mv") ?? "")) : [];
    const sel = root?.querySelector("[data-mv-sel]");
    if (sel) {
      sel.classList.add("vl-moving"); // handles step aside while moving (Canva)
      d.nodes.push(sel);
    }
    // the drag owns these transforms now: stop a glide / drop-settle still running on them
    for (const el of d.nodes) stopNode(el);
    // lift: soft shadow under the dragged objects (small selections only)
    if (motionLevel() !== "off" && d.orig.size <= 20) for (const el of d.nodes) if (el !== sel) el.classList.add("vl-lift");
    return d.nodes;
  };

  /**
   * Drag animator (feel layer): the object follows the pointer exactly; on top,
   * snaps glide in over ~80 ms, the object lifts to 101 %, and in Playful mode
   * tilts up to 3° with its velocity. Runs on the shared motion loop, writes
   * transforms only — the document is untouched until release.
   */
  const runDragVisual = (d: NonNullable<typeof dragRef.current>) => {
    if (!d.visual) d.visual = { gx: 0, gvx: 0, gy: 0, gvy: 0, s: 1, sv: 0, t: 0, tv: 0, vx: 0, prevRaw: d.rawDx ?? 0, running: false };
    const v = d.visual;
    if (v.running) return;
    v.running = true;
    const nodes = ensureMoveNodes(d);
    const sel = boxRef.current?.querySelector("[data-mv-sel]") ?? null;
    const playful = motionLevel() === "playful";
    animate((_now, dt) => {
      if (dragRef.current !== d) { v.running = false; return true; }
      const step = Math.max(1 / 240, dt);
      const gx = springStep({ x: v.gx, v: v.gvx }, d.snapDx ?? 0, SPRING.snap, step);
      const gy = springStep({ x: v.gy, v: v.gvy }, d.snapDy ?? 0, SPRING.snap, step);
      v.gx = gx.x; v.gvx = gx.v; v.gy = gy.x; v.gvy = gy.v;
      const sc = springStep({ x: v.s, v: v.sv }, 1.012, SPRING.settle, step);
      v.s = sc.x; v.sv = sc.v;
      const zoom = useDoc.getState().camera.zoom;
      const raw = d.rawDx ?? 0;
      const inst = ((raw - v.prevRaw) / step) * zoom; // screen px / s
      v.prevRaw = raw;
      v.vx = v.vx * 0.82 + inst * 0.18;
      const tiltTarget = playful && d.orig.size <= 20 ? Math.max(-3, Math.min(3, v.vx * 0.0028)) : 0;
      const ti = springStep({ x: v.t, v: v.tv }, tiltTarget, SPRING.tilt, step);
      v.t = ti.x; v.tv = ti.v;
      const tx = raw + v.gx, ty = (d.rawDy ?? 0) + v.gy;
      const b = d.box;
      const cx = b ? b.x + b.w / 2 : 0, cy = b ? b.y + b.h / 2 : 0;
      const objT = `translate(${tx} ${ty}) translate(${cx} ${cy}) rotate(${v.t}) scale(${v.s}) translate(${-cx} ${-cy})`;
      for (const el of nodes) el.setAttribute("transform", el === sel ? `translate(${tx} ${ty})` : objT);
      // rounded: a resting spring's float noise must not re-render the overlays every frame
      useGesture.getState().setDelta(Math.round(tx * 100) / 100, Math.round(ty * 100) / 100);
      return false;
    });
  };

  /** After release: the dropped objects settle (scale + tilt spring back) as their shadow fades. */
  const settleAfterDrop = (d: NonNullable<typeof dragRef.current>) => {
    const v = d.visual;
    const nodes = (d.nodes ?? []).filter((el) => !el.hasAttribute("data-mv-sel"));
    for (const el of d.nodes ?? []) {
      el.classList.remove("vl-lift");
      el.classList.remove("vl-moving");
    }
    if (!v || motionLevel() === "off" || nodes.length === 0) {
      for (const el of d.nodes ?? []) el.removeAttribute("transform");
      return;
    }
    const sel = d.nodes?.find((el) => el.hasAttribute("data-mv-sel"));
    sel?.removeAttribute("transform");
    // residual between the animated and the committed position (the glide's unfinished part)
    let rx = v.gx - (d.snapDx ?? 0), rvx = 0, ry = v.gy - (d.snapDy ?? 0), rvy = 0;
    let sc = v.s, sv = 0, t = v.t, tv = 0;
    const b = d.box;
    const cx = (b ? b.x + b.w / 2 : 0) + d.lastDx, cy = (b ? b.y + b.h / 2 : 0) + d.lastDy;
    const write = () => {
      const tr = `translate(${rx} ${ry}) translate(${cx} ${cy}) rotate(${t}) scale(${sc}) translate(${-cx} ${-cy})`;
      for (const el of nodes) el.setAttribute("transform", tr);
    };
    // the committed positions rendered already: replace the drag's translation
    // right now, so no frame shows both
    write();
    let cancel = () => {};
    const stop = () => cancel(); // a new drag / glide on these nodes took over
    for (const el of nodes) claimNode(el, stop);
    cancel = animate((_now, dt) => {
      const step = Math.max(1 / 240, dt);
      const X = springStep({ x: rx, v: rvx }, 0, SPRING.settle, step); rx = X.x; rvx = X.v;
      const Y = springStep({ x: ry, v: rvy }, 0, SPRING.settle, step); ry = Y.x; rvy = Y.v;
      const S = springStep({ x: sc, v: sv }, 1, SPRING.settle, step); sc = S.x; sv = S.v;
      const T = springStep({ x: t, v: tv }, 0, SPRING.tilt, step); t = T.x; tv = T.v;
      const done = Math.abs(rx) + Math.abs(ry) < 0.01 && Math.abs(sc - 1) < 0.0005 && Math.abs(t) < 0.02 && Math.abs(sv) + Math.abs(tv) < 0.01;
      if (done) {
        for (const el of nodes) {
          el.removeAttribute("transform");
          releaseNode(el, stop);
        }
        return true;
      }
      write();
      return false;
    });
  };

  /** Drop the on-screen translation (after the commit rendered, or on cancel). */
  const clearTransientMove = (d: { nodes: Element[] | null } | null) => {
    if (!d?.nodes) return;
    for (const el of d.nodes) {
      el.removeAttribute("transform");
      el.classList.remove("vl-lift");
      el.classList.remove("vl-moving");
    }
    d.nodes = null;
  };

  // shared: normalize absolute points into a bbox-relative path object
  const commitPointsAsPath = (
    st: ReturnType<typeof useDoc.getState>,
    pts: { x: number; y: number }[],
    name: string,
    d?: string
  ) => {
    if (pts.length < 2) return;
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const bx = Math.min(...xs), by = Math.min(...ys);
    const rel = pts.map((q) => ({ x: Math.round((q.x - bx) * 10) / 10, y: Math.round((q.y - by) * 10) / 10 }));
    const n = st.objects.length + 1;
    const paint = sanitizeCreation(st.fill, st.stroke, st.strokeWidth, "stroke");
    st.addObject({
      id: uid(), name: `${name} ${n}`, kind: "path",
      x: Math.round(bx), y: Math.round(by),
      w: Math.max(1, Math.round((Math.max(...xs) - bx) * 10) / 10),
      h: Math.max(1, Math.round((Math.max(...ys) - by) * 10) / 10),
      rotation: 0, fill: paint.fill, stroke: paint.stroke,
      strokeWidth: paint.strokeWidth, opacity: st.opacity,
      d: d ?? freehandToPath(rel),
    });
  };

  const commitCreation = (e: React.MouseEvent) => {
    const st = useDoc.getState();
    const c = createRef.current;
    createRef.current = null;
    if (!c) return;
    const distPx = Math.hypot(e.clientX - c.sx, e.clientY - c.sy);
    // build from the release point, not the last rendered preview: the final
    // move may never have reached a frame (fast flick, coalesced moves)
    const end0 = toWorld(e.clientX, e.clientY);
    const end = { ...end0, wx: guideSnap("x", end0.wx), wy: guideSnap("y", end0.wy) };
    const livePv = preview ? { ...preview, x0: c.wx, y0: c.wy, x1: end.wx, y1: end.wy } : null;

    if (st.tool === "text") {
      const n = st.objects.length + 1;
      const fs = st.toolOpts.textSize;
      // drag = fixed-width wrapped box, click = growing point text
      const wrapW = distPx > 6
        ? Math.max(40, Math.round(Math.abs(e.clientX - c.sx) / st.camera.zoom))
        : null;
      const id = uid();
      const paint = sanitizeCreation(st.fill, st.stroke, st.strokeWidth, "text");
      st.addObject({
        id, name: `text ${n}`, kind: "text",
        // a leftward drag spans from the release point back to the press
        x: Math.round(wrapW != null ? Math.min(c.wx, end.wx) : c.wx), y: Math.round(c.wy),
        w: wrapW ?? 60, h: Math.round(fs * LINE_H),
        rotation: 0, fill: paint.fill,
        stroke: paint.stroke, strokeWidth: paint.strokeWidth, opacity: st.opacity,
        text: "", lines: [""], wrapW, fontSize: fs,
        fontWeight: nearestWeight(st.textFont, 500),
        fontFamily: st.textFont,
      });
      setPreview(null);
      openEditor(id, "", true);
      return;
    }

    if (st.tool === "pen") {
      const pts = penRef.current;
      penRef.current = [];
      setPenLive([]);
      commitPointsAsPath(st, pts, "path");
      return;
    }

    if (st.tool === "spiral") {
      const pv = livePv;
      setPreview(null);
      if (!pv) return;
      const cx = (pv.x0 + pv.x1) / 2, cy = (pv.y0 + pv.y1) / 2;
      const maxR = Math.min(Math.abs(pv.x1 - pv.x0), Math.abs(pv.y1 - pv.y0)) / 2;
      if (maxR < 4) return;
      const pts = spiralPoints(Math.round(cx), Math.round(cy), Math.round(maxR), st.toolOpts.spiralTurns);
      commitPointsAsPath(st, pts, "spiral");
      return;
    }

    const pv = livePv;
    setPreview(null);
    if (!pv) return;
    // Shift may have been released between the last mousemove and mouseup:
    // the drag preview remembers it, so squares / 45° lines survive release.
    const shift = e.shiftKey || pv.shift;
    const { x0, y0 } = pv;
    const { x1, y1 } = constrainDrag(st.tool, pv.x0, pv.y0, pv.x1, pv.y1, shift);
    const x = Math.round(Math.min(x0, x1)), y = Math.round(Math.min(y0, y1));
    const w = Math.round(Math.abs(x1 - x0)), h = Math.round(Math.abs(y1 - y0));
    if (w < 3 && h < 3) return;
    const n = st.objects.length + 1;
    const shapePaint = sanitizeCreation(st.fill, st.stroke, st.strokeWidth, "shape");
    const strokePaint = sanitizeCreation(st.fill, st.stroke, st.strokeWidth, "stroke");
    const base = {
      id: uid(), x, y, w: Math.max(w, 2), h: Math.max(h, 2),
      rotation: 0, fill: shapePaint.fill, stroke: shapePaint.stroke,
      strokeWidth: shapePaint.strokeWidth, opacity: st.opacity,
    };
    let obj: VecObject;
    if (st.tool === "rect") obj = { ...base, name: `rect ${n}`, kind: "rect", rx: st.toolOpts.rectRx };
    else if (st.tool === "ellipse") obj = { ...base, name: `ellipse ${n}`, kind: "ellipse" };
    else if (st.tool === "line") {
      // lines keep their true extent (a flat line has h=0, not a 2px slant)
      // and an anti-diagonal drag ("/") freezes to a 2-node path, since a
      // line object always runs top-left → bottom-right of its box
      const line: VecObject = { ...base, w, h, name: `line ${n}`, kind: "line", fill: strokePaint.fill, stroke: strokePaint.stroke, strokeWidth: strokePaint.strokeWidth };
      const box = { x, y, w, h };
      obj = w > 0 && h > 0 && (x1 - x0) * (y1 - y0) < 0 ? transformObject(line, box, box, { mx: true, my: false }) : line;
    }
    else if (st.tool === "polygon") obj = { ...base, name: `polygon ${n}`, kind: "polygon", sides: st.toolOpts.polySides };
    else obj = { ...base, name: `star ${n}`, kind: "star", points: st.toolOpts.starPoints, innerRatio: 0.45 };
    st.addObject(obj);
  };

  const onUp = (e: React.MouseEvent) => {
    const pid = (e as React.PointerEvent).pointerId;
    if (ownerRef.current !== null && pid !== undefined && pid !== ownerRef.current) return;
    finishGesture(e.clientX, e.clientY, e.altKey, e.shiftKey);
  };

  /** Push history for doc-mutating gestures and drop all gesture refs. */
  const commitDocGestures = () => {
    const st = useDoc.getState();
    st.setGestureActive(false);
    // touch pan: keep gliding with the release velocity, friction brings it to rest
    if (panRef.current && lastPointerTypeRef.current === "touch" && motionLevel() !== "off") {
      const pv = panVelRef.current;
      let vx = pv.vx * 1000, vy = pv.vy * 1000; // px/s
      const fresh = performance.now() - pv.t < 60;
      if (fresh && Math.hypot(vx, vy) > 120) {
        cameraAnimRef.current = animate((_now, dt) => {
          const k = Math.exp(-dt * 4.5);
          vx *= k; vy *= k;
          useDoc.getState().panBy(vx * dt, vy * dt);
          return Math.hypot(vx, vy) < 12;
        });
      }
    }
    panRef.current = null;
    setPanning(false);
    pivotDragRef.current = false;
    setDragCursor(null);
    const rs = resizeRef.current;
    resizeRef.current = null;
    if (rs && rs.moved) {
      // finalize text wrap/measure once per gesture (not per pixel)
      const textIds = new Set(
        rs.objs.filter((o) => o.kind === "text").map((o) => o.id)
      );
      if (textIds.size > 0) {
        useDoc.setState((s) => ({
          objects: s.objects.map((o) => {
            if (!textIds.has(o.id) || o.kind !== "text") return o;
            return { ...o, ...syncTextBox(o) };
          }),
        }));
      }
      st.pushHistory(rs.snapshot);
    }
    const rt = rotateRef.current;
    rotateRef.current = null;
    if (rt && rt.moved) st.pushHistory(rt.snapshot);
    const dg = dragRef.current;
    dragRef.current = null;
    if (dg?.smart) setSmartHint(null);
    // end the gesture first: its listeners' updates then flush in the same
    // synchronous render as the final positions (no frame with both)
    useGesture.getState().end();
    if (dg && dg.moved && dg.transient && (dg.lastDx !== 0 || dg.lastDy !== 0)) {
      const { orig, lastDx: dx, lastDy: dy } = dg;
      // one synchronous render with the final positions, then remove the
      // on-screen translation in the same frame (no flash back)
      flushSync(() => {
        useDoc.setState((s) => ({
          objects: s.objects.map((o) => {
            const o0 = orig.get(o.id);
            return o0 ? { ...o, x: Math.round((o0.x + dx) * 10) / 10, y: Math.round((o0.y + dy) * 10) / 10 } : o;
          }),
        }));
      });
    }
    if (dg?.nodes && dg.moved && dg.transient) {
      settleAfterDrop(dg);
      dg.nodes = null;
    } else clearTransientMove(dg);
    setActiveHandle(null);
    notchRef.current = false;
    if (dg && dg.moved) st.pushHistory(dg.snapshot);
    // click without drag on part of a multi-selection narrows to it
    else if (dg && dg.wasSelected) {
      const now = useDoc.getState().selection;
      if (now.length > dg.clicked.length) useDoc.getState().setSelection(dg.clicked);
    }
    const ndr = nodeDragRef.current;
    nodeDragRef.current = null;
    if (ndr && ndr.moved) {
      const o = getPath(ndr.objId);
      if (o) {
        st.updateObject(ndr.objId, renormPath(o, editablePathNodes(o)));
        st.pushHistory(ndr.snapshot);
      }
    }
    const hdr = handleDragRef.current;
    handleDragRef.current = null;
    if (hdr && hdr.moved) {
      const o = getPath(hdr.objId);
      if (o) {
        st.updateObject(hdr.objId, renormPath(o, editablePathNodes(o)));
        st.pushHistory(hdr.snapshot);
      }
    }
    const sdg = segDragRef.current;
    segDragRef.current = null;
    if (sdg && sdg.moved) {
      const o = getPath(sdg.objId);
      if (o) {
        st.updateObject(sdg.objId, renormPath(o, editablePathNodes(o)));
        st.pushHistory(sdg.snapshot);
      }
    }
    // rubber-band node marquee is selection state, not a document gesture:
    // never survives a tool switch or gesture finish (Esc drops it too).
    nodeMarqueeRef.current = null;
    setNodeMarquee(null);
    // MARQUEE-LAYER: safety net — the object box is normally committed by
    // finishObjectMarquee before this runs (see finishGesture).
    objMarqueeRef.current = null;
    setObjMarquee(null);
    setSnapHint(null);
  };

  /** Is this screen point on the page (the page area, not the workspace)? */
  const onPageAt = (clientX: number, clientY: number): boolean => {
    const { wx, wy } = toWorld(clientX, clientY);
    const pg = useDoc.getState().page;
    return Math.abs(wx) <= pg.w / 2 && Math.abs(wy) <= pg.h / 2;
  };
  onPageAtRef.current = onPageAt;

  // MARQUEE-LAYER: commit the object rubber-band box (touch = select).
  // Sub-threshold movement = plain click: clear (or preserve for Shift).
  const finishObjectMarquee = (clientX: number, clientY: number) => {
    if (useDoc.getState().areaSelect) useDoc.getState().setAreaSelect(false); // touch "Area" is one-shot
    const g = objMarqueeRef.current;
    objMarqueeRef.current = null;
    setObjMarquee(null);
    if (!g) return;
    const st = useDoc.getState();
    if (screenDragDist(g.sx, g.sy, clientX, clientY) < MARQUEE_MIN_PX) {
      if (!g.add) {
        st.clearSelection();
        // Canva: a click on empty page selects the page (its colours, no handles)
        st.setPageSelected(onPageAt(clientX, clientY));
      } else st.setSelection(g.base);
      return;
    }
    st.setPageSelected(false);
    const r = getRect();
    const cam = st.camera;
    const m = marqueeWorldFromScreen(
      g.sx, g.sy, clientX, clientY, r.left, r.top, cam.x, cam.y, cam.zoom,
    );
    // GROUP-LAYER: touching one member selects its whole group.
    const hits = expandToGroups(st.objects, pickInMarquee(st.objects, m));
    st.setSelection(mergeMarqueeSelection(g.base, hits, g.add));
  };

  /** Commit every in-flight gesture. Idempotent: refs null after first run. */
  const finishGesture = (clientX: number, clientY: number, altKey: boolean, shiftKey = false) => {
    // flush the move still waiting for its animation frame, so every gesture
    // commits where the pointer actually was
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      const ev = pendingMoveRef.current;
      pendingMoveRef.current = null;
      if (ev) handleMove(ev);
    }
    const apr = altPressRef.current;
    if (apr) {
      altPressRef.current = null;
      selectBeneathAt(apr.sx, apr.sy, apr.add);
    }
    if (nodeMarqueeRef.current) finishNodeMarquee(clientX, clientY);
    // MARQUEE-LAYER: object box commits before doc gestures (selection only).
    if (objMarqueeRef.current) finishObjectMarquee(clientX, clientY);
    commitDocGestures();
    bezHoldRef.current = null;
    if (eraserRef.current) applyErase();
    if (zoomRef.current) commitZoom(clientX, clientY, altKey);
    if (createRef.current) commitCreation({ clientX, clientY, shiftKey } as React.MouseEvent);
    // NOTE: a plain click must never flip scale/rotate mode — that made the
    // next drag suddenly rotate. Rotate is entered by double-click on a
    // selected object (see onDoubleClick) or the options-bar mode buttons.
  };

  finishRef.current = (x, y, altKey = false, shiftKey = false) =>
    finishGesture(x, y, altKey, shiftKey);

  const gridOpacity = Math.min(1, (camera.zoom < 0.35 ? 0.18 : camera.zoom < 0.7 ? 0.45 : 0.9) * (gridStrength / 100));

  const editingObj = editing
    ? objects.find((o) => o.id === editing.id)
    : undefined;
  const editingText =
    editingObj && editingObj.kind === "text" ? editingObj : undefined;
  // straight text edits in place with its letter styles showing; type on a
  // path keeps the plain text box (its caret would ride the curve)
  const liveEdit = !!editingText && !editingText.onPath && !(Math.abs(editingText.curve ?? 0) >= 1);
  const liveLayout = liveEdit && editingText ? caretLayout(editingText) : null;

  const normPreview = () => {
    if (!preview) return null;
    // same Shift constraint as the commit: the preview is what you get
    const { x1, y1 } = constrainDrag(tool, preview.x0, preview.y0, preview.x1, preview.y1, preview.shift);
    const x = Math.min(preview.x0, x1), y = Math.min(preview.y0, y1);
    return { x, y, w: Math.abs(x1 - preview.x0), h: Math.abs(y1 - preview.y0), x0: preview.x0, y0: preview.y0, x1, y1 };
  };
  const np = normPreview();

  const rectNow = rectCache.current;
  const gridBox = visibleWorld(
    camera,
    rectNow ? rectNow.width : 1200,
    rectNow ? rectNow.height : 800
  );
  // the phone bar's Done / Word / All buttons need to know a live edit is on
  const textEditingNow = !!(editing && liveEdit);
  useEffect(() => {
    useDoc.setState({ textEditing: textEditingNow });
    return () => {
      useDoc.setState({ textEditing: false });
    };
  }, [textEditingNow]);

  /** Double-click / double-tap: finish the live bezier, insert a node, edit
   *  text, toggle rotate handles on a selected shape, or fit the page. */
  const handleDouble = (target: Element | null, clientX: number, clientY: number) => {
    if (target?.closest?.(".vl-ctx, .vl-span-bar, .vl-text-edit, [data-live-text], [data-ui]")) return;
    if (useDoc.getState().tool === "bezier" && bezLiveRef.current.length >= 2) {
      commitBezier(false, true); // drop the doubled click node, finish open
      return;
    }
    const nodeEl = target?.closest?.("[data-node-index]");
    if (nodeEl) {
      const objId = nodeEl.getAttribute("data-node-obj");
      const index = Number(nodeEl.getAttribute("data-node-index"));
      if (objId && Number.isInteger(index)) toggleNodeType(objId, index);
      return;
    }
    const oidEl = target?.closest?.("[data-oid]");
    if (oidEl) {
      const rawOid = oidEl.getAttribute("data-oid")!;
      const t = useDoc.getState().tool;
      if (t === "node") {
        if (insertNodeAt(rawOid, clientX, clientY)) return;
      }
      // NestClip: a double-click over clipped content acts on what a click
      // picked (the parent frame), unless the user is inside
      const live0 = useDoc.getState();
      const oid = clipPickTarget(live0.objects, rawOid, live0.selection.filter((s) => clipEnteredRef.current.has(s)));
      const o = useDoc.getState().objects.find((x) => x.id === oid);
      // NestClip: a double-click on clipped content does NOT step inside (user
      // 2026-12-04: only Ctrl/⌘+click or right-click › Edit Nested Object(s))
      if (o && o.kind === "text" && (SELECT_TOOLS.includes(t) || t === "text")) {
        openEditor(oid, o.text, false, { clientX, clientY });
        return;
      }
      // double-click on a selected object toggles the rotate handles
      // (text objects double-click into the editor above instead)
      if (o && (t === "move" || t === "smart") && o.kind !== "text" && !o.locked && !o.hidden) {
        if (useDoc.getState().selection.includes(oid)) setMode(!rotateModeRef.current);
        return;
      }
    }
    const ds = (target as HTMLElement | SVGElement | null)?.dataset;
    if (ds && (ds.bg || ds.page)) fitPage();
  };
  handleDoubleRef.current = handleDouble;
  trimBezierRef.current = (n: number) => {
    setBez(bezLiveRef.current.slice(0, n));
    setBezRubber(null);
    bezHoldRef.current = null;
    useDoc.getState().setGestureActive(false);
  };
  clearNodeSelRef.current = () => {
    const cur = nodeSelRef.current;
    if (cur && cur.idx.length > 0) setNodeSel({ objId: cur.objId, idx: [] });
  };

  /** Alt-click / "Beneath": cycle the selection through the object stack
   *  under a screen point (Inkscape-style select-beneath reaches content
   *  buried under big backgrounds that swallow every normal press). */
  const selectBeneathAt = (clientX: number, clientY: number, add: boolean) => {
    const els = typeof document !== "undefined" ? document.elementsFromPoint(clientX, clientY) : [];
    const stack: string[] = [];
    for (const el of els) {
      const oid = (el as Element).closest?.("[data-oid]")?.getAttribute("data-oid");
      if (oid && !stack.includes(oid)) stack.push(oid);
    }
    const live = useDoc.getState();
    const pickable = stack.filter((oid) => {
      const target = live.objects.find((x) => x.id === oid);
      return target && !target.locked && !target.hidden;
    });
    if (pickable.length === 0) return;
    const curIdx = pickable.findIndex((oid) => live.selection.includes(oid));
    const next = pickable[(curIdx + 1) % pickable.length];
    if (add) live.toggleSelect(next);
    else live.setSelection([next]);
  };

  /** Screen-space centre of the first selected object (falls back to the canvas centre). */
  const selectionAnchor = (): { el: Element | null; x: number; y: number } => {
    const r = getRect();
    const id = useDoc.getState().selection[0];
    const el = id ? boxRef.current?.querySelector(`[data-oid="${CSS.escape(id)}"]`) ?? null : null;
    const b = el?.getBoundingClientRect();
    if (b && b.width + b.height > 0) {
      return {
        el,
        x: Math.min(r.right - 8, Math.max(r.left + 8, b.left + b.width / 2)),
        y: Math.min(r.bottom - 8, Math.max(r.top + 8, b.top + b.height / 2)),
      };
    }
    return { el: null, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  /** Commands from on-screen buttons (TouchActions, ZoomPill, OptionsBar,
   *  the phone contextual bar) — the touch stand-ins for keys and right-click. */
  const runCanvasCmd = (cmd: CanvasCmd) => {
    const st = useDoc.getState();
    const r = getRect();
    switch (cmd) {
      case "finishPath":
        if (bezLiveRef.current.length >= 2) commitBezier(false);
        else flashStatus("tap at least two points first", 2000);
        return;
      case "closePath":
        if (bezLiveRef.current.length >= 3) commitBezier(true);
        else flashStatus("a closed path needs three points", 2000);
        return;
      case "cancelPath":
        if (bezLiveRef.current.length > 0) cancelGesture();
        return;
      case "zoomIn": st.zoomAt(r.width / 2, r.height / 2, 1.5); return;
      case "zoomOut": st.zoomAt(r.width / 2, r.height / 2, 1 / 1.5); return;
      case "fitPage": fitPage(); return;
      case "more": {
        const a = selectionAnchor();
        openContextMenuAt(a.el, a.x, a.y);
        return;
      }
      case "beneath": {
        const a = selectionAnchor();
        selectBeneathAt(a.x, a.y, st.multiSelect);
        return;
      }
      case "textDone":
        if (editingRef.current) commitEdit();
        return;
      case "textSelectWord": {
        const o = liveText();
        const ta = editAreaRef.current;
        if (!o || !ta) return;
        const w = wordAt(o.text, ta.selectionStart ?? 0);
        setEditRange(w.start, w.end);
        ta.focus();
        return;
      }
      case "textSelectAll": {
        const o = liveText();
        if (!o) return;
        setEditRange(0, o.text.length);
        editAreaRef.current?.focus();
        return;
      }
      case "deleteNodes":
        if (!deleteNodesRef.current(true)) flashStatus("select nodes first — Delete removes nodes, not objects", 3000);
        return;
      case "selectAllNodes": {
        const o = activeNodePath();
        if (o && o.kind === "path") setNodeSel({ objId: o.id, idx: editablePathNodes(o).map((_, i) => i) });
        return;
      }
    }
  };
  canvasCmdRef.current = runCanvasCmd;

  const blueprint = useMemo(
    () => blueprintGeometry(page, layoutBlueprint),
    [page, layoutBlueprint],
  );

  // ---------- cursors (src/canvas/cursors.ts): one per activity ----------
  // The canvas shows the tool's cursor over empty space; objects read
  // --vl-obj-cursor / --vl-lock-cursor (ObjectNode) so the same tool shows
  // its "over an object" variant. A live gesture (drag, resize, pan…) wins
  // everywhere, so the cursor never flickers back mid-drag.
  const nestBad = !!(nestClipSrc && nestHoverId && !nestClipSrc.includes(nestHoverId) && nestManyError(objects, nestClipSrc, nestHoverId));
  const gestureCursor = dragCursor ?? (panning ? CURSOR.panning : spaceHeld ? CURSOR.pan : null);
  const canvasCursorStyle = {
    cursor: gestureCursor ?? (nestClipSrc ? CURSOR.clipPick : toolCursor(tool, { alt: altHeld })),
    "--vl-obj-cursor": gestureCursor ?? (nestClipSrc ? (nestBad ? CURSOR.clipNo : CURSOR.clipInto) : objectCursor(tool, { alt: altHeld })),
    "--vl-lock-cursor": gestureCursor ?? (nestClipSrc ? CURSOR.clipNo : objectCursor(tool, { alt: altHeld, locked: true })),
  } as React.CSSProperties;

  return (
    <main
      ref={boxRef}
      className={`vl-canvas${tool === "eye" && !spaceHeld && !panning ? " vl-tool-eye" : ""}`}
      style={canvasCursorStyle}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerLeave={() => {
        overCanvasRef.current = false;
        hideLoupe();
        useGesture.getState().setHover(null);
      }}
      onDragOver={onDragOverCanvas}
      onDragLeave={(e) => {
        // leaving into a child still fires dragleave: only clear on real exit
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropHint(null);
      }}
      onDrop={onDropCanvas}
      onPointerUp={onUp}
      onContextMenu={openContextMenu}
      onDoubleClick={(e) => {
        // touch double-taps are counted by the touch layer (Android also
        // sends a dblclick, iOS not reliably): one path for both
        if (lastPointerTypeRef.current === "touch") return;
        handleDouble(e.target as Element, e.clientX, e.clientY);
      }}
    >
      <svg width="100%" height="100%" display="block">
        <defs>
          <pattern id="vl-dots" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
            <circle cx={1} cy={1} r={1} fill="#26282e" />
          </pattern>
          {/* gradients, shadows, clip paths: one entry per object (DefsLayer) */}
          <DefsLayer />
        </defs>
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}>
          <rect
            data-bg="1"
            x={gridBox.x} y={gridBox.y} width={gridBox.w} height={gridBox.h}
            fill={showGrid ? "url(#vl-dots)" : "transparent"} opacity={gridOpacity}
          />
          <g opacity={0.8}>
            <line x1={-14} y1={0} x2={14} y2={0} stroke={SEL} strokeWidth={1 / camera.zoom} opacity={0.6} />
            <line x1={0} y1={-14} x2={0} y2={14} stroke={SEL} strokeWidth={1 / camera.zoom} opacity={0.6} />
          </g>
          {/* white design page (exports map to these bounds) */}
          {/* soft, screen-constant lift (no blur filter: filters re-rasterize
              the whole page on every pan/zoom frame) */}
          <rect
            data-page="1"
            x={-page.w / 2 - 1 / camera.zoom} y={-page.h / 2 + 3 / camera.zoom}
            width={page.w + 2 / camera.zoom} height={page.h + 2 / camera.zoom}
            fill="#000000" opacity={0.16}
          />
          <rect
            data-page="1"
            x={-page.w / 2} y={-page.h / 2}
            width={page.w} height={page.h}
            fill={pageFill(page)} stroke="rgba(0,0,0,0.14)" strokeWidth={1 / camera.zoom}
          />
          <text
            x={-page.w / 2} y={page.h / 2 + 22 / camera.zoom}
            fontFamily="'JetBrains Mono', monospace"
            fontSize={12 / camera.zoom}
            fill="#5c5f66"
            pointerEvents="none"
          >
            {page.name} · {page.w}×{page.h}
          </text>
          {/* the document: each object re-renders only when it changes (ObjectsLayer) */}
          <ObjectsLayer
            zoom={camera.zoom}
            selectedIds={selectedIds}
            hiddenId={editing && !liveEdit ? editing.id : null}
            onDown={stableObjectDown}
          />
          {/* removed objects fade out here as ghost copies (canvas/glide.ts) */}
          <g data-glide-ghosts="" pointerEvents="none" />
          {/* the page border is a frame: above the objects, never clickable */}
          {pageBorderRect(page) && (() => {
            const b = pageBorderRect(page)!;
            return (
              <rect x={b.x - page.w / 2} y={b.y - page.h / 2} width={b.w} height={b.h}
                fill="none" stroke={b.color} strokeWidth={b.sw} pointerEvents="none" />
            );
          })()}
          {/* the page selected (Canva): an outline + tag, no handles — it can't move or scale */}
          {pageSelected && selection.length === 0 && (
            <g className="vl-page-sel" pointerEvents="none">
              <rect x={-page.w / 2} y={-page.h / 2} width={page.w} height={page.h}
                fill="none" stroke={SEL} strokeWidth={2 / camera.zoom} />
              <text x={-page.w / 2} y={-page.h / 2 - 8 / camera.zoom}
                fontFamily="'Inter', sans-serif" fontSize={11 / camera.zoom} fontWeight={600} fill={SEL}>
                Page · click a colour to paint the background
              </text>
            </g>
          )}
          {layoutBlueprint.visible && (
            <g className="vl-blueprint-guides" pointerEvents="none">
              {blueprint.columns.map((column, i) => (
                <g key={`column-${i}`}>
                  <rect x={column.x} y={blueprint.safe.y} width={column.w} height={blueprint.safe.h}
                    fill="#7c3aed" opacity={0.045} />
                  <line x1={column.x} y1={blueprint.safe.y} x2={column.x} y2={blueprint.safe.y + blueprint.safe.h}
                    stroke="#7c3aed" strokeWidth={1 / camera.zoom}
                    strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`} opacity={0.7} />
                  {i === blueprint.columns.length - 1 && (
                    <line x1={column.x + column.w} y1={blueprint.safe.y}
                      x2={column.x + column.w} y2={blueprint.safe.y + blueprint.safe.h}
                      stroke="#7c3aed" strokeWidth={1 / camera.zoom}
                      strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`} opacity={0.7} />
                  )}
                </g>
              ))}
              <rect x={blueprint.safe.x} y={blueprint.safe.y}
                width={blueprint.safe.w} height={blueprint.safe.h}
                fill="none" stroke="#00a8bd" strokeWidth={1 / camera.zoom}
                strokeDasharray={`${7 / camera.zoom} ${4 / camera.zoom}`} opacity={0.85} />
              {blueprint.baselines.length > 0 && (
                <path
                  d={blueprint.baselines.map((y) => `M${blueprint.safe.x} ${y}H${blueprint.safe.x + blueprint.safe.w}`).join("")}
                  fill="none" stroke="#00a8bd" strokeWidth={0.75 / camera.zoom} opacity={0.22}
                />
              )}
            </g>
          )}
          {Object.keys(bgJobs).map((id) => {
            const o = objects.find((x) => x.id === id);
            if (!o || o.hidden) return null;
            const job = bgJobs[id];
            const pct = job.stage === "download" && job.progress > 0 ? ` ${Math.round(job.progress * 100)}%` : "";
            const label = job.stage === "download" ? `Downloading AI model…${pct}` : "Removing background…";
            const fs = 12 / camera.zoom;
            return (
              <g
                key={`bg-${id}`}
                pointerEvents="none"
                transform={o.rotation ? `rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined}
              >
                <rect className="vl-bg-shimmer" x={o.x} y={o.y} width={o.w} height={o.h} />
                <rect
                  x={o.x + o.w / 2 - (label.length * fs * 0.32 + 10 / camera.zoom)}
                  y={o.y + o.h / 2 - fs}
                  width={label.length * fs * 0.64 + 20 / camera.zoom}
                  height={fs * 2}
                  rx={fs}
                  fill="rgba(10,12,16,0.78)"
                />
                <text
                  x={o.x + o.w / 2} y={o.y + o.h / 2 + fs * 0.36}
                  textAnchor="middle" fontSize={fs} fill="#fff"
                  fontFamily="Inter, system-ui, sans-serif" fontWeight={600}
                >
                  {label}
                </text>
              </g>
            );
          })}
          {editingText && editing && liveEdit && liveLayout && (() => {
            const o = editingText;
            const sel = editSel ?? { start: editing.draft.length, end: editing.draft.length };
            const caret = sel.end <= sel.start ? caretRect(o, sel.start, liveLayout) : null;
            const boxW = Math.max(o.w, o.fontSize) + 12;
            const boxH = Math.max(o.h, o.fontSize * LINE_H) + 12;
            return (
              <g transform={o.rotation ? `rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined}>
                <rect
                  x={o.x - 6} y={o.y - 6} width={boxW} height={boxH}
                  fill="none" stroke={SEL} strokeWidth={1 / camera.zoom}
                  strokeDasharray={`${4 / camera.zoom} ${3 / camera.zoom}`} pointerEvents="none"
                />
                {selectionRects(o, sel.start, sel.end, liveLayout).map((r, i) => (
                  <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={SEL} opacity={0.28} pointerEvents="none" />
                ))}
                {caret && (
                  <rect
                    key={`${sel.start}:${o.text.length}`} // restart the blink on every move
                    className="vl-caret"
                    x={caret.x - 0.75 / camera.zoom} y={caret.y}
                    width={1.5 / camera.zoom} height={caret.h}
                    fill={SEL} pointerEvents="none"
                  />
                )}
                {!o.text && (
                  <text x={o.x} y={o.y + o.fontSize * 0.85} fontSize={o.fontSize} fontFamily={fontCss(o.fontFamily)} fill="#9aa0a6" pointerEvents="none">
                    type…
                  </text>
                )}
                {/* the click/drag target: places the caret, selects letters */}
                <rect
                  x={o.x - 6} y={o.y - 6} width={boxW} height={boxH}
                  fill="transparent" style={{ cursor: "text" }}
                  data-live-text=""
                  onPointerDown={onLiveMouseDown}
                  onDoubleClick={(e) => e.stopPropagation()}
                />
                <foreignObject x={o.x} y={o.y} width={Math.max(boxW, 40)} height={Math.max(boxH, 20)} style={{ opacity: 0, pointerEvents: "none" }}>
                  <textarea
                    ref={editAreaRef}
                    className="vl-text-edit vl-text-edit-live"
                    value={editing.draft}
                    autoFocus
                    aria-label="Edit text"
                    onChange={(e) => {
                      onEditChange(e.target.value);
                      syncEditSel(e.target);
                    }}
                    onSelect={onEditSelect}
                    onFocus={(e) => syncEditSel(e.currentTarget)}
                    onBlur={onEditBlur}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Escape") {
                        commitEdit();
                        return;
                      }
                      onLiveKeyDown(e);
                    }}
                    onKeyUp={(e) => syncEditSel(e.currentTarget)}
                  />
                </foreignObject>
              </g>
            );
          })()}
          {editingText && editing && !liveEdit && (
            <foreignObject
              x={editingText.x - 6}
              y={editingText.y - 6}
              width={Math.max(editingText.w + 140, 220)}
              height={editingText.h + editingText.fontSize * LINE_H + 32}
            >
              <textarea
                className="vl-text-edit"
                value={editing.draft}
                autoFocus
                placeholder="type…"
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onChange={(e) => onEditChange(e.target.value)}
                onSelect={onEditSelect}
                onBlur={onEditBlur}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") commitEdit();
                }}
                style={{
                  fontSize: editingText.fontSize,
                  fontWeight: editingText.fontWeight,
                  fontFamily: fontCss(editingText.fontFamily),
                  color: typeof editingText.fill === "string" ? editingText.fill : "#111214",
                  lineHeight: lineHeightOf(editingText),
                  letterSpacing: editingText.letterSpacing ? `${editingText.letterSpacing * editingText.fontSize}px` : undefined,
                }}
              />
            </foreignObject>
          )}
          {bezLive.length > 0 && (
            <g pointerEvents="none">
              <path
                d={bezierToPath(bezLive, false)}
                fill="none" stroke={SEL} strokeWidth={2 / camera.zoom}
              />
              {bezRubber && bezLive.length > 0 && (
                <line
                  x1={bezLive[bezLive.length - 1].x} y1={bezLive[bezLive.length - 1].y}
                  x2={bezRubber.x} y2={bezRubber.y}
                  stroke={SEL} strokeWidth={1 / camera.zoom}
                  strokeDasharray={`${4 / camera.zoom} ${3 / camera.zoom}`} opacity={0.7}
                />
              )}
              {bezLive.map((n, i) => (
                <g key={i}>
                  {n.h1 && (
                    <line x1={n.x} y1={n.y} x2={n.x + n.h1.x} y2={n.y + n.h1.y}
                      stroke="#7c3aed" strokeWidth={1 / camera.zoom} />
                  )}
                  {n.h2 && (
                    <line x1={n.x} y1={n.y} x2={n.x + n.h2.x} y2={n.y + n.h2.y}
                      stroke="#7c3aed" strokeWidth={1 / camera.zoom} />
                  )}
                  {n.h1 && <circle cx={n.x + n.h1.x} cy={n.y + n.h1.y} r={2.5 / camera.zoom} fill="#7c3aed" />}
                  {n.h2 && <circle cx={n.x + n.h2.x} cy={n.y + n.h2.y} r={2.5 / camera.zoom} fill="#7c3aed" />}
                  <rect
                    x={n.x - 3 / camera.zoom} y={n.y - 3 / camera.zoom}
                    width={6 / camera.zoom} height={6 / camera.zoom}
                    fill={i === 0 ? SEL : HANDLE}
                    stroke={SEL} strokeWidth={1 / camera.zoom}
                  />
                </g>
              ))}
            </g>
          )}
          {eraserLive.length > 0 && (() => {
            const last = eraserLive[eraserLive.length - 1];
            const r = eraserRef.current?.radius ?? 10;
            return (
              <g pointerEvents="none">
                <polyline
                  points={eraserLive.map((q) => `${q.x},${q.y}`).join(" ")}
                  fill="none" stroke="#ff4d4d" strokeWidth={1.5 / camera.zoom}
                  strokeLinecap="round" opacity={0.8}
                />
                <circle
                  cx={last.x} cy={last.y} r={r}
                  fill="rgba(255,77,77,0.08)" stroke="#ff4d4d" strokeWidth={1 / camera.zoom}
                />
              </g>
            );
          })()}
          <GuidesLayer
            zoom={camera.zoom}
            view={visibleWorld(camera, rectCache.current?.width ?? 1600, rectCache.current?.height ?? 1000)}
            selBox={selBox}
            coarse={coarse}
            ruler={rulersVisible ? rulerSize(coarse) : 0}
            showDistances={rulersVisible && !(editing && liveEdit) && (gestureActiveNow || altHeld || measureModeNow)}
            measureId={altHeld ? measureHover : measureModeNow ? measureTargetNow : null}
          />
          {SELECT_TOOLS.includes(tool) && selBox && !(editing && liveEdit) && (
            <g data-mv-sel="" key={selection.join(",")}>
            <SelectionBox
              box={soloRot ? { x: soloRot.x, y: soloRot.y, w: soloRot.w, h: soloRot.h } : selBox}
              rotation={soloRot?.rotation}
              zoom={camera.zoom}
              rotateMode={rotateMode}
              pivot={pivotPt}
              hit={coarse ? 28 : 8}
              onScaleDown={onScaleDown}
              onRotateDown={onRotateDown}
              onPivotDown={onPivotDown}
              active={activeHandle}
              coarse={coarse}
              textBox={editableSel.length === 1 && editableSel[0].kind === "text" && !editableSel[0].onPath && !editableSel[0].curve}
              onGripDown={(e) => {
                const id = useDoc.getState().selection[0];
                if (id) onObjectDown(e, id);
              }}
            />
            </g>
          )}
          {tool === "node" &&
            editableSel
              .filter((o): o is PathObj => o.kind === "path")
              .map((o) => (
                <NodeOverlay
                  key={o.id}
                  o={o}
                  zoom={camera.zoom}
                  sel={nodeSel?.objId === o.id ? nodeSel.idx : []}
                  showAll={nodeHandlesAll}
                  hit={coarse ? 24 : 0}
                  onNodeDown={(e, i) => onNodeDown(e, o.id, i)}
                  onNodeDouble={(e, i) => onNodeDouble(e, o.id, i)}
                  onHandleDown={(e, i, w) => onHandleDown(e, o.id, i, w)}
                  onSegDown={(e, si) => onSegDown(e, o.id, si)}
                />
              ))}
          {snapHint && (
            <g pointerEvents="none">
              <circle
                cx={snapHint.x} cy={snapHint.y} r={7 / camera.zoom}
                fill="none" stroke={SEL} strokeWidth={1.5 / camera.zoom}
              />
              <line
                x1={snapHint.x - 3 / camera.zoom} y1={snapHint.y}
                x2={snapHint.x + 3 / camera.zoom} y2={snapHint.y}
                stroke={SEL} strokeWidth={1.5 / camera.zoom}
              />
              <line
                x1={snapHint.x} y1={snapHint.y - 3 / camera.zoom}
                x2={snapHint.x} y2={snapHint.y + 3 / camera.zoom}
                stroke={SEL} strokeWidth={1.5 / camera.zoom}
              />
            </g>
          )}
          {dropHint && (
            <g pointerEvents="none">
              <rect
                x={dropHint.box.x} y={dropHint.box.y} width={dropHint.box.w} height={dropHint.box.h}
                fill="color-mix(in srgb, var(--cyan) 12%, transparent)" stroke="var(--cyan)"
                strokeWidth={2 / camera.zoom} strokeDasharray={`${6 / camera.zoom} ${4 / camera.zoom}`}
              />
              <text
                x={dropHint.box.x + dropHint.box.w / 2} y={dropHint.box.y + dropHint.box.h / 2}
                fontSize={12 / camera.zoom} fontFamily="system-ui, sans-serif" fontWeight={600}
                textAnchor="middle" dominantBaseline="central" fill="var(--cyan)"
                stroke="var(--panel)" strokeWidth={3 / camera.zoom} paintOrder="stroke"
              >
                {dropHint.mode === "fill" ? "Fill with photo" : "Replace photo"}
              </text>
            </g>
          )}
          <SmartHintLayer zoom={camera.zoom} color={SMART_COLOR} />
          <HoverOutline zoom={camera.zoom} />
          <RotationDial zoom={camera.zoom} />
          {np && preview && tool === "line" && (
            <line
              x1={np.x0} y1={np.y0} x2={np.x1} y2={np.y1}
              stroke={SEL} strokeWidth={1 / camera.zoom}
              strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`}
              pointerEvents="none"
            />
          )}
          {np && preview && tool !== "pen" && tool !== "text" && tool !== "spiral" && tool !== "line" && (
            <rect
              x={np.x} y={np.y} width={Math.max(np.w, 1)} height={Math.max(np.h, 1)}
              fill={SEL_FILL} stroke={SEL} strokeWidth={1 / camera.zoom}
              strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`}
              pointerEvents="none"
            />
          )}
          {np && preview && tool === "spiral" && (() => {
            const cx = (preview.x0 + preview.x1) / 2;
            const cy = (preview.y0 + preview.y1) / 2;
            const maxR = Math.min(Math.abs(preview.x1 - preview.x0), Math.abs(preview.y1 - preview.y0)) / 2;
            if (maxR < 4) return null;
            const turns = spiralTurns;
            return (
              <polyline
                points={spiralPoints(cx, cy, maxR, turns).map((q) => `${q.x},${q.y}`).join(" ")}
                fill="none" stroke={SEL} strokeWidth={2 / camera.zoom}
                strokeLinecap="round" pointerEvents="none"
              />
            );
          })()}
          {penLive.length > 1 && (
            <polyline
              points={penLive.map((q) => `${q.x},${q.y}`).join(" ")}
              fill="none" stroke={SEL} strokeWidth={2 / camera.zoom}
              strokeLinecap="round" pointerEvents="none"
            />
          )}
          {/* NestClip targeting: live highlight over the hovered frame —
              cyan when the nest is valid, red with the reason when not */}
          {nestClipSrc && nestHoverId && !nestClipSrc.includes(nestHoverId) && (() => {
            const f = objects.find((o) => o.id === nestHoverId);
            if (!f) return null;
            const bad = !!nestManyError(objects, nestClipSrc, nestHoverId);
            const col = bad ? "#ff5470" : SEL;
            const fcx = f.x + f.w / 2, fcy = f.y + f.h / 2;
            return (
              <g
                pointerEvents="none"
                transform={f.rotation ? `rotate(${f.rotation} ${fcx} ${fcy})` : undefined}
              >
                <rect
                  x={f.x - 2 / camera.zoom} y={f.y - 2 / camera.zoom}
                  width={f.w + 4 / camera.zoom} height={f.h + 4 / camera.zoom}
                  fill={col} fillOpacity={0.08} stroke={col}
                  strokeWidth={2 / camera.zoom}
                  strokeDasharray={`${6 / camera.zoom} ${4 / camera.zoom}`}
                />
              </g>
            );
          })()}
          {/* Focus tool: Gimoo's pinned objects — violet ring + a small eye tag */}
          {aiFocusNow.map((fid) => {
            const f = objects.find((o) => o.id === fid);
            if (!f || f.hidden) return null;
            const z = camera.zoom;
            const fcx = f.x + f.w / 2, fcy = f.y + f.h / 2;
            const tag = 16 / z;
            return (
              <g key={`aif-${fid}`} pointerEvents="none" className="vl-ai-focus"
                transform={f.rotation ? `rotate(${f.rotation} ${fcx} ${fcy})` : undefined}>
                <rect
                  x={f.x - 4 / z} y={f.y - 4 / z} width={f.w + 8 / z} height={f.h + 8 / z}
                  rx={4 / z} fill="none" stroke={AI_FOCUS_COL} strokeWidth={2 / z}
                  strokeDasharray={`${8 / z} ${5 / z}`}
                />
                <g transform={`translate(${f.x - 4 / z} ${f.y - 4 / z - tag - 3 / z})`}>
                  <rect width={tag} height={tag} rx={tag / 2} fill={AI_FOCUS_COL} />
                  <ellipse cx={tag / 2} cy={tag / 2} rx={tag * 0.32} ry={tag * 0.2} fill="none" stroke="#fff" strokeWidth={1.4 / z} />
                  <circle cx={tag / 2} cy={tag / 2} r={tag * 0.1} fill="#fff" />
                </g>
              </g>
            );
          })}
        </g>
        {/* NestClip targeting: status hint (screen space, above the canvas) */}
        {nestClipSrc && (() => {
          const hov =
            nestHoverId && !nestClipSrc.includes(nestHoverId)
              ? objects.find((o) => o.id === nestHoverId)
              : undefined;
          const err = hov ? nestManyError(objects, nestClipSrc, hov.id) : null;
          const msg = !hov
            ? `NestClip${nestClipSrc.length > 1 ? ` (${nestClipSrc.length} objects)` : ""}: click a frame to clip into — Esc or click empty canvas to cancel`
            : err || `clip into ${hov.name || "frame"} — click to apply`;
          const col = hov && err ? "#ff5470" : SEL;
          return (
            <text
              x="50%" y="28" textAnchor="middle"
              fontFamily="'JetBrains Mono', monospace" fontSize="12"
              fill={col} pointerEvents="none"
            >
              {msg}
            </text>
          );
        })()}
        {zoomBox && (() => {
          const r = rectCache.current;
          if (!r) return null;
          const ox = r.left, oy = r.top;
          const x = Math.min(zoomBox.x0, zoomBox.x1) - ox;
          const y = Math.min(zoomBox.y0, zoomBox.y1) - oy;
          return (
            <rect
              x={x} y={y}
              width={Math.max(1, Math.abs(zoomBox.x1 - zoomBox.x0))}
              height={Math.max(1, Math.abs(zoomBox.y1 - zoomBox.y0))}
              fill={SEL_FILL} stroke={SEL} strokeWidth={1}
              strokeDasharray="5 4" pointerEvents="none"
            />
          );
        })()}
        {nodeMarquee && (() => {
          const r = rectCache.current;
          if (!r) return null;
          const x = Math.min(nodeMarquee.x0, nodeMarquee.x1) - r.left;
          const y = Math.min(nodeMarquee.y0, nodeMarquee.y1) - r.top;
          return (
            <rect
              x={x} y={y}
              width={Math.max(1, Math.abs(nodeMarquee.x1 - nodeMarquee.x0))}
              height={Math.max(1, Math.abs(nodeMarquee.y1 - nodeMarquee.y0))}
              fill={SEL_FILL_SOFT} stroke={SEL} strokeWidth={1}
              strokeDasharray="4 3" pointerEvents="none"
            />
          );
        })()}
        {/* MARQUEE-LAYER: object rubber-band box (screen px, same chrome). */}
        {objMarquee && (() => {
          const r = rectCache.current;
          if (!r) return null;
          const x = Math.min(objMarquee.x0, objMarquee.x1) - r.left;
          const y = Math.min(objMarquee.y0, objMarquee.y1) - r.top;
          // live preview: what the band touches is outlined before release
          const cam = camera;
          const m = marqueeWorldFromScreen(objMarquee.x0, objMarquee.y0, objMarquee.x1, objMarquee.y1, r.left, r.top, cam.x, cam.y, cam.zoom);
          const hits = screenDragDist(objMarquee.x0, objMarquee.y0, objMarquee.x1, objMarquee.y1) >= MARQUEE_MIN_PX
            ? expandToGroups(objects, pickInMarquee(objects, m)).slice(0, 300) : [];
          const byId = new Map(objects.map((o) => [o.id, o] as const));
          return (
            <>
              {hits.map((id) => {
                const o = byId.get(id);
                if (!o) return null;
                const sx = o.x * cam.zoom + cam.x, sy = o.y * cam.zoom + cam.y;
                const cx = sx + (o.w * cam.zoom) / 2, cy = sy + (o.h * cam.zoom) / 2;
                return (
                  <rect key={id} className="vl-marquee-hit" x={sx} y={sy} width={Math.max(1, o.w * cam.zoom)} height={Math.max(1, o.h * cam.zoom)}
                    transform={o.rotation ? `rotate(${o.rotation} ${cx} ${cy})` : undefined}
                    fill="none" stroke={SEL} strokeWidth={1.5} pointerEvents="none" />
                );
              })}
              <rect
                className="vl-marquee"
                x={x} y={y}
                width={Math.max(1, Math.abs(objMarquee.x1 - objMarquee.x0))}
                height={Math.max(1, Math.abs(objMarquee.y1 - objMarquee.y0))}
                fill={SEL_FILL_SOFT} stroke={SEL} strokeWidth={1}
                strokeDasharray="4 3" pointerEvents="none"
              />
            </>
          );
        })()}
      </svg>
      <input
        ref={imageFileRef}
        type="file"
        accept="image/*,.svg"
        hidden
        aria-label="Import image"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void onImageFile(f);
        }}
      />
      <ContextMenu menu={ctxMenu} onClose={() => setCtxMenu(null)} />
      <TouchActions editingText={!!(editing && liveEdit)} />
      <ZoomPill />
      <HistoryPill />
      <EffectsControl />
      <Rulers selBox={selBox} />
      <ReadoutPill />
      {editingText && editing && editSel && editSel.end > editSel.start && (() => {
        const o = editingText;
        // the bar shows the first selected letter's real style
        const cur = styleAt(o, editSel.start);
        const anchorY = liveLayout ? caretRect(o, editSel.start, liveLayout).y : o.y;
        const hex = /^#[0-9a-fA-F]{6}$/.test(cur.fill) ? cur.fill : "#000000";
        const setSize = (v: number) => {
          if (Number.isFinite(v) && v >= 4 && v <= 400 && v !== cur.fontSize) applyStyleToSel({ fontSize: Math.round(v) });
        };
        const styled = !!o.spans?.some((sp) => sp.start < editSel.end && sp.end > editSel.start);
        const step = Math.max(1, Math.round(cur.fontSize * 0.1));
        // keep the bar on screen: never left of the canvas or past its right
        // edge (it wraps onto two rows when narrow)
        const barLeft = Math.max(4, Math.min(camera.x + o.x * camera.zoom, getRect().width - 200));
        return (
          <div
            className="vl-span-bar"
            role="toolbar"
            aria-label="Style selected letters"
            style={{
              left: barLeft,
              top: Math.max(4, camera.y + anchorY * camera.zoom - 48),
              maxWidth: `calc(100% - ${barLeft + 4}px)`,
            }}
            onPointerDown={(e) => {
              // never reach the canvas, but let the inputs take focus
              e.stopPropagation();
              const t = e.target instanceof Element ? e.target.tagName : "";
              if (t !== "INPUT" && t !== "SELECT") e.preventDefault();
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <span className="vl-span-tag">{editSel.end - editSel.start === 1 ? "1 letter" : `${editSel.end - editSel.start} letters`}</span>
            <PrismColorInput
              aria-label="Letter color"
              title="Letter color"
              value={hex}
              onChange={(e) => applyStyleToSel({ fill: e.target.value })}
            />
            <FontPicker
              compact
              value={cur.fontFamily}
              onChange={(f) => applyStyleToSel({ fontFamily: f, fontWeight: nearestWeight(f, cur.fontWeight) })}
              onClose={() => editAreaRef.current?.focus()}
            />
            <PrismSelect
              aria-label="Letter weight"
              title="Letter weight"
              value={nearestWeight(cur.fontFamily, cur.fontWeight)}
              onChange={(e) => applyStyleToSel({ fontWeight: Number(e.target.value) })}
            >
              {fontWeights(cur.fontFamily).map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </PrismSelect>
            <div className="vl-span-size" role="group" aria-label="Letter size">
              <button type="button" title="Smaller" aria-label="Smaller" onClick={() => setSize(cur.fontSize - step)}>−</button>
              <input
                key={`${editSel.start}:${editSel.end}:${cur.fontSize}`}
                type="number"
                aria-label="Letter size"
                title="Letter size"
                min={4}
                max={400}
                defaultValue={Math.round(cur.fontSize)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => setSize(Number(e.target.value))}
              />
              <button type="button" title="Bigger" aria-label="Bigger" onClick={() => setSize(cur.fontSize + step)}>+</button>
            </div>
            {styled && (
              <button
                type="button"
                className="vl-span-reset"
                title="Remove letter styles (back to the text's style)"
                onClick={() => applyStyleToSel({ fill: undefined, fontSize: undefined, fontWeight: undefined, fontFamily: undefined })}
              >
                Reset
              </button>
            )}
          </div>
        );
      })()}
      {objects.length === 0 && !preview && penLive.length === 0 && (
        <div className="vl-canvas-empty">
          {spaceHeld || panning
            ? "PANNING — DRAG TO MOVE · SCROLL TO ZOOM"
            : "PICK A TOOL AND DRAG — R RECT · O ELLIPSE · L LINE · T TEXT · P PEN · B BEZIER · F FIT PAGE"}
        </div>
      )}
      {/* eyedropper loupe: drawn imperatively per pointer frame (no React state) */}
      <div ref={loupeRef} className="vl-loupe" style={{ display: "none" }} aria-hidden="true">
        <canvas ref={loupeCanvasRef} width={LOUPE_CELLS * LOUPE_CELL} height={LOUPE_CELLS * LOUPE_CELL} />
        <div className="vl-loupe-foot">
          <span ref={loupeChipRef} className="vl-loupe-chip" />
          <span ref={loupeHexRef}>—</span>
        </div>
      </div>
    </main>
  );
}
