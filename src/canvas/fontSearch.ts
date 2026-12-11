// Font picker search: filter by category and name, best matches first.
import { FONTS, type FontCategory, type FontDef } from "./text";

// words people search with that name a category rather than a font
const CAT_WORDS: Record<string, FontCategory> = {
  sans: "sans", "sans-serif": "sans", serif: "serif", display: "display", headline: "display",
  script: "handwriting", handwriting: "handwriting", handwritten: "handwriting", cursive: "handwriting",
  mono: "mono", monospace: "mono", code: "mono",
};

/** Filter + rank: name prefix beats a word prefix beats anywhere; ties
 *  keep catalog (popularity) order. */
export function searchFonts(query: string, cat: FontCategory | "all", fonts: FontDef[] = FONTS): FontDef[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wantCat = words.map((w) => CAT_WORDS[w]).find(Boolean);
  const nameWords = words.filter((w) => !CAT_WORDS[w]);
  const pool = fonts.filter((f) => (cat === "all" || f.category === cat) && (!wantCat || f.category === wantCat));
  if (!nameWords.length) return pool;
  const joined = nameWords.join(" ");
  const scored: [FontDef, number][] = [];
  for (const f of pool) {
    const name = f.label.toLowerCase();
    if (!nameWords.every((w) => name.includes(w))) continue;
    const score = name.startsWith(joined) ? 0 : name.split(/\s+/).some((p) => p.startsWith(nameWords[0])) ? 1 : 2;
    scored.push([f, score]);
  }
  return scored.sort((a, b) => a[1] - b[1]).map(([f]) => f);
}
