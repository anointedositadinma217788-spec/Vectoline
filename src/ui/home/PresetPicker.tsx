// Liquid-glass size picker for the home composer: "Design type" (choose the
// page the brief is built on) and "+" (start a blank project). Presets sit in
// four labelled columns — Print / Flex & banners / Social / Web — each with a
// true-ratio page thumbnail, the name and its size (in / ft for print, px
// for screens). A listbox: arrows move,
// Enter/Space picks, Escape closes and returns focus to the trigger.
import { useEffect, useRef, type ReactNode } from "react";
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

  // focus the selected option (or the first) when opened
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? el.querySelector<HTMLElement>('[role="option"]');
    target?.focus({ preventScroll: true });
  }, []);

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
    <div className="vh-pp vl-liquid-glass" ref={ref} onKeyDown={move}>
      <div className="vh-pp-head">
        <span className="vh-pp-title">{label}</span>
        <span className="vh-pp-sub">Pick a page — you can resize any time</span>
      </div>
      <div className="vh-pp-list" role="listbox" aria-label={label}>
        {auto &&
          option(
            "auto",
            <>
              <span className="vh-pp-ratio vh-pp-auto" aria-hidden="true"><Sparkles size={15} /></span>
              <span className="vh-pp-txt">
                <span className="vh-pp-name">Let Jimoo choose</span>
                <span className="vh-pp-dim">Sized from your description</span>
              </span>
            </>
          )}
        <div className="vh-pp-cols">
          {GROUPS.map((g) => (
            <div key={g} className="vh-pp-col" role="group" aria-label={g}>
              <div className="vh-pp-group">
                {GROUP_LABEL[g]}
                <span>{GROUP_NOTE[g]}</span>
              </div>
              {PRESETS.filter((p: PagePreset) => p.group === g).map((p) =>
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
          ))}
        </div>
      </div>
      {footer && <div className="vh-pp-foot">{footer}</div>}
    </div>
  );
}
