// The 300 template builders are ~210 KB of the bundle and only the gallery,
// the wall and the File > New-from-template menu read them. They load as
// their own chunk on first use; presets (page sizes) stay eager via
// ./presets, which is all the editor and the AI need.
import { useEffect, useState } from "react";
import type { Template } from "./index";

let loaded: Template[] | null = null;
let pending: Promise<Template[]> | null = null;

export function loadTemplates(): Promise<Template[]> {
  if (loaded) return Promise.resolve(loaded);
  if (!pending) {
    pending = import("./index").then((m) => {
      loaded = m.TEMPLATES;
      return loaded;
    });
  }
  return pending;
}

/** The template list, or null until it has loaded. `enabled: false` defers
 *  the fetch (a menu that is closed). */
export function useTemplates(enabled = true): Template[] | null {
  const [list, setList] = useState<Template[] | null>(loaded);
  useEffect(() => {
    if (!enabled || list) return;
    let live = true;
    void loadTemplates().then((t) => {
      if (live) setList(t);
    });
    return () => {
      live = false;
    };
  }, [enabled, list]);
  return list;
}
