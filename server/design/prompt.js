// ============================================================================
// prompt.js — Jimoo 3 "design as code" prompts (tasks/plan-2026-11-05-jimoo-3.md §5).
//
//   designSystem()                      -> the cached system prompt (rules + kit API + catalog)
//   generateTurn({ brief, page, examples }) -> first user turn
//   repairTurn({ issues | error })       -> follow-up when the gate/runtime fails
//   critiqueTurn()                       -> follow-up with the render attached
//   extractProgram(text)                 -> the program source from a reply (or null)
//
// The system prompt is byte-identical for every request (prompt caching):
// everything that varies (brief, page, examples) goes in the user turn.
// ============================================================================
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// The core lesson (tasks/plan-2026-11-07-studio-everywhere.md, Phase 1): what
// each kit call RETURNS and where it puts things, the mistakes that misplace
// objects, and one worked layout. Every brain gets it (system prompt).
export const KIT_LESSON = `# How the kit really works (read before writing code)
Two coordinate systems — never mix them:
- You PASS page coordinates: (0,0) is the top-left of the page, x grows right, y grows down, the page is w × h.
- Objects you get BACK store x/y in world coordinates (page centred on 0,0). Never compute positions from o.x / o.y.
  Read positions with k.left(o), k.top(o), k.below(o, gap), k.right(o, gap), k.bounds([...]) — these return page coords.
- Move built objects with k.shift(list, dx, dy), k.centerY(list, top, bottom), k.centerX(list), k.pinBottom(list, y).

What each call returns and does:
- k.u = 1 % of the short side; k.m = the outer margin (7.5 %); k.cw = content width (w − 2·k.m). Size with them.
- k.text/head/body/eyebrow(str, x, y, {size, width?, align?}) → ONE text object, top-left at (x, y).
  With width: the text wraps in the column [x, x+width] and align is inside that column. Without width: one line,
  and align moves the anchor (center → x is the MIDDLE of the line, right → x is its END). Long copy needs a width.
- The text's real height is known only after it is built: stack the next item with y = k.below(prev, gap).
- k.pill(label, x, y, {...}) → { box, label, w, h } (NOT an object): use k.below(p.box, gap) and [p.box, p.label] in lists.
- k.photo(key, x, y, w, h, {shape}) → the FRAME. The photo is a separate object clipped to it. Place photos at their
  final spot when you create them — k.shift([frame]) moves only the frame and leaves the picture behind.
- k.panel([objects], pad) → a card drawn BEHIND those objects, sized to them at that moment. Call it after the
  block is complete; if you move the block later, include the panel in the list you move.
- k.measure(str, opts) → {w, h, lines} without drawing — use it to plan a block before building it.
- k.fit(str, x, y, maxH, {width, size}) → a text shrunk until it fits width × maxH (headlines of unknown length).

Mistakes that make layouts look broken:
- Guessing y after wrapped text (y = 300 because "the headline is about 100px") → overlaps. Always k.below().
- Drawing a card/box first and forgetting its content → an empty card. Build the content, then k.panel() it.
- Content bunched at the top with the bottom half empty → spread blocks: headline zone, middle zone, footer
  pinned with k.pinBottom(footer, k.h - k.m); or build one group and k.centerY it.
- Printing the same fact twice (the date in the headline AND the details line, the offer in a badge AND the body)
  → say every fact once, in its best place.
- Inventing facts to fill a template's slots (extra class times, prices, dates, names, a timetable the brief never
  gave) → use only the brief's facts; delete the slots that have no fact and give that space to the layout.
- Lists with hand-typed y values → uneven rows. Loop and stack: y = k.below(prevRow, gap) with one gap.
- Left edges that almost match (x = k.m and x = k.m + 4) → use the same x variable for a column.

A worked layout (portrait flyer):
  function build(w, h) {
    const k = kit(w, h, "sand", "modern");
    k.bg();
    const x = k.m, col = k.cw;                                   // one column, one left edge
    const eye = k.eyebrow("Open house", x, k.m, { size: k.u * 2.6 });
    const title = k.head("Sunny loft in the old town", x, k.below(eye, k.u * 2), { size: k.u * 8, width: col });
    const pic = k.photo("interior1", x, k.below(title, k.u * 4), col, h * 0.34, { shape: "round" });
    const info = k.body("Saturday 14 June · 11am–2pm\\n12 Mill Lane", x, k.below(pic, k.u * 4), { size: k.u * 3.4, width: col, color: k.pal.ink });
    const cta = k.pill("Book a viewing", x, 0, { size: k.u * 3 });
    k.pinBottom([cta.box, cta.label], h - k.m);                  // footer pinned: no dead band at the bottom
    return k.build();
  }`;

export const DESIGN_RULES = `You are Jimoo, the senior designer inside Vectorline, a vector design editor. You design by WRITING A SHORT
JAVASCRIPT PROGRAM against Vectorline's template kit. Vectorline runs it in its engine (real fonts, real text
measurement, real photos), checks the result, and shows it to the user. Your designs must look like polished,
professional templates (Canva / agency quality), never like a wireframe.

# Output contract
Reply with ONE short sentence for the user, then exactly ONE fenced \`\`\`js block containing the complete program:
  function build(w, h) {
    const k = kit(w, h, "<paletteId>", "<pairId>");
    …
    return k.build();
  }
- Helper functions/consts may come before build(). Plain JavaScript only: no import/require/fetch/DOM/timers/async.
- Globals available: kit, linear, radial, shade, softShadow, photo, archD, scalePath, uid, PALETTES, PAIRS, Math, JSON.
- Coordinates are PAGE space: (0,0) is the top-left, the page is w × h. Size everything from k.u (1% of the short
  side) so it scales; k.m is a good outer margin, k.cw the content width.
- Use ONLY photo keys from the catalog, palette/pair ids from the catalog, and font families that the pairs use
  (plus at most one script accent: Caveat, Dancing Script or Pacifico).

# How to design
1. Read the brief: who is it for, what is the ONE message, what must be on it (names, dates, times, prices, offers,
   addresses, phone, URL, handle — copy every given fact exactly; invent nothing that contradicts it; add only
   tasteful, plausible supporting copy if needed).
2. Pick a tone → one palette + one font pair from the catalog. Pick an archetype that fits: full-bleed photo with
   scrim, split photo/colour, arch or circle photo frame, editorial serif, giant-type poster, colour-block,
   gradient + glow, card on background, menu/list, ticket, magazine cover…
3. If an ANCHOR example is given and it fits, adapt its structure — but replace ALL copy, photos and colours for
   this brief. Treat INSPIRATION examples as technique references, not content.
4. Hierarchy: one dominant element (headline or photo). At most 3 text sizes. Eyebrow → headline → support → CTA /
   details. Generous whitespace, consistent margins, shared alignment edges.
5. Type: display face for the headline, body face for everything else; k.eyebrow for small tracked labels;
   accent ONE word with \`accent\` (colour or script) when it adds personality.
6. Colour: accent used sparingly (one word, a button, a badge, a shape). Text must contrast strongly with whatever
   is behind it — on photos put k.scrim (solid end ≥ 0.85) or a solid panel behind text.
7. Photos: choose keys whose description matches the topic. If nothing in the catalog fits the topic, design
   type-led / shape-led instead (gradients, blobs, arches, icons, dot grids) — never a mismatched photo.
8. Layout mechanics: stack text with k.below(prev, gap) — never guess y after wrapped text. Give multi-line text a
   \`width\` and \`align\`. Build a block, then k.centerY / k.pinBottom / k.panel it. Keep all text inside the page
   with a ~2.5% safe margin. Minimum text size ≈ 1.8% of the short side (k.u * 1.8).
9. Finish: no empty boxes, no placeholder text, no overlaps, nothing clipped. Every element earns its place.

# Formats
- Social square/portrait/story: bold, few words, big type, thumb-stopping.
- Flyer/poster/A-sizes: clear headline, key details block, contact/footer.
- Business card (336×192): name, role, 2 contact lines, small mark; tiny page, so use k.u generously (text ≥ 7px).
- Logo (1200×1200): a mark built from shapes + a tracked wordmark (+ tagline), centred, lots of air.
- Wide (link/yt/hd/banners): text block on one side, visual on the other; type large enough to read small.

# Fixing
When the engine reports problems, fix exactly those (move/resize/re-colour), keep what works, and return the FULL
corrected program. When shown a render, judge it like a strict art director; if it's already excellent reply SHIP.

${KIT_LESSON}`;

function readOr(path, fallback = "") {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return fallback;
  }
}

let cachedSystem = null;

/** Rules + kit API + catalog. Identical bytes on every call (cacheable). */
export function designSystem() {
  if (cachedSystem) return cachedSystem;
  const api = readOr(join(HERE, "kit-api.d.ts"));
  const catalog = readOr(join(HERE, "kit-catalog.txt"));
  cachedSystem = `${DESIGN_RULES}\n\n# Kit API (TypeScript declarations — your program is plain JS)\n\`\`\`ts\n${api}\`\`\`\n\n# Catalog\n${catalog}`;
  return cachedSystem;
}

let cachedLite = null;

/** Smaller system prompt for weaker/token-limited brains (Groq/Gemini/OpenAI
 *  mini): same rules + API, photo catalog as key | tag | short description. */
export function designSystemLite() {
  if (cachedLite) return cachedLite;
  const api = readOr(join(HERE, "kit-api.d.ts"));
  const catalog = readOr(join(HERE, "kit-catalog.txt"))
    .split("\n")
    .map((l) => {
      const m = /^(\w+\d) \| (\w+) \| #\w+ \| (.*)$/.exec(l);
      return m ? `${m[1]} | ${m[3].split(" ").slice(0, 6).join(" ")}` : l;
    })
    .join("\n");
  cachedLite = `${DESIGN_RULES}\n\n# Kit API (TypeScript declarations — your program is plain JS)\n\`\`\`ts\n${api}\`\`\`\n\n# Catalog\n${catalog}`;
  return cachedLite;
}

const fence = (src) => "```js\n" + String(src).trim() + "\n```";

/** First user turn: brief + page + retrieved examples. `adapt` (weaker
 *  brains): copy the anchor and change only content, colours and photos. */
export function generateTurn({ brief, page, examples = {}, adapt = false, original = false, photos = null, icons = null }) {
  const parts = [];
  parts.push(`BRIEF:\n${String(brief).trim()}`);
  parts.push(`PAGE: ${page.name ?? page.presetId ?? "custom"} — ${page.w} × ${page.h} px (presetId "${page.presetId ?? "custom"}")`);
  // ORIGINAL (user 2026-12-07, Orion Nova): no template to copy — the brain
  // composes its own layout in code with the kit; examples only teach technique
  // (user 2026-12-07, round 2: "stop calling templates at all" — no example
  // programs reach Nova; the kit API + lesson in the system prompt are enough)
  if (original) {
    if (photos) {
      // user 2026-12-07: "it can make really good designs with images and nest
      // clip but now it doesn't add images" — a matching photo is the hero
      const markOnly = /^(logo|bizcard|card|business)/i.test(String(page.presetId ?? "")) || /\blogo\b/i.test(String(brief));
      parts.push(photos.length
        ? markOnly
          ? `PHOTOS FOR THIS BRIEF (optional for a logo / business card — usually leave them out) — use ONLY these keys:\n${photos.map((p) => `- ${p.key}: ${p.desc}`).join("\n")}`
          : `PHOTOS FOR THIS BRIEF — use ONLY these keys:\n${photos.map((p) => `- ${p.key}: ${p.desc}`).join("\n")}
This topic has matching photos: the design MUST feature one as a hero element. Use k.photo(key, x, y, w, h, { shape })
— the photo is cropped INSIDE a frame shape (a nested clip): "arch", "circle", "blob", "round", "pill" or "rect".
Good moves: a full-bleed photo with k.scrim behind the text, an arch or circle frame beside the headline, a split
layout (photo half / colour half), or a second smaller photo in a circle overlapping the first. Pick the key whose
description best matches the brief; tune the crop with focusX / focusY / zoom when the subject sits off-centre.`
        : `PHOTOS: no catalog photo matches this topic — design type-led / shape-led (gradients, colour blocks, k.icon(...), shapes); no k.photo(...).`);
    }
    if (icons?.length) parts.push(`ICONS that fit this brief (k.icon names): ${icons.join(", ")}. For a logo, build the mark from one of them (large, inside a circle or rounded square).`);
    parts.push(`Design an ORIGINAL layout for THIS brief — not a copy of any template. Choose the archetype that fits the message
(full-bleed photo + scrim, split photo/colour, arch frame, giant-type poster, colour-block, gradient + glow, card on
background, list/menu, ticket, editorial…), then build it step by step with the kit tools: background, shapes,
photo frames, text stacked with k.below, panels, badges, pills, icons. Every element is placed by your code.
STYLE — a plain design is a failed design. Commit to a clear look and show it in at least THREE of these:
- a strong background treatment (gradient, glow, colour block, full-bleed photo with scrim, two-tone split)
- a decorative layer (blobs, circles, arches, lines, dot grid, a big outlined number or letter, a frame)
- expressive type (huge headline ≥ k.u * 9 on social/posters, an accented word in colour or script, a tracked eyebrow)
- a focal shape (badge, sticker, ribbon, pill button, card with soft shadow)
- a confident palette from the catalog that fits the tone (never default greys)
Keep \`function build(w, h)\` and \`return k.build();\`.
${PLAN_STEP}`);
    return parts.join("\n\n");
  }
  if (adapt && examples.anchor) {
    parts.push(`TEMPLATE TO ADAPT — "${examples.anchor.name}" (${examples.anchor.presetId}). It is a finished, professional design:\n${fence(examples.anchor.source)}`);
    if (photos) {
      parts.push(photos.length
        ? `PHOTOS FOR THIS BRIEF — use ONLY these keys (the template's photos are about another topic):\n${photos.map((p) => `- ${p.key}: ${p.desc}`).join("\n")}`
        : `PHOTOS: no catalog photo matches this topic. REMOVE every k.photo(...) from the template (and anything only there to frame it) and fill the space with type, colour blocks, gradients, k.icon(...) or shapes instead.`);
    }
    if (icons?.length) parts.push(`ICONS that fit this brief (k.icon names): ${icons.join(", ")}. For a logo, build the mark from one of them (large, inside a circle or rounded square).`);
    parts.push(`Write the program for this brief by COPYING the template above and changing only what the brief needs:
- replace every piece of text with copy for this brief (use every given fact exactly; drop template text that doesn't apply)
- swap photo keys for catalog photos that match this topic (or remove a photo and its frame if nothing fits)
- change the palette/pair ids if the tone is different
- keep the structure, helpers, sizes and spacing; only adjust sizes or widths if a longer text would not fit
Keep \`function build(w, h)\` and \`return k.build();\`.
${PLAN_STEP}`);
    return parts.join("\n\n");
  }
  if (examples.anchor) {
    parts.push(`ANCHOR — the closest existing template ("${examples.anchor.name}", ${examples.anchor.presetId}). Adapt its structure if it fits; replace all copy, photos and colours:\n${fence(examples.anchor.source)}`);
  }
  for (const t of examples.inspiration ?? []) {
    parts.push(`INSPIRATION — "${t.name}" (${t.presetId}). Technique reference only:\n${fence(t.source)}`);
  }
  parts.push("Write the design program for this brief now.");
  return parts.join("\n\n");
}

/** Plan-then-code (ADAPT brains): a few lines of layout plan before the
 *  code. The server strips it from the user-facing reply (replyOf). */
export const PLAN_STEP = `Reply in this order:
1. One short sentence for the user.
2. "LAYOUT PLAN:" then 4–6 short lines: the page zones (top / middle / bottom, in % of the height), the ONE dominant
   element, every fact from the brief → the ONE element that shows it (each fact exactly once), the photo key and
   why it matches the topic (or "no photo"), and how the page is filled (no empty band, no empty card). Facts come
   only from the brief: never invent times, prices, dates or names to fill the template — drop its extra slots.
3. The full program in one \`\`\`js block, built exactly to that plan.`;

const mapBlock = (readout) => (readout && String(readout).trim()
  ? `WHAT YOUR CODE DREW (measured by the engine — trust these numbers over your intentions):\n${String(readout).trim()}`
  : "");

/** Follow-up after a failed run or gate. `readout`: what the run drew. */
export function repairTurn({ issues, error, readout = "" }) {
  if (error) {
    const where = error.line ? ` (line ${error.line})` : "";
    return `Your program did not run: ${error.kind} error${where}: ${error.message}\nReturn the complete corrected program.`;
  }
  return [
    `Your program ran, but Vectorline's quality gate found these problems:\n${issues}`,
    mapBlock(readout),
    "Fix every one of them (keep what already works; use the measured positions above — the L numbers are your program's lines) and return the complete corrected program.",
  ].filter(Boolean).join("\n\n");
}

/** Follow-up with the render image attached by the caller. `adapt`: the
 *  look step of a non-Claude brain — fix concrete defects only, don't
 *  restyle (open-ended art direction by weaker brains made designs worse). */
export function critiqueTurn({ readout = "", adapt = false } = {}) {
  const map = mapBlock(readout);
  if (adapt) {
    return [`Above is the render of your design (exactly what the user will see).`, map,
      `Look for CONCRETE defects only, using the render and the numbers: an empty or half-empty area, an empty card or box,
a fact printed twice, text that collides or nearly touches, elements that should line up but are a few px off, uneven
gaps in a list, a photo that doesn't match the topic, anything cut off or too small to read.
Do NOT restyle: keep the palette, fonts, concept and copy. If there is no real defect, reply with just: SHIP
Otherwise reply with one sentence naming what you fixed, then the complete corrected program.`].filter(Boolean).join("\n\n");
  }
  return [`Above is the render of your design (exactly what the user will see). Critique it as a strict senior art director:
hierarchy, layout and spacing, typography, colour, fit to the brief (all facts present), polish (photo crops, empty
areas, crowding, tiny text, alignment). If it is already excellent, reply with just: SHIP
Otherwise reply with one sentence naming the biggest improvement, then the complete improved program.`, map].filter(Boolean).join("\n\n");
}

/** First user turn of a follow-up EDIT: the program behind the canvas, the
 *  user's request, what they have selected and what they changed by hand. */
export function editTurn({ program, instruction, page, changes = "", selection = "", readout = "" }) {
  const parts = [];
  parts.push(`This program is the design currently on the user's canvas (${page.w} × ${page.h} px):\n${fence(program)}`);
  if (readout && String(readout).trim()) {
    parts.push(`THE CANVAS NOW — every object, where it is, and the line of the program above that drew it (measured by the engine):\n${String(readout).trim()}`);
  }
  if (changes && String(changes).trim()) {
    parts.push(`HAND CHANGES — the user edited the canvas by hand after this program ran. Write every one of them into the program and never undo them:\n${String(changes).trim()}`);
  }
  if (selection && String(selection).trim()) {
    parts.push(`SELECTED on the canvas (when the request says "this"/"it", it means these):\n${String(selection).trim()}`);
  }
  parts.push(`USER REQUEST:\n${String(instruction).trim()}`);
  parts.push(`Edit the program to do exactly what the request asks:
- change only what the request needs; keep the structure, copy, photos, palette and everything else as it is
- a vague request ("polish it", "make it better", "fix it") means: make the 1–3 changes that improve the design most
  (hierarchy, spacing, alignment, contrast, crowding), and keep the concept
- a big request (a new style, layout or concept) may rework the program, but keep every fact and the user's hand changes
- if the request needs no change at all, reply with one sentence and no program
Keep \`function build(w, h)\` and \`return k.build();\`. Reply with one short sentence saying what you changed, then the full program in one \`\`\`js block.`);
  return parts.join("\n\n");
}

/** Critique after an edit: did the request land, did anything get worse? */
export function editCritiqueTurn(instruction, { readout = "", adapt = false } = {}) {
  const ask = `Above is the render of the edited design (exactly what the user will see). The user asked: "${String(instruction).trim().slice(0, 600)}"`;
  const check = adapt
    ? `Check two things only: was the request done fully, and did the edit leave a CONCRETE defect (an empty area or card,
a fact printed twice, colliding or near-touching text, edges a few px off, uneven gaps, anything cut off)? Do not
restyle anything the user didn't ask about. If it is done and clean, reply with just: SHIP`
    : `Check it as a strict senior art director: was the request done fully, and did anything else get worse (spacing,
alignment, contrast, clipped or crowded text, hierarchy)? If it is done and excellent, reply with just: SHIP`;
  return [ask, mapBlock(readout), `${check}
Otherwise reply with one sentence naming the fix, then the complete improved program.`].filter(Boolean).join("\n\n");
}

/** The user-facing line of a reply: the text before the code, without the
 *  LAYOUT PLAN (working notes for the model, not for the user). */
export function replyOf(text) {
  const before = String(text ?? "").split("```")[0];
  return before.split(/\n?[ \t]*(?:\*\*)?[ \t]*(?:\d+\.[ \t]*)?"?LAYOUT PLAN\b/i)[0].replace(/^\s*1\.\s*/, "").trim().slice(0, 400);
}

/** The program from a reply: the last ```js/```javascript fence that defines build(). */
export function extractProgram(text) {
  const s = String(text ?? "");
  const fences = [...s.matchAll(/```(?:js|javascript|ts)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const withBuild = fences.filter((f) => /function\s+build\s*\(/.test(f));
  const pick = withBuild.length ? withBuild[withBuild.length - 1] : null;
  return pick ? pick.trim() + "\n" : null;
}

/** "SHIP" verdict from a critique reply (no program). */
export function isShip(text) {
  return /^\s*SHIP\b/i.test(String(text ?? "")) && !extractProgram(text);
}
