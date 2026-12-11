import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, ExternalLink, ImageOff, KeyRound, Plus, RefreshCw, Replace, Search, X } from "lucide-react";
import { useDoc } from "../../store/doc";
import {
  COLOR_FILTERS, PHOTO_DND_TYPE, StockFetchError, fetchPhotos, fetchStockStatus, loadRecentSearches, masonry, mergePhotos,
  photoSource, pushRecentSearch, trackPhotoUse, type Orientation, type StockPhoto,
} from "../../stock/unsplash";
import { applyPhotoTarget, insertImage, selectionPhotoTarget } from "../../canvas/insertImage";
import { useShallow } from "zustand/react/shallow";
import { setting } from "../../settings/store";


const DEBOUNCE_MS = 350;
const UNSPLASH_HOME = "https://unsplash.com/?utm_source=vectoline&utm_medium=referral";

interface Feed {
  key: string; // query|orientation|color the results belong to
  photos: StockPhoto[];
  page: number;
  hasMore: boolean;
  total: number;
}

type Status = "idle" | "loading" | "more" | "error";

function feedKey(q: string, orientation: string, color: string) {
  return `${q.trim().toLowerCase()}|${q.trim() ? orientation : ""}|${q.trim() ? color : ""}`;
}

function flash(msg: string) {
  useDoc.setState({ jimooError: msg });
  setTimeout(() => {
    if (useDoc.getState().jimooError === msg) useDoc.setState({ jimooError: "" });
  }, 3000);
}

function PhotoCard({
  p, target, onAdd, onReplace,
}: { p: StockPhoto; target: "fill" | "replace" | null; onAdd: () => void; onReplace: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  return (
    <div
      className={`ph-card${loaded ? " loaded" : ""}`}
      style={{ aspectRatio: `${p.w} / ${p.h}`, background: p.color }}
      draggable={!broken}
      onDragStart={(e) => {
        e.dataTransfer.setData(PHOTO_DND_TYPE, JSON.stringify(p));
        e.dataTransfer.effectAllowed = "copy";
      }}
    >
      <button className="ph-hit" onClick={onAdd} disabled={broken} title={`Add “${p.alt}” to the canvas`} aria-label={`Add photo: ${p.alt}, by ${p.user.name}`}>
        {broken ? (
          <span className="ph-broken"><ImageOff size={18} aria-hidden="true" /> unavailable</span>
        ) : (
          <img
            src={p.thumb}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setBroken(true)}
          />
        )}
      </button>
      {!broken && (
        <div className="ph-over">
          <div className="ph-actions">
            {target && (
              <button className="ph-act" onClick={onReplace} title={target === "fill" ? "Fill the selected shape with this photo" : "Replace the selected image with this photo"}>
                <Replace size={13} aria-hidden="true" /> {target === "fill" ? "Fill" : "Replace"}
              </button>
            )}
            <button className="ph-act ph-act-add" onClick={onAdd} title="Add to the canvas" aria-label="Add to the canvas">
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
          <a className="ph-credit" href={p.user.link} target="_blank" rel="noopener noreferrer" title={`${p.user.name} on Unsplash`}>
            {p.user.name}
          </a>
        </div>
      )}
    </div>
  );
}

export default function PhotosPanel() {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(""); // debounced query actually searched
  const [orientation, setOrientation] = useState<Orientation | "">("");
  const [color, setColor] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<StockFetchError | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [recent, setRecent] = useState<string[]>(() => loadRecentSearches());
  const [showRecent, setShowRecent] = useState(false);
  const [cols, setCols] = useState(2);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqRef = useRef(0); // generation: late replies for old searches are dropped

  // selected single image → photo cards offer "Replace"
  // one selected image → Replace; one selected closed shape → Fill (the tap
  // path for what dragging a photo onto a shape does; touch has no drag)
  const photoTarget = useDoc(useShallow((s) => selectionPhotoTarget(s.objects, s.selection)));

  const key = feedKey(submitted, orientation, color);

  // setup check once: a missing key shows instructions, not an error loop
  useEffect(() => {
    const ctrl = new AbortController();
    fetchStockStatus(ctrl.signal)
      .then((s) => setConfigured(s.configured))
      .catch((e) => {
        if ((e as { name?: string })?.name !== "AbortError") setConfigured(true); // let the search report it
      });
    return () => ctrl.abort();
  }, []);

  // debounce typing → submitted
  useEffect(() => {
    const t = window.setTimeout(() => setSubmitted(query.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [query]);

  const load = useCallback(async (page: number) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const gen = ++reqRef.current;
    const k = feedKey(submitted, orientation, color);
    setStatus(page === 1 ? "loading" : "more");
    setError(null);
    try {
      const res = await fetchPhotos({ q: submitted, page, orientation: submitted ? orientation : "", color: submitted ? color : "" }, ctrl.signal);
      if (gen !== reqRef.current) return;
      setFeed((prev) => ({
        key: k,
        photos: page === 1 || !prev || prev.key !== k ? res.photos : mergePhotos(prev.photos, res.photos),
        page: res.page,
        // an empty page means the end even if the server thought otherwise
        hasMore: res.hasMore && res.photos.length > 0,
        total: res.total,
      }));
      setStatus("idle");
      if (page === 1 && scrollRef.current) scrollRef.current.scrollTop = 0;
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError" || gen !== reqRef.current) return;
      const err = e instanceof StockFetchError ? e : new StockFetchError("upstream", "photo search failed — try again");
      if (err.code === "not_configured" || err.code === "bad_key") setConfigured(false);
      setError(err);
      setStatus("error");
    }
  }, [submitted, orientation, color]);

  // new search / filter → page 1. This effect starts a network request (an
  // external sync), which is what the set-state rule cannot see.
  useEffect(() => {
    if (configured === false) return;
    if (configured === null) return;
    // eslint-disable-next-line react/set-state-in-effect
    void load(1);
  }, [key, configured]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => abortRef.current?.abort(), []);

  // "Open in Photos" from Jimoo / elsewhere: adopt each new request once
  // (derived during render — n bumps per request)
  const photosQuery = useDoc((s) => s.photosQuery);
  const [handledReq, setHandledReq] = useState(0);
  if (photosQuery && photosQuery.n !== handledReq) {
    setHandledReq(photosQuery.n);
    setQuery(photosQuery.q);
    setSubmitted(photosQuery.q);
  }

  // infinite scroll: load the next page as the sentinel nears the viewport
  const canMore = !!feed && feed.key === key && feed.hasMore && status === "idle";
  useEffect(() => {
    const el = sentinelRef.current, root = scrollRef.current;
    if (!el || !root || !canMore) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && feed) void load(feed.page + 1);
      },
      { root, rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canMore, feed, load]);

  // 2 columns in a narrow dock, 3 when wide
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setCols(e.contentRect.width >= 400 ? 3 : 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, [configured]);

  const photos = useMemo(() => (feed && feed.key === key ? feed.photos : []), [feed, key]);
  const columns = useMemo(() => masonry(photos, cols), [photos, cols]);

  // recents record searches the user meant: explicit submits and searches a
  // photo was actually used from (never each debounced keystroke)
  const remember = (q: string) => {
    if (q.trim()) setRecent(pushRecentSearch(q));
  };
  const add = (p: StockPhoto) => {
    const id = insertImage(photoSource(p), { onTop: setting("photos.placement") === "top" });
    if (id) {
      trackPhotoUse(p.id);
      remember(submitted);
    }
  };
  const replace = (p: StockPhoto) => {
    if (!photoTarget) return;
    if (applyPhotoTarget(photoTarget, photoSource(p))) {
      trackPhotoUse(p.id);
      remember(submitted);
    } else flash("that photo is already in the selected image");
  };

  const runNow = (q: string) => {
    setQuery(q);
    setSubmitted(q.trim());
    setShowRecent(false);
    remember(q);
  };

  if (configured === false) {
    return (
      <div className="ph-panel">
        <div className="ph-setup" role="status">
          <KeyRound size={22} aria-hidden="true" />
          <h3>Connect Unsplash</h3>
          <p>{error?.code === "bad_key" ? "Unsplash rejected the access key." : "Photos need a free Unsplash access key."}</p>
          <ol>
            <li>Create a free app at <a href="https://unsplash.com/developers" target="_blank" rel="noopener noreferrer">unsplash.com/developers</a> and copy its <b>Access Key</b>.</li>
            <li>Add <code>UNSPLASH_ACCESS_KEY=…</code> to <code>.env</code> and restart the backend.</li>
          </ol>
          <button className="ph-btn" onClick={() => { setConfigured(null); fetchStockStatus().then((s) => setConfigured(s.configured)).catch(() => setConfigured(false)); }}>
            <RefreshCw size={14} aria-hidden="true" /> Check again
          </button>
        </div>
      </div>
    );
  }

  const heading = submitted
    ? feed && feed.key === key && status !== "loading" ? `${feed.total.toLocaleString()} photos for “${submitted}”` : `Searching “${submitted}”…`
    : "Popular on Unsplash";

  return (
    <div className="ph-panel">
      <div className="ph-top">
        <form
          className="ph-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            runNow(query);
            inputRef.current?.blur();
          }}
        >
          <Search size={15} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            maxLength={100}
            placeholder="Search free photos…"
            aria-label="Search Unsplash photos"
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setShowRecent(true)}
            onBlur={() => window.setTimeout(() => setShowRecent(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (query) runNow("");
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          {query && (
            <button type="button" className="ph-clear" aria-label="Clear search" onClick={() => { runNow(""); inputRef.current?.focus(); }}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
          {showRecent && !query && recent.length > 0 && (
            <div className="ph-recent" role="listbox" aria-label="Recent searches">
              {recent.map((r) => (
                <button key={r} type="button" role="option" aria-selected={false} className="ph-recent-item" onMouseDown={(e) => e.preventDefault()} onClick={() => runNow(r)}>
                  <Clock size={13} aria-hidden="true" /> {r}
                </button>
              ))}
            </div>
          )}
        </form>

        {submitted && (
          <div className="ph-filters">
            <div className="ph-seg" role="group" aria-label="Orientation">
              {([["", "Any"], ["landscape", "Wide"], ["portrait", "Tall"], ["square", "Square"]] as const).map(([v, label]) => (
                <button key={v} className={`ph-seg-btn${orientation === v ? " active" : ""}`} aria-pressed={orientation === v} onClick={() => setOrientation(v)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="ph-colors" role="group" aria-label="Colour">
              {COLOR_FILTERS.map((c) => (
                <button
                  key={c.key}
                  className={`ph-color${color === c.key ? " active" : ""}`}
                  style={{ background: c.swatch }}
                  title={c.label}
                  aria-label={c.label}
                  aria-pressed={color === c.key}
                  onClick={() => setColor(color === c.key ? "" : c.key)}
                />
              ))}
            </div>
          </div>
        )}
        {photoTarget && <div className="ph-hint">{photoTarget.mode === "fill" ? "Shape selected" : "Image selected"}: tap <b>{photoTarget.mode === "fill" ? "Fill" : "Replace"}</b> on a photo, or drag it onto any image or shape.</div>}
      </div>

      <div className="ph-scroll" ref={scrollRef}>
        <div className="ph-heading">{heading}</div>

        {status === "loading" && photos.length === 0 && (
          <div className="ph-grid" aria-busy="true">
            {Array.from({ length: cols }, (_, c) => (
              <div key={c} className="ph-col">
                {[1.3, 0.75, 1, 1.4].map((r, i) => <div key={i} className="ph-skel" style={{ aspectRatio: `1 / ${r}` }} />)}
              </div>
            ))}
          </div>
        )}

        {photos.length > 0 && (
          <div className="ph-grid">
            {columns.map((col, c) => (
              <div key={c} className="ph-col">
                {col.map((p) => (
                  <PhotoCard key={p.id} p={p} target={photoTarget?.mode ?? null} onAdd={() => add(p)} onReplace={() => replace(p)} />
                ))}
              </div>
            ))}
          </div>
        )}

        {status === "idle" && feed && feed.key === key && photos.length === 0 && (
          <div className="ph-state">No photos match{color || orientation ? " these filters" : ""}. Try another word{color || orientation ? " or clear the filters" : ""}.</div>
        )}

        {status === "error" && error && (
          <div className={`ph-state ph-error${error.code === "rate_limited" ? " ph-limit" : ""}`} role="alert">
            {error.code === "rate_limited"
              ? `Unsplash's free limit is used up for this hour${error.retryAfterMin ? ` — try again in about ${error.retryAfterMin} min` : ""}. Photos already on screen still work.`
              : error.message}
            {error.code !== "rate_limited" && (
              <button className="ph-btn" onClick={() => void load(feed && feed.key === key ? feed.page + (photos.length ? 1 : 0) : 1)}>
                <RefreshCw size={14} aria-hidden="true" /> Retry
              </button>
            )}
          </div>
        )}

        {status === "more" && <div className="ph-state ph-more"><span className="ph-spin" aria-hidden="true" /> Loading more…</div>}
        {feed && feed.key === key && !feed.hasMore && photos.length > 0 && status === "idle" && <div className="ph-state ph-end">That's everything for this search.</div>}
        <div ref={sentinelRef} className="ph-sentinel" aria-hidden="true" />
      </div>

      <div className="ph-foot">
        Photos by <a href={UNSPLASH_HOME} target="_blank" rel="noopener noreferrer">Unsplash <ExternalLink size={11} aria-hidden="true" /></a> · free to use
      </div>
    </div>
  );
}
