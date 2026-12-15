import { useEffect, useRef, useState } from "react";
import Logo from "./brand/Logo";
import { flashStatus, useDoc } from "../store/doc";
import { objectsToSVG } from "../canvas/export";
import ExportDialog from "./ExportDialog";
import { autosaveLocked, backupWithStatus, downloadQuarantinedAutosave, goHomeSafe, hasAutosaveBackup, saveProject, saveVLFile } from "../store/persist";
import { openDesignFile } from "../fileengine/open";
import { OPEN_ACCEPT } from "../fileengine/detect";
import { GROUP_LABEL, PRESET_GROUPS, PRESETS, presetById, presetPage, withPrint } from "../canvas/templates/presets";
import { presetDim } from "../canvas/printSize";
import { fitObjectsToPage } from "../canvas/fitToPage";
import PageSizePanel, { type ChosenPage } from "./PageSizePanel";
import { useTemplates } from "../canvas/templates/load";
import { buildTemplate, trackTemplatePhotos } from "../canvas/templates/prepare";
import { useLibrary } from "../store/library";
import { ChevronDown, Code2, Download, House, Menu as MenuIcon, Moon, PanelRight, PanelRightClose, Redo2, Sun, Undo2 } from "lucide-react";
import { useViewport } from "./viewport";
import { toggleTheme, useTheme } from "./theme";
import SettingsMenu from "./settings/SettingsMenu";
import { copyText } from "./copyText";

type Menu = null | "file" | "templates" | "size";

export default function TopBar() {
  const canUndo = useDoc((s) => s.past.length > 0);
  const canRedo = useDoc((s) => s.future.length > 0);
  // a second finger on Undo mid-drag would rewind under the live gesture,
  // whose release then pushes the pre-undo snapshot (redo lost)
  const undo = () => { if (!useDoc.getState().gestureActive) useDoc.getState().undo(); };
  const redo = () => { if (!useDoc.getState().gestureActive) useDoc.getState().redo(); };
  const count = useDoc((s) => s.objects.length);
  const page = useDoc((s) => s.page);
  const dirty = useDoc((s) => s.dirty);
  const title = useLibrary((s) => (s.openId ? s.entries.find((e) => e.id === s.openId)?.title : undefined)) || "Untitled project";
  // Ctrl+S feedback: "saved" shows for 2s after each save
  const savedAt = useLibrary((s) => s.savedAt);
  const [savedShownFor, setSavedShownFor] = useState(0);
  useEffect(() => {
    if (!savedAt) return;
    const t = window.setTimeout(() => setSavedShownFor(savedAt), 2000);
    return () => window.clearTimeout(t);
  }, [savedAt]);
  const justSaved = savedAt > 0 && savedShownFor !== savedAt;
  const [menu, setMenu] = useState<Menu>(null);
  // the size menu can open from the artboard chip (centre) or the File menu
  const [atChip, setAtChip] = useState(false);
  // the template list loads when its menu first opens (own chunk)
  const templates = useTemplates(menu === "templates");
  const [showExport, setShowExport] = useState(false);
  // Canvas size…: carry the design to the new size (default) or keep it in place
  const [scaleDesign, setScaleDesign] = useState(true);
  // size menu: which preset group is showing (opens on the current page's)
  const [sizeTab, setSizeTab] = useState<(typeof PRESET_GROUPS)[number]>("Print");
  const fileRef = useRef<HTMLInputElement>(null);
  const theme = useTheme();
  // phone shell: a compact bar (menu, name, undo/redo, export); Home, SVG,
  // theme and Settings live in the phone's More sheet instead
  const phone = useViewport().mode === "phone";
  const dockOpen = useDoc((s) => s.dockOpen);

  const close = () => setMenu(null);

  const copy = async () => {
    const st = useDoc.getState();
    const svg = objectsToSVG(st.objects, st.page);
    if (await copyText(svg)) flashStatus("SVG copied", 2000);
    else flashStatus("clipboard blocked by browser", 3000);
  };

  /** one undo step: the page, and (when asked) the design scaled + centred onto it */
  const resizeTo = (next: ChosenPage) => {
    const st = useDoc.getState();
    const page = { ...st.page, ...next, print: next.print };
    if (!page.print) delete page.print;
    if (scaleDesign && st.objects.length > 0 && (next.w !== st.page.w || next.h !== st.page.h)) {
      st.commitProject(page, fitObjectsToPage(st.objects, st.page, next), true);
      useDoc.setState({ selection: [] });
    } else {
      st.setPage(page);
    }
    close();
  };

  const applyPreset = (id: string) => {
    const p = presetById(id);
    if (p) resizeTo(presetPage(p));
  };

  const applyTemplate = async (id: string) => {
    const t = templates?.find((x) => x.id === id);
    if (!t) return;
    const p = presetById(t.presetId);
    if (!p) return;
    close();
    // fonts first: the template measures its text with the real faces
    const objects = (await buildTemplate(t))?.objects ?? t.build(p.w, p.h);
    if (!useLibrary.getState().stashCanvas()) return;
    useDoc.getState().applyTemplate(presetPage(p), objects);
    trackTemplatePhotos(objects);
  };

  const newBlank = () => {
    if (useLibrary.getState().stashCanvas()) useDoc.getState().newDoc();
    close();
  };

  const openSize = () => {
    setSizeTab(presetById(useDoc.getState().page.presetId)?.group ?? "Print");
    setMenu("size");
  };
  const pageDim = presetDim(withPrint(page));

  return (
    <header className={`vl-top${phone ? " compact" : ""}`}>
      {phone ? (
        <button
          className={`vl-icon-btn${menu ? " active" : ""}`}
          onClick={() => setMenu(menu ? null : "file")}
          aria-label="File menu"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
        >
          <MenuIcon size={20} aria-hidden="true" />
        </button>
      ) : (
        <button
          className={`vl-wordmark-btn${menu ? " active" : ""}`}
          onClick={() => { setAtChip(false); setMenu(menu ? null : "file"); }}
          aria-haspopup="menu"
          aria-expanded={menu !== null && !atChip}
          aria-label="Vectorline file menu"
        >
          <Logo size={24} />
          <ChevronDown className="vl-wordmark-caret" size={14} aria-hidden="true" />
        </button>
      )}
      <span className="vl-project" title={`${page.name} · ${pageDim} · ${count} object${count === 1 ? "" : "s"}`}>
        <span className="vl-project-name">{title}</span>
        <span className="vl-project-sep" aria-hidden="true">/</span>
        <span className={`vl-project-state${dirty && !justSaved ? " saving" : ""}`} role="status">{justSaved ? "Saved" : dirty ? "Saving…" : "All changes saved"}</span>
      </span>
      {!phone && (
        <button
          type="button"
          className={`vl-size-chip${menu === "size" && atChip ? " open" : ""}`}
          onClick={() => {
            if (menu === "size" && atChip) return close();
            setAtChip(true);
            openSize();
          }}
          aria-haspopup="menu"
          aria-expanded={menu === "size" && atChip}
          title="Canvas size"
        >
          {page.presetId !== "custom" && <span className="vl-size-chip-name">{page.name}</span>}
          <span className="vl-size-chip-dim" title={`canvas ${page.w} × ${page.h} px`}>{pageDim}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}

      {menu && (
        <>
          <div className="vl-menu-scrim" onClick={close} />
          <div className={`vl-menu${atChip && menu === "size" ? " at-chip" : ""}${menu === "size" ? " vl-size-menu" : ""}`} role="menu" aria-label={atChip && menu === "size" ? "Canvas size" : "File menu"}>
            {menu === "file" && (
              <>
                <button className="vl-menu-item" role="menuitem" onClick={newBlank}>
                  New blank page <span className="vl-menu-note">keeps size</span>
                </button>
                <button className="vl-menu-item" role="menuitem" onClick={() => { saveProject(); close(); }}>
                  Save <span className="vl-menu-note">Ctrl+S</span>
                </button>
                <button className="vl-menu-item" role="menuitem" onClick={() => { void saveVLFile(); close(); }}>
                  Save .vl file <span className="vl-menu-note">Ctrl+Shift+S</span>
                </button>
                <button className="vl-menu-item" role="menuitem" onClick={() => fileRef.current?.click()}>
                  Open file… <span className="vl-menu-note">PDF, AI, SVG, image, .vl</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={OPEN_ACCEPT}
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    // every importer stashes the open canvas before replacing it
                    const r = await openDesignFile(f, "editor");
                    if (r.error) flashStatus(r.error, 4000);
                    else if (r.note) flashStatus(r.note, 3000);
                    close();
                  }}
                />
                {(autosaveLocked() || hasAutosaveBackup()) && (
                  <button className="vl-menu-item" role="menuitem" onClick={() => { void downloadQuarantinedAutosave(); close(); }}>
                    Recover old autosave… <span className="vl-menu-note">download</span>
                  </button>
                )}
                <button
                  className="vl-menu-item"
                  role="menuitem"
                  title="One file with every project — browser storage can be cleared, this keeps them safe"
                  onClick={() => {
                    void backupWithStatus();
                    close();
                  }}
                >
                  Back up all projects <span className="vl-menu-note">one file</span>
                </button>
                <button className="vl-menu-item" role="menuitem" onClick={() => setMenu("templates")}>
                  New from template <span>▸</span>
                </button>
                <button className="vl-menu-item" role="menuitem" onClick={openSize}>
                  Canvas size… <span className="vl-menu-note">{pageDim}</span>
                </button>
                <div className="vl-menu-sep" />
                <button
                  className="vl-menu-item"
                  role="menuitem"
                  onClick={() => { void goHomeSafe(); close(); }}
                  title="Autosaves this project and returns to the home page"
                >
                  Go to home page <span className="vl-menu-note">autosaves</span>
                </button>
              </>
            )}
            {menu === "templates" && (
              <>
                <button className="vl-menu-item back" role="menuitem" onClick={() => setMenu("file")}>◂ BACK</button>
                <div className="vl-menu-note" style={{ padding: "6px 10px" }}>{templates ? `${templates.length} templates · newest first` : "loading templates…"}</div>
                {(["Social", "Marketing", "Business", "E-commerce", "Events", "Personal", "Print", "Web", "Entertainment", "Niche", "Classic"] as const).map((group) => {
                  const items = (templates ?? []).filter((t) => (t.category ?? "Classic") === group);
                  if (items.length === 0) return null;
                  return (
                    <div key={group}>
                      <div className="vl-menu-sep" />
                      <div className="vl-menu-group">{group.toUpperCase()} · {items.length}</div>
                      {items.map((t) => {
                        const p = presetById(t.presetId);
                        return (
                          <button key={t.id} className="vl-menu-item" role="menuitem" onClick={() => void applyTemplate(t.id)}>
                            {t.name.toUpperCase()}
                            <span className="vl-menu-note">{p ? `${p.w}×${p.h}` : ""}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </>
            )}
            {menu === "size" && (
              <>
                <button className="vl-menu-item back" role="menuitem" onClick={() => setMenu("file")}>◂ BACK</button>
                <div className="vl-menu-sep" />
                <div className="vl-size-panes">
                  <div className="vl-size-presets">
                    <label className="ps-check vl-size-scale">
                      <input type="checkbox" checked={scaleDesign} onChange={(e) => setScaleDesign(e.target.checked)} />
                      <span>Scale my design to fit the new size</span>
                    </label>
                    <div className="vl-size-tabs" role="tablist" aria-label="Size groups">
                      {PRESET_GROUPS.map((g) => (
                        <button key={g} type="button" role="tab" aria-selected={sizeTab === g} className={`vl-size-tab${sizeTab === g ? " on" : ""}`} onClick={() => setSizeTab(g)}>
                          {GROUP_LABEL[g]}
                        </button>
                      ))}
                    </div>
                    <div className="vl-size-grid">
                      {PRESETS.filter((p) => p.group === sizeTab).map((p) => (
                        <button
                          key={p.id}
                          className={`vl-size-btn${page.presetId === p.id ? " active" : ""}`}
                          onClick={() => applyPreset(p.id)}
                          title={`${presetDim(p)} · canvas ${p.w}×${p.h} px`}
                        >
                          <span className="vl-size-name">{p.name}</span>
                          <span className="vl-size-dim">{presetDim(p)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="vl-size-custom-pane">
                    <PageSizePanel key={`${page.w}x${page.h}`} initial={withPrint(page)} compare={withPrint(page)} applyLabel="Resize" onApply={(p) => resizeTo(p)} />
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div className="vl-top-spacer" />
      {/* desktop: Undo/Redo float over the canvas (HistoryPill) */}
      {phone && (
      <div className="vl-top-group" role="group" aria-label="History">
        <button className="vl-icon-btn" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo2 size={16} aria-hidden="true" />
        </button>
        <button className="vl-icon-btn" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Y)" aria-label="Redo">
          <Redo2 size={16} aria-hidden="true" />
        </button>
      </div>
      )}
      {!phone && (
        <>
          <button
            className="vl-icon-btn"
            onClick={() => void goHomeSafe()}
            title="Home — autosaves this project"
            aria-label="Home"
          >
            <House size={16} aria-hidden="true" />
          </button>
          <button className="vl-icon-btn" onClick={copy} title="Copy the page as SVG code" aria-label="Copy SVG code">
            <Code2 size={16} aria-hidden="true" />
          </button>
          <button
            className="vl-icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <SettingsMenu />
          <button
            className="vl-icon-btn"
            onClick={() => useDoc.getState().setDockOpen(!dockOpen)}
            title={dockOpen ? "Hide the side panel" : "Show the side panel"}
            aria-label={dockOpen ? "Hide side panel" : "Show side panel"}
            aria-pressed={dockOpen}
          >
            {dockOpen ? <PanelRightClose size={16} aria-hidden="true" /> : <PanelRight size={16} aria-hidden="true" />}
          </button>
        </>
      )}
      <button
        className="vl-btn primary vl-export-btn"
        onClick={() => setShowExport(true)}
        title="Export as PDF, PNG or JPEG"
        aria-label="Export"
      >
        <Download size={15} aria-hidden="true" />
        {!phone && "Export"}
      </button>
      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
    </header>
  );
}
