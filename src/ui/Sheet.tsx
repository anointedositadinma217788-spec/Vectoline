// Sheet — the ONE bottom sheet for phones (tasks/plan-2026-10-22-mobile.md,
// decision 4): every phone panel, menu and dialog is one of these. Half or
// full height, a grip to drag between them (tap toggles, pull down closes),
// optional scrim (modal) or none (the canvas stays live above a Design /
// Colour sheet), safe-area padding, and it rides above the soft keyboard
// through visualViewport. `keepMounted` hides instead of unmounting (the
// Jimoo panel must survive being closed: unmounting aborts its request).
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { keyboardInset, sheetSnap, type SheetSize } from "./sheetMath";

/** Open sheets, newest last: Escape closes only the topmost one. */
const openStack: symbol[] = [];

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel?: string;
  /** scrim + tap-outside closes; default false (non-modal, canvas stays live) */
  modal?: boolean;
  /** initial size each time it opens */
  snap?: SheetSize;
  /** hide with display:none instead of unmounting the children */
  keepMounted?: boolean;
  className?: string;
  panelRef?: Ref<HTMLDivElement>;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  children: ReactNode;
}

export default function Sheet({ open, onClose, title, ariaLabel, modal = false, snap = "half", keepMounted = false, className = "", panelRef, onKeyDown, children }: SheetProps) {
  const [size, setSize] = useState<SheetSize>(snap);
  useEffect(() => {
    if (open) setSize(snap);
  }, [open, snap]);

  // soft keyboard: keep the sheet's bottom edge above it
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const f = () => setInset(keyboardInset(window.innerHeight, vv.height, vv.offsetTop));
    f();
    vv.addEventListener("resize", f);
    vv.addEventListener("scroll", f);
    return () => {
      vv.removeEventListener("resize", f);
      vv.removeEventListener("scroll", f);
      setInset(0);
    };
  }, [open]);

  // Esc closes the TOPMOST sheet only, and never while a field inside it has
  // focus (fields, dialogs and menus handle their own Escape first)
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const me = Symbol("sheet");
    openStack.push(me);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || openStack[openStack.length - 1] !== me) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (document.querySelector(".vl-confirm, .vl-export, .vl-ctx, .vl-menu")) return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      const i = openStack.indexOf(me);
      if (i >= 0) openStack.splice(i, 1);
    };
  }, [open]);

  const innerRef = useRef<HTMLDivElement | null>(null);
  const setRefs = (el: HTMLDivElement | null) => {
    innerRef.current = el;
    if (typeof panelRef === "function") panelRef(el);
    else if (panelRef) (panelRef as { current: HTMLDivElement | null }).current = el;
  };

  // grip drag: follows the finger downward, snaps on release
  const drag = useRef<{ y0: number } | null>(null);
  const onGripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { y0: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onGripMove = (e: React.PointerEvent) => {
    const d = drag.current, el = innerRef.current;
    if (!d || !el) return;
    const dy = e.clientY - d.y0;
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
  };
  const onGripUp = (e: React.PointerEvent) => {
    const d = drag.current, el = innerRef.current;
    drag.current = null;
    if (el) el.style.transform = "";
    if (!d) return;
    const next = sheetSnap(size, e.clientY - d.y0, el?.offsetHeight ?? 400);
    if (next === "closed") onClose();
    else setSize(next);
  };

  if (!open && !keepMounted) return null;
  return createPortal(
    <div className={`vl-sheet-root${open ? " open" : ""}`} style={open ? undefined : { display: "none" }}>
      {/* close on click, not press: a scrim gone by touchend let the
          synthesized click land on the button underneath */}
      {modal && <div className="vl-sheet-scrim" onClick={onClose} aria-hidden="true" />}
      <div
        ref={setRefs}
        className={`vl-sheet ${size}${modal ? " modal" : ""}${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal={modal || undefined}
        aria-label={ariaLabel ?? title}
        // keyboard up: ride above it and never grow past the visible area
        // (iOS dvh ignores the keyboard, a full sheet went off the top)
        style={inset > 0 ? { bottom: inset, maxHeight: `calc(100dvh - ${inset}px - env(safe-area-inset-top) - 8px)` } : undefined}
        onKeyDown={onKeyDown}
      >
        <div
          className="vl-sheet-grip"
          role="button"
          tabIndex={0}
          aria-label={size === "full" ? "Shrink panel" : "Expand panel"}
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={() => {
            // the system took the touch: no snap, just drop the drag
            drag.current = null;
            if (innerRef.current) innerRef.current.style.transform = "";
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSize(size === "half" ? "full" : "half");
            }
          }}
        >
          <i aria-hidden="true" />
        </div>
        {title && (
          <div className="vl-sheet-head">
            <span>{title}</span>
            <button type="button" className="vl-sheet-close" aria-label="Close" onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="vl-sheet-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}
