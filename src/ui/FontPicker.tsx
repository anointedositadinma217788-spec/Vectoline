import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { FONTS, fontCss, fontDef, type FontCategory, type FontDef } from "../canvas/text";
import { ensureFont } from "../canvas/fontLoader";
import { searchFonts } from "../canvas/fontSearch";
import { useDoc } from "../store/doc";
import { viewport } from "./viewport";
import Sheet from "./Sheet";

const CATS: { id: FontCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "sans", label: "Sans" },
  { id: "serif", label: "Serif" },
  { id: "display", label: "Display" },
  { id: "handwriting", label: "Script" },
  { id: "mono", label: "Mono" },
];
const RECENT_KEY = "vectoline.fonts.recent";
const POP_W = 320;

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k) => typeof k === "string" && fontDef(k)).slice(0, 8) : [];
  } catch {
    return [];
  }
}
function pushRecent(key: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...readRecent().filter((k) => k !== key)].slice(0, 8)));
  } catch {
    // private mode: recents are a convenience
  }
}

/** Fonts the open document uses — read once per opening, never subscribed
 *  (a subscription re-rendered every picker on every drag frame). */
function docFonts(): FontDef[] {
  const keys = new Set<string>();
  for (const o of useDoc.getState().objects) {
    if (o.kind !== "text") continue;
    keys.add(o.fontFamily);
    for (const sp of o.spans ?? []) if (sp.fontFamily) keys.add(sp.fontFamily);
  }
  return [...keys].map((k) => fontDef(k)).filter((f): f is FontDef => !!f);
}

type Pos =
  | { mode: "sheet" }
  | { mode: "drop"; left: number; width: number; maxH: number; top?: number; bottom?: number };

/** One row. Memoized and callback-free (the list delegates clicks), so
 *  moving the keyboard highlight re-renders two rows, not the whole library. Hover is
 *  plain CSS: it never moves the highlight or scrolls the list. */
const FontRow = memo(function FontRow({ f, index, active, current }: { f: FontDef; index: number; active: boolean; current: boolean }) {
  return (
    <button
      type="button"
      role="option"
      id={`vl-fp-opt-${index}`}
      data-index={index}
      data-font={f.key}
      aria-selected={current}
      tabIndex={-1}
      className={`vl-fp-row${active ? " active" : ""}${current ? " current" : ""}`}
    >
      <span className="vl-fp-name" style={{ fontFamily: f.css }}>{f.label}</span>
      <span className="vl-fp-meta">{f.weights.length > 1 ? `${f.weights.length} weights` : ""}</span>
      {current && <Check size={14} className="vl-fp-check" aria-hidden="true" />}
    </button>
  );
});

export default function FontPicker({
  value, onChange, onClose, compact = false, label = "Font",
}: {
  value: string;
  onChange: (key: string) => void;
  onClose?: () => void;
  compact?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<FontCategory | "all">("all");
  const [active, setActive] = useState(-1); // keyboard highlight (-1 = none)
  const [pos, setPos] = useState<Pos | null>(null);
  const [inDoc, setInDoc] = useState<FontDef[]>([]);
  const [recent, setRecent] = useState<FontDef[]>([]);
  const trigRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const def = fontDef(value);
  // parents pass a fresh onClose per render (the letter bar re-renders with
  // the canvas): read it through a ref so close() stays stable
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // the trigger shows the current font in its own face
  useEffect(() => {
    if (def?.remote) void ensureFont(def.key);
  }, [def]);

  const results = useMemo(() => searchFonts(query, cat), [query, cat]);
  const browsing = !query.trim() && cat === "all";
  // stable section ids (a count in the key remounted every row per keystroke)
  const sections = useMemo(() => {
    const out: { id: string; title: string; fonts: FontDef[] }[] = [];
    if (browsing && inDoc.length) out.push({ id: "doc", title: "In this design", fonts: inDoc });
    const rec = browsing ? recent.filter((f) => !inDoc.includes(f)) : [];
    if (rec.length) out.push({ id: "recent", title: "Recently used", fonts: rec });
    out.push({
      id: "all",
      title: browsing ? `All fonts · ${FONTS.length}` : `${results.length} ${results.length === 1 ? "font" : "fonts"}`,
      fonts: results,
    });
    return out.filter((s) => s.fonts.length);
  }, [browsing, inDoc, recent, results]);
  const flat = useMemo(() => sections.flatMap((s) => s.fonts), [sections]);

  const close = useCallback(() => {
    setOpen(false);
    setPos(null); // never flash at the last opening's spot
    setQuery("");
    setCat("all");
    setActive(-1);
    onCloseRef.current?.();
  }, []);

  const openPicker = () => {
    setInDoc(docFonts());
    setRecent(readRecent().map((k) => fontDef(k)).filter((f): f is FontDef => !!f));
    setOpen(true);
  };

  const pick = (key: string) => {
    pushRecent(key);
    onChange(key);
    close();
  };

  // dropdown under (or above) the trigger, kept inside the viewport and
  // following it when the panel or page scrolls; a bottom sheet on phones
  useLayoutEffect(() => {
    if (!open) return;
    let raf = 0;
    const place = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        // phones (either orientation) get a bottom sheet instead of a dropdown
        if (viewport().mode === "phone") {
          setPos({ mode: "sheet" });
          return;
        }
        const r = trigRef.current?.getBoundingClientRect();
        if (!r) return;
        if (r.bottom < 0 || r.top > vh) {
          close(); // the trigger scrolled away
          return;
        }
        const width = Math.min(POP_W, vw - 16);
        const below = vh - r.bottom - 14, above = r.top - 14;
        const up = below < 300 && above > below;
        setPos({
          mode: "drop",
          width,
          left: Math.max(8, Math.min(r.left, vw - width - 8)),
          maxH: Math.max(200, Math.min(480, up ? above : below)),
          ...(up ? { bottom: vh - r.top + 6 } : { top: r.bottom + 6 }),
        });
      });
    };
    place();
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && popRef.current?.contains(e.target)) return; // the list itself
      place();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);

  // focus the search box once placed (not on touch screens: the keyboard
  // would cover the list before the user even wants to type)
  useEffect(() => {
    if (!pos) return;
    if (viewport().coarse) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [pos]);

  // outside press closes
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || trigRef.current?.contains(t)) return;
      close();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [open, close]);

  // a new search starts at the top of the list
  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query, cat]);
  const search = (q: string) => {
    setQuery(q);
    setActive(-1);
  };
  const pickCat = (c: FontCategory | "all") => {
    setCat(c);
    setActive(-1);
  };

  // one observer loads the faces of the rows near the visible area
  useEffect(() => {
    const list = listRef.current;
    if (!open || !pos || !list) return;
    const rows = list.querySelectorAll<HTMLElement>("[data-font]");
    const load = (el: Element) => {
      const key = (el as HTMLElement).dataset.font;
      if (key && fontDef(key)?.remote) void ensureFont(key, 400);
    };
    if (typeof IntersectionObserver === "undefined") {
      rows.forEach(load);
      return;
    }
    const io = new IntersectionObserver(
      (hits) => {
        for (const h of hits) {
          if (!h.isIntersecting) continue;
          load(h.target);
          io.unobserve(h.target);
        }
      },
      { root: list, rootMargin: "240px 0px" }
    );
    rows.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [open, pos, sections]);

  // keyboard moves keep the highlighted row visible (below the sticky header)
  useEffect(() => {
    if (active < 0) return;
    listRef.current?.querySelector(`#vl-fp-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const last = flat.length - 1;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      // the letter bar hands focus back to the text being edited instead
      if (!onCloseRef.current) trigRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(last, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "PageDown" || e.key === "PageUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, Math.min(last, a + (e.key === "PageDown" ? 8 : -8))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const f = flat[active] ?? (query.trim() ? flat[0] : undefined); // Enter on a search takes the best match
      if (f) pick(f.key);
    }
  };

  let idx = 0;
  const popStyle: React.CSSProperties | undefined =
    pos?.mode === "drop"
      ? { left: pos.left, width: pos.width, maxHeight: pos.maxH, top: pos.top, bottom: pos.bottom }
      : undefined;

  // search + categories + list + footer: the same block in the dropdown and the phone sheet
  const body = (
    <>
      <div className="vl-fp-search">
        <Search size={15} aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          placeholder={`Search ${FONTS.length} fonts`}
          aria-label="Search fonts"
          role="combobox"
          aria-expanded="true"
          aria-controls="vl-fp-list"
          aria-activedescendant={active >= 0 ? `vl-fp-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => search(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="vl-fp-clear"
            aria-label="Clear search"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              search("");
              inputRef.current?.focus();
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <div className="vl-fp-cats" role="tablist" aria-label="Font category">
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={cat === c.id}
            className={`vl-fp-cat${cat === c.id ? " active" : ""}`}
            onPointerDown={(e) => e.preventDefault()} // keep focus in the search box
            onClick={() => pickCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div
        ref={listRef}
        className="vl-fp-list"
        id="vl-fp-list"
        role="listbox"
        aria-label="Fonts"
        onPointerDown={(e) => {
          // a row press must not steal focus from the search box
          if ((e.target as Element).closest("[data-font]")) e.preventDefault();
        }}
        onClick={(e) => {
          const row = (e.target as Element).closest<HTMLElement>("[data-font]");
          if (row?.dataset.font) pick(row.dataset.font);
        }}
      >
        {flat.length === 0 && (
          <div className="vl-fp-empty">
            No fonts match “{query.trim()}”
            {cat !== "all" && (
              <button type="button" className="vl-fp-link" onClick={() => pickCat("all")}>Search all categories</button>
            )}
          </div>
        )}
        {sections.map((s) => (
          <div key={s.id} className="vl-fp-section" role="group" aria-label={s.title}>
            <div className="vl-fp-head">{s.title}</div>
            {s.fonts.map((f) => {
              const i = idx++;
              return <FontRow key={`${s.id}:${f.key}`} f={f} index={i} active={i === active} current={f.key === value} />;
            })}
          </div>
        ))}
      </div>
      <div className="vl-fp-foot">Google Fonts load the first time you use them</div>
    </>
  );

  return (
    <>
      <button
        ref={trigRef}
        type="button"
        className={`vl-fp-trigger${compact ? " compact" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${def?.label ?? value}`}
        title={`${label}: ${def?.label ?? value}`}
        onClick={() => (open ? close() : openPicker())}
      >
        <span className="vl-fp-trigger-name" style={{ fontFamily: fontCss(value) }}>{def?.label ?? value}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && pos && pos.mode === "sheet" && (
        <Sheet open modal snap="full" title="Fonts" ariaLabel="Choose a font" onClose={close} panelRef={popRef} onKeyDown={onKey} className="vl-fp-sheet">
          {body}
        </Sheet>
      )}
      {open && pos && pos.mode === "drop" && createPortal(
        <>
          <div
            ref={popRef}
            className={`vl-fp-pop ${pos.mode}`}
            style={popStyle}
            role="dialog"
            aria-label="Choose a font"
            onKeyDown={onKey}
          >
            {body}
          </div>
        </>,
        document.body
      )}
    </>
  );
}
