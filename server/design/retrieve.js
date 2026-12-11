// ============================================================================
// retrieve.js — pick the template programs Jimoo learns from for one brief
// (Jimoo 3, tasks/plan-2026-11-05-jimoo-3.md §6). Pure and deterministic.
//
//   pickExamples(corpus, { brief, presetId }, { n = 3 }) -> { anchor, inspiration[] }
//
// corpus entries: { id, name, category, presetId, tags[], source }.
// Score = topic overlap (name/tags weighted, copy strings light) + format fit.
// The ANCHOR is the closest template (Jimoo may adapt it); INSPIRATION adds
// variety from other categories/formats so designs don't all look the same.
// ============================================================================

const STOP = new Set(
  "a an and the for of to in on at with by from my our your their is are be this that it as or me we us you make create design please need want some new give".split(" "),
);

// small synonym fan-out: brief words → corpus vocabulary
const SYN = {
  cafe: ["coffee"], coffee: ["cafe"], latte: ["coffee"], espresso: ["coffee"],
  gym: ["fitness", "workout"], fitness: ["gym"], workout: ["fitness", "gym"], crossfit: ["fitness"],
  wedding: ["invite", "bride", "marriage"], marriage: ["wedding"], bride: ["wedding"],
  sale: ["discount", "offer", "promo"], discount: ["sale"], promo: ["sale"], deal: ["sale"],
  restaurant: ["food", "menu", "dinner"], food: ["restaurant", "menu"], menu: ["restaurant", "food"], pizza: ["pizzeria", "food"], pizzeria: ["pizza"],
  realtor: ["estate", "house", "listing"], estate: ["house", "listing"], house: ["estate", "home"], home: ["house"], listing: ["estate"],
  concert: ["gig", "music", "festival"], gig: ["concert", "music"], band: ["music", "concert"], music: ["concert", "album"], dj: ["music", "party"],
  birthday: ["party"], party: ["birthday", "celebration"],
  launch: ["product", "announcement"], product: ["launch", "shop"], app: ["launch", "saas"],
  webinar: ["workshop", "event"], workshop: ["class", "course"], course: ["class", "workshop"], class: ["course"],
  yoga: ["wellness", "studio"], spa: ["beauty", "wellness"], salon: ["beauty", "hair"], beauty: ["skincare", "salon"],
  hiring: ["job", "career"], job: ["hiring"], resume: ["cv"], cv: ["resume"],
  podcast: ["episode", "audio"], youtube: ["thumbnail", "video"], thumbnail: ["youtube"],
  invoice: ["business"], letterhead: ["business"], card: ["business"], plumber: ["plumbing"], plumbing: ["plumber"], cleaning: ["cleaner"],
};

// page aspect (w / h) per preset — a different shape makes an example much less useful
const ASPECT = {
  sq: 1, portrait: 0.8, story: 0.5625, flyer: 0.707, a4: 0.707, a5: 0.704, a3: 0.707, letter: 0.773, poster: 0.707,
  bizcard: 1.75, link: 1.905, yt: 1.778, hd: 1.778, xhead: 3, fbcover: 2.7, logo: 1,
};

// words that name the FORMAT, not the topic (the preset already carries it)
const FORMAT_WORDS = new Set("flyer poster post card business story banner cover header thumbnail template design graphic instagram social square portrait print page".split(" "));

const FAMILY = {
  sq: "square", portrait: "portrait", story: "tall", flyer: "print", a4: "print", a5: "print", a3: "print", letter: "print", poster: "print",
  bizcard: "card", link: "wide", yt: "wide", hd: "wide", xhead: "banner", fbcover: "banner", logo: "square",
};

export function tokenize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

function expand(words) {
  const out = new Map();
  for (const w of words) {
    out.set(w, Math.max(out.get(w) ?? 0, 1));
    const stem = w.endsWith("s") && w.length > 3 ? w.slice(0, -1) : null;
    if (stem) out.set(stem, Math.max(out.get(stem) ?? 0, 1));
    for (const s of SYN[w] ?? SYN[stem] ?? []) out.set(s, Math.max(out.get(s) ?? 0, 0.9));
  }
  return out;
}

/** Index one corpus entry (cached on the entry object). */
function indexOf(t) {
  if (t.__idx) return t.__idx;
  const strong = new Set([...tokenize(t.name), ...(t.tags ?? []).flatMap(tokenize), ...tokenize(String(t.id).replace(/^[a-z]+-/, ""))]);
  const copy = new Set(
    [...String(t.source || "").matchAll(/"([^"\\]{3,80})"/g)]
      .map((m) => m[1])
      .filter((s) => /\s/.test(s) && !/^#|^[a-z]+$/.test(s))
      .flatMap(tokenize),
  );
  const idx = { strong, copy, cat: tokenize(t.category) };
  Object.defineProperty(t, "__idx", { value: idx, enumerable: false });
  return idx;
}

/** Rarity of each strong word across the corpus: "cleaning" beats "home". */
function idfOf(list) {
  const df = new Map();
  for (const t of list) for (const w of indexOf(t).strong) df.set(w, (df.get(w) ?? 0) + 1);
  const n = list.length;
  // normalised to 0..1: a word every template has ≈ 0, a one-off ≈ 1
  const top = Math.log(1 + n);
  return (w) => Math.log(1 + n / (1 + (df.get(w) ?? 0))) / top;
}

export function scoreTemplate(t, words, presetId, idf = () => 1) {
  const idx = indexOf(t);
  let s = 0;
  for (const [w, wt0] of words) {
    const wt = wt0 * (FORMAT_WORDS.has(w) ? 0.25 : 1);
    if (idx.strong.has(w)) s += 3 * wt * idf(w);
    else if (idx.copy.has(w)) s += 1 * wt;
    if (idx.cat.includes(w)) s += 1 * wt;
  }
  if (presetId) {
    if (t.presetId === presetId) s += 1.5;
    else if (FAMILY[t.presetId] && FAMILY[t.presetId] === FAMILY[presetId]) s += 0.75;
    const a = ASPECT[t.presetId], b = ASPECT[presetId];
    if (a && b) s -= 6 * Math.abs(Math.log(a / b)); // shape mismatch costs
  }
  return s;
}

/**
 * Best anchor + varied inspiration for a brief. Ties break by id so results
 * are stable. With no topical match the anchor is the best format match.
 */
export function pickExamples(corpus, { brief, presetId } = {}, { n = 3 } = {}) {
  const list = Array.isArray(corpus) ? corpus.filter((t) => t && typeof t.source === "string" && t.source.length) : [];
  if (!list.length) return { anchor: null, inspiration: [] };
  const words = expand(tokenize(brief));
  const idf = idfOf(list);
  const ranked = list
    .map((t) => ({ t, s: scoreTemplate(t, words, presetId, idf), topic: scoreTemplate(t, words, null, idf) }))
    .sort((a, b) => b.s - a.s || String(a.t.id).localeCompare(String(b.t.id)));
  const anchor = ranked[0].t;
  const inspiration = [];
  const usedCats = new Set([anchor.category]);
  // prefer other categories first (variety), then anything else that scores
  // inspiration ranks by TOPIC (any format): a cleaning ad still teaches a
  // cleaning flyer; ties fall back to the format-aware order
  const byTopic = ranked.slice(1).filter((r) => r.topic > 0).sort((a, b) => b.topic - a.topic || b.s - a.s);
  const pool = [...byTopic, ...ranked.slice(1).filter((r) => !(r.topic > 0))];
  for (const pass of [0, 1]) {
    for (const { t } of pool) {
      if (inspiration.length >= n - 1) break;
      if (inspiration.includes(t)) continue;
      if (pass === 0 && usedCats.has(t.category)) continue;
      inspiration.push(t);
      usedCats.add(t.category);
    }
  }
  return { anchor, inspiration, topicMatch: ranked[0].topic > 2 };
}

// ---------------------------------------------------------------------------
// Photo + icon suggestions for one brief (weaker brains pick wrong photos when
// handed all 96; a short, topic-matched list — or an explicit "none fit" —
// fixes most of their brief-fit misses, measured 2026-11-05).

// photo-only synonyms (kept out of template matching, which was measured without them)
const PHOTO_SYN = {
  jazz: ["concert"], quartet: ["concert"], chef: ["food", "restaurant"], kitchen: ["food", "restaurant"],
  garden: ["flowers", "nature"], landscaping: ["nature"], lawn: ["nature"], cleaning: ["interior"], croissant: ["bakery"], croissants: ["bakery"],
};

const PHOTO_NOISE = new Set("photo photography image picture selective focus shallow depth field closeup close up view white black".split(" "));

/** Parse the "## Photos" section of kit-catalog.txt: key | tag | colour | description. */
export function parsePhotoCatalog(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const m = /^(\w+\d) \| (\w+) \| #\w+ \| (.*)$/.exec(line.trim());
    if (m) out.push({ key: m[1], tag: m[2], desc: m[3] });
  }
  return out;
}

/** Up to n photos whose tag/description match the brief's topic (none when nothing fits). */
export function suggestPhotos(photos, brief, n = 5) {
  const base = tokenize(brief).filter((w) => !PHOTO_NOISE.has(w));
  const words = expand(base);
  for (const w of base) for (const s of PHOTO_SYN[w] ?? []) words.set(s, Math.max(words.get(s) ?? 0, 0.9));
  const scored = photos.map((p) => {
    const tag = new Set(tokenize(p.tag));
    const desc = new Set(tokenize(p.desc).filter((w) => !PHOTO_NOISE.has(w)));
    let s = 0;
    for (const [w, wt] of words) {
      if (tag.has(w)) s += 3 * wt;
      else if (desc.has(w)) s += 1 * wt;
    }
    return { p, s };
  });
  return scored.filter((x) => x.s >= 1.5).sort((a, b) => b.s - a.s || a.p.key.localeCompare(b.p.key)).slice(0, n).map((x) => x.p);
}

const ICON_WORDS = {
  clock: "time hours open daily am pm schedule", calendar: "date day saturday sunday monday weekend event june july", pin: "address street road lane location venue square park",
  phone: "call phone", mail: "email mail newsletter", truck: "delivery shipping ship", heart: "love wedding care health heart",
  star: "review rating stars best", leaf: "garden eco green plant fern nature landscaping organic", home: "house home realty estate listing cleaning",
  cart: "shop store sale buy order", gift: "gift free bonus birthday", shield: "insurance secure safety law legal licensed",
  globe: "travel world global tour", user: "team hiring job career client", spark: "new launch magic clean sparkle", play: "video youtube podcast watch",
  check: "included guarantee certified free", search: "find search", "arrow-right": "register book signup",
};

/** Icon names (k.icon) relevant to the brief. */
export function suggestIcons(brief, n = 4) {
  const words = new Set(expand(tokenize(brief)).keys());
  return Object.entries(ICON_WORDS)
    .map(([icon, ws]) => [icon, ws.split(" ").filter((w) => words.has(w)).length])
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([icon]) => icon);
}
