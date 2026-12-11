// ============================================================================
// tokens.ts — named design tokens for the compose op (plan-jimoo-2, Pillar A).
// The model picks NAMES; it never invents hex pairs or font combos, so every
// composition starts from a contrast-checked palette and a proven pairing.
// Role contract (checked by bench/check-compose.ts): ink on ground and
// accentInk on accent are >= 4.5:1; muted on ground >= 3:1.
// ============================================================================

export interface Palette {
  ground: string; // page background
  surface: string; // panels/cards on the ground
  ink: string; // main text on ground/surface
  muted: string; // secondary text on ground
  accent: string; // the one loud colour
  accentInk: string; // text placed on accent
  /** second harmony colour (analogous / split-complementary / duotone):
   *  decoration and tiles only, never text — so it carries no contrast duty */
  accent2?: string;
  mood: string; // one-line hint for the model
}

/** The harmony colour, or a neutral stand-in for palettes without one. */
export function accent2Of(p: Palette): string {
  return p.accent2 ?? p.muted;
}

export const PALETTES: Record<string, Palette> = {
  "ink-paper": { ground: "#f7f4ee", surface: "#ffffff", ink: "#16161a", muted: "#5b5b63", accent: "#e4572e", accentInk: "#16161a", mood: "editorial, warm neutral, one red-orange pop" },
  "midnight-gold": { ground: "#0f1424", surface: "#1a2238", ink: "#f5f1e6", muted: "#a9b0c4", accent: "#e8b64c", accentInk: "#0f1424", mood: "premium, night event, luxury" },
  "forest-cream": { ground: "#f3efe4", surface: "#ffffff", ink: "#1e3b2f", muted: "#55695d", accent: "#2f6b4f", accentInk: "#ffffff", mood: "natural, calm, wellness, garden" },
  "ocean-sand": { ground: "#f4efe6", surface: "#ffffff", ink: "#0e2f44", muted: "#4f6577", accent: "#0f7c9c", accentInk: "#ffffff", mood: "coastal, travel, fresh, trustworthy" },
  "electric-night": { ground: "#0b0b12", surface: "#17172a", ink: "#ffffff", muted: "#a6a6c2", accent: "#7758f5", accentInk: "#ffffff", mood: "tech, music, nightlife, bold" },
  "citrus-pop": { ground: "#fff8e7", surface: "#ffffff", ink: "#1b1b1b", muted: "#5e5a50", accent: "#ff7a1a", accentInk: "#1b1b1b", mood: "playful, food, summer, sale" },
  "berry-blush": { ground: "#fbf0f2", surface: "#ffffff", ink: "#3a1028", muted: "#7a4f62", accent: "#c2185b", accentInk: "#ffffff", mood: "beauty, bakery, feminine, warm" },
  "slate-mint": { ground: "#eef3f1", surface: "#ffffff", ink: "#1f2a30", muted: "#55656c", accent: "#108364", accentInk: "#ffffff", mood: "clean, health, dental, clinic" },
  "charcoal-lime": { ground: "#1d1f21", surface: "#2a2d30", ink: "#f2f2f2", muted: "#a3a8ad", accent: "#c6f432", accentInk: "#1d1f21", mood: "sport, gym, energy, streetwear" },
  "navy-coral": { ground: "#ffffff", surface: "#f2f4f8", ink: "#14213d", muted: "#4f5b75", accent: "#bf4f41", accentInk: "#ffffff", mood: "corporate-friendly, services, hiring" },
  "terracotta-sand": { ground: "#f6ede3", surface: "#fffaf4", ink: "#3b2418", muted: "#7a5c4b", accent: "#bc542c", accentInk: "#ffffff", mood: "craft, pizza, earthy, artisan" },
  "mono-red": { ground: "#ffffff", surface: "#f1f1f1", ink: "#111111", muted: "#555555", accent: "#d7263d", accentInk: "#ffffff", mood: "stark, swiss, urgent, sale" },
  "cream-black": { ground: "#f2ebdd", surface: "#fbf7ef", ink: "#111111", muted: "#5d574c", accent: "#111111", accentInk: "#f2ebdd", mood: "minimal, gallery, luxury restraint" },
  "sky-sun": { ground: "#eaf4ff", surface: "#ffffff", ink: "#0b2545", muted: "#4a6280", accent: "#ffb703", accentInk: "#0b2545", mood: "kids, education, friendly, bright" },
  "plum-peach": { ground: "#2a1736", surface: "#3a2149", ink: "#fff1e8", muted: "#d2b8c9", accent: "#ffb38a", accentInk: "#2a1736", mood: "jazz, evening, creative, romantic" },
  "olive-bone": { ground: "#ecebe2", surface: "#f8f7f1", ink: "#2b2d1f", muted: "#626552", accent: "#6b7d2a", accentInk: "#ffffff", mood: "outdoors, coffee, organic, books" },
  "steel-blue": { ground: "#f5f7fa", surface: "#ffffff", ink: "#102a43", muted: "#486581", accent: "#1f6feb", accentInk: "#ffffff", mood: "trust, law, finance, plumbing, tech" },
  "rose-noir": { ground: "#141014", surface: "#221a22", ink: "#f8eef2", muted: "#bfa9b4", accent: "#ff4d8d", accentInk: "#141014", mood: "fashion, nightlife, beauty, dramatic" },
  // ---- 2026 set (tasks/plan-design-2026.md): each names its colour harmony
  "cloud-dancer": { ground: "#f0eee9", surface: "#faf9f6", ink: "#23211f", muted: "#625e57", accent: "#3d5a80", accentInk: "#ffffff", accent2: "#c9b79c", mood: "calm soft-white restraint, wellness, premium minimal (complementary)" },
  "mocha-cream": { ground: "#efe6dc", surface: "#f8f2ea", ink: "#2d1e17", muted: "#6b5446", accent: "#7a4a35", accentInk: "#ffffff", accent2: "#c9a27e", mood: "cocoa earthy warmth, cafe, chocolate, interiors (analogous)" },
  "matcha-sage": { ground: "#eef1e6", surface: "#f8faf3", ink: "#1f2a1c", muted: "#566152", accent: "#4f7332", accentInk: "#ffffff", accent2: "#d9c26a", mood: "sage green, tea, plant-based, sustainable (analogous)" },
  "brutal-yellow": { ground: "#ffe14d", surface: "#ffffff", ink: "#111111", muted: "#4a4225", accent: "#111111", accentInk: "#ffe14d", accent2: "#ff5c39", mood: "neo-brutalist loud yellow + black, zine, streetwear, indie launch" },
  "dopamine": { ground: "#fff3fa", surface: "#ffffff", ink: "#1a1033", muted: "#5b4a6e", accent: "#e0007a", accentInk: "#ffffff", accent2: "#ffb000", mood: "dopamine brights, party, kids, pop sale (split-complementary)" },
  "aurora": { ground: "#0b0f24", surface: "#151b38", ink: "#f2f4ff", muted: "#a7aed0", accent: "#5ef0c2", accentInk: "#0b0f24", accent2: "#8b6cff", mood: "aurora glow on deep night, AI, SaaS, app launch, crypto (analogous cool)" },
  "chrome-ice": { ground: "#e8edf2", surface: "#f7f9fb", ink: "#0b1b2b", muted: "#4e5d6c", accent: "#2350c8", accentInk: "#ffffff", accent2: "#9fb3c8", mood: "retro-futurist chrome and ice, Y2K, tech hardware (monochromatic)" },
  "risograph": { ground: "#f4efe3", surface: "#fbf8f1", ink: "#1d2a6b", muted: "#55608f", accent: "#ff4f72", accentInk: "#10173d", accent2: "#1d2a6b", mood: "two-ink riso print, zine, workshop, indie music (duotone)" },
};

export interface TypePair {
  display: string;
  displayWeight: number;
  body: string;
  bodyWeight: number;
  /** uppercase the display text (condensed faces read best in caps) */
  caps: boolean;
  /** relative width of the display face (wider faces fit fewer chars) */
  width: number;
  mood: string;
}

export const TYPE_PAIRS: Record<string, TypePair> = {
  "grotesk": { display: "Space Grotesk", displayWeight: 700, body: "Inter", bodyWeight: 400, caps: false, width: 1, mood: "modern, tech, clean" },
  "condensed": { display: "Bebas Neue", displayWeight: 400, body: "Inter", bodyWeight: 500, caps: true, width: 0.62, mood: "loud poster, events, sport, sale" },
  "editorial": { display: "Playfair Display", displayWeight: 700, body: "Inter", bodyWeight: 400, caps: false, width: 1.02, mood: "elegant, gallery, luxury, food" },
  "classic": { display: "Merriweather", displayWeight: 900, body: "Inter", bodyWeight: 400, caps: false, width: 1.08, mood: "trustworthy, books, law, education" },
  "impact": { display: "Oswald", displayWeight: 700, body: "Inter", bodyWeight: 400, caps: true, width: 0.78, mood: "strong, gym, trades, headlines" },
  "swiss": { display: "Inter", displayWeight: 900, body: "Inter", bodyWeight: 400, caps: false, width: 1.05, mood: "neutral, corporate, hiring, product" },
  "friendly": { display: "Lobster", displayWeight: 400, body: "Inter", bodyWeight: 500, caps: false, width: 0.95, mood: "bakery, cafe, retro, playful (titles only)" },
  "mono": { display: "JetBrains Mono", displayWeight: 700, body: "Inter", bodyWeight: 400, caps: false, width: 1.15, mood: "developer, coding, tech workshop" },
  // ---- 2026 set: serif revival, retro-futurism, contrast pairing
  "serif-grotesk": { display: "Playfair Display", displayWeight: 900, body: "Space Grotesk", bodyWeight: 500, caps: false, width: 1.04, mood: "expressive serif revival over a grotesk, magazine, culture, fashion" },
  "retro-tech": { display: "Space Grotesk", displayWeight: 700, body: "JetBrains Mono", bodyWeight: 500, caps: false, width: 1, mood: "retro-futurist, AI, hardware, product launch" },
  "contrast": { display: "Bebas Neue", displayWeight: 400, body: "Merriweather", bodyWeight: 400, caps: true, width: 0.62, mood: "condensed display over a reading serif, film, festival, editorial poster" },
};

// ---------- brand kit (src/brand/kit.ts) ----------
// The active kit registers its palette here under the reserved name "brand".
// A runtime registry — NOT an entry in the PALETTES literal above — so the
// server prompt-name test (which parses that literal) never sees it, and a
// deleted kit degrades to the default palette instead of a broken lookup.
export const BRAND_PALETTE = "brand";
let brandPalette: Palette | null = null;

/** Set/clear the live brand palette (called by the brand store only). */
export function setBrandPalette(p: Palette | null) {
  brandPalette = p;
}

// A composed design stores its brand palette BY VALUE in the recipe
// ("brand~ground-surface-ink-muted-accent-accentInk", hex without #), so it
// survives a kit switch/removal and never leaks into another document.
const BRAND_VALUE = /^brand~([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})$/i;
function decodePalette(name: string): Palette | null {
  const m = BRAND_VALUE.exec(name);
  if (!m) return null;
  const [ground, surface, ink, muted, accent, accentInk] = m.slice(1).map((h) => `#${h.toLowerCase()}`);
  return { ground, surface, ink, muted, accent, accentInk, mood: "brand kit" };
}
/** Recipe key for a palette name: the live brand palette becomes its value. */
export function encodePalette(name: string): string {
  if (name !== BRAND_PALETTE || !brandPalette) return name;
  const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c.slice(1).toLowerCase() : null);
  const parts = [brandPalette.ground, brandPalette.surface, brandPalette.ink, brandPalette.muted, brandPalette.accent, brandPalette.accentInk].map(hex);
  return parts.every(Boolean) ? `brand~${parts.join("-")}` : name;
}

/** True when `name` resolves to a real palette right now (stock, live brand,
 *  or a brand palette stored by value). */
export function isPaletteName(name: unknown): name is string {
  return typeof name === "string" && (!!PALETTES[name] || (name === BRAND_PALETTE && !!brandPalette) || BRAND_VALUE.test(name));
}

/** Sensible defaults when the model omits or misspells a name. */
export function pickPalette(name: unknown): Palette {
  if (name === BRAND_PALETTE && brandPalette) return brandPalette;
  if (typeof name === "string") {
    const stored = decodePalette(name);
    if (stored) return stored;
  }
  return (typeof name === "string" && PALETTES[name]) || PALETTES["ink-paper"];
}
export function pickType(name: unknown): TypePair {
  return (typeof name === "string" && TYPE_PAIRS[name]) || TYPE_PAIRS["grotesk"];
}

/** Compact catalogue for the prompt: "name (mood)" lists. */
export function tokenCatalogue(): string {
  const p = Object.entries(PALETTES).map(([k, v]) => `${k} (${v.mood})`).join("; ");
  const t = Object.entries(TYPE_PAIRS).map(([k, v]) => `${k} (${v.mood})`).join("; ");
  return `palettes: ${p}\ntype: ${t}`;
}
