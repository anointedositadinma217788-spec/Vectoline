// knowledge/colors.ts — colour roles (PDF §08): which curated palettes suit a
// mood and background, and a brand-colour palette when the brief names one.
import { PALETTES, type Palette, type PaletteId } from "../../../canvas/templates/kit/index";
import type { Background, Mood } from "../blueprint/schema";

export const COLORS_VERSION = 1;

export const PALETTES_FOR_MOOD: Record<Mood, PaletteId[]> = {
  bold: ["noir", "electric", "sunset", "tangerine", "royal"],
  energetic: ["electric", "sunset", "tangerine", "noir", "berry"],
  dramatic: ["noir", "midnight", "royal", "berry"],
  elegant: ["midnight", "rose", "sand", "cream", "espresso"],
  luxury: ["midnight", "espresso", "noir", "sand"],
  calm: ["sage", "ocean", "mint", "sky", "cream"],
  natural: ["sage", "olive", "forest", "mint", "teal"],
  warm: ["cream", "espresso", "tangerine", "coral", "sand"],
  friendly: ["sky", "coral", "mint", "sunset", "lavender"],
  playful: ["bubblegum", "lavender", "sunset", "coral"],
  minimal: ["mono", "sand", "steel", "noir"],
  professional: ["steel", "sky", "ocean", "mono", "teal"],
  techy: ["electric", "midnight", "royal", "steel"],
  retro: ["cream", "olive", "tangerine", "coral", "espresso"],
};

export function palettesFor(moods: Mood[], background: Background): PaletteId[] {
  const seen = new Map<PaletteId, number>();
  moods.forEach((m, i) => (PALETTES_FOR_MOOD[m] ?? []).forEach((id, j) => seen.set(id, (seen.get(id) ?? 0) + (3 - i) * (5 - j))));
  let ids = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const wantDark = background === "dark";
  const fit = ids.filter((id) => PALETTES[id].dark === wantDark);
  if (fit.length >= 2) ids = [...fit, ...ids.filter((id) => !fit.includes(id))];
  if (!ids.length) ids = wantDark ? ["midnight", "noir"] : ["cream", "sand"];
  return ids;
}

// ---------- colour maths ----------
const hex2rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
export function luminance(hex: string): number {
  const [r, g, b] = hex2rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const mix = (a: string, b: string, t: number) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };

/** A palette built around a brand colour (the brief named one). */
export function brandPalette(primary: string, dark: boolean): Palette {
  const bg = dark ? mix(primary, "#0b0b10", 0.86) : mix(primary, "#ffffff", 0.92);
  const ink = dark ? "#f6f4ef" : mix(primary, "#111114", 0.82);
  let accent = primary;
  // the accent must read on the page (headline accents, buttons)
  for (let t = 0.1; contrast(accent, bg) < 3 && t <= 0.7; t += 0.1) accent = mix(primary, dark ? "#ffffff" : "#000000", t);
  const onAccent = contrast("#ffffff", accent) >= contrast("#111111", accent) ? "#ffffff" : "#111111";
  return {
    id: "brand", bg, surface: dark ? mix(bg, "#ffffff", 0.07) : "#ffffff", ink,
    muted: mix(ink, bg, 0.38), accent, accent2: mix(primary, dark ? "#ffd166" : "#ffb627", 0.6), onAccent, dark,
  };
}
