// ============================================================================
// blueprint/schema.ts — the Design Blueprint (Creative Engine v2, PDF §03).
//
// The AI creative director writes THIS, not code: semantic intent with exact
// copy, no coordinates. The native engine turns it into layouts. Versioned so
// stored designs say which contract they were made under.
// ============================================================================

export const BLUEPRINT_VERSION = 1 as const;

export const MOODS = ["bold", "calm", "elegant", "playful", "energetic", "minimal", "warm", "techy", "luxury", "natural", "retro", "dramatic", "friendly", "professional"] as const;
export type Mood = (typeof MOODS)[number];

export const ENERGIES = ["low", "medium", "high"] as const;
export type Energy = (typeof ENERGIES)[number];

export const DENSITIES = ["airy", "balanced", "dense"] as const;
export type Density = (typeof DENSITIES)[number];

export const DOMINANTS = ["type", "image", "balanced"] as const;
export type Dominant = (typeof DOMINANTS)[number];

/** the six composition families (PDF §04) */
export const FAMILIES = ["asymmetric", "editorial", "overlap", "typeled", "diagonal", "modular", "collage"] as const;
export type FamilyId = (typeof FAMILIES)[number];

export const HEADLINE_TREATMENTS = ["heavy-condensed", "elegant-serif", "geometric-bold", "friendly-rounded", "classic-serif", "tech-wide"] as const;
export type HeadlineTreatment = (typeof HEADLINE_TREATMENTS)[number];

export const EXPRESSIONS = ["oversized", "standard", "quiet"] as const;
export type Expression = (typeof EXPRESSIONS)[number];

export const IMAGE_ROLES = ["hero", "supporting", "none"] as const;
export type ImageRole = (typeof IMAGE_ROLES)[number];

export const ASYMMETRY = ["none", "subtle", "strong"] as const;
export type Asymmetry = (typeof ASYMMETRY)[number];

export const BACKGROUNDS = ["light", "dark", "color"] as const;
export type Background = (typeof BACKGROUNDS)[number];

export const MOTIFS = ["dots", "rings", "stripes", "wave", "blob", "sticker", "rule", "glow"] as const;
export type Motif = (typeof MOTIFS)[number];

export const FORMATS = ["flyer", "poster", "social", "banner"] as const;
export type Format = (typeof FORMATS)[number];

/** content roles, in default reading order */
export const ROLES = ["brand", "eyebrow", "headline", "subhead", "body", "items", "offer", "details", "cta", "contact"] as const;
export type Role = (typeof ROLES)[number];

export interface BlueprintContent {
  /** business / event / product name, when there is one */
  brand?: string;
  /** small kicker above the headline ("Grand opening", "Live music") */
  eyebrow?: string;
  /** the one line people must read — the brief's exact words when it quotes one */
  headline: string;
  subhead?: string;
  body?: string;
  /** a short list: services, classes, menu items, speakers (≤ 6) */
  items?: string[];
  /** the deal: "15% off your first clean", "$15 entry" */
  offer?: string;
  /** when / where facts: dates, times, venue (≤ 4) */
  details?: string[];
  /** call to action: "Book now", "Tickets at noisefest.live" */
  cta?: string;
  /** phone, url, email, address (≤ 3) */
  contact?: string[];
}

export interface Blueprint {
  version: typeof BLUEPRINT_VERSION;
  format: Format;
  /** the communication intent in one sentence */
  message: string;
  content: BlueprintContent;
  direction: { mood: Mood[]; energy: Energy; density: Density; dominant: Dominant };
  composition: { families: FamilyId[]; asymmetry: Asymmetry; imageRole: ImageRole };
  typography: { headline: HeadlineTreatment; expression: Expression };
  colors: { background: Background; /** brand colour, "#rrggbb", when the brief names one */ primary?: string };
  /** words for the photo search ("latte coffee cup"), empty when imageRole = none */
  imagery: { subject: string };
  motifs: Motif[];
  /** roles the user locked (edits keep them as they are) */
  locks?: Role[];
}

/** The compact schema the director model sees (not the kit API). */
export const BLUEPRINT_SCHEMA_TEXT = `{
  "message": "one sentence: what this design must communicate",
  "content": {                       // EXACT copy from the brief. Never invent prices, dates, phones, URLs or names.
    "brand": "string?", "eyebrow": "short kicker?", "headline": "REQUIRED - the brief's quoted line if it has one",
    "subhead": "string?", "body": "one short sentence?", "items": ["≤6 short list items?"],
    "offer": "the deal/price?", "details": ["≤4 date/time/venue facts?"], "cta": "action line?", "contact": ["≤3 phone/url/email/address?"]
  },
  "direction": { "mood": [${MOODS.map((m) => `"${m}"`).join("|")}] (1-3), "energy": "low|medium|high", "density": "airy|balanced|dense", "dominant": "type|image|balanced" },
  "composition": { "families": [1-3 of ${FAMILIES.map((f) => `"${f}"`).join("|")}], "asymmetry": "none|subtle|strong", "imageRole": "hero|supporting|none" },
  "typography": { "headline": ${HEADLINE_TREATMENTS.map((t) => `"${t}"`).join("|")}, "expression": "oversized|standard|quiet" },
  "colors": { "background": "light|dark|color", "primary": "#rrggbb only if the brief names a colour?" },
  "imagery": { "subject": "2-4 words for a stock photo search, or empty" },
  "motifs": [0-2 of ${MOTIFS.map((m) => `"${m}"`).join("|")}]
}`;
