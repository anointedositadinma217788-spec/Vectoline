// ============================================================================
// kit.ts — Brand Kit (plan: docs/vectorline-feature-upgrades.md, Pick 2).
// A kit = a user-owned semantic palette (same role contract as tokens.ts),
// a preferred type pairing, and an optional one-line voice. The active kit
// registers its palette under the reserved token name "brand"
// (tokens.setBrandPalette), so the compose engine, variants, contrast checks
// and recipes consume it exactly like a stock palette — zero special cases
// downstream. Jimoo learns about it through the canvas summary (summary.ts).
//
// Kits are USER-OWNED context: Jimoo may use them freely but never edits a
// kit — same ownership rule the Layout Blueprint established for grids.
// ============================================================================

import { create } from "zustand";
import { uid } from "../canvas/types";
import { setBrandPalette, TYPE_PAIRS, type Palette } from "../layout/tokens";
import { contrastRatio } from "../ai/critic";
import { appStorage } from "../store/appStorage";

export interface BrandKit {
  id: string;
  name: string;
  palette: Palette;
  /** Preferred TYPE_PAIRS key ("grotesk", "editorial", …). */
  type: string;
  /** One-line tone hint passed to Jimoo ("friendly, no exclamation marks"). */
  voice?: string;
}

export const BRAND_KEY = "vectoline.brand.v1";
export const MAX_KITS = 12;

const HEX = /^#[0-9a-f]{6}$/i;
const ROLE_KEYS = ["ground", "surface", "ink", "muted", "accent", "accentInk"] as const;

/** Role contract from tokens.ts, enforced at creation time so every brand
 *  composition starts contrast-safe (same bar the stock palettes pass). */
export function paletteProblems(p: Palette): string[] {
  const out: string[] = [];
  for (const k of ROLE_KEYS) {
    if (!HEX.test(p[k] ?? "")) out.push(`${k} must be a hex colour like #1f6feb`);
  }
  if (out.length) return out;
  const need = (a: string, b: string, min: number, label: string) => {
    const r = contrastRatio(a, b);
    if (r !== null && r < min) out.push(`${label} contrast is ${r.toFixed(1)}:1 — needs ${min}:1`);
  };
  need(p.ink, p.ground, 4.5, "text on background");
  need(p.ink, p.surface, 4.5, "text on cards");
  need(p.accentInk, p.accent, 4.5, "text on accent");
  need(p.muted, p.ground, 3, "secondary text on background");
  return out;
}

function cleanKit(v: unknown): BrandKit | null {
  if (!v || typeof v !== "object") return null;
  const k = v as Partial<BrandKit>;
  if (typeof k.id !== "string" || !k.id || typeof k.name !== "string") return null;
  const p = k.palette as Partial<Palette> | undefined;
  if (!p || typeof p !== "object") return null;
  for (const key of ROLE_KEYS) if (!HEX.test(p[key] ?? "")) return null;
  return {
    id: k.id.slice(0, 16),
    name: (k.name || "brand").slice(0, 40),
    palette: {
      ground: p.ground!, surface: p.surface!, ink: p.ink!,
      muted: p.muted!, accent: p.accent!, accentInk: p.accentInk!,
      mood: typeof p.mood === "string" ? p.mood.slice(0, 80) : "the user's brand colours",
    },
    type: typeof k.type === "string" && TYPE_PAIRS[k.type] ? k.type : "grotesk",
    ...(typeof k.voice === "string" && k.voice.trim() ? { voice: k.voice.slice(0, 120) } : {}),
  };
}

interface BrandState {
  kits: BrandKit[];
  activeId: string | null;
  /** Save a new kit (validated; contrast problems reject unless `force`).
   *  Returns the kit or the problem list. */
  saveKit: (kit: Omit<BrandKit, "id"> & { id?: string }, force?: boolean) =>
    { ok: true; kit: BrandKit } | { ok: false; problems: string[] };
  removeKit: (id: string) => void;
  setActive: (id: string | null) => void;
}

const hasWindow = typeof window !== "undefined" && typeof localStorage !== "undefined";

function readStored(): { kits: BrandKit[]; activeId: string | null } {
  if (!hasWindow) return { kits: [], activeId: null };
  try {
    const raw = appStorage.getItem(BRAND_KEY);
    if (!raw) return { kits: [], activeId: null };
    const parsed = JSON.parse(raw) as { kits?: unknown[]; activeId?: unknown };
    const kits = (Array.isArray(parsed.kits) ? parsed.kits : [])
      .map(cleanKit)
      .filter((k): k is BrandKit => !!k)
      .slice(0, MAX_KITS);
    const activeId =
      typeof parsed.activeId === "string" && kits.some((k) => k.id === parsed.activeId)
        ? parsed.activeId
        : null;
    return { kits, activeId };
  } catch {
    return { kits: [], activeId: null };
  }
}

function persist(kits: BrandKit[], activeId: string | null) {
  if (!hasWindow) return;
  try {
    appStorage.setItem(BRAND_KEY, JSON.stringify({ version: 1, kits, activeId }));
  } catch {
    // private mode / quota: the kit still applies for this session
  }
}

/** Push the active palette into the token registry (compose reads it there). */
function syncTokens(kits: BrandKit[], activeId: string | null) {
  const kit = kits.find((k) => k.id === activeId) ?? null;
  setBrandPalette(kit ? kit.palette : null);
}

const initial = readStored();
syncTokens(initial.kits, initial.activeId);

export const useBrand = create<BrandState>((set, get) => ({
  kits: initial.kits,
  activeId: initial.activeId,

  saveKit: (kit, force) => {
    const cleaned = cleanKit({ ...kit, id: kit.id ?? uid() });
    if (!cleaned) return { ok: false, problems: ["those colours aren't valid hex values"] };
    const problems = paletteProblems(cleaned.palette);
    if (problems.length && !force) return { ok: false, problems };
    const kits = [...get().kits];
    const at = kits.findIndex((k) => k.id === cleaned.id);
    if (at >= 0) kits[at] = cleaned;
    else {
      if (kits.length >= MAX_KITS) return { ok: false, problems: [`brand limit reached (${MAX_KITS})`] };
      kits.push(cleaned);
    }
    const activeId = get().activeId ?? cleaned.id; // first kit activates itself
    set({ kits, activeId });
    persist(kits, activeId);
    syncTokens(kits, activeId);
    return { ok: true, kit: cleaned };
  },

  removeKit: (id) => {
    const kits = get().kits.filter((k) => k.id !== id);
    const activeId = get().activeId === id ? null : get().activeId;
    set({ kits, activeId });
    persist(kits, activeId);
    syncTokens(kits, activeId);
  },

  setActive: (id) => {
    const activeId = id !== null && get().kits.some((k) => k.id === id) ? id : null;
    set({ activeId });
    persist(get().kits, activeId);
    syncTokens(get().kits, activeId);
  },
}));

/** The active kit outside React (summary.ts, compose paths). */
export function activeBrand(): BrandKit | null {
  const s = useBrand.getState();
  return s.kits.find((k) => k.id === s.activeId) ?? null;
}
