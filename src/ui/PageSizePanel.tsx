// PageSizePanel — choose a canvas by what it measures on paper
// (tasks/plan-2026-12-12-print-sizes.md). Inches by default, then feet, cm or
// px; a live, true-ratio preview with a scale reference (a person next to a
// flex, an A4 sheet next to a card) shows the page before it is made. Shared by
// Home (+ blank canvas, Design type) and the editor (Canvas size…).
import { useId, useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
  canvasFor, describePrint, fmtNum, fromInches, MAX_CANVAS_PX, pageForPrint, printSizeError, pxSizeError,
  PX_PER_IN, readout, recommendedDpi, toInches, type PrintSize, type SizeUnit,
} from "../canvas/printSize";
import { physicalPage } from "../canvas/templates/presets";
import "./pageSize.css";

export interface ChosenPage { w: number; h: number; name: string; presetId: string; print?: PrintSize }
type PageIn = { w: number; h: number; presetId?: string; print?: PrintSize };

const UNITS: SizeUnit[] = ["in", "ft", "cm", "px"];
const PERSON_IN = 67; // 5′7″
const A4_IN = { w: 8.27, h: 11.69 };

/** a value in inches, shown in a unit (px = true-size pixels at 96/in) */
const show = (inches: number, u: SizeUnit) => (u === "px" ? String(Math.round(inches * PX_PER_IN)) : fmtNum(fromInches(inches, u), u === "cm" ? 1 : 2));

export default function PageSizePanel({
  initial, compare, applyLabel, scaleOption, onApply, title = "Custom size",
}: {
  initial: PageIn;
  /** the current page (editor): drawn dashed in the preview */
  compare?: PageIn;
  applyLabel: string;
  /** offer "Scale design to fit" (editor resize) */
  scaleOption?: boolean;
  onApply: (page: ChosenPage, opts: { scaleContent: boolean }) => void;
  title?: string;
}) {
  const id = useId();
  const start = physicalPage(initial);
  const [unit, setUnit] = useState<SizeUnit>(start.print?.unit ?? "in");
  const [ws, setWs] = useState(() => show(start.w, start.print?.unit ?? "in"));
  const [hs, setHs] = useState(() => show(start.h, start.print?.unit ?? "in"));
  const [scaleContent, setScaleContent] = useState(true);

  // what the inputs describe right now
  const live = useMemo(() => {
    const w = Number(ws), h = Number(hs);
    if (unit === "px") {
      const err = pxSizeError(Math.round(w), Math.round(h));
      return { err, wIn: w / PX_PER_IN, hIn: h / PX_PER_IN, page: err ? null : { w: Math.round(w), h: Math.round(h), print: undefined as PrintSize | undefined } };
    }
    const err = printSizeError(w, h, unit);
    return { err, wIn: toInches(w || 0, unit), hIn: toInches(h || 0, unit), page: err ? null : pageForPrint(w, h, unit) };
  }, [ws, hs, unit]);

  const switchUnit = (u: SizeUnit) => {
    if (u === unit) return;
    // carry the size across: what is on paper stays the same
    if (Number(ws) > 0) setWs(show(live.wIn, u));
    if (Number(hs) > 0) setHs(show(live.hIn, u));
    setUnit(u);
  };
  const swap = () => { setWs(hs); setHs(ws); };

  const apply = () => {
    if (!live.page) return;
    const p = live.page;
    const name = p.print ? describePrint(p.print) : `${p.w}×${p.h}`;
    onApply({ w: p.w, h: p.h, name, presetId: "custom", ...(p.print ? { print: p.print } : {}) }, { scaleContent: !!scaleOption && scaleContent });
  };

  const ok = !!live.page;
  const canvas = live.page;
  const reduced = canvas && unit !== "px" ? canvasFor(live.wIn, live.hIn).scale < 0.98 : false;
  const dpi = recommendedDpi(live.wIn, live.hIn);
  const all = ok ? readout(live.wIn, live.hIn) : null;

  return (
    <div className="ps">
      <div className="ps-head">
        <span className="ps-title">{title}</span>
        <div className="ps-units" role="radiogroup" aria-label="Unit">
          {UNITS.map((u) => (
            <button key={u} type="button" role="radio" aria-checked={unit === u} className={`ps-unit${unit === u ? " on" : ""}`} onClick={() => switchUnit(u)}>
              {u}
            </button>
          ))}
        </div>
      </div>
      {/* not a form element: Home nests this inside the prompt form, where Enter would send the brief */}
      <div className="ps-row" onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); apply(); } }}>
        <label className="ps-field" htmlFor={`${id}-w`}>
          <span>Width</span>
          <input id={`${id}-w`} value={ws} onChange={(e) => setWs(e.target.value)} inputMode="decimal" aria-label={`Width in ${unit}`} />
        </label>
        <button type="button" className="ps-swap" onClick={swap} title="Swap width and height" aria-label="Swap width and height">
          <ArrowLeftRight size={15} aria-hidden="true" />
        </button>
        <label className="ps-field" htmlFor={`${id}-h`}>
          <span>Height</span>
          <input id={`${id}-h`} value={hs} onChange={(e) => setHs(e.target.value)} inputMode="decimal" aria-label={`Height in ${unit}`} />
        </label>
        <span className="ps-u">{unit}</span>
        <button type="button" className="vl-button vl-button-primary vl-button-sm ps-go" disabled={!ok} onClick={apply}>{applyLabel}</button>
      </div>

      <Preview wIn={live.wIn} hIn={live.hIn} valid={ok} compare={compare ? physicalPage(compare) : undefined} />

      <div className="ps-info" aria-live="polite">
        {!ok ? (
          <span className="ps-err">{live.err}</span>
        ) : (
          <>
            <span className="ps-big">
              {unit === "px" ? `${canvas!.w} × ${canvas!.h} px` : `${ws} × ${hs} ${unit}`}
              <span> on paper: {unit === "ft" ? all!.in : all!.ft} · {all!.cm}</span>
            </span>
            <span>
              Canvas {canvas!.w} × {canvas!.h} px
              {reduced ? ` · drawn at 1:${fmtNum(PX_PER_IN / (canvas!.w / live.wIn), 1)} (canvas max ${MAX_CANVAS_PX} px), exports at full size` : unit === "px" ? " · 96 px = 1 in" : " · true size"}
            </span>
            <span>Print export: {dpi} dpi → {Math.round(live.wIn * dpi)} × {Math.round(live.hIn * dpi)} px{dpi === 100 ? " (flex & banner standard)" : ""}</span>
          </>
        )}
      </div>
      {scaleOption && (
        <label className="ps-check">
          <input type="checkbox" checked={scaleContent} onChange={(e) => setScaleContent(e.target.checked)} />
          <span>Scale my design to fit the new size</span>
        </label>
      )}
    </div>
  );
}

/** True-ratio scene: the page, a scale reference, and (editor) the current page dashed. */
function Preview({ wIn, hIn, valid, compare }: { wIn: number; hIn: number; valid: boolean; compare?: { w: number; h: number } }) {
  const VW = 320, VH = 168, PAD = 14, LABEL = 18;
  if (!valid || !(wIn > 0) || !(hIn > 0)) return <div className="ps-prev ps-prev-empty" aria-hidden="true" />;
  const long = Math.max(wIn, hIn);
  const ref = long >= 30
    ? { kind: "person" as const, w: PERSON_IN * 0.3, h: PERSON_IN, label: "5′7″ person" }
    : long >= 4 ? { kind: "sheet" as const, w: A4_IN.w, h: A4_IN.h, label: "A4 sheet" } : { kind: "card" as const, w: 3.5, h: 2, label: "business card" };
  const items: { key: string; w: number; h: number }[] = [{ key: "page", w: wIn, h: hIn }];
  if (compare) items.push({ key: "was", w: compare.w, h: compare.h });
  items.push({ key: "ref", w: ref.w, h: ref.h });
  const gapIn = long * 0.12;
  const totalW = items.reduce((a, it) => a + it.w, 0) + gapIn * (items.length - 1);
  const maxH = Math.max(...items.map((it) => it.h));
  const s = Math.min((VW - PAD * 2) / totalW, (VH - PAD - LABEL - 8) / maxH);
  const ground = VH - LABEL;
  let x = (VW - totalW * s) / 2;
  const at: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const it of items) {
    at[it.key] = { x, y: ground - it.h * s, w: it.w * s, h: it.h * s };
    x += it.w * s + gapIn * s;
  }
  const p = at.page, r = at.ref, c = at.was;
  return (
    <svg className="ps-prev" viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={`Preview: ${fmtNum(wIn)} by ${fmtNum(hIn)} inches next to a ${ref.label}`}>
      <line x1={0} x2={VW} y1={ground + 0.5} y2={ground + 0.5} className="ps-ground" />
      {c && <rect x={c.x} y={c.y} width={c.w} height={c.h} className="ps-was" rx={1.5} />}
      {c && <text x={c.x + c.w / 2} y={ground + 13} className="ps-lbl" textAnchor="middle">now</text>}
      <rect x={p.x} y={p.y} width={p.w} height={p.h} className="ps-page" rx={1.5} />
      {p.w > 46 && p.h > 22 && (
        <text x={p.x + p.w / 2} y={p.y + p.h / 2 + 4} className="ps-dim" textAnchor="middle">{label(wIn)} × {label(hIn)}</text>
      )}
      <text x={p.x + p.w / 2} y={ground + 13} className="ps-lbl ps-lbl-strong" textAnchor="middle">new</text>
      {ref.kind === "person" ? <Person x={r.x} y={r.y} w={r.w} h={r.h} /> : <rect x={r.x} y={r.y} width={r.w} height={r.h} className="ps-ref" rx={ref.kind === "card" ? 1.5 : 0.5} />}
      <text x={r.x + r.w / 2} y={ground + 13} className="ps-lbl" textAnchor="middle">{ref.label}</text>
    </svg>
  );
}

/** 60 in → "5 ft", 8.27 in → "8.27 in" */
const label = (inches: number) => (inches >= 24 && Math.abs(inches / 12 - Math.round((inches / 12) * 10) / 10) < 0.01 ? `${fmtNum(inches / 12, 1)} ft` : `${fmtNum(inches, inches >= 10 ? 1 : 2)} in`);

function Person({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const cx = x + w / 2, hr = h * 0.065, sh = w / 2;
  return (
    <g className="ps-person" aria-hidden="true">
      <circle cx={cx} cy={y + hr} r={hr} />
      <path d={`M${cx - sh * 0.95} ${y + h * 0.19} Q${cx} ${y + h * 0.15} ${cx + sh * 0.95} ${y + h * 0.19} L${cx + sh * 0.8} ${y + h * 0.53} L${cx + sh * 0.5} ${y + h * 0.53} L${cx + sh * 0.42} ${y + h} L${cx + sh * 0.06} ${y + h} L${cx} ${y + h * 0.6} L${cx - sh * 0.06} ${y + h} L${cx - sh * 0.42} ${y + h} L${cx - sh * 0.5} ${y + h * 0.53} L${cx - sh * 0.8} ${y + h * 0.53} Z`} />
    </g>
  );
}
