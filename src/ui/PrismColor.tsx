// PrismColorInput — Vectorline's own colour picker, a drop-in for
// <input type="color"> (whose OS dialog can't be styled). A swatch button
// opens a Prism Glass popover: saturation/brightness field, spectrum hue
// bar, hex field, eyedropper (where the browser has one) and an optional
// brand + neutral preset row (spec page 04: the document palette stays the
// user's; brand colours are only offered).
//
// Event contract kept from the native input, so every caller's undo logic
// works unchanged: onChange({ target: { value: "#rrggbb" } }) fires while
// dragging (coalesced to one per frame), and the caller's arm handlers
// (onPointerDown / onFocus / onPointerUp / onBlur) run at the START of each
// gesture — usePickerCheckpoint then checkpoints once per drag.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Pipette } from "lucide-react";

type Arm = (e?: never) => void;
export interface PrismColorInputProps {
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  onPointerDown?: Arm;
  onPointerUp?: Arm;
  onFocus?: Arm;
  onBlur?: Arm;
  className?: string;
  title?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

interface Hsv { h: number; s: number; v: number }

const HEX6 = /^#[0-9a-f]{6}$/i;
const PRESETS = ["#7955e7", "#d853b1", "#f35f67", "#f99648", "#f2c94c", "#32b98b", "#ffffff", "#e4e3df", "#a1a0a6", "#66666c", "#222226", "#000000"];

function norm(v: string): string {
  const s = (v || "").trim().toLowerCase();
  if (HEX6.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return "#000000";
}

function hexToHsv(hex: string): Hsv {
  const n = parseInt(norm(hex).slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return `#${[f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export default function PrismColorInput(props: PrismColorInputProps) {
  const { value, className = "", title, disabled } = props;
  const label = props["aria-label"] ?? "Colour";
  const [open, setOpen] = useState(false);
  // opened from the keyboard (Enter / Space): focus moves into the picker
  const [viaKey, setViaKey] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const hex = norm(value);
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`pc-trigger ${className}`.trim()}
        style={{ "--pc": hex } as CSSProperties}
        title={title ?? label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={(e) => {
          setViaKey(e.detail === 0);
          setOpen((o) => !o);
        }}
      >
        <span className="pc-trigger-swatch" aria-hidden="true" />
      </button>
      {open && <Popover {...props} anchor={btnRef} label={label} autoFocus={viaKey} onClose={(refocus) => { setOpen(false); if (refocus) btnRef.current?.focus({ preventScroll: true }); }} />}
    </>
  );
}

function Popover({
  value, onChange, onPointerDown, onPointerUp, onFocus, onBlur, anchor, label, onClose, autoFocus,
}: PrismColorInputProps & { anchor: RefObject<HTMLButtonElement | null>; label: string; autoFocus: boolean; onClose: (refocus: boolean) => void }) {
  const popRef = useRef<HTMLDivElement>(null);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [txt, setTxt] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [initial] = useState(() => norm(value));
  const lastSent = useRef(norm(value));
  const pending = useRef<string | null>(null);
  const raf = useRef(0);
  const cur = hsvToHex(hsv);

  // a change from outside (undo, another control) moves the picker; our own
  // echoes don't, so the hue survives greys and blacks
  useEffect(() => {
    const v = norm(value);
    if (v !== lastSent.current) {
      lastSent.current = v;
      setHsv(hexToHsv(v));
    }
  }, [value]);

  const arm = useCallback(() => {
    onPointerDown?.();
    onFocus?.();
    onPointerUp?.();
    onBlur?.();
  }, [onPointerDown, onFocus, onPointerUp, onBlur]);

  const flush = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    const v = pending.current;
    pending.current = null;
    if (v && v !== lastSent.current) {
      lastSent.current = v;
      onChange({ target: { value: v } });
    }
  }, [onChange]);

  const send = useCallback((v: string) => {
    pending.current = v;
    if (!raf.current) raf.current = requestAnimationFrame(flush);
  }, [flush]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const setColor = (next: Hsv) => {
    setHsv(next);
    setTxt(null);
    send(hsvToHex(next));
  };
  const pickHex = (h: string) => {
    arm();
    const v = norm(h);
    setHsv(hexToHsv(v));
    setTxt(null);
    pending.current = v;
    flush();
  };

  // place under the anchor (or above when there's no room), inside the window
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const p = popRef.current;
      if (!a || !p) return;
      const w = p.offsetWidth, h = p.offsetHeight;
      const below = a.bottom + 8 + h <= window.innerHeight - 8;
      const top = below ? a.bottom + 8 : Math.max(8, a.top - 8 - h);
      const left = clamp(a.left + a.width / 2 - w / 2, 8, window.innerWidth - w - 8);
      setPos({ left, top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || anchor.current?.contains(t)) return;
      flush();
      onClose(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        flush();
        onClose(true);
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [anchor, flush, onClose]);

  // drag on the field / hue bar: one gesture = one arm (= one undo step)
  const drag = (el: HTMLElement, at: (x: number, y: number) => void) => (e: RPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    arm();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const move = (x: number, y: number) => at(clamp((x - r.left) / r.width), clamp((y - r.top) / r.height));
    move(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => move(ev.clientX, ev.clientY);
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      flush();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  };

  const fieldRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) fieldRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  const hueRef = useRef<HTMLDivElement>(null);
  const keyStep = (e: RKeyboardEvent, apply: (dx: number, dy: number) => void) => {
    const k = e.shiftKey ? 10 : 1;
    const d: Record<string, [number, number]> = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    if (!e.repeat) arm();
    apply(m[0], m[1]);
  };

  const hasDropper = typeof window !== "undefined" && "EyeDropper" in window;
  const dropper = async () => {
    try {
      const Ctor = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const r = await new Ctor().open();
      pickHex(r.sRGBHex);
    } catch {
      // cancelled
    }
  };

  const commitTxt = () => {
    if (txt == null) return;
    const s = txt.trim().replace(/^([0-9a-f]{3}|[0-9a-f]{6})$/i, "#$1");
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) pickHex(s);
    setTxt(null);
  };

  const hueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  return createPortal(
    <div
      ref={popRef}
      className="pc-pop prism-glass"
      data-ui=""
      role="dialog"
      aria-label={label}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
      onBlur={(e) => {
        // Tab out of the picker (not to its trigger) closes it
        const to = e.relatedTarget as Node | null;
        if (to && !popRef.current?.contains(to) && !anchor.current?.contains(to)) {
          flush();
          onClose(false);
        }
      }}
      onPointerDown={(e) => {
        // keep focus where it was (a live text edit, the trigger) unless the
        // hex field is clicked
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
    >
      <div
        ref={fieldRef}
        className="pc-field"
        style={{ "--pc-hue": hueHex } as CSSProperties}
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuetext={`saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        aria-valuenow={Math.round(hsv.s * 100)}
        onPointerDown={(e) => fieldRef.current && drag(fieldRef.current, (x, y) => setColor({ h: hsv.h, s: x, v: 1 - y }))(e)}
        onKeyDown={(e) => keyStep(e, (dx, dy) => setColor({ h: hsv.h, s: clamp(hsv.s + dx / 100), v: clamp(hsv.v + dy / 100) }))}
        onKeyUp={flush}
      >
        <span className="pc-field-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: cur }} />
      </div>
      <div
        ref={hueRef}
        className="pc-hue"
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={(e) => hueRef.current && drag(hueRef.current, (x) => setColor({ ...hsv, h: Math.min(359.9, x * 360) }))(e)}
        onKeyDown={(e) => keyStep(e, (dx, dy) => setColor({ ...hsv, h: (hsv.h + (dx || dy) * 2 + 360) % 360 }))}
        onKeyUp={flush}
      >
        <span className="pc-hue-thumb" style={{ left: `${(hsv.h / 360) * 100}%`, background: hueHex }} />
      </div>
      <div className="pc-row">
        <button type="button" className="pc-compare" title="Back to the colour you started with" aria-label={`Restore ${initial}`} onClick={() => pickHex(initial)}>
          <span style={{ background: initial }} />
          <span style={{ background: cur }} />
        </button>
        <label className="pc-hex">
          <span aria-hidden="true">#</span>
          <input
            value={txt ?? cur.slice(1).toUpperCase()}
            maxLength={7}
            spellCheck={false}
            aria-label="Hex colour"
            onChange={(e) => setTxt(e.target.value)}
            onBlur={commitTxt}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitTxt();
              }
            }}
          />
        </label>
        {hasDropper && (
          <button type="button" className="pc-drop" title="Pick a colour from the screen" aria-label="Pick a colour from the screen" onClick={() => void dropper()}>
            <Pipette size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="pc-presets" role="group" aria-label="Brand and neutral colours">
        {PRESETS.map((c) => (
          <button
            key={c}
            type="button"
            className={`pc-preset${c === cur ? " active" : ""}`}
            style={{ background: c }}
            title={c.toUpperCase()}
            aria-label={`Use ${c}`}
            onClick={() => pickHex(c)}
          />
        ))}
      </div>
    </div>,
    document.body
  );
}
