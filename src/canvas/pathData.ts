// SVG path data (the d attribute) → bezier subpaths. Split out of
// svgImport.ts so text-on-path and Create Outlines (eager, small) don't pull
// the whole SVG importer (~40 KB) into the startup bundle.
import type { BezNode } from "./types";

/** SVG import cap: a hostile/pathological file degrades, never hangs. */
export const SVG_MAX_BYTES = 3_000_000;
export const MAX_NODES = 4000; // bezier nodes per path element

// ---------- path data → bezier subpaths ----------
export interface Sub {
  nodes: BezNode[];
  closed: boolean;
}

/** Arc endpoint → cubic segments (SVG F.6.5 + ≤90° slices). */
function arcCubics(
  x1: number, y1: number, rxIn: number, ryIn: number, phiDeg: number,
  fa: number, fs: number, x2: number, y2: number
): { c1: { x: number; y: number }; c2: { x: number; y: number }; p: { x: number; y: number } }[] {
  let rx = Math.abs(rxIn), ry = Math.abs(ryIn);
  if (rx < 1e-9 || ry < 1e-9 || (x1 === x2 && y1 === y2)) {
    return [{ c1: { x: x1, y: y1 }, c2: { x: x2, y: y2 }, p: { x: x2, y: y2 } }];
  }
  const phi = (phiDeg * Math.PI) / 180;
  const cosP = Math.cos(phi), sinP = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cosP * dx + sinP * dy;
  const y1p = -sinP * dx + cosP * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }
  const sign = fa !== fs ? 1 : -1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2;
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) || 1;
    let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dT = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dT > 0) dT -= 2 * Math.PI;
  if (fs && dT < 0) dT += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dT) / (Math.PI / 2)));
  const out: { c1: { x: number; y: number }; c2: { x: number; y: number }; p: { x: number; y: number } }[] = [];
  const at = (t: number) => ({
    x: cx + rx * Math.cos(t) * cosP - ry * Math.sin(t) * sinP,
    y: cy + rx * Math.cos(t) * sinP + ry * Math.sin(t) * cosP,
  });
  const dAt = (t: number) => ({
    x: -rx * Math.sin(t) * cosP - ry * Math.cos(t) * sinP,
    y: -rx * Math.sin(t) * sinP + ry * Math.cos(t) * cosP,
  });
  for (let i = 0; i < segs; i++) {
    const ta = t1 + (dT * i) / segs;
    const tb = t1 + (dT * (i + 1)) / segs;
    const k = ((4 / 3) * Math.tan((tb - ta) / 4));
    const pa = at(ta), pb = at(tb), da = dAt(ta), db = dAt(tb);
    out.push({
      c1: { x: pa.x + k * da.x, y: pa.y + k * da.y },
      c2: { x: pb.x - k * db.x, y: pb.y - k * db.y },
      p: pb,
    });
  }
  return out;
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;

/** Full `d` parser: M/L/H/V/C/S/Q/T/A/Z, absolute + relative. Returns null on
 *  garbage or node-cap overflow (caller skips the element with a warning). */
export function parsePathData(d: string): Sub[] | null {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens) return null;
  const subs: Sub[] = [];
  let cur: Sub | null = null;
  let x = 0, y = 0; // current point
  let sx = 0, sy = 0; // subpath start
  // reflected control: S reflects only after C/S, T only after Q/T (spec);
  // after any other command the control point is the current point
  let px: number | null = null, py = 0, pq = false;
  let cmd = "";
  let fresh = false; // a command letter was just read (no coordinates yet)
  let i = 0;
  let nodes = 0;
  const num = () => {
    const v = Number(tokens[i++]);
    return Number.isFinite(v) ? v : 0;
  };
  // arc flags are single 0/1 chars and svgo packs them: "a5 5 0 0110 0"
  // tokenizes "0110" as one number, so peel one digit off it
  const flag = () => {
    const t = tokens[i];
    if (typeof t === "string" && t.length > 1 && (t[0] === "0" || t[0] === "1")) {
      tokens[i] = t.slice(1);
      return t[0] === "1" ? 1 : 0;
    }
    return num() ? 1 : 0;
  };
  const begin = (nx: number, ny: number) => {
    cur = { nodes: [{ x: nx, y: ny, h1: null, h2: null }], closed: false };
    subs.push(cur);
    x = sx = nx;
    y = sy = ny;
  };
  const lineTo = (nx: number, ny: number) => {
    if (!cur) begin(x, y);
    cur!.nodes.push({ x: nx, y: ny, h1: null, h2: null });
    x = nx;
    y = ny;
  };
  const curveTo = (c1x: number, c1y: number, c2x: number, c2y: number, nx: number, ny: number) => {
    if (!cur) begin(x, y);
    const prev = cur!.nodes[cur!.nodes.length - 1];
    const h2 = { x: c1x - prev.x, y: c1y - prev.y };
    if (Math.abs(h2.x) > 1e-6 || Math.abs(h2.y) > 1e-6) prev.h2 = h2;
    const h1 = { x: c2x - nx, y: c2y - ny };
    cur!.nodes.push({
      x: nx, y: ny,
      h1: Math.abs(h1.x) > 1e-6 || Math.abs(h1.y) > 1e-6 ? h1 : null,
      h2: null,
    });
    x = nx;
    y = ny;
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z]$/.test(t)) {
      cmd = t;
      fresh = true;
      i++;
      if (cmd === "Z" || cmd === "z") {
        if (cur !== null) {
          const c: Sub = cur;
          c.closed = true;
          // explicit return-to-start: drop a STRAIGHT duplicate (Z redraws
          // it); keep a CURVED one (Z's closing line degenerates to zero)
          const first = c.nodes[0], last = c.nodes[c.nodes.length - 1];
          if (c.nodes.length > 1 && near(first, last) && !last.h1) c.nodes.pop();
          x = sx;
          y = sy;
          cur = null;
        }
        px = null;
        continue;
      }
      continue;
    }
    // implicit command repetition (M → L per spec): only for pairs AFTER the
    // first one, an explicit M always starts a new subpath
    if (!cmd) return null;
    if ((cmd === "M" || cmd === "m") && !fresh) cmd = cmd === "M" ? "L" : "l";
    fresh = false;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (++nodes > MAX_NODES) return null;
    switch (C) {
      case "M": {
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        cur = null;
        begin(nx, ny);
        px = null;
        break;
      }
      case "L": {
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        lineTo(nx, ny);
        px = null;
        break;
      }
      case "H": {
        lineTo(num() + (rel ? x : 0), y);
        px = null;
        break;
      }
      case "V": {
        lineTo(x, num() + (rel ? y : 0));
        px = null;
        break;
      }
      case "C": {
        const c1x = num() + (rel ? x : 0), c1y = num() + (rel ? y : 0);
        const c2x = num() + (rel ? x : 0), c2y = num() + (rel ? y : 0);
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        curveTo(c1x, c1y, c2x, c2y, nx, ny);
        px = 2 * nx - c2x;
        py = 2 * ny - c2y;
        pq = false;
        break;
      }
      case "S": {
        const c2x = num() + (rel ? x : 0), c2y = num() + (rel ? y : 0);
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        const c1x = px === null || pq ? x : px, c1y = px === null || pq ? y : py;
        curveTo(c1x, c1y, c2x, c2y, nx, ny);
        px = 2 * nx - c2x;
        py = 2 * ny - c2y;
        pq = false;
        break;
      }
      case "Q": {
        const qx = num() + (rel ? x : 0), qy = num() + (rel ? y : 0);
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        // quadratic → cubic (exact)
        curveTo(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), nx + (2 / 3) * (qx - nx), ny + (2 / 3) * (qy - ny), nx, ny);
        px = 2 * nx - qx;
        py = 2 * ny - qy;
        pq = true;
        break;
      }
      case "T": {
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        const qx: number = px === null || !pq ? x : px, qy: number = px === null || !pq ? y : py;
        curveTo(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), nx + (2 / 3) * (qx - nx), ny + (2 / 3) * (qy - ny), nx, ny);
        px = 2 * nx - qx;
        py = 2 * ny - qy;
        pq = true;
        break;
      }
      case "A": {
        const rx = num(), ry = num(), rot = num();
        const fa = flag(), fs = flag();
        const nx = num() + (rel ? x : 0), ny = num() + (rel ? y : 0);
        for (const seg of arcCubics(x, y, rx, ry, rot, fa, fs, nx, ny)) {
          curveTo(seg.c1.x, seg.c1.y, seg.c2.x, seg.c2.y, seg.p.x, seg.p.y);
          if (++nodes > MAX_NODES) return null;
        }
        px = null;
        break;
      }
      default:
        return null;
    }
  }
  return subs.filter((s) => s.nodes.length >= 2 || (s.nodes.length === 1 && s.closed));
}
