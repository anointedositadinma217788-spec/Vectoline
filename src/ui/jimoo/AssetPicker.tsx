import { useEffect, useState } from "react";
import { Images } from "lucide-react";
import { useDoc } from "../../store/doc";
import { insertImage, applyPhotoTarget, selectionPhotoTarget } from "../../canvas/insertImage";
import { setting } from "../../settings/store";
import { PHOTO_DND_TYPE, StockFetchError, fetchPhotos, photoSource, trackPhotoUse, type StockPhoto } from "../../stock/unsplash";

const SHOWN = 6;

/** Jimoo's photo suggestions (assetQuery): top Unsplash picks inline, with a
 *  jump to the full Photos tab for the same search. */
export default function AssetPicker({ query }: { query: string }) {
  const [state, setState] = useState<{ query: string; photos: StockPhoto[]; loading: boolean; error: string }>({
    query, photos: [], loading: true, error: "",
  });

  useEffect(() => {
    const ctrl = new AbortController();
    // no reset needed: a query change reads as loading until its reply lands
    fetchPhotos({ q: query, page: 1 }, ctrl.signal)
      .then((r) => setState({ query, photos: r.photos.slice(0, SHOWN), loading: false, error: "" }))
      .catch((e) => {
        if ((e as { name?: string })?.name === "AbortError") return;
        const err = e instanceof StockFetchError ? e : null;
        const msg = err?.code === "rate_limited"
          ? `Unsplash's free hourly limit is used up${err.retryAfterMin ? ` — try again in ~${err.retryAfterMin} min` : ""}`
          : err?.code === "not_configured" || err?.code === "bad_key"
            ? "Photos aren't connected yet — open the Photos tab to set up Unsplash"
            : err?.message || "photo search failed";
        setState({ query, photos: [], loading: false, error: msg });
      });
    return () => ctrl.abort();
  }, [query]);

  const current = state.query === query ? state : { query, photos: [], loading: true, error: "" };

  return (
    <section className="jm-assets" aria-label={`Photo options for ${query}`}>
      <div className="jm-assets-heading">
        <span>Photos for “{query}”</span>
        <button className="jm-assets-more" onClick={() => useDoc.getState().openPhotos(query)}>
          <Images size={13} aria-hidden="true" /> More in Photos
        </button>
      </div>
      {current.loading && <div className="jm-assets-state"><span className="jm-assets-spin" aria-hidden="true" />Finding photos…</div>}
      {!current.loading && current.error && <div className="jm-assets-state error">{current.error}</div>}
      {!current.loading && !current.error && current.photos.length === 0 && <div className="jm-assets-state">No photos found — try the Photos tab with other words.</div>}
      {current.photos.length > 0 && (
        <div className="jm-assets-grid">
          {current.photos.map((p) => (
            <div key={p.id} className="jm-asset-cell">
            <button
              className="jm-asset-card"
              style={{ background: p.color }}
              title={`Add “${p.alt}” — photo by ${p.user.name}`}
              aria-label={`Add photo: ${p.alt}, by ${p.user.name}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(PHOTO_DND_TYPE, JSON.stringify(p));
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                // a selected shape/image takes the photo (the tap version of
                // dragging it there); otherwise it lands as a new image
                const st = useDoc.getState();
                const t = selectionPhotoTarget(st.objects, st.selection);
                const ok = t ? applyPhotoTarget(t, photoSource(p)) : !!insertImage(photoSource(p), { onTop: setting("photos.placement") === "top" });
                if (ok) trackPhotoUse(p.id);
              }}
            >
              <img src={p.thumb} alt="" loading="lazy" draggable={false} />
            </button>
            {/* Unsplash API terms: credit the photographer, linked */}
            <a className="jm-asset-credit" href={p.user.link} target="_blank" rel="noopener noreferrer" title={`Photo by ${p.user.name} on Unsplash`}>
              {p.user.name}
            </a>
            </div>
          ))}
        </div>
      )}
      <div className="jm-assets-note">
        Tap to add (fills the selected shape) · photos by{" "}
        <a href="https://unsplash.com/?utm_source=vectoline&utm_medium=referral" target="_blank" rel="noopener noreferrer">Unsplash</a>
      </div>
    </section>
  );
}
