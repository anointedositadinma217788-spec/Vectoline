// Tiny on-canvas control for the Effects tools: picking Blur or Shadow
// immediately shows this floating strength panel (bottom-center, like the
// zoom pill) instead of hiding the strength in the top options bar. With a
// selection it tweaks that selection live — one undo step per drag — and
// with none it sets the strength the next click applies.
import { useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { X } from "lucide-react";
import { useDoc } from "../store/doc";
import {
  applyBlur, applyShadow, blurRadiusForClick, clearBlur, clearShadow, shadowForClick,
} from "../canvas/effects";
import { BlurIcon, ShadowIcon } from "./toolIcons";
import { MAX_BLUR } from "../canvas/types";
import { rangeFill } from "./rangeFill";

const BLUR_PRESETS = [
  { label: "Off", value: 0 },
  { label: "Soft", value: 6 },
  { label: "Medium", value: 14 },
  { label: "Strong", value: 28 },
] as const;

export default function EffectsControl() {
  const tool = useDoc((s) => s.tool);
  const opts = useDoc((s) => s.toolOpts);
  const setToolOpt = useDoc((s) => s.setToolOpt);
  const setTool = useDoc((s) => s.setTool);
  const effectObjs = useDoc(
    useShallow((s) =>
      s.objects.filter((o) => s.selection.includes(o.id) && !o.locked && !o.hidden && !o.guide),
    ),
  );
  // one undo step per drag: checkpoint on the first change of a gesture
  const armed = useRef(true);
  const rearm = () => { armed.current = true; };
  const fire = () => {
    if (!armed.current) return;
    armed.current = false;
    const st = useDoc.getState();
    if (!st.gestureActive) st.checkpoint();
  };

  if (tool !== "blur" && tool !== "shadow") return null;
  const ids = effectObjs.map((o) => o.id);

  if (tool === "blur") {
    const radii = effectObjs.map((o) => o.blur ?? 0);
    const uniform = radii.length === 0 || radii.every((v) => v === radii[0]);
    const shown = effectObjs.length && uniform ? radii[0] : blurRadiusForClick(opts);
    const setRadius = (v: number) => {
      if (effectObjs.length) {
        fire();
        applyBlur(ids, v, false);
      } else {
        setToolOpt("blurRadius", v);
      }
    };
    return (
      <div className="vl-effects-ctl" data-ui="" role="toolbar" aria-label="Blur strength" onPointerDown={(e) => e.stopPropagation()}>
        <span className="vl-fx-title"><BlurIcon size={15} aria-hidden="true" /> Blur</span>
        <input
          type="range" className="vl-fx-range" min={0} max={MAX_BLUR} step={1} value={shown}
          style={rangeFill(shown, 0, MAX_BLUR)}
          aria-label="Blur radius"
          onPointerDown={rearm} onFocus={rearm}
          onChange={(e) => setRadius(Number(e.target.value))}
          onPointerUp={rearm} onBlur={rearm}
        />
        <span className="vl-fx-val">{effectObjs.length && !uniform ? "—" : shown}</span>
        <span className="vl-fx-presets" role="group" aria-label="Blur presets">
          {BLUR_PRESETS.map((p) => (
            <button
              key={p.label} type="button"
              className={shown === p.value && uniform ? " on" : ""}
              aria-pressed={shown === p.value && uniform}
              onClick={() => {
                if (effectObjs.length) fire();
                if (p.value === 0 && effectObjs.length) clearBlur(ids, false);
                else setRadius(p.value);
              }}
            >
              {p.label}
            </button>
          ))}
        </span>
        <span className="vl-fx-hint">
          {effectObjs.length ? `${effectObjs.length} selected` : "click an object to blur it"}
        </span>
        <button
          type="button" className="vl-fx-close" aria-label="Done — back to Move tool" title="Done (V)"
          onClick={() => setTool("move")}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    );
  }

  // Shadow: four compact strength rows.
  const baseSh = effectObjs.find((o) => o.shadow)?.shadow ?? shadowForClick(opts);
  const setSh = (patch: Partial<typeof baseSh>) => {
    const next = { ...baseSh, ...patch };
    if (effectObjs.length) {
      fire();
      applyShadow(ids, next, false);
      return;
    }
    if (patch.dx !== undefined) setToolOpt("shadowDx", patch.dx);
    if (patch.dy !== undefined) setToolOpt("shadowDy", patch.dy);
    if (patch.blur !== undefined) setToolOpt("shadowBlur", patch.blur);
    if (patch.opacity !== undefined) setToolOpt("shadowOpacity", Math.round(patch.opacity * 100));
  };
  const rows = [
    { label: "X", value: Math.round(baseSh.dx), min: -32, max: 32, set: (v: number) => setSh({ dx: v }) },
    { label: "Y", value: Math.round(baseSh.dy), min: -32, max: 32, set: (v: number) => setSh({ dy: v }) },
    { label: "Blur", value: Math.round(baseSh.blur), min: 0, max: 32, set: (v: number) => setSh({ blur: v }) },
    { label: "Opacity", value: Math.round((baseSh.opacity ?? 0.45) * 100), min: 0, max: 100, set: (v: number) => setSh({ opacity: v / 100 }) },
  ];
  return (
    <div className="vl-effects-ctl vl-effects-ctl-shadow" data-ui="" role="toolbar" aria-label="Shadow strength" onPointerDown={(e) => e.stopPropagation()}>
      <span className="vl-fx-title"><ShadowIcon size={15} aria-hidden="true" /> Shadow</span>
      <div className="vl-fx-rows">
        {rows.map((r) => (
          <div className="vl-fx-row" key={r.label}>
            <label htmlFor={`vl-fx-${r.label}`}>{r.label}</label>
            <input
              id={`vl-fx-${r.label}`}
              type="range" className="vl-fx-range" min={r.min} max={r.max} step={1} value={r.value}
              style={rangeFill(r.value, r.min, r.max)}
              aria-label={`Shadow ${r.label}`}
              onPointerDown={rearm} onFocus={rearm}
              onChange={(e) => r.set(Number(e.target.value))}
              onPointerUp={rearm} onBlur={rearm}
            />
            <span className="vl-fx-val">{r.value}</span>
          </div>
        ))}
      </div>
      <span className="vl-fx-hint">
        {effectObjs.length ? `${effectObjs.length} selected` : "click an object to shadow it"}
      </span>
      <button
        type="button" className="vl-fx-close" aria-label="Remove shadow from selection"
        title="Remove shadow" disabled={!effectObjs.some((o) => o.shadow)}
        onClick={() => clearShadow(ids)}
      >
        Off
      </button>
      <button
        type="button" className="vl-fx-close" aria-label="Done — back to Move tool" title="Done (V)"
        onClick={() => setTool("move")}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
