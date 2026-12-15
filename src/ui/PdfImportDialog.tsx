// PDF / Illustrator import: page picker → conversion with progress → report.
// Lazy chunk (with pdf.js): only loaded when a PDF is opened.
import { useCallback, useEffect, useRef, useState } from "react";
import { usePdfImport } from "../fileengine/importState";
import type { Detection } from "../fileengine/detect";
import { PdfOpenError, PDF_MAX_BYTES } from "../fileengine/pdf/pdfjs";
import {
  openPdfSession, pageThumbnail, importPdfPages, addPdfProjects, MAX_PDF_PAGES_PER_IMPORT,
  type PdfSession, type ImportMode, type ImportProgress, type PageReport,
} from "../fileengine/pdf/importPdf";
import { useLibrary } from "../store/library";

type Phase =
  | { k: "opening" }
  | { k: "password"; wrong: boolean }
  | { k: "pick" }
  | { k: "working"; p: ImportProgress | null }
  | { k: "done"; reports: PageReport[]; added: number }
  | { k: "error"; msg: string };

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Report({ r }: { r: PageReport }) {
  const c = r.counts;
  const subs = r.fonts.filter((f) => f.match !== "exact");
  return (
    <div className="vl-pdfimp-report">
      <div className="vl-pdfimp-report-head">
        <b>{r.title}</b>
        <span className="vl-menu-note">{r.w}×{r.h} · {plural(r.objects, "object")}</span>
      </div>
      {r.mode === "flat" ? (
        <p>Imported as one flat page image (not editable).</p>
      ) : c && (
        <ul>
          <li>{plural(c.textBlocks, "editable text box", "editable text boxes")}{c.textChars ? ` (${c.textChars} characters)` : ""}</li>
          <li>{plural(c.vectors, "vector shape")}{c.gradients ? `, ${plural(c.gradients, "gradient")}` : ""}{c.frames ? `, ${plural(c.frames, "clip frame")}` : ""}</li>
          {c.images > 0 && <li>{plural(c.images, "image")}</li>}
          {r.tiles.length > 0 && (
            <li>
              {plural(c.tiles, "flattened area")} (not editable): {r.tiles.map(([why, n]) => `${why}${n > 1 ? ` ×${n}` : ""}`).join(", ")}
            </li>
          )}
        </ul>
      )}
      {subs.length > 0 && (
        <div className="vl-pdfimp-fonts">
          <div className="vl-menu-group">Font substitutions</div>
          {subs.slice(0, 8).map((f) => (
            <div key={`${f.pdfName}→${f.family}${f.weight}`} className="vl-menu-note">
              {f.pdfName || "unnamed font"} → {f.family} {f.weight}{f.italic ? " (italic shown upright)" : ""} · {f.match === "similar" ? "metric-compatible / similar" : "fallback"}
            </div>
          ))}
          {subs.length > 8 && <div className="vl-menu-note">…and {subs.length - 8} more</div>}
        </div>
      )}
      {r.warnings.length > 0 && (
        <ul className="vl-pdfimp-warn">
          {r.warnings.slice(0, 8).map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      <div className="vl-menu-note">
        {r.visualMatch === null
          ? "Visual match: not measured (page too large or not supported here)"
          : `Visual match: ${pct(r.visualMatch)} (pixel comparison with the PDF's own render; editability is listed above)`}
      </div>
    </div>
  );
}

function PdfImportPanel({ file, detection, onClose }: { file: File; detection: Detection; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>({ k: "opening" });
  const [session, setSession] = useState<PdfSession | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<ImportMode>("editable");
  const [password, setPassword] = useState("");
  const bytes = useRef<Uint8Array | null>(null);
  const abort = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<PdfSession | null>(null);

  const open = useCallback(async (pw?: string) => {
    setPhase({ k: "opening" });
    try {
      if (!bytes.current) {
        if (file.size > PDF_MAX_BYTES) throw new PdfOpenError("This PDF is larger than 200 MB, too big to open in the browser.", "too-large");
        bytes.current = new Uint8Array(await file.arrayBuffer());
      }
      const s = await openPdfSession(bytes.current, file.name, pw);
      sessionRef.current = s;
      setSession(s);
      setSelected(new Set(s.pageCount <= 10 ? s.pages.map((p) => p.index) : [0]));
      setPhase({ k: "pick" });
    } catch (e) {
      if (e instanceof PdfOpenError && (e.code === "password" || e.code === "bad-password")) {
        setPhase({ k: "password", wrong: e.code === "bad-password" });
      } else {
        setPhase({ k: "error", msg: e instanceof Error ? e.message : "Couldn't read this PDF." });
      }
    }
  }, [file]);

  useEffect(() => {
    void open();
    return () => {
      abort.current?.abort();
      sessionRef.current?.close();
    };
  }, [open]);

  // thumbnails, one at a time, for the first pages
  useEffect(() => {
    if (!session || phase.k !== "pick") return;
    let live = true;
    void (async () => {
      for (const p of session.pages.slice(0, 60)) {
        if (!live) return;
        if (thumbs[p.index]) continue;
        try {
          const t = await pageThumbnail(session, p.index);
          if (live) setThumbs((m) => ({ ...m, [p.index]: t }));
        } catch {
          // a page that can't render still lists (size only)
        }
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, phase.k]);

  const cancel = useCallback(() => {
    if (phase.k === "working") {
      abort.current?.abort();
      return;
    }
    onClose();
  }, [phase.k, onClose]);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
        return;
      }
      // typing in the password field is the dialog's own input
      const t = e.target as HTMLElement | null;
      if (t && panel.current?.contains(t) && t.tagName === "INPUT") return;
      // modal: no key reaches the canvas shortcuts behind it
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      back?.focus?.();
    };
  }, [cancel]);

  const run = async () => {
    if (!session || selected.size === 0) return;
    const ac = new AbortController();
    abort.current = ac;
    setPhase({ k: "working", p: null });
    try {
      const indices = [...selected].sort((a, b) => a - b).slice(0, MAX_PDF_PAGES_PER_IMPORT);
      const res = await importPdfPages(session, indices, { mode, signal: ac.signal, onProgress: (p) => setPhase({ k: "working", p }) });
      if (ac.signal.aborted) throw new DOMException("cancelled", "AbortError");
      // the open design goes to the library first, or its edits are lost
      if (useLibrary.getState().view === "editor" && !useLibrary.getState().stashCanvas()) {
        setPhase({ k: "error", msg: "Couldn't save the open design first: browser storage is full. Nothing was imported." });
        return;
      }
      const added = addPdfProjects(res);
      setPhase({ k: "done", reports: res.reports, added });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        setPhase({ k: "pick" });
        return;
      }
      setPhase({ k: "error", msg: e instanceof Error ? `Import failed: ${e.message}` : "Import failed." });
    } finally {
      abort.current = null;
    }
  };

  const toggle = (i: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else if (n.size < MAX_PDF_PAGES_PER_IMPORT) n.add(i);
      return n;
    });

  const isAi = detection.format === "ai";
  return (
    <>
      <div className="vl-export-scrim" onClick={phase.k === "working" ? undefined : cancel} />
      <div ref={panel} tabIndex={-1} className="vl-export vl-pdfimp" role="dialog" aria-modal="true" aria-label={`Open ${detection.label}`}>
        <div className="vl-export-title">
          Open {isAi ? "Illustrator file" : "PDF"}
          <span className="vl-menu-note" title={file.name}>{file.name.length > 34 ? `${file.name.slice(0, 31)}…` : file.name}</span>
        </div>

        {phase.k === "opening" && <div className="vl-pdfimp-status" aria-busy="true">Inspecting file…</div>}

        {phase.k === "password" && (
          <form
            className="vl-pdfimp-pw"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) void open(password);
            }}
          >
            <p>This PDF is password-protected. Enter its password to open it; it stays on this device.</p>
            <input
              type="password"
              autoFocus
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-label="PDF password"
              className="vl-pdfimp-input"
            />
            {phase.wrong && <div className="vl-export-error">That password isn't right.</div>}
            <div className="vl-export-actions">
              <button type="button" className="vl-btn" onClick={onClose}>Cancel</button>
              <button type="submit" className="vl-btn primary" disabled={!password}>Open</button>
            </div>
          </form>
        )}

        {phase.k === "pick" && session && (
          <>
            {isAi && (
              <p className="vl-pdfimp-note">
                Opened through the file's PDF compatibility data. Illustrator-only features (live effects, symbols, multiple artboards beyond the saved pages) come in as they were saved to PDF.
              </p>
            )}
            {session.looksScanned && (
              <p className="vl-pdfimp-note">
                This looks like a scanned page: its text is part of an image, so it imports as an image. Text recognition isn't available yet.
              </p>
            )}
            <div className="vl-menu-group">
              Pages · {selected.size} of {session.pageCount} selected
              {session.pageCount > 1 && (
                <>
                  {" "}·{" "}
                  <button className="vl-pdfimp-link" onClick={() => setSelected(new Set(session.pages.slice(0, MAX_PDF_PAGES_PER_IMPORT).map((p) => p.index)))}>all</button>
                  {" "}·{" "}
                  <button className="vl-pdfimp-link" onClick={() => setSelected(new Set())}>none</button>
                </>
              )}
            </div>
            <div className="vl-pdfimp-pages" role="listbox" aria-multiselectable="true" aria-label="Pages to import">
              {session.pages.map((p) => (
                <button
                  key={p.index}
                  role="option"
                  aria-selected={selected.has(p.index)}
                  className={`vl-pdfimp-page${selected.has(p.index) ? " on" : ""}`}
                  onClick={() => toggle(p.index)}
                  title={`Page ${p.index + 1} · ${p.label}`}
                >
                  <span className="vl-pdfimp-thumb" style={{ aspectRatio: `${p.w} / ${p.h}` }}>
                    {thumbs[p.index] && <img src={thumbs[p.index]} alt="" draggable={false} />}
                  </span>
                  <span className="vl-pdfimp-cap">{p.index + 1} · {p.label}</span>
                </button>
              ))}
            </div>
            {session.pageCount > session.pages.length && (
              <div className="vl-menu-note">Only the first {session.pages.length} pages are listed.</div>
            )}
            <div className="vl-menu-group">Import as</div>
            <div className="vl-export-formats vl-pdfimp-modes">
              <button className={`vl-size-btn${mode === "editable" ? " active" : ""}`} aria-pressed={mode === "editable"} onClick={() => setMode("editable")}>
                Editable layers
              </button>
              <button className={`vl-size-btn${mode === "flat" ? " active" : ""}`} aria-pressed={mode === "flat"} onClick={() => setMode("flat")}>
                Flat page image
              </button>
            </div>
            <div className="vl-menu-note vl-pdfimp-hint">
              {mode === "editable"
                ? "Text, shapes and images become editable objects. Effects the editor can't rebuild (soft masks, patterns…) become small flattened areas, listed in the report."
                : "Each page becomes one image: looks exactly like the PDF, nothing inside is editable."}
              {selected.size > 1 ? ` Each page becomes its own project.` : ""}
            </div>
            <div className="vl-export-actions">
              <button className="vl-btn" onClick={onClose}>Cancel</button>
              <button className="vl-btn primary" onClick={() => void run()} disabled={selected.size === 0}>
                Import {selected.size > 1 ? `${selected.size} pages` : "page"}
              </button>
            </div>
          </>
        )}

        {phase.k === "working" && (
          <div className="vl-pdfimp-status" aria-live="polite">
            <div>{phase.p ? `${phase.p.stage}… page ${phase.p.pageIndex + 1}${phase.p.of > 1 ? ` (${phase.p.page} of ${phase.p.of})` : ""}` : "Starting…"}</div>
            <div className="vl-pdfimp-bar"><i style={{ width: phase.p ? `${Math.round(((phase.p.page - 1) / phase.p.of) * 100 + 100 / phase.p.of / 2)}%` : "4%" }} /></div>
            <div className="vl-export-actions">
              <button className="vl-btn" onClick={cancel}>Cancel</button>
            </div>
          </div>
        )}

        {phase.k === "done" && (
          <>
            <div className="vl-pdfimp-status">
              {phase.added === phase.reports.length
                ? `${plural(phase.added, "project")} created${phase.added > 1 ? " (the first is open)" : ""}.`
                : `${phase.added} of ${phase.reports.length} pages were added: the library or browser storage is full.`}
            </div>
            <div className="vl-pdfimp-reports">
              {phase.reports.map((r) => <Report key={r.index} r={r} />)}
            </div>
            <div className="vl-export-actions">
              <button className="vl-btn primary" onClick={onClose}>Done</button>
            </div>
          </>
        )}

        {phase.k === "error" && (
          <>
            <div className="vl-export-error" role="alert">{phase.msg}</div>
            <div className="vl-export-actions">
              <button className="vl-btn" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export default function PdfImportDialog() {
  const file = usePdfImport((s) => s.file);
  const detection = usePdfImport((s) => s.detection);
  const close = usePdfImport((s) => s.close);
  if (!file || !detection) return null;
  // keyed by file: a second open starts fresh
  return <PdfImportPanel key={`${file.name}|${file.size}|${file.lastModified}`} file={file} detection={detection} onClose={close} />;
}
