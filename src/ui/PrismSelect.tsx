// PrismSelect — a drop-in for <select> whose open list (drawn by the OS for
// a native select) matches the editor: a Prism Glass listbox. Same contract:
// <option value>label</option> children, onChange({ target: { value } }).
// Keyboard: Enter / Space / ↑ ↓ open; ↑ ↓ Home End move; Enter picks; Esc
// closes; letters jump. Focus stays on the trigger (aria-activedescendant),
// so a live text edit under the canvas span bar is never interrupted.
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

interface Opt { value: string; label: string }

function text(n: ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(text).join("");
  if (isValidElement(n)) return text((n.props as { children?: ReactNode }).children);
  return "";
}

function collect(children: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode }>;
    if (el.type === "option") {
      const label = text(el.props.children);
      out.push({ value: String(el.props.value ?? label), label });
    } else collect(el.props.children, out);
  });
  return out;
}

export interface PrismSelectProps {
  value: string | number;
  onChange: (e: { target: { value: string } }) => void;
  children: ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

export default function PrismSelect({ value, onChange, children, className = "", title, disabled, ...rest }: PrismSelectProps) {
  const opts = collect(children);
  const cur = String(value);
  const curIdx = Math.max(0, opts.findIndex((o) => o.value === cur));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(curIdx);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; minWidth: number; maxHeight: number } | null>(null);
  const id = useId();
  const typed = useRef({ s: "", t: 0 });

  const show = () => {
    setActive(curIdx);
    setOpen(true);
  };
  const pick = (i: number) => {
    const o = opts[i];
    setOpen(false);
    if (o && o.value !== cur) onChange({ target: { value: o.value } });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const a = btnRef.current?.getBoundingClientRect();
      const p = listRef.current;
      if (!a || !p) return;
      const below = window.innerHeight - a.bottom - 12;
      const above = a.top - 12;
      const h = Math.min(p.scrollHeight + 2, 320);
      const down = below >= Math.min(h, 200) || below >= above;
      const maxHeight = Math.max(120, Math.min(320, down ? below : above));
      const top = down ? a.bottom + 6 : Math.max(8, a.top - 6 - Math.min(h, maxHeight));
      const w = Math.max(a.width, p.offsetWidth);
      const left = Math.min(Math.max(8, a.left), window.innerWidth - w - 8);
      setPos({ left, top, minWidth: a.width, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKey = (e: RKeyboardEvent) => {
    const k = e.key;
    if (!open) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") {
        e.preventDefault();
        show();
      }
      return;
    }
    const last = opts.length - 1;
    if (k === "Escape" || k === "Tab") {
      if (k === "Escape") { e.preventDefault(); e.stopPropagation(); }
      setOpen(false);
    } else if (k === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(last, i + 1)); }
    else if (k === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (k === "Home") { e.preventDefault(); setActive(0); }
    else if (k === "End") { e.preventDefault(); setActive(last); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(active); }
    else if (k.length === 1) {
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 700 ? typed.current.s : "") + k.toLowerCase(), t: now };
      const i = opts.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`ps-trigger ${className}`.trim()}
        title={title}
        disabled={disabled}
        aria-label={rest["aria-label"]}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
      >
        <span className="ps-value">{opts[curIdx]?.label ?? cur}</span>
        <ChevronDown className="ps-chev" size={14} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            ref={listRef}
            id={`${id}-list`}
            className="ps-pop prism-glass"
            role="listbox"
            aria-label={rest["aria-label"]}
            data-ui=""
            style={pos ? { left: pos.left, top: pos.top, minWidth: pos.minWidth, maxHeight: pos.maxHeight } : { left: -9999, top: 0 }}
            onPointerDown={(e) => e.preventDefault()}
          >
            {opts.map((o, i) => (
              <div
                key={o.value}
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.value === cur}
                className={`ps-opt${i === active ? " active" : ""}${o.value === cur ? " current" : ""}`}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(i)}
              >
                <span>{o.label}</span>
                {o.value === cur && <Check size={14} aria-hidden="true" />}
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
