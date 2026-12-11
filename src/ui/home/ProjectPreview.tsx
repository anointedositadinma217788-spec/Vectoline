import { useEffect } from "react";
import { useLibrary } from "../../store/library";
import { cachedProjectThumbHQ, projectThumb } from "./projectThumb";

/** Look at a saved project without opening it in the editor. Rendered as an
 *  <img>, never injected markup: imported .vl files are untrusted input. */
export default function ProjectPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const e = useLibrary((s) => s.entries.find((x) => x.id === id));
  const openEntry = useLibrary((s) => s.openEntry);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!e) return null;
  const src = cachedProjectThumbHQ(e) ?? projectThumb(e);

  return (
    <>
      <div className="vl-export-scrim" onClick={onClose} />
      <div className="vl-home-preview" role="dialog" aria-modal="true" aria-label={`${e.title} preview`}>
        <div className="vl-home-preview-title">
          <span>{e.title}</span>
          <span className="vl-menu-note">{e.page.name} · {e.page.w}×{e.page.h}</span>
        </div>
        <div className="vl-home-preview-art">
          {src ? <img src={src} alt={`${e.title} preview`} /> : <div className="vl-home-empty">This project is empty.</div>}
        </div>
        <div className="vl-home-preview-actions">
          <button className="vl-btn" onClick={onClose}>Close</button>
          <button className="vl-btn primary" onClick={() => openEntry(e.id)} autoFocus>Open in editor</button>
        </div>
      </div>
    </>
  );
}
