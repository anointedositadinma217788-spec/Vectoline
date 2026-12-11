import { useEffect, useLayoutEffect, useRef } from "react";
import { viewport } from "./viewport";

/** One entry in the right-click menu. sep=true renders a divider row. */
export interface CtxItem {
  label?: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  sep?: boolean;
  run?: () => void;
}

interface Menu {
  x: number;
  y: number;
  items: CtxItem[];
}

interface Props {
  menu: Menu | null;
  onClose: () => void;
}

function ContextMenuInner({ menu, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    // any pointer-down outside the menu closes it (inside clicks run first)
    const down = (e: PointerEvent) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const wipe = () => onClose();
    // touch screens: the URL bar and the soft keyboard fire resize, and a
    // finger scrolling the menu fires wheel — neither may close it there
    const coarse = viewport().coarse;
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    if (!coarse) window.addEventListener("wheel", wipe, { passive: true });
    window.addEventListener("blur", wipe);
    if (!coarse) window.addEventListener("resize", wipe);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", wipe);
      window.removeEventListener("blur", wipe);
      window.removeEventListener("resize", wipe);
    };
  }, [menu, onClose]);

  // the estimate below places the menu; the real size then clamps it (long
  // object menus on short screens used to run off the bottom)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !menu) return;
    const r = el.getBoundingClientRect();
    const x = Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 8));
    const y = Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 8));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }, [menu]);

  if (!menu || menu.items.length === 0) return null;

  // keep the menu inside the viewport
  const W = 190;
  const H = menu.items.length * (viewport().coarse ? 44 : 29) + 10;
  const x = Math.max(4, Math.min(menu.x, window.innerWidth - W - 8));
  const y = Math.max(4, Math.min(menu.y, window.innerHeight - H - 8));

  return (
    <div
      ref={ref}
      className="vl-ctx"
      role="menu"
      style={{ left: x, top: y }}
      // the menu renders inside <main class="vl-canvas">: never let presses
      // reach the canvas mousedown handler — it would clear the selection
      // (and start gestures) before the clicked item runs. Same guard as
      // the text editor and the span style bar.
      onPointerDown={(e) => e.stopPropagation()}
    >
      {menu.items.map((it, i) =>
        it.sep ? (
          <div key={i} className="vl-ctx-sep" role="separator" />
        ) : (
          <button
            key={i}
            className={`vl-ctx-item${it.danger ? " danger" : ""}`}
            disabled={it.disabled}
            role="menuitem"
            onClick={() => {
              it.run?.();
              onClose();
            }}
          >
            <span>{it.label}</span>
            {it.hint && <em>{it.hint}</em>}
          </button>
        )
      )}
    </div>
  );
}

export default ContextMenuInner;