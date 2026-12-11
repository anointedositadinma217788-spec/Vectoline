// Focus tool (user 2026-12-07): the user pins Gimoo to one or more objects
// on the canvas; the next commands in chat are aimed at them. Pure helpers —
// the store keeps the ids (doc.ts aiFocus), RightDock applies them on send.
import type { VecObject } from "../canvas/types";

/** focus ids that still point at a visible object, in pick order */
export function liveFocus(objects: VecObject[], ids: string[]): string[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  return ids.filter((id, i) => ids.indexOf(id) === i && byId.has(id) && !byId.get(id)!.hidden);
}

/** short human name of one object: its layer name, else its text, else its kind */
export function focusName(o: VecObject): string {
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (name) return name.slice(0, 40);
  if (o.kind === "text" && typeof o.text === "string" && o.text.trim()) {
    const t = o.text.trim().replace(/\s+/g, " ");
    return `“${t.length > 28 ? t.slice(0, 27) + "…" : t}”`;
  }
  const KIND: Record<string, string> = {
    rect: "Rectangle", ellipse: "Ellipse", line: "Line", text: "Text", path: "Path",
    polygon: "Polygon", star: "Star", image: "Image",
  };
  return KIND[o.kind] ?? "Object";
}

/** chip / bubble label: "Heading" · "Photo + 2 more" */
export function focusLabel(objects: VecObject[], ids: string[]): string {
  const live = liveFocus(objects, ids);
  if (!live.length) return "";
  const first = objects.find((o) => o.id === live[0])!;
  return live.length === 1 ? focusName(first) : `${focusName(first)} + ${live.length - 1} more`;
}

/** The instruction sent ahead of the user's words. The focused objects are
 *  also made the selection for the turn, so the brain sees them as
 *  selIdx / "SELECTED" (and gets the close-up image of them). */
export function focusPrompt(objects: VecObject[], ids: string[], text: string): string {
  const live = liveFocus(objects, ids);
  if (!live.length) return text;
  const names = live.map((id) => focusName(objects.find((o) => o.id === id)!)).join(", ");
  const what = live.length === 1 ? "object" : `${live.length} objects`;
  return (
    `[FOCUS — the user pinned the selected ${what} (${names}) with the Focus tool. ` +
    `Apply this request ONLY to the selected ${live.length === 1 ? "object" : "objects"}; ` +
    `do not move, restyle, add or delete anything else unless the request explicitly asks for it.]\n` +
    text
  );
}
