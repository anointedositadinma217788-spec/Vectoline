// TouchActions — the on-screen stand-in for every keyboard / right-click /
// modifier command on touch screens (tasks/plan-2026-10-22-mobile.md, 1.6).
// Rendered inside the canvas on coarse pointers only; the phone shell reuses
// `touchActionItems` in its contextual bar. Desktop with a mouse never sees it.
import { useShallow } from "zustand/react/shallow";
import {
  Check, ClipboardPaste, Copy, CopyPlus, Group, Layers2, MoreHorizontal, MousePointer2, MoveHorizontal, Ruler, Scaling,
  ScanLine, TextCursor, TextSelect, Trash2, Ungroup, type LucideIcon,
} from "lucide-react";
import { useDoc, flashStatus } from "../store/doc";
import { isGrouped } from "../groups/groups";
import { sendCanvasCmd } from "./canvasCommands";
import { useViewport } from "./viewport";

export interface TouchAction {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  on?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

const SELECT_TOOLS = new Set(["move", "layout", "smart"]);

const clipFlash = (verb: string, n: number) =>
  flashStatus(n > 0 ? `${verb} ${n} object${n === 1 ? "" : "s"}` : verb === "pasted" ? "nothing pasted — clipboard empty" : "nothing copyable selected", 2200);

/** The action list for the current state; shared by the floating bar and the phone shell. */
export function useTouchActionItems(editingText: boolean): TouchAction[] {
  const s = useDoc(
    useShallow((st) => ({
      tool: st.tool,
      sel: st.selection,
      hasObjects: st.objects.length > 0,
      hasClip: !!st.clipboard,
      multi: st.multiSelect,
      area: st.areaSelect,
      measure: st.measureMode,
      lockAxis: st.lockAxis,
      freeResize: st.freeResize,
      grouped: st.selection.some((id) => isGrouped(st.objects.find((o) => o.id === id))),
      editable: st.selection.some((id) => {
        const o = st.objects.find((x) => x.id === id);
        return o && !o.locked && !o.hidden;
      }),
    }))
  );
  const st = () => useDoc.getState();
  if (editingText) {
    return [
      { id: "done", label: "Done", icon: Check, run: () => sendCanvasCmd("textDone"), on: true },
      { id: "word", label: "Word", icon: TextCursor, run: () => sendCanvasCmd("textSelectWord") },
      { id: "all", label: "All", icon: TextSelect, run: () => sendCanvasCmd("textSelectAll") },
    ];
  }
  if (s.tool === "bezier") {
    return [
      { id: "finish", label: "Finish", icon: Check, run: () => sendCanvasCmd("finishPath"), on: true },
      { id: "close", label: "Close", icon: ScanLine, run: () => sendCanvasCmd("closePath") },
      { id: "cancel", label: "Cancel", icon: Trash2, run: () => sendCanvasCmd("cancelPath"), danger: true },
    ];
  }
  if (s.tool === "node") {
    return [
      { id: "delNodes", label: "Delete", icon: Trash2, run: () => sendCanvasCmd("deleteNodes"), danger: true },
      { id: "allNodes", label: "All nodes", icon: TextSelect, run: () => sendCanvasCmd("selectAllNodes") },
      { id: "area", label: "Area", icon: ScanLine, on: s.area, run: () => st().setAreaSelect(!s.area) },
      { id: "multi", label: "Multi", icon: Layers2, on: s.multi, run: () => st().setMultiSelect(!s.multi) },
      { id: "more", label: "More", icon: MoreHorizontal, run: () => sendCanvasCmd("more") },
    ];
  }
  if (!SELECT_TOOLS.has(s.tool)) return [];
  if (s.sel.length === 0) {
    return [
      { id: "paste", label: "Paste", icon: ClipboardPaste, disabled: !s.hasClip, run: () => clipFlash("pasted", st().pasteClipboard()) },
      { id: "selectAll", label: "Select all", icon: TextSelect, disabled: !s.hasObjects, run: () => st().selectAll() },
      { id: "area", label: "Area", icon: ScanLine, on: s.area, run: () => st().setAreaSelect(!s.area) },
      { id: "multi", label: "Multi", icon: Layers2, on: s.multi, run: () => st().setMultiSelect(!s.multi) },
      { id: "more", label: "More", icon: MoreHorizontal, run: () => sendCanvasCmd("more") },
    ];
  }
  return [
    { id: "dup", label: "Duplicate", icon: CopyPlus, disabled: !s.editable, run: () => st().duplicateSelection() },
    { id: "del", label: "Delete", icon: Trash2, disabled: !s.editable, danger: true, run: () => st().deleteSelection() },
    s.grouped
      ? { id: "ungroup", label: "Ungroup", icon: Ungroup, run: () => st().ungroupSelection() }
      : { id: "group", label: "Group", icon: Group, disabled: s.sel.length < 2, run: () => st().groupSelection() },
    { id: "copy", label: "Copy", icon: Copy, disabled: !s.editable, run: () => clipFlash("copied", st().copySelection()) },
    { id: "paste", label: "Paste", icon: ClipboardPaste, disabled: !s.hasClip, run: () => clipFlash("pasted", st().pasteClipboard()) },
    { id: "multi", label: "Multi", icon: Layers2, on: s.multi, run: () => st().setMultiSelect(!s.multi) },
    { id: "beneath", label: "Beneath", icon: MousePointer2, run: () => sendCanvasCmd("beneath") },
    // tap another object to see the gaps between it and the selection
    { id: "measure", label: "Measure", icon: Ruler, on: s.measure, run: () => st().setMeasureMode(!s.measure) },
    // modifier keys for fingers: Shift-like axis lock for moves, free corner resize
    { id: "axis", label: "Lock axis", icon: MoveHorizontal, on: s.lockAxis, run: () => st().setLockAxis(!s.lockAxis) },
    { id: "free", label: "Free size", icon: Scaling, on: s.freeResize, run: () => st().setFreeResize(!s.freeResize) },
    { id: "more", label: "More", icon: MoreHorizontal, run: () => sendCanvasCmd("more") },
  ];
}

/** The buttons alone (the phone contextual row embeds them in its own scroller). */
export function TouchStrip({ items }: { items: TouchAction[] }) {
  return (
    <>
      {items.map((it) => {
        const Icon = it.icon;
        return (
          <button
            key={it.id}
            type="button"
            className={`vl-touch-act${it.on ? " on" : ""}${it.danger ? " danger" : ""}`}
            disabled={it.disabled}
            aria-pressed={it.on}
            onClick={it.run}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{it.label}</span>
          </button>
        );
      })}
    </>
  );
}

export default function TouchActions({ editingText }: { editingText: boolean }) {
  const vp = useViewport();
  const items = useTouchActionItems(editingText);
  // phones get these in the contextual row of the phone shell (ui/phone/PhoneBar.tsx)
  if (!vp.coarse || vp.mode === "phone" || items.length === 0) return null;
  return (
    <div
      className="vl-touch-acts"
      data-ui=""
      role="toolbar"
      aria-label="Selection actions"
      // presses must never reach the canvas handlers underneath, and must not
      // take focus from the text editor (Word / All / Done act on it)
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <TouchStrip items={items} />
    </div>
  );
}
