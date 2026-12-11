// ============================================================================
// offline.js — deterministic brief → compose spec (plan-jimoo-2, Pillar D).
//
//   composeFromBrief(text) -> { presetId, spec } | null
//   styleHint(text)        -> short prompt line ("" when not a design ask)
//
// Used two ways:
//  1. Offline brain: when no provider is available the mock answers a design
//     ask with setPage + compose, so quota exhaustion still yields a real,
//     on-brief design instead of a canned poster.
//  2. Live hint: the same layout/palette/type pick rides in the prompt as a
//     suggested starting point (~30 tokens) the model may override.
// Pure, no network, never throws.
// ============================================================================

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";

const FORMATS = [
  { re: /\blogo\b|wordmark|monogram/i, presetId: "logo", layout: "mark", kind: "logo" },
  { re: /business card|visiting card|name card/i, presetId: "bizcard", layout: "card", kind: "card" },
  { re: /\bstory\b|\breels?\b/i, presetId: "story", layout: "split", kind: "social" },
  { re: /youtube|thumbnail/i, presetId: "yt", layout: "sidebar", kind: "social" },
  { re: /facebook cover|fb cover|cover photo/i, presetId: "fbcover", layout: "sidebar", kind: "social" },
  { re: /twitter|x header|linkedin banner/i, presetId: "xhead", layout: "sidebar", kind: "social" },
  { re: /instagram|social|linkedin|post\b/i, presetId: "sq", layout: "split", kind: "social" },
  { re: /poster|gig|concert|festival|fest\b|exhibit|movie|film|launch/i, presetId: "poster", layout: "bold", kind: "poster" },
  { re: /flyer|leaflet|brochure|open house|sale|coupon|service/i, presetId: "flyer", layout: "band", kind: "flyer" },
];

// keyword → [palette, type]; first match wins, so specific beats generic
const MOODS = [
  // 2026 set first: they are the more specific asks
  [/\bzine\b|streetwear|skate|punk|thrift|indie (?:brand|label|launch)/i, "brutal-yellow", "impact"],
  [/\bai\b|saas|software|crypto|web3|app launch|platform launch/i, "aurora", "retro-tech"],
  [/riso|print fair|vinyl|record (?:store|fair)|letterpress/i, "risograph", "contrast"],
  [/matcha|\btea\b|vegan|plant-based|sustainab|eco\b|zero waste/i, "matcha-sage", "serif-grotesk"],
  [/chocolate|cocoa|interior|furniture|ceramic/i, "mocha-cream", "editorial"],
  [/skincare|skin care|serum|minimal wellness|retreat/i, "cloud-dancer", "serif-grotesk"],
  [/birthday|party|carnival|kids party|pop-?up/i, "dopamine", "grotesk"],
  [/y2k|gadget|hardware|headphone|wearable|robot/i, "chrome-ice", "retro-tech"],
  [/magazine|book launch|author|lecture|podcast|culture|talk series/i, "ink-paper", "serif-grotesk"],
  [/jazz|blues|wine|evening|gala|romantic/i, "plum-peach", "editorial"],
  [/gallery|exhibit|art\b|sculpture|museum|minimal/i, "cream-black", "editorial"],
  [/law|legal|attorney|finance|account|insur|plumb|electric|repair|hvac/i, "steel-blue", "impact"],
  [/gym|fitness|sport|run\b|10k|marathon|crossfit/i, "charcoal-lime", "condensed"],
  [/yoga|spa|wellness|garden|landscap|organic|plant/i, "forest-cream", "editorial"],
  [/dental|dentist|clinic|health|medical|vet\b|pet/i, "slate-mint", "grotesk"],
  [/kayak|coast|beach|travel|surf|sea|ocean/i, "ocean-sand", "grotesk"],
  [/coffee|cafe|bookshop|bookstore|outdoor|hike/i, "olive-bone", "classic"],
  [/bakery|croissant|\bcakes?\b|cupcake|beauty|salon|\bnails?\b/i, "berry-blush", "friendly"],
  [/pizza|craft|artisan|pottery|bbq|restaurant/i, "terracotta-sand", "editorial"],
  [/tutor|school|kids|education|learn|academy|camp/i, "sky-sun", "grotesk"],
  [/music|fest|concert|club|dj|night|sci-?fi|tech|ai\b|launch|earbud|app\b/i, "electric-night", "condensed"],
  [/fashion|boutique|clothing|style/i, "rose-noir", "condensed"],
  [/sale|discount|% off|deal/i, "mono-red", "impact"],
  [/hiring|job|career|webinar|corporate|startup/i, "navy-coral", "swiss"],
  [/luxury|premium|gold|hotel/i, "midnight-gold", "editorial"],
  [/clean|home|real estate|open house|realt/i, "navy-coral", "grotesk"],
  [/photo|wedding|architect|studio/i, "cream-black", "editorial"],
  [/chef|dining|kitchen/i, "midnight-gold", "editorial"],
  [/summer|fresh|juice|ice cream/i, "citrus-pop", "grotesk"],
];

// content → layout (posters, flyers and social only); first match wins
const LAYOUT_MOODS = [
  [/\bzine\b|streetwear|skate|punk|thrift|indie (?:brand|label|launch)/i, "brutal"],
  [/\bai\b|saas|software|crypto|web3|app launch|platform launch/i, "aurora"],
  [/magazine|book launch|author|lecture|podcast|culture|talk series/i, "magazine"],
  [/\bmenu\b|features|pricing|specs|bundle|what'?s included/i, "bento"],
];

function uniq(xs) {
  return [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
}

/** Brand: capitalised run after "for" (e.g. "flyer for TrueFlow Plumbing"). */
function brandOf(text) {
  const m = /\bfor\s+((?:(?:[A-Z][\w'’]*|&)\s?){1,5})/.exec(text);
  return m ? m[1].trim().replace(/\s*&$/, "").replace(/\s+(?:a|an|the)$/i, "") : "";
}

export function composeFromBrief(raw) {
  try {
    const text = String(raw || "").trim();
    if (!text) return null;
    const fmt = FORMATS.find((f) => f.re.test(text));
    if (!fmt && !/design|make|create|build/i.test(text)) return null;
    const format = fmt || FORMATS[FORMATS.length - 1];
    const mood = MOODS.find(([re]) => re.test(text));
    const quotes = [...text.matchAll(/["“]([^"”]{2,120})["”]/g)].map((m) => m[1]);
    const brand = brandOf(text);
    const emails = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
    const urls = (text.match(/\b[\w-]+\.(?:com|co|io|org|edu|live|fit|vet|pizza|yoga|law|photo|studio|kitchen|net|app)(?:\/[\w/-]*)?\b/gi) || []).filter((u) => !emails.some((e) => e.includes(u)));
    const phones = text.match(/(?:\+\d{1,3}\s)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])?\b\d{3}[\s.-]\d{4}\b/g) || [];
    const handles = (text.match(/(?<![\w.])@\w{2,}/g) || []);
    const percent = /\b(\d{1,3}%)\s*(off)?/i.exec(text);
    const price = /\$\s?\d[\d,.]*/.exec(text);
    const dates = text.match(new RegExp(`\\b(?:${MONTHS})[a-z]*\\.?\\s+\\d{1,2}(?:\\s*[–-]\\s*(?:(?:${MONTHS})[a-z]*\\.?\\s+)?\\d{1,2})?\\b`, "gi")) || [];
    const times = text.match(/\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b(?:\s*[–-]\s*\d{1,2}(?::\d{2})?\s?(?:am|pm))?/gi) || [];
    const days = text.match(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/gi) || [];
    const place = /\b(?:at|@)\s+((?:the\s+)?[A-Z][\w'’]*(?:\s+[A-Z][\w'’]*){0,3})/.exec(text);
    // list after a label: "Services: a, b, c." / "Classes: ..."
    const listM = /\b(?:services|classes|menu|features|includes|offering|courses)\s*:\s*([^.\n]+)/i.exec(text);
    const items = listM ? listM[1].split(/,|·|\band\b/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 40).slice(0, 5) : [];

    const title = quotes[0] || brand || text.split(/[.:\n]/)[0].replace(/^(make|design|create|build)( me)?( a| an)?\s+/i, "").slice(0, 60);
    const details = uniq([...days, ...dates, ...times, place ? place[1] : ""]).slice(0, 4).join(" · ");
    const contact = uniq([...phones, ...urls, ...emails, ...handles]).slice(0, 3).join(" · ");
    const offer = percent ? `${percent[1]}${percent[2] ? " off" : ""}` : price && !/\$\s?\d{3},\d{3}/.test(price[0]) ? price[0] : "";
    const ctaVerb = /ticket/i.test(text) ? "Tickets" : /book|appointment|session/i.test(text) ? "Book" : /order/i.test(text) ? "Order" : /register|sign up/i.test(text) ? "Register" : /apply/i.test(text) ? "Apply" : phones.length ? "Call" : "Visit";
    const ctaTarget = ctaVerb === "Call" ? phones[0] : urls[0] || phones[0] || "";
    const spec = {
      layout: /jazz|gallery|exhibit|invitation|wedding/i.test(text) && format.kind === "poster" ? "frame"
        : (format.kind === "poster" || format.kind === "flyer" || format.kind === "social") && LAYOUT_MOODS.find(([re]) => re.test(text))?.[1]
          || format.layout,
      palette: mood ? mood[1] : "ink-paper",
      type: mood ? mood[2] : "grotesk",
      title,
    };
    if (format.kind === "logo") {
      spec.title = brand || title;
      spec.mark = "circle";
      const tag = /,\s*(an?\s+[^.]{3,60})/i.exec(text);
      if (tag) spec.subtitle = tag[1].replace(/^an?\s+/i, "");
    } else if (format.kind === "card") {
      const who = /card for\s+((?:[A-Z][\w'’.]*\s?){1,4})/.exec(text);
      spec.title = who ? who[1].trim().replace(/,$/, "") : title;
      const role = /,\s*([^.,]{3,60}?)(?:\.|$)/.exec(text);
      if (role) spec.subtitle = role[1].trim();
      if (contact) spec.contact = contact;
      spec.mark = "none";
    } else {
      if (brand && brand !== title) spec.kicker = brand;
      if (quotes[1]) spec.subtitle = quotes[1];
      else if (details) spec.subtitle = details;
      if (quotes[1] && details) spec.body = details;
      if (items.length) spec.items = items;
      if (offer) spec.badge = offer;
      if (ctaTarget) spec.cta = `${ctaVerb} ${ctaTarget}`.slice(0, 60);
      const rest = uniq([...phones, ...urls, ...emails, ...handles].filter((c) => c !== ctaTarget)).slice(0, 3);
      if (rest.length) spec.contact = rest.join(" · ");
      if (format.kind === "social" || format.layout === "split") spec.art = "shape";
    }
    return { presetId: format.presetId, spec };
  } catch {
    return null;
  }
}

/** Suggested starting style for the live model (never mandatory). */
export function styleHint(text) {
  const r = composeFromBrief(text);
  if (!r) return "";
  return `STYLE START (suggestion — override when the brief calls for it): setPage ${r.presetId}; compose layout ${r.spec.layout}, palette ${r.spec.palette}, type ${r.spec.type}.`;
}

// ---------------------------------------------------------------------------
// Offline EDITS on a composed design (no provider): turn simple requests into
// compose patches the client merges onto CANVAS.composition. Anything we
// can't parse returns null so the caller can say so honestly.
// ---------------------------------------------------------------------------
const DARK = ["midnight-gold", "electric-night", "charcoal-lime", "plum-peach", "rose-noir", "aurora"];
const LIGHT = ["ink-paper", "forest-cream", "ocean-sand", "citrus-pop", "slate-mint", "navy-coral", "sky-sun", "steel-blue", "cloud-dancer", "matcha-sage", "chrome-ice"];
const SLOT_WORDS = [
  [/button|cta|call to action/i, "cta"],
  // subtitle first: "subtitle"/"subheading" contain "title"/"heading"
  [/subtitle|tagline|subheading|sub-heading|slogan/i, "subtitle"],
  [/\bheadline\b|\btitle\b|\bheading\b/i, "title"],
  [/kicker|eyebrow|brand/i, "kicker"],
  [/badge|sticker|seal|offer/i, "badge"],
  [/footer/i, "footer"],
  [/contact|phone|email|website|url|address/i, "contact"],
  [/body|description|paragraph/i, "body"],
];

export function editFromRequest(raw, canvas) {
  try {
    const text = String(raw || "");
    const comp = canvas && canvas.composition;
    if (!comp || typeof comp !== "object") return null;
    const slot = (SLOT_WORDS.find(([re]) => re.test(text)) || [])[1];
    // double quotes anywhere; a single quote only opens after a space/start
    // and closes before a space/punctuation, so contractions ("can't ... it's")
    // never read as a quoted value
    const quoted = /["“]([^"”]{1,80})["”]/.exec(text) || /(?:^|\s)['‘]([^'’]{1,80})['’](?=\s|[.,!?;:]|$)/.exec(text);
    if (/\b(remove|delete|drop|get rid of)\b/i.test(text) && slot && slot !== "title") {
      return { reply: `Removed the ${slot} (offline edit).`, actions: [{ op: "compose", remove: [slot] }] };
    }
    if (quoted) {
      const target = slot || (comp.subtitle ? "footer" : "subtitle");
      return { reply: `Set the ${target} to "${quoted[1]}" (offline edit).`, actions: [{ op: "compose", [target]: quoted[1] }] };
    }
    if (/\b(dark|darker|night)\b/i.test(text)) {
      const pick = DARK.find((p) => p !== comp.palette) || DARK[0];
      return { reply: `Switched to the darker ${pick} palette (offline edit).`, actions: [{ op: "compose", palette: pick }] };
    }
    if (/\b(light|lighter|brighter)\b/i.test(text)) {
      const pick = LIGHT.find((p) => p !== comp.palette) || LIGHT[0];
      return { reply: `Switched to the lighter ${pick} palette (offline edit).`, actions: [{ op: "compose", palette: pick }] };
    }
    if (/\b(layout|different|another|alternative|rearrange)\b/i.test(text)) {
      const order = ["band", "bold", "split", "bento", "magazine", "brutal", "aurora", "stack", "frame", "sidebar"];
      const next = order[(order.indexOf(comp.layout) + 1) % order.length];
      return { reply: `Tried the ${next} layout (offline edit).`, actions: [{ op: "compose", layout: next }] };
    }
    return null;
  } catch {
    return null;
  }
}
