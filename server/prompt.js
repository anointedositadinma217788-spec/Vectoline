// ============================================================================
// prompt.js — PROMPT stage of the agentic pipeline.
//
// Builds everything the model sees: history + brief + project memory +
// layout issues + simulated vision + task contract. Pure functions over
// plain JSON (no network, no keys) so prompts are unit-testable and the
// transport layer (brain.js) never assembles strings.
//
//   buildPrompt(messages, canvas, opts) -> user-turn string (both providers)
//   GROQ_TOOLS                            -> backwards-compatible name for the
//     one provider-neutral Vectorline system prompt
// ============================================================================

import { VECTORLINE_SYSTEM } from "./design-system.js";
import { describeCanvas } from "./sight.js";
import { styleHint } from "./offline.js";

export const GROQ_TOOLS = VECTORLINE_SYSTEM;

// Scene graph v2 fields (regions/hier/groups) travel before objects so a tight
// budget trims the object tail, never the overview.
const CANVAS_FIELDS = ["page", "count", "kinds", "grid", "blueprint", "brand", "safe", "free", "coverPct", "issues", "critique", "composition", "clipboard", "regions", "hier", "groups", "collapsedCount", "selection", "selCount", "selIdx", "recents", "truncated", "droppedCount", "objects"];

function envInt(name, fallback, min, max) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

// FREE-TIER BUDGET: Groq free plan allows 8,000 tokens/minute for the whole
// account, so the user turn must stay small. Measured before this diet: the
// system prompt plus an 8-turn/1200-char history and a 10k-char canvas made a
// ~13.7k-char turn (~3.4k tokens) that consumed 5.2k of the 8k minute per edit.
// Every bound below is overridable from .env for A/B tuning.
const HISTORY_TURNS = envInt("PROMPT_HISTORY_TURNS", 3, 1, 12);
const HISTORY_CHARS = envInt("PROMPT_HISTORY_CHARS", 400, 120, 2000);
const CANVAS_CHARS = envInt("PROMPT_CANVAS_CHARS", 4000, 2000, 20000);

/** Effective prompt budgets (exported so the probe and tests can assert them). */
export const PROMPT_BUDGET = { historyTurns: HISTORY_TURNS, historyChars: HISTORY_CHARS, canvasChars: CANVAS_CHARS };

const SELECTION_MAX = 5;
/** Overview fields trimmed first when the non-object part of the snapshot
 *  outgrows half the budget (each repeats what selIdx/objects carry, or is
 *  less useful than seeing some objects to reference). */
const OVERVIEW_TRIM = ["selection", "recents", "clipboard", "hier", "regions"];

/** Keep a parseable canvas snapshot under the prompt budget; never cut JSON
 *  mid-object. Exported for tests. */
export function compactPromptCanvas(canvas, maxChars = CANVAS_CHARS) {
  if (!canvas || typeof canvas !== "object" || Array.isArray(canvas)) return {};
  const compact = Object.fromEntries(CANVAS_FIELDS.filter((key) => key in canvas).map((key) => [key, canvas[key]]));
  if (!Array.isArray(compact.objects)) compact.objects = [];
  // selection boxes repeat what selIdx + objects already carry: up to 50 of
  // them ate the budget the objects needed ("select all → make it navy")
  if (Array.isArray(compact.selection) && compact.selection.length > SELECTION_MAX) compact.selection = compact.selection.slice(0, SELECTION_MAX);
  if (JSON.stringify(compact).length <= maxChars) return compact;

  const allObjects = compact.objects;
  const baseDropped = Number.isInteger(compact.droppedCount) && compact.droppedCount > 0 ? compact.droppedCount : 0;
  const overviewSize = () => JSON.stringify({ ...compact, objects: [], truncated: true, droppedCount: baseDropped + allObjects.length }).length;
  for (const key of OVERVIEW_TRIM) {
    if (overviewSize() <= maxChars / 2) break;
    if (key in compact) delete compact[key];
  }
  const selected = new Set(Array.isArray(compact.selIdx) ? compact.selIdx : []);
  const priority = allObjects
    .map((object, position) => ({ object, position }))
    .sort((a, b) => Number(selected.has(b.object?.i)) - Number(selected.has(a.object?.i)) || (b.object?.i ?? b.position) - (a.object?.i ?? a.position));
  // size the object tail incrementally (a full re-stringify per candidate
  // was O(n²) on every call); +1 per object covers its comma
  let used = overviewSize() + 8;
  const kept = [];
  for (const candidate of priority) {
    const len = JSON.stringify(candidate.object).length + 1;
    if (used + len <= maxChars) {
      kept.push(candidate);
      used += len;
    }
  }
  return {
    ...compact,
    objects: kept.sort((a, b) => a.position - b.position).map(({ object }) => object),
    truncated: true,
    droppedCount: baseDropped + allObjects.length - kept.length,
  };
}

/** Trim history + canvas once, shared by both providers. */
export function buildPrompt(messages, canvas, opts = {}) {
  const history = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.text === "string")
    .slice(-HISTORY_TURNS)
    .map((m) => `${m.role === "user" ? "USER" : "JIMOO"}: ${m.text.slice(0, HISTORY_CHARS)}`)
    .join("\n");
  const briefLine =
    opts.brief && typeof opts.brief === "object" && Object.keys(opts.brief).length > 0
      ? `BRIEF (persisted project facts — keep current): ${JSON.stringify(opts.brief).slice(0, 800)}\n`
      : "";
  const projectLine =
    opts.project && typeof opts.project === "object"
      ? (() => {
          const parts = [];
          const p = opts.project;
          if (p.title && p.title !== "Untitled project") parts.push(`title: ${p.title}`);
          if (Array.isArray(p.palette) && p.palette.length >= 3) parts.push(`palette: ${p.palette.join(" ")}`);
          if (typeof p.digest === "string" && p.digest) parts.push(`built so far: ${p.digest}`);
          return parts.length > 0 ? `PROJECT (this session): ${parts.join(" | ").slice(0, 800)}\n` : "";
        })()
      : "";
  const repairLine = opts.repair
    ? opts.truncated
      ? "PREVIOUS ATTEMPT WAS CUT OFF AT THE LENGTH LIMIT. Output ONE valid raw JSON object, much shorter: a one-sentence reply, the fewest actions that do the job (prefer one compose), no optional fields.\n"
      : "PREVIOUS ATTEMPT FAILED TO PARSE. Output ONE valid raw JSON object shaped {\"reply\":string,\"actions\":[...]} — never a lone action object like {\"op\":...}. No markdown, no fences.\n"
    : "";
  const visionLine = opts.preview
    ? "LIVE PIXEL PREVIEW attached: inspect the actual composition, spacing, hierarchy, legibility, alignment, and visual balance. Use it alongside the object inventory; fix visible defects while preserving the user's brief and style.\n"
    : "";
  const reviewLine = opts.mode === "review"
    ? "MODE: VISUAL REVIEW. Review the attached current canvas and correct only concrete visual defects. If it already works, return no actions and say so. Preserve the existing concept; do not rebuild or add decoration just to make it busier.\n"
    : "";
  const fixLine = opts.fixPass
    ? "FIX PASS (round 2): the canvas already holds round 1's work — inspect the LIVE PIXEL PREVIEW (numbered tags #N = object.i) alongside the object inventory and improve it. CANVAS.critique, when present, lists problems a design critic measured — fix those first. If the objects are named compose:*, fix by re-sending ONE compose with improved slots/layout/palette (it replaces the old one) — never move or restyle its pieces individually. Otherwise: fix concrete visible defects (overlap, contrast, alignment, spacing, balance) with move/style/transform, or make small additions that serve the brief. Preserve the existing concept; do not rebuild or add decoration. If it already works, return no actions and say so.\n"
    : "";
  // Layout audit from the client: without this the brain rebuilds blind and
  // trips the same rollback every round ("canvas restored, say continue" loop).
  const issueList = Array.isArray(canvas?.issues) ? canvas.issues.slice(0, 8) : [];
  const issuesLine = issueList.length > 0
    ? `LAYOUT PROBLEMS in the live canvas (fix these with move/style/transform using the refs, keep everything else): ${issueList
        .map((r) => `[${((r && r.refs) || []).join(",")}] ${String((r && r.note) || (r && r.type) || "")}`.slice(0, 120))
        .join(" | ")
        .slice(0, 800)}\n`
    : "";
  // Simulated vision: what already exists (don't duplicate it) + where
  // free space is. Consulted on every call, costs nothing, needs no key.
  let sightLine = "";
  try {
    const sight = describeCanvas(canvas);
    if (sight) sightLine = `${sight}\n`;
  } catch {
    // sight never breaks the prompt
  }
  // Intent appendix: task detail travels only when the ask matches it.
  // A lean core + relevant appendix beats a bloated always-on manual —
  // cross-task noise is what degrades small models, not relevant depth.
  let appendixLine = "";
  try {
    const appendix = appendixFor(messages);
    if (appendix) appendixLine = `${appendix}\n`;
  } catch {
    // appendix never breaks the prompt
  }
  // Style start (offline.js): on an empty canvas, a deterministic layout/
  // palette/type pick for this brief — a strong default for small models.
  let hintLine = "";
  try {
    const empty = !canvas || !Array.isArray(canvas.objects) || canvas.objects.length === 0;
    const lastUser = [...(Array.isArray(messages) ? messages : [])].reverse().find((m) => m && m.role === "user")?.text;
    if (empty && lastUser) {
      const hint = styleHint(lastUser);
      if (hint) hintLine = `${hint}
`;
    }
  } catch {
    // hint never breaks the prompt
  }
  return (
    `${repairLine}${briefLine}${projectLine}${issuesLine}${visionLine}${reviewLine}${fixLine}${sightLine}${appendixLine}${hintLine}` +
    `CANVAS (complete JSON; refs use object.id or object.i, never list position): ${JSON.stringify(compactPromptCanvas(canvas))}\n` +
    `CONVERSATION (answer the last USER turn):\n${history}\n` +
    `BUILD: answer the last USER turn with ONE raw JSON object. A NEW design (empty canvas, new format, or a rebuild) = setPage + ONE compose op (no coordinates). An EDIT of a composed design (CANVAS.composition) = ONE compose patch with only the changed fields, or style/move with role/g: refs; other edits = raw ops with valid refs. Never text only — then STOP with cont absent. ` +
    `RULES: setPage first on projects; polish existing text via move/style/transform with refs instead of adding redundant text; if you flip a background light↔dark, recolor every text in the SAME round; remove things with delete using stable ids (never cover them with a new shape) and trust the shrunken object list next round; ` +
    `stacked multi-line text (logos, headlines) MUST use the headline op — it measures and stacks lines itself, while hand-placed text boxes overlap and get vetoed; ` +
    `place new x,y inside safe/free, group finished sections with group, and keep replies to what was built (no coordinate/group/undo internals); ` +
    `refs accept object.id, object.i, the object name, or the exact text content (e.g. "DJ MASTER").`
  );
}

// Intent appendices: task depth delivered selectively. The core manual stays
// lean; flyer/logo/poster detail is appended only when the ask matches —
// relevant depth helps, cross-task noise degrades. Shared by BOTH providers
// (buildPrompt injects the winner every call).
const APPENDICES = {
  flyer: "FLYER DESIGN NOTES: order the message for a fast scan: brand/context, main offer or event, one or two useful supporting facts, then a clear CTA/contact. Make the strongest value proposition dominant; group related details; keep price/date/contact accurate and legible. Choose columns, zones, image, illustration, or vector graphics to fit this brand. No fixed zone count, mandatory badge/checklist, or default photo.",
  logo: "LOGO DESIGN NOTES: derive the mark from a distinctive idea in the name, audience, or business; favor an ownable silhouette and intentional geometry/negative space. Balance symbol and wordmark; keep details few enough to work small and in monochrome. Use a custom letterform, monogram, abstract symbol, or wordmark when appropriate. Avoid stock-looking icons and automatic circle/ring construction.",
  poster: "POSTER DESIGN NOTES: choose one expressive focal point—type, image, or mark—and build a reading path from title to essential details and CTA. Match type scale and image treatment to the subject; event details must remain readable at distance. Use contrast, asymmetry, and whitespace intentionally; don't require a dark background, split-color word, or art well.",
  business: "BUSINESS-CARD DESIGN NOTES: lead with the person or company name, keep role and contact scan-friendly, and use one deliberate brand cue. Design within the requested card preset and leave print-safe margins; avoid tiny text and filler.",
  social: "SOCIAL-DESIGN NOTES: choose the exact requested aspect ratio. Communicate one core idea quickly with readable type, a strong focal point, recognizable brand cues, and safe placement around platform crops. Adapt a campaign across sizes instead of shrinking one layout indiscriminately.",
};

/** First-match intent on the last user turn; focused design guidance stays relevant. */
export function appendixFor(messages) {
  const last = [...(Array.isArray(messages) ? messages : [])]
    .reverse()
    .find((m) => m && m.role === "user" && typeof m.text === "string");
  const text = last?.text || "";
  if (/flyer|leaflet|pamphlet|brochure|coupon|discount|sale|service|spa|salon|plumb|electri|restaurant|realt/i.test(text)) return APPENDICES.flyer;
  if (/poster|gig|concert|fest|show|movie|exhibit|launch|party/i.test(text)) return APPENDICES.poster;
  if (/business card|visiting card|name card/i.test(text)) return APPENDICES.business;
  if (/social|instagram|facebook|youtube|thumbnail|banner|cover|story post/i.test(text)) return APPENDICES.social;
  if (/logo|brand(ing| mark)?|monogram|wordmark|letterhead/i.test(text)) return APPENDICES.logo;
  return "";
}
