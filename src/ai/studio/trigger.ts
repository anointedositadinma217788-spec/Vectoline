// When Jimoo Studio takes a turn (otherwise the existing pipeline runs
// unchanged): the setting is on, the brain is Claude (picked, or "auto" while
// the server says Claude is the active brain), the canvas shows nothing yet
// (a new design), and the message reads like a brief, not small talk.
import type { VecObject } from "../../canvas/types";
import type { StudioFailureKind } from "./run";

export interface StudioTrigger {
  /** the "jimoo.studio" setting */
  enabled: boolean;
  /** the user's brain pick (provider-settings: auto | claude | gemini | …) */
  choice: string | null | undefined;
  /** what the server reports as its active brain (health / provider map) */
  active: string | null | undefined;
  objects: readonly VecObject[];
  text: string;
  mode?: "build" | "review";
}

const SMALL_TALK = /^\s*(hi|hey|hello|yo|thanks|thank you|ok|okay|help|what can you do|who are you|how are you)\b[\s!?.]*$/i;

/** The brain Studio would design with: Claude, Gemini, OpenAI or NVIDIA — picked, or
 *  "auto" resolving to one of them on the server. Groq/offline stay on the
 *  classic pipeline (Groq's free tier can't fit the design prompt). */
export type StudioBrain = "claude" | "gemini" | "openai" | "nvidia";
export function studioBrain(choice: string | null | undefined, active: string | null | undefined): StudioBrain | null {
  const pick = (choice || "auto").toLowerCase();
  const brain = pick === "auto" ? (active ?? "").toLowerCase() : pick;
  return brain === "claude" || brain === "gemini" || brain === "openai" || brain === "nvidia" ? brain : null;
}

export function isClaudeBrain(choice: string | null | undefined, active: string | null | undefined): boolean {
  const pick = (choice || "auto").toLowerCase();
  return pick === "claude" || (pick === "auto" && active === "claude");
}

/** Nothing the user can see is on the canvas. */
export function canvasLooksEmpty(objects: readonly VecObject[]): boolean {
  return objects.every((o) => o.hidden);
}

let coolUntil = 0;
/** The server has no Claude (or hit its budget): skip Studio for a while
 *  instead of paying a failed round trip on every message. */
export function noteStudioUnavailable(kind: StudioFailureKind, now = Date.now()): void {
  if (kind === "no-claude") coolUntil = now + 10 * 60_000;
  else if (kind === "budget") coolUntil = now + 30 * 60_000;
}
export function resetStudioCooldown(): void {
  coolUntil = 0;
}

// ---- follow-ups on a Studio design (tasks/plan-2026-11-07-studio-edits.md)
// Big asks (a redesign, a polish pass, a new style/layout, several changes at
// once) are rewritten in the program by Studio; small, concrete tweaks (a
// colour, a size, a move, a text swap, a delete) stay on the instant ops
// pipeline, which does them exactly and for free.
const BIG = new RegExp([
  String.raw`\bre-?(design|do|make|build|work|vamp|style|arrange|organi[sz]e|structure|balance|think|imagine)\b`,
  String.raw`\boverhaul\b`, String.raw`\bstart (over|again|fresh)\b`, String.raw`\bfrom scratch\b`,
  String.raw`\b(polish|refine|improve|upgrade|elevate|beautify|enhance)\w*\b`,
  String.raw`\b(better|nicer|prettier|cleaner|sleeker|fancier)\b`,
  String.raw`\bmore (professional|premium|luxur\w*|modern|elegant|minimal\w*|bold|playful|fun|creative|clean|eye.?catching|striking|dynamic|stylish|corporate|cinematic|editorial|vibrant|sophisticated)\b`,
  String.raw`\bless (cluttered|busy|boring|plain|empty|cramped|generic)\b`,
  String.raw`\bmake (it|this|the design) (pop|stand out|look good|look great|look amazing|shine|wow)\b`,
  String.raw`\blooks? (bad|off|wrong|boring|plain|cheap|cluttered|messy|empty|generic|amateur|dull|weird)\b`,
  String.raw`\bfix (the |this |my )?(design|layout|spacing|hierarchy|composition|alignment|everything|it all)\b`,
  String.raw`\bclean (it |this |the design )?up\b`, String.raw`^\s*(please )?fix (it|this)( up)?[\s.!]*$`,
  String.raw`\b(new|different|another|whole|entire|complete|full)( \w+)? (layout|look|style|design|version|concept|vibe|direction|aesthetic|composition|structure)\b`,
  String.raw`\bchange (the )?(whole|entire|overall) \w+\b`, String.raw`\b(whole|entire) (design|thing|page|layout)\b`,
  String.raw`\b(vibe|aesthetic|art direction|hierarchy|composition|mood)\b`,
  String.raw`\b(turn|convert|transform) (it|this|the design) into\b`,
  String.raw`\b(in|with) (a|an) [\w-]+ (style|theme|look|feel)\b`,
  String.raw`\badd (a |an )?(\w+ )?(section|column|row|panel|grid|list|menu|testimonials?|pricing|schedule|timeline|footer|header|gallery)\b`,
].join("|"), "i");
/** concrete one-property tweaks the ops pipeline does exactly */
const SMALL = /\b(colou?r|red|orange|yellow|green|blue|purple|violet|pink|black|white|gr[ae]y|gold|teal|navy|#[0-9a-f]{3,8}|bigger|smaller|larger|tinier|resize|size|move|shift|nudge|left|right|up|down|top|bottom|align|cent(er|re)|rotate|flip|bold|italic|underline|font|delete|remove|hide|duplicate|copy|opacity|transparen\w*|shadow|rounded|corners?|border|outline|rename|typo|spell\w*|replace|swap|change (the )?(text|word|title|headline|name|date|price|phone|email|url)|say[s]?)\b/i;

/** Does a follow-up on a Studio design need Studio, or is it a quick tweak? */
export function editNeedsStudio(text: string): boolean {
  const t = text.trim();
  if (BIG.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean).length;
  // several asks in one message read as a design change
  const asks = t.split(/\s*(?:,|;|\band\b|\balso\b|\bthen\b|\bplus\b)\s*/i).filter((s) => s.split(/\s+/).length >= 2).length;
  if (SMALL.test(t)) return asks >= 4 || words > 40;
  return words >= 14 || asks >= 3;
}

export type StudioRoute = "generate" | "edit" | null;

/** Which path a message takes: a new Studio design, a Studio edit of the
 *  program behind the canvas (`hasBase`: one is stored for it), or null —
 *  the classic pipeline (small tweaks, non-Studio canvases, review, chat). */
export function studioRoute(t: StudioTrigger & { hasBase?: boolean }, now = Date.now()): StudioRoute {
  if (!t.enabled || now < coolUntil) return null;
  if ((t.mode ?? "build") !== "build") return null;
  if (!studioBrain(t.choice, t.active)) return null;
  const text = t.text.trim();
  if (text.length < 3 || SMALL_TALK.test(text)) return null;
  if (canvasLooksEmpty(t.objects)) return "generate";
  return t.hasBase && editNeedsStudio(text) ? "edit" : null;
}

export function shouldUseStudio(t: StudioTrigger, now = Date.now()): boolean {
  if (!t.enabled || now < coolUntil) return false;
  if ((t.mode ?? "build") !== "build") return false;
  if (!studioBrain(t.choice, t.active)) return false;
  if (!canvasLooksEmpty(t.objects)) return false;
  const text = t.text.trim();
  return text.length >= 3 && !SMALL_TALK.test(text);
}
