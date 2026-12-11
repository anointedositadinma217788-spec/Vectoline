// names.ts — colour search by name and the closest name for a hex
// (tasks/plan-2026-10-31-rulers-colors.md, Phase C). Pure functions take the
// list as an argument (bench/check-colors.ts); the list itself is a lazy chunk
// (names.data.ts) loaded on first use by loadColorNames().

export interface ColorName {
  name: string;
  hex: string; // #rrggbb, lowercase
  /** true for the CSS named colours (they win ties) */
  css?: boolean;
  /** made from a modifier + a base name ("Dark Sage"), not a stored entry */
  derived?: boolean;
}

// ---------- normalising ----------

/** Lowercase letters/digits only; "grey" spelled "gray" so both find the same names. */
export function compact(s: string): string {
  return s.toLowerCase().replace(/grey/g, "gray").replace(/[^a-z0-9]/g, "");
}
const words = (s: string) => s.toLowerCase().replace(/grey/g, "gray").split(/[^a-z0-9]+/).filter(Boolean);

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** "#abc", "abc", "#aabbcc", "aabbcc" → "#aabbcc"; anything else → null. */
export function parseHex(v: string): string | null {
  const m = HEX_RE.exec(v.trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return h.length === 3 ? `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : `#${h}`;
}

/** True when the text looks like a hex being typed (so no name search). */
export function looksLikeHex(v: string): boolean {
  return /^#[0-9a-f]{0,6}$/i.test(v.trim());
}

/** Parse "#rrggbb Name" lines; later duplicates (same compact name) are dropped. */
export function parseColorList(...blocks: { text: string; css?: boolean }[]): ColorName[] {
  const out: ColorName[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    for (const line of b.text.split("\n")) {
      const m = /^\s*(#[0-9a-f]{6})\s+(.+?)\s*$/i.exec(line);
      if (!m) continue;
      const key = compact(m[2]);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ name: m[2], hex: m[1].toLowerCase(), ...(b.css ? { css: true } : {}) });
    }
  }
  return out;
}

// ---------- OKLab (perceptual distance + lightness/chroma tweaks) ----------

type Lab = [number, number, number];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const r = toLin(((n >> 16) & 255) / 255), g = toLin(((n >> 8) & 255) / 255), b = toLin((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: number[]) => rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);

/** OKLCH → hex, reducing chroma until the colour fits sRGB (keeps the hue). */
function oklchToHex(L: number, C: number, h: number): string {
  L = Math.min(1, Math.max(0, L));
  let c = Math.max(0, C);
  let rgb = oklabToRgb([L, c * Math.cos(h), c * Math.sin(h)]);
  for (let i = 0; i < 24 && !inGamut(rgb); i++) {
    c *= 0.9;
    rgb = oklabToRgb([L, c * Math.cos(h), c * Math.sin(h)]);
  }
  const to255 = (v: number) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.min(1, Math.max(0, v))))) * 255);
  return `#${rgb.map((v) => to255(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Perceptual distance (ΔE OKLab; ~0.02 is a just-visible difference). */
export function colorDistance(a: string, b: string): number {
  const x = hexToOklab(a), y = hexToOklab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// ---------- modifiers: "dark sage", "pastel blue", "muted teal" ----------

type Mod = (L: number, C: number) => [number, number];
export const MODIFIERS: Record<string, Mod> = {
  dark: (L, C) => [L - 0.16, C],
  deep: (L, C) => [L - 0.1, C * 1.15],
  light: (L, C) => [L + (0.97 - L) * 0.45, C * 0.85],
  pale: (L, C) => [L + (0.97 - L) * 0.6, C * 0.5],
  pastel: (L, C) => [Math.max(L, 0.87), Math.min(C, 0.07)],
  bright: (L, C) => [L + 0.03, C * 1.25],
  vivid: (L, C) => [L, C * 1.4],
  muted: (L, C) => [L, C * 0.55],
  soft: (L, C) => [L + 0.05, C * 0.7],
  dusty: (L, C) => [L - 0.02, C * 0.5],
};

export function applyModifier(hex: string, mod: string): string | null {
  const f = MODIFIERS[mod];
  if (!f) return null;
  const [L, a, b] = hexToOklab(hex);
  const C = Math.hypot(a, b);
  const h = Math.atan2(b, a);
  const [L2, C2] = f(L, C);
  return oklchToHex(L2, C2, h);
}

// ---------- search ----------

/** Edit distance with an early exit above `max` (typo tolerance). */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** 0 exact · 1 name starts with it · 2 a word starts with it · 3 contains it · 4 one typo · -1 no match */
function rank(entry: ColorName, q: string): number {
  const c = compact(entry.name);
  if (c === q) return 0;
  if (c.startsWith(q)) return 1;
  if (words(entry.name).some((w) => w.startsWith(q))) return 2;
  if (q.length >= 3 && c.includes(q)) return 3;
  if (q.length >= 4 && (within(q, c, 1) || words(entry.name).some((w) => w.length >= 4 && within(q, w, 1)))) return 4;
  return -1;
}

function searchPlain(list: ColorName[], q: string): ColorName[] {
  const scored: { e: ColorName; r: number }[] = [];
  for (const e of list) {
    const r = rank(e, q);
    if (r >= 0) scored.push({ e, r });
  }
  scored.sort((x, y) =>
    x.r - y.r ||
    Number(!!y.e.css) - Number(!!x.e.css) ||
    x.e.name.length - y.e.name.length ||
    x.e.name.localeCompare(y.e.name)
  );
  return scored.map((s) => s.e);
}

const titleCase = (s: string) => s.replace(/\b\w/g, (m) => m.toUpperCase());

/**
 * Colours for what someone typed: stored names first (exact, prefix, word,
 * substring, typo), then modifier variants ("dark sage" → Sage made darker)
 * when the first word is a modifier. Hex text returns [] (the field commits it).
 */
export function findColors(list: ColorName[], query: string, limit = 8): ColorName[] {
  const raw = query.trim();
  if (!raw || looksLikeHex(raw)) return [];
  const q = compact(raw);
  if (!q) return [];
  const out = searchPlain(list, q);
  const parts = words(raw);
  if (parts.length >= 2 && MODIFIERS[parts[0]]) {
    const rest = compact(parts.slice(1).join(" "));
    const have = new Set(out.map((e) => compact(e.name)));
    const derived: ColorName[] = [];
    for (const base of searchPlain(list, rest).slice(0, 3)) {
      const name = `${titleCase(parts[0])} ${base.name}`;
      if (have.has(compact(name))) continue;
      const hex = applyModifier(base.hex, parts[0]);
      if (hex) derived.push({ name, hex, derived: true });
    }
    // a real stored name ("Light Blue") stays first; otherwise the variants lead
    const exact = out.length > 0 && compact(out[0].name) === q;
    return (exact ? [...out, ...derived] : [...derived, ...out]).slice(0, limit);
  }
  return out.slice(0, limit);
}

/** The stored name closest to a hex, and whether the hex is exactly that name. */
export function nearestName(list: ColorName[], hex: string): { name: string; hex: string; exact: boolean } | null {
  const h = parseHex(hex);
  if (!h || list.length === 0) return null;
  const p = hexToOklab(h);
  let best: ColorName | null = null;
  let bestD = Infinity;
  for (const e of list) {
    const lab = labOf(e);
    const d = Math.hypot(lab[0] - p[0], lab[1] - p[1], lab[2] - p[2]);
    if (d < bestD || (d === bestD && e.css && !best?.css)) {
      bestD = d;
      best = e;
    }
  }
  // exact = this very hex has that name; otherwise the label reads "≈ Name"
  return best ? { name: best.name, hex: best.hex, exact: best.hex === h } : null;
}

const labCache = new WeakMap<ColorName, Lab>();
function labOf(e: ColorName): Lab {
  let v = labCache.get(e);
  if (!v) {
    v = hexToOklab(e.hex);
    labCache.set(e, v);
  }
  return v;
}

/** Exact stored-name lookup ("Sage", "light blue", "light-blue") → hex. */
export function hexForName(list: ColorName[], name: string): string | null {
  const q = compact(name);
  return list.find((e) => compact(e.name) === q)?.hex ?? null;
}

// ---------- the list (lazy chunk) ----------

let cached: ColorName[] | null = null;
let loading: Promise<ColorName[]> | null = null;

/** The colour-name list, loaded once (its own chunk). */
export function loadColorNames(): Promise<ColorName[]> {
  if (cached) return Promise.resolve(cached);
  loading ??= import("./names.data").then((m) => {
    cached = parseColorList({ text: m.CSS_COLORS, css: true }, { text: m.DESIGN_COLORS });
    return cached;
  }).catch((e) => {
    loading = null; // a failed chunk load (offline) retries next time
    throw e;
  });
  return loading;
}

/** Already-loaded list, or null (no load is started). */
export function colorNamesNow(): ColorName[] | null {
  return cached;
}
