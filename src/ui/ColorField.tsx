// ColorField — the one colour text field (tasks/plan-2026-10-31-rulers-colors.md,
// Phase C). Type a hex and it commits exactly as the old hex fields did; type
// letters ("sage", "dusty rose", "dark teal") and a list of named colours
// opens (swatch · name · hex). The field always shows the hex; the closest
// colour name sits beside it ("≈ Sage" when the hex is near, "Sage" when exact).
// Desktop/tablet: the list is a popover portalled to <body> (opens upward
// near the bottom of the screen, e.g. from the colour bar). Phones: the list
// renders inline under the field (inside the Colour sheet, above the keyboard).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { colorNamesNow, findColors, hexForName, loadColorNames, looksLikeHex, nearestName, parseHex, type ColorName } from "../color/names";
import { useViewport } from "./viewport";

/** The colour-name list, loaded (once, its own chunk) shortly after the first field mounts. */
export function useColorNames(): ColorName[] | null {
  const [list, setList] = useState<ColorName[] | null>(() => colorNamesNow());
  useEffect(() => {
    if (list) return;
    let live = true;
    const t = window.setTimeout(() => {
      void loadColorNames().then((l) => {
        if (live) setList(l);
      });
    }, 50);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [list]);
  return list;
}

export interface ColorFieldProps {
  /** current colour: "#rrggbb", "transparent", "none", or "" (mixed selection) */
  value: string;
  onCommit: (hex: string) => void;
  /** typed "none" (stroke fields) */
  onNone?: () => void;
  /** typed "transparent" (fill fields) */
  onTransparent?: () => void;
  placeholder?: string;
  /** class for the <input> (keeps each panel's look: vl-hex, ds-hex, …) */
  className?: string;
  ariaLabel: string;
  /** show the closest colour name beside the field (default true) */
  showName?: boolean;
}

const MAX_RESULTS = 8;

export default function ColorField({ value, onCommit, onNone, onTransparent, placeholder = "#______", className = "", ariaLabel, showName = true }: ColorFieldProps) {
  const list = useColorNames();
  const phone = useViewport().mode === "phone";
  const [txt, setTxt] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter commits, then blurs: the blur must not commit a second time
  const skipBlur = useRef(false);
  const listId = useId();

  const shown = txt ?? value;
  const query = txt ?? "";
  const results = useMemo(
    () => (list && query && !looksLikeHex(query) ? findColors(list, query, MAX_RESULTS) : []),
    [list, query]
  );
  const open = results.length > 0;
  const name = useMemo(() => {
    const h = parseHex(value);
    return showName && list && h ? nearestName(list, h) : null;
  }, [list, value, showName]);

  // popover placement (not on phones: the list is inline there)
  useLayoutEffect(() => {
    if (!open || phone) {
      setPos(null);
      return;
    }
    const place = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth, vh = window.innerHeight;
      const width = Math.min(Math.max(240, r.width), vw - 16);
      const left = Math.max(8, Math.min(r.left, vw - width - 8));
      const below = vh - r.bottom - 12, above = r.top - 12;
      const up = below < 260 && above > below;
      setPos({ left, width, maxH: Math.max(140, Math.min(360, up ? above : below)), ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, phone, results.length]);

  const finish = () => {
    setTxt(null);
    setActive(0);
  };
  const commitHex = (h: string) => {
    finish();
    if (parseHex(value) !== h) onCommit(h);
  };
  /** Enter / blur: a highlighted suggestion, a hex, none/transparent, or an exact name. */
  const commitText = (raw: string, pick: boolean) => {
    const v = raw.trim();
    if (pick && open && results[active]) return commitHex(results[active].hex);
    const h = parseHex(v);
    if (h) return commitHex(h);
    const lower = v.toLowerCase();
    if (lower === "none" && onNone) {
      finish();
      return onNone();
    }
    if (lower === "transparent" && onTransparent) {
      finish();
      return onTransparent();
    }
    const named = list && v ? hexForName(list, v) : null;
    if (named) return commitHex(named);
    finish(); // anything else reverts to the current colour
  };

  const options = open && (
    <div
      id={listId}
      className={`vl-cf-list${phone ? " inline" : ""}`}
      role="listbox"
      aria-label="Colour names"
      style={!phone && pos ? { position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH } : undefined}
      // a press on a suggestion must not blur the field first
      onPointerDown={(e) => e.preventDefault()}
    >
      {results.map((c, i) => (
        <button
          key={`${c.name}-${c.hex}`}
          id={`${listId}-${i}`}
          type="button"
          role="option"
          aria-selected={i === active}
          className={`vl-cf-opt${i === active ? " active" : ""}`}
          onMouseEnter={() => setActive(i)}
          onClick={() => commitHex(c.hex)}
        >
          <i className="vl-cf-sw" style={{ background: c.hex }} aria-hidden="true" />
          <span className="vl-cf-nm">{c.name}</span>
          <span className="vl-cf-hx">{c.hex}</span>
        </button>
      ))}
    </div>
  );

  return (
    <span className={`vl-cf${phone ? " phone" : ""}`}>
      <input
        ref={inputRef}
        className={className}
        value={shown}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onFocus={() => void loadColorNames()}
        onChange={(e) => {
          setTxt(e.target.value);
          setActive(0);
        }}
        onBlur={(e) => {
          if (skipBlur.current) {
            skipBlur.current = false;
            return;
          }
          // nothing typed: leaving must not re-commit what's shown (a field
          // showing "none" would run onNone and change the document)
          if (txt === null) return finish();
          commitText(e.target.value, false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && open) {
            e.preventDefault();
            setActive((a) => (a + 1) % results.length);
          } else if (e.key === "ArrowUp" && open) {
            e.preventDefault();
            setActive((a) => (a - 1 + results.length) % results.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            commitText((e.target as HTMLInputElement).value, true);
            skipBlur.current = true;
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            // revert; the canvas must not also clear the selection
            e.stopPropagation();
            finish();
          }
        }}
      />
      {name && txt === null && (
        <span className="vl-cf-name" title={name.exact ? name.name : `Closest colour name: ${name.name} (${name.hex})`}>
          {name.exact ? name.name : `≈ ${name.name}`}
        </span>
      )}
      {phone ? options : options && pos && createPortal(options, document.body)}
    </span>
  );
}
