import { useEffect, useRef, useState } from "react";
import { Settings } from "lucide-react";
import { useSettings } from "../../settings/store";
import type { SettingKey } from "../../settings/schema";

const QUICK_TOGGLES: { key: SettingKey; label: string }[] = [
  { key: "canvas.grid", label: "Dot grid" },
  { key: "snap.objects", label: "Smart guides: objects" },
  { key: "snap.spacing", label: "Smart guides: spacing" },
  { key: "snap.nodes", label: "Node snapping" },
];

/** Gear button + quick menu: the toggles people flip often, then the full page. */
export default function SettingsMenu({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // the canvas must not also clear its selection
      setOpen(false);
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  const theme = values["appearance.theme"];

  return (
    <div className={`st-menu-wrap ${className}`} ref={ref} onKeyDown={(e) => { if (open) e.stopPropagation(); }}>
      <button
        className="vl-icon-btn"
        onClick={() => setOpen((v) => !v)}
        title="Settings (Ctrl+,)"
        aria-label="Settings"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Settings size={17} aria-hidden="true" />
      </button>
      {open && (
        <div className="st-menu" role="menu" aria-label="Quick settings">
          <div className="st-menu-label">Theme</div>
          <div className="st-seg" role="radiogroup" aria-label="Theme">
            {(["system", "dark", "light"] as const).map((t) => (
              <button key={t} role="radio" aria-checked={theme === t} className={`st-seg-btn${theme === t ? " active" : ""}`} onClick={() => set("appearance.theme", t)}>
                {t === "system" ? "System" : t === "dark" ? "Dark" : "Light"}
              </button>
            ))}
          </div>
          <div className="st-menu-sep" />
          {QUICK_TOGGLES.map((q) => (
            <button
              key={q.key}
              role="menuitemcheckbox"
              aria-checked={values[q.key] as boolean}
              className="st-menu-item"
              onClick={() => set(q.key, !values[q.key] as never)}
            >
              <span>{q.label}</span>
              <span className={`st-switch sm${values[q.key] ? " on" : ""}`} aria-hidden="true"><span /></span>
            </button>
          ))}
          <div className="st-menu-sep" />
          <button
            role="menuitem"
            className="st-menu-item st-menu-all"
            onClick={() => {
              setOpen(false);
              useSettings.getState().openSettings();
            }}
          >
            <span>All settings…</span>
            <kbd>Ctrl ,</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
