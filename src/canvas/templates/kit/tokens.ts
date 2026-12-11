// Template design tokens: curated palettes and font pairings
// (tasks/plan-2026-11-05-templates.md). Every font here is in the catalog
// (src/canvas/fontCatalog.ts) or bundled. Contrast is enforced by
// bench/check-templates.ts, not by trust.

export interface Palette {
  id: string;
  /** page background */
  bg: string;
  /** cards / panels on the background */
  surface: string;
  /** main text */
  ink: string;
  /** secondary text */
  muted: string;
  /** brand / emphasis colour */
  accent: string;
  /** second accent (badges, shapes) */
  accent2: string;
  /** text drawn ON the accent colour */
  onAccent: string;
  dark: boolean;
}

const P = (
  id: string, bg: string, surface: string, ink: string, muted: string,
  accent: string, accent2: string, onAccent: string, dark = false,
): Palette => ({ id, bg, surface, ink, muted, accent, accent2, onAccent, dark });

export const PALETTES = {
  cream: P("cream", "#f6efe6", "#fffaf3", "#2b211c", "#6f6157", "#b8442c", "#e9b44c", "#ffffff"),
  sage: P("sage", "#eef1ea", "#ffffff", "#1f2d24", "#56645a", "#3f6b4f", "#c9a96e", "#ffffff"),
  midnight: P("midnight", "#0f1424", "#1a2138", "#f4efe3", "#a3a9bd", "#d4af6a", "#8b97e0", "#10131f", true),
  blush: P("blush", "#f9e8e4", "#fffaf8", "#3a1f2b", "#7d5865", "#a63d61", "#f2b5a7", "#ffffff"),
  electric: P("electric", "#0b0b0f", "#18181f", "#ffffff", "#a2a2b0", "#c6ff3d", "#8f7bff", "#0b0b0f", true),
  ocean: P("ocean", "#e8f1f5", "#ffffff", "#0e2a3a", "#4f6a7a", "#1a6390", "#f2a541", "#ffffff"),
  sunset: P("sunset", "#fff4e8", "#ffffff", "#241a33", "#665a77", "#e5482a", "#ffb627", "#ffffff"),
  mono: P("mono", "#f4f4f2", "#ffffff", "#111111", "#5f5f5f", "#111111", "#d9d9d4", "#ffffff"),
  lavender: P("lavender", "#efeaff", "#ffffff", "#241b4b", "#625a88", "#5b3df5", "#ff9ec7", "#ffffff"),
  coral: P("coral", "#fdf1ec", "#ffffff", "#12343b", "#566c71", "#e4533c", "#2a9d8f", "#ffffff"),
  noir: P("noir", "#111111", "#1d1d1d", "#f5f2ec", "#a59f95", "#e63946", "#f5f2ec", "#ffffff", true),
  olive: P("olive", "#f3efe2", "#fffdf6", "#2f3320", "#666950", "#5d6b2f", "#d98e48", "#ffffff"),
  bubblegum: P("bubblegum", "#ffe3ef", "#ffffff", "#2d1530", "#744f73", "#d6246e", "#ffd23f", "#ffffff"),
  teal: P("teal", "#0f2e2f", "#173f40", "#f1ece2", "#a6b8b3", "#f2b880", "#67c5b3", "#0f2e2f", true),
  sky: P("sky", "#eaf4ff", "#ffffff", "#10243e", "#53647b", "#2459c4", "#ffd166", "#ffffff"),
  espresso: P("espresso", "#2a1d17", "#3a2a22", "#f6eadb", "#c2ab95", "#d9a066", "#8fb59a", "#2a1d17", true),
  mint: P("mint", "#e9f8f1", "#ffffff", "#12352a", "#506d61", "#0f7f57", "#ffcf5c", "#ffffff"),
  royal: P("royal", "#16123a", "#221d52", "#f6f3ff", "#aca6d6", "#ffcc4d", "#ff6b9a", "#16123a", true),
  sand: P("sand", "#ece4d6", "#f7f2e9", "#1d1d1b", "#625c52", "#1d1d1b", "#a84f2a", "#f7f2e9"),
  tangerine: P("tangerine", "#fff7ee", "#ffffff", "#2a1b0e", "#6e5945", "#c75a00", "#1e3a5f", "#ffffff"),
  rose: P("rose", "#fbf4f1", "#ffffff", "#3b2a2a", "#7d6563", "#9c5662", "#d8b48a", "#ffffff"),
  forest: P("forest", "#10201a", "#1a3027", "#eef3e8", "#9fb3a6", "#b8e05a", "#f2c14e", "#10201a", true),
  berry: P("berry", "#3b0d2e", "#521640", "#fff1f6", "#d6a7bf", "#ff7aa8", "#ffd36e", "#3b0d2e", true),
  steel: P("steel", "#f1f4f8", "#ffffff", "#172133", "#5b6b80", "#2f4a94", "#e76f51", "#ffffff"),
} as const satisfies Record<string, Palette>;

export type PaletteId = keyof typeof PALETTES;

export interface FontPair {
  id: string;
  display: string;
  displayWeight: number;
  body: string;
  bodyWeight: number;
  /** body at label/button weight */
  strongWeight: number;
  /** uppercase eyebrow tracking (em) that suits the body face */
  tracking: number;
}

const F = (id: string, display: string, displayWeight: number, body: string, bodyWeight = 400, strongWeight = 600, tracking = 0.14): FontPair =>
  ({ id, display, displayWeight, body, bodyWeight, strongWeight, tracking });

export const PAIRS = {
  editorial: F("editorial", "Fraunces", 600, "Inter"),
  classic: F("classic", "DM Serif Display", 400, "DM Sans"),
  modern: F("modern", "Instrument Serif", 400, "Manrope", 400, 700),
  grotesk: F("grotesk", "Syne", 700, "Inter"),
  impact: F("impact", "Anton", 400, "Work Sans", 400, 600, 0.16),
  heavy: F("heavy", "Archivo Black", 400, "Archivo", 400, 700),
  luxe: F("luxe", "Cormorant Garamond", 600, "Montserrat", 400, 600, 0.28),
  friendly: F("friendly", "Bricolage Grotesque", 700, "Outfit"),
  tech: F("tech", "Unbounded", 700, "Sora"),
  fashion: F("fashion", "Bodoni Moda", 600, "Raleway", 400, 600, 0.24),
  vintage: F("vintage", "Abril Fatface", 400, "Lora", 400, 600, 0.12),
  clean: F("clean", "Plus Jakarta Sans", 800, "Plus Jakarta Sans", 400, 700),
  condensed: F("condensed", "Bebas Neue", 400, "Inter", 400, 600, 0.16),
  elegant: F("elegant", "Playfair Display", 700, "Josefin Sans", 400, 600, 0.22),
  royal: F("royal", "Cinzel", 600, "Raleway", 400, 600, 0.24),
  rounded: F("rounded", "Rubik", 700, "Rubik", 400, 600, 0.1),
} as const satisfies Record<string, FontPair>;

export type PairId = keyof typeof PAIRS;

/** Hand-lettered accents (one short word or phrase, never body copy). */
export const SCRIPTS = ["Caveat", "Dancing Script", "Pacifico"] as const;
