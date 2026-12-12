// ============================================================================
// blueprint/fromBrief.ts — the offline creative director: a deterministic
// reading of the brief into a Blueprint. It is the fallback when the model
// call fails or answers badly, and the baseline the model has to beat.
// Copy is cut from the brief verbatim, never rewritten.
// ============================================================================
import { tidyContent } from "./tidy";
import { BLUEPRINT_VERSION, type Blueprint, type BlueprintContent, type FamilyId, type Format, type HeadlineTreatment, type Mood, type Motif } from "./schema";

export function quotesOf(brief: string): string[] {
  return [...brief.matchAll(/["“]([^"“”]{2,140})["”]/g)].map((m) => m[1].trim()).filter(Boolean);
}

const PHONE_RE = /(?:\+?\d{1,2}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\b\d{3}[\s.-]\d{4}\b/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,10}(?:\/[\w/-]*)?(?![\w@])/g;
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY = "(?:mon|tue|wed|thu|fri|sat|sun)(?:day|s|nesday|rsday|urday)?";
const WHEN_RE = new RegExp(`\\b(?:${MONTH}\\b|${DAY}\\b|\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)\\b|today only|daily|tonight|weekends?|\\d{4}\\b)`, "i");
const WHERE_RE = /\b(?:street|st|avenue|ave|road|rd|square|park|gallery|hall|room|center|centre|venue|lane|plaza)\b/i;
const AT_RE = /\bat (?:the )?[A-Z]/;
const OFFER_RE = /\d+\s?%\s?off|\$\s?\d|\bfree\b|\bsale\b|\bdiscount\b|\bbogo\b|half price/i;
const CTA_RE = /^(?:call|register|book|tickets?|apply|order|shop|visit|join|sign up|rsvp|reserve|link in bio|available|get|download|learn more|watch)/i;

const MOOD_WORDS: [RegExp, Mood[]][] = [
  [/\b(?:jazz|lounge|wine|cocktail|velvet)\b/i, ["elegant", "dramatic"]],
  [/\b(?:fest|festival|concert|gig|dj|party|live music|rave|noise)\b/i, ["energetic", "bold"]],
  [/\b(?:yoga|spa|wellness|meditation|calm|still)\b/i, ["calm", "natural"]],
  [/\b(?:clean\w*|plumb\w*|repairs?|insurance|law|accounting|consulting|services?|vet|clinic|tutor\w*|realty|agent)\b/i, ["professional", "friendly"]],
  [/\b(?:sci-?fi|film|movie|cinemas?|orbital|space)\b/i, ["dramatic", "techy"]],
  [/\b(?:earbuds?|launch|tech|app|software|device|ai|wireless)\b/i, ["minimal", "techy"]],
  [/\b(?:art|gallery|exhibition|sculpture|museum)\b/i, ["minimal", "elegant"]],
  [/\b(?:run|race|marathon|fitness|gym|sports?|10k)\b/i, ["energetic", "bold"]],
  [/\b(?:coffee|cafe|latte|bakery|bread|croissants?|brunch|pizza\w*)\b/i, ["warm", "friendly"]],
  [/\b(?:webinar|course|workshop|hiring|jobs?|career|business)\b/i, ["professional", "minimal"]],
  [/\b(?:kayak|hike|tours?|travel|coast|beach|nature|garden\w*|lawn)\b/i, ["natural", "energetic"]],
  [/\b(?:kids|birthday|toys?|candy|fun)\b/i, ["playful", "friendly"]],
  [/\b(?:luxury|gala|wedding|jewel\w*|perfume|boutique)\b/i, ["luxury", "elegant"]],
  [/\b(?:sale|deal|flash)\b|% off/i, ["energetic", "bold"]],
  [/\b(?:vintage|retro|80s|70s)\b/i, ["retro", "warm"]],
];

const HEADLINE_FOR: Record<Mood, HeadlineTreatment> = {
  bold: "heavy-condensed", energetic: "heavy-condensed", dramatic: "heavy-condensed", calm: "elegant-serif", elegant: "elegant-serif",
  luxury: "elegant-serif", playful: "friendly-rounded", friendly: "friendly-rounded", warm: "classic-serif", natural: "classic-serif",
  minimal: "geometric-bold", professional: "geometric-bold", techy: "tech-wide", retro: "classic-serif",
};

const STOP = new Set("a an and the for of to in on at with by from my our your their is are be this that it as or me we us you make create design please need want new give flyer poster post instagram story square linkedin style facebook cover youtube thumbnail video titled called announcing only every time all".split(" "));

/** Split the brief into fact-sized segments (sentences, clauses, list parts). */
function segments(brief: string): string[] {
  return brief
    .replace(/["“][^"“”]*["”]/g, (m) => m.replace(/[.:—–·,]/g, (c) => `\u0000${c.charCodeAt(0)}\u0000`))
    .split(/\s*(?:\.\s+|\s[—–·|]\s|;\s*|\n)\s*|(?<=["”])\s+(?=[A-Z])/)
    // oxlint-disable-next-line no-control-regex -- \u0000 wraps punctuation protected inside quotes (set two lines up)
    .map((s) => s.replace(/\u0000(\d+)\u0000/g, (_, c) => String.fromCharCode(Number(c))).trim().replace(/\.$/, ""))
    .filter(Boolean);
}

export function brandOf(brief: string): string | undefined {
  // only the lead clause names the client ("Flyer for Still Water Yoga — …"), never "City 10K for Kids"
  const lead = brief.split(/[:"“—–]|\.\s/)[0];
  const m = lead.match(/\b(?:for|from)\s+(?:a |an |the )?((?:[A-Z0-9][\w'’&-]*(?:\.\w+)*)(?:\s+(?:&\s+)?(?:[A-Z0-9][\w'’&-]*(?:\.\w+)*|of|and|for))*)/);
  if (!m) return undefined;
  const name = m[1].replace(/\s+(?:of|and|for)$/i, "").replace(/[.,:]+$/, "").trim();
  if (/^(?:a|an|the|instagram|linkedin|facebook|youtube|design|flyer|poster)$/i.test(name)) return undefined;
  return name.length >= 2 && name.length <= 48 ? name : undefined;
}

export function blueprintFromBrief(brief: string, format: Format): Blueprint {
  const quotes = quotesOf(brief);
  const content: BlueprintContent = { headline: "" };
  const brand = brandOf(brief);
  if (brand) content.brand = brand;

  // contacts
  const contact = new Set<string>();
  for (const m of brief.match(PHONE_RE) ?? []) contact.add(m.trim());
  for (const m of brief.match(EMAIL_RE) ?? []) contact.add(m.trim());
  for (const m of brief.match(URL_RE) ?? []) if (!/@/.test(m) && ![...contact].some((c) => c.includes(m))) contact.add(m.replace(/\.$/, ""));

  const details: string[] = [];
  const items: string[] = [];
  let offer: string | undefined;
  let cta: string | undefined;
  let tagline: string | undefined;
  const leftovers: string[] = [];
  const segs = segments(brief);
  segs.forEach((seg, i) => {
    let s = seg;
    // the "Design a flyer for X" lead clause carries no copy of its own
    if (i === 0) {
      const lead = s.match(/^(?:(?:please\s+)?(?:design|make|create)\s+)?(?:an?\s+)?[\w\s-]*?\b(?:flyer|poster|post|story|thumbnail|cover|banner|ad)\b(?:\s+(?:for|announcing|about))?[^:"“]*[:]?\s*/i);
      if (lead) s = s.slice(lead[0].length).trim();
      if (brand && s.startsWith(brand)) s = s.slice(brand.length).replace(/^[\s:,—-]+/, "").trim();
    }
    if (!s) return;
    const label = s.match(/^(services|classes|menu|features|speakers|lineup|includes|programs?|options|flavors|sizes|tours)\s*:\s*(.+)$/i);
    if (label) {
      for (const it of label[2].split(/\s*(?:,|&|\band\b)\s*/)) if (it.trim()) items.push(it.trim().replace(/\.$/, ""));
      return;
    }
    s = s.replace(/^headline\s*:\s*/i, "");
    const tag = s.match(/^(?:tagline|slogan|subtitle)\s*:\s*(.+)$/i);
    if (tag) { tagline = tag[1].replace(/^["“]|["”]$/g, "").trim(); return; }
    const stripped = s.replace(/["“][^"“”]*["”]/g, "").replace(/^[\s:,—-]+|[\s:,—-]+$/g, "").trim();
    if (!stripped) return;
    if ([...contact].some((c) => stripped.includes(c)) && CTA_RE.test(stripped)) { cta = stripped; return; }
    if ([...contact].some((c) => stripped === c)) return;
    if (CTA_RE.test(stripped)) { cta = stripped; return; }
    if (OFFER_RE.test(stripped) && stripped.length <= 50 && !offer) { offer = stripped; return; }
    if (WHEN_RE.test(stripped) || WHERE_RE.test(stripped) || AT_RE.test(stripped)) {
      for (const part of stripped.split(/\s*,\s*(?=[A-Z0-9])/)) {
        if (!part) continue;
        // a title-like part with no date/place in it ("City 10K for Kids") is copy, not a detail
        if (!WHEN_RE.test(part) && !WHERE_RE.test(part) && !AT_RE.test(part) && !details.length && !quotes.length) leftovers.push(part);
        else details.push(part);
      }
      return;
    }
    // comma list of short items ("24/7 emergency service, licensed & insured, fixed upfront prices")
    const parts = stripped.split(/\s*,\s*/);
    if (parts.length >= 3 && parts.every((p) => p.length <= 32)) { items.push(...parts); return; }
    leftovers.push(stripped);
  });

  // headline: the brief's quoted line; else the client's name; else its first free line
  let atName: string | undefined;
  if (!quotes.length && !brand && !leftovers.length) atName = brief.match(/\bat ((?:[A-Z][\w'’&-]*)(?:\s+(?:&\s+)?[A-Z][\w'’&-]*)*)/)?.[1];
  const firstFree = (segs[0] ?? "").replace(/^[^:]*\b(?:flyer|poster|post|story|thumbnail|cover|banner|ad)\b[^:]*:\s*/i, "").split(/\s*,\s*/)[0];
  const saleLed = !quotes.length && !!offer && /\b(?:sale|flash|deal|% off|discount|clearance)\b/i.test(brief);
  content.headline = quotes[0] ?? (saleLed ? offer! : undefined) ?? brand ?? atName ?? leftovers.shift() ?? (firstFree || brief.slice(0, 60));
  if (saleLed) { offer = undefined; if (!brand && atName) content.brand = atName; }
  if (saleLed && !content.brand) { const at = brief.match(/\bat ((?:[A-Z][\w'’&-]*)(?:\s+(?:&\s+)?[A-Z][\w'’&-]*)*)/)?.[1]; if (at) content.brand = at; }
  if (content.headline === brand && quotes.length === 0) delete content.brand;
  const sub = tagline ?? quotes[1] ?? leftovers.shift();
  if (sub && sub !== content.headline) content.subhead = sub;
  if (leftovers.length) content.body = leftovers.join(". ").slice(0, 200);
  if (items.length) content.items = [...new Set(items)].slice(0, 6);
  if (offer) content.offer = offer;
  const dets = [...new Set(details)].filter((d) => d !== content.headline && ![...contact].includes(d));
  if (dets.length) content.details = dets.slice(0, 4);
  // a CTA that only repeats a contact is dropped (the contact line carries it)
  if (cta) content.cta = cta;
  const contacts = [...contact].filter((c) => !(cta && cta.includes(c))).slice(0, 3);
  if (contacts.length) content.contact = contacts;

  // direction from topic words
  const moods: Mood[] = [];
  for (const [re, ms] of MOOD_WORDS) if (re.test(brief)) for (const m of ms) if (!moods.includes(m)) moods.push(m);
  if (!moods.length) moods.push("bold", "friendly");
  const mood = moods.slice(0, 3);
  const energy = mood.some((m) => m === "energetic" || m === "bold" || m === "playful") ? "high" : mood.some((m) => m === "calm" || m === "elegant" || m === "luxury" || m === "minimal") ? "low" : "medium";
  const dark = mood.some((m) => m === "dramatic" || m === "techy" || m === "luxury") || /night|neon|noir|dark/i.test(brief);
  const facts = (content.items?.length ?? 0) + (content.details?.length ?? 0) + (content.contact?.length ?? 0);
  const words = (brief.toLowerCase().match(/[a-z][a-z'-]+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 2);
  const families: FamilyId[] = energy === "high" ? ["typeled", "diagonal", "overlap"] : mood.includes("elegant") || mood.includes("minimal") ? ["editorial", "asymmetric", "overlap"] : ["asymmetric", "editorial", "modular"];
  const motifs: Motif[] = energy === "high" ? ["sticker"] : mood.includes("calm") || mood.includes("natural") ? ["blob"] : ["rule"];
  return {
    version: BLUEPRINT_VERSION,
    format,
    content: tidyContent(content, brief, quotes),
    message: `${content.headline}${content.offer ? ` — ${content.offer}` : ""}`.slice(0, 200),
    direction: { mood, energy, density: facts >= 7 ? "dense" : facts <= 2 ? "airy" : "balanced", dominant: energy === "high" ? "type" : "balanced" },
    composition: { families, asymmetry: energy === "low" ? "subtle" : "strong", imageRole: "hero" },
    typography: { headline: HEADLINE_FOR[mood[0]], expression: energy === "high" ? "oversized" : energy === "low" ? "quiet" : "standard" },
    colors: { background: dark ? "dark" : "light" },
    imagery: { subject: [...new Set(words)].slice(0, 6).join(" ") },
    motifs,
  };
}

/** The blueprint format for a page (aspect decides; preset ids help). */
export function formatOf(page: { w: number; h: number; presetId?: string }): Format {
  const id = page.presetId ?? "";
  if (id === "poster" || id === "a3") return "poster";
  if (id === "flyer" || id === "a4" || id === "a5" || id === "letter") return "flyer";
  const r = page.w / page.h;
  if (r >= 1.6) return "banner";
  if (/^(sq|portrait|story|link|yt)$/.test(id)) return "social";
  return r < 0.8 ? "flyer" : "social";
}
