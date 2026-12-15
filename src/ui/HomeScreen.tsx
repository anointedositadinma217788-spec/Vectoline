import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig, m as motion } from "framer-motion";
import type { Template } from "../canvas/templates";
import { presetById } from "../canvas/templates/presets";
import { useTemplates } from "../canvas/templates/load";
import { useLibrary } from "../store/library";
import { downloadLibraryBackup } from "../store/persist";
import { openDesignFile } from "../fileengine/open";
import { OPEN_ACCEPT } from "../fileengine/detect";
import { localStorageUsage } from "../store/library";
import TemplatePreview from "./TemplatePreview";
import ConfirmDialog from "./ConfirmDialog";
import Hero from "./home/Hero";
import ProjectCard from "./home/ProjectCard";
import ProjectPreview from "./home/ProjectPreview";
import { cachedThumb, cachedThumbHQ, templateThumb, templateThumbHQ } from "./home/thumbs";
import { rise } from "./home/motion";

/** Render-on-visible template thumb: builds the SVG only when scrolled into view. */
function LazyTemplateThumb({ t, onClick }: { t: Template; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [src, setSrc] = useState<string | null>(() => cachedThumbHQ(t.id) ?? cachedThumb(t.id));
  const [hq, setHq] = useState(() => !!cachedThumbHQ(t.id));
  useEffect(() => {
    if (hq) return;
    const el = ref.current;
    if (!el) return;
    let live = true;
    const build = () => {
      // quick thumb now, the real fonts + photos version when it's ready
      const url = templateThumb(t);
      if (url) setSrc((s) => s ?? url);
      void templateThumbHQ(t).then((u) => {
        if (live && u) {
          setSrc(u);
          setHq(true);
        }
      });
    };
    if (typeof IntersectionObserver === "undefined") {
      build();
      return () => {
        live = false;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          build();
          io.disconnect();
        }
      },
      { rootMargin: "400px" }
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [hq, t]);
  return (
    <button ref={ref} className="vl-home-thumb" onClick={onClick} title={`Preview ${t.name}`} aria-label={`Preview ${t.name}`}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span className="vl-home-thumb-fallback">{t.name.slice(0, 2).toUpperCase()}</span>}
    </button>
  );
}

const CATS = ["All", "Social", "Marketing", "Business", "E-commerce", "Events", "Personal", "Print", "Web", "Entertainment", "Niche", "Classic"] as const;

export default function HomeScreen() {
  const entries = useLibrary((s) => s.entries);
  const deleteEntry = useLibrary((s) => s.deleteEntry);
  const trash = useLibrary((s) => s.trash);
  const undoDelete = useLibrary((s) => s.undoDelete);
  // the undo offer hides after a while; the payload stays until the next
  // delete or reload, so a late undo is still safe — it's just not offered
  const [expired, setExpired] = useState<object | null>(null);
  useEffect(() => {
    if (!trash) return;
    const t = window.setTimeout(() => setExpired(trash), 8000);
    return () => window.clearTimeout(t);
  }, [trash]);

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [projectPreviewId, setProjectPreviewId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const toDelete = pendingDelete ? entries.find((e) => e.id === pendingDelete) : undefined;
  const closeConfirm = useCallback(() => setPendingDelete(null), []);
  const closeProjectPreview = useCallback(() => setProjectPreviewId(null), []);

  const fileRef = useRef<HTMLInputElement>(null);
  const [importErr, setImportErr] = useState("");
  const [importing, setImporting] = useState(false);
  const [importNote, setImportNote] = useState("");
  const importFile = async (f: File | undefined) => {
    if (!f || importing) return;
    setImporting(true);
    setImportErr("");
    setImportNote("");
    // a .vl opens as a new project, a backup restores every project, a PDF
    // opens the page picker, SVG/images become a new project
    const r = await openDesignFile(f, "home");
    setImporting(false);
    if (r.error) setImportErr(r.error);
    if (r.note) setImportNote(r.note);
  };
  // localStorage holds ~5 MB per site: warn before saves start failing
  // re-measured when the project list changes (save, delete, restore)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const usage = useMemo(() => localStorageUsage(), [entries]);

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("All");
  // the gallery data is its own chunk; the list is empty for a moment on a cold load
  const templates = useTemplates();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (templates ?? []).filter((t) => {
      if (cat !== "All" && (t.category ?? "Classic") !== cat) return false;
      if (!q) return true;
      const hay = `${t.name} ${(t.tags ?? []).join(" ")} ${t.presetId}`.toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [templates, query, cat]);

  return (
    <MotionConfig reducedMotion="user">
      <Hero />
      <div className="vl-home">
      <motion.section id="vh-recent" className="vl-home-section" aria-label="Recent documents" variants={rise} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-60px" }}>
        <div className="vl-home-head">
          <h2 className="vl-home-h">Recently edited</h2>
          <button className="vl-btn" onClick={() => fileRef.current?.click()} disabled={importing} title="Open a PDF, Illustrator (PDF-compatible), SVG, image, .vl file or projects backup">
            {importing ? "Opening…" : "Open file…"}
          </button>
          {entries.length > 0 && (
            <button className="vl-btn" onClick={() => void downloadLibraryBackup().then((r) => (r.ok ? setImportNote(`backup of ${r.count} project${r.count === 1 ? "" : "s"} saved`) : setImportErr("backup not saved")))} title="Save every project in one file (browser storage can be cleared)">
              Back up all
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={OPEN_ACCEPT}
            hidden
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = ""; // the same file can be picked again
              void importFile(f);
            }}
          />
        </div>
        {importErr && <div className="vl-home-err" role="alert">{importErr}</div>}
        {importNote && <div className="vl-home-note" role="status">{importNote}</div>}
        {usage.ratio >= 0.8 && (
          <div className="vl-home-err" role="alert">
            Browser storage is {Math.min(100, Math.round(usage.ratio * 100))}% full — back up your projects and delete old ones before saves start failing.
          </div>
        )}
        {entries.length === 0 ? (
          <div className="vl-home-empty">
            No designs yet. <strong>Describe one above</strong>, start from a template below, or open a file from your device.
          </div>
        ) : (
          <div className="vl-home-row">
            {entries.map((e) => (
              <ProjectCard key={e.id} entry={e} onPreview={setProjectPreviewId} onDelete={setPendingDelete} />
            ))}
          </div>
        )}
      </motion.section>

      {toDelete && (
        <ConfirmDialog
          title="Are you sure you want to delete this?"
          message={`“${toDelete.title}” will be removed from your projects.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            deleteEntry(toDelete.id);
            setPendingDelete(null);
          }}
          onCancel={closeConfirm}
        />
      )}
      {projectPreviewId && <ProjectPreview id={projectPreviewId} onClose={closeProjectPreview} />}

      {trash && expired !== trash && (
        <div className="vl-home-toast" role="status">
          Deleted “{trash.entry.title}”
          <button className="vl-btn" onClick={undoDelete}>Undo</button>
        </div>
      )}

      <motion.section id="vh-templates" className="vl-home-section" aria-label="Templates" variants={rise} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-60px" }}>
        <h2 className="vl-home-h">Templates{templates ? ` · ${filtered.length}` : ""}</h2>
        <div className="vl-home-tools">
          <input
            className="vl-home-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search templates…"
            aria-label="Search templates"
          />
          <div className="vl-home-chips" role="tablist" aria-label="Template category">
            {CATS.map((c) => (
              <button
                key={c}
                role="tab"
                aria-selected={cat === c}
                className={`vl-chip${cat === c ? " active" : ""}`}
                onClick={() => setCat(c)}
              >
                {c.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        {!templates ? (
          <div className="vl-home-empty">Loading templates…</div>
        ) : filtered.length === 0 ? (
          <div className="vl-home-empty">No templates match — try another search or category.</div>
        ) : (
          <div className="vl-home-row">
            {filtered.map((t) => {
              const p = presetById(t.presetId);
              return (
                <article key={t.id} className="vl-home-card">
                  <LazyTemplateThumb t={t} onClick={() => setPreviewId(t.id)} />
                  <div className="vl-home-meta">
                    <span className="vl-home-title">{t.name}</span>
                    <span className="vl-menu-note">{p ? `${p.name} · ${p.w}×${p.h}` : ""}</span>
                    <div className="vl-home-card-actions">
                      <button className="vl-btn primary" onClick={() => setPreviewId(t.id)}>Preview</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </motion.section>

      {previewId && <TemplatePreview id={previewId} onClose={() => setPreviewId(null)} />}
      </div>
    </MotionConfig>
  );
}
