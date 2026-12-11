import { useEffect, useId, useRef, useState } from "react";
import { useDoc, type ToolId } from "../store/doc";
import { TOOL_GROUPS, type RailGroup, type RailTool } from "./toolGroups";
import { ICON_SIZE, ICON_STROKE, TOOL_ICONS } from "./icons";
import { Images } from "lucide-react";
import { viewport } from "./viewport";

function ToolIcon({ id }: { id: ToolId }) {
  const Icon = TOOL_ICONS[id];
  return <Icon size={ICON_SIZE} strokeWidth={ICON_STROKE} aria-hidden="true" focusable="false" />;
}

function Slot({ group }: { group: RailGroup }) {
  const tool = useDoc((s) => s.tool);
  const setTool = useDoc((s) => s.setTool);
  const memory = useDoc((s) => s.railMemory[group.id]);
  const rememberTool = useDoc((s) => s.rememberTool);
  const [open, setOpen] = useState(false);
  // set by a pick: hides the hover/focus flyout until the pointer leaves
  const [picked, setPicked] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLButtonElement>(null);
  const flyoutId = useId();

  // the active tool wins when it lives in this group: shortcut keys and
  // automatic switches (Break → Node) set the tool without a rail pick
  const current =
    group.tools.find((t) => t.id === tool) ?? group.tools.find((t) => t.id === memory) ?? group.tools[0];
  const isActive = group.tools.some((t) => t.id === tool);
  const hasFlyout = group.tools.length > 1;

  const pick = (t: RailTool) => {
    setTool(t.id);
    rememberTool(group.id, t.id);
    setOpen(false);
    if (hasFlyout) setPicked(true);
  };

  // Touch: the first tap always opens the flyout (there is no hover to reveal
  // it, and the old "only when inactive" rule left the group's other tools
  // reachable by double-tap alone); the second tap picks a tool.
  const onMainClick = () => {
    if (hasFlyout && !open && viewport().coarse) {
      setOpen(true);
      return;
    }
    pick(current);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!slotRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  return (
    <div
      ref={slotRef}
      className={`vl-slot${isActive ? " active" : ""}${open ? " open" : ""}${picked && !open ? " picked" : ""}`}
      onPointerLeave={() => setPicked(false)}
      onKeyDown={() => setPicked(false)}
    >
      <button
        ref={mainRef}
        className={`vl-tool${tool === current.id ? " active" : ""}`}
        title={current.tip}
        onClick={onMainClick}
        onDoubleClick={() => hasFlyout && setOpen((v) => !v)}
        aria-haspopup={hasFlyout ? "menu" : undefined}
        aria-expanded={hasFlyout ? open : undefined}
        aria-controls={hasFlyout ? flyoutId : undefined}
        aria-label={`${current.label} — ${current.tip}`}
      >
        <span className="glyph">
          <ToolIcon id={current.id} />
        </span>
        <span className="lbl">{current.label}</span>
        {hasFlyout && <span className="fly-arrow">▸</span>}
      </button>
      {hasFlyout && (
        <div
          id={flyoutId}
          className="vl-flyout"
          role="menu"
          aria-label={`${group.label} tools`}
          data-open={open ? "true" : undefined}
        >
          {group.tools.map((t) => (
            <button
              key={t.id}
              role="menuitem"
              className={`vl-tool${tool === t.id ? " active" : ""}`}
              title={t.tip}
              aria-label={`${t.label} — ${t.tip}`}
              onClick={() => {
                pick(t);
                // focus must not stay on an item inside the now-hidden menu
                mainRef.current?.focus({ preventScroll: true });
              }}
            >
              <span className="glyph">
                <ToolIcon id={t.id} />
              </span>
              <span className="lbl">{t.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Not a canvas tool: opens the Photos tab (Unsplash search) in the dock. */
function PhotosSlot() {
  const active = useDoc((s) => s.dockTab === "photos");
  return (
    <div className={`vl-slot${active ? " active" : ""}`}>
      <button
        className={`vl-tool${active ? " active" : ""}`}
        title="Free stock photos (Unsplash)"
        aria-label="Photos — search free stock photos"
        aria-pressed={active}
        onClick={() => useDoc.getState().openPhotos()}
      >
        <span className="glyph">
          <Images size={ICON_SIZE} strokeWidth={ICON_STROKE} aria-hidden="true" focusable="false" />
        </span>
        <span className="lbl">Photos</span>
      </button>
    </div>
  );
}

export default function LeftRail() {
  // canvas gestures lock the rail: no hover-expand, no flyouts mid-drag
  const gestureActive = useDoc((s) => s.gestureActive);
  return (
    <nav className={`vl-rail${gestureActive ? " vl-rail-locked" : ""}`} aria-label="Tools">
      {TOOL_GROUPS.map((g) => (
        <Slot key={g.id} group={g} />
      ))}
      <PhotosSlot />
    </nav>
  );
}
