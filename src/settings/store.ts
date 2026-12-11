// Settings store: validated values (schema.ts), saved as only-what-changed
// under one localStorage key, migrated from the older scattered keys, and
// applied live by whoever reads them (bridge.ts + components).
import { create } from "zustand";
import {
  DEFAULTS, SETTING_BY_KEY, changedValues, coerce, loadValues,
  type SectionId, type SettingKey, type Settings,
} from "./schema";

export const SETTINGS_KEY = "vectoline.settings.v1";
const LEGACY_THEME_KEY = "gimoo.theme.v1";
const SAVE_MS = 250;

interface SettingsFile {
  app: "vectoline";
  kind: "settings";
  version: 1;
  values: Partial<Settings>;
}

type StorageLike = Pick<Storage, "getItem">;

/** Saved settings from `storage` (exported for tests). Never throws. */
export function readStoredSettings(storage: StorageLike): Settings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { values?: unknown };
      return loadValues(parsed?.values);
    }
    // first run with settings: carry over the old standalone theme choice
    const legacy = storage.getItem(LEGACY_THEME_KEY);
    return loadValues(legacy === "dark" || legacy === "light" ? { "appearance.theme": legacy } : {});
  } catch {
    return { ...DEFAULTS };
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave(values: Settings) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, values: changedValues(values) }));
    } catch {
      // private mode / quota: settings still apply for this session
    }
  }, SAVE_MS);
}

/** Write pending changes now (page unload). */
export function flushSettings() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, values: changedValues(useSettings.getState().values) }));
  } catch {
    // ignore
  }
}

interface SettingsState {
  values: Settings;
  /** Set one setting; invalid values are rejected (returns false). */
  set: <K extends SettingKey>(key: K, value: Settings[K]) => boolean;
  /** Reset the given keys (all when omitted) to defaults. */
  reset: (keys?: SettingKey[]) => void;
  /** Settings file (export) for the current values. */
  exportFile: () => SettingsFile;
  /** Apply a settings file; returns how many values were applied, or an error. */
  importFile: (text: string) => { ok: true; applied: number; skipped: number } | { ok: false; error: string };

  // page UI (not persisted)
  open: boolean;
  section: SectionId;
  openSettings: (section?: SectionId) => void;
  closeSettings: () => void;
}

const hasWindow = typeof window !== "undefined" && typeof localStorage !== "undefined";

export const useSettings = create<SettingsState>((set, get) => ({
  values: hasWindow ? readStoredSettings(localStorage) : { ...DEFAULTS },

  set: (key, value) => {
    const def = SETTING_BY_KEY[key];
    if (!def) return false;
    const c = coerce(def, value);
    if (c === undefined) return false;
    if (get().values[key] === c) return true;
    const values = { ...get().values, [key]: c } as Settings;
    set({ values });
    scheduleSave(values);
    return true;
  },

  reset: (keys) => {
    const values = { ...get().values } as Record<string, unknown>;
    for (const k of keys ?? (Object.keys(DEFAULTS) as SettingKey[])) values[k] = DEFAULTS[k];
    set({ values: values as Settings });
    scheduleSave(values as Settings);
  },

  exportFile: () => ({ app: "vectoline", kind: "settings", version: 1, values: changedValues(get().values) }),

  importFile: (text) => {
    if (typeof text !== "string" || text.length > 200_000) return { ok: false, error: "that file is too large to be a settings file" };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: "that file isn't valid JSON" };
    }
    const f = parsed as Partial<SettingsFile> | null;
    if (!f || typeof f !== "object" || f.app !== "vectoline" || f.kind !== "settings" || !f.values || typeof f.values !== "object") {
      return { ok: false, error: "that isn't a Vectorline settings file" };
    }
    // a settings file describes a complete setup: unspecified keys = default
    const entries = Object.entries(f.values as Record<string, unknown>);
    const applied = entries.filter(([k, v]) => SETTING_BY_KEY[k] && coerce(SETTING_BY_KEY[k], v) !== undefined).length;
    const values = loadValues(f.values);
    set({ values });
    scheduleSave(values);
    return { ok: true, applied, skipped: entries.length - applied };
  },

  open: false,
  section: "appearance",
  openSettings: (section) => set((s) => ({ open: true, section: section ?? s.section })),
  closeSettings: () => set({ open: false }),
}));

if (hasWindow) {
  window.addEventListener("beforeunload", flushSettings);
  // iOS never fires beforeunload for a backgrounded tab: flush when hidden
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushSettings();
  });
}

/** Read one setting outside React. */
export function setting<K extends SettingKey>(key: K): Settings[K] {
  return useSettings.getState().values[key];
}
