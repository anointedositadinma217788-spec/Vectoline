/** Linear gradient paint (v1: fill only, render-only in the editor UI).
 *  Wire shape from the brain: { stops: [[offset, hex], ...], angle? } —
 *  see sanitizeGradient for the accepted forms. */
/** `opacity` (0–1, unset = 1) lets a stop fade out — photo scrims. */
export interface GradientStop { offset: number; color: string; opacity?: number }
/** `type` unset = linear (along `angle`); "radial" = centre-out glow. */
export interface Gradient { stops: GradientStop[]; angle?: number; type?: "linear" | "radial" }

const HEX6 = /^#[0-9a-f]{6}$/i;

/** Non-destructive drop shadow (v1: feDropShadow, render-only like gradients). */
export interface Shadow {
  color: string; dx: number; dy: number; blur: number;
  /** 0–1 strength (feDropShadow flood-opacity). Unset = SHADOW_OPACITY. */
  opacity?: number;
}

/** Shadow strength when a shadow carries no opacity (the historic look). */
export const SHADOW_OPACITY = 0.45;

/** True for a well-formed shadow value. */
export function isShadow(v: unknown): v is Shadow {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const s = v as { color?: unknown; dx?: unknown; dy?: unknown; blur?: unknown; opacity?: unknown };
  if (typeof s.color !== "string" || !HEX6.test(s.color)) return false;
  for (const k of ["dx", "dy", "blur"] as const) {
    if (typeof s[k] !== "number" || !Number.isFinite(s[k])) return false;
  }
  if (s.opacity !== undefined && (typeof s.opacity !== "number" || !Number.isFinite(s.opacity))) return false;
  return true;
}

/** Colour overlay on an image (user 2026-12-07: "make an image darker"):
 *  a tint over the drawn photo, non-destructive. `opacity` is 0–100. */
export interface ImageOverlay { color: string; opacity: number }

/** Normalize an overlay (hex colour, opacity 0–100). Null if invalid. */
export function sanitizeOverlay(v: unknown): ImageOverlay | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const s = v as { color?: unknown; opacity?: unknown };
  if (typeof s.color !== "string" || !HEX6.test(s.color)) return null;
  if (typeof s.opacity !== "number" || !Number.isFinite(s.opacity)) return null;
  return { color: s.color.toLowerCase(), opacity: Math.min(100, Math.max(0, Math.round(s.opacity))) };
}

/** Image formats that can carry transparency: their overlay is masked to the
 *  visible pixels (a cut-out is tinted, its see-through area isn't). */
export function imageMayHaveAlpha(src: string): boolean {
  return /^data:image\/(png|webp|gif|svg\+xml)[;,]/i.test(src);
}

/** Normalize a wire shadow (dx/dy ±64, blur 0–32, opacity 0–1). Null if invalid. */
export function sanitizeShadow(v: unknown): Shadow | null {
  if (!isShadow(v)) return null;
  const s = v as Shadow;
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n * 10) / 10));
  return {
    color: s.color.toLowerCase(),
    dx: clamp(s.dx, -64, 64),
    dy: clamp(s.dy, -64, 64),
    blur: clamp(s.blur, 0, 32),
    ...(typeof s.opacity === "number" ? { opacity: Math.min(1, Math.max(0, Math.round(s.opacity * 100) / 100)) } : {}),
  };
}

/** Object blur radius cap (world px, rendered stdDeviation = radius / 2 —
 *  the same convention as shadow.blur). 100 = the slider's top stop. */
export const MAX_BLUR = 100;
/** Default radius a fresh Blur-tool click applies. */
export const DEFAULT_BLUR = 12;

/** True for a well-formed blur radius (finite number in range). */
export function isBlur(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_BLUR;
}

/** Normalize a wire blur radius (0–100, 0.1 steps). undefined = no blur
 *  (0/absent/garbage all mean "sharp", never an error). */
export function sanitizeBlur(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const r = Math.round(Math.min(MAX_BLUR, Math.max(0, v)) * 10) / 10;
  return r > 0 ? r : undefined;
}

/** Live repeat (Illustrator Object › Repeat): render-only copies of the
 *  object, like `shadow`. Copy 0 is the object itself; the copies follow
 *  every edit and only become real objects on Expand (src/canvas/repeat.ts). */
export type Repeat =
  | { mode: "radial"; count: number; radius: number; rotate: boolean }
  | { mode: "grid"; cols: number; rows: number; gapX: number; gapY: number }
  | { mode: "mirror"; axis: "x" | "y"; gap: number };

/** Normalize a wire repeat (counts, radius and gaps clamped). Null if invalid
 *  or if it would draw no copies. Grid max 20×20 = 400 instances. */
export function sanitizeRepeat(v: unknown): Repeat | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number, fb: number) =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x * 10) / 10)) : fb;
  const int = (x: unknown, lo: number, hi: number, fb: number) => Math.round(num(x, lo, hi, fb));
  switch (r.mode) {
    case "radial":
      return {
        mode: "radial",
        count: int(r.count, 2, 64, 8),
        radius: num(r.radius, 0, 10000, 120),
        rotate: r.rotate !== false,
      };
    case "grid": {
      const cols = int(r.cols, 1, 20, 3);
      const rows = int(r.rows, 1, 20, 3);
      if (cols * rows < 2) return null;
      return { mode: "grid", cols, rows, gapX: num(r.gapX, -1000, 1000, 16), gapY: num(r.gapY, -1000, 1000, 16) };
    }
    case "mirror":
      return { mode: "mirror", axis: r.axis === "y" ? "y" : "x", gap: num(r.gap, -1000, 1000, 0) };
    default:
      return null;
  }
}

/** True for a well-formed gradient value (tuple or object stop forms). */
export function isGradient(v: unknown): v is Gradient {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const stops = (v as { stops?: unknown }).stops;
  if (!Array.isArray(stops) || stops.length < 2 || stops.length > 5) return false;
  for (const s of stops) {
    if (Array.isArray(s)) {
      if (s.length !== 2 || typeof s[0] !== "number" || !(s[0] >= 0 && s[0] <= 1)) return false;
      if (typeof s[1] !== "string" || !HEX6.test(s[1])) return false;
    } else if (s && typeof s === "object") {
      const o = s as { offset?: unknown; color?: unknown; opacity?: unknown };
      if (typeof o.offset !== "number" || !(o.offset >= 0 && o.offset <= 1)) return false;
      if (typeof o.color !== "string" || !HEX6.test(o.color)) return false;
      if (o.opacity !== undefined && (typeof o.opacity !== "number" || !(o.opacity >= 0 && o.opacity <= 1))) return false;
    } else {
      return false;
    }
  }
  const a = (v as { angle?: unknown }).angle;
  if (a !== undefined && (typeof a !== "number" || !Number.isFinite(a))) return false;
  const ty = (v as { type?: unknown }).type;
  if (ty !== undefined && ty !== "linear" && ty !== "radial") return false;
  return true;
}

/** Normalize wire tuples to {offset,color} + clamp angle. Null if invalid. */
export function sanitizeGradient(v: unknown): Gradient | null {
  if (!isGradient(v)) return null;
  const raw = v as { stops: unknown[]; angle?: unknown };
  const stops = raw.stops
    .map((s) =>
      Array.isArray(s)
        ? { offset: Math.min(1, Math.max(0, s[0] as number)), color: (s[1] as string).toLowerCase() }
        : {
            offset: Math.min(1, Math.max(0, (s as { offset: number }).offset)),
            color: (s as { color: string }).color.toLowerCase(),
            ...(typeof (s as { opacity?: unknown }).opacity === "number" ? { opacity: (s as { opacity: number }).opacity } : {}),
          }
    )
    .sort((a, b) => a.offset - b.offset);
  const out: Gradient = { stops };
  if (typeof raw.angle === "number") out.angle = ((raw.angle % 360) + 360) % 360;
  if ((v as { type?: unknown }).type === "radial") out.type = "radial";
  return out;
}

export interface ObjBase {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  fill: string | Gradient;
  stroke: string;
  strokeWidth: number;
  opacity: number; // 0-100
  locked?: boolean;
  hidden?: boolean;
  guide?: boolean; // construction guide: dashed on canvas, skipped on export
  /** NestClip: when set, this object's visible area is cropped to the shape of
   *  the object with id `frameId` (see src/canvas/clip.ts). Non-destructive:
   *  geometry is untouched, only visibility is clipped, and the content stays
   *  a normal editable object. Nesting = a frame that is itself clipped. */
  clip?: { frameId: string };
  /** Grouping (flat, Corel/Canva-style): members share a `groupId` string.
   *  Pure tag — geometry, paint, clip and z-order are untouched. Selection,
   *  duplicate and persist layers interpret it (see src/groups/groups.ts). */
  groupId?: string;
  /** Non-destructive drop shadow (feDropShadow; render + export, v1). */
  shadow?: Shadow;
  /** Non-destructive whole-object blur radius in world px (feGaussianBlur,
   *  stdDeviation = blur / 2; render + export). 0/absent = sharp. This is a
   *  look, not redaction: the sharp object is still in the document. */
  blur?: number;
  /** Live repeat: radial / grid / mirror copies (render + export only). */
  repeat?: Repeat;
  /** Stroke ends / corners. Unset = the kind's historic look (strokeStyle()). */
  strokeCap?: StrokeCap;
  strokeJoin?: StrokeJoin;
  /** Dash pattern in MULTIPLES of strokeWidth (so it scales with the width):
   *  [3, 2] = dashes, [0, 2] + round cap = dots. Unset/empty = solid. */
  strokeDash?: number[];
}

export type StrokeCap = "butt" | "round" | "square";
export type StrokeJoin = "miter" | "round" | "bevel";
export const STROKE_CAPS: StrokeCap[] = ["butt", "round", "square"];
export const STROKE_JOINS: StrokeJoin[] = ["miter", "round", "bevel"];

/** Valid dash pattern (1–8 finite non-negative entries, not all zero) or null. */
export function cleanDash(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > 8) return null;
  if (!v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100)) return null;
  if (v.every((n) => n === 0)) return null;
  return v.map((n) => Math.round(n * 100) / 100);
}

/** Resolved stroke styling shared by the canvas and export renderers.
 *  Defaults reproduce what each kind always drew before the fields existed:
 *  lines/paths round, polygons/stars/text round joins, rects/ellipses SVG
 *  defaults (butt/miter). `dash` is in user units (pattern × width). */
export function strokeStyle(o: VecObject): { cap: StrokeCap; join: StrokeJoin; dash: string | null } {
  const roundEnds = o.kind === "line" || o.kind === "path";
  const roundJoin = roundEnds || o.kind === "polygon" || o.kind === "star" || o.kind === "text";
  const cap = STROKE_CAPS.includes(o.strokeCap as StrokeCap) ? (o.strokeCap as StrokeCap) : roundEnds ? "round" : "butt";
  const join = STROKE_JOINS.includes(o.strokeJoin as StrokeJoin) ? (o.strokeJoin as StrokeJoin) : roundJoin ? "round" : "miter";
  const pat = cleanDash(o.strokeDash);
  const unit = Math.max(0.5, Number.isFinite(o.strokeWidth) ? o.strokeWidth : 1);
  // a zero-length dash only shows as a dot with a non-butt cap
  const dash = pat ? pat.map((n) => Math.round(n * unit * 100) / 100 || (cap === "butt" ? 0.01 : 0)).join(" ") : null;
  return { cap, join, dash };
}

export interface RectObj extends ObjBase { kind: "rect"; rx: number }
export interface EllipseObj extends ObjBase { kind: "ellipse" }
export interface LineObj extends ObjBase { kind: "line" }
/** Per-letter style override: character range over the raw text string
 *  (start inclusive, end exclusive). Unset props inherit the text object's. */
export interface TextSpan {
  start: number;
  end: number;
  fill?: string;
  fontWeight?: number;
  fontFamily?: string;
  fontSize?: number;
}

export interface TextObj extends ObjBase {
  kind: "text";
  text: string;
  lines: string[];
  wrapW: number | null; // fixed wrap width (world px) or null = single growing line set
  fontSize: number;
  fontWeight: number;
  fontFamily: string; // key into FONTS registry (src/canvas/text.ts)
  outlineOn?: boolean; // paint the outline stroke behind the glyph fill
  spans?: TextSpan[]; // per-letter style overrides
  /** Tracking in em (0.1 = 10% of fontSize between letters); unset = 0. */
  letterSpacing?: number;
  /** Horizontal alignment of each laid-out line inside the box (width `w`).
   *  Unset = "left" (the original behaviour). Type on a path ignores it. */
  align?: TextAlign;
  /** Type on a path, arc flavour: degrees of arc the line bends through
   *  (+ arches up ∩, − dips ∪, ±360 = full ring). Unset/0 = straight. */
  curve?: number;
  /** Type on a path, attached flavour (Illustrator style: the path is
   *  absorbed into the text). `d` is absolute M/L/C/Z relative to (x, y);
   *  `offset` is where the text starts, in % of the path length. Wins over
   *  `curve`. Release turns `d` back into a path object. */
  onPath?: { d: string; offset: number };
  /** Line spacing as a multiple of each line's font size (baseline to
   *  baseline). Unset = 1.2, the historic look. Imported PDF/SVG paragraphs
   *  keep their source leading through this. */
  lineHeight?: number;
}

/** Line-height bounds (multiples of the font size). */
export const MIN_LINE_HEIGHT = 0.6;
export const MAX_LINE_HEIGHT = 4;

/** A stored line height, or undefined for unset / garbage / the 1.2 default
 *  (so an untouched object never carries the field). Clamped, never rejected. */
export const cleanLineHeight = (v: unknown): number | undefined => {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const r = Math.round(Math.max(MIN_LINE_HEIGHT, Math.min(MAX_LINE_HEIGHT, v)) * 1000) / 1000;
  return Math.abs(r - 1.2) < 0.0005 ? undefined : r;
};

export type TextAlign = "left" | "center" | "right";

/** A stored text alignment, or undefined for unset/garbage (= left). */
export const cleanTextAlign = (v: unknown): TextAlign | undefined =>
  v === "left" || v === "center" || v === "right" ? v : undefined;

/** Clamp an arc curve to ±360°; |v| < 1 (or garbage) means straight → 0. */
export const cleanCurve = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  const c = Math.max(-360, Math.min(360, Math.round(v)));
  return Math.abs(c) < 1 ? 0 : c;
};

/** Validate an attached text path: absolute M/L/C/Z only (what the app
 *  writes), bounded size, offset clamped to 0–100. Null when unusable. */
/** Same cap as a path's own `d` (persist.ts): a baseline the editor accepted
 *  at attach time must survive the reload. */
export const ONPATH_MAX_D = 500000;

export function sanitizeOnPath(v: unknown): { d: string; offset: number } | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const p = v as { d?: unknown; offset?: unknown };
  if (typeof p.d !== "string" || p.d.length < 4 || p.d.length > ONPATH_MAX_D) return null;
  if (!/^\s*M/.test(p.d) || /[^MLCZ\s,0-9eE+.-]/.test(p.d)) return null;
  const offset = typeof p.offset === "number" && Number.isFinite(p.offset) ? Math.max(0, Math.min(100, Math.round(p.offset * 10) / 10)) : 0;
  return { d: p.d, offset };
}

/** Clamp tracking to a sane range (em); NaN/garbage → 0. */
export const cleanTracking = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(-0.2, Math.min(1, Math.round(v * 1000) / 1000)) : 0;
export interface BezNode {
  x: number;
  y: number;
  // handle offsets relative to node; null handle = corner (straight segment)
  h1: { x: number; y: number } | null; // incoming handle
  h2: { x: number; y: number } | null; // outgoing handle
  // explicit node type (Corel/Inkscape model): cusp = sharp corner,
  // smooth = collinear handles, sym = collinear + equal-length handles.
  // Absent = legacy: derived from the handles.
  t?: "cusp" | "smooth" | "sym";
}
export interface PathObj extends ObjBase {
  kind: "path";
  d: string;
  nodes?: BezNode[]; // set when drawn with the bezier tool; freehand leaves undefined
}
export interface PolygonObj extends ObjBase { kind: "polygon"; sides: number }
export interface StarObj extends ObjBase {
  kind: "star";
  points: number;
  innerRatio: number;
}
export interface ImageObj extends ObjBase {
  kind: "image";
  src: string;
  naturalW: number;
  naturalH: number;
  asset?: ImageAsset;
  /** colour tint over the photo (darken / brand wash); render + export */
  overlay?: ImageOverlay;
}

/** Stock provenance. "unsplash" = live engine (src is a hotlinked Unsplash
 *  CDN URL); "openverse" = legacy, kept only so older saved designs (whose
 *  images are embedded data URLs) still load. */
export type ImageAsset =
  | {
      provider: "unsplash";
      id: string;
      title: string;
      creator: string;
      creatorUrl: string;
      source: "Unsplash";
      page: string;
      license: "Unsplash License";
      licenseVersion?: string;
      licenseUrl?: string;
      /** dominant colour: placeholder while the photo loads / offline */
      color?: string;
    }
  | {
      provider: "openverse";
      id: string;
      title: string;
      creator: string;
      creatorUrl?: string;
      source: string;
      page: string;
      license: string;
      licenseVersion: string;
      licenseUrl?: string;
    };

/** The only remote image source allowed in a document: Unsplash's CDN over
 *  https (hotlinking is an Unsplash requirement). Everything else must be an
 *  embedded data URL. */
export function isRemoteStockSrc(src: unknown): src is string {
  if (typeof src !== "string" || src.length > 2048) return false;
  try {
    const u = new URL(src);
    return u.protocol === "https:" && u.hostname === "images.unsplash.com" && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

/** An image src the app may render: an embedded raster data URL or a stock CDN URL. */
export function isAllowedImageSrc(src: unknown): src is string {
  return (
    isRemoteStockSrc(src) ||
    (typeof src === "string" && /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(src))
  );
}

export type VecObject =
  | RectObj | EllipseObj | LineObj | TextObj | PathObj | PolygonObj | StarObj | ImageObj;

// always starts with a letter: an all-digit id (2% of raw UUID prefixes)
// read as an object INDEX in AI refs and the wrong object got edited
export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `o${crypto.randomUUID().slice(0, 7)}`
    : `o${Math.random().toString(36).slice(2, 9)}`;

export function polygonPoints(
  cx: number, cy: number, rx: number, ry: number, sides: number, rotDeg = -90
): string {
  const n = Math.min(24, Math.max(3, Math.floor(sides) || 3));
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((rotDeg + (360 / n) * i) * Math.PI) / 180;
    pts.push(`${(cx + rx * Math.cos(a)).toFixed(1)},${(cy + ry * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function starPoints(
  cx: number, cy: number, rx: number, ry: number, points: number, innerRatio = 0.45, rotDeg = -90
): string {
  const p = Math.min(24, Math.max(3, Math.floor(points) || 5));
  const pts: string[] = [];
  const n = p * 2;
  for (let i = 0; i < n; i++) {
    const a = ((rotDeg + (360 / n) * i) * Math.PI) / 180;
    const k = i % 2 === 0 ? 1 : innerRatio;
    pts.push(`${(cx + rx * k * Math.cos(a)).toFixed(1)},${(cy + ry * k * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export function freehandToPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.1} ${pts[0].y + 0.1}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x} ${pts[i].y}`;
  return d;
}

/** Parse M/L point runs out of a path d string (local coords). */
export function parsePathPoints(d: string): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const re = /[ML]\s*(-?\d+\.?\d*)\s+(-?\d+\.?\d*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) pts.push({ x: Number(m[1]), y: Number(m[2]) });
  return pts;
}

export function isClosedPath(d: unknown): boolean {
  if (typeof d !== "string" || !d) return false;
  return /z\s*$/i.test(d.trimEnd());
}

/**
 * Scale/mirror every coordinate of an absolute M/L/C/Q path d. The app only
 * ever emits these commands (freehandToPath, bezierToPath, SVG import), but
 * a d from an old or hand-edited file may hold others — then this returns
 * null and the caller keeps its legacy point-run fallback. Unlike that
 * fallback it preserves curves and multiple subpaths.
 */
export function scaleAbsPathD(
  d: string, fx: number, fy: number, mirror: Mirror, nw: number, nh: number
): string | null {
  if (typeof d !== "string" || !d) return null;
  if (/[^MLCQZ\s,0-9eE+.-]/.test(d)) return null; // relative/arc commands: bail
  const tokens = d.match(/[MLCQZ]|-?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens) return null;
  const r = (v: number) => Math.round(v * 10) / 10;
  const mapX = (x: number) => r(mirror.mx ? nw - x * fx : x * fx);
  const mapY = (y: number) => r(mirror.my ? nh - y * fy : y * fy);
  const out: string[] = [];
  let i = 0;
  let cmd = "";
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === "Z") {
      out.push("Z");
      cmd = "";
      i++;
      continue;
    }
    if (t === "M" || t === "L" || t === "C" || t === "Q") {
      cmd = t;
      i++;
    } else if (!cmd) {
      return null; // stray number outside any command
    }
    const pairs = cmd === "C" ? 3 : cmd === "Q" ? 2 : 1;
    const coords: string[] = [];
    for (let p = 0; p < pairs; p++) {
      const x = Number(tokens[i++]), y = Number(tokens[i++]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      coords.push(`${mapX(x)} ${mapY(y)}`);
    }
    out.push(`${cmd} ${coords.join(", ")}`);
    if (cmd === "M") cmd = "L"; // implicit M repeats are lines (SVG spec)
  }
  return out.length ? out.join(" ") : null;
}

export interface Box { x: number; y: number; w: number; h: number }

export interface Mirror { mx: boolean; my: boolean }
export const NO_MIRROR: Mirror = { mx: false, my: false };

/** Default ink: dark, reads on the white page. */
export const INK = "#111214";

/**
 * Sanitize paint at creation so new objects always land visible.
 * - shape: hollow fills recover to ink; transparent strokes become none.
 * - stroke (line/pen/bezier/spiral): missing strokes recover to ink + usable width.
 * - text: hollow fills recover to ink; text never takes a stroke here.
 */
export function sanitizeCreation(
  fill: string | Gradient, stroke: string, strokeWidth: number,
  kind: "shape" | "stroke" | "text"
): { fill: string | Gradient; stroke: string; strokeWidth: number } {
  // Gradient fills pass through validated (render-only support; the editor
  // UI stays solid-only). Non-string strokes can never be valid — hollow them.
  const grad = sanitizeGradient(fill);
  if (grad) {
    if (kind === "text") return { fill: grad, stroke: "none", strokeWidth: 0 };
    const hollowStroke = stroke === "none" || stroke === "transparent";
    return { fill: grad, stroke: hollowStroke ? "none" : stroke, strokeWidth: hollowStroke ? 0 : strokeWidth };
  }
  if (typeof stroke !== "string") stroke = "none";
  const hollowFill = fill === "none" || fill === "transparent";
  const hollowStroke = stroke === "none" || stroke === "transparent";
  if (kind === "text") {
    return { fill: hollowFill ? INK : fill, stroke: "none", strokeWidth: 0 };
  }
  if (kind === "stroke") {
    return {
      fill: "transparent",
      stroke: hollowStroke ? INK : stroke,
      strokeWidth: strokeWidth > 0 ? strokeWidth : 2,
    };
  }
  return {
    fill: hollowFill ? INK : fill,
    stroke: hollowStroke ? "none" : stroke,
    strokeWidth: hollowStroke ? 0 : strokeWidth,
  };
}

/**
 * True when d is one absolute M/L polyline that parsePathPoints reads
 * exactly. Anything else (curves, arcs, relative commands, subpaths) would
 * be flattened by a node edit, so those paths expose no editable nodes.
 */
export function isPlainPolylineD(d: unknown): boolean {
  if (typeof d !== "string" || !d.trim()) return false;
  if (/[^MLZ\s\d.,+-]/.test(d) || (d.match(/M/g) ?? []).length !== 1) return false;
  const nums = d.match(/-?\d*\.?\d+/g) ?? [];
  return nums.length === parsePathPoints(d).length * 2;
}

/** Local-space editable nodes for any path (native or plain polyline). */
export function editablePathNodes(o: PathObj): BezNode[] {
  if (o.nodes) {
    return o.nodes.map((n) => ({
      ...n,
      h1: n.h1 ? { ...n.h1 } : null,
      h2: n.h2 ? { ...n.h2 } : null,
    }));
  }
  if (!isPlainPolylineD(o.d)) return [];
  return parsePathPoints(o.d).map((p) => ({ x: p.x, y: p.y, h1: null, h2: null }));
}

/** Rebuild d + renormalize x/y/w/h around nodes (call on gesture end). */
export function renormPath(o: PathObj, nodes: BezNode[]): Pick<PathObj, "x" | "y" | "w" | "h" | "nodes" | "d"> {
  const closed = isClosedPath(o.d);
  if (nodes.length === 0) return { x: o.x, y: o.y, w: o.w, h: o.h, nodes, d: "" };
  const xs = nodes.flatMap((n) => [
    n.x,
    n.h1 ? n.x + n.h1.x : n.x,
    n.h2 ? n.x + n.h2.x : n.x,
  ]);
  const ys = nodes.flatMap((n) => [
    n.y,
    n.h1 ? n.y + n.h1.y : n.y,
    n.h2 ? n.y + n.h2.y : n.y,
  ]);
  const bx = Math.min(...xs), by = Math.min(...ys);
  const rel = nodes.map((n) => ({
    ...n,
    x: Math.round((n.x - bx) * 10) / 10,
    y: Math.round((n.y - by) * 10) / 10,
  }));
  const out = {
    x: Math.round((o.x + bx) * 10) / 10,
    y: Math.round((o.y + by) * 10) / 10,
    w: Math.max(1, Math.round((Math.max(...xs) - bx) * 10) / 10),
    h: Math.max(1, Math.round((Math.max(...ys) - by) * 10) / 10),
    nodes: rel,
    d: nodes.length >= 2 ? bezierToPath(rel, closed) : "",
  };
  if (o.rotation) {
    // rotation pivots on the box centre, so a new box moves every node in
    // world space: shift the box so the (rigid) node set stays put
    const before = pathNodeWorld(o, nodes[0]);
    const after = pathNodeWorld({ ...o, ...out }, rel[0]);
    out.x = Math.round((out.x + before.x - after.x) * 10) / 10;
    out.y = Math.round((out.y + before.y - after.y) * 10) / 10;
  }
  return out;
}

/** Convert a geometric shape into an editable path. Text/images: null. */
export function shapeToPath(o: VecObject): PathObj | null {
  // paths default to round caps/joins: pin the source kind's resolved style
  // so converting never changes how the stroke looks
  const ss = strokeStyle(o);
  const base = {
    id: o.id, name: o.name, x: o.x, y: o.y, w: o.w, h: o.h,
    rotation: o.rotation, fill: o.fill, stroke: o.stroke,
    strokeWidth: o.strokeWidth, opacity: o.opacity,
    strokeCap: ss.cap, strokeJoin: ss.join,
    ...(o.strokeDash ? { strokeDash: [...o.strokeDash] } : {}),
    locked: o.locked, hidden: o.hidden, guide: o.guide,
    ...(o.shadow ? { shadow: { ...o.shadow } } : {}),
    ...(o.blur ? { blur: o.blur } : {}),
    ...(o.repeat ? { repeat: { ...o.repeat } } : {}),
    // keep group + clip membership: converting/mirroring must not silently
    // pull a shape out of its group or NestClip frame
    ...(o.groupId ? { groupId: o.groupId } : {}),
    ...(o.clip ? { clip: { ...o.clip } } : {}),
  };
  const pts = (list: { x: number; y: number }[], closed: boolean): PathObj => ({
    ...base,
    kind: "path",
    d: list.length >= 2 ? freehandToPath(list) + (closed ? " Z" : "") : "",
    nodes: list.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })),
  });
  switch (o.kind) {
    case "path":
      return o;
    case "rect": {
      const r = Math.min(Math.max(0, o.rx || 0), o.w / 2, o.h / 2);
      if (r <= 0) {
        return pts(
          [{ x: 0, y: 0 }, { x: o.w, y: 0 }, { x: o.w, y: o.h }, { x: 0, y: o.h }],
          true
        );
      }
      // rounded corners: straight sides + one kappa cubic per corner
      const k = r * 0.5522847498, w = o.w, h = o.h;
      const list: BezNode[] = [
        { x: r, y: 0, h1: { x: -k, y: 0 }, h2: null },
        { x: w - r, y: 0, h1: null, h2: { x: k, y: 0 } },
        { x: w, y: r, h1: { x: 0, y: -k }, h2: null },
        { x: w, y: h - r, h1: null, h2: { x: 0, y: k } },
        { x: w - r, y: h, h1: { x: k, y: 0 }, h2: null },
        { x: r, y: h, h1: null, h2: { x: -k, y: 0 } },
        { x: 0, y: h - r, h1: { x: 0, y: k }, h2: null },
        { x: 0, y: r, h1: null, h2: { x: 0, y: -k } },
      ];
      return { ...base, kind: "path", d: bezierToPath(list, true), nodes: list };
    }
    case "ellipse": {
      // Bezier ellipse approx (4 cubic spans, kappa) — keeps smooth curve, not faceted polygon
      const rx = o.w / 2, ry = o.h / 2;
      const k = 0.5522847498;
      const kx = rx * k, ky = ry * k;
      const cx = rx, cy = ry;
      const list: BezNode[] = [
        { x: cx + rx, y: cy, h1: { x: 0, y: -ky }, h2: { x: 0, y: ky }, t: "smooth" },
        { x: cx, y: cy + ry, h1: { x: kx, y: 0 }, h2: { x: -kx, y: 0 }, t: "smooth" },
        { x: cx - rx, y: cy, h1: { x: 0, y: ky }, h2: { x: 0, y: -ky }, t: "smooth" },
        { x: cx, y: cy - ry, h1: { x: -kx, y: 0 }, h2: { x: kx, y: 0 }, t: "smooth" },
        // duplicate start anchor: bezierToPath's Z closes with a STRAIGHT
        // line, so without this the last quarter rendered as a flat chord
        { x: cx + rx, y: cy, h1: { x: 0, y: -ky }, h2: null, t: "smooth" },
      ];
      return {
        ...base,
        kind: "path",
        d: bezierToPath(list, true),
        nodes: list,
      };
    }
    case "line":
      return pts([{ x: 0, y: 0 }, { x: o.w, y: o.h }], false);
    case "polygon": {
      const list = polygonPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.sides)
        .split(" ")
        .map((s) => {
          const [x, y] = s.split(",").map(Number);
          return { x, y };
        });
      return pts(list, true);
    }
    case "star": {
      const list = starPoints(o.w / 2, o.h / 2, o.w / 2, o.h / 2, o.points, o.innerRatio)
        .split(" ")
        .map((s) => {
          const [x, y] = s.split(",").map(Number);
          return { x, y };
        });
      return pts(list, true);
    }
    default:
      return null;
  }
}

/** Load-validator caps (persist.ts isValidDoc): edits must stay inside them. */
export const MAX_DIM = 10000;
export const MAX_FONT = 1000;

/**
 * Map one object from an old shared box to a new one (resize).
 * Text font scaling + path internals included; text re-measure
 * happens in the caller via syncTextBox (avoids an import cycle).
 */
export function transformObject(o: VecObject, a: Box, b: Box, mirror: Mirror = NO_MIRROR): VecObject {
  const t = transformGeometry(o, a, b, mirror);
  // text and images ignore a flip; shapes mirror their paint with the
  // outline (a mirror Repeat draws it reflected, so Expand must match)
  if (!(mirror.mx || mirror.my) || t.kind === "text" || t.kind === "image") return t;
  const flipAngle = (deg: number) => {
    let r = deg; // CSS angles: 0 = up, clockwise
    if (mirror.mx) r = -r;
    if (mirror.my) r = 180 - r;
    return ((r % 360) + 360) % 360;
  };
  return {
    ...t,
    ...(typeof t.fill === "object" && t.fill ? { fill: { ...t.fill, angle: flipAngle(t.fill.angle ?? 135) } } : {}),
    ...(t.shadow ? { shadow: { ...t.shadow, dx: mirror.mx ? -t.shadow.dx : t.shadow.dx, dy: mirror.my ? -t.shadow.dy : t.shadow.dy } } : {}),
  } as VecObject;
}

function transformGeometry(o: VecObject, a: Box, b: Box, mirror: Mirror): VecObject {
  const kx = a.w === 0 ? 1 : b.w / a.w;
  const ky = a.h === 0 ? 1 : b.h / a.h;
  // sizes stay inside the load validator's caps (w/h ≤ 10000), or one big
  // resize makes the autosave unloadable. A line's 0 extent is its slope
  // (flat/vertical), never clamp it to a 1px slant.
  const nw = Math.min(MAX_DIM, Math.max(o.kind === "line" && o.w === 0 ? 0 : 1, o.w * kx));
  const nh = Math.min(MAX_DIM, Math.max(o.kind === "line" && o.h === 0 ? 0 : 1, o.h * ky));
  // a flip mirrors positions inside the selection box too, so a flipped
  // multi-selection swaps sides instead of each object flipping in place
  const nx = mirror.mx ? b.x + b.w - (o.x - a.x) * kx - nw : b.x + (o.x - a.x) * kx;
  const ny = mirror.my ? b.y + b.h - (o.y - a.y) * ky - nh : b.y + (o.y - a.y) * ky;
  // a single-axis flip of a rotated shape mirrors its angle as well
  const rotation = mirror.mx !== mirror.my && o.rotation ? -o.rotation : o.rotation;
  switch (o.kind) {
    case "rect":
      return { ...o, x: nx, y: ny, w: nw, h: nh, rotation, rx: o.rx * Math.min(kx, ky) };
    case "ellipse":
      return { ...o, x: nx, y: ny, w: nw, h: nh, rotation };
    case "image":
      return { ...o, x: nx, y: ny, w: nw, h: nh };
    case "polygon":
    case "star": {
      // regular polygons/stars point up and are symmetric about the vertical
      // axis: a horizontal flip leaves the outline unchanged
      if (!mirror.my) return { ...o, x: nx, y: ny, w: nw, h: nh, rotation };
      // vertical flip changes pointing direction: freeze exact vertices
      const pts =
        o.kind === "polygon"
          ? polygonPoints(nw / 2, nh / 2, nw / 2, nh / 2, o.sides)
          : starPoints(nw / 2, nh / 2, nw / 2, nh / 2, o.points, o.innerRatio);
      const verts = pts.split(" ").map((s) => {
        const [x, y] = s.split(",").map(Number);
        return { x: Math.round(x * 10) / 10, y: Math.round((nh - y) * 10) / 10 };
      });
      const ss = strokeStyle(o);
      return {
        id: o.id, name: o.name, kind: "path", x: nx, y: ny, w: nw, h: nh,
        rotation, fill: o.fill, stroke: o.stroke,
        strokeWidth: o.strokeWidth, opacity: o.opacity,
        strokeCap: ss.cap, strokeJoin: ss.join,
        ...(o.strokeDash ? { strokeDash: [...o.strokeDash] } : {}),
        locked: o.locked, hidden: o.hidden, guide: o.guide,
        ...(o.shadow ? { shadow: { ...o.shadow } } : {}),
        ...(o.blur ? { blur: o.blur } : {}),
        ...(o.repeat ? { repeat: { ...o.repeat } } : {}),
        // keep group + clip membership: converting/mirroring must not silently
        // pull a shape out of its group or NestClip frame
        ...(o.groupId ? { groupId: o.groupId } : {}),
        ...(o.clip ? { clip: { ...o.clip } } : {}),
        d: freehandToPath(verts) + " Z",
        nodes: verts.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })),
      };
    }
    case "line": {
      if (!mirror.mx && !mirror.my) return { ...o, x: nx, y: ny, w: nw, h: nh };
      // mirrored slope isn't bbox-expressible: freeze to a 2-node path
      const p1 = { x: mirror.mx ? nw : 0, y: mirror.my ? nh : 0 };
      const p2 = { x: mirror.mx ? 0 : nw, y: mirror.my ? 0 : nh };
      const ss = strokeStyle(o);
      return {
        id: o.id, name: o.name, kind: "path", x: nx, y: ny, w: nw, h: nh,
        rotation, fill: "transparent", stroke: o.stroke,
        strokeWidth: o.strokeWidth, opacity: o.opacity,
        strokeCap: ss.cap, strokeJoin: ss.join,
        ...(o.strokeDash ? { strokeDash: [...o.strokeDash] } : {}),
        locked: o.locked, hidden: o.hidden, guide: o.guide,
        ...(o.shadow ? { shadow: { ...o.shadow } } : {}),
        ...(o.blur ? { blur: o.blur } : {}),
        ...(o.repeat ? { repeat: { ...o.repeat } } : {}),
        // keep group + clip membership: converting/mirroring must not silently
        // pull a shape out of its group or NestClip frame
        ...(o.groupId ? { groupId: o.groupId } : {}),
        ...(o.clip ? { clip: { ...o.clip } } : {}),
        d: freehandToPath([p1, p2]),
        nodes: [
          { x: p1.x, y: p1.y, h1: null, h2: null },
          { x: p2.x, y: p2.y, h1: null, h2: null },
        ],
      };
    }
    case "text": {
      const k = Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky;
      // an attached text path scales with the box (the baseline is the shape)
      const pd = o.onPath ? scaleAbsPathD(o.onPath.d, o.w === 0 ? 1 : nw / o.w, o.h === 0 ? 1 : nh / o.h, mirror, nw, nh) : null;
      const fontSize = Math.min(MAX_FONT, Math.max(4, o.fontSize * k));
      // per-letter sizes follow the text's own (clamped) scale
      const ks = fontSize / o.fontSize;
      const spans = o.spans?.map((sp) =>
        typeof sp.fontSize === "number"
          ? { ...sp, fontSize: Math.min(MAX_FONT, Math.max(1, Math.round(sp.fontSize * ks * 100) / 100)) }
          : sp
      );
      return {
        ...o, x: nx, y: ny, w: nw, h: nh, fontSize,
        wrapW: o.wrapW == null ? null : Math.max(20, o.wrapW * kx),
        ...(spans ? { spans } : {}),
        ...(o.onPath && pd ? { onPath: { ...o.onPath, d: pd } } : {}),
      };
    }
    case "path": {
      const fx = o.w === 0 ? 1 : nw / o.w;
      const fy = o.h === 0 ? 1 : nh / o.h;
      const closed = isClosedPath(o.d);
      if (o.nodes) {
        const nodes: BezNode[] = o.nodes.map((n) => ({
          ...n,
          x: mirror.mx ? nw - n.x * fx : n.x * fx,
          y: mirror.my ? nh - n.y * fy : n.y * fy,
          h1: n.h1
            ? { x: (mirror.mx ? -n.h1.x : n.h1.x) * fx, y: (mirror.my ? -n.h1.y : n.h1.y) * fy }
            : null,
          h2: n.h2
            ? { x: (mirror.mx ? -n.h2.x : n.h2.x) * fx, y: (mirror.my ? -n.h2.y : n.h2.y) * fy }
            : null,
        }));
        return {
          ...o, x: nx, y: ny, w: nw, h: nh, rotation, nodes,
          d: bezierToPath(nodes, closed),
        };
      }
      // nodes-less paths (freehand, SVG-imported multi-subpath): scale the d
      // string directly so curves and subpaths survive. The legacy point-run
      // rebuild below only remains for d's with commands scaleAbsPathD
      // doesn't know (never produced by the app itself).
      const scaled = scaleAbsPathD(o.d, fx, fy, mirror, nw, nh);
      if (scaled !== null) return { ...o, x: nx, y: ny, w: nw, h: nh, rotation, d: scaled };
      const pts = parsePathPoints(o.d).map((p) => ({
        x: mirror.mx ? nw - p.x * fx : p.x * fx,
        y: mirror.my ? nh - p.y * fy : p.y * fy,
      }));
      if (pts.length < 2) return { ...o, x: nx, y: ny, w: nw, h: nh };
      return {
        ...o, x: nx, y: ny, w: nw, h: nh, rotation,
        d: freehandToPath(pts) + (closed ? " Z" : ""),
      };
    }
  }
}

export function bezierToPath(nodes: BezNode[], closed = false): string {
  if (nodes.length === 0) return "";
  if (nodes.length === 1) return `M ${nodes[0].x} ${nodes[0].y}`;
  const f = (n: number) => (Math.round(n * 10) / 10).toString();
  // one handle is enough for a curve: the missing control sits on its node
  const seg = (p: BezNode, c: BezNode) =>
    p.h2 || c.h1
      ? ` C ${f(p.x + (p.h2?.x ?? 0))} ${f(p.y + (p.h2?.y ?? 0))}, ${f(c.x + (c.h1?.x ?? 0))} ${f(c.y + (c.h1?.y ?? 0))}, ${f(c.x)} ${f(c.y)}`
      : ` L ${f(c.x)} ${f(c.y)}`;
  let d = `M ${f(nodes[0].x)} ${f(nodes[0].y)}`;
  for (let i = 1; i < nodes.length; i++) d += seg(nodes[i - 1], nodes[i]);
  if (closed) {
    // a curved closing segment needs an explicit C back to node 0 (Z alone is
    // straight). Paths that close on a duplicate end anchor already did.
    const last = nodes[nodes.length - 1], first = nodes[0];
    const dup = Math.abs(last.x - first.x) < 0.05 && Math.abs(last.y - first.y) < 0.05;
    if (!dup && (last.h2 || first.h1)) d += seg(last, first);
    d += " Z";
  }
  return d;
}

export function spiralPoints(
  cx: number, cy: number, maxR: number, turns: number, divergence = 1
): { x: number; y: number }[] {
  const steps = Math.max(24, Math.floor(turns * 48));
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2 - Math.PI / 2;
    const r = maxR * Math.pow(t, divergence);
    pts.push({
      x: Math.round((cx + r * Math.cos(a)) * 10) / 10,
      y: Math.round((cy + r * Math.sin(a)) * 10) / 10,
    });
  }
  return pts;
}

// ---------- node-tool operations (Inkscape/CorelDRAW-style) ----------

export type NodeType = "cusp" | "smooth" | "sym";

/** Effective node type: stored type wins; legacy nodes derive from handles. */
export function nodeTypeOf(n: BezNode): NodeType {
  if (n.t) return n.t;
  return n.h1 || n.h2 ? "smooth" : "cusp";
}

const unit = (x: number, y: number) => {
  const l = Math.hypot(x, y);
  return l < 1e-9 ? null : { x: x / l, y: y / l };
};

/** Tangent direction through node i (neighbor to neighbor). */
function nodeTangent(nodes: BezNode[], i: number, closed: boolean): { x: number; y: number } {
  const n = nodes.length;
  if (n < 2) return { x: 1, y: 0 };
  const prev = nodes[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
  const next = nodes[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  return { x: next.x - prev.x, y: next.y - prev.y };
}

/** Re-type the selected nodes (Corel's cusp/smooth/symmetrical):
 *  cusp retracts the handles; smooth builds collinear handles from the
 *  longest existing handle or the neighbor tangent; sym equalizes lengths. */
export function setNodesType(
  nodes: BezNode[], idxs: number[], type: NodeType, closed: boolean
): BezNode[] {
  const out = nodes.map((n) => ({ ...n }));
  for (const i of idxs) {
    const n = out[i];
    if (!n) continue;
    if (type === "cusp") {
      out[i] = { x: n.x, y: n.y, h1: null, h2: null, t: "cusp" };
      continue;
    }
    let dir: { x: number; y: number } | null = null;
    let l1 = 0, l2 = 0;
    if (n.h1 && n.h2) {
      const lh = Math.hypot(n.h1.x, n.h1.y), rh = Math.hypot(n.h2.x, n.h2.y);
      const ref = rh >= lh ? n.h2 : { x: -n.h1.x, y: -n.h1.y };
      dir = unit(ref.x, ref.y);
      l1 = lh; l2 = rh;
    } else if (n.h2) {
      dir = unit(n.h2.x, n.h2.y);
      l1 = l2 = Math.hypot(n.h2.x, n.h2.y);
    } else if (n.h1) {
      dir = unit(-n.h1.x, -n.h1.y);
      l1 = l2 = Math.hypot(n.h1.x, n.h1.y);
    }
    if (!dir || l1 < 1e-9 || l2 < 1e-9) {
      const tan = nodeTangent(nodes, i, closed);
      dir = unit(tan.x, tan.y) ?? { x: 1, y: 0 };
      const def = Math.max(12, Math.hypot(tan.x, tan.y) * 0.25);
      l1 = def; l2 = def;
    }
    if (type === "sym") {
      const l = (l1 + l2) / 2;
      l1 = l; l2 = l;
    }
    out[i] = {
      x: n.x, y: n.y, t: type,
      h1: { x: -dir.x * l1, y: -dir.y * l1 },
      h2: { x: dir.x * l2, y: dir.y * l2 },
    };
  }
  return out;
}

/** de Casteljau split of the segment leaving node si at parameter t (0..1).
 *  Handles are rebuilt so the curve keeps its exact shape. Returns the new
 *  node list and the index of the inserted node (-1 on bad input). */
export function insertNodeAtT(
  nodes: BezNode[], si: number, t: number, closed: boolean
): { nodes: BezNode[]; index: number } {
  const n = nodes.length;
  const a = nodes[si];
  const b = nodes[(si + 1) % n];
  if (!a || !b || (!closed && si >= n - 1)) return { nodes, index: -1 };
  const tt = Math.min(0.999, Math.max(0.001, t));
  const next: BezNode[] = nodes.map((x) => ({
    x: x.x, y: x.y,
    h1: x.h1 ? { ...x.h1 } : null,
    h2: x.h2 ? { ...x.h2 } : null,
    t: x.t,
  }));
  const A = next[si], B = next[(si + 1) % n];
  const m = {
    x: (A.x + B.x) / 2, y: (A.y + B.y) / 2,
    h1: null as BezNode["h1"], h2: null as BezNode["h1"],
  };
  if (A.h2 || B.h1) {
    const at = (qx: number, qy: number, rx: number, ry: number) => ({
      x: qx + (rx - qx) * tt,
      y: qy + (ry - qy) * tt,
    });
    const p1x = A.x, p1y = A.y;
    const p2x = A.x + (A.h2?.x ?? 0), p2y = A.y + (A.h2?.y ?? 0);
    const p3x = B.x + (B.h1?.x ?? 0), p3y = B.y + (B.h1?.y ?? 0);
    const p4x = B.x, p4y = B.y;
    const l1 = at(p1x, p1y, p2x, p2y);
    const l2 = at(p2x, p2y, p3x, p3y);
    const l3 = at(p3x, p3y, p4x, p4y);
    const r0 = at(l1.x, l1.y, l2.x, l2.y);
    const r1 = at(l2.x, l2.y, l3.x, l3.y);
    const mp = at(r0.x, r0.y, r1.x, r1.y);
    A.h2 = { x: l1.x - A.x, y: l1.y - A.y };
    m.x = mp.x;
    m.y = mp.y;
    m.h1 = { x: r0.x - mp.x, y: r0.y - mp.y };
    m.h2 = { x: r1.x - mp.x, y: r1.y - mp.y };
    B.h1 = { x: l3.x - B.x, y: l3.y - B.y };
  } else {
    m.x = A.x + (B.x - A.x) * tt;
    m.y = A.y + (B.y - A.y) * tt;
  }
  const index = si + 1;
  // a split node carries collinear handles by construction -> smooth
  next.splice(index, 0, { ...m, t: m.h1 || m.h2 ? "smooth" : "cusp" } as BezNode);
  return { nodes: next, index };
}

/** Split a segment in half (Insert key on a node pair). */
export function insertNodeMidpoint(
  nodes: BezNode[], si: number, closed: boolean
): { nodes: BezNode[]; index: number } {
  return insertNodeAtT(nodes, si, 0.5, closed);
}

/** Delete nodes while keeping the curve's flow (Inkscape default): the
 *  surviving neighbors' gap-side handles are scaled over the hole. */
export function deleteNodesKeepShape(
  nodes: BezNode[], del: number[], closed: boolean
): BezNode[] {
  const n = nodes.length;
  const delSet = new Set(del);
  const survivors = nodes.map((_, i) => i).filter((i) => !delSet.has(i));
  if (survivors.length === n) return nodes.map((x) => ({ ...x }));
  const posOf = new Map<number, number>();
  const out = survivors.map((i, k) => {
    posOf.set(i, k);
    const x = nodes[i];
    return {
      x: x.x, y: x.y,
      h1: x.h1 ? { ...x.h1 } : null,
      h2: x.h2 ? { ...x.h2 } : null,
      t: x.t,
    };
  });
  if (out.length === 0) return out;
  // every run of deleted nodes between two survivors becomes one gap: the
  // surviving handles are re-aimed along the new chord (Inkscape's "delete
  // while preserving shape") and sized proportionally to the removed span
  for (let k = 0; k < survivors.length; k++) {
    if (k === survivors.length - 1 && !closed) break;
    const s = survivors[k];
    const t = survivors[(k + 1) % survivors.length];
    if (!closed && t <= s) continue;
    if ((t - s + n) % n <= 1) continue; // adjacent, nothing deleted between
    const d1 = (s + 1) % n; // first deleted after s
    const d2 = (t - 1 + n) % n; // last deleted before t
    const S = nodes[s], T = nodes[t];
    const dx = T.x - S.x, dy = T.y - S.y;
    const segLen = Math.max(1e-6, Math.hypot(dx, dy));
    const ux = dx / segLen, uy = dy / segLen;
    const ks = posOf.get(s)!;
    const kt = posOf.get(t)!;
    if (out[ks].h2) {
      const oldLen = Math.hypot(S.h2?.x ?? 0, S.h2?.y ?? 0);
      const reach = Math.max(1e-6, Math.hypot(
        S.x + (S.h2?.x ?? 0) - nodes[d1].x,
        S.y + (S.h2?.y ?? 0) - nodes[d1].y
      ));
      const f = Math.min(6, Math.max(0.1, segLen / reach));
      const len = Math.min(oldLen * f, segLen * 0.5);
      out[ks].h2 = { x: ux * len, y: uy * len };
    }
    if (out[kt].h1) {
      const oldLen = Math.hypot(T.h1?.x ?? 0, T.h1?.y ?? 0);
      const reach = Math.max(1e-6, Math.hypot(
        T.x + (T.h1?.x ?? 0) - nodes[d2].x,
        T.y + (T.h1?.y ?? 0) - nodes[d2].y
      ));
      const f = Math.min(6, Math.max(0.1, segLen / reach));
      const len = Math.min(oldLen * f, segLen * 0.5);
      out[kt].h1 = { x: -ux * len, y: -uy * len };
    }
  }
  return out;
}

/** Copy each selected node, offset by a hint amount (Inkscape Shift+D). */
export function duplicateNodes(nodes: BezNode[], idxs: number[]): BezNode[] {
  const out = nodes.map((n) => ({
    x: n.x, y: n.y,
    h1: n.h1 ? { ...n.h1 } : null,
    h2: n.h2 ? { ...n.h2 } : null,
    t: n.t,
  }));
  for (const i of [...idxs].sort((a, b) => b - a)) {
    const n = out[i];
    if (!n) continue;
    out.splice(i + 1, 0, {
      x: n.x + 8, y: n.y + 8,
      h1: n.h1 ? { ...n.h1 } : null,
      h2: n.h2 ? { ...n.h2 } : null,
      t: n.t,
    });
  }
  return out;
}

/** Merge exactly two selected nodes into one at their midpoint (Shift+J). */
export function joinNodes(
  nodes: BezNode[], idxs: number[]
): { nodes: BezNode[]; index: number } | null {
  if (idxs.length !== 2) return null;
  const [i, j] = [...idxs].sort((a, b) => a - b);
  const a = nodes[i], b = nodes[j];
  if (!a || !b) return null;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const merged: BezNode = {
    x: mx, y: my,
    h1: a.h1 ? { x: a.h1.x + (a.x - mx), y: a.h1.y + (a.y - my) } : null,
    h2: b.h2 ? { x: b.h2.x + (b.x - mx), y: b.h2.y + (b.y - my) } : null,
    t: a.t,
  };
  const out: BezNode[] = nodes.filter((_, k) => k !== j).map((x) => ({
    x: x.x, y: x.y,
    h1: x.h1 ? { ...x.h1 } : null,
    h2: x.h2 ? { ...x.h2 } : null,
    t: x.t,
  }));
  out[i] = merged;
  return { nodes: out, index: i };
}

/** Align selected nodes on a shared horizontal (h) or vertical (v) line. */
export function alignNodes(nodes: BezNode[], idxs: number[], axis: "h" | "v"): BezNode[] {
  const sel = idxs.map((i) => nodes[i]).filter(Boolean);
  if (sel.length < 2) return nodes;
  const mean = axis === "h"
    ? sel.reduce((s, n) => s + n.y, 0) / sel.length
    : sel.reduce((s, n) => s + n.x, 0) / sel.length;
  const set = new Set(idxs);
  return nodes.map((n, i) => {
    if (!set.has(i)) return n;
    const moved = axis === "h" ? { y: mean } : { x: mean };
    return {
      ...n,
      h1: n.h1 ? { ...n.h1 } : null,
      h2: n.h2 ? { ...n.h2 } : null,
      ...moved,
    };
  });
}

/** Reverse node order, swapping handle roles (path direction flip). */
export function reversePathNodes(nodes: BezNode[]): BezNode[] {
  return [...nodes].reverse().map((n) => ({
    x: n.x, y: n.y,
    h1: n.h2 ? { ...n.h2 } : null,
    h2: n.h1 ? { ...n.h1 } : null,
    t: n.t,
  }));
}

/** Deep copy of a node list (handles cloned, types kept). */
export function cloneNodes(nodes: BezNode[]): BezNode[] {
  return nodes.map((n) => ({
    x: n.x, y: n.y,
    h1: n.h1 ? { ...n.h1 } : null,
    h2: n.h2 ? { ...n.h2 } : null,
    t: n.t,
  }));
}

/** Drag a segment (CorelDRAW/Inkscape feel). One rule for both cases: the
 *  segment's control points shift by 4/3 of the drag offset, so the curve's
 *  midpoint (t = 0.5) lands exactly under the cursor while the endpoints stay
 *  put. A straight segment gains handles (and its nodes become smooth); a
 *  curved one bulges, keeping its existing handle shape. */
export function dragSegment(
  nodes: BezNode[], si: number, closed: boolean, dx: number, dy: number
): BezNode[] {
  const n = nodes.length;
  const a = nodes[si];
  const b = nodes[(si + 1) % n];
  if (!a || !b || (!closed && si >= n - 1)) return nodes;
  const next = cloneNodes(nodes);
  const A = next[si], B = next[(si + 1) % n];
  const k = 4 / 3;
  const ox = dx * k, oy = dy * k;
  if (A.h2 || B.h1) {
    // curved segment (one handle is enough): bulge it, preserving the
    // existing handle shape; a missing handle starts on its node
    A.h2 = { x: (A.h2?.x ?? 0) + ox, y: (A.h2?.y ?? 0) + oy };
    B.h1 = { x: (B.h1?.x ?? 0) + ox, y: (B.h1?.y ?? 0) + oy };
    return next;
  }
  // straight segment: give it handles first, then bulge
  const vx = (B.x - A.x) / 3, vy = (B.y - A.y) / 3;
  A.h2 = { x: vx + ox, y: vy + oy };
  B.h1 = { x: -vx + ox, y: -vy + oy };
  if (nodeTypeOf(A) === "cusp") A.t = "smooth";
  if (nodeTypeOf(B) === "cusp") B.t = "smooth";
  return next;
}

/** Magnetic snap for a dragged node: other nodes' positions win over the
 *  8px source grid. Targets are measured from the original point (not the
 *  grid-snapped one) so a nearby node is never hidden by the grid pulling
 *  first. Grid uses a tighter tolerance so free placement stays possible:
 *  with an 8px grid the max distance to a line is 4px, so a 6px tolerance
 *  would stick on every drag. Returns the snapped world point and whether
 *  it engaged (so the caller can flash an indicator). Pure: unit-testable. */
export function snapWorldPoint(
  wx: number, wy: number, tol: number, targets: { x: number; y: number }[]
): { x: number; y: number; snapped: boolean } {
  // node targets first, measured from the raw cursor
  let bestD = Infinity, bx = 0, by = 0;
  for (const t of targets) {
    const dx = Math.abs(t.x - wx), dy = Math.abs(t.y - wy);
    if (dx > tol || dy > tol) continue;
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; bx = t.x; by = t.y; }
  }
  if (bestD < Infinity) return { x: bx, y: by, snapped: true };
  // grid fallback: tighter than the node tolerance so it assists without
  // gluing every drag (max grid distance is 4px).
  const gridTol = Math.min(tol, 3.5);
  let x = wx, y = wy, snapped = false;
  const gx = Math.round(wx / 8) * 8, gy = Math.round(wy / 8) * 8;
  if (Math.abs(wx - gx) <= gridTol) { x = gx; snapped = true; }
  if (Math.abs(wy - gy) <= gridTol) { y = gy; snapped = true; }
  return { x, y, snapped };
}

/** World position of a node (accounts for the object's rotation). */
export function pathNodeWorld(o: PathObj, n: BezNode): { x: number; y: number } {
  if (!o.rotation) return { x: o.x + n.x, y: o.y + n.y };
  const a = (o.rotation * Math.PI) / 180;
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const dx = o.x + n.x - cx, dy = o.y + n.y - cy;
  return {
    x: cx + dx * Math.cos(a) - dy * Math.sin(a),
    y: cy + dx * Math.sin(a) + dy * Math.cos(a),
  };
}

/** Inverse of pathNodeWorld: world point -> coordinates in o's local frame. */
export function worldToPathLocal(o: PathObj, wx: number, wy: number): { x: number; y: number } {
  if (!o.rotation) return { x: wx - o.x, y: wy - o.y };
  const a = (-o.rotation * Math.PI) / 180;
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const dx = wx - cx, dy = wy - cy;
  return {
    x: cx + dx * Math.cos(a) - dy * Math.sin(a) - o.x,
    y: cy + dx * Math.sin(a) + dy * Math.cos(a) - o.y,
  };
}
