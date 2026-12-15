// The tool catalogue: the rail's flyout groups (LeftRail) and the phone
// shell's flat tool strip (phone/PhoneBar) list the same tools from here.
import type { ToolId } from "../store/doc";

/** A canvas tool, or a panel action (`panel: "photos"` opens the Stock dock
 *  tab instead of becoming the active canvas tool — see LeftRail/PhoneBar). */
export type RailTool =
  | { id: ToolId; label: string; tip: string; key: string }
  | { id: "photos"; label: string; tip: string; key: string; panel: "photos" };

export interface RailGroup {
  id: string;
  label: string;
  tools: RailTool[];
}

/** The tool catalogue: the rail's flyout groups, and the phone shell's flat strip. */
export const TOOL_GROUPS: RailGroup[] = [
  {
    id: "select",
    label: "Select",
    tools: [
      { id: "move", label: "Move", tip: "Select / move (V)", key: "V" },
      { id: "zoom", label: "Zoom", tip: "Zoom in/out (Z)", key: "Z" },
    ],
  },
  {
    id: "draw",
    label: "Draw",
    tools: [
      { id: "rect", label: "Rect", tip: "Rectangle (R)", key: "R" },
      { id: "ellipse", label: "Ellipse", tip: "Circle / ellipse (O)", key: "O" },
      { id: "line", label: "Line", tip: "Line (L)", key: "L" },
      { id: "polygon", label: "Poly", tip: "Polygon (U)", key: "U" },
      { id: "star", label: "Star", tip: "Star", key: "" },
      { id: "spiral", label: "Spiral", tip: "Spiral", key: "" },
    ],
  },
  {
    id: "curve",
    label: "Curve",
    tools: [
      { id: "pen", label: "Freehand", tip: "Freehand path (P with nothing selected)", key: "P" },
      { id: "bezier", label: "Bezier", tip: "Bezier pen (B)", key: "B" },
      { id: "node", label: "Node", tip: "Edit path nodes (N)", key: "N" },
    ],
  },
  {
    id: "text",
    label: "Text",
    tools: [{ id: "text", label: "Text", tip: "Click-to-place text (T)", key: "T" }],
  },
  {
    id: "paint",
    label: "Paint",
    tools: [{ id: "eye", label: "Pick", tip: "Eyedropper (I)", key: "I" }],
  },
  {
    id: "effects",
    label: "Effects",
    tools: [
      { id: "blur", label: "Blur", tip: "Blur effect: click an object to blur it (radius in the options bar)", key: "" },
      { id: "shadow", label: "Shadow", tip: "Shadow effect: click an object to add a drop shadow (tune it in the options bar)", key: "" },
    ],
  },
  {
    id: "layout",
    label: "Layout",
    tools: [
      { id: "layout", label: "Grid", tip: "Layout Blueprint guides and settings", key: "" },
      { id: "smart", label: "Smart", tip: "Smart Layout: snap to objects, page, grid and equal spacing (S)", key: "S" },
    ],
  },
  {
    id: "modify",
    label: "Modify",
    tools: [
      { id: "break", label: "Break", tip: "Shape to editable path", key: "" },
      { id: "eraser", label: "Eraser", tip: "Erase from shape (E)", key: "E" },
    ],
  },
  {
    id: "ai",
    label: "Gimoo",
    tools: [{ id: "focus", label: "Focus", tip: "Focus Gimoo: click an object, then ask in chat (G)", key: "G" }],
  },
  {
    id: "images",
    label: "Images",
    tools: [
      { id: "image", label: "Import", tip: "Import image — then click the canvas to place it", key: "" },
      { id: "photos", label: "Stock", tip: "Free stock photos (Unsplash)", key: "", panel: "photos" },
    ],
  },
];
