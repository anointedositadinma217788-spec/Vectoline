import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot, Brush, Download, Eye, Grid3x3, HardDrive, Images, Magnet, Palette, Pipette, RotateCcw, Search, Settings2, Type, Upload, X,
} from "lucide-react";
import { DEFAULTS, SECTIONS, SETTINGS, matchSetting, type SectionId, type SettingDef, type SettingKey } from "../../settings/schema";
import { useSettings } from "../../settings/store";
import { fetchProviders, setServerProvider, bustHealthCache, type ProvidersInfo } from "../../ai/client";
import { getStoredProvider, storeProvider, MODELS, type ProviderChoice } from "../../ai/provider-settings";
import { storageUsage } from "../../store/appStorage";
import { clearCache, formatSize } from "../../store/cleanup";
import PrismColorInput from "../PrismColor";
import { rangeFill } from "../rangeFill";
import PrismSelect from "../PrismSelect";

const ICONS: Record<SectionId, typeof Palette> = {
  appearance: Palette, canvas: Grid3x3, tools: Brush, text: Type, snapping: Magnet,
  eyedropper: Pipette, photos: Images, jimoo: Bot, storage: HardDrive, advanced: Settings2,
};

// ------------------------------------------------------------------ rows --

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`st-switch${on ? " on" : ""}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

function NumberControl({ def, value, onChange }: { def: Extract<SettingDef, { type: "number" }>; value: number; onChange: (v: number) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const commit = (raw: string) => {
    setTxt(null);
    const v = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(v)) onChange(v);
  };
  return (
    <div className="st-num">
      <input
        type="range" min={def.min} max={def.max} step={def.step} value={value} style={rangeFill(value, def.min, def.max)}
        aria-label={def.label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <label className="st-num-box">
        <input
          type="number" min={def.min} max={def.max} step={def.step}
          value={txt ?? String(value)}
          aria-label={`${def.label} value`}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setTxt(null);
          }}
        />
        {def.unit && <span>{def.unit}</span>}
      </label>
    </div>
  );
}

function ChoiceControl({ def, value, onChange }: { def: Extract<SettingDef, { type: "choice" }>; value: string; onChange: (v: string) => void }) {
  if (def.options.length > 4) {
    return (
      <PrismSelect className="st-select" value={value} aria-label={def.label} onChange={(e) => onChange(e.target.value)}>
        {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </PrismSelect>
    );
  }
  return (
    <div className="st-seg" role="radiogroup" aria-label={def.label}>
      {def.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} className={`st-seg-btn${value === o.value ? " active" : ""}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ColorControl({ def, value, onChange }: { def: Extract<SettingDef, { type: "color" }>; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const shown = value || (def.allowDefault ? "" : "#000000");
  return (
    <div className="st-color">
      {def.allowDefault && (
        <button className={`st-chip${value === "" ? " active" : ""}`} onClick={() => onChange("")}>{def.allowDefault}</button>
      )}
      {def.presets?.map((c) => (
        <button key={c} className={`st-dot${value === c ? " active" : ""}`} style={{ background: c }} title={c} aria-label={`Use ${c}`} onClick={() => onChange(c)} />
      ))}
      <PrismColorInput className="st-native" value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : "#7955e7"}
        aria-label={`${def.label}: custom colour`}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        className="st-hex" spellCheck={false} maxLength={7}
        value={txt ?? (shown || "default")}
        aria-label={`${def.label} hex`}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={(e) => {
          setTxt(null);
          const v = e.target.value.trim();
          if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
        }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      />
    </div>
  );
}

function SettingRow({ def }: { def: SettingDef }) {
  const value = useSettings((s) => s.values[def.key]);
  const set = useSettings((s) => s.set);
  const reset = useSettings((s) => s.reset);
  const changed = value !== DEFAULTS[def.key];
  const put = (v: unknown) => set(def.key, v as never);
  return (
    <div className={`st-row${changed ? " changed" : ""}`}>
      <div className="st-row-text">
        <div className="st-row-label">
          {def.label}
          {changed && <span className="st-changed" title="Changed from default" aria-label="changed" />}
        </div>
        {def.help && <div className="st-row-help">{def.help}</div>}
      </div>
      <div className="st-row-control">
        {def.type === "toggle" && <Switch on={value as boolean} onChange={put} label={def.label} />}
        {def.type === "number" && <NumberControl def={def} value={value as number} onChange={put} />}
        {def.type === "choice" && <ChoiceControl def={def} value={value as string} onChange={put} />}
        {def.type === "color" && <ColorControl def={def} value={value as string} onChange={put} />}
        <button
          className="st-reset"
          title="Restore default"
          aria-label={`Restore default for ${def.label}`}
          disabled={!changed}
          onClick={() => reset([def.key])}
        >
          <RotateCcw size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// -------------------------------------------------------- special panels --

const PROVIDERS: ProviderChoice[] = ["auto", "claude", "openai", "gemini", "nvidia", "groq"];

function JimooProvider() {
  const [choice, setChoice] = useState<ProviderChoice>(() => getStoredProvider());
  const [info, setInfo] = useState<ProvidersInfo | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchProviders().then((i) => { if (alive) setInfo(i); });
    const sync = (e: Event) => {
      const p = (e as CustomEvent<ProviderChoice>).detail;
      if (PROVIDERS.includes(p)) setChoice(p);
    };
    window.addEventListener("gimoo:provider-change", sync);
    return () => { alive = false; window.removeEventListener("gimoo:provider-change", sync); };
  }, []);
  // same path as the Jimoo panel's switch: local choice + server default
  const pick = (p: ProviderChoice) => {
    if (p === choice) return;
    setChoice(p);
    storeProvider(p);
    window.dispatchEvent(new CustomEvent("gimoo:provider-change", { detail: p }));
    setSaving(true);
    void setServerProvider(p).then((ok) => {
      setSaving(false);
      if (ok) {
        // the header pill reads /api/health: drop its 15s cache and tell it
        bustHealthCache();
        window.dispatchEvent(new CustomEvent("gimoo:provider-saved", { detail: p }));
        void fetchProviders().then((i) => i && setInfo(i));
      } else bustHealthCache();
    });
  };
  const status = (p: ProviderChoice) => {
    if (!info) return "";
    if (p === "auto") return info.available.gemini || info.available.groq || info.available.nvidia || info.available.openai || info.available.claude ? "Ready" : "Offline mode";
    return info.available[p] ? "Ready" : "Not set up";
  };
  return (
    <div className="st-row st-row-block">
      <div className="st-row-text">
        <div className="st-row-label">AI model{saving && <span className="st-saving">saving…</span>}</div>
        <div className="st-row-help">Which brain designs for you. Keys stay in <code>.env</code> on the server; this only picks among the ones that are set up.</div>
      </div>
      <div className="st-cards" role="radiogroup" aria-label="AI model">
        {PROVIDERS.map((p) => {
          const st = status(p);
          return (
            <button key={p} role="radio" aria-checked={choice === p} className={`st-card${choice === p ? " active" : ""}${st === "Not set up" ? " off" : ""}`} onClick={() => pick(p)}>
              <b>{MODELS[p].name}</b>
              <span>{MODELS[p].blurb}</span>
              {st && <em>{st}</em>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ActionRow({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="st-row">
      <div className="st-row-text">
        <div className="st-row-label">{label}</div>
        {help && <div className="st-row-help">{help}</div>}
      </div>
      <div className="st-row-control">{children}</div>
    </div>
  );
}

function PhotosExtras() {
  const [done, setDone] = useState(false);
  return (
    <ActionRow label="Recent searches" help="Searches remembered in the Photos tab.">
      <button className="st-btn" disabled={done} onClick={() => {
        try { localStorage.removeItem("vectoline.photos.recent.v1"); } catch { /* ignore */ }
        setDone(true);
      }}>
        {done ? "Cleared" : "Clear"}
      </button>
    </ActionRow>
  );
}

function StoragePanel() {
  const [usage, setUsage] = useState(() => storageUsage());
  const [site, setSite] = useState<number | null>(null);
  const [models, setModels] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const readSite = () => {
    void navigator.storage?.estimate?.().then((e) => setSite(typeof e.usage === "number" ? e.usage : null)).catch(() => setSite(null));
  };
  const refresh = () => {
    setUsage(storageUsage());
    readSite();
  };
  // the browser's whole-site figure arrives async (usage itself starts filled)
  useEffect(readSite, []);
  const pct = Math.min(100, Math.round(usage.ratio * 1000) / 10);
  return (
    <>
      <div className="st-row st-row-block">
        <div className="st-row-text">
          <div className="st-row-label">Projects &amp; chats</div>
          <div className="st-row-help">
            {formatSize(usage.chars)} of {formatSize(usage.budget)} used ({pct}%)
            {usage.mode === "local" && " — this browser can't use the larger storage, so the limit is about 5 MB"}
          </div>
          <div className={`st-meter${usage.ratio >= 0.8 ? " warn" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Project storage used">
            <span style={{ width: `${Math.max(pct, usage.chars > 0 ? 1 : 0)}%` }} />
          </div>
          {usage.writeErrors > 0 && <div className="st-row-help st-bad">Some saves couldn't reach the disk — back up your projects (Home › Back up) to be safe.</div>}
          {site !== null && <div className="st-row-help">All site data, including fonts and downloaded AI models: {formatSize(site)}</div>}
        </div>
      </div>
      <ActionRow label="Also remove AI cutout models" help="The background remover downloads its models (up to ~115 MB) once. Removing them frees the space; they download again the next time you remove a background.">
        <Switch on={models} onChange={setModels} label="Also remove AI cutout models" />
      </ActionRow>
      <ActionRow label="Clear cache" help="Removes leftover project files, chats of deleted projects and downloaded fonts (fetched again when used). Your projects, settings and brand kits are never touched.">
        <button
          className="st-btn"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setMsg(null);
            void clearCache({ models })
              .then((r) => {
                const parts = [
                  r.files ? `${r.files} leftover project file${r.files === 1 ? "" : "s"}` : "",
                  r.chats ? `${r.chats} old chat${r.chats === 1 ? "" : "s"}` : "",
                  r.caches ? `${r.caches} cache${r.caches === 1 ? "" : "s"}` : "",
                ].filter(Boolean);
                const freed = r.chars + (r.bytes ?? 0);
                setMsg({ ok: true, text: parts.length ? `Cleared ${parts.join(", ")}${freed > 0 ? ` — about ${formatSize(freed)} freed` : ""}.` : "Nothing to clear — storage is already tidy." });
              })
              .catch(() => setMsg({ ok: false, text: "Couldn't clear the cache — try again." }))
              .finally(() => {
                setBusy(false);
                refresh();
              });
          }}
        >
          {busy ? "Clearing…" : "Clear cache"}
        </button>
      </ActionRow>
      {msg && <div className={`st-msg${msg.ok ? "" : " bad"}`} role="status">{msg.text}</div>}
    </>
  );
}

function AdvancedPanel() {
  const exportFile = useSettings((s) => s.exportFile);
  const importFile = useSettings((s) => s.importFile);
  const reset = useSettings((s) => s.reset);
  const values = useSettings((s) => s.values);
  const changedCount = (Object.keys(DEFAULTS) as SettingKey[]).filter((k) => values[k] !== DEFAULTS[k]).length;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportFile(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vectorline-settings.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg({ ok: true, text: `Saved ${changedCount} customised setting${changedCount === 1 ? "" : "s"}.` });
  };

  return (
    <>
      <ActionRow label="Back up settings" help={`Download your setup as a file (${changedCount} customised).`}>
        <button className="st-btn" onClick={download}><Download size={14} aria-hidden="true" /> Export</button>
      </ActionRow>
      <ActionRow label="Restore settings" help="Load a settings file. Anything not in the file goes back to its default.">
        <button className="st-btn" onClick={() => fileRef.current?.click()}><Upload size={14} aria-hidden="true" /> Import</button>
        <input
          ref={fileRef} type="file" accept="application/json,.json" hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 200_000) { setMsg({ ok: false, text: "That file is too large to be a settings file." }); return; }
            const r = importFile(await f.text());
            setMsg(r.ok
              ? { ok: true, text: `Restored ${r.applied} setting${r.applied === 1 ? "" : "s"}${r.skipped ? ` (${r.skipped} unknown or invalid skipped)` : ""}.` }
              : { ok: false, text: r.error });
          }}
        />
      </ActionRow>
      <ActionRow label="Reset everything" help="Every setting back to its default. Your designs are not touched.">
        <button
          className={`st-btn${confirm ? " danger" : ""}`}
          disabled={changedCount === 0 && !confirm}
          onBlur={() => setConfirm(false)}
          onClick={() => {
            if (!confirm) { setConfirm(true); return; }
            reset();
            setConfirm(false);
            setMsg({ ok: true, text: "All settings are back to their defaults." });
          }}
        >
          {confirm ? "Click again to reset" : "Reset all"}
        </button>
      </ActionRow>
      {msg && <div className={`st-msg${msg.ok ? "" : " bad"}`} role="status">{msg.text}</div>}
    </>
  );
}

function SectionBody({ id, defs }: { id: SectionId; defs: SettingDef[] }) {
  return (
    <>
      {id === "jimoo" && <JimooProvider />}
      {defs.map((d) => <SettingRow key={d.key} def={d} />)}
      {id === "photos" && <PhotosExtras />}
      {id === "storage" && <StoragePanel />}
      {id === "advanced" && <AdvancedPanel />}
    </>
  );
}

// ------------------------------------------------------------------ page --

export default function SettingsPage() {
  const section = useSettings((s) => s.section);
  const close = useSettings((s) => s.closeSettings);
  const values = useSettings((s) => s.values);
  const reset = useSettings((s) => s.reset);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // focus the search on open; give focus back to where it was on close
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    searchRef.current?.focus();
    return () => prev?.focus?.({ preventScroll: true });
  }, []);

  // Esc closes (capture phase: the canvas must not also clear its selection)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (query) setQuery("");
      else close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [query, close]);

  const searching = query.trim().length > 0;
  const results = useMemo(() => SETTINGS.filter((d) => matchSetting(d, query)), [query]);
  const changedIn = (id: SectionId) =>
    SETTINGS.filter((d) => d.section === id && values[d.key] !== DEFAULTS[d.key]).length;
  const meta = SECTIONS.find((s) => s.id === section)!;
  const sectionDefs = SETTINGS.filter((d) => d.section === section);
  const sectionChanged = sectionDefs.filter((d) => values[d.key] !== DEFAULTS[d.key]).map((d) => d.key);

  return (
    <div
      ref={rootRef}
      className="st-page"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      tabIndex={-1}
      // keys typed here never reach the canvas shortcuts (they listen on window)
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header className="st-head">
        <h1>Settings</h1>
        <label className="st-search">
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchRef}
            value={query}
            placeholder="Search settings…"
            aria-label="Search settings"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && <button className="st-search-clear" aria-label="Clear search" onClick={() => { setQuery(""); searchRef.current?.focus(); }}><X size={13} aria-hidden="true" /></button>}
        </label>
        <button className="st-close" onClick={close} aria-label="Close settings" title="Close (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="st-body">
        <nav className="st-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => {
            const Icon = ICONS[s.id];
            const n = changedIn(s.id);
            return (
              <button
                key={s.id}
                className={`st-nav-item${!searching && s.id === section ? " active" : ""}`}
                aria-label={s.label}
                title={s.label}
                aria-current={!searching && s.id === section ? "page" : undefined}
                onClick={() => {
                  setQuery("");
                  useSettings.getState().openSettings(s.id);
                  contentRef.current?.scrollTo({ top: 0 });
                }}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{s.label}</span>
                {n > 0 && <em title={`${n} changed`}>{n}</em>}
              </button>
            );
          })}
        </nav>

        <main className="st-content" ref={contentRef}>
          {searching ? (
            <>
              <div className="st-title"><h2>Results for “{query.trim()}”</h2></div>
              {results.length === 0 && <div className="st-empty"><Eye size={18} aria-hidden="true" /> No settings match — try another word.</div>}
              {SECTIONS.filter((s) => results.some((d) => d.section === s.id)).map((s) => (
                <section key={s.id} className="st-group">
                  <h3>{s.label}</h3>
                  {results.filter((d) => d.section === s.id).map((d) => <SettingRow key={d.key} def={d} />)}
                </section>
              ))}
            </>
          ) : (
            <>
              <div className="st-title">
                <div>
                  <h2>{meta.label}</h2>
                  <p>{meta.blurb}</p>
                </div>
                {sectionChanged.length > 0 && (
                  <button className="st-btn" onClick={() => reset(sectionChanged)}>
                    <RotateCcw size={13} aria-hidden="true" /> Reset section
                  </button>
                )}
              </div>
              <section className="st-group">
                <SectionBody id={section} defs={sectionDefs} />
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
