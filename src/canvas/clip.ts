import type { VecObject } from "./types";
import { isClosedPath, polygonPoints, starPoints } from "./types";
import { fontCss, lineOffsets, lineStarts, pathLine, styledRuns, textLineMetrics, textPathD } from "./text";

/** id of a text frame's baseline path (defined beside its clipPath) */
const clipTextPathId = (id: string) => `vl-tpc-${String(id).replace(/[^\w-]/g, "_")}`;
/** XML-escape for attributes and text (path data may carry & or < from a file). */
const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * NestClip engine — pure, total helpers shared by the viewport renderer, the
 * SVG exporter, the store, and persistence sanitization (paint.ts pattern:
 * one canonical helper per concept, garbage in / sensible out, never throw).
 *
 * Model: a content object carries `clip: { frameId }` and is cropped to the
 * shape of that frame object. The frame stays a normal object (it renders its
 * own fill/stroke and may itself be clipped by another frame => nesting).
 */

/** Nesting guardrail: reject chains deeper than this (CorelDRAW perf caveat). */
export const MAX_CLIP_DEPTH = 8;

/** The content's frame id, or null when unset/malformed (never throws). */
export function clipRefOf(o: VecObject | undefined | null): string | null {
  if (!o || typeof o !== "object") return null;
  const c = (o as { clip?: unknown }).clip;
  if (!c || typeof c !== "object") return null;
  const fid = (c as { frameId?: unknown }).frameId;
  return typeof fid === "string" && fid.length > 0 ? fid : null;
}

/** Clip-path element id for a frame: XML/URL-safe whatever the object id. */
export function clipId(frameId: string): string {
  return `vl-clip-${frameId.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/** Subpath count of path data (one per M/m command). Garbage → 0. */
export function countSubpaths(d: string): number {
  if (typeof d !== "string") return 0;
  const subs = d.match(/[Mm][^Mm]*/g);
  return subs ? subs.length : 0;
}

/** True when EVERY subpath of `d` is closed (ends on Z). A compound path with
 *  one open subpath is NOT a clean frame region, even when the data as a whole
 *  happens to end on Z (the v1 `isClosedPath` check alone missed this). */
export function isFullyClosedPath(d: string): boolean {
  if (!isClosedPath(d)) return false;
  const subs = d.match(/[Mm][^Mm]*/g);
  return !subs || subs.every((s) => /z\s*$/i.test(s.trimEnd()));
}

/** True when `o` can act as a NestClip frame. Frames must have a clean, closed
 *  region: rect / ellipse / polygon / star, fully-closed paths (compound
 *  multi-subpath paths OK — even-odd clipping punches their inner subpaths
 *  out as holes), or text (the glyph run IS the region). Open strokes and
 *  images are rejected (CorelDRAW "complex container" pitfall). */
export function isClipFrame(o: VecObject | undefined | null): boolean {
  if (!o || typeof o !== "object") return false;
  switch (o.kind) {
    case "rect":
    case "ellipse":
    case "polygon":
    case "star":
    case "text":
      return true;
    case "path":
      return isFullyClosedPath(typeof o.d === "string" ? o.d : "");
    default:
      return false; // line, image
  }
}

export function findObj(objects: VecObject[], id: string): VecObject | undefined {
  return objects.find((o) => o.id === id);
}

/** Does the clip chain starting at `startId` reach `targetId`? Used to reject
 *  cycles (self-nest and mutual A↔B loops) before setting a ref. */
export function clipChainHas(objects: VecObject[], startId: string, targetId: string): boolean {
  const seen = new Set<string>();
  let cur = clipRefOf(findObj(objects, startId));
  // targetId is reachable in one more hop than any existing ref, so seed the
  // walk with startId itself: a direct startId→targetId nest must be caught.
  seen.add(startId);
  let hops = 0;
  while (cur && !seen.has(cur)) {
    if (cur === targetId) return true;
    seen.add(cur);
    if (++hops > MAX_CLIP_DEPTH + 1) return false; // malformed chain: bail out
    cur = clipRefOf(findObj(objects, cur));
  }
  return false;
}

/** Number of clip ancestors above `id` (0 = not clipped). Capped walk. */
export function clipDepth(objects: VecObject[], id: string): number {
  let cur = clipRefOf(findObj(objects, id));
  let depth = 0;
  const seen = new Set<string>([id]);
  while (cur && !seen.has(cur) && depth < MAX_CLIP_DEPTH + 1) {
    seen.add(cur);
    depth++;
    cur = clipRefOf(findObj(objects, cur));
  }
  return depth;
}

/**
 * World-space markup for INSIDE a `<clipPath>` — the frame's shape exactly as
 * the renderer draws it. Shared by the viewport defs and the SVG exporter so
 * both agree (one canonical source). Returns "" for ineligible frames.
 *
 * Coordinates are RAW WORLD — v3 fix: SVG resolves userSpaceOnUse against the
 * REFERENCING element's user space, which here is already world space (the
 * camera/page group transforms sit ABOVE the referencing wrapper and apply on
 * top of the resolved clip coordinates). Mapping the shape by that same
 * transform double-transformed the region, so any pan/zoom clipped the
 * content away entirely (invisible + unclickable). Do not reintroduce a
 * `space` mapping here.
 */
const n = (v: number) => (Number.isFinite(v) ? v : 0);

export function clipShapeSvg(o: VecObject | undefined | null): string {
  if (!o || !isClipFrame(o)) return "";
  const pre: string[] = [];
  if (o.rotation) {
    // same rotate-about-bbox-center pivot the renderer and exporter use
    pre.push(`rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})`);
  }
  const rot = pre.length ? ` transform="${pre.join(" ")}"` : "";
  switch (o.kind) {
    case "rect": {
      const w = Math.max(0, n(o.w)), h = Math.max(0, n(o.h));
      const rx = Math.min(Math.max(0, n(o.rx)), Math.min(w, h) / 2);
      return `<rect x="${n(o.x)}" y="${n(o.y)}" width="${w}" height="${h}" rx="${rx}"${rot}/>`;
    }
    case "ellipse": {
      const rx = Math.max(0, n(o.w) / 2), ry = Math.max(0, n(o.h) / 2);
      return `<ellipse cx="${n(o.x) + rx}" cy="${n(o.y) + ry}" rx="${rx}" ry="${ry}"${rot}/>`;
    }
    case "polygon": {
      const cx = n(o.x) + Math.max(0, n(o.w)) / 2, cy = n(o.y) + Math.max(0, n(o.h)) / 2;
      const pts = polygonPoints(cx, cy, Math.max(0, n(o.w)) / 2, Math.max(0, n(o.h)) / 2, Math.max(3, Math.round(n(o.sides))));
      return `<polygon points="${pts}"${rot}/>`;
    }
    case "star": {
      const cx = n(o.x) + Math.max(0, n(o.w)) / 2, cy = n(o.y) + Math.max(0, n(o.h)) / 2;
      const pts = starPoints(cx, cy, Math.max(0, n(o.w)) / 2, Math.max(0, n(o.h)) / 2, Math.max(3, Math.round(n(o.points))), Math.min(0.9, Math.max(0.05, n(o.innerRatio))));
      return `<polygon points="${pts}"${rot}/>`;
    }
    case "path": {
      // path data is local to (o.x, o.y): translate LAST so it applies first
      const d = typeof o.d === "string" ? attr(o.d) : "";
      const tf = [...pre, `translate(${n(o.x)} ${n(o.y)})`].join(" ");
      // compound frames: even-odd lets inner subpaths punch holes (donuts)
      const rule =
        countSubpaths(typeof o.d === "string" ? o.d : "") > 1
          ? ` clip-rule="evenodd"`
          : "";
      return `<path d="${d}"${rule} transform="${tf}"/>`;
    }
    case "text": {
      // the glyph run IS the region: mirror the renderer/exporter text box
      // (shared per-line baselines). Span size/weight/font change the glyph
      // geometry, so runs carry them; span colour is irrelevant here.
      const fs = Math.max(0, n(o.fontSize));
      const textStr = typeof o.text === "string" ? o.text : "";
      const spans = Array.isArray(o.spans) ? o.spans : [];
      // total lines: a truthy non-array must never reach .map
      const arr = Array.isArray(o.lines) ? o.lines.filter((l) => typeof l === "string") : [];
      const lines = arr.length
        ? arr
        : [typeof o.text === "string" ? o.text : ""];
      const xml = attr;
      const bl = textLineMetrics({ text: textStr, lines, fontSize: fs, spans, lineHeight: o.lineHeight }).baselines;
      const starts = lineStarts(textStr, lines);
      // align: same per-line offsets as the renderer (0 when unset/left)
      const offs = lineOffsets({ ...o, text: textStr, spans, fontSize: fs, fontWeight: n(o.fontWeight), letterSpacing: n(o.letterSpacing ?? 0) }, lines, starts);
      const t = lines
        .map((l, i) => {
          const runs = styledRuns(l, starts[i] ?? 0, spans)
            .map((r) => {
              const st = r.style;
              const attrs = st
                ? (st.fontSize !== undefined ? ` font-size="${n(st.fontSize)}"` : "") +
                  (st.fontWeight !== undefined ? ` font-weight="${n(st.fontWeight)}"` : "") +
                  (st.fontFamily !== undefined ? ` font-family="${xml(st.fontFamily)}"` : "")
                : "";
              return attrs ? `<tspan${attrs}>${xml(r.text) || " "}</tspan>` : xml(r.text) || " ";
            })
            .join("");
          return `<tspan x="${n(o.x) + offs[i]}" y="${n(o.y) + bl[i]}">${runs || " "}</tspan>`;
        })
        .join("");
      const track = n(o.letterSpacing ?? 0);
      const ls = track ? ` letter-spacing="${track * fs}"` : "";
      // type on a path: the region is the glyphs riding the baseline
      // (defined beside the clipPath by clipPathDef), in the text's frame
      const tp = textPathD({ ...o, text: textStr, spans });
      if (tp) {
        const runs = styledRuns(pathLine(textStr), 0, spans)
          .map((r) => {
            const st = r.style;
            const attrs = st
              ? (st.fontSize !== undefined ? ` font-size="${n(st.fontSize)}"` : "") +
                (st.fontWeight !== undefined ? ` font-weight="${n(st.fontWeight)}"` : "") +
                (st.fontFamily !== undefined ? ` font-family="${xml(st.fontFamily)}"` : "")
              : "";
            return attrs ? `<tspan${attrs}>${xml(r.text) || " "}</tspan>` : xml(r.text) || " ";
          })
          .join("");
        const tf = [...pre, `translate(${n(o.x)} ${n(o.y)})`].join(" ");
        return `<text transform="${tf}" font-family="${fontCss(typeof o.fontFamily === "string" ? o.fontFamily : "")}" font-size="${fs}" font-weight="${n(o.fontWeight)}" text-anchor="${tp.arc ? "middle" : "start"}"${ls}><textPath href="#${clipTextPathId(o.id)}" startOffset="${tp.offset}%">${runs || " "}</textPath></text>`;
      }
      return `<text y="${n(o.y) + bl[0]}" font-family="${fontCss(typeof o.fontFamily === "string" ? o.fontFamily : "")}" font-size="${fs}" font-weight="${n(o.fontWeight)}"${ls}${rot}>${t}</text>`;
    }
    default:
      return "";
  }
}

/** Full `<clipPath>` element for one frame, or "" when ineligible. */
export function clipPathDef(frame: VecObject | undefined | null): string {
  if (!frame) return "";
  const shape = clipShapeSvg(frame);
  if (!shape) return "";
  // a text-on-path frame needs its baseline as a sibling def (a path inside
  // the clipPath would itself become clip area)
  const tp = frame.kind === "text" ? textPathD(frame) : null;
  const base = tp ? `<path id="${clipTextPathId(frame.id)}" d="${attr(tp.d)}"/>` : "";
  return `${base}<clipPath id="${clipId(frame.id)}" clipPathUnits="userSpaceOnUse">${shape}</clipPath>`;
}

/**
 * defs for every distinct frame referenced by `objects`. Frames are looked up
 * in `all` (defaults to `objects`) so a hidden frame still provides its
 * clipPath on export — the content stays clipped even when the frame is not
 * rendered. Shapes are RAW WORLD coords (see clipShapeSvg: the referencing
 * element's user space already is world space).
 */
export function collectClipDefs(objects: VecObject[], all: VecObject[] = objects): string {
  const seen = new Set<string>();
  let out = "";
  for (const o of objects) {
    const fid = clipRefOf(o);
    if (!fid || seen.has(fid)) continue;
    seen.add(fid);
    out += clipPathDef(findObj(all, fid));
  }
  return out;
}

/**
 * Non-destructive "Center in Frame": translate-only patch that centers the
 * content's bbox on the frame's bbox (rotation of the content is about its
 * own center, so a pure translation is exact). Pure: returns a partial patch.
 */
export function centerInFramePatch(
  content: VecObject,
  frame: VecObject
): { x: number; y: number } | null {
  if (!isClipFrame(frame)) return null;
  const dx = (frame.x + frame.w / 2) - (content.x + content.w / 2);
  const dy = (frame.y + frame.h / 2) - (content.y + content.h / 2);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const x = Math.round(content.x + dx), y = Math.round(content.y + dy);
  return x === content.x && y === content.y ? null : { x, y };
}

/**
 * Validate nesting `contentId` into `frameId`. Returns an error message, or
 * null when the nest is allowed. Covers every CorelDRAW pitfall we guard
 * against: ineligible container, self-nest, cycles, depth cap, no-op.
 */
export function nestClipError(
  objects: VecObject[],
  contentId: string,
  frameId: string,
  /** false: the caller counts the frame's contents itself (nestManyError) */
  countContents = true
): string | null {
  const content = findObj(objects, contentId);
  if (!content) return "content not found";
  const frame = findObj(objects, frameId);
  if (!frame) return "frame not found";
  if (contentId === frameId) return "an object can't be clipped to itself";
  if (content.locked || content.hidden) return "content is locked or hidden";
  if (frame.locked || frame.hidden) return "the frame is locked or hidden";
  if (!isClipFrame(frame)) {
    if (frame.kind === "path") return "open paths can't be frames — close every subpath first";
    if (frame.kind === "line") return "lines can't be frames — use a closed shape";
    return "images can't be frames — use a closed shape";
  }
  if (clipRefOf(content) === frameId) return "already nested in that frame";
  if (clipChainHas(objects, frameId, contentId)) return "that nest would create a loop";
  if (clipDepth(objects, frameId) + 1 > MAX_CLIP_DEPTH) {
    return `nesting is too deep (max ${MAX_CLIP_DEPTH} levels)`;
  }
  if (countContents && frameContents(objects, frameId).length >= MAX_FRAME_CONTENTS) return frameFullMessage(objects, frameId);
  return null;
}

// ---- contents per frame (user 2026-12-07: "nest clip 3 max items in an object")

/** How many objects one frame may hold directly. */
export const MAX_FRAME_CONTENTS = 3;

/** Ids clipped DIRECTLY to `frameId` (paint order). */
export function frameContents(objects: VecObject[], frameId: string): string[] {
  if (!Array.isArray(objects)) return [];
  return objects.filter((o) => o && clipRefOf(o) === frameId).map((o) => o.id);
}

function frameFullMessage(objects: VecObject[], frameId: string): string {
  const n = frameContents(objects, frameId).length;
  return `a frame holds up to ${MAX_FRAME_CONTENTS} nested objects (this one has ${n})`;
}

/** Nesting several objects into one frame at once: each must be nestable, and
 *  the frame may not end up with more than MAX_FRAME_CONTENTS. */
export function nestManyError(objects: VecObject[], contentIds: readonly string[], frameId: string): string | null {
  const ids = [...new Set(contentIds)].filter((id) => id !== frameId);
  if (ids.length === 0) return "select something to nest";
  if (ids.length > MAX_FRAME_CONTENTS) return `nest up to ${MAX_FRAME_CONTENTS} objects at a time`;
  const have = frameContents(objects, frameId).filter((id) => !ids.includes(id)).length;
  if (have + ids.length > MAX_FRAME_CONTENTS) {
    const room = Math.max(0, MAX_FRAME_CONTENTS - have);
    return room === 0
      ? frameFullMessage(objects, frameId)
      : `that frame has room for ${room} more (it holds ${have} of ${MAX_FRAME_CONTENTS})`;
  }
  for (const id of ids) {
    // the per-object check without the count (counted above, all together)
    const err = nestClipError(objects, id, frameId, false);
    if (err) return err;
  }
  return null;
}

/** CorelDRAW-style fit modes for clip contents (v2). */
export type FitMode = "stretch" | "fit" | "fill";

/**
 * Non-destructive fit: scale the content's bbox onto the frame's bbox.
 * - "stretch": non-uniform — content bbox becomes the frame bbox
 * - "fit":     uniform — content scales to fit INSIDE the frame (letterbox)
 * - "fill":    uniform — content scales to COVER the frame (overflow crops)
 * The patch centers the content on the frame (bbox-based; rotation on either
 * side pivots about its own bbox center — same approximation as
 * centerInFramePatch). Pure; returns null when nothing sensible applies.
 */
export function fitInFramePatch(
  content: VecObject,
  frame: VecObject,
  mode: FitMode
): { x: number; y: number; w: number; h: number } | null {
  if (!content || !isClipFrame(frame)) return null;
  const fw = Math.max(0, n(frame.w)), fh = Math.max(0, n(frame.h));
  const cw = Math.max(0, n(content.w)), ch = Math.max(0, n(content.h));
  if (fw <= 0 || fh <= 0 || cw <= 0 || ch <= 0) return null;
  let nw: number, nh: number;
  if (mode === "stretch") {
    nw = fw;
    nh = fh;
  } else {
    const s = mode === "fill" ? Math.max(fw / cw, fh / ch) : Math.min(fw / cw, fh / ch);
    if (!Number.isFinite(s) || s <= 0) return null;
    nw = cw * s;
    nh = ch * s;
  }
  const x = frame.x + fw / 2 - nw / 2;
  const y = frame.y + fh / 2 - nh / 2;
  if (![x, y, nw, nh].every(Number.isFinite)) return null;
  const r10 = (v: number) => Math.round(v * 10) / 10;
  const patch = { x: r10(x), y: r10(y), w: r10(nw), h: r10(nh) };
  // already in place: null = silent no-op (no history step gets pushed)
  if (patch.x === content.x && patch.y === content.y && patch.w === content.w && patch.h === content.h) {
    return null;
  }
  return patch;
}

/**
 * Frame-follow (grouped move): the nearest explicitly-moved clip ancestor of
 * `id`, or null. Walk-up (each content has exactly one frame) makes the
 * attribution unambiguous even when a frame and its own content are moved by
 * different deltas in one operation (align): the nearest moved ancestor wins.
 * Cycle-safe, depth-capped, never throws. Traversal ignores render
 * eligibility — position coupling follows the nest structure, not whether the
 * chain currently renders clipped.
 */
function nearestMovedAncestor(
  byId: Map<string, VecObject>,
  id: string,
  moved: Set<string>
): string | null {
  const seen = new Set<string>([id]);
  let cur = clipRefOf(byId.get(id));
  let hops = 0;
  while (cur && !seen.has(cur) && hops <= MAX_CLIP_DEPTH + 1) {
    if (moved.has(cur)) return cur;
    seen.add(cur);
    cur = clipRefOf(byId.get(cur));
    hops++;
  }
  return null;
}

function indexById(objects: VecObject[]): Map<string, VecObject> {
  const byId = new Map<string, VecObject>();
  if (!Array.isArray(objects)) return byId;
  for (const o of objects) {
    if (o && typeof o === "object" && typeof o.id === "string") byId.set(o.id, o);
  }
  return byId;
}

/**
 * Frame-follow attribution: follower id → nearest explicitly-moved ancestor.
 * clipFollowSet/Deltas are views over this map. Pure; garbage in → empty
 * map out, never throws.
 */
export function clipFollowLeaders(
  objects: VecObject[],
  movedIds: Iterable<string>
): Map<string, string> {
  const leaders = new Map<string, string>();
  const moved = movedIds instanceof Set ? movedIds : new Set(movedIds ?? []);
  if (!Array.isArray(objects) || moved.size === 0) return leaders;
  const byId = indexById(objects);
  for (const o of byId.values()) {
    if (moved.has(o.id) || o.locked || o.hidden) continue;
    const leader = nearestMovedAncestor(byId, o.id, moved);
    if (leader) leaders.set(o.id, leader);
  }
  return leaders;
}

/**
 * Frame-follow target set: every unlocked, unhidden content whose nearest
 * explicitly-moved ancestor is in `movedIds` — minus the moved ids
 * themselves (double-move guard: an explicitly moved object travels on its
 * own delta exactly once). Pure; garbage in → empty set out, never throws.
 */
export function clipFollowSet(objects: VecObject[], movedIds: Iterable<string>): Set<string> {
  return new Set(clipFollowLeaders(objects, movedIds).keys());
}

/**
 * Frame-follow deltas: like clipFollowSet, but each follower inherits the
 * delta of its nearest moved ancestor — so align/distribute (per-object
 * deltas) carry each frame's contents by that frame's own delta. Followers
 * that are locked/hidden are skipped; explicitly-moved ids never appear in
 * the output. Pure; garbage in → empty map out, never throws.
 */
export function clipFollowDeltas(
  objects: VecObject[],
  deltas: Map<string, { dx: number; dy: number }>
): Map<string, { dx: number; dy: number }> {
  const out = new Map<string, { dx: number; dy: number }>();
  if (!Array.isArray(objects) || !(deltas instanceof Map) || deltas.size === 0) return out;
  for (const [fid, leader] of clipFollowLeaders(objects, deltas.keys())) {
    const d = deltas.get(leader);
    if (!d || !Number.isFinite(d.dx) || !Number.isFinite(d.dy) || (d.dx === 0 && d.dy === 0)) continue;
    out.set(fid, { dx: d.dx, dy: d.dy });
  }
  return out;
}

/** World-space axis-aligned bbox of `o` (rotation-aware; pure). */
export function worldBBox(o: VecObject | undefined | null): { x: number; y: number; w: number; h: number } {
  if (!o) return { x: 0, y: 0, w: 0, h: 0 };
  if (!o.rotation) {
    return { x: n(o.x), y: n(o.y), w: Math.max(0, n(o.w)), h: Math.max(0, n(o.h)) };
  }
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const a = (o.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  const w = o.w * cos + o.h * sin;
  const h = o.w * sin + o.h * cos;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/**
 * Axis-aligned bbox of what is VISIBLE after clipping — align/distribute and
 * page-bounds dimming should see the sliver, not the unclipped box (v2).
 * Walks the clip chain the way the renderer applies it: a missing or
 * ineligible frame ENDS the chain there (the viewport renders unclipped from
 * that point on). Conservative for rotated shapes: intersection of rotated
 * bounding boxes. Returns null when nothing is visible (or garbage input).
 */
export function visibleBBox(
  objects: VecObject[],
  id: string
): { x: number; y: number; w: number; h: number } | null {
  const content = findObj(objects, id);
  return content ? visibleBBoxOf(content, (fid) => findObj(objects, fid)) : null;
}

/** visibleBBox with a caller-supplied lookup: renders computing every
 *  object's box build one id map instead of a linear find per object. */
export function visibleBBoxOf(
  content: VecObject,
  findObj: (id: string) => VecObject | undefined
): { x: number; y: number; w: number; h: number } | null {
  const id = content.id;
  const inter = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) => {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x;
    const h = Math.min(a.y + a.h, b.y + b.h) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  };
  let box: { x: number; y: number; w: number; h: number } | null = worldBBox(content);
  const seen = new Set<string>([id]);
  let cur = clipRefOf(content);
  let hops = 0;
  while (cur && !seen.has(cur) && hops <= MAX_CLIP_DEPTH + 1) {
    seen.add(cur);
    const frame = findObj(cur);
    if (!frame || !isClipFrame(frame)) break; // chain broken: renders unclipped
    box = inter(box, worldBBox(frame));
    if (!box) return null; // no visible overlap
    cur = clipRefOf(frame);
    hops++;
  }
  return box;
}


/**
 * Paint order for a fresh nest: move `contentId` to just above its frame and
 * the frame's existing contents. Contents paint at their own z-position, so a
 * content left BELOW its frame is hidden under the frame's fill (the "nested
 * image doesn't show" bug). Pure; returns the input when ids are missing.
 */
export function placeAboveFrame(objects: VecObject[], contentId: string, frameId: string): VecObject[] {
  if (!Array.isArray(objects) || contentId === frameId) return objects;
  const content = objects.find((o) => o.id === contentId);
  if (!content) return objects;
  const rest = objects.filter((o) => o.id !== contentId);
  let at = rest.findIndex((o) => o.id === frameId) + 1;
  if (at <= 0) return objects;
  while (at < rest.length && clipRefOf(rest[at]) === frameId) at++;
  return [...rest.slice(0, at), content, ...rest.slice(at)];
}

// ---- click targeting (user 2026-12-04: "when I select the parent I end up
// selecting the nested object") ------------------------------------------
// Clipped content usually covers its frame, so every click landed on the
// content and a drag moved the content out of place. Like groups, a plain
// click now picks the PARENT: the outermost frame of the clip chain. The
// content is reached by double-click (one level in per double-click), by
// Ctrl/⌘+click (straight to it), by triple-click on the frame, or Layers.

/** [id, its frame, that frame's frame, …] — stops at a missing, hidden or
 *  locked frame (those can't be selected, so the pick stays below them). */
export function clipChainUp(objects: VecObject[], id: string): string[] {
  const chain = [id];
  let cur = findObj(objects, id);
  for (let i = 0; i < MAX_CLIP_DEPTH && cur; i++) {
    const fid = clipRefOf(cur);
    if (!fid || chain.includes(fid)) break;
    const f = findObj(objects, fid);
    if (!f || f.hidden || f.locked) break;
    chain.push(fid);
    cur = f;
  }
  return chain;
}

/** What a plain click on `id` selects: the chain member already selected
 *  (the user went inside: keep working there), else the outermost frame. */
export function clipPickTarget(objects: VecObject[], id: string, selection: readonly string[]): string {
  const chain = clipChainUp(objects, id);
  const inside = chain.find((c) => selection.includes(c));
  return inside ?? chain[chain.length - 1];
}

/** Double-click on clipped content whose frame (some level) is selected: the
 *  next level in, toward `id`. null = nothing to step into. */
export function clipStepIn(objects: VecObject[], id: string, selection: readonly string[]): string | null {
  const chain = clipChainUp(objects, id);
  const at = chain.findIndex((c) => selection.includes(c));
  return at > 0 ? chain[at - 1] : null;
}

/**
 * Nest `srcIds` (1–MAX_FRAME_CONTENTS) into `frameId`: the new object list —
 * clip links set, contents placed, painted just above the frame. One object
 * keeps the classic placement (a photo covers the frame, anything else is
 * centred); several keep their arrangement, centred on the frame as a block.
 * Contents of a moved object (it may be a frame itself) ride along.
 * Pure; returns the input untouched when the ids don't resolve.
 */
export function nestInto(objects: VecObject[], srcIds: readonly string[], frameId: string): VecObject[] {
  const frame = findObj(objects, frameId);
  const srcs = objects.filter((o) => srcIds.includes(o.id) && o.id !== frameId); // paint order
  if (!frame || srcs.length === 0) return objects;
  const patches = new Map<string, Partial<VecObject>>();
  if (srcs.length === 1) {
    const src = srcs[0];
    const patch = src.kind === "image"
      ? fitInFramePatch(src, frame, "fill") ?? centerInFramePatch(src, frame)
      : centerInFramePatch(src, frame);
    if (patch) patches.set(src.id, patch);
  } else {
    const boxes = srcs.map((o) => worldBBox(o));
    const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.w));
    const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
    const fb = worldBBox(frame);
    const dx = Math.round((fb.x + fb.w / 2 - (x0 + x1) / 2) * 10) / 10;
    const dy = Math.round((fb.y + fb.h / 2 - (y0 + y1) / 2) * 10) / 10;
    for (const o of srcs) patches.set(o.id, { x: o.x + dx, y: o.y + dy });
  }
  // followers: contents of a moved source travel with it
  const deltas = new Map<string, { dx: number; dy: number }>();
  for (const o of srcs) {
    const p = patches.get(o.id) as { x?: number; y?: number } | undefined;
    if (p && typeof p.x === "number" && typeof p.y === "number") deltas.set(o.id, { dx: p.x - o.x, dy: p.y - o.y });
  }
  const follow = clipFollowDeltas(objects, deltas);
  let out = objects.map((o) => {
    if (patches.has(o.id)) return { ...o, ...patches.get(o.id), clip: { frameId } } as VecObject;
    const f = follow.get(o.id);
    return f && !srcIds.includes(o.id) ? ({ ...o, x: o.x + f.dx, y: o.y + f.dy } as VecObject) : o;
  });
  // unpatched sources (no placement) still get the link
  out = out.map((o) => (srcIds.includes(o.id) && clipRefOf(o) !== frameId ? ({ ...o, clip: { frameId } } as VecObject) : o));
  for (const o of srcs) out = placeAboveFrame(out, o.id, frameId);
  return out;
}
