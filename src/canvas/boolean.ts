import { union, intersection, difference, xor } from "polygon-clipping";
import type { VecObject } from "./types";
import { polygonPoints, starPoints, parsePathPoints, isClosedPath, isPlainPolylineD, freehandToPath, uid } from "./types";
import { clipRefOf } from "./clip";

export type BooleanMode = "union" | "subtract" | "intersect" | "exclude";

type Ring = [number, number][];

/** Ellipse approximated as a 48-gon (smooth at export zoom, cheap). */
function ellipseRing(o: { x: number; y: number; w: number; h: number }): Ring {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const rx = Math.max(0, o.w / 2), ry = Math.max(0, o.h / 2);
  const pts: Ring = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return pts;
}

function ptsOf(str: string): Ring {
  return str.split(" ").map((s) => {
    const [x, y] = s.split(",").map(Number);
    return [x, y] as [number, number];
  });
}

/** World-space outer ring for supported shapes. Null when not combinable
 *  (text/image/line/open path, bezier curves, bad geometry). Pure. */
export function shapeRingWorld(o: VecObject): Ring | null {
  try {
    if (!o || typeof o.w !== "number" || typeof o.h !== "number") return null;
    if (!(o.w > 0 && o.h > 0) || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
    let local: Ring | null = null;
    switch (o.kind) {
      case "rect":
        local = [[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]];
        break;
      case "ellipse":
        // ellipseRing is centered; shift into local frame
        local = ellipseRing({ x: 0, y: 0, w: o.w, h: o.h });
        break;
      case "polygon":
        local = ptsOf(polygonPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.sides)).map(
          ([px, py]) => [px, py] as [number, number]
        );
        break;
      case "star":
        local = ptsOf(
          starPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.points, o.innerRatio)
        ).map(([px, py]) => [px, py] as [number, number]);
        break;
      case "path": {
        // v1: one closed straight-segment ring only. Curves, relative
        // commands and compound subpaths would be flattened into garbage.
        if (!isClosedPath(o.d ?? "") || !isPlainPolylineD(o.d)) return null;
        const pts = parsePathPoints(o.d ?? "");
        if (pts.length < 3) return null;
        local = pts.map((p) => [p.x, p.y] as [number, number]);
        break;
      }
      default:
        return null; // text/image/line are not combinable
    }
    if (!local || local.length < 3) return null;
    // to world (bake rotation in, output resets to 0)
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const a = ((o.rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    return local.map(([lx, ly]) => {
      const wx = o.x + lx, wy = o.y + ly;
      if (!a) return [wx, wy] as [number, number];
      const dx = wx - cx, dy = wy - cy;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos] as [number, number];
    });
  } catch {
    return null;
  }
}

export interface BooleanResult {
  d: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** only for a single-ring result; compound results (pieces/holes) have none */
  nodes?: { x: number; y: number; h1: null; h2: null }[];
}

/** Combine world rings with polygon-clipping. First geometry wins the
 *  subtract base (sources[0] minus the rest). Null on empty/unsupported.
 *  Never throws. Every piece and hole is kept: a multi-ring result becomes a
 *  compound path (polygon-clipping winds holes opposite to outers, so the
 *  default nonzero fill punches them). */
export function combineRings(rings: Ring[], mode: BooleanMode): BooleanResult | null {
  try {
    if (!Array.isArray(rings) || rings.length < 2) return null;
    const clean = rings.filter((r) => Array.isArray(r) && r.length >= 3);
    if (clean.length < 2) return null;
    const geoms = clean.map((r) => [[r]]);
    const call = (fn: (...args: unknown[]) => unknown, args: unknown[]): Ring[][][] | null => {
      try {
        return fn(...args) as Ring[][][] | null;
      } catch {
        return null;
      }
    };
    let out: Ring[][][] | null = null;
    if (mode === "union") out = call(union as (...a: unknown[]) => unknown, geoms);
    else if (mode === "intersect") out = call(intersection as (...a: unknown[]) => unknown, geoms);
    else if (mode === "exclude") out = call(xor as (...a: unknown[]) => unknown, geoms);
    else {
      // subtract: fold sources[1..] out of sources[0]
      let acc: unknown = [[clean[0]]];
      for (let i = 1; i < clean.length; i++) {
        acc = call(difference as (...a: unknown[]) => unknown, [acc, [[clean[i]]]]);
        if (!acc || (acc as Ring[][][]).length === 0) return null;
      }
      out = acc as Ring[][][] | null;
    }
    if (!out || out.length === 0) return null;
    const area = (r: Ring) => {
      let sum = 0;
      for (let i = 0; i < r.length; i++) {
        const [x1, y1] = r[i];
        const [x2, y2] = r[(i + 1) % r.length];
        sum += x1 * y2 - x2 * y1;
      }
      return Math.abs(sum / 2);
    };
    const kept: Ring[] = [];
    for (const poly of out) {
      const prs = poly as unknown as Ring[];
      const outer = prs[0];
      if (!outer || outer.length < 3 || area(outer) < 1) continue;
      for (const r of prs) if (r.length >= 3 && area(r) >= 0.5) kept.push(r);
    }
    if (kept.length === 0) return null;
    const all = kept.flat();
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const bx = Math.min(...xs), by = Math.min(...ys);
    const bw = Math.max(1, Math.round((Math.max(...xs) - bx) * 10) / 10);
    const bh = Math.max(1, Math.round((Math.max(...ys) - by) * 10) / 10);
    const locals = kept.map((r) => {
      // polygon-clipping repeats the first point at the end: drop it
      const open = r.length > 3 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]
        ? r.slice(0, -1)
        : r;
      return open.map(([px, py]) => ({
        x: Math.round((px - bx) * 10) / 10,
        y: Math.round((py - by) * 10) / 10,
        h1: null as null,
        h2: null as null,
      }));
    });
    const d = locals.map((l) => freehandToPath(l) + " Z").join(" ");
    return {
      d,
      x: Math.round(bx * 10) / 10,
      y: Math.round(by * 10) / 10,
      w: bw,
      h: bh,
      ...(locals.length === 1 ? { nodes: locals[0] } : {}),
    };
  } catch {
    return null;
  }
}

/** High-level: combine objects → replacement path + ids to remove.
 *  Returns { error } when not combinable (caller surfaces the reason). */
export function combineObjects(
  objects: VecObject[],
  ids: string[],
  mode: BooleanMode,
  n: number
): { object: VecObject; removeIds: string[]; skipped: string[] } | { error: string } {
  const seen = new Set<string>();
  const sources: VecObject[] = [];
  const skipped: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const o = objects.find((x) => x.id === id);
    if (!o || o.locked || o.hidden) { skipped.push(id); continue; }
    sources.push(o);
  }
  if (sources.length < 2) return { error: "need 2+ editable shapes" };
  // live copies aren't geometry: combining would silently drop them
  const rep = sources.find((s) => s.repeat);
  if (rep) return { error: `"${rep.name}" has a live repeat — expand it first` };
  const rings: Ring[] = [];
  for (const s of sources) {
    const r = shapeRingWorld(s);
    if (!r) return { error: `"${s.name}" can't combine (text/image/line/curves excluded)` };
    rings.push(r);
  }
  const result = combineRings(rings, mode);
  if (!result) {
    return { error: mode === "union" ? "nothing to combine" : "shapes don't overlap — nothing to combine" };
  }
  return {
    object: booleanPathObject(sources, result, n),
    removeIds: sources.map((s) => s.id),
    skipped,
  };
}

/** Build the replacement path object from sources + a combine result. */
export function booleanPathObject(
  sources: VecObject[],
  result: BooleanResult,
  n: number
): VecObject {
  const first = sources[0];
  return {
    id: uid(),
    name: `combined ${n}`,
    kind: "path",
    x: result.x,
    y: result.y,
    w: result.w,
    h: result.h,
    rotation: 0,
    fill: first.fill,
    stroke: first.stroke,
    strokeWidth: first.strokeWidth,
    opacity: first.opacity,
    ...(first.strokeCap ? { strokeCap: first.strokeCap } : {}),
    ...(first.strokeJoin ? { strokeJoin: first.strokeJoin } : {}),
    ...(first.strokeDash ? { strokeDash: [...first.strokeDash] } : {}),
    ...(first.shadow ? { shadow: { ...first.shadow } } : {}),
    // the result takes the first source's place: group + clip membership too
    ...(first.groupId ? { groupId: first.groupId } : {}),
    ...(first.clip ? { clip: { ...first.clip } } : {}),
    d: result.d,
    ...(result.nodes ? { nodes: result.nodes.map((x) => ({ ...x })) } : {}),
  } as VecObject;
}

/**
 * Replace the combined sources with the result: it lands at the first
 * source's z-index (its group/clip context), and anything clipped to a
 * removed frame is released, exactly like delete does.
 */
export function applyCombine(
  objects: VecObject[],
  res: { object: VecObject; removeIds: string[] }
): VecObject[] {
  const gone = new Set(res.removeIds);
  const firstId = res.removeIds[0];
  let obj = res.object;
  const ownFrame = clipRefOf(obj);
  if (ownFrame && gone.has(ownFrame)) obj = { ...obj, clip: undefined };
  const out: VecObject[] = [];
  for (const o of objects) {
    if (o.id === firstId) out.push(obj);
    if (gone.has(o.id)) continue;
    const fid = clipRefOf(o);
    out.push(fid && gone.has(fid) ? { ...o, clip: undefined } : o);
  }
  return out;
}
