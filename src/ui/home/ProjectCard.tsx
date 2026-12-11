import { useEffect, useRef, useState } from "react";
import { useLibrary, type LibraryEntry } from "../../store/library";
import { cachedProjectThumb, cachedProjectThumbHQ, projectThumb, projectThumbHQ } from "./projectThumb";

function timeAgo(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Render-on-visible project preview: reads + renders the stored doc only
 *  when the card scrolls into view. */
function useProjectThumb(e: LibraryEntry, ref: React.RefObject<HTMLElement | null>) {
  const noIO = typeof IntersectionObserver === "undefined";
  // bumped when the card first scrolls into view; the render reads the cache
  const [, setSeen] = useState(0);
  const cached = cachedProjectThumb(e);
  useEffect(() => {
    if (cached !== undefined || noIO) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting)) {
          projectThumb(e);
          setSeen((n) => n + 1);
          io.disconnect();
        }
      },
      { rootMargin: "400px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [e, ref, cached, noIO]);
  const quick = cached !== undefined ? cached : noIO ? projectThumb(e) : undefined;
  // then the real-fonts + photos render, once the card has been seen
  const [hq, setHq] = useState<{ at: string; url: string } | null>(null);
  const seen = quick !== undefined && quick !== null;
  useEffect(() => {
    if (!seen) return;
    let live = true;
    void projectThumbHQ(e).then((url) => {
      if (live && url) setHq({ at: e.updatedAt, url });
    });
    return () => {
      live = false;
    };
  }, [e, seen]);
  const fresh = hq && hq.at === e.updatedAt ? hq.url : cachedProjectThumbHQ(e);
  return fresh ?? quick;
}

export default function ProjectCard({
  entry: e,
  onPreview,
  onDelete,
}: {
  entry: LibraryEntry;
  onPreview: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const openEntry = useLibrary((s) => s.openEntry);
  const renameEntry = useLibrary((s) => s.renameEntry);
  const duplicateEntry = useLibrary((s) => s.duplicateEntry);
  const [renaming, setRenaming] = useState(false);
  const [renameVal, setRenameVal] = useState("");
  const ref = useRef<HTMLButtonElement>(null);
  const src = useProjectThumb(e, ref);

  const commit = () => {
    renameEntry(e.id, renameVal || e.title);
    setRenaming(false);
  };

  return (
    <article className="vl-home-card">
      <button ref={ref} className="vl-home-thumb" onClick={() => onPreview(e.id)} title={`Preview ${e.title}`} aria-label={`Preview ${e.title}`}>
        {src ? (
          <img src={src} alt="" />
        ) : (
          <span className="vl-home-thumb-fallback">{e.title.slice(0, 2).toUpperCase()}</span>
        )}
      </button>
      <div className="vl-home-meta">
        {renaming ? (
          <input
            className="vl-home-rename"
            value={renameVal}
            autoFocus
            onChange={(ev) => setRenameVal(ev.target.value)}
            onBlur={commit}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") commit();
              if (ev.key === "Escape") setRenaming(false);
            }}
            aria-label="Rename document"
          />
        ) : (
          <button className="vl-home-title" onClick={() => openEntry(e.id)} title={e.title}>{e.title}</button>
        )}
        <span className="vl-menu-note">{e.page.w}×{e.page.h} · {timeAgo(e.updatedAt)}</span>
        <div className="vl-home-card-actions">
          <button className="vl-btn" onClick={() => openEntry(e.id)}>Open</button>
          <button className="vl-btn" onClick={() => { setRenaming(true); setRenameVal(e.title); }} title="Rename">Rename</button>
          <button className="vl-btn" onClick={() => duplicateEntry(e.id)} title="Duplicate">Duplicate</button>
          <button className="vl-btn" onClick={() => onDelete(e.id)} title="Delete">Delete</button>
        </div>
      </div>
    </article>
  );
}
