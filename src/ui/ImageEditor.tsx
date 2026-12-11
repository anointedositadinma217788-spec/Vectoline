// Image editor panel (right-click an image → "Edit Image…", or the Design
// panel's Edit button): crop with aspect presets, quarter turns and flips,
// colour adjustments and filters, and background removal — previewed live,
// written back as ONE undo step on Apply. Mounted once in the editor shell.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Crop, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, Scissors, SlidersHorizontal, Sparkles, Undo2, X } from "lucide-react";
import { flashStatus, useDoc } from "../store/doc";
import type { ImageObj } from "../canvas/types";
import { useBgRemoval } from "../bgremove/store";
import { cancelBackgroundRemoval, cutoutCanvas } from "../bgremove/run";
import { BgProgress } from "./design/ImageGroup";
import {
  ASPECTS, FILTERS, aspectCrop, clampCrop, dragCrop, freshEdit, isFullCrop, isUntouched, sameAdjust, turnedSize,
  type Adjust, type CropHandle, type EditState, type Rect01, type Turn,
} from "../imageedit/edit";
import { loadBase, renderPreview, scaled, turned, adjustCanvas, PREVIEW_MAX } from "../imageedit/render";
import { applyImageEdit, closeImageEditor, useImageEditor } from "../imageedit/store";
import "./imageeditor.css";
import { rangeFill } from "./rangeFill";

type Tab = "crop" | "adjust" | "cutout";

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number }[] = [
  { key: "brightness", label: "Brightness", min: -100, max: 100 },
  { key: "contrast", label: "Contrast", min: -100, max: 100 },
  { key: "saturation", label: "Saturation", min: -100, max: 100 },
  { key: "warmth", label: "Warmth", min: -100, max: 100 },
  { key: "fade", label: "Fade", min: 0, max: 100 },
];

const HANDLES: CropHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** Host: renders the panel while an image is open in it. */
export default function ImageEditorHost() {
  const id = useImageEditor((s) => s.id);
  const src = useImageEditor((s) => s.src);
  const tab = useImageEditor((s) => s.tab);
  if (!id || !src) return null;
  return <ImageEditor key={`${id}|${src.length}`} id={id} openedSrc={src} initialTab={tab} />;
}

function ImageEditor({ id, openedSrc, initialTab }: { id: string; openedSrc: string; initialTab: Tab }) {
  const obj = useDoc((s) => s.objects.find((o) => o.id === id)) as ImageObj | undefined;
  const [tab, setTab] = useState<Tab>(initialTab);
  const [edit, setEdit] = useState<EditState>(freshEdit);
  const [aspect, setAspect] = useState("free");
  const [original, setOriginal] = useState<HTMLCanvasElement | null>(null); // the photo as opened
  const [base, setBase] = useState<HTMLCanvasElement | null>(null); // what edits apply to (maybe cut out)
  const [cutout, setCutout] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const jobId = `edit:${id}`;
  const job = useBgRemoval((s) => s.jobs[jobId]);

  // 1. load the photo's pixels
  useEffect(() => {
    if (!obj) return;
    let live = true;
    loadBase(obj).then(
      (c) => { if (live) { setOriginal(c); setBase(c); } },
      (e) => { if (live) setError(e instanceof Error ? e.message : String(e)); }
    );
    return () => { live = false; };
    // the photo as it was when the panel opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const preview = useMemo(() => (base ? scaled(base, PREVIEW_MAX) : null), [base]);
  const size = base ? turnedSize(base.width, base.height, edit.rot) : { w: 1, h: 1 };
  const ratioOf = useCallback((id: string): number | null => {
    const a = ASPECTS.find((x) => x.id === id)?.ratio ?? null;
    return a === "orig" ? size.w / size.h : a;
  }, [size.w, size.h]);

  // 2. live preview (whole turned image with colours; the crop is an overlay)
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!preview) return;
    const raf = requestAnimationFrame(() => {
      const c = canvasRef.current;
      if (!c) return;
      const r = renderPreview(preview, edit);
      c.width = r.width;
      c.height = r.height;
      c.getContext("2d")?.drawImage(r, 0, 0);
    });
    return () => cancelAnimationFrame(raf);
  }, [preview, edit.rot, edit.flipH, edit.flipV, edit.adjust]); // eslint-disable-line react-hooks/exhaustive-deps

  // filter thumbnails (tiny, once per photo / turn)
  const thumbs = useMemo(() => {
    if (!preview) return {} as Record<string, string>;
    const small = turned(scaled(preview, 120), edit);
    const out: Record<string, string> = {};
    for (const f of FILTERS) {
      const c = document.createElement("canvas");
      c.width = small.width;
      c.height = small.height;
      c.getContext("2d")?.drawImage(small, 0, 0);
      adjustCanvas(c, f.adjust);
      out[f.id] = c.toDataURL("image/jpeg", 0.8);
    }
    return out;
  }, [preview, edit.rot, edit.flipH, edit.flipV]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. fit the stage: the shown canvas is sized to the stage box
  const stageRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const pad = 32;
      const s = Math.min((r.width - pad) / size.w, (r.height - pad) / size.h);
      setFit({ w: Math.max(1, Math.floor(size.w * s)), h: Math.max(1, Math.floor(size.h * s)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [size.w, size.h]);

  // 4. crop dragging
  const dragRef = useRef<{ handle: CropHandle; sx: number; sy: number; start: Rect01 } | null>(null);
  const onCropDown = (handle: CropHandle) => (e: React.PointerEvent) => {
    if (tab !== "crop") return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = { handle, sx: e.clientX, sy: e.clientY, start: edit.crop };
  };
  const onCropMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !fit.w) return;
    const dx = (e.clientX - d.sx) / fit.w, dy = (e.clientY - d.sy) / fit.h;
    setEdit((s) => ({ ...s, crop: dragCrop(d.start, d.handle, dx, dy, ratioOf(aspect), size.w, size.h) }));
  };
  const onCropUp = () => { dragRef.current = null; };

  const pickAspect = (a: string) => {
    setAspect(a);
    const r = ratioOf(a);
    setEdit((s) => ({ ...s, crop: r ? aspectCrop(r, size.w, size.h) : s.crop }));
  };
  const turn = (dir: 1 | -1) => setEdit((s) => {
    const rot = (((s.rot + dir * 90) % 360) + 360) % 360 as Turn;
    const t = base ? turnedSize(base.width, base.height, rot) : { w: 1, h: 1 };
    const a = ASPECTS.find((x) => x.id === aspect)?.ratio ?? null;
    const r = a === "orig" ? t.w / t.h : a;
    return { ...s, rot, crop: r ? aspectCrop(r, t.w, t.h) : { x: 0, y: 0, w: 1, h: 1 } };
  });
  const flip = (axis: "h" | "v") => setEdit((s) => {
    const c = s.crop;
    // the crop box mirrors with the picture, so the same part stays selected
    return axis === "h"
      ? { ...s, flipH: !s.flipH, crop: { ...c, x: 1 - c.x - c.w } }
      : { ...s, flipV: !s.flipV, crop: { ...c, y: 1 - c.y - c.h } };
  });
  const setAdj = (k: keyof Adjust, v: number) => setEdit((s) => ({ ...s, adjust: { ...s.adjust, [k]: v } }));

  // 5. background removal on the working image
  const removeBg = async () => {
    if (!original) return;
    setError("");
    try {
      const r = await cutoutCanvas(base ?? original, jobId);
      setBase(r.canvas);
      setCutout(true);
      // trim to the subject when the picture isn't turned/flipped (bounds are in its own space)
      if (edit.rot === 0 && !edit.flipH && !edit.flipV && isFullCrop(edit.crop)) {
        setAspect("free");
        setEdit((s) => ({ ...s, crop: clampCrop(r.bounds) }));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "declined" && msg !== "cancelled") setError(msg);
    }
  };
  const restoreBg = () => {
    if (!original) return;
    setBase(original);
    setCutout(false);
  };

  // 6. close / apply
  const close = useCallback(() => {
    if (job) cancelBackgroundRemoval();
    closeImageEditor();
  }, [job]);
  const apply = () => {
    if (!base || busy) return;
    if (isUntouched(edit, cutout)) { close(); return; }
    setBusy(true);
    // let the "Saving…" state paint before the heavy pixel work
    setTimeout(() => {
      const err = applyImageEdit(id, openedSrc, base, edit, cutout);
      setBusy(false);
      if (err) { setError(err); return; }
      closeImageEditor();
      flashStatus("image edited — Ctrl+Z undoes it", 4000);
    }, 30);
  };
  const reset = () => {
    setEdit(freshEdit());
    setAspect("free");
    if (original) { setBase(original); setCutout(false); }
  };

  // keys: Esc closes; nothing reaches the canvas shortcuts behind the panel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // the model download prompt on top handles its own keys
      if (useBgRemoval.getState().consent) return;
      e.stopImmediatePropagation();
      if (e.key === "Escape") { e.preventDefault(); close(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close]);

  // the image vanished (undo, delete, other tab): close
  useEffect(() => {
    if (!obj) closeImageEditor();
  }, [obj]);

  const c = edit.crop;
  const pct = (v: number) => `${v * 100}%`;
  const activeFilter = FILTERS.find((f) => sameAdjust(f.adjust, edit.adjust))?.id ?? null;
  const outW = Math.round(size.w * c.w), outH = Math.round(size.h * c.h);

  return (
    <>
      <div className="vl-export-scrim ie-scrim" onClick={close} />
      <div className="ie" role="dialog" aria-modal="true" aria-label="Edit image">
        <header className="ie-head">
          <div className="ie-title">Edit image</div>
          <nav className="ie-tabs" role="tablist">
            <button role="tab" aria-selected={tab === "crop"} className={tab === "crop" ? "on" : ""} onClick={() => setTab("crop")}><Crop size={15} /> Crop</button>
            <button role="tab" aria-selected={tab === "adjust"} className={tab === "adjust" ? "on" : ""} onClick={() => setTab("adjust")}><SlidersHorizontal size={15} /> Adjust</button>
            <button role="tab" aria-selected={tab === "cutout"} className={tab === "cutout" ? "on" : ""} onClick={() => setTab("cutout")}><Scissors size={15} /> Background</button>
          </nav>
          <button className="ie-x" onClick={close} aria-label="Close" title="Close (Esc)"><X size={18} /></button>
        </header>

        <div className="ie-body">
          <div className="ie-stage" ref={stageRef} onPointerMove={onCropMove} onPointerUp={onCropUp} onPointerCancel={onCropUp}>
            {!base && !error && <div className="ie-loading">Loading photo…</div>}
            {base && (
              <div className={`ie-frame${cutout ? " checker" : ""}`} style={{ width: fit.w, height: fit.h }}>
                <canvas ref={canvasRef} className="ie-canvas" />
                {/* dim outside the crop, box + handles on the Crop tab */}
                <div className={`ie-crop${tab === "crop" ? " live" : ""}`} style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }} onPointerDown={onCropDown("move")}>
                  {tab === "crop" && <i className="ie-grid" />}
                  {tab === "crop" && HANDLES.map((h) => (
                    <span key={h} className={`ie-h ie-h-${h}`} onPointerDown={onCropDown(h)} />
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="ie-side">
            {tab === "crop" && (
              <>
                <div className="ie-label">Aspect ratio</div>
                <div className="ie-chips">
                  {ASPECTS.map((a) => (
                    <button key={a.id} className={aspect === a.id ? "on" : ""} onClick={() => pickAspect(a.id)}>{a.label}</button>
                  ))}
                </div>
                <div className="ie-label">Rotate &amp; flip</div>
                <div className="ie-tools">
                  <button onClick={() => turn(-1)} title="Rotate left 90°"><RotateCcw size={16} /></button>
                  <button onClick={() => turn(1)} title="Rotate right 90°"><RotateCw size={16} /></button>
                  <button className={edit.flipH ? "on" : ""} onClick={() => flip("h")} title="Flip horizontal"><FlipHorizontal2 size={16} /></button>
                  <button className={edit.flipV ? "on" : ""} onClick={() => flip("v")} title="Flip vertical"><FlipVertical2 size={16} /></button>
                </div>
                <button className="ie-link" disabled={isFullCrop(c)} onClick={() => { setAspect("free"); setEdit((s) => ({ ...s, crop: { x: 0, y: 0, w: 1, h: 1 } })); }}>Reset crop</button>
                <div className="ie-note">Drag the box or its corners. Result: {outW} × {outH} px.</div>
              </>
            )}

            {tab === "adjust" && (
              <>
                <div className="ie-label">Filters</div>
                <div className="ie-filters">
                  {FILTERS.map((f) => (
                    <button key={f.id} className={activeFilter === f.id ? "on" : ""} onClick={() => setEdit((s) => ({ ...s, adjust: { ...f.adjust } }))}>
                      {thumbs[f.id] ? <img src={thumbs[f.id]} alt="" /> : <span className="ie-thumb-ph" />}
                      <span>{f.label}</span>
                    </button>
                  ))}
                </div>
                <div className="ie-label">Adjust</div>
                {SLIDERS.map((s) => (
                  <label key={s.key} className="ie-slider" onDoubleClick={() => setAdj(s.key, 0)} title="Double-click to reset">
                    <span className="ie-slider-top"><span>{s.label}</span><b>{edit.adjust[s.key] > 0 && s.min < 0 ? "+" : ""}{edit.adjust[s.key]}</b></span>
                    <input type="range" min={s.min} max={s.max} step={1} value={edit.adjust[s.key]} style={rangeFill(edit.adjust[s.key], s.min, s.max)} onChange={(e) => setAdj(s.key, Number(e.target.value))} />
                  </label>
                ))}
              </>
            )}

            {tab === "cutout" && (
              <>
                <div className="ie-label">Remove background</div>
                <p className="ie-note">Cuts out the subject — people, products, food, animals. Runs on your device; nothing is uploaded.</p>
                {job ? (
                  <BgProgress job={job} />
                ) : cutout ? (
                  <>
                    <div className="ie-done"><Check size={15} /> Background removed</div>
                    <button className="vl-btn" onClick={restoreBg}><Undo2 size={14} /> Restore background</button>
                  </>
                ) : (
                  <button className="vl-btn primary ie-wide" disabled={!base} onClick={() => void removeBg()}>
                    <Sparkles size={15} /> Remove background
                  </button>
                )}
                <p className="ie-note">After the cut-out you can still crop and adjust it before applying.</p>
              </>
            )}

            {error && <div className="ie-error" role="alert">{error}</div>}
          </aside>
        </div>

        <footer className="ie-foot">
          <button className="vl-btn" onClick={reset} disabled={!base || busy}>Reset all</button>
          <span className="ie-spacer" />
          <button className="vl-btn" onClick={close}>Cancel</button>
          <button className="vl-btn primary" onClick={apply} disabled={!base || busy || !!job}>{busy ? "Saving…" : "Apply"}</button>
        </footer>
      </div>
    </>
  );
}
