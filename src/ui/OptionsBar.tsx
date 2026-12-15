import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useDoc, type AlignMode } from "../store/doc";
import FontPicker from "./FontPicker";
import { editablePathNodes, MAX_BLUR, pathNodeWorld } from "../canvas/types";
import { defaultLayoutBlueprint, normalizeLayoutBlueprint } from "../layout/blueprint";
import type { SmartSources } from "../canvas/smart";
import { copyText } from "./copyText";
import { useColorNames } from "./ColorField";
import { nearestName } from "../color/names";
import { sendCanvasCmd } from "./canvasCommands";
import { useViewport } from "./viewport";
import { applyBlur, applyShadow, blurRadiusForClick, clearBlur, clearShadow, shadowForClick } from "../canvas/effects";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter,
  Copy, Crosshair, RotateCw, Scaling, Trash2, type LucideIcon,
} from "lucide-react";
import { useCommitCounter } from "./PerfMeter";

function Num(props: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  onChange: (v: number) => void;
  undoable?: boolean;
  /** apply only on Enter/blur — for ops that push their own history step
   *  (node moves): live typing made "120" move to 1, 12, 120 = 4 undo steps */
  commitOnly?: boolean;
}) {
  // local draft: typing never touches the store; commit lands once
  const [txt, setTxt] = useState<string | null>(null);
  const armed = useRef(true);
  const initial = useRef<number | null>(null);
  // Escape blurs synchronously, before React re-renders: the blur still sees
  // the typed text, so it must know the edit was cancelled
  const cancelled = useRef(false);
  const done = (raw: string) => {
    setTxt(null);
    armed.current = true;
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (raw.trim() === "") return;
    const v = Number(raw);
    if (Number.isNaN(v)) return;
    const lo = props.min ?? -Infinity;
    const hi = props.max ?? Infinity;
    const c = Math.min(hi, Math.max(lo, v));
    if (c === props.value) return;
    if (props.undoable) {
      const st = useDoc.getState();
      if (!st.gestureActive && st.selection.length > 0) st.checkpoint();
    }
    props.onChange(c);
  };
  return (
    <label className="vl-opt">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        placeholder={props.placeholder}
        value={txt ?? (Number.isNaN(props.value) ? "" : String(props.value))}
        onFocus={() => {
          armed.current = true;
          initial.current = props.value;
        }}
        onChange={(e) => {
          // WIDTH slider-style scrubbing stays live but checkpoints once
          if (props.undoable && armed.current) {
            const st = useDoc.getState();
            if (!st.gestureActive && st.selection.length > 0) st.checkpoint();
            armed.current = false;
          }
          setTxt(e.target.value);
          if (props.commitOnly) return;
          const v = Number(e.target.value);
          if (e.target.value.trim() === "" || Number.isNaN(v)) return;
          const lo = props.min ?? -Infinity;
          const hi = props.max ?? Infinity;
          props.onChange(Math.min(hi, Math.max(lo, v)));
        }}
        onBlur={(e) => done(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            // revert live-applied scrub back to the focus-time value
            // a mixed field opened as NaN: nothing single to restore (and
            // NaN !== NaN would write NaN to every selected object)
            if (initial.current != null && !Number.isNaN(initial.current) && initial.current !== props.value) {
              props.onChange(initial.current);
            }
            setTxt(null);
            armed.current = true;
            cancelled.current = true;
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}

function Act(props: { label: string; title: string; onClick: () => void; disabled?: boolean; on?: boolean; icon?: LucideIcon; showLabel?: boolean }) {
  const Icon = props.icon;
  return (
    <button
      className={`vl-act${props.on ? " on" : ""}${Icon ? " icon" : ""}`}
      title={props.title}
      aria-label={Icon && !props.showLabel ? props.title : undefined}
      onClick={props.onClick}
      disabled={props.disabled}
    >
      {Icon ? <Icon size={15} aria-hidden="true" /> : null}
      {!Icon || props.showLabel ? props.label : null}
    </button>
  );
}

// Chromium's native EyeDropper: samples any pixel on screen (needs a click)
interface NativeEyeDropper { open: () => Promise<{ sRGBHex: string }> }
const NativeEyeDropperCtor = (globalThis as { EyeDropper?: new () => NativeEyeDropper }).EyeDropper;
const screenPickSupported = typeof NativeEyeDropperCtor === "function";

/** "#rrggbb" or "rgb(a)(r, g, b…)" (some builds return the latter) → hex. */
function cssToHex(v: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
  if (!m) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
}

async function screenPick() {
  if (!NativeEyeDropperCtor) return;
  try {
    const res = await new NativeEyeDropperCtor().open();
    const hex = cssToHex(res.sRGBHex);
    if (hex) useDoc.getState().pickColor(hex);
  } catch {
    // Esc / dismissed: nothing picked, nothing to report
  }
}

const HINTS: Partial<Record<string, string>> = {
  move: "Drag to move (snaps; Ctrl/⌘ moves freely) · Shift locks the axis · Alt-drag duplicates · Corners keep proportions (Shift frees) · Alt-click picks beneath",
  zoom: "Click to zoom in · Alt-click zooms out · Drag a box to zoom there",
  image: "Click the canvas to place an image",
  break: "Click a shape to make its points editable",
  node: "Arrows nudge · Ctrl constrains · Double-click a segment to add · Drag a box to select · Tab cycles · Ctrl+A all · Del keeps the shape",
  eraser: "Drag across strokes to split them · Shapes are deleted whole",
};
// the same hints for fingers: no keys, no modifiers, no right button
const HINTS_TOUCH: Partial<Record<string, string>> = {
  move: "Tap to select · Drag to move (it snaps) · Corners keep proportions · Long-press for more · Two fingers zoom",
  zoom: "Tap to zoom in · Use the − button to zoom out",
  image: "Tap the canvas to place an image",
  break: "Tap a shape to make its points editable",
  node: "Tap a node · Drag to move it · Double-tap a segment to add a node",
  eraser: "Drag across strokes to split them · Shapes are deleted whole",
  bezier: "Tap to add points · Drag to curve · Finish or Close when done",
  pen: "Draw with one finger",
};

export default function OptionsBar() {
  const tool = useDoc((s) => s.tool);
  const coarse = useViewport().coarse;
  useCommitCounter("Options bar");
  const hint = (t: string) => (coarse ? HINTS_TOUCH[t] : HINTS[t]) ?? "";
  const selCount = useDoc((s) => s.selection.length);
  const rotateMode = useDoc((s) => s.rotateMode);
  const strokeWidth = useDoc((s) => s.strokeWidth);
  const setStrokeWidth = useDoc((s) => s.setStrokeWidth);
  const opts = useDoc((s) => s.toolOpts);
  const setToolOpt = useDoc((s) => s.setToolOpt);
  const textFont = useDoc((s) => s.textFont);
  const setTextFont = useDoc((s) => s.setTextFont);
  const nodeHandlesAll = useDoc((s) => s.nodeHandlesAll);
  const nodeSnap = useDoc((s) => s.nodeSnap);
  const colorTarget = useDoc((s) => s.colorTarget);
  const eyeSize = useDoc((s) => s.eyeSize);
  const eyeLast = useDoc((s) => s.eyeLast);
  const [copied, setCopied] = useState(false);
  const colorNames = useColorNames();
  const eyeNear = eyeLast && colorNames ? nearestName(colorNames, eyeLast) : null;
  const eyeName = eyeNear ? (eyeNear.exact ? eyeNear.name : `≈ ${eyeNear.name}`) : "";
  const smartSources = useDoc((s) => s.smartSources);
  const setSmartSources = useDoc((s) => s.setSmartSources);
  const storedLayoutBlueprint = useDoc((s) => s.layoutBlueprint);
  const setLayoutBlueprint = useDoc((s) => s.setLayoutBlueprint);
  const page = useDoc((s) => s.page);
  const layoutBlueprint = normalizeLayoutBlueprint(storedLayoutBlueprint, page);
  // live position of the first selected node (world coords) for the readout
  // rotation-aware: rotated paths report the true world point, not o.x+n.x
  const nodePos = useDoc(
    useShallow((s) => {
      const info = s.nodeSelInfo;
      if (!info || info.idx.length === 0) return null;
      const o = s.objects.find((x) => x.id === info.objId);
      if (!o || o.kind !== "path") return null;
      const ns = editablePathNodes(o);
      const n = ns[info.idx[0]];
      if (!n) return null;
      const w = pathNodeWorld(o, n);
      return {
        x: Math.round(w.x * 10) / 10,
        y: Math.round(w.y * 10) / 10,
        count: info.idx.length,
      };
    })
  );
  // hooks before any early return: hook order must be stable per render
  const widthObjs = useDoc(
    useShallow((s) =>
      s.objects.filter((o) => s.selection.includes(o.id) && !o.locked && !o.hidden && o.kind !== "image")
    )
  );
  // Effects tools (Blur/Shadow): the editable selection their fields act on
  const effectObjs = useDoc(
    useShallow((s) =>
      s.objects.filter((o) => s.selection.includes(o.id) && !o.locked && !o.hidden && !o.guide)
    )
  );

  // arrange actions own their history (exactly one step, only when changed)
  const align = (m: AlignMode) => () => useDoc.getState().alignSelection(m);
  const distr = (axis: "x" | "y") => () => useDoc.getState().distributeSelection(axis);
  // node ops travel to the viewport (which owns the node selection) by event,
  // the same bridge the IMAGE import button uses
  const nodeOp = (op: string) =>
    window.dispatchEvent(new CustomEvent("vl:node-op", { detail: op }));
  // payload variant for ops that carry values (e.g. the X/Y node fields):
  // unedited axes travel as null so the viewport keeps the live value —
  // filling them here from a possibly stale readout would lose precision
  // and break rotated paths (readout is world, node math is local).
  const nodeOpData = (op: string, x: number | null, y: number | null) => {
    const st = useDoc.getState();
    const info = st.nodeSelInfo;
    if (!info || info.idx.length === 0) return;
    window.dispatchEvent(
      new CustomEvent("vl:node-op", {
        detail: { op, x, y },
      })
    );
  };

  // selection action mode absorbs the old BOOL/GROUP/ALIGN rail slots
  if (selCount >= 2 && (tool === "move" || tool === "smart")) {
    return (
      <div className="vl-opts" aria-label="Arrange actions">
        <span className="vl-opts-tag">{selCount} selected</span>
        <Act label="L" icon={AlignStartVertical} title="Align left" onClick={align("left")} />
        <Act label="CX" icon={AlignCenterVertical} title="Center horizontally" onClick={align("centerX")} />
        <Act label="R" icon={AlignEndVertical} title="Align right" onClick={align("right")} />
        <span className="vl-opts-sep" />
        <Act label="T" icon={AlignStartHorizontal} title="Align top" onClick={align("top")} />
        <Act label="CY" icon={AlignCenterHorizontal} title="Center vertically" onClick={align("centerY")} />
        <Act label="B" icon={AlignEndHorizontal} title="Align bottom" onClick={align("bottom")} />
        <span className="vl-opts-sep" />
        <Act label="DH" icon={AlignHorizontalDistributeCenter} title="Distribute horizontally (3+)" onClick={distr("x")} disabled={selCount < 3} />
        <Act label="DV" icon={AlignVerticalDistributeCenter} title="Distribute vertically (3+)" onClick={distr("y")} disabled={selCount < 3} />
        <Act label="Centre" icon={Crosshair} title="Push to centre of the page (P)" onClick={() => useDoc.getState().centerSelectionOnPage()} />
        <span className="vl-opts-sep" />
        <Act
          label="Scale"
          icon={Scaling}
          showLabel
          title="Show scale handles"
          on={!rotateMode}
          onClick={() => useDoc.getState().setRotateMode(false)}
        />
        <Act
          label="Rotate"
          icon={RotateCw}
          showLabel
          title="Show rotate handles (Esc exits)"
          on={rotateMode}
          onClick={() => useDoc.getState().setRotateMode(true)}
        />
        <span className="vl-opts-sep" />
        <Act label="Duplicate" icon={Copy} title="Duplicate (Ctrl+D)" onClick={() => useDoc.getState().duplicateSelection()} />
        <Act label="Delete" icon={Trash2} title="Delete (Del)" onClick={() => useDoc.getState().deleteSelection()} />
      </div>
    );
  }

  const widthUniform =
    widthObjs.length === 0 ||
    widthObjs.every((o) => o.strokeWidth === widthObjs[0].strokeWidth);
  // uniform selection value, mixed shows "—", empty shows the default
  const widthShown =
    widthObjs.length === 0
      ? strokeWidth
      : widthUniform
        ? widthObjs[0].strokeWidth
        : NaN;

  const width = (
    <Num key="w" label="Width" value={widthShown} min={0} max={64} step={0.5}
      placeholder={Number.isNaN(widthShown) ? "—" : undefined}
      undoable onChange={setStrokeWidth} />
  );

  let controls: React.ReactNode = null;
  switch (tool) {
    case "rect":
      controls = (
        <>
          <Num label="RX" value={opts.rectRx} min={0} max={500} onChange={(v) => setToolOpt("rectRx", v)} />
          {width}
        </>
      );
      break;
    case "ellipse":
    case "line":
    case "pen":
      controls = width;
      break;
    case "bezier":
      // the live path is finished by Enter / double-click / right-click on a
      // keyboard; these buttons are the touch path (and plain convenience)
      controls = (
        <>
          {width}
          <span className="vl-opts-sep" />
          <Act label="Finish" title="Finish the path open (Enter)" onClick={() => sendCanvasCmd("finishPath")} />
          <Act label="Close" title="Close the path (tap the first point also closes it)" onClick={() => sendCanvasCmd("closePath")} />
          <Act label="Cancel" title="Drop the path being drawn (Esc)" onClick={() => sendCanvasCmd("cancelPath")} />
          {coarse && <span className="vl-opts-hint">{hint("bezier")}</span>}
        </>
      );
      break;
    case "zoom":
      controls = (
        <>
          <span className="vl-opts-hint">{hint("zoom")}</span>
          <span className="vl-opts-sep" />
          <Act label="In" title="Zoom in" onClick={() => sendCanvasCmd("zoomIn")} />
          <Act label="Out" title="Zoom out (Alt-click)" onClick={() => sendCanvasCmd("zoomOut")} />
          <Act label="Fit" title="Fit the page (F)" onClick={() => sendCanvasCmd("fitPage")} />
        </>
      );
      break;
    case "eraser":
      controls = (
        <Num label="Size" value={opts.eraserSize} min={4} max={200} onChange={(v) => setToolOpt("eraserSize", v)} />
      );
      break;
    case "polygon":
      controls = (
        <>
          <Num label="Sides" value={opts.polySides} min={3} max={24} onChange={(v) => setToolOpt("polySides", Math.round(v))} />
          {width}
        </>
      );
      break;
    case "star":
      controls = (
        <>
          <Num label="Points" value={opts.starPoints} min={3} max={24} onChange={(v) => setToolOpt("starPoints", Math.round(v))} />
          {width}
        </>
      );
      break;
    case "spiral":
      controls = (
        <Num label="Turns" value={opts.spiralTurns} min={1} max={12} step={0.5} onChange={(v) => setToolOpt("spiralTurns", v)} />
      );
      break;
    case "text":
      controls = (
        <>
          <div className="vl-opt">
            <span>Font</span>
            <FontPicker compact value={textFont} onChange={setTextFont} label="Font for new text" />
          </div>
          <Num label="Size" value={opts.textSize} min={4} max={400} onChange={(v) => setToolOpt("textSize", v)} />
        </>
      );
      break;
    case "image":
      controls = (
        <>
          <span className="vl-opts-hint">{HINTS.image}</span>
          <button
            className="vl-act"
            title="Choose an image file (PNG/JPG, 12 MB max)"
            onClick={() => window.dispatchEvent(new CustomEvent("vl:import-image"))}
          >
            Import…
          </button>
        </>
      );
      break;
    case "layout":
      controls = (
        <>
          <span className="vl-opts-hint">Page-centred columns and baseline guides</span>
          <Num label="Cols" value={layoutBlueprint.columns} min={1} max={12}
            onChange={(v) => setLayoutBlueprint({ columns: Math.round(v) })} />
          <Num label="Margin" value={layoutBlueprint.margin} min={0}
            max={Math.round(Math.min(page.w, page.h) * 0.4)}
            onChange={(v) => setLayoutBlueprint({ margin: Math.round(v) })} />
          <Num label="Gutter" value={layoutBlueprint.gutter} min={0}
            max={Math.round(Math.max(0, page.w - layoutBlueprint.margin * 2) / (layoutBlueprint.columns * 2))}
            onChange={(v) => setLayoutBlueprint({ gutter: Math.round(v) })} />
          <Num label="Base" value={layoutBlueprint.baseline} min={0} max={256}
            onChange={(v) => setLayoutBlueprint({ baseline: Math.round(v) })} />
          <Act label={layoutBlueprint.visible ? "GUIDES ON" : "GUIDES OFF"}
            title="Show or hide layout guides" on={layoutBlueprint.visible}
            onClick={() => setLayoutBlueprint({ visible: !layoutBlueprint.visible })} />
          <Act label="Reset" title="Reset the blueprint for this page"
            onClick={() => setLayoutBlueprint(defaultLayoutBlueprint(page))} />
        </>
      );
      break;
    case "focus":
      controls = (
        <span className="vl-opts-hint">
          Click an object to focus Gimoo on it · Shift adds more · Ctrl picks nested content · empty canvas clears
        </span>
      );
      break;
    case "eye": {
      const other = colorTarget === "fill" ? "Stroke" : "Fill";
      controls = (
        <>
          <span className="vl-opts-hint">
            Click picks the colour you see · Shift paints {other} · Alt copies the whole style
          </span>
          <span className="vl-opts-sep" />
          <Act label="Fill" title="Picks paint the fill (X swaps)" on={colorTarget === "fill"}
            onClick={() => useDoc.getState().setColorTarget("fill")} />
          <Act label="Stroke" title="Picks paint the stroke / text outline (X swaps)" on={colorTarget === "stroke"}
            onClick={() => useDoc.getState().setColorTarget("stroke")} />
          <span className="vl-opts-sep" />
          {([1, 3, 5] as const).map((n) => (
            <Act key={n} label={n === 1 ? "1 px" : `${n}×${n}`}
              title={n === 1 ? "Exact pixel" : `Average a ${n}×${n} block (smooths photos and edges)`}
              on={eyeSize === n} onClick={() => useDoc.getState().setEyeSize(n)} />
          ))}
          {screenPickSupported && (
            <>
              <span className="vl-opts-sep" />
              <Act label="Screen…" title="Pick from anywhere on screen, even outside the canvas"
                onClick={() => void screenPick()} />
            </>
          )}
          {eyeLast && (
            <>
              <span className="vl-opts-sep" />
              <button className="vl-act vl-eye-last" title={`Last pick${eyeName ? `: ${eyeName}` : ""} — click to copy the hex`}
                onClick={() => void copyText(eyeLast).then((ok) => setCopied(ok))}
                onMouseLeave={() => setCopied(false)}>
                <span className="vl-loupe-chip" style={{ background: eyeLast }} />
                {copied ? "Copied" : eyeLast.toUpperCase()}
              </button>
            </>
          )}
        </>
      );
      break;
    }
    case "smart": {
      const chips: { k: keyof SmartSources; label: string; title: string }[] = [
        { k: "objects", label: "Objects", title: "Snap to other objects' edges and centres" },
        { k: "page", label: "Page", title: "Snap to the page edges and centre" },
        { k: "grid", label: "Grid", title: "Snap to layout columns, margin and baselines (when guides are on)" },
        { k: "spacing", label: "Spacing", title: "Snap to equal gaps between neighbours" },
      ];
      controls = (
        <>
          <span className="vl-opts-hint">Drag to move with smart guides · Alt drags free · Shift uses the 8px grid</span>
          <span className="vl-opts-sep" />
          {chips.map((c) => (
            <Act key={c.k} label={c.label} title={c.title} on={smartSources[c.k]}
              onClick={() => setSmartSources({ [c.k]: !smartSources[c.k] })} />
          ))}
        </>
      );
      break;
    }
    case "node":
      controls = (
        <>
          <span className="vl-opts-hint">{hint("node")}</span>
          <span className="vl-opts-sep" />
          <Act label="Delete" title="Delete the selected nodes, keeping the shape (Del)" onClick={() => sendCanvasCmd("deleteNodes")} />
          <Act label="All" title="Select every node of the path (Ctrl+A)" onClick={() => sendCanvasCmd("selectAllNodes")} />
          <span className="vl-opts-sep" />
          <Act label="Cusp" title="Corner node — retracts the handles (! toggles)" onClick={() => nodeOp("cusp")} />
          <Act label="Smooth" title="Smooth node — collinear handles" onClick={() => nodeOp("smooth")} />
          <Act label="Symmetric" title="Symmetrical node — equal-length handles" onClick={() => nodeOp("sym")} />
          <span className="vl-opts-sep" />
          <Act label="Insert" title="Insert nodes at the midpoints of selected segments (Insert)" onClick={() => nodeOp("insert")} />
          <Act label="Duplicate" title="Duplicate selected nodes (Shift+D)" onClick={() => nodeOp("dup")} />
          <Act label="Join" title="Join two selected nodes (Shift+J)" onClick={() => nodeOp("join")} />
          <span className="vl-opts-sep" />
          <Act label="⇔" title="Align selected nodes horizontally" onClick={() => nodeOp("alignH")} />
          <Act label="⇕" title="Align selected nodes vertically" onClick={() => nodeOp("alignV")} />
          <Act label="Reverse" title="Reverse the path direction" onClick={() => nodeOp("reverse")} />
          {nodePos && (
            <>
              <span className="vl-opts-sep" />
              <Num
                key="nx"
                label="X"
                value={nodePos.x}
                step={1}
                onChange={(v) => nodeOpData("moveNodeTo", v, null)}
                commitOnly
              />
              <Num
                key="ny"
                label="Y"
                value={nodePos.y}
                step={1}
                onChange={(v) => nodeOpData("moveNodeTo", null, v)}
                commitOnly
              />
            </>
          )}
          <span className="vl-opts-sep" />
          <Act
            label={nodeSnap ? "SNAP: ON" : "SNAP: OFF"}
            title="Magnetic snapping for node drags (8px grid + every other node's nodes)"
            on={nodeSnap}
            onClick={() => useDoc.getState().setNodeSnap(!nodeSnap)}
          />
          <span className="vl-opts-sep" />
          <Act
            label={nodeHandlesAll ? "HANDLES: ALL" : "HANDLES: SEL"}
            title="Show bezier handles for every node, or only for selected/hovered nodes"
            on={nodeHandlesAll}
            onClick={() => useDoc.getState().setNodeHandlesAll(!nodeHandlesAll)}
          />
        </>
      );
      break;
    case "blur": {
      // uniform selection value, mixed shows "—" (the Width pattern above);
      // with no selection the field sets the radius the next click applies
      const radii = effectObjs.map((o) => o.blur ?? 0);
      const uniform = radii.length === 0 || radii.every((v) => v === radii[0]);
      const shown = effectObjs.length ? (uniform ? radii[0] : NaN) : blurRadiusForClick(opts);
      controls = (
        <>
          <span className="vl-opts-hint">
            {effectObjs.length
              ? "Radius applies to the selection · 0 removes the blur"
              : "Click an object to blur it · this radius applies to the next click"}
          </span>
          <span className="vl-opts-sep" />
          <Num
            label="Radius" value={shown} min={0} max={MAX_BLUR} step={1}
            placeholder={Number.isNaN(shown) ? "—" : undefined}
            undoable
            onChange={(v) =>
              effectObjs.length
                ? applyBlur(effectObjs.map((o) => o.id), v, false)
                : setToolOpt("blurRadius", v)
            }
          />
          <span className="vl-opts-sep" />
          <Act
            label="Off" title="Remove blur from the selection (radius 0 does the same)"
            disabled={!effectObjs.some((o) => o.blur)}
            onClick={() => clearBlur(effectObjs.map((o) => o.id))}
          />
        </>
      );
      break;
    }
    case "shadow": {
      // base = the first selected shadow, else the click defaults from toolOpts
      const baseSh = effectObjs.find((o) => o.shadow)?.shadow ?? shadowForClick(opts);
      const setSh = (patch: Partial<typeof baseSh>) => {
        const next = { ...baseSh, ...patch };
        if (effectObjs.length) {
          applyShadow(effectObjs.map((o) => o.id), next, false);
          return;
        }
        if (patch.dx !== undefined) setToolOpt("shadowDx", patch.dx);
        if (patch.dy !== undefined) setToolOpt("shadowDy", patch.dy);
        if (patch.blur !== undefined) setToolOpt("shadowBlur", patch.blur);
        if (patch.opacity !== undefined) setToolOpt("shadowOpacity", Math.round(patch.opacity * 100));
      };
      controls = (
        <>
          <span className="vl-opts-hint">
            {effectObjs.length
              ? "Applies to the selection · colour lives in Design ▸ Paint ▸ Shadow"
              : "Click an object to shadow it · these values apply to the next click"}
          </span>
          <span className="vl-opts-sep" />
          <Num label="X" value={baseSh.dx} min={-32} max={32} step={1} undoable onChange={(v) => setSh({ dx: v })} />
          <Num label="Y" value={baseSh.dy} min={-32} max={32} step={1} undoable onChange={(v) => setSh({ dy: v })} />
          <Num label="Blur" value={baseSh.blur} min={0} max={32} step={1} undoable onChange={(v) => setSh({ blur: v })} />
          <Num label="Opacity" value={Math.round((baseSh.opacity ?? 0.45) * 100)} min={0} max={100} step={1} undoable onChange={(v) => setSh({ opacity: v / 100 })} />
          <span className="vl-opts-sep" />
          <Act
            label="Off" title="Remove the shadow from the selection"
            disabled={!effectObjs.some((o) => o.shadow)}
            onClick={() => clearShadow(effectObjs.map((o) => o.id))}
          />
        </>
      );
      break;
    }
    default: {
      // move tool with a selection: handle mode is an explicit, visible
      // choice — never a hidden click-toggle
      const modeBtns =
        tool === "move" && selCount > 0 ? (
          <>
            <span className="vl-opts-sep" />
            <Act
              label="Scale" icon={Scaling} showLabel
              title="Scale handles"
              on={!rotateMode}
              onClick={() => useDoc.getState().setRotateMode(false)}
            />
            <Act
              label="Rotate" icon={RotateCw} showLabel
              title="Rotate handles (Esc exits)"
              on={rotateMode}
              onClick={() => useDoc.getState().setRotateMode(true)}
            />
          </>
        ) : null;
      controls = (
        <>
          <span className="vl-opts-hint">{hint(tool)}</span>
          {modeBtns}
        </>
      );
      break;
    }
  }

  return (
    <div className="vl-opts" aria-label="Tool options">
      <span className="vl-opts-tag">{tool.charAt(0).toUpperCase() + tool.slice(1)}</span>
      {controls}
    </div>
  );
}
