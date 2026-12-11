// Type on a path — attach / release / flip (Illustrator Type on a Path tool).
// Attaching absorbs the path into the text (its world geometry becomes
// `onPath.d`, relative to the text box), so nothing references another
// object and moving/deleting either side can never leave a dangling link.
import {
  bezierToPath, shapeToPath, uid, ONPATH_MAX_D,
  type BezNode, type PathObj, type TextObj, type VecObject,
} from "./types";
import { pathLine, syncTextBox } from "./text";
import { parsePathData } from "./pathData";
import { useDoc } from "../store/doc";

type Pt = { x: number; y: number };

/** First subpath of an object's d, in world space (rotation applied). */
function worldSubpath(p: PathObj): { nodes: BezNode[]; closed: boolean } | null {
  const subs = parsePathData(p.d ?? "");
  const sub = subs?.find((s) => s.nodes.length >= 2);
  if (!sub) return null;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const a = ((p.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const pt = (x: number, y: number): Pt => {
    const wx = p.x + x, wy = p.y + y;
    return { x: cx + (wx - cx) * cos - (wy - cy) * sin, y: cy + (wx - cx) * sin + (wy - cy) * cos };
  };
  const vec = (v: Pt | null): Pt | null => (v ? { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos } : null);
  return {
    closed: sub.closed,
    nodes: sub.nodes.map((n) => ({ ...pt(n.x, n.y), h1: vec(n.h1), h2: vec(n.h2), ...(n.t ? { t: n.t } : {}) })),
  };
}

/** Put text on a path. Returns the replacement text (the path object is
 *  consumed by the caller), or an error saying why it can't attach. */
export function attachTextToPath(t: TextObj, p: VecObject): TextObj | { error: string } {
  // shapes (ellipse = text around a circle) convert on the fly
  const pp = p.kind === "path" ? p : p.kind === "text" || p.kind === "image" ? null : shapeToPath(p);
  if (!pp) return { error: "pick a path or a shape to follow" };
  const sub = worldSubpath(pp);
  if (!sub) return { error: "that path has no segments to follow" };
  // box = path extent (anchors + handles) padded by one font size
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  for (const n of sub.nodes) {
    grow(n.x, n.y);
    if (n.h1) grow(n.x + n.h1.x, n.y + n.h1.y);
    if (n.h2) grow(n.x + n.h2.x, n.y + n.h2.y);
  }
  const pad = Math.ceil(t.fontSize);
  const x = Math.floor(x0 - pad), y = Math.floor(y0 - pad);
  const nodes = sub.nodes.map((n) => ({ ...n, x: n.x - x, y: n.y - y }));
  const d = bezierToPath(nodes, sub.closed);
  if (d.length > ONPATH_MAX_D) return { error: "that path is too detailed to follow — simplify it first" };
  const { curve: _c, ...rest } = t;
  return {
    ...rest,
    x, y,
    w: Math.ceil(x1 + pad) - x,
    h: Math.ceil(y1 + pad) - y,
    rotation: 0,
    wrapW: null,
    lines: [pathLine(t.text)],
    onPath: { d, offset: 0 },
  } as TextObj;
}

/** Parse the app's own absolute M/L/C/Z output back into nodes. */
function ownNodes(d: string): { nodes: BezNode[]; closed: boolean } | null {
  const subs = parsePathData(d);
  const sub = subs?.[0];
  return sub && sub.nodes.length >= 2 ? sub : null;
}

/** Run the text along the other side: reverse the baseline direction. */
export function flipTextPath(t: TextObj): TextObj {
  if (!t.onPath) return t;
  const sub = ownNodes(t.onPath.d);
  if (!sub) return t;
  const nodes = [...sub.nodes].reverse().map((n) => ({ ...n, h1: n.h2, h2: n.h1 }));
  return { ...t, onPath: { ...t.onPath, d: bezierToPath(nodes, sub.closed) } };
}

/** Release: the text goes straight again (sitting on the path's start) and
 *  the baseline comes back as an editable path. */
export function releaseTextPath(t: TextObj): VecObject[] {
  if (!t.onPath) {
    if (!t.curve) return [t];
    const { curve: _c, ...plain } = t;
    const straight = { ...plain, wrapW: null } as TextObj;
    const m = syncTextBox(straight);
    const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
    return [{ ...straight, ...m, x: Math.round(cx - m.w / 2), y: Math.round(cy - m.h / 2) } as TextObj];
  }
  const sub = ownNodes(t.onPath.d);
  const { onPath: _p, curve: _c, ...plain } = t;
  const straight = { ...plain, wrapW: null } as TextObj;
  const m = syncTextBox(straight);
  const start = sub ? sub.nodes[0] : { x: 0, y: t.h / 2 };
  // positions below are in the text box's unrotated frame: a rotated box
  // carries both results round its centre, each keeping the rotation
  const rot = t.rotation % 360 !== 0 ? (t.rotation * Math.PI) / 180 : 0;
  const ccx = t.x + t.w / 2, ccy = t.y + t.h / 2;
  const place = (x: number, y: number, w: number, h: number) => {
    if (!rot) return { x, y };
    const lx = x + w / 2 - ccx, ly = y + h / 2 - ccy;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    return { x: ccx + lx * cos - ly * sin - w / 2, y: ccy + lx * sin + ly * cos - h / 2 };
  };
  const tp = place(t.x + start.x, t.y + start.y - t.fontSize * 0.85, m.w, m.h);
  const text = {
    ...straight, ...m,
    x: Math.round(tp.x),
    y: Math.round(tp.y),
  } as TextObj;
  if (!sub) return [text];
  // the path's own box hugs its anchors (the text box carried font padding)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of sub.nodes) {
    x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y);
  }
  const nodes = sub.nodes.map((n) => ({ ...n, x: n.x - x0, y: n.y - y0 }));
  const pw = Math.max(1, x1 - x0), ph = Math.max(1, y1 - y0);
  const pp = place(t.x + x0, t.y + y0, pw, ph);
  const path: PathObj = {
    id: uid(), name: `${t.name} path`, kind: "path",
    x: pp.x, y: pp.y, w: pw, h: ph, rotation: t.rotation,
    fill: "transparent", stroke: "#9ca3af", strokeWidth: 1, opacity: 100,
    d: bezierToPath(nodes, sub.closed),
    nodes,
    ...(t.groupId ? { groupId: t.groupId } : {}),
  };
  return [path, text];
}

// ---------- store commands (one undo step each; reasons on the flash line) ----------

const flash = (msg: string) => {
  useDoc.getState().setJimooError(`text path: ${msg}`);
  setTimeout(() => {
    if (useDoc.getState().jimooError === `text path: ${msg}`) useDoc.getState().setJimooError("");
  }, 3000);
};

/** Selection = one text + one path: the path becomes the text's baseline. */
export function attachSelectionToPath(): boolean {
  const st = useDoc.getState();
  const sel = st.objects.filter((o) => st.selection.includes(o.id) && !o.locked && !o.hidden);
  const t = sel.find((o): o is TextObj => o.kind === "text");
  const p = sel.find((o) => o.kind !== "text");
  if (sel.length !== 2 || !t || !p) {
    flash("select one text and one path");
    return false;
  }
  if (p.repeat) {
    flash("the path has a live repeat — expand it first");
    return false;
  }
  const res = attachTextToPath(t, p);
  if ("error" in res) {
    flash(res.error);
    return false;
  }
  // a frame that clips other objects can't vanish under them
  if (st.objects.some((o) => o.clip?.frameId === p.id)) {
    flash("that path is a NestClip frame — release its contents first");
    return false;
  }
  st.checkpoint();
  useDoc.setState((s) => ({
    objects: s.objects.filter((o) => o.id !== p.id).map((o) => (o.id === t.id ? res : o)),
    selection: [t.id],
  }));
  return true;
}

/** Arc / attached text back to straight text; an attached baseline comes
 *  back as a path right below the text in z-order. */
export function releaseSelectionTextPath(): void {
  const st = useDoc.getState();
  const targets = new Set(
    st.objects
      .filter((o) => st.selection.includes(o.id) && o.kind === "text" && (o.onPath || o.curve) && !o.locked)
      .map((o) => o.id)
  );
  if (!targets.size) return;
  st.checkpoint();
  useDoc.setState((s) => ({
    objects: s.objects.flatMap((o) => (targets.has(o.id) && o.kind === "text" ? releaseTextPath(o) : [o])),
  }));
}

/** Run the selected attached text along the other side of its path. */
export function flipSelectionTextPath(): void {
  const st = useDoc.getState();
  const ids = new Set(st.objects.filter((o) => st.selection.includes(o.id) && o.kind === "text" && o.onPath && !o.locked).map((o) => o.id));
  if (!ids.size) return;
  st.checkpoint();
  useDoc.setState((s) => ({
    objects: s.objects.map((o) => (ids.has(o.id) && o.kind === "text" ? flipTextPath(o) : o)),
  }));
}
