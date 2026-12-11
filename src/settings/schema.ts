// Settings schema: every user setting is declared ONCE here. The page, the
// search, validation, reset and persistence are all driven from this list,
// so adding a setting is one entry. Defaults reproduce the app's behaviour
// before settings existed — nothing changes until the user changes it.
import { DEFAULT_FONT, FONTS } from "../canvas/text";

export type SectionId =
  | "appearance" | "canvas" | "tools" | "text" | "snapping" | "eyedropper" | "photos" | "jimoo" | "storage" | "advanced";

export const SECTIONS: { id: SectionId; label: string; blurb: string }[] = [
  { id: "appearance", label: "Appearance", blurb: "Theme, accent colour and motion" },
  { id: "canvas", label: "Canvas", blurb: "Grid and transform behaviour" },
  { id: "tools", label: "Tools & defaults", blurb: "What new shapes start with" },
  { id: "text", label: "Text", blurb: "Defaults for new text" },
  { id: "snapping", label: "Snapping & guides", blurb: "Smart guides, grids and node snapping" },
  { id: "eyedropper", label: "Eyedropper", blurb: "How colour picking behaves" },
  { id: "photos", label: "Photos", blurb: "Unsplash stock photo behaviour" },
  { id: "jimoo", label: "Jimoo AI", blurb: "Which AI model designs for you" },
  { id: "storage", label: "Storage", blurb: "Space your projects use, and clear cache" },
  { id: "advanced", label: "Advanced", blurb: "Back up, restore and reset settings" },
];

/** The values, with their defaults. Keys are "section.name". */
export const DEFAULTS = {
  "appearance.theme": "light" as "system" | "dark" | "light",
  "appearance.accent": "" as string, // "" = the theme's own cyan
  "appearance.homeMotion": "full" as "full" | "once" | "off",
  "appearance.motion": "subtle" as "subtle" | "playful" | "off",

  "canvas.grid": true,
  "canvas.gridStrength": 100,
  "canvas.rotateStep": 15,
  "canvas.rulers": "auto" as "auto" | "on" | "off",
  "canvas.wheel": "auto" as "auto" | "zoom" | "pan",

  "tools.fill": "#111214",
  "tools.stroke": "#00f0ff",
  "tools.strokeWidth": 2,
  "tools.opacity": 100,
  "tools.rectRx": 0,
  "tools.polySides": 6,
  "tools.starPoints": 5,
  "tools.spiralTurns": 3,
  "tools.eraserSize": 14,
  "tools.nudge": 1,
  "tools.nudgeBig": 8,

  "text.font": DEFAULT_FONT as string,
  "text.size": 32,

  "snap.objects": true,
  "snap.page": true,
  "snap.grid": true,
  "snap.spacing": true,
  "snap.guides": true,
  "snap.move": true,
  "snap.tolerance": 6,
  "snap.shiftGrid": 8,
  "snap.nodes": true,

  "eye.size": "1" as "1" | "3" | "5",
  "eye.afterPick": "stay" as "stay" | "move",
  "eye.copyHex": false,

  "photos.placement": "behind" as "behind" | "top",
  "photos.bgQuality": "auto" as "auto" | "best" | "fast",
  "jimoo.studio": true,
  "jimoo.engine": "studio" as "v2" | "studio",
  "advanced.perfMeter": false,
};

export type Settings = typeof DEFAULTS;
export type SettingKey = keyof Settings;

interface Base {
  key: SettingKey;
  section: SectionId;
  label: string;
  help?: string;
  /** extra words the search should match */
  keywords?: string;
}
export interface ToggleDef extends Base { type: "toggle" }
export interface NumberDef extends Base { type: "number"; min: number; max: number; step: number; unit?: string }
export interface ChoiceDef extends Base { type: "choice"; options: { value: string; label: string }[] }
export interface ColorDef extends Base { type: "color"; allowDefault?: string; presets?: string[] }
export type SettingDef = ToggleDef | NumberDef | ChoiceDef | ColorDef;

const HEX6 = /^#[0-9a-f]{6}$/i;

export const SETTINGS: SettingDef[] = [
  // ---------------------------------------------------------- appearance --
  { key: "appearance.theme", section: "appearance", type: "choice", label: "Theme", help: "System follows your OS light/dark setting.", keywords: "dark light mode",
    options: [{ value: "system", label: "System" }, { value: "dark", label: "Dark" }, { value: "light", label: "Light" }] },
  { key: "appearance.accent", section: "appearance", type: "color", label: "Accent colour", help: "Recolours selection, active states and highlights across the app.", keywords: "brand cyan highlight",
    allowDefault: "Default violet", presets: ["#7955e7", "#3cc8e8", "#22c55e", "#f59e0b", "#ef4f6a", "#ec4899", "#3b82f6"] },
  { key: "appearance.motion", section: "appearance", type: "choice", label: "Canvas motion", help: "How objects feel while you move, resize and undo: Subtle lifts, settles and glides; Playful adds a gentle tilt and bounce. Off follows your system's reduce-motion setting too.", keywords: "animation feel spring tilt smooth",
    options: [{ value: "subtle", label: "Subtle" }, { value: "playful", label: "Playful" }, { value: "off", label: "Off" }] },
  { key: "appearance.homeMotion", section: "appearance", type: "choice", label: "Homepage animations", help: "The hero's entrance and the drawn spectrum underline.", keywords: "motion animation hero",
    options: [{ value: "full", label: "Always" }, { value: "once", label: "Once per session" }, { value: "off", label: "Off" }] },

  // -------------------------------------------------------------- canvas --
  { key: "canvas.grid", section: "canvas", type: "toggle", label: "Dot grid", help: "The dotted workspace behind the page.", keywords: "dots background" },
  { key: "canvas.gridStrength", section: "canvas", type: "number", label: "Grid strength", min: 10, max: 200, step: 5, unit: "%", keywords: "dots opacity" },
  { key: "canvas.rulers", section: "canvas", type: "choice", label: "Rulers", help: "Rulers along the canvas edges; drag from one to place a guide. Auto hides them on phones. Shift+R toggles.", keywords: "ruler guides measure alignment",
    options: [{ value: "auto", label: "Auto" }, { value: "on", label: "Always" }, { value: "off", label: "Off" }] },
  { key: "canvas.wheel", section: "canvas", type: "choice", label: "Scroll wheel", help: "Auto: trackpad scrolling pans and a mouse wheel zooms. Ctrl/⌘ + scroll and pinch always zoom.", keywords: "trackpad mouse scroll pan zoom",
    options: [{ value: "auto", label: "Auto" }, { value: "zoom", label: "Always zoom" }, { value: "pan", label: "Always pan" }] },
  { key: "canvas.rotateStep", section: "canvas", type: "number", label: "Shift-rotate step", help: "Angle steps while rotating with Shift held.", min: 1, max: 90, step: 1, unit: "°", keywords: "rotation snap angle" },

  // --------------------------------------------------------------- tools --
  { key: "tools.fill", section: "tools", type: "color", label: "Default fill", help: "Colour of new shapes. Updates when you pick a colour with nothing selected." },
  { key: "tools.stroke", section: "tools", type: "color", label: "Default stroke", help: "Outline colour of new shapes and lines." },
  { key: "tools.strokeWidth", section: "tools", type: "number", label: "Default stroke width", min: 0, max: 64, step: 0.5, unit: "px" },
  { key: "tools.opacity", section: "tools", type: "number", label: "Default opacity", min: 0, max: 100, step: 1, unit: "%" },
  { key: "tools.rectRx", section: "tools", type: "number", label: "Rectangle corner radius", min: 0, max: 500, step: 1, unit: "px", keywords: "rounded" },
  { key: "tools.polySides", section: "tools", type: "number", label: "Polygon sides", min: 3, max: 24, step: 1 },
  { key: "tools.starPoints", section: "tools", type: "number", label: "Star points", min: 3, max: 24, step: 1 },
  { key: "tools.spiralTurns", section: "tools", type: "number", label: "Spiral turns", min: 1, max: 12, step: 0.5 },
  { key: "tools.eraserSize", section: "tools", type: "number", label: "Eraser size", min: 4, max: 200, step: 1, unit: "px" },
  { key: "tools.nudge", section: "tools", type: "number", label: "Arrow-key nudge", help: "How far arrow keys move a selection.", min: 0.1, max: 20, step: 0.1, unit: "px", keywords: "keyboard move" },
  { key: "tools.nudgeBig", section: "tools", type: "number", label: "Shift + arrow nudge", min: 1, max: 100, step: 1, unit: "px", keywords: "keyboard move" },

  // ---------------------------------------------------------------- text --
  { key: "text.font", section: "text", type: "choice", label: "Default font", options: FONTS.map((f) => ({ value: f.key, label: f.label })), keywords: "typeface family" },
  { key: "text.size", section: "text", type: "number", label: "Default size", min: 4, max: 400, step: 1, unit: "px", keywords: "font size" },

  // ------------------------------------------------------------ snapping --
  { key: "snap.objects", section: "snapping", type: "toggle", label: "Snap to objects", help: "Smart tool: edges and centres of other objects.", keywords: "smart guides align" },
  { key: "snap.page", section: "snapping", type: "toggle", label: "Snap to page", help: "Smart tool: page edges and centre.", keywords: "smart guides" },
  { key: "snap.grid", section: "snapping", type: "toggle", label: "Snap to layout grid", help: "Smart tool: columns, margin and baselines (when the layout guides are on).", keywords: "smart guides columns baseline" },
  { key: "snap.spacing", section: "snapping", type: "toggle", label: "Snap to equal spacing", help: "Smart tool: match gaps between neighbours.", keywords: "smart guides distribute gap" },
  { key: "snap.move", section: "snapping", type: "toggle", label: "Snap while moving", help: "The Move tool snaps to other objects, the page and equal spacing, like the Smart tool. Hold Ctrl/⌘ while dragging to move freely.", keywords: "magnet align canva smart guides" },
  { key: "snap.guides", section: "snapping", type: "toggle", label: "Snap to ruler guides", help: "Moving, resizing and drawing snap to the guides you placed from the rulers.", keywords: "ruler guide magnet align" },
  { key: "snap.tolerance", section: "snapping", type: "number", label: "Snap pull distance", help: "How close (on screen) before a guide grabs.", min: 2, max: 20, step: 1, unit: "px", keywords: "magnet strength smart" },
  { key: "snap.shiftGrid", section: "snapping", type: "number", label: "Ctrl/⌘+Shift-drag grid", help: "Grid size used when dragging with Ctrl/⌘ and Shift held (Shift alone locks the axis).", min: 1, max: 100, step: 1, unit: "px", keywords: "move magnetic" },
  { key: "snap.nodes", section: "snapping", type: "toggle", label: "Node snapping", help: "Node tool: snap points to the grid and other nodes.", keywords: "path bezier" },

  // ---------------------------------------------------------- eyedropper --
  { key: "eye.size", section: "eyedropper", type: "choice", label: "Sample size", help: "Average a block of pixels to smooth photos and edges.", keywords: "pick colour",
    options: [{ value: "1", label: "1 px" }, { value: "3", label: "3×3" }, { value: "5", label: "5×5" }] },
  { key: "eye.afterPick", section: "eyedropper", type: "choice", label: "After a pick", keywords: "tool switch",
    options: [{ value: "stay", label: "Keep eyedropper" }, { value: "move", label: "Back to Move" }] },
  { key: "eye.copyHex", section: "eyedropper", type: "toggle", label: "Copy hex to clipboard", help: "Every picked colour is also copied as #rrggbb.", keywords: "clipboard" },

  // -------------------------------------------------------------- photos --
  { key: "photos.placement", section: "photos", type: "choice", label: "Clicked photos go", help: "Dragged photos always land where you drop them.", keywords: "unsplash insert layer",
    options: [{ value: "behind", label: "Behind text" }, { value: "top", label: "On top" }] },
  // --------------------------------------------------------------- jimoo --
  { key: "jimoo.studio", section: "jimoo", type: "toggle", label: "Jimoo Studio (beta)", help: "Design new pages by writing code (Orion 2.0m Pro, Pro and 1.5m). Slower but far better results.", keywords: "ai code program quality orion pro claude gemini openai beta" },
  { key: "jimoo.engine", section: "jimoo", type: "choice", label: "Design engine", help: "Creative Engine v2: Jimoo directs, Vectorline's layout engine explores dozens of layouts and keeps the best (fast, one small AI call). Studio: the AI writes the whole design as code.", keywords: "creative engine v2 blueprint layout search studio code",
    options: [{ value: "v2", label: "Creative Engine v2" }, { value: "studio", label: "Studio (code)" }] },
  { key: "advanced.perfMeter", section: "advanced", type: "toggle", label: "Show performance meter", help: "A small corner readout: frame times, input lag and re-renders of the last drag, resize or rotate.", keywords: "fps speed lag debug frames" },
  { key: "photos.bgQuality", section: "photos", type: "choice", label: "Background remover",
    help: "Runs on your device; nothing is uploaded. Best (115 MB, one-time) cuts out anything — people, products, food, animals; quickest with a good GPU. Fast (13–26 MB) is only made for people. Auto uses Best on computers and Fast on phones.",
    keywords: "remove background cut out transparent ai model",
    options: [{ value: "auto", label: "Auto" }, { value: "best", label: "Best quality" }, { value: "fast", label: "Fast (people)" }] },
];

export const SETTING_BY_KEY: Record<string, SettingDef> = Object.fromEntries(SETTINGS.map((s) => [s.key, s]));

/** A valid value for `def`, or undefined (caller falls back to the default). */
export function coerce(def: SettingDef, v: unknown): Settings[SettingKey] | undefined {
  switch (def.type) {
    case "toggle":
      return typeof v === "boolean" ? v : undefined;
    case "number": {
      if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
      const clamped = Math.min(def.max, Math.max(def.min, v));
      const steps = Math.round((clamped - def.min) / def.step);
      return Math.round((def.min + steps * def.step) * 1000) / 1000;
    }
    case "choice":
      return typeof v === "string" && def.options.some((o) => o.value === v) ? v : undefined;
    case "color":
      if (v === "" && def.allowDefault) return "";
      return typeof v === "string" && HEX6.test(v) ? v.toLowerCase() : undefined;
  }
}

/** Full settings from untrusted stored data: unknown keys dropped, bad values
 *  replaced by defaults. Never throws. */
export function loadValues(raw: unknown): Settings {
  const out = { ...DEFAULTS } as Record<string, unknown>;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const def = SETTING_BY_KEY[k];
      if (!def) continue;
      const c = coerce(def, v);
      if (c !== undefined) out[k] = c;
    }
  }
  return out as Settings;
}

/** Only the values that differ from defaults (what gets saved / exported). */
export function changedValues(s: Settings): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(DEFAULTS) as SettingKey[]) {
    if (s[k] !== DEFAULTS[k]) out[k] = s[k];
  }
  return out as Partial<Settings>;
}

/** Search: label, help, keywords and section name, every word must match. */
export function matchSetting(def: SettingDef, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const section = SECTIONS.find((s) => s.id === def.section)?.label ?? "";
  const hay = `${def.label} ${def.help ?? ""} ${def.keywords ?? ""} ${section}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
