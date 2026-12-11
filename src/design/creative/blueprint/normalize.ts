// ============================================================================
// blueprint/normalize.ts — turn whatever the director model returned into a
// valid Blueprint (PDF §03 "normalize; reject invented prices/dates; preserve
// exact copy"). Never throws: bad fields fall back to the offline reading of
// the brief (fromBrief.ts), so a weak or broken model answer still designs.
// ============================================================================
import {
  ASYMMETRY, BACKGROUNDS, BLUEPRINT_VERSION, DENSITIES, DOMINANTS, ENERGIES, EXPRESSIONS, FAMILIES, FORMATS,
  HEADLINE_TREATMENTS, IMAGE_ROLES, MOODS, MOTIFS, ROLES,
  type Blueprint, type BlueprintContent, type Format,
} from "./schema";
import { blueprintFromBrief, quotesOf } from "./fromBrief";
import { tidyContent } from "./tidy";

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v.trim().toLowerCase()) ? (v.trim().toLowerCase() as T) : d);
const manyOf = <T extends string>(list: readonly T[], v: unknown, max: number): T[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => (typeof x === "string" ? x.trim().toLowerCase() : "")).filter((x): x is T => (list as readonly string[]).includes(x)))].slice(0, max) : [];

const clean = (s: string) => s.replace(/\s+/g, " ").replace(/^["'“”\s]+|["'“”\s]+$/g, "").trim();
function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const s = clean(String(v));
  return s ? s.slice(0, max) : undefined;
}
function list(v: unknown, maxItems: number, maxLen: number): string[] | undefined {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\s*[;\n]\s*/) : [];
  const out = [...new Set(arr.map((x) => str(x, maxLen)).filter((x): x is string => !!x))].slice(0, maxItems);
  return out.length ? out : undefined;
}

// ---------- facts: a number, URL or email the brief never said is invented ----------
const digitRuns = (s: string) => s.match(/\d+/g) ?? [];
const webTokens = (s: string) => (s.toLowerCase().match(/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[\w/-]*)?|[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []).filter((t) => /[a-z]/.test(t) && /\.[a-z]{2,}/.test(t));

/** true when every number / URL / email in `s` appears in the brief */
export function factsGrounded(s: string, brief: string): boolean {
  const runs = new Set(digitRuns(brief));
  const briefDigits = brief.replace(/\D+/g, " ");
  for (const d of digitRuns(s)) if (!runs.has(d) && !briefDigits.includes(d)) return false;
  const low = brief.toLowerCase();
  for (const t of webTokens(s)) if (!low.includes(t.replace(/\/$/, ""))) return false;
  return true;
}

export interface NormalizeResult { blueprint: Blueprint; warnings: string[] }

/** Normalize a director answer (parsed JSON, or a JSON string) against the brief. */
export function normalizeBlueprint(raw: unknown, brief: string, format: Format): NormalizeResult {
  const warnings: string[] = [];
  const base = blueprintFromBrief(brief, format);
  let r: unknown = raw;
  if (typeof raw === "string") {
    r = parseJsonLoose(raw);
    if (r == null) warnings.push("director reply was not JSON: used the offline reading of the brief");
  }
  if (!isObj(r)) return { blueprint: base, warnings: warnings.length ? warnings : ["no blueprint: used the offline reading of the brief"] };

  // ---- content: exact copy, grounded facts
  const c = isObj(r.content) ? r.content : {};
  const content: BlueprintContent = {
    brand: str(c.brand, 60), eyebrow: str(c.eyebrow, 40), headline: str(c.headline, 90) ?? base.content.headline,
    subhead: str(c.subhead, 140), body: str(c.body, 220), items: list(c.items, 6, 40), offer: str(c.offer, 60),
    details: list(c.details, 4, 60), cta: str(c.cta, 60), contact: list(c.contact, 3, 60),
  };
  for (const key of Object.keys(content) as (keyof BlueprintContent)[]) {
    const v = content[key];
    if (v == null) { delete content[key]; continue; }
    if (Array.isArray(v)) {
      const kept = v.filter((x) => factsGrounded(x, brief));
      if (kept.length < v.length) warnings.push(`dropped invented ${key}: ${v.filter((x) => !kept.includes(x)).join(" | ")}`);
      if (kept.length) (content as unknown as Record<string, unknown>)[key] = kept;
      else delete content[key];
    } else if (!factsGrounded(v, brief)) {
      warnings.push(`dropped invented ${key}: ${v}`);
      if (key === "headline") content.headline = base.content.headline;
      else delete content[key];
    }
  }
  // the brief's quoted line is the headline (exact copy wins over paraphrase)
  const quotes = quotesOf(brief);
  if (quotes.length) {
    const all = JSON.stringify(content).toLowerCase();
    if (!all.includes(quotes[0].toLowerCase())) {
      warnings.push(`headline restored to the brief's words: "${quotes[0]}"`);
      if (!content.subhead && content.headline) content.subhead = content.headline;
      content.headline = quotes[0];
    }
  }
  // facts the model left out but the brief states (phones, URLs, prices) come back
  // — only HARD facts (a number, URL or email) whose digits / address the model's copy lacks
  const said = JSON.stringify(content).toLowerCase();
  const saidDigits = new Set(said.match(/\d+/g) ?? []);
  for (const key of ["contact", "details"] as const) {
    for (const v of base.content[key] ?? []) {
      const hard = /\d|@|\.[a-z]{2,}/i.test(v);
      const covered = said.includes(v.toLowerCase()) || ((v.match(/\d+/g) ?? []).length > 0 && (v.match(/\d+/g) ?? []).every((d) => saidDigits.has(d)) && !webTokens(v).some((t) => !said.includes(t)));
      if (hard && !covered) {
        content[key] = [...(content[key] ?? []), v].slice(0, key === "contact" ? 3 : 4);
        warnings.push(`restored a fact from the brief: ${v}`);
      }
    }
  }
  // a CTA carrying a fact ("Call 555-0142") replaces a fact-free one ("Call now")
  const bc = base.content.cta;
  if (bc && /\d|@|\.[a-z]{2,}/i.test(bc) && !JSON.stringify(content).toLowerCase().includes(bc.toLowerCase())) {
    const digits = bc.match(/\d+/g) ?? [];
    const now = JSON.stringify(content).toLowerCase();
    const covered = digits.length > 0 && digits.every((d) => now.includes(d)) && !webTokens(bc).some((t) => !now.includes(t));
    if (!covered) {
      if (!content.cta || !/\d|@|\.[a-z]{2,}/i.test(content.cta)) content.cta = bc;
      else content.contact = [...(content.contact ?? []), bc].slice(0, 3);
      warnings.push(`restored a fact from the brief: ${bc}`);
    }
  }
  if (base.content.offer && !said.includes(base.content.offer.toLowerCase()) && !content.offer) content.offer = base.content.offer;

  // ---- direction
  const d = isObj(r.direction) ? r.direction : {};
  const mood = manyOf(MOODS, d.mood, 3);
  const comp = isObj(r.composition) ? r.composition : {};
  const typo = isObj(r.typography) ? r.typography : {};
  const col = isObj(r.colors) ? r.colors : {};
  const img = isObj(r.imagery) ? r.imagery : {};
  const primary = typeof col.primary === "string" && /^#[0-9a-f]{6}$/i.test(col.primary.trim()) ? col.primary.trim().toLowerCase() : undefined;
  const families = manyOf(FAMILIES, comp.families, 3);
  const bp: Blueprint = {
    version: BLUEPRINT_VERSION,
    format: oneOf(FORMATS, r.format, format),
    message: str(r.message, 200) ?? base.message,
    content: tidyContent(content, brief, quotes),
    direction: {
      mood: mood.length ? mood : base.direction.mood,
      energy: oneOf(ENERGIES, d.energy, base.direction.energy),
      density: oneOf(DENSITIES, d.density, base.direction.density),
      dominant: oneOf(DOMINANTS, d.dominant, base.direction.dominant),
    },
    composition: {
      families: families.length ? families : base.composition.families,
      asymmetry: oneOf(ASYMMETRY, comp.asymmetry, base.composition.asymmetry),
      imageRole: oneOf(IMAGE_ROLES, comp.imageRole, base.composition.imageRole),
    },
    typography: {
      headline: oneOf(HEADLINE_TREATMENTS, typo.headline, base.typography.headline),
      expression: oneOf(EXPRESSIONS, typo.expression, base.typography.expression),
    },
    colors: { background: oneOf(BACKGROUNDS, col.background, base.colors.background), ...(primary ? { primary } : base.colors.primary ? { primary: base.colors.primary } : {}) },
    imagery: { subject: str(img.subject, 60) ?? base.imagery.subject },
    motifs: (() => { const m = manyOf(MOTIFS, r.motifs, 2); return m.length || Array.isArray(r.motifs) ? m : base.motifs; })(),
    ...(Array.isArray(r.locks) ? { locks: manyOf(ROLES, r.locks, ROLES.length) } : {}),
  };
  return { blueprint: bp, warnings };
}

/** First JSON object in a model reply (fenced or bare); null when none parses. */
export function parseJsonLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  if (start < 0) return null;
  // walk to the matching brace (strings aware)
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
      try { return JSON.parse(src); } catch { /* fall through: strip // comments and trailing commas */ }
      try { return JSON.parse(src.replace(/\/\/[^\n"]*$/gm, "").replace(/,\s*([}\]])/g, "$1")); } catch { return null; }
    }
  }
  return null;
}
