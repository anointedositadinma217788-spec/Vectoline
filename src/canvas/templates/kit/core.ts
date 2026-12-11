// Template kit — the building blocks every template is made from
// (tasks/plan-2026-11-05-templates.md). Coordinates are PAGE space
// (0,0 = page top-left); the kit converts to world space (page centred on
// the origin). Text is measured with the runtime's own layout, so a block's
// height is real and `k.below()` stacks elements without overlap.
import {
  uid, type EllipseObj, type Gradient, type ImageObj, type PathObj, type PolygonObj, type RectObj,
  type Shadow, type StarObj, type TextObj, type TextSpan, type VecObject,
} from "../../types";
import { layoutText, measureTextBlock, nearestWeight } from "../../text";
import { PALETTES, PAIRS, type FontPair, type Palette, type PaletteId, type PairId } from "./tokens";
import { PHOTOS, type KitPhoto } from "./photos";

export type Paint = string | Gradient;
export type Align = "left" | "center" | "right";

export interface ShapeOpts {
  name?: string;
  rx?: number;
  opacity?: number;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  shadow?: Shadow;
  rotation?: number;
  groupId?: string;
}

export interface Accent {
  /** substring of the text to restyle (first occurrence) */
  word: string;
  color?: string;
  font?: string;
  weight?: number;
}

export interface TextOpts {
  size: number;
  font: string;
  weight?: number;
  color: string;
  /** column width: text wraps inside it and `align` is relative to it */
  width?: number;
  align?: Align;
  /** letter spacing in em */
  tracking?: number;
  upper?: boolean;
  accent?: Accent | Accent[];
  name?: string;
  opacity?: number;
  shadow?: Shadow;
  rotation?: number;
  groupId?: string;
}

export interface PhotoOpts {
  shape?: "rect" | "round" | "circle" | "arch" | "blob" | "pill";
  rx?: number;
  /** 0–1 focal point used when cropping (0.5, 0.5 = centre) */
  focusX?: number;
  focusY?: number;
  /** >1 zooms in past cover */
  zoom?: number;
  stroke?: string;
  strokeWidth?: number;
  shadow?: Shadow;
  name?: string;
  rotation?: number;
}

export const shade = (hex: string, amt: number): string => {
  // amt -1..1: negative darkens toward black, positive lightens toward white
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt),
  );
  return `#${ch.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0")).join("")}`;
};

type StopIn = string | [string, number] | [string, number, number] | { color?: string; offset?: number; opacity?: number };
export function linear(angle: number, ...stops: (string | [string, number] | [string, number, number])[]): Gradient {
  const input = stops as unknown as (StopIn | StopIn[])[];
  // model-written programs also pass ONE array of stops, or { color, offset }
  // objects (NVIDIA bench 2026-12-07: "s is not iterable" failed whole designs)
  const list: StopIn[] = input.length === 1 && Array.isArray(input[0]) && !(typeof input[0][0] === "string" && typeof input[0][1] === "number")
    ? (input[0] as StopIn[])
    : (input as StopIn[]);
  const n = list.length;
  const even = (i: number) => (n === 1 ? 0 : i / (n - 1));
  const out: { offset: number; color: string; opacity?: number }[] = [];
  list.forEach((s, i) => {
    if (typeof s === "string") { out.push({ offset: even(i), color: s }); return; }
    let color: unknown, offset: unknown, opacity: unknown;
    if (Array.isArray(s)) [color, offset, opacity] = s;
    else if (s && typeof s === "object") ({ color, offset, opacity } = s);
    if (typeof color !== "string") return; // junk stop: skip, never throw
    const off = typeof offset === "number" && Number.isFinite(offset) ? offset : even(i);
    out.push(typeof opacity === "number" && Number.isFinite(opacity) ? { offset: off, color, opacity } : { offset: off, color });
  });
  // a gradient needs two stops: one survivor becomes a flat two-stop fill
  if (out.length === 0) out.push({ offset: 0, color: "#000000", opacity: 0 });
  if (out.length === 1) out.splice(0, 1, { ...out[0], offset: 0 }, { ...out[0], offset: 1 });
  return { angle: Number.isFinite(angle) ? angle : 180, stops: out };
}

export function radial(color: string, inner = 0.9, outer = 0): Gradient {
  return { type: "radial", stops: [{ offset: 0, color, opacity: inner }, { offset: 1, color, opacity: outer }] };
}

export function photo(key: string): KitPhoto {
  const p = PHOTOS.find((x) => x.key === key);
  if (!p) throw new Error(`template kit: unknown photo "${key}"`);
  return p;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// Object/group ids. Normally random (uid); a program run swaps in a
// deterministic source so a re-run maps old ↔ new objects (Jimoo 3).
let idSource: () => string = uid;
/** Swap the id source (null = back to random uids). Synchronous runs only. */
export function setKitIdSource(fn: (() => string) | null): void {
  idSource = fn ?? uid;
}
export const nextId = (): string => idSource();

export class Kit {
  readonly w: number;
  readonly h: number;
  readonly objs: VecObject[] = [];
  /** 1 % of the short side — use for type and spacing so formats scale */
  readonly u: number;
  /** default outer margin */
  readonly m: number;
  readonly pal: Palette;
  readonly pair: FontPair;
  private ox: number;
  private oy: number;

  constructor(w: number, h: number, palette: PaletteId | Palette = "cream", pair: PairId | FontPair = "editorial") {
    this.w = w;
    this.h = h;
    this.ox = -w / 2;
    this.oy = -h / 2;
    this.u = Math.min(w, h) / 100;
    this.m = Math.round(Math.min(w, h) * 0.075);
    this.pal = typeof palette === "string" ? PALETTES[palette] : palette;
    this.pair = typeof pair === "string" ? PAIRS[pair] : pair;
  }

  get cx() { return this.w / 2; }
  get cy() { return this.h / 2; }
  /** content width inside the default margins */
  get cw() { return this.w - this.m * 2; }

  add<T extends VecObject>(o: T): T {
    this.objs.push(o);
    return o;
  }

  /** page-space top of an object (inverse of the world offset) */
  top(o: VecObject): number { return o.y - this.oy; }
  left(o: VecObject): number { return o.x - this.ox; }
  /** page-space y just below an object, plus a gap */
  below(o: VecObject, gap = 0): number { return this.top(o) + o.h + gap; }
  /** page-space y for a block of height `h` to end `gap` above an object */
  above(o: VecObject, h: number, gap = 0): number { return this.top(o) - gap - h; }
  right(o: VecObject, gap = 0): number { return this.left(o) + o.w + gap; }

  private base(kind: string, x: number, y: number, w: number, h: number, fill: Paint, o: ShapeOpts = {}) {
    return {
      id: nextId(), name: o.name ?? kind, x: Math.round(this.ox + x), y: Math.round(this.oy + y),
      w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)), rotation: o.rotation ?? 0,
      fill, stroke: o.stroke ?? "none", strokeWidth: o.strokeWidth ?? 0, opacity: o.opacity ?? 100,
      ...(o.shadow ? { shadow: o.shadow } : {}),
      ...(o.dash ? { strokeDash: o.dash } : {}),
      ...(o.groupId ? { groupId: o.groupId } : {}),
    };
  }

  // ---------- shapes ----------

  bg(fill: Paint = this.pal.bg, name = "background"): RectObj {
    return this.rect(0, 0, this.w, this.h, fill, { name });
  }

  rect(x: number, y: number, w: number, h: number, fill: Paint, o: ShapeOpts = {}): RectObj {
    return this.add({ ...this.base("rect", x, y, w, h, fill, o), kind: "rect", rx: Math.round(o.rx ?? 0) } as RectObj);
  }

  ellipse(x: number, y: number, w: number, h: number, fill: Paint, o: ShapeOpts = {}): EllipseObj {
    return this.add({ ...this.base("ellipse", x, y, w, h, fill, o), kind: "ellipse" } as EllipseObj);
  }

  circle(cx: number, cy: number, r: number, fill: Paint, o: ShapeOpts = {}): EllipseObj {
    return this.ellipse(cx - r, cy - r, r * 2, r * 2, fill, o);
  }

  /** horizontal rule */
  hr(x: number, y: number, w: number, color: string, thick = Math.max(1, this.u * 0.2), o: ShapeOpts = {}): RectObj {
    return this.rect(x, y, w, thick, color, { name: "rule", ...o });
  }

  star(x: number, y: number, w: number, h: number, fill: Paint, points = 5, inner = 0.45, o: ShapeOpts = {}): StarObj {
    return this.add({ ...this.base("star", x, y, w, h, fill, o), kind: "star", points, innerRatio: inner } as StarObj);
  }

  polygon(x: number, y: number, w: number, h: number, fill: Paint, sides = 6, o: ShapeOpts = {}): PolygonObj {
    return this.add({ ...this.base("polygon", x, y, w, h, fill, o), kind: "polygon", sides } as PolygonObj);
  }

  /** a path whose `d` is LOCAL to its box (0,0 = box top-left) */
  path(x: number, y: number, w: number, h: number, d: string, fill: Paint, o: ShapeOpts = {}): PathObj {
    return this.add({ ...this.base("path", x, y, w, h, fill, o), kind: "path", d } as PathObj);
  }

  /** soft radial glow (light leak / spotlight) */
  glow(cx: number, cy: number, r: number, color: string, strength = 0.75, o: ShapeOpts = {}): EllipseObj {
    return this.ellipse(cx - r, cy - r, r * 2, r * 2, radial(color, strength, 0), { name: "glow", ...o });
  }

  /** gradient fade over a photo so text on it reads: `from` is the solid side */
  scrim(x: number, y: number, w: number, h: number, color: string, from: "top" | "bottom" | "left" | "right" = "bottom", strength = 0.85, o: ShapeOpts = {}): RectObj {
    // gradient runs start → end along `angle` (0 = bottom→top); the solid end is `from`
    const angle = { bottom: 180, top: 0, left: 270, right: 90 }[from];
    const g: Gradient = { angle, stops: [{ offset: 0, color, opacity: 0 }, { offset: 0.55, color, opacity: strength * 0.6 }, { offset: 1, color, opacity: strength }] };
    return this.rect(x, y, w, h, g, { name: "scrim", ...o });
  }

  /** organic blob, deterministic per seed */
  blob(cx: number, cy: number, r: number, fill: Paint, seed = 1, o: ShapeOpts = {}): PathObj {
    const n = 7;
    let s = seed * 9301 + 49297;
    const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (0.78 + rand() * 0.34);
      return [r + Math.cos(a) * rr, r + Math.sin(a) * rr];
    });
    // Catmull-Rom → cubic Bézier, closed
    let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`;
    }
    d += " Z";
    return this.path(cx - r, cy - r, r * 2, r * 2, d, fill, { name: "blob", ...o });
  }

  /** wave band from y to the bottom of the page (or top, when `up`) */
  wave(y: number, amp: number, fill: Paint, o: ShapeOpts & { up?: boolean; waves?: number } = {}): PathObj {
    const w = this.w, n = o.waves ?? 2;
    const h = o.up ? y + amp : this.h - y + amp;
    const seg = w / (n * 2);
    let d = o.up ? `M0 0 L${w} 0 L${w} ${r1(h - amp)}` : `M0 ${amp}`;
    if (o.up) {
      for (let i = n * 2 - 1; i >= 0; i--) {
        const x0 = (i + 1) * seg, x1 = i * seg, dy = i % 2 ? amp : -amp;
        d += ` C${r1(x0 - seg / 2)} ${r1(h - amp + dy)} ${r1(x1 + seg / 2)} ${r1(h - amp + dy)} ${r1(x1)} ${r1(h - amp)}`;
      }
      d += " Z";
      return this.path(0, 0, w, h, d, fill, { name: "wave", ...o });
    }
    for (let i = 0; i < n * 2; i++) {
      const x0 = i * seg, x1 = (i + 1) * seg, dy = i % 2 ? amp : -amp;
      d += ` C${r1(x0 + seg / 2)} ${r1(amp + dy)} ${r1(x1 - seg / 2)} ${r1(amp + dy)} ${r1(x1)} ${amp}`;
    }
    d += ` L${w} ${r1(h)} L0 ${r1(h)} Z`;
    return this.path(0, y - amp, w, h, d, fill, { name: "wave", ...o });
  }

  /** arch (rounded top) — frame or decoration */
  arch(x: number, y: number, w: number, h: number, fill: Paint, o: ShapeOpts = {}): PathObj {
    return this.path(x, y, w, h, archD(w, h), fill, { name: "arch", ...o });
  }

  /** grid of dots (one object + live grid repeat) */
  dots(x: number, y: number, cols: number, rows: number, gap: number, r: number, fill: string, o: ShapeOpts = {}): EllipseObj {
    const d = this.ellipse(x, y, r * 2, r * 2, fill, { name: "dot grid", ...o });
    (d as EllipseObj & { repeat?: unknown }).repeat = { mode: "grid", cols, rows, gapX: gap - r * 2, gapY: gap - r * 2 };
    return d;
  }

  // ---------- type ----------

  /** Text placed in a column [x, x+width]; `align` positions it inside the
   *  column. Without width it is a single growing line starting at x
   *  (align then anchors x: center = x is the middle, right = x is the end). */
  text(str: string, x: number, y: number, o: TextOpts): TextObj {
    // model-written programs pass numbers (a year, a price) or undefined as text
    const s = typeof str === "string" ? str : str == null ? "" : String(str);
    const content = o.upper ? s.toUpperCase() : s;
    const fontWeight = nearestWeight(o.font, o.weight ?? 400);
    const letterSpacing = o.tracking ?? 0;
    const wrapW = o.width ? Math.round(o.width) : null;
    const spans = spansFor(content, o.accent);
    const lines = layoutText(content, o.size, fontWeight, o.font, wrapW, letterSpacing, spans);
    const m = measureTextBlock({ lines, fontSize: o.size, fontWeight, fontFamily: o.font, letterSpacing, text: content, spans });
    const align = o.align ?? "left";
    // wrapped + centred/right text keeps its COLUMN as its box (the engine
    // offsets each line inside it, and syncTextBox keeps w ≥ wrapW), so a
    // re-measure after the font loads never shifts the block sideways
    let left = x;
    let boxW = m.w;
    if (wrapW != null) {
      if (align !== "left") boxW = Math.max(m.w, wrapW);
    } else left = align === "center" ? x - m.w / 2 : align === "right" ? x - m.w : x;
    const t: TextObj = {
      id: nextId(), name: o.name ?? content.slice(0, 24), kind: "text",
      x: Math.round(this.ox + left), y: Math.round(this.oy + y), w: boxW, h: m.h,
      rotation: o.rotation ?? 0, fill: o.color, stroke: "none", strokeWidth: 0, opacity: o.opacity ?? 100,
      text: content, lines, wrapW, fontSize: o.size, fontWeight, fontFamily: o.font,
      ...(letterSpacing ? { letterSpacing } : {}),
      ...(spans ? { spans } : {}),
      ...(o.shadow ? { shadow: o.shadow } : {}),
      ...(o.groupId ? { groupId: o.groupId } : {}),
    };
    if (align !== "left") (t as TextObj & { align?: Align }).align = align;
    return this.add(t);
  }

  /** Largest size ≤ o.size (≥ min) whose block fits width × maxH. */
  fit(str: string, x: number, y: number, maxH: number, o: TextOpts & { width: number; min?: number }): TextObj {
    const min = o.min ?? Math.max(8, o.size * 0.4);
    let size = o.size;
    const s = typeof str === "string" ? str : str == null ? "" : String(str);
    const content = o.upper ? s.toUpperCase() : s;
    const weight = nearestWeight(o.font, o.weight ?? 400);
    for (; size > min; size = Math.floor(size * 0.94)) {
      const lines = layoutText(content, size, weight, o.font, Math.round(o.width), o.tracking ?? 0);
      const mm = measureTextBlock({ lines, fontSize: size, fontWeight: weight, fontFamily: o.font, letterSpacing: o.tracking ?? 0 });
      if (mm.h <= maxH && mm.w <= o.width + 1) break;
    }
    return this.text(str, x, y, { ...o, size: Math.max(min, size) });
  }

  /** display headline in the pair's display face */
  head(str: string, x: number, y: number, o: Partial<TextOpts> & { size: number }): TextObj {
    return this.text(str, x, y, { font: this.pair.display, weight: this.pair.displayWeight, color: this.pal.ink, ...o });
  }

  /** body copy in the pair's body face */
  body(str: string, x: number, y: number, o: Partial<TextOpts> & { size: number }): TextObj {
    return this.text(str, x, y, { font: this.pair.body, weight: this.pair.bodyWeight, color: this.pal.muted, ...o });
  }

  /** small uppercase tracked label */
  eyebrow(str: string, x: number, y: number, o: Partial<TextOpts> & { size: number }): TextObj {
    return this.text(str, x, y, { font: this.pair.body, weight: this.pair.strongWeight, color: this.pal.accent, upper: true, tracking: this.pair.tracking, ...o });
  }

  // ---------- components ----------

  /** button / tag: rounded rect + centred label, grouped */
  pill(label: string, x: number, y: number, o: Partial<TextOpts> & { size: number; bg?: Paint; padX?: number; padY?: number; rx?: number; stroke?: string; strokeWidth?: number; anchor?: Align; minW?: number }): { box: RectObj; label: TextObj; w: number; h: number } {
    const groupId = nextId();
    const padX = o.padX ?? o.size * 1.1, padY = o.padY ?? o.size * 0.62;
    const font = o.font ?? this.pair.body;
    const weight = o.weight ?? this.pair.strongWeight;
    const probe = new Kit(this.w, this.h, this.pal, this.pair).text(label, 0, 0, { ...o, font, weight, color: "#000000" });
    const w = Math.max(o.minW ?? 0, probe.w + padX * 2), h = probe.h + padY * 2;
    const left = o.anchor === "center" ? x - w / 2 : o.anchor === "right" ? x - w : x;
    const box = this.rect(left, y, w, h, o.bg ?? this.pal.accent, {
      name: `${label} button`, rx: o.rx ?? h / 2, groupId, stroke: o.stroke, strokeWidth: o.strokeWidth, shadow: o.shadow,
    });
    const t = this.text(label, left, y + padY, { ...o, font, weight, color: o.color ?? this.pal.onAccent, width: w, align: "center", groupId, shadow: undefined, name: label });
    return { box, label: t, w, h };
  }

  /** round badge with 1–2 lines of centred text */
  badge(cx: number, cy: number, r: number, lines: string, o: Partial<TextOpts> & { size: number; bg?: Paint; rotation?: number }): EllipseObj {
    const groupId = nextId();
    const disc = this.circle(cx, cy, r, o.bg ?? this.pal.accent2, { name: "badge", groupId, rotation: o.rotation, shadow: o.shadow });
    const probe = new Kit(this.w, this.h, this.pal, this.pair).text(lines, 0, 0, { font: this.pair.display, weight: this.pair.displayWeight, color: "#000000", ...o, width: r * 1.6, align: "center" });
    this.text(lines, cx - r * 0.8, cy - probe.h / 2, { font: this.pair.display, weight: this.pair.displayWeight, color: this.pal.ink, ...o, width: r * 1.6, align: "center", groupId, rotation: o.rotation, shadow: undefined });
    return disc;
  }

  // ---------- photos ----------

  /** A real photo cropped (cover) into a frame shape. The frame shows the
   *  photo's own colour while it loads or offline. Returns the frame. */
  photo(key: string, x: number, y: number, w: number, h: number, o: PhotoOpts = {}): VecObject {
    const p = photo(key);
    const shape = o.shape ?? "rect";
    // the outline is drawn as its own ring ABOVE the photo: a stroke on the
    // frame itself sits under the clipped image, which hides its inner half
    const ring = o.stroke && o.stroke !== "none" && (o.strokeWidth ?? 0) > 0;
    const groupId = ring ? nextId() : undefined;
    const fo: ShapeOpts = { name: o.name ? `${o.name} frame` : "photo frame", shadow: o.shadow, rotation: o.rotation, groupId };
    const frame: VecObject =
      shape === "circle" ? this.ellipse(x, y, w, h, p.color, fo)
      : shape === "arch" ? this.arch(x, y, w, h, p.color, fo)
      : shape === "blob" ? this.blob(x + w / 2, y + h / 2, Math.min(w, h) / 2, p.color, w + h, fo)
      : this.rect(x, y, w, h, p.color, { ...fo, rx: shape === "round" ? (o.rx ?? Math.min(w, h) * 0.06) : shape === "pill" ? Math.min(w, h) / 2 : (o.rx ?? 0) });
    const nw = Math.min(p.w, 2400), nh = Math.max(1, Math.round((p.h * nw) / p.w));
    const fw = frame.w, fh = frame.h;
    const s = Math.max(fw / nw, fh / nh) * (o.zoom ?? 1);
    const iw = nw * s, ih = nh * s;
    // a rotated frame and its image each rotate about their OWN centre, so
    // they only stay registered when the crop is centred on the frame
    const fx = o.rotation ? 0.5 : (o.focusX ?? 0.5), fy = o.rotation ? 0.5 : (o.focusY ?? 0.5);
    const ix = this.left(frame) + Math.min(0, Math.max(fw - iw, fw / 2 - iw * fx));
    const iy = this.top(frame) + Math.min(0, Math.max(fh - ih, fh / 2 - ih * fy));
    const img: ImageObj = {
      ...this.base("image", ix, iy, iw, ih, "transparent", { name: o.name ?? p.alt.slice(0, 40), rotation: o.rotation }),
      kind: "image", src: p.full, naturalW: nw, naturalH: nh,
      clip: { frameId: frame.id },
      asset: {
        provider: "unsplash", id: p.id, title: p.alt.slice(0, 240), creator: p.user.name, creatorUrl: p.user.link,
        source: "Unsplash", page: p.page, license: "Unsplash License", licenseUrl: "https://unsplash.com/license", color: p.color,
      },
    } as ImageObj;
    // keep the exact float box so the cover crop has no hairline gaps
    img.x = Math.floor(img.x);
    img.y = Math.floor(img.y);
    img.w = Math.ceil(iw) + 1;
    img.h = Math.ceil(ih) + 1;
    if (groupId) img.groupId = groupId;
    this.add(img);
    if (ring) {
      this.add({
        ...frame, id: nextId(), name: o.name ? `${o.name} outline` : "photo outline",
        fill: "transparent", stroke: o.stroke!, strokeWidth: o.strokeWidth!, shadow: undefined,
      } as VecObject);
    }
    return frame;
  }

  // ---------- kit v2: layout helpers (measure, blocks, panels) ----------

  /** Size of a text block WITHOUT adding it (plan vertical centring, cards). */
  measure(str: string, o: TextOpts): { w: number; h: number; lines: number } {
    const probe = new Kit(this.w, this.h, this.pal, this.pair).text(str, 0, 0, o);
    return { w: probe.w, h: probe.h, lines: probe.lines.length };
  }

  /** Page-space bounding box of objects. */
  bounds(objs: VecObject[]): { x: number; y: number; w: number; h: number } {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const o of objs) {
      l = Math.min(l, this.left(o));
      t = Math.min(t, this.top(o));
      r = Math.max(r, this.left(o) + o.w);
      b = Math.max(b, this.top(o) + o.h);
    }
    return Number.isFinite(l) ? { x: l, y: t, w: r - l, h: b - t } : { x: 0, y: 0, w: 0, h: 0 };
  }

  /** Move already-built objects by (dx, dy). */
  shift(objs: VecObject[], dx: number, dy: number): void {
    for (const o of objs) {
      o.x = Math.round(o.x + dx);
      o.y = Math.round(o.y + dy);
    }
  }

  /** Move a built block so its bottom edge sits at page-space y. */
  pinBottom(objs: VecObject[], y: number): void {
    const b = this.bounds(objs);
    this.shift(objs, 0, y - (b.y + b.h));
  }

  /** Centre a built block vertically between top and bottom (page space). */
  centerY(objs: VecObject[], top: number, bottom: number): void {
    const b = this.bounds(objs);
    this.shift(objs, 0, top + (bottom - top - b.h) / 2 - b.y);
  }

  /** Centre a built block horizontally between left and right (default: page). */
  centerX(objs: VecObject[], left = 0, right = this.w): void {
    const b = this.bounds(objs);
    this.shift(objs, left + (right - left - b.w) / 2 - b.x, 0);
  }

  /** Card sized to its content: a rect `pad` around the objects, placed
   *  BEHIND the earliest of them (so it can be drawn after measuring). */
  panel(objs: VecObject[], pad: number | [number, number], fill: Paint = this.pal.surface, o: ShapeOpts = {}): RectObj {
    const [px, py] = Array.isArray(pad) ? pad : [pad, pad];
    const b = this.bounds(objs);
    const r = this.rect(b.x - px, b.y - py, b.w + px * 2, b.h + py * 2, fill, { name: "card", rx: o.rx ?? this.u * 2, ...o });
    this.objs.pop();
    const idx = objs.map((x) => this.objs.indexOf(x)).filter((i) => i >= 0);
    this.objs.splice(idx.length ? Math.min(...idx) : this.objs.length, 0, r);
    return r;
  }

  /** rect with only the top corners rounded (tabs, window bars, card heads) */
  roundTop(x: number, y: number, w: number, h: number, r: number, fill: Paint, o: ShapeOpts = {}): PathObj {
    const R = Math.min(r, w / 2, h), c = 0.5523 * R;
    const d = `M0 ${r1(h)} L0 ${r1(R)} C0 ${r1(R - c)} ${r1(R - c)} 0 ${r1(R)} 0 L${r1(w - R)} 0 C${r1(w - R + c)} 0 ${r1(w)} ${r1(R - c)} ${r1(w)} ${r1(R)} L${r1(w)} ${r1(h)} Z`;
    return this.path(x, y, w, h, d, fill, { name: "card top", ...o });
  }

  // ---------- kit v2: components ----------

  /** Line icon on a 24-unit grid (Lucide-style strokes; play/star/spark filled). */
  icon(name: IconName, x: number, y: number, size: number, color: string, o: ShapeOpts & { weight?: number } = {}): PathObj {
    const s = size / 24, filled = ICON_FILLED.has(name);
    const p = this.path(x, y, size, size, scalePath(ICONS[name], s, s), filled ? color : "transparent", {
      name: `${name} icon`, stroke: filled ? "none" : color, strokeWidth: filled ? 0 : Math.max(1, (o.weight ?? 2) * s), ...o,
    });
    if (!filled) {
      p.strokeCap = "round";
      p.strokeJoin = "round";
    }
    return p;
  }

  /** Star rating row (filled up to `rating` of `count`). */
  stars(x: number, y: number, size: number, color: string, o: { count?: number; rating?: number; gap?: number; empty?: string } = {}): StarObj[] {
    const n = o.count ?? 5, rating = o.rating ?? n, gap = o.gap ?? size * 0.25;
    return Array.from({ length: n }, (_, i) =>
      this.star(x + i * (size + gap), y, size, size, i < Math.round(rating) ? color : (o.empty ?? shade(color, 0.7)), 5, 0.45, { name: "rating star" }),
    );
  }

  /** Row of pills that wraps inside maxW (tags, sizes, filters). */
  chips(labels: string[], x: number, y: number, maxW: number, o: Partial<TextOpts> & { size: number; bg?: Paint; gap?: number; stroke?: string; strokeWidth?: number }): { w: number; h: number } {
    const gap = o.gap ?? o.size * 0.6;
    let cx = x, cy = y, rowH = 0, maxX = x;
    for (const label of labels) {
      const probe = this.measure(label, { font: o.font ?? this.pair.body, weight: o.weight ?? this.pair.strongWeight, color: "#000000", size: o.size });
      const w = probe.w + o.size * 2.2;
      if (cx > x && cx + w > x + maxW) {
        cx = x;
        cy += rowH + gap;
        rowH = 0;
      }
      const p = this.pill(label, cx, cy, { ...o, bg: o.bg ?? this.pal.surface, color: o.color ?? this.pal.ink });
      cx += p.w + gap;
      rowH = Math.max(rowH, p.h);
      maxX = Math.max(maxX, cx - gap);
    }
    return { w: maxX - x, h: cy + rowH - y };
  }

  /** Drawn quotation mark (no font dependency, no line-box collisions). */
  quoteMark(x: number, y: number, size: number, color: string, o: ShapeOpts = {}): PathObj {
    const s = size / 24;
    return this.path(x, y, size, size * 0.8, scalePath(QUOTE_D, s, s), color, { name: "quote mark", ...o });
  }

  /** Decorative barcode (deterministic bars). */
  barcode(x: number, y: number, w: number, h: number, color: string, seed = 7, o: ShapeOpts = {}): PathObj {
    let s = seed * 9301 + 49297, cx = 0, d = "";
    const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (;;) {
      const bw = Math.max(1, w * (0.008 + rand() * 0.022));
      if (cx + bw > w) break;
      d += `M${r1(cx)} 0 L${r1(cx + bw)} 0 L${r1(cx + bw)} ${r1(h)} L${r1(cx)} ${r1(h)} Z `;
      cx += bw + Math.max(1, w * (0.008 + rand() * 0.018));
    }
    return this.path(x, y, w, h, d.trim() || `M0 0 L1 0 L1 ${r1(h)} L0 ${r1(h)} Z`, color, { name: "barcode", ...o });
  }

  /** Sticker: an UPRIGHT disc with tilted text (reads as rotated; the
   *  backdrop stays simple, so contrast is predictable). */
  sticker(cx: number, cy: number, r: number, label: string, o: Partial<TextOpts> & { size: number; bg?: Paint; tilt?: number }): EllipseObj {
    const groupId = nextId();
    const disc = this.circle(cx, cy, r, o.bg ?? this.pal.accent2, { name: "sticker", groupId, shadow: o.shadow });
    const base = { font: this.pair.display, weight: this.pair.displayWeight, color: this.pal.ink, ...o, width: r * 1.5, align: "center" as const };
    const probe = this.measure(label, base);
    this.text(label, cx - r * 0.75, cy - probe.h / 2, { ...base, groupId, rotation: o.tilt ?? -12, shadow: undefined });
    return disc;
  }

  build(): VecObject[] {
    return this.objs;
  }
}

/** Scale a path's numbers (absolute M/L/C/Z commands) by sx, sy. */
export function scalePath(d: string, sx: number, sy: number): string {
  let i = 0;
  return d.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (n) => String(r1(Number(n) * (i++ % 2 === 0 ? sx : sy))));
}

/** Icon names for k.icon(). */
export type IconName =
  | "check" | "close" | "plus" | "arrow-right" | "arrow-up-right" | "chevron-right" | "heart" | "play" | "pin" | "mail" | "phone"
  | "clock" | "calendar" | "truck" | "search" | "user" | "star" | "spark" | "leaf" | "home" | "cart" | "gift" | "shield" | "globe";

const ICON_FILLED = new Set<IconName>(["play", "star", "spark", "heart"]);

/** 24-unit icon paths (absolute M/L/C/Z only — what the engine accepts). */
export const ICONS: Record<IconName, string> = {
  check: "M5 12.5 L10 17.5 L19 7",
  close: "M6 6 L18 18 M18 6 L6 18",
  plus: "M12 5 L12 19 M5 12 L19 12",
  "arrow-right": "M4 12 L20 12 M14 6 L20 12 L14 18",
  "arrow-up-right": "M7 17 L17 7 M9 7 L17 7 L17 15",
  "chevron-right": "M9 5 L16 12 L9 19",
  heart: "M12 20 C5 15 3 12 3 8.5 C3 5.5 5.3 3.5 8 3.5 C9.8 3.5 11.2 4.5 12 6 C12.8 4.5 14.2 3.5 16 3.5 C18.7 3.5 21 5.5 21 8.5 C21 12 19 15 12 20 Z",
  play: "M7 4 L20 12 L7 20 Z",
  pin: "M12 21 C12 21 5 14.5 5 9.5 C5 5.6 8.1 2.5 12 2.5 C15.9 2.5 19 5.6 19 9.5 C19 14.5 12 21 12 21 Z M12 7 C13.4 7 14.5 8.1 14.5 9.5 C14.5 10.9 13.4 12 12 12 C10.6 12 9.5 10.9 9.5 9.5 C9.5 8.1 10.6 7 12 7 Z",
  mail: "M3 6 L21 6 L21 18 L3 18 Z M3 6 L12 13 L21 6",
  phone: "M5 3.5 L9 3.5 L10.5 8 L8.2 9.6 C9.3 12 11.9 14.7 14.4 15.8 L16 13.5 L20.5 15 L20.5 19 C20.5 20 19.7 20.5 18.8 20.5 C10.6 20 4 13.4 3.5 5.2 C3.5 4.3 4 3.5 5 3.5 Z",
  clock: "M12 3 C17 3 21 7 21 12 C21 17 17 21 12 21 C7 21 3 17 3 12 C3 7 7 3 12 3 Z M12 7 L12 12 L15.5 14",
  calendar: "M4 5 L20 5 L20 20 L4 20 Z M4 10 L20 10 M8 3 L8 7 M16 3 L16 7",
  truck: "M2 6 L14 6 L14 16 L2 16 Z M14 9 L18.5 9 L22 12.5 L22 16 L14 16 M4 18.5 C5.4 18.5 6.5 17.4 6.5 16 M15 18.5 C16.4 18.5 17.5 17.4 17.5 16",
  search: "M10.5 4 C14.1 4 17 6.9 17 10.5 C17 14.1 14.1 17 10.5 17 C6.9 17 4 14.1 4 10.5 C4 6.9 6.9 4 10.5 4 Z M15.5 15.5 L20 20",
  user: "M12 4 C14.2 4 16 5.8 16 8 C16 10.2 14.2 12 12 12 C9.8 12 8 10.2 8 8 C8 5.8 9.8 4 12 4 Z M4.5 20.5 C5.5 16.5 8.4 14.5 12 14.5 C15.6 14.5 18.5 16.5 19.5 20.5",
  star: "M12 2.5 L14.9 8.6 L21.5 9.4 L16.6 14 L17.9 20.6 L12 17.3 L6.1 20.6 L7.4 14 L2.5 9.4 L9.1 8.6 Z",
  spark: "M12 2 C12.8 8 16 11.2 22 12 C16 12.8 12.8 16 12 22 C11.2 16 8 12.8 2 12 C8 11.2 11.2 8 12 2 Z",
  leaf: "M5 19 C5 10 10 5 20 4 C19.5 13 15 19 6 19 Z M5 19 L13 11",
  home: "M3.5 11 L12 4 L20.5 11 M6 9.5 L6 20 L18 20 L18 9.5 M10 20 L10 14.5 L14 14.5 L14 20",
  cart: "M2.5 4 L5.5 4 L8 15.5 L19 15.5 L21 7.5 L6.5 7.5 M9 19.5 L10 19.5 M17 19.5 L18 19.5",
  gift: "M3.5 8.5 L20.5 8.5 L20.5 12 L3.5 12 Z M5 12 L5 20.5 L19 20.5 L19 12 M12 8.5 L12 20.5 M12 8.5 C9 8.5 7 7.5 7 5.8 C7 4.5 8 3.8 9 3.8 C10.8 3.8 12 6 12 8.5 C12 6 13.2 3.8 15 3.8 C16 3.8 17 4.5 17 5.8 C17 7.5 15 8.5 12 8.5",
  shield: "M12 3 L19.5 6 L19.5 11.5 C19.5 16 16.3 19.5 12 21 C7.7 19.5 4.5 16 4.5 11.5 L4.5 6 Z M8.5 12 L11 14.5 L15.5 9.5",
  globe: "M12 3 C17 3 21 7 21 12 C21 17 17 21 12 21 C7 21 3 17 3 12 C3 7 7 3 12 3 Z M3 12 L21 12 M12 3 C9.5 6 8.5 9 8.5 12 C8.5 15 9.5 18 12 21 C14.5 18 15.5 15 15.5 12 C15.5 9 14.5 6 12 3 Z",
};

/** a filled "66"-style quotation mark on a 24 × 19 grid */
const QUOTE_D = "M2 19 L2 12 C2 6 4.5 2.5 9.5 1 L10.5 3 C7.5 4.3 6.3 6.4 6.2 9.5 L10.5 9.5 L10.5 19 Z M13.5 19 L13.5 12 C13.5 6 16 2.5 21 1 L22 3 C19 4.3 17.8 6.4 17.7 9.5 L22 9.5 L22 19 Z";

function spansFor(text: string, accent: Accent | Accent[] | undefined): TextSpan[] | undefined {
  if (!accent) return undefined;
  const list = Array.isArray(accent) ? accent : [accent];
  const out: TextSpan[] = [];
  for (const a of list) {
    // model-written programs pass accent: "#e11" or { color } with no word:
    // skip it (it used to throw and fail the whole design)
    if (!a || typeof a !== "object" || typeof a.word !== "string" || !a.word) continue;
    // model programs can pass a number/undefined as the text itself
    const at = (typeof text === "string" ? text : String(text ?? "")).toLowerCase().indexOf(a.word.toLowerCase());
    if (at < 0) continue;
    out.push({
      start: at, end: at + a.word.length,
      ...(a.color ? { fill: a.color } : {}),
      ...(a.font ? { fontFamily: a.font } : {}),
      ...(a.weight ? { fontWeight: nearestWeight(a.font ?? "Inter", a.weight) } : {}),
    });
  }
  return out.length ? out : undefined;
}

/** arch path local to a w × h box (semicircular top, square bottom) */
export function archD(w: number, h: number): string {
  const r = w / 2, k = 0.5523 * r;
  const top = Math.min(r, h);
  return `M0 ${r1(h)} L0 ${r1(top)} C0 ${r1(top - k)} ${r1(r - k)} 0 ${r1(r)} 0 C${r1(r + k)} 0 ${r1(w)} ${r1(top - k)} ${r1(w)} ${r1(top)} L${r1(w)} ${r1(h)} Z`;
}

/** Start a template: `const k = kit(w, h, "cream", "editorial")`. */
export function kit(w: number, h: number, palette: PaletteId | Palette = "cream", pair: PairId | FontPair = "editorial"): Kit {
  return new Kit(w, h, palette, pair);
}

/** soft, natural drop shadow scaled to the page */
export function softShadow(k: Kit, strength = 1, color = "#000000"): Shadow {
  return { color, dx: 0, dy: Math.round(k.u * 1.2 * strength), blur: Math.min(32, Math.round(k.u * 3 * strength)), opacity: 0.18 * Math.min(1.6, strength) };
}
