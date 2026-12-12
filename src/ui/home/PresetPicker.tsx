// Liquid-glass size picker for the home composer: "Design type" (choose the
// page the brief is built on) and "+" (start a blank project). Two panes so it
// fits a laptop screen without scrolling: presets on the left behind group
// tabs (Print / Flex & banners / Social / Web), each with a true-ratio page
// thumbnail, the name and its size; the custom size (footer) always visible
// on the right. A listbox: arrows move, Enter/Space picks, Escape closes and
// returns focus to the trigger.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, Sparkles } from "lucide-react";
import { GROUP_LABEL, PRESET_GROUPS as GROUPS, PRESETS, type PagePreset } from "../../canvas/templates/presets";
import { presetDim } from "../../canvas/printSize";

const GROUP_NOTE: Record<(typeof GROUPS)[number], string> = {
  Print: "Paper & cards",
  Large: "Sold by the foot",
  Social: "Posts, stories, covers",
  Web: "Screens & brand",
};

/** Page silhouette at its real aspect ratio inside a 30×30 box. */
function Ratio({ w, h }: { w: number; h: number }) {
  const k = 26 / Math.max(w, h);
  return (
    <span className="vh-pp-ratio" aria-hidden="true">
      <span style={{ width: Math.max(6, Math.round(w * k)), height: Math.max(6, Math.round(h * k)) }} />
    </span>
  );
}

export default function PresetPicker({
  label,
  selected,
  auto,
  onPick,
  onClose,
  footer,
}: {
  label: string;
  selected: string | null;
  /** show the "Let Jimoo choose" option (value "auto") */
  auto?: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId();
  // open on the group holding the current pick (Print otherwise)
  const [tab, setTab] = useState<(typeof GROUPS)[number]>(() => PRESETS.find((p) => p.id === selected)?.group ?? "Print");

  // focus the selected option (or the first) when opened
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? el.querySelector<HTMLElement>('[role="option"]');
    target?.focus({ preventScroll: true });
    // the composer can sit low on the page: bring the whole picker into view
    // rather than leave its bottom (the custom size) below the fold
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8 || r.top < 0) {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
  }, []);

  // tabs: arrows / Home / End move between them (automatic activation)
  const tabKey = (e: React.KeyboardEvent, i: number) => {
    const n = GROUPS.length;
    const j = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    setTab(GROUPS[j]);
    ref.current?.querySelectorAll<HTMLElement>('[role="tab"]')[j]?.focus();
  };

  const move = (e: React.KeyboardEvent) => {
    const opts = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const i = opts.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = Math.min(opts.length - 1, i + 1);
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = opts.length - 1;
    if (next >= 0) {
      e.preventDefault();
      opts[next].focus();
    }
  };

  const option = (id: string, body: ReactNode, title?: string) => (
    <button
      key={id}
      type="button"
      role="option"
      aria-selected={selected === id}
      className={`vh-pp-opt${selected === id ? " on" : ""}`}
      title={title}
      onClick={() => onPick(id)}
    >
      {body}
      {selected === id && <Check className="vh-pp-check" size={15} aria-hidden="true" />}
    </button>
  );

  return (
    <div className={`vh-pp vl-liquid-glass${footer ? " vh-pp-split" : ""}`} ref={ref} onKeyDown={move}>
      <div className="vh-pp-head">
        <span className="vh-pp-title">{label}</span>
        <span className="vh-pp-sub">Pick a page — you can resize any time</span>
      </div>
      <div className="vh-pp-body">
        <div className="vh-pp-list">
          {auto && (
            <div role="listbox" aria-label="Automatic size">
              {option(
                "auto",
                <>
                  <span className="vh-pp-ratio vh-pp-auto" aria-hidden="true"><Sparkles size={15} /></span>
                  <span className="vh-pp-txt">
                    <span className="vh-pp-name">Let Jimoo choose</span>
                    <span className="vh-pp-dim">Sized from your description</span>
                  </span>
                </>
              )}
            </div>
          )}
          <div className="vh-pp-tabs" role="tablist" aria-label="Size groups">
            {GROUPS.map((g, i) => (
              <button
                key={g}
                type="button"
                role="tab"
                id={`${uid}-tab-${g}`}
                aria-selected={tab === g}
                aria-controls={`${uid}-panel`}
                tabIndex={tab === g ? 0 : -1}
                className={`vh-pp-tab${tab === g ? " on" : ""}`}
                title={GROUP_NOTE[g]}
                onClick={() => setTab(g)}
                onKeyDown={(e) => tabKey(e, i)}
              >
                {GROUP_LABEL[g]}
              </button>
            ))}
          </div>
          <div className="vh-pp-grid" id={`${uid}-panel`} role="listbox" aria-labelledby={`${uid}-tab-${tab}`}>
            {PRESETS.filter((p: PagePreset) => p.group === tab).map((p) =>
              option(
                p.id,
                <>
                  <Ratio w={p.w} h={p.h} />
                  <span className="vh-pp-txt">
                    <span className="vh-pp-name">{p.name}</span>
                    <span className="vh-pp-dim">{presetDim(p)}</span>
                  </span>
                </>,
                `${p.name} · ${presetDim(p)} · canvas ${p.w}×${p.h}px`
              )
            )}
          </div>
        </div>
        {footer && <div className="vh-pp-foot">{footer}</div>}
      </div>
    </div>
  );
}
