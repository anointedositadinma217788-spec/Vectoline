// ============================================================================
// creative-director.js — Creative Engine v2's ONE model call
// (docs/specs/Jimoo_Creative_Engine_v2_Architecture.pdf §02–03, §09).
//
//   directBlueprint(provider, { brief, page, signal })
//     -> { blueprint | null, raw, usage: { in, out }, costUsd, model, attempts }
//
// The model is a creative director, not a coder: it reads the brief and
// returns a compact semantic Blueprint (intent, exact copy, mood, families,
// type treatment, imagery words) — no coordinates, no kit API. The client's
// engine (src/design/creative/) builds, measures, scores and compiles the
// design itself. Cheap models are enough for this (PDF §10): the prompt is
// ~1.2k tokens and the answer ~400. A reply that is not JSON gets ONE retry
// with the parse error; after that `blueprint` is null and the client falls
// back to its offline reading of the brief. Stateless.
// ============================================================================
import Anthropic from "@anthropic-ai/sdk";
import { designCallOther } from "./providers.js";

// Mirrors src/design/creative/blueprint/schema.ts BLUEPRINT_SCHEMA_TEXT
// (bench/check-creative.ts fails when the two drift apart).
export const MOODS = ["bold", "calm", "elegant", "playful", "energetic", "minimal", "warm", "techy", "luxury", "natural", "retro", "dramatic", "friendly", "professional"];
export const FAMILIES = ["asymmetric", "editorial", "overlap", "typeled", "diagonal", "modular", "collage"];
export const HEADLINE_TREATMENTS = ["heavy-condensed", "elegant-serif", "geometric-bold", "friendly-rounded", "classic-serif", "tech-wide"];
export const MOTIFS = ["dots", "rings", "stripes", "wave", "blob", "sticker", "rule", "glow"];

export const DIRECTOR_SYSTEM = `You are the creative director inside Vectorline, a design tool. You do NOT draw or write code.
You read a design brief and return a DESIGN BLUEPRINT: a small JSON object with the intent, the exact copy and the art direction.
Vectorline's layout engine builds, measures and scores the actual layouts from it.

Rules:
- Copy is EXACT. Use the brief's own words. A quoted line in the brief is the headline, verbatim.
- Never invent facts: no prices, dates, times, phone numbers, URLs, names or addresses the brief does not state.
- Put every fact the brief gives somewhere in content (offer, details, cta, contact, items). Do not repeat a fact in two fields.
- Keep it short: headline ≤ 8 words when the brief allows; items ≤ 6 short entries; details ≤ 4.
- Direction is a choice, not a hedge: 1-3 moods that fit the audience, 1-3 composition families that suit the content.

Composition families:
- asymmetric: photo on one side, type column on the other (split / offset balance). Good default for services and products.
- editorial: an image band with a calm text block and rules, magazine-like. Good for culture, food, wellness, real estate.
- overlap: full-bleed photo with type on a scrim, or a card overlapping the photo. Good for events, travel, atmosphere.
- typeled: oversized headline carries the design, little or no photo. Good for bold announcements, sales, festivals, hiring.
- diagonal: an angled section splits photo/colour from type. Good for sport, energy, launches.
- modular: tiles in a grid (headline tile, photo tile, offer tile, info tile). Good for dense offers and menus.
- collage: two or three framed photos overlapping each other beside the type. Good for food, fashion, travel, events with variety.

Headline treatments: heavy-condensed (loud, posters/sport/sales), elegant-serif (luxury, calm, culture), geometric-bold (modern, professional),
friendly-rounded (kids, community, approachable), classic-serif (warm, craft, food, heritage), tech-wide (tech, sci-fi, launches).

Reply with ONLY the JSON object, no prose, no code fence.`;

export const BLUEPRINT_SCHEMA = `{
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

export function directorTurn({ brief, page }) {
  const shape = page.w / page.h > 1.6 ? "wide banner" : page.w / page.h > 1.1 ? "landscape" : page.w / page.h > 0.9 ? "square" : "portrait";
  return `Brief: ${brief.trim()}

Page: ${page.name ? `${page.name}, ` : ""}${Math.round(page.w)} × ${Math.round(page.h)} px (${shape}).

Return the blueprint as JSON with this shape:
${BLUEPRINT_SCHEMA}`;
}

/** First JSON object in a reply (fenced or bare), or null. */
export function parseBlueprintJson(text) {
  const s = String(text ?? "");
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : s;
  const start = body.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      const src = body.slice(start, i + 1);
      try { return JSON.parse(src); } catch { /* try without comments / trailing commas */ }
      try { return JSON.parse(src.replace(/\/\/[^\n"]*$/gm, "").replace(/,\s*([}\]])/g, "$1")); } catch { return null; }
    }
  }
  return null;
}

/** minimal shape check: the client normalizes the rest */
export function blueprintShapeError(bp) {
  if (!bp || typeof bp !== "object" || Array.isArray(bp)) return "the reply is not a JSON object";
  if (!bp.content || typeof bp.content !== "object") return "missing content";
  if (typeof bp.content.headline !== "string" || !bp.content.headline.trim()) return "content.headline is required";
  return null;
}

const env = (n, d) => (process.env[n] || "").trim() || d;
// the director is cheap on purpose (PDF §10): Haiku-class on Claude
export const DIRECTOR_CLAUDE_MODEL = () => env("CLAUDE_DIRECTOR_MODEL", "claude-haiku-5-5");
const claudePrice = () => ({ in: Number(env("CLAUDE_DIRECTOR_PRICE_IN", "1")) / 1e6, out: Number(env("CLAUDE_DIRECTOR_PRICE_OUT", "5")) / 1e6 });

async function callOnce(provider, messages, { signal, client } = {}) {
  if (provider === "claude") {
    const c = client ?? new Anthropic({ maxRetries: 2 });
    const msg = await c.messages.create({ model: DIRECTOR_CLAUDE_MODEL(), max_tokens: 2000, system: DIRECTOR_SYSTEM, messages }, signal ? { signal } : undefined);
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const u = { in: msg.usage?.input_tokens ?? 0, out: msg.usage?.output_tokens ?? 0 };
    const p = claudePrice();
    return { text, content: msg.content, usage: u, costUsd: u.in * p.in + u.out * p.out, model: msg.model };
  }
  // non-Claude: a small JSON answer; reasoning models get low effort
  return designCallOther(provider, { system: DIRECTOR_SYSTEM, messages, maxTokens: 3000, temperature: 0.5, effort: "low", signal });
}

export async function directBlueprint(provider, { brief, page, signal, client } = {}) {
  const messages = [{ role: "user", content: directorTurn({ brief, page }) }];
  let costUsd = 0, inTok = 0, outTok = 0, model = null, raw = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await callOnce(provider, messages, { signal, client });
    costUsd += r.costUsd || 0;
    inTok += r.usage?.in ?? 0;
    outTok += r.usage?.out ?? 0;
    model = r.model ?? model;
    raw = r.text ?? "";
    const bp = parseBlueprintJson(raw);
    const err = blueprintShapeError(bp);
    if (!err) return { blueprint: bp, raw, usage: { in: inTok, out: outTok }, costUsd, model, attempts: attempt };
    if (attempt === 2) break;
    messages.push({ role: "assistant", content: [{ type: "text", text: raw || "(empty)" }] });
    messages.push({ role: "user", content: `That reply could not be used (${err}). Reply again with ONLY the JSON object.` });
  }
  return { blueprint: null, raw: raw.slice(0, 2000), usage: { in: inTok, out: outTok }, costUsd, model, attempts: 2 };
}
