import { useRef } from "react";
import { Pipette } from "lucide-react";
import { useDoc } from "../store/doc";
import { pageBorder, pageFill } from "../canvas/pagePaint";
import { isClosedPath } from "../canvas/types";
import ColorField, { useColorNames } from "./ColorField";
import { nearestName, type ColorName } from "../color/names";
import { useShallow } from "zustand/react/shallow";
import { useCommitCounter } from "./PerfMeter";
import PrismColorInput from "./PrismColor";
import { rangeFill } from "./rangeFill";

/** "Sage · #9caf88" (or "≈ Sage · #9db089"): swatches read as colours, not codes. */
function colorLabel(list: ColorName[] | null, hex: string): string {
  const n = list ? nearestName(list, hex) : null;
  return n ? `${n.exact ? n.name : `≈ ${n.name}`} · ${hex}` : hex;
}

const SWATCHES = [
  "#0a0a0a", "#1e2024", "#5c5f66", "#9a9da3", "#f4f4f4",
  "#00f0ff", "#7c3aed", "#ff4d4d", "#22c55e", "#eab308",
];

/** Canonical compare: case + 3-digit insensitive. */
export const normHex = (v: string) =>
  String(v ?? "")
    .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3")
    .toLowerCase();

export default function ColorBar() {
  const names = useColorNames();
  const target = useDoc((s) => s.colorTarget);
  const setTarget = useDoc((s) => s.setColorTarget);
  const fill = useDoc((s) => s.fill);
  const stroke = useDoc((s) => s.stroke);
  const applyColor = useDoc((s) => s.applyColor);
  const opacity = useDoc((s) => s.opacity);
  const setOpacity = useDoc((s) => s.setOpacity);
  // the selected objects only (not the whole document): drags elsewhere never re-render the bar
  const sel = useDoc(useShallow((s) => s.objects.filter((o) => s.selection.includes(o.id))));
  const selection = useDoc((s) => s.selection);
  useCommitCounter("Colour bar");
  const recents = useDoc((s) => s.recents);
  const jimooPalette = useDoc((s) => s.jimooPalette);
  const tool = useDoc((s) => s.tool);
  const setTool = useDoc((s) => s.setTool);
  // the page itself selected: the bar shows and paints its background/border
  const pagePicked = useDoc((s) => s.pageSelected && s.selection.length === 0);
  const pageBg = useDoc((s) => pageFill(s.page));
  const pageStroke = useDoc((s) => pageBorder(s.page)?.color ?? "none");


  const editableSel = sel.filter((o) => !o.locked && !o.hidden && o.kind !== "image");
  const allLines = sel.length > 0 && sel.every((o) => o.kind === "line");
  const allOpenPath =
    sel.length > 0 &&
    sel.every((o) => o.kind === "path" && !isClosedPath(o.d));
  const clearOutline = useDoc((s) => s.clearOutline);

  // Dead channels reroute to a visible one: open paths have no fill. Text
  // strokes are alive — they paint the glyph outline (store handles it).
  const effTarget =
    (allOpenPath || allLines) && target === "fill"
      ? "stroke"
      : target;

  // selection-aware active color ("—" when mixed)
  let active: string;
  let mixed = false;
  // a gradient shows as its first stop, but picking that same solid colour
  // must still replace it: the same-colour no-op guards skip gradients
  const gradientSel = sel.some((o) => typeof (effTarget === "fill" ? o.fill : o.stroke) !== "string");
  if (pagePicked) {
    active = effTarget === "fill" ? pageBg : pageStroke;
  } else if (sel.length === 0) {
    active = effTarget === "fill" ? fill : stroke;
  } else {
    // gradients display as their first stop in the solid-only strip
    const vals = sel.map((o) => {
      const v = effTarget === "fill" ? o.fill : o.stroke;
      return typeof v === "string" ? v : (v.stops[0]?.color ?? "");
    });
    mixed = vals.some((v) => normHex(v) !== normHex(vals[0]));
    active = mixed ? "" : vals[0];
  }

  const selOpacity =
    sel.length === 0
      ? opacity
      : sel.every((o) => o.opacity === sel[0].opacity)
        ? sel[0].opacity
        : -1;
  const opAvg =
    sel.length === 0
      ? opacity
      : Math.round(sel.reduce((a, o) => a + o.opacity, 0) / sel.length);
  const selKey = selection.join(",");

  const checkpointIfSel = (includeImages = false) => {
    const st = useDoc.getState();
    // mid-gesture paints join the gesture's undo step instead of interleaving
    if (st.gestureActive) return;
    // Paint excludes images; opacity can edit their shared alpha field.
    const editable = st.objects.filter(
      (o) => st.selection.includes(o.id) && !o.locked && !o.hidden && (includeImages || o.kind !== "image")
    );
    if (st.selection.length > 0 && editable.length === 0) return;
    // a page paint is an undo step too (one per pick, like objects)
    if (st.selection.length > 0 || st.pageSelected) st.checkpoint();
  };
  // arm-then-fire: exactly one history step per picker/slider gesture
  const armRef = useRef({ color: true, op: true });
  const fireOnce = (which: "color" | "op") => {
    if (armRef.current[which]) {
      armRef.current[which] = false;
      checkpointIfSel(which === "op");
    }
  };
  const paint = (hex: string) => {
    // no-op paints write no history; non-editable selections paint nothing
    if (sel.length > 0 && editableSel.length === 0) return;
    // a page background is always a colour
    if (pagePicked && effTarget === "fill" && hex === "transparent") return;
    if (!mixed && !gradientSel && normHex(hex) === normHex(active)) return;
    if (effTarget !== target) setTarget(effTarget);
    checkpointIfSel();
    applyColor(hex);
  };
  const noOutline = () => {
    if (pagePicked && pageStroke === "none") return;
    if (
      sel.length > 0 &&
      sel.every(
        (o) => o.stroke === "none" && o.strokeWidth === 0 &&
          !(o.kind === "text" && o.outlineOn === true)
      )
    )
      return;
    if (sel.length > 0 && editableSel.length === 0) return;
    checkpointIfSel();
    clearOutline();
  };

  const isHex6 = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
  const pickerValue = isHex6(active)
    ? active
    : isHex6(effTarget === "fill" ? fill : stroke)
      ? effTarget === "fill" ? fill : stroke
      : "#111214";

  return (
    <div className="vl-colorbar" aria-label="Color bar">
      <div className="vl-seg">
        <button
          className={effTarget === "fill" ? "active" : ""}
          onClick={() => setTarget("fill")}
          disabled={allLines || allOpenPath}
          title={allLines || allOpenPath ? "Strokes only — fill reroutes" : "Paint fill (X swaps)"}
        >
          Fill
        </button>
        <button
          className={effTarget === "stroke" ? "active" : ""}
          onClick={() => setTarget("stroke")}
          title="Paint stroke — on text this colors the outline (X swaps)"
        >
          Stroke
        </button>
      </div>

      <div className="vl-swatches">
        {SWATCHES.map((c) => (
          <button
            key={c}
            className={`vl-swatch${!mixed && normHex(active) === c ? " active" : ""}`}
            style={{ background: c }}
            onClick={() => paint(c)}
            aria-label={colorLabel(names, c)}
            title={colorLabel(names, c)}
          />
        ))}
        <button
          className={`vl-swatch transparent${!mixed && active === "transparent" ? " active" : ""}`}
          onClick={() => paint("transparent")}
          aria-label="transparent"
          title="Transparent"
        />
        <button
          className={`vl-swatch no-outline${!mixed && active === "none" ? " active" : ""}`}
          onClick={noOutline}
          aria-label="no outline"
          title="No outline (stroke none)"
        />
      </div>

      <span className="vl-cb-sep" aria-hidden="true" />
      {/* key on the COMPONENT: keyed inner input kept HexInput's txt state,
          so a half-typed hex survived a selection change and painted it */}
      <ColorField
        key={pagePicked ? "page" : selKey}
        className="vl-hex"
        value={mixed ? "" : active}
        placeholder={mixed ? "— mixed" : "#hex or name"}
        ariaLabel={effTarget === "fill" ? "Fill colour: hex or name" : "Stroke colour: hex or name"}
        onCommit={(v) => {
          // same value → dead undo; paint() already guards this, HexInput does not
          if (!mixed && !gradientSel && normHex(v) === normHex(active)) return;
          if (effTarget !== target) setTarget(effTarget);
          checkpointIfSel();
          applyColor(v);
        }}
        onNone={effTarget === "stroke" ? noOutline : undefined}
        onTransparent={() => paint("transparent")}
      />
      <PrismColorInput
        className="vl-cb-picker"
        title="Pick any colour"
        value={pickerValue}
        onFocus={() => {
          armRef.current.color = true;
        }}
        onBlur={() => {
          armRef.current.color = true;
        }}
        onPointerUp={() => {
          armRef.current.color = true;
        }}
        onChange={(e) => {
          if (effTarget !== target) setTarget(effTarget);
          fireOnce("color");
          applyColor(e.target.value);
        }}
        aria-label="Custom color"
      />

      <span className="vl-cb-sep" aria-hidden="true" />
      <div
        className="vl-opacity"
        title={sel.length === 0 ? "Default opacity for new objects" : "Opacity of selection"}
      >
        <span>Opacity <b>{selOpacity === -1 ? "—" : `${selOpacity}%`}</b></span>
        <input
          type="range" min={0} max={100}
          value={selOpacity === -1 ? opAvg : selOpacity}
          style={rangeFill(selOpacity === -1 ? opAvg : selOpacity, 0, 100)}
          onPointerDown={() => {
            armRef.current.op = true;
          }}
          onFocus={() => {
            armRef.current.op = true;
          }}
          onBlur={() => {
            armRef.current.op = true;
          }}
          onPointerUp={() => {
            armRef.current.op = true;
          }}
          onChange={(e) => {
            fireOnce("op");
            setOpacity(Number(e.target.value));
          }}
        />
      </div>

      {recents.filter((c) => c !== "none" && c !== "transparent").length > 0 && (
        <>
          <span className="vl-cb-sep" aria-hidden="true" />
          <span className="vl-cb-label">Recent</span>
          <div className="vl-swatches">
            {recents.filter((c) => c !== "none" && c !== "transparent").map((c) => (
              <button
                key={c}
                className={`vl-swatch${!mixed && normHex(active) === normHex(c) ? " active" : ""}`}
                style={{ background: c }}
                onClick={() => paint(c)}
                aria-label={`Recent: ${colorLabel(names, c)}`}
                title={colorLabel(names, c)}
              />
            ))}
          </div>
        </>
      )}

      {jimooPalette.length > 0 && (
        <>
          <span className="vl-cb-sep" aria-hidden="true" />
          <span className="vl-cb-label">Jimoo</span>
          <div className="vl-swatches">
            {jimooPalette.map((c) => (
              <button key={c} className="vl-swatch" style={{ background: c }} onClick={() => paint(c)} aria-label={`Jimoo palette: ${colorLabel(names, c)}`} title={colorLabel(names, c)} />
            ))}
          </div>
        </>
      )}

      <button
        className={`vl-btn vl-cb-pick${tool === "eye" ? " primary" : ""}`}
        onClick={() => setTool(tool === "eye" ? "move" : "eye")}
        title="Eyedropper (I) — pick any colour on the canvas; Alt copies a whole style"
        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
      >
        <Pipette size={14} strokeWidth={1.8} aria-hidden="true" /> Eyedropper
      </button>
    </div>
  );
}
