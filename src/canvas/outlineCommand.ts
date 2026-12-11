// Create Outlines command (Ctrl+Shift+O, context menu, BREAK on text, Text
// panel). Async because fonts load on demand; the document change itself is
// one undo step applied after loading, against the then-current objects.
import { useDoc, MAX_CANVAS_OBJECTS } from "../store/doc";
import type { TextObj, VecObject } from "./types";
// loaded on first use: outline.ts drags opentype.js + the font loader, and a
// static import here pinned it into the startup bundle (export.ts's dynamic
// import of the same module was then a no-op)

const flash = (msg: string) => {
  const full = `outlines: ${msg}`;
  useDoc.getState().setJimooError(full);
  setTimeout(() => {
    if (useDoc.getState().jimooError === full) useDoc.getState().setJimooError("");
  }, 3500);
};

/** Outline the given text ids (default: selected texts). Resolves to the
 *  number of texts converted. */
export async function createOutlines(ids?: string[]): Promise<number> {
  const st0 = useDoc.getState();
  const want = new Set(ids ?? st0.selection);
  const texts = st0.objects.filter(
    (o): o is TextObj => want.has(o.id) && o.kind === "text" && !o.locked && !o.hidden
  );
  if (!texts.length) {
    flash("select some text first");
    return 0;
  }
  const { loadFontsFor, outlineGlyphs, outlineObjects } = await import("./outline");
  const fonts = await loadFontsFor(texts);

  // re-read: the user may have edited while fonts loaded
  const st = useDoc.getState();
  const live = new Map(st.objects.map((o) => [o.id, o]));
  const repl = new Map<string, VecObject[]>();
  const missing = new Set<string>();
  let failed = 0;
  for (const t0 of texts) {
    const t = live.get(t0.id);
    if (!t || t.kind !== "text") continue;
    const { glyphs, missing: miss } = outlineGlyphs(t, fonts);
    miss.forEach((c) => missing.add(c));
    if (!glyphs.length) { failed++; continue; }
    // a clip frame or a live repeat keeps one object (id + repeat survive)
    const isFrame = st.objects.some((o) => o.clip?.frameId === t.id);
    const paths = outlineObjects(t, glyphs, isFrame || t.repeat ? "merged" : "letters");
    if (paths.length) repl.set(t.id, paths);
    else failed++;
  }
  if (!repl.size) {
    flash(failed ? "fonts didn't load — text left as is" : "nothing to outline");
    return 0;
  }
  let added = 0;
  for (const list of repl.values()) added += list.length - 1;
  if (st.objects.length + added > MAX_CANVAS_OBJECTS) {
    flash(`needs ${added} more objects — canvas max is ${MAX_CANVAS_OBJECTS}`);
    return 0;
  }
  st.checkpoint();
  useDoc.setState((s) => ({
    objects: s.objects.flatMap((o) => repl.get(o.id) ?? [o]),
    selection: [...repl.values()].flat().map((p) => p.id),
  }));
  if (missing.size) flash(`no outline for ${[...missing].slice(0, 6).join(" ")} — left out`);
  else if (failed) flash(`${failed} text(s) couldn't load their font — left as text`);
  return repl.size;
}
