// knowledge/assets.ts — resolve the blueprint's imagery to catalog photo keys
// (PDF §03 "resolve asset keys from the catalog"). Same idea as the server's
// suggestPhotos (retrieve.js), on the kit's own catalog, client-side.
import { PHOTOS, type KitPhoto } from "../../../canvas/templates/kit/index";

export const ASSETS_VERSION = 1;

const SYN: Record<string, string[]> = {
  latte: ["coffee"], cafe: ["coffee"], espresso: ["coffee"], croissant: ["bakery"], croissants: ["bakery"], bread: ["bakery"], pastry: ["bakery"],
  gym: ["fitness"], workout: ["fitness"], run: ["fitness"], runner: ["fitness"], race: ["fitness"], marathon: ["fitness"], "10k": ["fitness"],
  festival: ["concert"], fest: ["concert"], music: ["concert"], gig: ["concert"], band: ["concert"], jazz: ["concert"], dj: ["party"],
  cleaning: ["interior", "house"], clean: ["interior"], home: ["house", "interior"], realty: ["house"], estate: ["house"],
  yoga: ["yoga"], meditation: ["yoga"], wellness: ["yoga"], spa: ["beauty"], salon: ["beauty"], skincare: ["beauty"],
  kayak: ["beach", "travel"], coast: ["beach"], tour: ["travel"], tours: ["travel"], hike: ["nature"], garden: ["nature", "flowers"], lawn: ["nature"],
  webinar: ["workspace", "office"], freelancers: ["workspace"], hiring: ["office"], designer: ["workspace"], startup: ["office"],
  pizzeria: ["pizza"], restaurant: ["restaurant", "food"], dinner: ["restaurant"], menu: ["food"], tiny: ["house"], cabin: ["house"],
  sneaker: ["sneakers"], shoes: ["sneakers"], fashion: ["fashion"], clothing: ["fashion"], boutique: ["fashion"], sale: ["fashion"],
  wedding: ["wedding"], florist: ["flowers"], city: ["city"], gallery: ["interior"], sculpture: ["texture"],
};
const NOISE = new Set("photo photography image picture selective focus shallow depth field closeup close view white black with and the of a in on".split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !NOISE.has(w));

/** Catalog photos for the subject + brief, best first (empty = no good match). */
export function photosFor(subject: string, brief: string, n = 4): KitPhoto[] {
  const want = new Map<string, number>();
  // the director's imagery words weigh more than the brief's incidental ones ("City 10K")
  const add = (text: string, wt: number) => {
    for (const w of words(text)) {
      want.set(w, Math.max(want.get(w) ?? 0, wt));
      for (const s of SYN[w] ?? []) want.set(s, Math.max(want.get(s) ?? 0, wt * 0.9));
    }
  };
  add(brief, subject.trim() ? 0.6 : 1);
  add(subject, 1);
  return PHOTOS.map((p) => {
    const tag = new Set(words(p.tag));
    const alt = new Set(words(p.alt));
    let s = 0;
    for (const [w, wt] of want) s += tag.has(w) ? 3 * wt : alt.has(w) ? wt : 0;
    return { p, s };
  })
    .filter((x) => x.s >= 2.6)
    .sort((a, b) => b.s - a.s || a.p.key.localeCompare(b.p.key))
    .slice(0, n)
    .map((x) => x.p);
}

/** a dark photo needs light type over it, a light one dark type */
export const photoIsDark = (p: KitPhoto) => {
  const c = p.color;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
};
