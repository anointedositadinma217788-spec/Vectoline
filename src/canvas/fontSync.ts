// Keeps catalog fonts loaded for the open document: every font a text uses
// (spans included) is requested, and when one lands the texts drawn with it
// are re-measured — until then they were measured with the fallback face,
// so their boxes (and wrapping) would be off.
import { useDoc } from "../store/doc";
import type { TextObj, VecObject } from "./types";
import { fontDef, syncTextBox } from "./text";
import { ensureFont, onFontLoaded } from "./fontLoader";

function usesFamily(o: TextObj, family: string): boolean {
  return o.fontFamily === family || !!o.spans?.some((sp) => sp.fontFamily === family);
}

function requestFonts(objects: VecObject[]) {
  for (const o of objects) {
    if (o.kind !== "text") continue;
    if (fontDef(o.fontFamily)?.remote) void ensureFont(o.fontFamily, o.fontWeight);
    for (const sp of o.spans ?? []) {
      const fam = sp.fontFamily ?? o.fontFamily;
      if (fontDef(fam)?.remote) void ensureFont(fam, sp.fontWeight ?? o.fontWeight);
    }
  }
}

let started = false;

export function startFontSync() {
  if (started || typeof document === "undefined") return;
  started = true;
  let last: VecObject[] | null = null;
  useDoc.subscribe((s) => {
    if (s.objects === last) return;
    last = s.objects;
    requestFonts(s.objects);
  });
  requestFonts(useDoc.getState().objects);
  onFontLoaded((family) => {
    // a re-measure, not an edit: no undo step
    useDoc.setState((s) => {
      let changed = false;
      const objects = s.objects.map((o) => {
        if (o.kind !== "text" || !usesFamily(o, family)) return o;
        const m = syncTextBox(o);
        if (m.w === o.w && m.h === o.h && m.lines.join("\n") === o.lines.join("\n")) return o;
        changed = true;
        return { ...o, ...m };
      });
      return changed ? { objects } : s;
    });
  });
}
