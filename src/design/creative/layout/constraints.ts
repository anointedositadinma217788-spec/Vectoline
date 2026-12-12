// ============================================================================
// layout/constraints.ts — blueprint content → typed blocks for a column, with
// the hard limits that keep them legal (minimum sizes, required facts never
// optional) and the type scale from knowledge/typography.ts.
// ============================================================================
import type { FontPair, IconName } from "../../../canvas/templates/kit/index";
import type { Blueprint, Role } from "../blueprint/schema";
import { CAPS_DISPLAY, HEADLINE_SCALE, SCRIPT_FACE } from "../knowledge/typography";
import { contrast } from "../knowledge/colors";
import type { Block } from "./measure";

/** the colours text uses on one surface of the layout */
export interface Ink {
  /** what the column sits on (contrast checks for accents) */
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  onAccent: string;
}

export interface BlockOpts {
  pair: FontPair;
  ink: Ink;
  /** page metrics */
  W: number;
  H: number;
  /** headline size multiplier (genome) */
  scale: number;
  caps: boolean;
  /** colour one headline word in the accent */
  accentWord: boolean;
  /** offer treatment: in the column as a pill / accent text, or drawn elsewhere (badge) */
  offer: "pill" | "text" | "none";
  /** roles to leave out (a family draws them itself) */
  skip?: Role[];
  /** the column is narrow (split layouts): smaller headline base */
  narrow?: boolean;
  /** extra headline emphasis for type-led layouts */
  boost?: number;
  /** headline may take at most this share of the column */
  headFrac?: number;
  rule?: boolean;
  /** headline treatment (genome) */
  headStyle?: "single" | "stack" | "script";
  /** offer as a hero number when it starts with one ("15% off…", "$15 entry") */
  heroOffer?: boolean;
}

/** kicker + punch for a stacked headline: at the first punctuation break, else before the last word(s) */
export function splitHeadline(h: string): [string, string] | null {
  const words = (x: string) => x.trim().split(/\s+/).filter(Boolean);
  // a kicker is a short lead-in; a long one reads as a sentence in script
  const ok = (k: string, p: string) => words(k).length <= 5 && words(p).length <= 3 && !CONNECTOR.test(k) && !/^(?:[&+]|(?:for|of|at|to|in|on|by|from|with|the|a|an|your|our)\s)/i.test(p) && !WEAK_PUNCH.test(p);
  const m = h.match(/^(.{3,}?[,.:;—–!?])\s+(.{2,})$/);
  if (m) return ok(m[1], m[2]) ? [m[1].trim(), m[2].trim()] : null;
  const w = words(h);
  if (w.length < 3) return null;
  const short = w[w.length - 1].replace(/[^\p{L}\p{N}]/gu, "").length <= 3;
  for (const n of w.length >= 4 && short ? [2, 1] : [1, 2]) {
    const k = w.slice(0, -n).join(" "), p = w.slice(-n).join(" ");
    if (ok(k, p)) return [k, p];
  }
  return null;
}
/** the punch is the hero word: it must not end on filler ("…today only", "…right now") */
const WEAK_PUNCH = /(?:^|\s)(?:only|now|here|today|again|too|more|yet|ever|all|this|that|it|you|me|us|them|there|soon|away|up|out|off|in|on)[.!?]*$/i;
const CONNECTOR = /(?:^|\s)(?:&|\+|and|at|of|the|a|an|to|for|with|in|on|by|from|your|our|my|too|so|is|are|be|all|no|not|just)$/i;

/** "15% off your first clean" → ["15%", "off your first clean"] */
export function splitOffer(s: string): [string, string] | null {
  const m = s.match(/^([$€£]\s?\d[\d,.]*|\d[\d,.]*\s?%)\s+(.{2,})$/i);
  return m ? [m[1], m[2]] : null;
}

/** type unit: 1 % of a page-size measure that behaves for tall, square and wide pages */
export const typeUnit = (W: number, H: number) => Math.min(Math.min(W, H) * 1.25, Math.sqrt(W * H)) / 100;

const DATE_RE = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs)?(?:day)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|today|tonight|daily|weekends?)\b/i;
const TIME_RE = /\d\s?(?:am|pm)\b|\d:\d\d|24\/7/i;
const iconForDetail = (s: string): IconName | null => (TIME_RE.test(s) && !DATE_RE.test(s) ? "clock" : DATE_RE.test(s) ? "calendar" : /\b(?:st|street|ave|avenue|road|square|park|gallery|room|hall|lane|plaza)\b/i.test(s) ? "pin" : null);
const iconForContact = (s: string): IconName | null => (/@/.test(s) ? "mail" : /\d{3}.?\d{4}/.test(s) ? "phone" : /\.[a-z]{2,}/i.test(s) ? "globe" : null);

export function blocksFor(bp: Blueprint, o: BlockOpts): Block[] {
  const T = typeUnit(o.W, o.H) * 100;
  const S = Math.min(o.W, o.H);
  const minText = Math.max(10, S * 0.024, T * 0.022);
  const dense = bp.direction.density === "dense" ? 0.92 : bp.direction.density === "airy" ? 1.06 : 1;
  const { pair, ink } = o;
  const c = bp.content;
  const skip = new Set(o.skip ?? []);
  const out: Block[] = [];
  const body = (role: Role, text: string, frac: number, extra: Partial<Block> = {}): Block => ({
    role, kind: "text", text, size: Math.round(T * frac * dense), min: minText, font: pair.body, weight: pair.bodyWeight,
    color: ink.muted, gap: T * 0.022, group: "foot", ...extra,
  });

  const capsFace = CAPS_DISPLAY.has(pair.display);
  const [lo, hi] = HEADLINE_SCALE[bp.typography.expression];
  const headSize = Math.round(T * ((lo + hi) / 2) * o.scale * (o.boost ?? 1) * (o.narrow ? 0.82 : 1));
  const words = c.headline.split(/\s+/);
  const accentWord = o.accentWord && words.length >= 2 && contrast(ink.accent, ink.bg) >= 3
    ? [...words].reverse().find((w) => w.replace(/[^\p{L}\p{N}]/gu, "").length >= 3)?.replace(/[.,!?;:]+$/, "")
    : undefined;

  if (c.brand && !skip.has("brand") && c.brand.toLowerCase() !== c.headline.toLowerCase()) {
    out.push(body("brand", c.brand, 0.03, { weight: pair.strongWeight, color: ink.accent, upper: true, tracking: pair.tracking, group: "head", gap: 0, min: minText }));
  }
  if (c.eyebrow && !skip.has("eyebrow")) out.push(body("eyebrow", c.eyebrow, 0.027, { weight: pair.strongWeight, color: ink.muted, upper: true, tracking: pair.tracking, group: "head", optional: true }));
  if (o.rule && !skip.has("headline")) out.push({ role: "rule", kind: "rule", text: "", size: Math.max(2, T * 0.006), min: 2, font: pair.body, weight: 400, color: ink.accent, bg: ink.accent, gap: T * 0.025, group: "head" });
  const split = o.headStyle && o.headStyle !== "single" ? splitHeadline(c.headline) : null;
  if (!skip.has("headline") && split) {
    // two scales in one headline: a small kicker over a huge punch line (the punch keeps the name "headline")
    const script = o.headStyle === "script";
    const kColor = script && contrast(ink.accent, ink.bg) >= 3 ? ink.accent : ink.ink;
    out.push({
      role: "kicker", kind: "text", text: split[0], size: Math.round(headSize * (script ? 0.52 : 0.42)), min: minText * 1.3,
      font: script ? SCRIPT_FACE.family : pair.display, weight: script ? SCRIPT_FACE.weight : pair.displayWeight, color: kColor,
      upper: !script && (o.caps || capsFace), balance: true, gap: T * 0.02, group: "head", maxFrac: 0.22,
    });
    out.push({
      role: "headline", kind: "text", text: split[1], size: Math.round(headSize * 1.22), min: Math.max(minText * 1.6, T * 0.05), font: pair.display, weight: pair.displayWeight,
      color: script ? ink.ink : ink.accent && contrast(ink.accent, ink.bg) >= 3 && o.accentWord ? ink.accent : ink.ink,
      upper: o.caps || capsFace, balance: true, oneLine: true, gap: script ? -T * 0.004 : T * 0.008, group: "head", maxFrac: o.headFrac ?? 0.5,
      ...(capsFace || o.caps ? { tracking: 0.01 } : {}),
    });
  } else if (!skip.has("headline")) {
    out.push({
      role: "headline", kind: "text", text: c.headline, size: headSize, min: Math.max(minText * 1.6, T * 0.05), font: pair.display, weight: pair.displayWeight,
      color: ink.ink, upper: o.caps || capsFace, balance: true, gap: T * 0.025, group: "head", maxFrac: o.headFrac ?? 0.5,
      ...(capsFace || o.caps ? { tracking: 0.01 } : {}),
      ...(accentWord ? { accent: { word: o.caps || capsFace ? accentWord.toUpperCase() : accentWord, color: ink.accent } } : {}),
    });
  }
  if (c.subhead && !skip.has("subhead")) out.push(body("subhead", c.subhead, 0.044, { color: ink.ink, weight: pair.bodyWeight, group: "head", gap: T * 0.024, min: minText * 1.1 }));
  if (c.body && !skip.has("body")) out.push(body("body", c.body, 0.031, { group: "head", optional: true }));
  if (c.items?.length && !skip.has("items")) {
    out.push({ ...body("items", "", 0.032, { color: ink.ink, gap: T * 0.035 }), kind: "list", items: c.items, icons: c.items.map(() => "check" as IconName), bg: ink.accent });
  }
  const hero = o.heroOffer && o.offer !== "none" && c.offer ? splitOffer(c.offer) : null;
  if (hero && !skip.has("offer")) {
    out.push(body("offer", hero[0], 0.12, { font: pair.display, weight: pair.displayWeight, color: ink.accent, gap: T * 0.06, min: minText * 2.2 })); // "$" and "%" glyphs rise past the line box: extra air
    out.push(body("offer", hero[1], 0.034, { color: ink.ink, weight: pair.strongWeight, upper: true, tracking: pair.tracking * 0.6, gap: T * 0.006 }));
  } else if (c.offer && !skip.has("offer") && o.offer !== "none") {
    out.push(o.offer === "pill"
      ? { ...body("offer", c.offer, 0.034, { weight: pair.strongWeight, color: ink.onAccent, bg: ink.accent, gap: T * 0.035 }), kind: "pill" }
      : body("offer", c.offer, 0.05, { font: pair.display, weight: pair.displayWeight, color: ink.accent, gap: T * 0.03, min: minText * 1.2 }));
  }
  if (c.details?.length && !skip.has("details")) {
    out.push({ ...body("details", "", 0.031, { color: ink.ink, weight: pair.strongWeight, gap: T * 0.03 }), kind: "list", items: c.details, icons: c.details.map(iconForDetail), bg: ink.accent });
  }
  if (c.cta && !skip.has("cta")) {
    // offer already a filled pill → the CTA takes the ink colour so the two read as different things
    const both = o.offer === "pill" && !!c.offer && !skip.has("offer");
    out.push({ ...body("cta", c.cta, 0.031, { weight: pair.strongWeight, color: both ? ink.bg : ink.onAccent, bg: both ? ink.ink : ink.accent, gap: T * 0.03 }), kind: "pill" });
  }
  if (c.contact?.length && !skip.has("contact")) {
    out.push({ ...body("contact", "", 0.028, { color: ink.muted, weight: pair.strongWeight, gap: T * 0.025 }), kind: "list", items: c.contact, icons: c.contact.map(iconForContact), bg: ink.accent });
  }
  return out;
}

/** the facts a design must show (coverage check) */
export function requiredTexts(bp: Blueprint): string[] {
  const c = bp.content;
  return [c.headline, c.offer, c.cta, ...(c.details ?? []), ...(c.contact ?? []), ...(c.items ?? [])].filter((s): s is string => !!s);
}
