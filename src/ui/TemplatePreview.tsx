import { useEffect, useMemo, useState } from "react";
import { presetById } from "../canvas/templates/presets";
import { useTemplates } from "../canvas/templates/load";
import { buildTemplate, trackTemplatePhotos } from "../canvas/templates/prepare";
import { objectsToSVG } from "../canvas/export";
import type { VecObject } from "../canvas/types";
import { useDoc } from "../store/doc";
import { useLibrary } from "../store/library";
import { cachedThumbHQ } from "./home/thumbs";

export default function TemplatePreview({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTemplates()?.find((x) => x.id === id);
  // the template built with its fonts loaded (what "Use template" adopts)
  const [built, setBuilt] = useState<{ id: string; objects: VecObject[] } | null>(null);
  const [busy, setBusy] = useState(false);
  // Escape closes the dialog (it had no keyboard way out)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    if (!t) return;
    let live = true;
    void buildTemplate(t).then((b) => {
      if (live && b) setBuilt({ id: t.id, objects: b.objects });
    });
    return () => {
      live = false;
    };
  }, [t]);
  const ready = built && t && built.id === t.id ? built.objects : null;
  const svg = useMemo(() => {
    if (!t || !ready) return "";
    const p = presetById(t.presetId);
    if (!p) return "";
    try {
      return objectsToSVG(ready, { w: p.w, h: p.h });
    } catch {
      return "";
    }
  }, [t, ready]);

  if (!t) return null;
  const p = presetById(t.presetId);
  const still = cachedThumbHQ(t.id);

  const use = async () => {
    if (!p || busy) return;
    setBusy(true);
    const objects = ready ?? (await buildTemplate(t))?.objects ?? t.build(p.w, p.h);
    setBusy(false);
    // loadDoc (not applyTemplate): a fresh project must not carry the previous
    // project's canvas in its undo history (Ctrl+Z would bring it back)
    useDoc.getState().loadDoc({ w: p.w, h: p.h, name: p.name, presetId: p.id }, objects);
    trackTemplatePhotos(objects);
    // null = library full: stay on Home, where the error shows
    if (useLibrary.getState().saveCurrent(t.name) === null && useLibrary.getState().view === "home") return;
    useLibrary.getState().setView("editor");
    onClose();
  };

  return (
    <>
      <div className="vl-export-scrim" onClick={onClose} />
      <div className="vl-home-preview" role="dialog" aria-label={`${t.name} preview`}>
        <div className="vl-home-preview-title">
          <span>{t.name.toUpperCase()}</span>
          <span className="vl-menu-note">{p ? `${p.name} · ${p.w}×${p.h}` : ""}</span>
        </div>
        {svg ? (
          <div
            className="vl-home-preview-art"
            // SVG is generated locally from the template builder — safe to inject.
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <div className="vl-home-preview-art">{still && <img src={still} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />}</div>
        )}
        <div className="vl-home-preview-actions">
          <button className="vl-btn" onClick={onClose}>Cancel</button>
          <button className="vl-btn primary" onClick={() => void use()} disabled={busy}>{busy ? "Loading…" : "Use template"}</button>
        </div>
      </div>
    </>
  );
}
