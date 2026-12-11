// Settings ↔ app bridge. Some settings mirror live editor state the rest of
// the app already reads (default fill, tool options, snapping, eyedropper):
// those sync BOTH ways, so a colour picked with nothing selected or a corner
// radius typed in the options bar is remembered, and a change on the
// Settings page takes effect instantly. Equality checks stop ping-pong.
import { useDoc } from "../store/doc";
import { useSettings } from "./store";
import type { SettingKey, Settings } from "./schema";

type Doc = ReturnType<typeof useDoc.getState>;

interface Link {
  key: SettingKey;
  read: (d: Doc) => unknown; // doc → setting value (undefined = don't sync this value)
  patch: (v: never, d: Doc) => Partial<Doc>; // setting value → doc patch
}

const HEX6 = /^#[0-9a-f]{6}$/i;
const hexOnly = (v: unknown) => (typeof v === "string" && HEX6.test(v) ? v.toLowerCase() : undefined);

const opt = (key: SettingKey, name: keyof Doc["toolOpts"]): Link => ({
  key,
  read: (d) => d.toolOpts[name],
  patch: (v: number, d) => ({ toolOpts: { ...d.toolOpts, [name]: v } }),
});
const src = (key: SettingKey, name: keyof Doc["smartSources"]): Link => ({
  key,
  read: (d) => d.smartSources[name],
  patch: (v: boolean, d) => ({ smartSources: { ...d.smartSources, [name]: v } }),
});

export const LINKS: Link[] = [
  // stroke can legitimately be "none" in the editor: only hex syncs
  { key: "tools.fill", read: (d) => hexOnly(d.fill), patch: (v: string) => ({ fill: v }) },
  { key: "tools.stroke", read: (d) => hexOnly(d.stroke), patch: (v: string) => ({ stroke: v }) },
  { key: "tools.strokeWidth", read: (d) => d.strokeWidth, patch: (v: number) => ({ strokeWidth: v }) },
  { key: "tools.opacity", read: (d) => d.opacity, patch: (v: number) => ({ opacity: v }) },
  { key: "text.font", read: (d) => d.textFont, patch: (v: string) => ({ textFont: v }) },
  opt("text.size", "textSize"),
  opt("tools.rectRx", "rectRx"),
  opt("tools.polySides", "polySides"),
  opt("tools.starPoints", "starPoints"),
  opt("tools.spiralTurns", "spiralTurns"),
  opt("tools.eraserSize", "eraserSize"),
  src("snap.objects", "objects"),
  src("snap.page", "page"),
  src("snap.grid", "grid"),
  src("snap.spacing", "spacing"),
  src("snap.guides", "guides"),
  { key: "snap.nodes", read: (d) => d.nodeSnap, patch: (v: boolean) => ({ nodeSnap: v }) },
  { key: "eye.size", read: (d) => String(d.eyeSize), patch: (v: string) => ({ eyeSize: Number(v) as 1 | 3 | 5 }) },
];

/** Push settings into the editor store (only what differs). With `prev`,
 *  only settings that changed since then: a doc value the settings had to
 *  clamp is left alone until that setting itself changes. */
export function settingsToDoc(values: Settings, prev?: Settings) {
  const d = useDoc.getState();
  let patch: Partial<Doc> = {};
  for (const l of LINKS) {
    const want = values[l.key];
    if (prev && prev[l.key] === want) continue;
    if (l.read({ ...d, ...patch } as Doc) !== want) patch = { ...patch, ...l.patch(want as never, { ...d, ...patch } as Doc) };
  }
  if (Object.keys(patch).length > 0) useDoc.setState(patch);
}

/** True while docToSettings writes: settings clamp/round what they store, and
 *  echoing that back would rewrite the doc (stroke 100 → 64, 1.25 → 1.5). */
let fromDoc = false;

/** Pull changed editor values back into settings (invalid ones are ignored). */
export function docToSettings(d: Doc, prev: Doc) {
  const s = useSettings.getState();
  fromDoc = true;
  try {
    for (const l of LINKS) {
      const now = l.read(d);
      if (now === undefined || now === l.read(prev) || now === s.values[l.key]) continue;
      s.set(l.key, now as never);
    }
  } finally {
    fromDoc = false;
  }
}

/** Readable text colour on an accent (WCAG-ish luminance split). */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.4 ? "#061217" : "#ffffff";
}

export function applyAccent(accent: string) {
  const root = document.documentElement.style;
  if (HEX6.test(accent)) {
    root.setProperty("--cyan", accent);
    root.setProperty("--cyan-ink", inkOn(accent));
  } else {
    root.removeProperty("--cyan");
    root.removeProperty("--cyan-ink");
  }
}

let started = false;
export function startSettingsBridge() {
  if (started) return;
  started = true;
  const s0 = useSettings.getState().values;
  settingsToDoc(s0);
  if (typeof document !== "undefined") applyAccent(s0["appearance.accent"]);
  useSettings.subscribe((s, prev) => {
    if (s.values === prev.values) return;
    if (!fromDoc) settingsToDoc(s.values, prev.values);
    if (s.values["appearance.accent"] !== prev.values["appearance.accent"] && typeof document !== "undefined") {
      applyAccent(s.values["appearance.accent"]);
    }
  });
  useDoc.subscribe((d, prev) => docToSettings(d, prev));
}
