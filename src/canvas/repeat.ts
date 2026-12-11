// Live repeat geometry (Illustrator Object › Repeat). One source of truth for
// the canvas renderer, export, bounds and Expand: each copy is an affine
// matrix applied to the whole rendered object (rotation included).
import {
  sanitizeRepeat, transformObject, uid,
  type Box, type Repeat, type VecObject,
} from "./types";

/** SVG matrix(a b c d e f): x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Mat = [number, number, number, number, number, number];

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function matSvg(m: Mat): string {
  return `matrix(${m.map(r4).join(" ")})`;
}

export function applyMat(m: Mat, p: { x: number; y: number }): { x: number; y: number } {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** World-space corners of the object box (rotation applied). */
function corners(o: VecObject): { x: number; y: number }[] {
  const x0 = Math.min(o.x, o.x + o.w), x1 = Math.max(o.x, o.x + o.w);
  const y0 = Math.min(o.y, o.y + o.h), y1 = Math.max(o.y, o.y + o.h);
  const pts = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  if (!o.rotation) return pts;
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const a = (o.rotation * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return pts.map((p) => ({
    x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
    y: cy + (p.x - cx) * sin + (p.y - cy) * cos,
  }));
}

function aabb(pts: { x: number; y: number }[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Rotation about (cx, cy) by `deg`. */
function rotAbout(deg: number, cx: number, cy: number): Mat {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
}

/** The validated repeat of an object, or null (garbage never renders). */
export function repeatOf(o: VecObject): Repeat | null {
  return o.repeat ? sanitizeRepeat(o.repeat) : null;
}

/**
 * Matrices of the extra copies (the object itself is not included).
 * - radial: copies orbit a centre `radius` below the object's centre, so the
 *   object sits at 12 o'clock; `rotate` turns each copy to face the centre.
 * - grid: steps by the rotated bounds plus the gaps, right then down.
 * - mirror: one reflected copy across a line just past the right (x) or
 *   bottom (y) edge, `gap` apart.
 */
export function repeatMatrices(o: VecObject): Mat[] {
  const r = repeatOf(o);
  if (!r) return [];
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const out: Mat[] = [];
  switch (r.mode) {
    case "radial": {
      const ox = cx, oy = cy + r.radius;
      for (let i = 1; i < r.count; i++) {
        const m = rotAbout((360 * i) / r.count, ox, oy);
        if (r.rotate) out.push(m);
        else {
          const p = applyMat(m, { x: cx, y: cy });
          out.push([1, 0, 0, 1, p.x - cx, p.y - cy]);
        }
      }
      break;
    }
    case "grid": {
      const b = aabb(corners(o));
      const sx = b.w + r.gapX, sy = b.h + r.gapY;
      for (let j = 0; j < r.rows; j++) {
        for (let i = 0; i < r.cols; i++) {
          if (i || j) out.push([1, 0, 0, 1, i * sx, j * sy]);
        }
      }
      break;
    }
    case "mirror": {
      const b = aabb(corners(o));
      if (r.axis === "x") out.push([-1, 0, 0, 1, 2 * (b.x + b.w + r.gap / 2), 0]);
      else out.push([1, 0, 0, -1, 0, 2 * (b.y + b.h + r.gap / 2)]);
      break;
    }
  }
  return out;
}

/** Bounds of the object plus every copy (rotation-aware, stroke excluded). */
export function repeatBounds(o: VecObject): Box {
  const c = corners(o);
  const pts = [...c];
  for (const m of repeatMatrices(o)) for (const p of c) pts.push(applyMat(m, p));
  return aabb(pts);
}

/** Bake the copies into real objects. Returns the objects that replace `o`
 *  (the source first, without `repeat`, then each copy), sharing one group
 *  tag so they still move together. */
export function expandRepeat(o: VecObject): VecObject[] {
  const r = repeatOf(o);
  const { repeat: _drop, ...plain } = o as VecObject & { repeat?: unknown };
  const src = plain as VecObject;
  if (!r) return [src];
  const groupId = o.groupId ?? uid();
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const copies: VecObject[] = [];
  repeatMatrices(o).forEach((m, i) => {
    let c: VecObject;
    if (r.mode === "mirror") {
      // flip in place (transformObject's own-box mirror), then move across
      const box = { x: o.x, y: o.y, w: o.w, h: o.h };
      const f = transformObject(src, box, box, { mx: r.axis === "x", my: r.axis === "y" });
      const p = applyMat(m, { x: cx, y: cy });
      c = { ...f, x: f.x + p.x - cx, y: f.y + p.y - cy } as VecObject;
    } else {
      const p = applyMat(m, { x: cx, y: cy });
      const turn = r.mode === "radial" && r.rotate ? (360 * (i + 1)) / r.count : 0;
      const rotation = turn ? ((((o.rotation + turn) % 360) + 540) % 360) - 180 : o.rotation;
      c = { ...src, x: o.x + p.x - cx, y: o.y + p.y - cy, rotation } as VecObject;
    }
    copies.push({ ...c, id: uid(), name: `${o.name} ${i + 2}`, groupId } as VecObject);
  });
  return [{ ...src, groupId } as VecObject, ...copies];
}
