import { useDoc } from "../store/doc";
import { uid, sanitizeCreation, sanitizeGradient, sanitizeShadow, sanitizeRepeat, cleanCurve, isClosedPath, type Gradient } from "../canvas/types";
import { layoutText, measureTextBlock, nearestWeight, FONTS, applySpanStyle, syncTextBox } from "../canvas/text";
// FIX LAYER v2 (full-access): visibility REPAIR only — never blocks/drops/caps.
// Delete/arrange stay unrestricted; hollow rings + text contrast are fixed.
import { keepTransparentFill, repairFreshText, liftBuriedTexts } from "./visibility-fix";
import { presetById, presetPage } from "../canvas/templates/presets";
import { applyCombine, combineObjects, type BooleanMode } from "../canvas/boolean";
import { clipFollowDeltas, clipRefOf, isClipFrame, nestManyError } from "../canvas/clip";
import type { CanvasAction, ClipFrameSpec, StackItem } from "./client";
import type { VecObject } from "../canvas/types";
import { compileCompose, readComposition, mergeCompose, type ComposeSpec } from "../layout/compose";
import { snapshot as clipSnapshot } from "../canvas/clipboard";

const HEX = /^#[0-9a-f]{6}$/i;

let errTimer: number | undefined;
function flash(m: string) {
  useDoc.setState({ jimooError: m });
  if (errTimer) window.clearTimeout(errTimer);
  const at = Date.now();
  (flash as { _at?: number })._at = at;
  errTimer = window.setTimeout(() => {
    if ((flash as { _at?: number })._at === at) useDoc.setState({ jimooError: "" });
  }, 3000);
}

export interface AgentCtx {
  /** ids created by this project loop — only these are deletable in strict mode */
  projectIds: Set<string>;
  /** true inside a project loop (strict guards), false for single-turn edits */
  strict: boolean;
  /** round snapshot i -> id map; numeric refs resolve through it, never live index */
  snapshot?: Map<number, string> | Record<number, string>;
  /** ADDITIVE collector: executor push reasons here for ops that change
   *  nothing (stale refs, no-op patches). The loop driver merges these into
   *  ChatResult.dropped so the chat names them — previously silent. */
  dropped?: string[];
  /** the user's latest message explicitly asked to paste (gate for source:"user") */
  allowUserPaste?: boolean;
}

/** Role words the model uses for composed pieces → compose:* names. */
const ROLE_ALIASES: Record<string, string[]> = {
  title: ["title"], headline: ["title"], heading: ["title"], header: ["title"],
  subtitle: ["subtitle"], subheadline: ["subtitle"], subheading: ["subtitle"], tagline: ["subtitle"],
  kicker: ["kicker"], eyebrow: ["kicker"], brand: ["kicker"],
  cta: ["cta", "cta button"], button: ["cta button", "cta"], "call to action": ["cta", "cta button"],
  badge: ["badge", "badge ring"], sticker: ["badge", "badge ring"], seal: ["badge", "badge ring"],
  contact: ["contact", "contact cont"], phone: ["contact", "contact cont"], address: ["contact", "contact cont"],
  items: ["items", "items cont", "bullet"], list: ["items", "items cont", "bullet"], bullets: ["items", "items cont", "bullet"], features: ["items", "items cont", "bullet"],
  body: ["body"], description: ["body"], copy: ["body"],
  footer: ["footer", "footer bar"], "footer bar": ["footer bar"],
  background: ["background"], bg: ["background"], band: ["band"], "header band": ["band"],
  mark: ["mark", "mark initials"], logo: ["mark", "mark initials"], icon: ["mark", "mark initials"],
  art: ["art ground", "art disc", "art ring", "art dot", "photo", "photo icon"],
  image: ["photo", "photo icon", "art ground"], photo: ["photo", "photo icon"],
  rule: ["rule"], divider: ["rule"], line: ["rule"],
};

/** Object name without the compose recipe tail ("compose:background|band|…"). */
const baseName = (x: VecObject) => (typeof x.name === "string" ? x.name.split("|")[0].toLowerCase().trim() : "");
/** whole-word containment: "art" must not match inside "Start" */
const hasWords = (hay: string, want: string): boolean => {
  const esc = want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}([^\\p{L}\\p{N}]|$)`, "u").test(hay);
};
const normText = (s: unknown) => (typeof s === "string" ? s.toLowerCase().replace(/[“”"'’]/g, "").replace(/\s+/g, " ").trim() : "");

type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom";

/** Position jobs plus the clip contents riding along with moved frames
 *  (the editor's moveSelection does this; direct updateObjects did not, so a
 *  transformed/aligned frame left its photo behind). */
function withClipFollowers(
  objects: VecObject[],
  jobs: { id: string; patch: Partial<VecObject> }[]
): { id: string; patch: Partial<VecObject> }[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const deltas = new Map<string, { dx: number; dy: number }>();
  for (const j of jobs) {
    const o = byId.get(j.id);
    if (!o) continue;
    const dx = j.patch.x !== undefined ? j.patch.x - o.x : 0;
    const dy = j.patch.y !== undefined ? j.patch.y - o.y : 0;
    if (dx || dy) deltas.set(j.id, { dx, dy });
  }
  if (deltas.size === 0) return jobs;
  const out = [...jobs];
  const listed = new Set(jobs.map((j) => j.id));
  for (const [id, d] of clipFollowDeltas(objects, deltas)) {
    const o = byId.get(id);
    if (!o || listed.has(id)) continue;
    out.push({ id, patch: { x: Math.round(o.x + d.dx), y: Math.round(o.y + d.dy) } });
  }
  return out;
}

/** Full-page backdrops are never alignment units. */
function isBackdropObj(o: VecObject, page: { w: number; h: number }): boolean {
  return baseName(o) === "compose:background" || (o.kind !== "text" && o.w * o.h >= page.w * page.h * 0.85);
}

/** Every visible, unlocked, non-backdrop object — "align everything". */
function contentIds(): string[] {
  const st = useDoc.getState();
  return st.objects.filter((o) => !o.hidden && !o.locked && !o.guide && !isBackdropObj(o, st.page)).map((o) => o.id);
}

/**
 * Align UNITS, not pieces: an object in a group pulls in its whole group and
 * the group moves as one block (internal spacing kept). Bbox-relative, like
 * the editor's align. One checkpoint → one undo step.
 */
function alignUnits(ids: string[], mode: AlignMode): { units: number; moved: number } {
  const st = useDoc.getState();
  const byId = new Map(st.objects.map((o) => [o.id, o]));
  const units = new Map<string, VecObject[]>();
  for (const id of ids) {
    const o = byId.get(id);
    if (!o || o.locked || o.hidden || isBackdropObj(o, st.page)) continue;
    const key = o.groupId ? `g:${o.groupId}` : o.id;
    if (units.has(key)) continue;
    units.set(key, o.groupId ? st.objects.filter((m) => m.groupId === o.groupId && !m.locked && !m.hidden) : [o]);
  }
  if (units.size < 2) return { units: units.size, moved: 0 };
  const boxes = [...units.values()].map((ms) => {
    const x = Math.min(...ms.map((m) => m.x)), y = Math.min(...ms.map((m) => m.y));
    return { ms, x, y, w: Math.max(...ms.map((m) => m.x + m.w)) - x, h: Math.max(...ms.map((m) => m.y + m.h)) - y };
  });
  const L = Math.min(...boxes.map((b) => b.x)), R = Math.max(...boxes.map((b) => b.x + b.w));
  const T = Math.min(...boxes.map((b) => b.y)), B = Math.max(...boxes.map((b) => b.y + b.h));
  const jobs: { id: string; patch: Partial<VecObject> }[] = [];
  let moved = 0;
  for (const b of boxes) {
    const dx = mode === "left" ? L - b.x : mode === "right" ? R - (b.x + b.w) : mode === "centerX" ? (L + R) / 2 - (b.x + b.w / 2) : 0;
    const dy = mode === "top" ? T - b.y : mode === "bottom" ? B - (b.y + b.h) : mode === "centerY" ? (T + B) / 2 - (b.y + b.h / 2) : 0;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    moved++;
    for (const m of b.ms) jobs.push({ id: m.id, patch: { x: Math.round(m.x + dx), y: Math.round(m.y + dy) } });
  }
  if (jobs.length) {
    st.checkpoint();
    useDoc.getState().updateObjects(withClipFollowers(useDoc.getState().objects, jobs));
  }
  return { units: units.size, moved };
}

/** Within one batch: ids a re-compose replaced → the new piece with the same name + line index. */
const staleRemap = new Map<string, string>();
/** Same batch: a re-compose regroups sections — old g:<id> refs follow to the new group. */
const staleGroupRemap = new Map<string, string>();

/** Map summary refs (stable ids preferred, snapshot indexes) to live ids. Stale drop. */
export function resolveRefs(refs: (number | string)[] | undefined, snapshot?: AgentCtx["snapshot"]): string[] {
  const st = useDoc.getState();
  if (!refs || refs.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string | number>();
  const byId = new Map(st.objects.map((o) => [o.id, o]));
  const snapGet = (i: number): string | undefined => {
    if (!snapshot) return undefined;
    if (snapshot instanceof Map) return snapshot.get(i);
    return (snapshot as Record<number, string>)[i];
  };
  // When a round snapshot is provided (even empty), numeric refs resolve
  // ONLY through it — never live index. Otherwise an empty-canvas round
  // that adds then moves in one batch would hit just-added objects.
  const snapshotProvided = snapshot !== undefined;
  const hasSnapshot = !!snapshot && (snapshot instanceof Map ? snapshot.size > 0 : Object.keys(snapshot).length > 0);
  for (const r of refs) {
    if (typeof r === "string") {
      // All-digit strings are indexes the model quoted ("2") — unless a live
      // object really has that id (older docs hold all-digit uids): exact id
      // wins, so "00000001" never resolves to snapshot index 1.
      const exact = /^\d+$/.test(r) ? byId.get(r) : undefined;
      if (exact) {
        if (!seen.has(r)) {
          seen.add(r);
          if (!exact.locked && !exact.hidden) out.push(exact.id);
        }
        continue;
      }
      if (/^\d+$/.test(r)) {
        const n = Number(r);
        if (n >= 0 && n <= 100000 && !seen.has(n)) {
          seen.add(n);
          if (snapshotProvided) {
            if (hasSnapshot) {
              const id = snapGet(n);
              const o = id ? byId.get(id) ?? byId.get(staleRemap.get(id) ?? "") : undefined;
              if (o && !o.locked && !o.hidden) out.push(o.id);
            }
            continue;
          }
          const o = st.objects[n];
          if (o && !o.locked && !o.hidden) out.push(o.id);
        }
        continue;
      }
      if (seen.has(r)) continue;
      seen.add(r);
      // Group ref "g:<groupId>" (scene graph v2): every live member. Collapsed
      // groups are only addressable this way, so this is the whole-group verb.
      if (r.startsWith("g:") && r.length > 2) {
        const gid = staleGroupRemap.get(r.slice(2)) ?? r.slice(2);
        for (const m of st.objects) {
          if (m.groupId === gid && !m.locked && !m.hidden && !seen.has(m.id)) {
            seen.add(m.id);
            out.push(m.id);
          }
        }
        continue;
      }
      const o = byId.get(r) ?? (staleRemap.has(r) ? byId.get(staleRemap.get(r) as string) : undefined);
      if (o && !o.locked && !o.hidden) {
        out.push(o.id);
        continue;
      }
      // Fallback: models reference what they see — name, role word, then
      // text content. Id/index matches above always win. Composed designs
      // split titles into one object per line and may uppercase them, so each
      // fallback returns EVERY matching piece, not just the first.
      const needle = r.toLowerCase().trim();
      if (!needle) continue;
      const pushAll = (xs: VecObject[]) => {
        for (const x of xs) if (!seen.has(x.id)) { seen.add(x.id); out.push(x.id); }
      };
      const usable = st.objects.filter((x) => !x.locked && !x.hidden);
      // exact names first ("compose:cta" = just the label); bare role words
      // next ("cta" = label + its button); then prefix-less names ("cta button")
      const named = usable.filter((x) => baseName(x) === needle);
      if (named.length) { pushAll(named); continue; }
      const roles = needle.startsWith("compose:") ? undefined : ROLE_ALIASES[needle];
      if (roles) {
        const xs = usable.filter((x) => roles.some((rn) => baseName(x) === `compose:${rn}`));
        if (xs.length) { pushAll(xs); continue; }
      }
      const prefixed = usable.filter((x) => baseName(x) === `compose:${needle}`);
      if (prefixed.length) { pushAll(prefixed); continue; }
      // a bare role word ("line", "art", "cta") with no such compose piece is
      // NOT a text search: "line" deleted "Shop online now"
      if (needle.length >= 3 && !ROLE_ALIASES[needle]) {
        const want = normText(needle);
        const byText = usable.find((x) => x.kind === "text" && hasWords(normText(x.text), want));
        if (byText) { pushAll([byText]); continue; }
        // text split across sibling lines (same group + name): match the join
        const families = new Map<string, VecObject[]>();
        for (const x of usable) {
          if (x.kind !== "text") continue;
          const key = `${x.groupId ?? "-"}|${baseName(x)}`;
          families.set(key, [...(families.get(key) ?? []), x]);
        }
        for (const fam of families.values()) {
          if (fam.length < 2) continue;
          const joined = normText([...fam].sort((a, b) => a.y - b.y).map((x) => (x as { text: string }).text).join(" "));
          if (hasWords(joined, want)) { pushAll(fam); break; }
        }
      }
      continue;
    }
    if (!Number.isInteger(r) || r < 0 || r > 100000 || seen.has(r)) continue;
    seen.add(r);
    if (snapshotProvided) {
      if (!hasSnapshot) continue;
      const id = snapGet(r);
      if (!id) continue;
      const o = byId.get(id) ?? byId.get(staleRemap.get(id) ?? "");
      if (o && !o.locked && !o.hidden) out.push(o.id);
      continue;
    }
    const o = st.objects[r];
    if (o && !o.locked && !o.hidden) out.push(o.id);
  }
  return out;
}

const num = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function buildObject(
  a: Extract<CanvasAction, { op: "add" }>,
  st: ReturnType<typeof useDoc.getState>
): VecObject | null {
  if (st.objects.length >= 2000) {
    flash("canvas is full (2000 objects max)");
    return null;
  }
  const n = st.objects.length + 1;
  const gradFill = sanitizeGradient(a.fill);
  const paint = sanitizeCreation(
    gradFill ?? (typeof a.fill === "string" && HEX.test(a.fill) ? a.fill : st.fill),
    // "transparent" must reach sanitizeCreation (which canonicalizes it to
    // none) — substituting the default stroke here painted visible outlines
    // the brain explicitly asked to hide.
    a.stroke === "none" || a.stroke === "transparent"
      ? a.stroke
      : typeof a.stroke === "string" && HEX.test(a.stroke) ? a.stroke : st.stroke,
    num(a.strokeWidth, 0, 64) ? a.strokeWidth : st.strokeWidth,
    a.kind === "text" ? "text" : "shape"
  );
  // FIX LAYER v2: hollow rings stay hollow (transparent + visible stroke).
  // sanitizeCreation coerces every transparent shape to black, turning logo
  // rings into discs. Full access means MORE expression, not less.
  if (
    a.kind !== "text" &&
    keepTransparentFill(a.fill, paint.stroke, paint.strokeWidth)
  ) {
    paint.fill = "transparent";
  }
  // Page clamp: model geometry is routinely sized for the wrong preset
  // (e.g. poster-width boxes on a bizcard). Bleed margin 96px keeps
  // intentional full-bleed bands intact; ≥8px overlap keeps everything visible.
  const pg = st.page;
  const M = 96;
  const clampW = Math.max(2, pg.w + M * 2);
  const clampH = Math.max(2, pg.h + M * 2);
  const rawW = Number.isFinite(a.w) ? Math.max(2, Math.round(a.w)) : 80;
  const rawH = Number.isFinite(a.h) ? Math.max(2, Math.round(a.h)) : 40;
  const w = Math.min(rawW, clampW);
  const h = Math.min(rawH, clampH);
  const lo_x = -pg.w / 2 - M;
  const hi_x = pg.w / 2 + M - 8;
  const lo_y = -pg.h / 2 - M;
  const hi_y = pg.h / 2 + M - 8;
  const clampN = (v: number, lo: number, hi: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : 0;
  const base = {
    id: uid(),
    x: clampN(Number.isFinite(a.x) ? a.x : 0, lo_x, hi_x),
    y: clampN(Number.isFinite(a.y) ? a.y : 0, lo_y, hi_y),
    w,
    h,
    rotation: num(a.rotation, -360, 360) ? Math.round(a.rotation * 10) / 10 : 0,
    fill: paint.fill,
    stroke: paint.stroke,
    strokeWidth: paint.strokeWidth,
    opacity: num(a.opacity, 0, 100) ? Math.round(a.opacity) : st.opacity,
  };
  let obj: VecObject;
  if (a.kind === "text") {
    const text = String(a.text ?? "Hello").slice(0, 120);
    const fontFamily =
      typeof a.fontFamily === "string" && FONTS.some((f) => f.key === a.fontFamily)
        ? a.fontFamily
        : st.textFont;
    const fontSize = num(a.fontSize, 8, 400) ? Math.round(a.fontSize) : st.toolOpts.textSize;
    const fontWeight = num(a.fontWeight, 100, 900)
      ? nearestWeight(fontFamily, a.fontWeight)
      : nearestWeight(fontFamily, 500);
    // wrap width never exceeds the page: a poster-width wrap on a bizcard
    // makes one giant single-line box hanging off the page (the bizcard bug)
    const wrapW = a.wrapW == null ? null : Math.min(Math.max(40, Math.round(a.wrapW)), Math.max(40, pg.w));
    const lines = layoutText(text, fontSize, fontWeight, fontFamily, wrapW);
    const m = measureTextBlock({ lines, fontSize, fontWeight, fontFamily });
    obj = {
      ...base, name: `text ${n}`, kind: "text", text, lines,
      wrapW, fontSize, fontWeight, fontFamily,
    };
    obj.w = Math.max(20, Math.round(m.w));
    obj.h = Math.max(10, Math.round(m.h));
    // FIX LAYER v2: auto-contrast + straddle nudge (repair only, never drops).
    // Light text with nowhere dark becomes ink; straddling light text is nudged
    // fully inside its dark band. Full delete/arrange access is preserved.
    try {
      repairFreshText(obj, useDoc.getState().objects);
    } catch {
      // repair never breaks the batch
    }
  } else if (a.kind === "ellipse") {
    obj = { ...base, name: `ellipse ${n}`, kind: "ellipse" };
  } else if (a.kind === "line") {
    obj = { ...base, name: `line ${n}`, kind: "line" };
  } else if (a.kind === "polygon") {
    const sides = num(a.sides, 3, 24) ? Math.round(a.sides) : st.toolOpts.polySides;
    obj = { ...base, name: `polygon ${n}`, kind: "polygon", sides };
  } else if (a.kind === "star") {
    const points = num(a.points, 3, 24) ? Math.round(a.points) : st.toolOpts.starPoints;
    obj = { ...base, name: `star ${n}`, kind: "star", points, innerRatio: 0.45 };
  } else {
    const rx = num(a.rx, 0, 500) ? Math.round(a.rx) : 0;
    obj = { ...base, name: `rect ${n}`, kind: "rect", rx };
  }
  const sh = sanitizeShadow((a as { shadow?: unknown }).shadow);
  if (sh) (obj as VecObject & { shadow?: typeof sh }).shadow = sh;
  const rp = sanitizeRepeat((a as { repeat?: unknown }).repeat);
  if (rp) obj.repeat = rp;
  // arc text: re-measure as a curve, centred where the straight box was
  const curve = cleanCurve((a as { curve?: unknown }).curve);
  if (curve && obj.kind === "text") {
    const m = syncTextBox({ ...obj, curve, wrapW: null });
    const cx = obj.x + obj.w / 2, cy = obj.y + obj.h / 2;
    obj = { ...obj, curve, wrapW: null, lines: m.lines, w: m.w, h: m.h, x: Math.round(cx - m.w / 2), y: Math.round(cy - m.h / 2) };
  }
  return obj;
}

/** Temporarily select ids, run a selection-based store op, restore selection. */
function withSelection<T>(ids: string[], fn: () => T): T {
  const st = useDoc.getState();
  const prev = st.selection;
  st.setSelection(ids);
  try {
    return fn();
  } finally {
    useDoc.getState().setSelection(prev);
  }
}

/** Apply one validated agent batch. Returns applied count.
 *  Project loops squash history at done (see loop driver); single-turn
 *  batches keep today's per-op history semantics. */
export function applyAgentActions(
  actions: CanvasAction[] | undefined,
  ctx?: Partial<AgentCtx>
): number {
  if (!actions || !Array.isArray(actions) || actions.length === 0) return 0;
  staleRemap.clear(); // remaps live for one batch only
  staleGroupRemap.clear();
  const st = useDoc.getState();
  const strict = ctx?.strict ?? false;
  const projectIds = ctx?.projectIds;
  const snapshot = ctx?.snapshot;
  const refsOf = (refs: (number | string)[] | undefined) => resolveRefs(refs, snapshot);
  // Executor drop reasons: previously these paths just `break` silently, so
  // the brain thought ops landed when nothing changed. Capped at 8 to match
  // the server sanitizer convention.
  const drop = (reason: string) => {
    if (!ctx?.dropped || ctx.dropped.length >= 8) return;
    ctx.dropped.push(reason.slice(0, 120));
  };
  let applied = 0;
  // ref-less move/transform/delete mean the USER's selection: an add earlier
  // in this batch selects its new object, which then got moved/deleted instead
  const batchSel = [...st.selection];
  const userSel = () => {
    const live = useDoc.getState();
    return batchSel.filter((id) => {
      const o = live.objects.find((x) => x.id === id);
      return !!o && !o.locked && !o.hidden;
    });
  };
  const pastLen = () => useDoc.getState().past.length;
  const markDirty = () => useDoc.setState({ dirty: true });
  // Deferred checkpoint for live ops (move/style/transform via updateObject):
  // pushed lazily on first actual mutation, never for all-stale batches.
  let liveCheckpointed = false;
  const ensureLiveCheckpoint = () => {
    if (!liveCheckpointed) {
      useDoc.getState().checkpoint();
      liveCheckpointed = true;
    }
  };
  // Adds share that checkpoint: one history step per batch. A per-object push
  // made a 30-40 piece compose evict the user's own undo steps (64 max) and
  // deep-cloned the doc per piece. Selection stays the user's (selecting each
  // new piece left the last one selected and triggered a detail capture).
  const putAll = (objs: VecObject[]): VecObject[] => {
    if (objs.length === 0) return [];
    ensureLiveCheckpoint();
    const got = useDoc.getState().addObjects(objs, { history: false });
    for (const o of got) projectIds?.add(o.id);
    applied += got.length;
    return got;
  };
  const putOne = (o: VecObject): VecObject | null => putAll([o])[0] ?? null;
  const liveOps = actions.filter(
    (a) => !!a && typeof a === "object" && (a.op === "move" || a.op === "style" || a.op === "transform")
  );
  const hasRefOps = liveOps.some(
    (a) => (a.op === "move" || a.op === "style" || a.op === "transform") && (a.refs?.length ?? 0) > 0
  );
  const needsSelection = liveOps.some(
    (a) => a.op === "move" && !(a.refs?.length)
  );
  // B3: a lone selection-less move must not nuke its batch — skip the dead
  // move with a reason instead of aborting valid siblings.
  let queue: CanvasAction[] = actions;
  if (liveOps.length > 0 && needsSelection && st.selection.length === 0 && !hasRefOps) {
    flash("nothing selected — select objects first");
    drop("move: nothing selected — select objects first");
    queue = actions.filter(
      (a) => !(!!a && typeof a === "object" && a.op === "move" && !((a as { refs?: unknown[] }).refs?.length))
    );
    if (queue.length === 0) return 0;
  }
  for (const a of queue) {
    if (!a || typeof a !== "object" || typeof (a as { op?: unknown }).op !== "string") continue;
    try {
      switch (a.op) {
      case "suggestPalette": {
        if (!Array.isArray(a.colors)) break;
        // lowercase like the server sanitizer — mixed-case palettes forked
        // the swatch identity between loop state and chat cards.
        const colors = a.colors.filter((c) => typeof c === "string" && HEX.test(c)).map((c) => c.toLowerCase()).slice(0, 6);
        if (colors.length >= 3) {
          st.setJimooPalette(colors);
          applied++;
        }
        break;
      }
      case "newProject":
        // intercepted by the loop driver, which applies the fresh document directly
        break;
      case "setPage": {
        const p = presetById(a.presetId);
        if (!p) break;
        // setPage pushes its own history — no extra checkpoint
        const before = pastLen();
        st.setPage({ print: undefined, ...presetPage(p) });
        if (pastLen() > before) applied++;
        break;
      }
      case "add": {
        const obj = buildObject(a, useDoc.getState());
        if (!obj || !putOne(obj)) { drop("add: rejected — canvas is full (2000 objects max)"); break; }
        break;
      }
      case "band":
      case "well":
      case "rule": {
        // composites expand deterministically: exact geometry, zero model math
        const isBand = a.op === "band";
        const add = {
          op: "add" as const,
          kind: "rect" as const,
          x: a.x,
          y: a.y,
          w: a.w,
          h: a.op === "rule" ? (a.h ?? 10) : a.h,
          fill: a.fill,
          stroke: a.op === "well" ? a.stroke : "none",
          strokeWidth: a.op === "well" ? a.strokeWidth : 0,
          opacity: a.op === "rule" ? undefined : a.opacity,
        };
        const built = buildObject(add, useDoc.getState());
        const obj = built && putOne(built);
        if (!obj) break;
        if (isBand) {
          // backgrounds live at the back — a mid-project band must never
          // land on top and bury the canvas. No extra history: the loop's
          // checkpoint (or squash) already covers this batch.
          const id = obj.id;
          useDoc.setState((s) => {
            const cur = s.objects.find((x) => x.id === id);
            if (!cur) return s;
            // canvas changed → stale redo would restore a fork that never
            // existed; the loop's squash clears futures at done, this covers
            // single-turn batches and interleaved undos in between.
            return { objects: [cur, ...s.objects.filter((x) => x.id !== id)], future: [], futurePage: [] };
          });
        }
        break;
      }
      case "headline": {
        // measured vertical stack: each line placed by real text metrics,
        // never by model-estimated boxes — headlines land exactly stacked
        if (!Array.isArray(a.lines) || a.lines.length === 0) break;
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.w)) break;
        let cy = Math.round(a.y);
        const gap = num(a.gap, 0, 200) ? Math.round(a.gap as number) : 8;
        for (const L of a.lines.slice(0, 6)) {
          if (!L || typeof L !== "object") continue;
          const add = {
            op: "add" as const,
            kind: "text" as const,
            x: Math.round(a.x),
            y: cy,
            w: Math.round(a.w),
            h: 40,
            text: String((L as { text?: unknown }).text ?? ""),
            fontSize: (L as { fontSize?: unknown }).fontSize as number,
            fontFamily: (L as { fontFamily?: unknown }).fontFamily as string | undefined,
            fontWeight: (L as { fontWeight?: unknown }).fontWeight as number | undefined,
            fill: (L as { fill?: unknown }).fill as string | Gradient | undefined,
            wrapW: Math.round(a.w),
          };
          const built = buildObject(add, useDoc.getState());
          const obj = built && putOne(built);
          if (!obj) continue;
          cy += Math.round(obj.h) + gap;
        }
        break;
      }
      case "compose": {
        // Semantic layout: the model names slots + layout/palette/type; the
        // compiler places everything. Re-composing replaces the previous
        // composition (unlocked compose:* objects) instead of stacking a
        // second design on top — "try another layout" is one cheap op.
        const cur = useDoc.getState();
        // Edit patch: a title-less compose (or one with remove[]) merges onto
        // the live recipe, so "darker palette" / "new phone" recompile the
        // whole design perfectly aligned instead of nudging pieces.
        const prev = readComposition(cur.objects);
        const incoming = a as ComposeSpec;
        // full replacement = a title plus 3+ slots (a new design); anything
        // smaller is a patch, so "new headline" keeps every other slot
        const slotCount = ["kicker", "subtitle", "body", "items", "cta", "contact", "badge", "footer"].filter((k) => (incoming as unknown as Record<string, unknown>)[k] !== undefined).length;
        const isFull = !!incoming.title && slotCount >= 3 && !incoming.remove?.length;
        const spec = prev && !isFull ? mergeCompose(prev, incoming) : incoming;
        if (!spec.title && !prev) { drop("compose: no composition on canvas to edit — send a full compose with a title"); break; }
        // a role the user LOCKED stays theirs: never re-emit it (the fresh copy
        // stacked on the locked one and read back interleaved on every patch)
        const lockedRoles = new Set(cur.objects.filter((o) => o.locked && o.name.startsWith("compose:")).map((o) => o.name.split("|")[0]));
        const compiled = compileCompose(spec, cur.page);
        if (compiled.length === 0) { drop("compose: needs a title"); break; }
        const objs = compiled.filter((o) => !lockedRoles.has(o.name.split("|")[0]));
        const oldObjs = cur.objects.filter((o) => o.name.startsWith("compose:") && !o.locked);
        const old = oldObjs.map((o) => o.id);
        // same-batch refs to replaced pieces follow them: old → new by name + order
        const keyed = (xs: VecObject[]) => {
          const seenNames = new Map<string, number>();
          return xs.map((o) => {
            const base = o.name.split("|")[0];
            const k = seenNames.get(base) ?? 0;
            seenNames.set(base, k + 1);
            return [`${base}#${k}`, o.id] as const;
          });
        };
        // A patch that keeps palette/type/layout must not wipe earlier per-piece
        // styling ("STREAMING blue" survives a later button-text patch): copy
        // paint overrides from each old piece to its successor (same name + order,
        // same text for text pieces).
        // (compared on the merged spec: an echoed or ignored name is no change)
        const keepsLook = !!prev && spec !== incoming && spec.palette === prev.palette && spec.type === prev.type && spec.layout === prev.layout;
        if (keepsLook) {
          const oldByKey = new Map(keyed(oldObjs).map(([k, id]) => [k, oldObjs.find((o) => o.id === id) as VecObject]));
          keyed(objs).forEach(([k], idx) => {
            const was = oldByKey.get(k);
            const now = objs[idx];
            if (!was || was.kind !== now.kind) return;
            if (was.kind === "text" && (was as { text: string }).text !== (now as { text: string }).text) return;
            const carry: Record<string, unknown> = { fill: was.fill, opacity: was.opacity };
            if (was.shadow) carry.shadow = was.shadow;
            if (was.kind === "text") {
              const t = was as Extract<VecObject, { kind: "text" }>;
              carry.fontFamily = t.fontFamily;
              carry.fontWeight = t.fontWeight;
              carry.spans = t.spans;
            }
            objs[idx] = { ...now, ...carry } as VecObject;
          });
        }
        const newByKey = new Map(keyed(objs));
        for (const [key, id] of keyed(oldObjs)) {
          const next = newByKey.get(key) ?? newByKey.get(`${key.split("#")[0]}#0`);
          if (next) {
            staleRemap.set(id, next);
            const was = oldObjs.find((o) => o.id === id)?.groupId;
            const now = objs.find((o) => o.id === next)?.groupId;
            if (was && now) staleGroupRemap.set(was, now);
          }
        }
        if (old.length) {
          // snapshot first: squashing keeps the FIRST pushed snapshot, which must
          // still contain the old composition for undo to restore it
          ensureLiveCheckpoint();
          const gone = new Set(old);
          useDoc.setState((s) => ({ objects: s.objects.filter((o) => !gone.has(o.id)), selection: s.selection.filter((id) => !gone.has(id)) }));
        }
        putAll(objs);
        break;
      }
      case "chart": {
        // static vector chart: deterministic expansion to grouped bars/slices
        // + labels — fully editable, no live data binding (v1).
        if (a.chartType !== "bar" && a.chartType !== "pie" && a.chartType !== "line") break;
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) break;
        if (!Number.isFinite(a.w) || !Number.isFinite(a.h)) break;
        if (!Array.isArray(a.data) || a.data.length < 2 || a.data.length > 12) break;
        const data = (a.data as unknown[]).map((v) => (typeof v === "number" && Number.isFinite(v) ? v : NaN));
        if (data.some((v) => !Number.isFinite(v) || v < 0)) break;
        if (data.every((v) => v === 0)) { drop("chart: all values are zero — nothing to draw"); break; }
        const rawLabels = Array.isArray((a as { labels?: unknown }).labels)
          ? ((a as { labels?: unknown[] }).labels as unknown[]).filter((l): l is string => typeof l === "string" && l.trim().length > 0).map((l) => l.trim().slice(0, 24))
          : [];
        const labels = data.map((v, i) => rawLabels[i] ?? String(v));
        const PALETTE = ["#7c3aed", "#00f0ff", "#22c55e", "#eab308", "#e0653a", "#5c5f66"];
        const single = sanitizeGradient((a as { fill?: unknown }).fill) ?? (typeof (a as { fill?: unknown }).fill === "string" && HEX.test((a as { fill?: string }).fill as string) ? ((a as { fill?: string }).fill as string) : null);
        const colorAt = (i: number): string | Gradient => (single ?? PALETTE[i % PALETTE.length]);
        const gid = uid();
        // clamp the WHOLE chart onto the page once: each piece is clamped by
        // buildObject on its own, which stacked edge bars and floated dots
        // off their line when the chart overhung the page
        const pg = useDoc.getState().page;
        const fw = Math.min(Math.round(a.w), pg.w), fh = Math.min(Math.round(a.h), pg.h);
        const fx = Math.round(Math.min(Math.max(a.x, -pg.w / 2), pg.w / 2 - fw));
        const fy = Math.round(Math.min(Math.max(a.y, -pg.h / 2), pg.h / 2 - fh));
        const n = data.length;
        const put = (o: VecObject | null) => {
          if (!o) return;
          (o as VecObject & { groupId?: string }).groupId = gid;
          putOne(o);
        };
        const labelH = 30;
        if (a.chartType === "bar") {
          const plotH = Math.max(40, fh - labelH - 8);
          const maxV = Math.max(...data);
          const gap = n > 1 ? Math.min(16, Math.max(4, Math.floor(fw * 0.03))) : 0;
          const barW = Math.max(8, Math.floor((fw - gap * (n - 1)) / n));
          for (let i = 0; i < n; i++) {
            const bh = Math.max(4, Math.round((data[i] / maxV) * plotH));
            const bx = fx + i * (barW + gap);
            const by = fy + (plotH - bh);
            put(buildObject({ op: "add", kind: "rect", x: bx, y: by, w: barW, h: bh, fill: colorAt(i) as string | Gradient, stroke: "none", strokeWidth: 0 }, useDoc.getState()));
            put(buildObject({ op: "add", kind: "text", x: bx, y: fy + plotH + 6, w: barW, h: 20, text: labels[i], fontSize: 13, fontFamily: "Inter", fill: "#5c5f66", wrapW: barW }, useDoc.getState()));
          }
        } else if (a.chartType === "pie") {
          const size = Math.min(fw, Math.max(60, fh - labelH - 8));
          const cx = fx + fw / 2, cy = fy + size / 2, r = Math.max(10, size / 2);
          const total = data.reduce((s, v) => s + v, 0);
          let ang = -Math.PI / 2;
          for (let i = 0; i < n; i++) {
            const sweep = (data[i] / total) * Math.PI * 2;
            const steps = Math.max(2, Math.min(24, Math.ceil(Math.abs(sweep) / (Math.PI / 12))));
            const world: { x: number; y: number }[] = [{ x: cx, y: cy }];
            for (let k = 0; k <= steps; k++) {
              const t = ang + (sweep * k) / steps;
              world.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
            }
            ang += sweep;
            const xs = world.map((p) => p.x), ys = world.map((p) => p.y);
            const bx = Math.min(...xs), by = Math.min(...ys);
            const bw = Math.max(1, Math.max(...xs) - bx), bh = Math.max(1, Math.max(...ys) - by);
            const local = world.map((p) => ({ x: Math.round((p.x - bx) * 10) / 10, y: Math.round((p.y - by) * 10) / 10 }));
            const d = `M ${local[0].x} ${local[0].y}` + local.slice(1).map((p) => ` L ${p.x} ${p.y}`).join("") + " Z";
            const st = useDoc.getState();
            if (st.objects.length >= 2000) break;
            put({
              id: uid(), name: `slice ${st.objects.length + 1}`, kind: "path",
              x: Math.round(bx * 10) / 10, y: Math.round(by * 10) / 10,
              w: Math.round(bw * 10) / 10, h: Math.round(bh * 10) / 10,
              rotation: 0, fill: colorAt(i) as string | Gradient, stroke: "none", strokeWidth: 0, opacity: 100,
              d, nodes: local.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })),
            } as VecObject);
          }
          const lw = Math.max(20, Math.floor(fw / n));
          for (let i = 0; i < n; i++) {
            put(buildObject({ op: "add", kind: "text", x: Math.round(fx + i * lw), y: Math.round(fy + size + 6), w: lw, h: 20, text: labels[i], fontSize: 13, fontFamily: "Inter", fill: "#5c5f66", wrapW: lw }, useDoc.getState()));
          }
        } else {
          // line: open polyline path + dot per datum + label row
          const plotH = Math.max(40, fh - labelH - 8);
          const maxV = Math.max(...data);
          const px = (i: number) => fx + (n === 1 ? fw / 2 : (i * fw) / (n - 1));
          const py = (v: number) => fy + plotH - (v / maxV) * plotH;
          const pts = data.map((v, i) => ({ x: Math.round((px(i) - fx) * 10) / 10, y: Math.round((py(v) - fy) * 10) / 10 }));
          const d = `M ${pts[0].x} ${pts[0].y}` + pts.slice(1).map((p) => ` L ${p.x} ${p.y}`).join("");
          const st = useDoc.getState();
          if (st.objects.length < 2000) {
            const lineColor = typeof single === "string" ? single : "#00f0ff";
            put({
              id: uid(), name: `line ${st.objects.length + 1}`, kind: "path",
              x: fx, y: fy, w: fw, h: Math.max(1, plotH),
              rotation: 0, fill: "transparent", stroke: lineColor, strokeWidth: 3, opacity: 100,
              d, nodes: pts.map((p) => ({ x: p.x, y: p.y, h1: null, h2: null })),
            } as VecObject);
          }
          for (let i = 0; i < n; i++) {
            put(buildObject({ op: "add", kind: "ellipse", x: Math.round(px(i) - 5), y: Math.round(py(data[i]) - 5), w: 10, h: 10, fill: colorAt(i) as string | Gradient, stroke: "none", strokeWidth: 0 }, useDoc.getState()));
          }
          const lw = Math.max(20, Math.floor(fw / n));
          for (let i = 0; i < n; i++) {
            put(buildObject({ op: "add", kind: "text", x: Math.round(fx + i * lw), y: Math.round(fy + plotH + 6), w: lw, h: 20, text: labels[i], fontSize: 13, fontFamily: "Inter", fill: "#5c5f66", wrapW: lw }, useDoc.getState()));
          }
        }
        if (applied === 0) drop("chart: nothing placed — canvas may be full");
        break;
      }
      case "move": {
        const ids = a.refs?.length ? refsOf(a.refs) : [];
        if (a.refs?.length && ids.length === 0) { drop(`move: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
        if (!num(a.dx, -2000, 2000) || !num(a.dy, -2000, 2000)) break;
        // B9: verify live editable targets BEFORE checkpointing — otherwise a
        // dead undo lands in history with zero pixels changed.
        {
          const live = useDoc.getState();
          const targets = ids.length > 0 ? ids : userSel();
          const movable = targets.some((id) => {
            const o = live.objects.find((x) => x.id === id);
            return !!o && !o.locked && !o.hidden;
          });
          if (!movable) { drop("move: no movable objects — nothing moved"); break; }
        }
        ensureLiveCheckpoint();
        withSelection(ids.length > 0 ? ids : userSel(), () =>
          useDoc.getState().moveSelection(Math.round(a.dx), Math.round(a.dy))
        );
        markDirty();
        applied++;
        break;
      }
      case "style": {
        // Word-level recolor ("make STREAMING blue"): an explicit match, or a
        // ref that is only PART of a text, styles just that substring via a
        // span instead of repainting the whole line.
        const live0 = useDoc.getState();
        const isPlainWord = (r: unknown): r is string =>
          typeof r === "string" && !/^\d+$/.test(r) && !r.startsWith("g:") && !live0.objects.some((o) => o.id === r) &&
          !live0.objects.some((o) => baseName(o) === r.toLowerCase().trim()) && !ROLE_ALIASES[r.toLowerCase().trim()];
        let match = typeof (a as { match?: unknown }).match === "string" ? ((a as { match: string }).match).trim() : "";
        if (!match) {
          const word = (a.refs ?? []).find(isPlainWord);
          const host = word ? live0.objects.find((o) => o.kind === "text" && normText(o.text).includes(normText(word))) : undefined;
          if (word && host && normText((host as { text: string }).text) !== normText(word)) match = word.trim();
        }
        if (match && (typeof a.fill === "string" || num(a.fontWeight, 100, 900))) {
          const want = match.toLowerCase();
          const targets = (a.refs?.length ? refsOf(a.refs) : []).map((id) => live0.objects.find((o) => o.id === id)).filter((o): o is VecObject => !!o);
          const pool = (targets.length ? targets : live0.objects).filter((o) => o.kind === "text" && !o.locked && !o.hidden && o.text.toLowerCase().includes(want));
          if (pool.length === 0) { drop(`style: "${match.slice(0, 30)}" not found in any text`); break; }
          const spanPatch: { fill?: string; fontWeight?: number } = {};
          if (typeof a.fill === "string" && HEX.test(a.fill)) spanPatch.fill = a.fill;
          if (num(a.fontWeight, 100, 900)) spanPatch.fontWeight = Math.round(a.fontWeight as number);
          if (!spanPatch.fill && !spanPatch.fontWeight) { drop("style: word recolor needs a hex fill"); break; }
          useDoc.getState().checkpoint();
          useDoc.getState().updateObjects(pool.map((o) => {
            const t = o as Extract<VecObject, { kind: "text" }>;
            const at = t.text.toLowerCase().indexOf(want);
            // a weight the font doesn't ship would render synthesized
            const p = spanPatch.fontWeight === undefined ? spanPatch : { ...spanPatch, fontWeight: nearestWeight(t.fontFamily, spanPatch.fontWeight) };
            const spans = applySpanStyle(t.spans, at, at + want.length, p);
            // a weight change alters glyph widths: re-measure the box
            return { id: t.id, patch: { spans, ...syncTextBox({ ...t, spans }) } as Partial<VecObject> };
          }));
          markDirty();
          applied++;
          break;
        }
        const ids = refsOf(a.refs);
        if (ids.length === 0) { drop(`style: no object matches ${JSON.stringify((a.refs ?? []).slice(0, 3))} — use an id, g:<group>, a role (title/cta/badge…) or the exact text`); break; }
        const patch: Record<string, unknown> = {};
        const styleGrad = sanitizeGradient(a.fill);
        if (styleGrad) patch.fill = styleGrad;
        else if (typeof a.fill === "string" && (HEX.test(a.fill) || a.fill === "transparent")) patch.fill = a.fill;
        if (typeof a.stroke === "string" && (HEX.test(a.stroke) || a.stroke === "none" || a.stroke === "transparent")) {
          patch.stroke = a.stroke;
          if (a.stroke !== "none" && num(a.strokeWidth, 0, 64)) patch.strokeWidth = a.strokeWidth;
        } else if (num(a.strokeWidth, 0, 64)) {
          patch.strokeWidth = a.strokeWidth;
        }
        if (num(a.opacity, 0, 100)) patch.opacity = Math.round(a.opacity);
        if (typeof a.text === "string" && a.text.trim()) patch.text = a.text.trim().slice(0, 120);
        if (num(a.fontSize, 8, 400)) patch.fontSize = Math.round(a.fontSize);
        // B6: a lone fontWeight used to die here (patch stayed empty → drop).
        // Resolve it per object against each text's CURRENT family instead.
        const wantWeight = num(a.fontWeight, 100, 900) ? Math.round(a.fontWeight as number) : undefined;
        if (typeof a.fontFamily === "string" && FONTS.some((f) => f.key === a.fontFamily)) {
          patch.fontFamily = a.fontFamily;
          if (wantWeight !== undefined) patch.fontWeight = nearestWeight(a.fontFamily, wantWeight);
        }
        let clearShadow = false;
        if ("shadow" in (a as { shadow?: unknown })) {
          const s = sanitizeShadow((a as { shadow?: unknown }).shadow);
          if (s) patch.shadow = s;
          else if ((a as { shadow?: unknown }).shadow === null) clearShadow = true;
        }
        let clearRepeat = false;
        if ("repeat" in (a as { repeat?: unknown })) {
          const r = sanitizeRepeat((a as { repeat?: unknown }).repeat);
          if (r) patch.repeat = r;
          else if ((a as { repeat?: unknown }).repeat === null) clearRepeat = true;
        }
        // curve 0 = straighten (kept as a key so the re-layout below runs)
        if (typeof (a as { curve?: unknown }).curve === "number") (patch as Record<string, unknown>).curve = cleanCurve((a as { curve?: unknown }).curve);
        const clearAny = clearShadow || clearRepeat;
        if (Object.keys(patch).length === 0 && wantWeight === undefined && !clearAny) { drop("style: nothing to change — no valid style fields"); break; }
        // per-object patch: lone fontWeight resolves against each text's
        // current family; shared-patch semantics otherwise unchanged.
        const perFor = (o: VecObject): Record<string, unknown> | null => {
          if (!o) return null;
          const per: Record<string, unknown> = { ...patch };
          if (o.kind !== "text") delete per.curve;
          if (o.kind === "image") {
            for (const key of ["fill", "stroke", "strokeWidth", "text", "fontSize", "fontFamily", "fontWeight"]) delete per[key];
          } else if (o.kind === "line") {
            for (const key of ["fill", "text", "fontSize", "fontFamily", "fontWeight"]) delete per[key];
          } else if (o.kind === "path" && !isClosedPath(o.d ?? "")) {
            for (const key of ["fill", "text", "fontSize", "fontFamily", "fontWeight"]) delete per[key];
          } else if (o.kind !== "text") {
            for (const key of ["text", "fontSize", "fontFamily", "fontWeight"]) delete per[key];
          }
          if (wantWeight !== undefined && per.fontWeight === undefined && o.kind === "text") {
            per.fontWeight = nearestWeight(o.fontFamily, wantWeight);
          }
          // any text-metric change re-lays the box (size/font/weight changed
          // glyph extents but the stale w/h stayed: selection, hit-test and
          // the overlap audit all lied). New text: old letter spans no longer
          // point at the same characters, so they go.
          if (o.kind === "text" && ["text", "fontSize", "fontFamily", "fontWeight", "curve"].some((k) => k in per)) {
            if (typeof per.text === "string" && per.text !== o.text) per.spans = undefined;
            if ("curve" in per) {
              if (!per.curve) per.curve = undefined;
              else per.wrapW = null;
            }
            const next = { ...o, ...per } as typeof o;
            const m = syncTextBox(next);
            per.lines = m.lines;
            per.w = Math.max(20, Math.round(m.w));
            per.h = Math.max(10, Math.round(m.h));
            // a curve change reshapes the box: keep it centred
            if ("curve" in per && !o.onPath) {
              per.x = Math.round(o.x + o.w / 2 - (per.w as number) / 2);
              per.y = Math.round(o.y + o.h / 2 - (per.h as number) / 2);
            }
          }
          // A whole-text recolor must win over per-word fills (e.g. a compose
          // accent span) — otherwise "make STREAMING blue" lands invisibly.
          if (o.kind === "text" && typeof per.fill === "string" && o.spans?.some((sp) => sp.fill)) {
            per.spans = o.spans.map(({ fill: _f, ...rest }) => rest).filter((sp) => Object.keys(sp).length > 2);
          }
          if (Object.keys(per).length === 0) return null;
          if (
            o.kind !== "text" &&
            per.fontWeight !== undefined &&
            (patch as Record<string, unknown>).fontWeight === undefined &&
            Object.keys(per).every((k) => k === "fontWeight")
          ) {
            return null; // weight-only resolution is text-only
          }
          return per;
        };
        const cur = useDoc.getState();
        const idSet = new Set(ids);
        const updates: { id: string; patch: Partial<VecObject> }[] = [];
        for (const o of cur.objects) {
          if (!idSet.has(o.id)) continue;
          if (clearAny && Object.keys(patch).length === 0 && wantWeight === undefined) {
            updates.push({ id: o.id, patch: {} as Partial<VecObject> });
            continue;
          }
          const per = perFor(o);
          if (per) updates.push({ id: o.id, patch: per as Partial<VecObject> });
          else if (clearAny) updates.push({ id: o.id, patch: {} as Partial<VecObject> });
        }
        if (updates.length === 0) { drop("style: no compatible style fields for the selected objects"); break; }
        ensureLiveCheckpoint();
        // apply after checkpoint so undo returns here (updateObject itself
        // holds no history; checkpoint must precede the mutation)
        useDoc.getState().updateObjects(updates);
        if (clearAny) {
          const gone = new Set(updates.map((u) => u.id));
          useDoc.setState((s) => ({
            objects: s.objects.map((o) => {
              if (!gone.has(o.id)) return o;
              const rest = { ...o } as VecObject & { shadow?: unknown; repeat?: unknown };
              if (clearShadow) delete rest.shadow;
              if (clearRepeat) delete rest.repeat;
              return rest as VecObject;
            }),
          }));
        }
        markDirty();
        applied++;
        break;
      }
      case "transform": {
        // A ref-less transform targets the user's current selection. This
        // lets the model repair selected layout items even when it omits refs.
        const ids = a.refs?.length ? refsOf(a.refs) : userSel();
        if (ids.length === 0) { drop(`transform: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
        const cur = useDoc.getState();
        const jobs: { id: string; p: Partial<VecObject> }[] = [];
        const idSet = new Set(ids);
        for (const o of cur.objects) {
          if (!idSet.has(o.id)) continue;
          const p: Partial<VecObject> = {};
          if (num(a.dx, -100000, 100000) || num(a.dy, -100000, 100000)) {
            if (num(a.dx, -100000, 100000)) p.x = Math.round(o.x + (a.dx ?? 0));
            if (num(a.dy, -100000, 100000)) p.y = Math.round(o.y + (a.dy ?? 0));
          }
          // x/y are page-centered absolute targets; dx/dy remain relative.
          if (num(a.x, -100000, 100000)) p.x = Math.round(a.x);
          if (num(a.y, -100000, 100000)) p.y = Math.round(a.y);
          if (num(a.w, 1, 10000)) p.w = Math.round(a.w);
          if (num(a.h, 1, 10000)) p.h = Math.round(a.h);
          if (num(a.rotation, -3600, 3600)) p.rotation = Math.round(a.rotation * 10) / 10;
          if (Object.keys(p).length > 0) jobs.push({ id: o.id, p });
        }
        if (jobs.length === 0) { drop("transform: nothing to change — no valid fields"); break; }
        // same page clamp as buildObject: added shapes can't leave the page,
        // transformed ones shouldn't either (a shrunken/far move that strands
        // an object off-canvas reads as deletion with no undo hint otherwise)
        {
          const pg = useDoc.getState().page;
          const M = 96;
          const loX = -pg.w / 2 - M, hiX = pg.w / 2 + M - 8;
          const loY = -pg.h / 2 - M, hiY = pg.h / 2 + M - 8;
          const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
          for (const j of jobs) {
            if (j.p.x !== undefined) j.p.x = clampN(j.p.x, loX, hiX);
            if (j.p.y !== undefined) j.p.y = clampN(j.p.y, loY, hiY);
            if (j.p.w !== undefined) j.p.w = Math.max(2, Math.min(j.p.w, pg.w + M * 2));
            if (j.p.h !== undefined) j.p.h = Math.max(2, Math.min(j.p.h, pg.h + M * 2));
          }
        }
        // text: a new width is a new wrap width, and the box is re-measured
        // (a raw w left the old lines and wrapW, so the box lied about the glyphs)
        for (const j of jobs) {
          const o = cur.objects.find((x) => x.id === j.id);
          if (!o || o.kind !== "text" || (j.p.w === undefined && j.p.h === undefined)) continue;
          const t = { ...o, ...(j.p.w !== undefined ? { wrapW: j.p.w } : {}) } as typeof o;
          delete j.p.h; // text height follows its lines
          Object.assign(j.p, { wrapW: t.wrapW }, syncTextBox(t));
        }
        ensureLiveCheckpoint();
        useDoc.getState().updateObjects(withClipFollowers(useDoc.getState().objects, jobs.map(({ id, p }) => ({ id, patch: p }))));
        markDirty();
        applied++;
        break;
      }
      case "arrange": {
        const ids = a.refs?.length ? refsOf(a.refs) : [];
        if (a.refs?.length && ids.length === 0) { drop(`arrange: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
        const before = pastLen();
        const run = () => {
          const s = useDoc.getState();
          if (a.to === "front") s.bringToFront();
          else if (a.to === "back") s.sendToBack();
          else if (a.to === "forward") s.bringForward();
          else if (a.to === "backward") s.sendBackward();
          if (a.distribute) s.distributeSelection(a.distribute);
        };
        let alignedUnits = 0;
        if (a.align) {
          // same unit-aware path as the align op (groups move as blocks)
          const r = alignUnits(ids.length ? ids : useDoc.getState().selection, a.align);
          alignedUnits = r.moved;
          if (r.moved > 0) markDirty();
        }
        if (a.to || a.distribute) {
          if (ids.length > 0) withSelection(ids, run);
          else run();
        }
        if (pastLen() > before || alignedUnits > 0) applied++;
        // No-op reorder (already there) pushes no history by design — say so
        // instead of leaving the brain thinking the move landed.
        else if (a.to && !a.align && !a.distribute) drop(`arrange: already ${a.to} — nothing changed`);
        break;
      }
      case "align": {
        // Unit-aware: refs (or the selection, or — failing both — all content)
        // become units where a group moves as ONE block, so aligning a list to
        // a headline never scatters bullets from their text.
        const refIds = (a as { refs?: (number | string)[] }).refs?.length ? refsOf((a as { refs?: (number | string)[] }).refs) : [];
        const selIds = useDoc.getState().selection;
        const ids = refIds.length ? refIds : selIds.length >= 2 ? selIds : contentIds();
        const r = alignUnits(ids, a.mode);
        if (r.moved > 0) { markDirty(); applied++; }
        else drop(r.units < 2 ? "align: already aligned — those elements share one layout block" : "align: already aligned — nothing changed");
        break;
      }
      case "distribute": {
        const refIds = (a as { refs?: (number | string)[] }).refs?.length ? refsOf((a as { refs?: (number | string)[] }).refs) : [];
        if (refIds.length >= 3) {
          const before = pastLen();
          withSelection(refIds, () => useDoc.getState().distributeSelection(a.axis));
          if (pastLen() > before) applied++;
          else drop("distribute: already even — nothing changed");
          break;
        }
        const before = pastLen();
        st.distributeSelection(a.axis);
        if (pastLen() > before) applied++;
        else drop(useDoc.getState().selection.length < 3
          ? "distribute: select 3+ objects to distribute"
          : "distribute: already even — nothing changed");
        break;
      }
      case "select": {
        const ids = refsOf(a.refs);
        // B5: all-stale refs must not wipe the selection — later
        // selection-based ops in the same batch would silently no-op.
        if (ids.length === 0) { drop("select: no matching objects — keeping selection"); break; }
        st.setSelection(ids);
        break;
      }
      case "stack": {
        // layout primitive: sequential placement from (x,y); text measures naturally
        // two passes so cross-axis centering uses the FINAL max, not a running max
        if (!Array.isArray(a.items) || a.items.length === 0) break;
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) break;
        if (a.dir !== "x" && a.dir !== "y") break;
        const gap = num(a.gap, 0, 500) ? Math.round(a.gap as number) : 16;
        const align = a.align === "start" || a.align === "center" || a.align === "end" ? a.align : "start";
        const fakeSt = useDoc.getState();
        const built: VecObject[] = [];
        // the fill the model asked for: buildObject's contrast repair judged it
        // at (a.x, a.y), before each item reaches its real spot
        const wantedFill = new Map<VecObject, string | Gradient>();
        let skippedBlanks = 0;
        for (const it of a.items.slice(0, 20)) {
          if (!it || typeof it !== "object") continue;
          const item = it as StackItem & { kind: string };
          if (item.kind !== "rect" && item.kind !== "ellipse" && item.kind !== "line" && item.kind !== "text") continue;
          // text items without text would invent "Hello" boxes — skip honestly
          if (item.kind === "text" && !(typeof item.text === "string" && item.text.trim())) {
            skippedBlanks++;
            continue;
          }
          const add = {
            op: "add" as const,
            kind: item.kind as "rect" | "ellipse" | "line" | "text",
            x: Math.round(a.x), y: Math.round(a.y),
            w: num(item.w, 2, 2000) ? Math.round(item.w as number) : 120,
            h: num(item.h, 2, 2000) ? Math.round(item.h as number) : 60,
            fill: item.fill, stroke: item.stroke, strokeWidth: item.strokeWidth,
            opacity: item.opacity, rotation: item.rotation, rx: item.rx,
            text: item.text, fontSize: item.fontSize, fontFamily: item.fontFamily,
            fontWeight: item.fontWeight, wrapW: item.wrapW, shadow: item.shadow,
          };
          const obj = buildObject(add, fakeSt);
          if (obj) {
            built.push(obj);
            const f = item.fill;
            if (obj.kind === "text" && typeof f === "string" && HEX.test(f)) wantedFill.set(obj, f);
          }
        }
        if (built.length === 0) {
          if (skippedBlanks > 0) drop(`stack: skipped ${skippedBlanks} text item${skippedBlanks === 1 ? "" : "s"} with no text`);
          break;
        }
        if (skippedBlanks > 0) drop(`stack: skipped ${skippedBlanks} text item${skippedBlanks === 1 ? "" : "s"} with no text`);
        const crossMax = Math.max(...built.map((o) => (a.dir === "x" ? o.h : o.w)));
        // keep the stack on the page: slide its start back when it would run
        // off the far edge; items that still can't fit are dropped (named)
        const pgS = useDoc.getState().page;
        const along = (o: VecObject) => (a.dir === "x" ? o.w : o.h);
        const total = built.reduce((t, o) => t + along(o), 0) + gap * (built.length - 1);
        const lo = a.dir === "x" ? -pgS.w / 2 : -pgS.h / 2, hi = a.dir === "x" ? pgS.w / 2 : pgS.h / 2;
        let start = Math.round(a.dir === "x" ? a.x : a.y);
        if (start + total > hi) start = Math.round(Math.max(lo, hi - total));
        if (start < lo) start = Math.round(lo);
        // cross axis: buildObject's bleed clamp (raw a.x/a.y overwrote it)
        const crossHalf = (a.dir === "x" ? pgS.h : pgS.w) / 2;
        const cross = Math.round(Math.min(crossHalf + 96 - 8, Math.max(-crossHalf - 96, a.dir === "x" ? a.y : a.x)));
        let cx = a.dir === "x" ? start : cross, cy = a.dir === "y" ? start : cross;
        let offPage = 0;
        for (const obj of built) {
          if ((a.dir === "x" ? cx : cy) + along(obj) > hi + 1) { offPage++; continue; }
          obj.x = cx; obj.y = cy;
          if (a.dir === "x" && align !== "start") {
            const shift = align === "center" ? Math.round((crossMax - obj.h) / 2) : crossMax - obj.h;
            if (shift > 0) obj.y += shift;
          } else if (a.dir === "y" && align !== "start") {
            const shift = align === "center" ? Math.round((crossMax - obj.w) / 2) : crossMax - obj.w;
            if (shift > 0) obj.x += shift;
          }
          const want = wantedFill.get(obj);
          if (want !== undefined && obj.kind === "text") {
            obj.fill = want;
            repairFreshText(obj, useDoc.getState().objects);
          }
          if (!putOne(obj)) continue;
          if (a.dir === "x") cx += obj.w + gap;
          else cy += obj.h + gap;
        }
        if (offPage > 0) drop(`stack: ${offPage} item${offPage === 1 ? "" : "s"} didn't fit on the page`);
        break;
      }
      case "duplicate":
      case "duplicateSelection": {
        const before = pastLen();
        if (a.op === "duplicate") {
          const ids = refsOf(a.refs);
          if (ids.length === 0) { drop(`duplicate: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
          const duped = withSelection(ids, () => {
            useDoc.getState().duplicateSelection();
            return useDoc.getState().selection;
          });
          duped.forEach((id) => projectIds?.add(id));
        } else {
          const beforeIds = new Set(useDoc.getState().objects.map((o) => o.id));
          st.duplicateSelection();
          useDoc.getState().objects.forEach((o) => {
            if (!beforeIds.has(o.id)) projectIds?.add(o.id);
          });
        }
        if (pastLen() > before) applied++;
        break;
      }
      case "copy": {
        // strict: explicit refs only, into the AI-only clipboard — never the
        // user's clipboard, never "whatever happens to be selected"
        const ids = refsOf((a as { refs?: (number | string)[] }).refs);
        if (ids.length === 0) { drop(`copy: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
        const live = useDoc.getState();
        const clip = clipSnapshot(live.objects, ids, live.page, 100);
        if (!clip) { drop("copy: nothing copyable (locked/hidden objects are skipped)"); break; }
        useDoc.setState({ aiClipboard: clip });
        applied++;
        break;
      }
      case "paste": {
        const pa = a as { source?: string; x?: number; y?: number; dx?: number; dy?: number };
        const fromUser = pa.source === "user";
        if (fromUser && !ctx?.allowUserPaste) { drop("paste: your clipboard is only used when you ask me to paste"); break; }
        const live = useDoc.getState();
        const clip = fromUser ? live.clipboard : live.aiClipboard;
        if (!clip) { drop(fromUser ? "paste: your clipboard is empty — copy something with Ctrl+C first" : "paste: nothing copied yet — copy with refs first"); break; }
        const hasXY = Number.isFinite(pa.x) || Number.isFinite(pa.y);
        const hasD = Number.isFinite(pa.dx) || Number.isFinite(pa.dy);
        if (!hasXY && !hasD) { drop("paste: needs a position (x,y or dx,dy)"); break; }
        const selBefore = live.selection;
        const n0 = live.pasteClipboard(clip, hasXY ? { x: pa.x, y: pa.y } : { dx: pa.dx, dy: pa.dy });
        if (n0 === 0) { drop("paste: canvas is full (2000 objects)"); break; }
        if (n0 < clip.objects.length) drop(`paste: only ${n0} of ${clip.objects.length} fit (canvas limit)`);
        // strict placement: keep the pasted block on the page when it fits
        const after = useDoc.getState();
        const got = after.objects.filter((o) => after.selection.includes(o.id));
        got.forEach((o) => projectIds?.add(o.id));
        // like putAll: the paste's own history push IS the batch checkpoint (or
        // is folded into an earlier one), and selection stays the user's
        const folded = liveCheckpointed;
        liveCheckpointed = true;
        useDoc.setState((s) => ({
          selection: selBefore,
          ...(folded ? { past: s.past.slice(0, -1), pastPage: s.pastPage.slice(0, -1) } : {}),
        }));
        if (got.length) {
          const x0 = Math.min(...got.map((o) => o.x)), y0 = Math.min(...got.map((o) => o.y));
          const x1 = Math.max(...got.map((o) => o.x + o.w)), y1 = Math.max(...got.map((o) => o.y + o.h));
          const hw = after.page.w / 2, hh = after.page.h / 2;
          const fx = x0 < -hw ? -hw - x0 : x1 > hw ? hw - x1 : 0;
          const fy = y0 < -hh ? -hh - y0 : y1 > hh ? hh - y1 : 0;
          if ((fx || fy) && x1 - x0 <= after.page.w && y1 - y0 <= after.page.h) {
            after.updateObjects(got.map((o) => ({ id: o.id, patch: { x: Math.round(o.x + fx), y: Math.round(o.y + fy) } })));
          }
        }
        applied++;
        break;
      }
      case "group": {
        const ids = refsOf(a.refs);
        if (ids.length < 2) { drop("group: need 2+ matching objects — nothing grouped"); break; }
        const live = useDoc.getState();
        const editable = ids.filter((id) => {
          const o = live.objects.find((x) => x.id === id);
          return !!o && !o.locked && !o.hidden;
        });
        if (new Set(editable).size < 2) { drop("group: need 2+ editable objects — nothing grouped"); break; }
        ensureLiveCheckpoint();
        const gid = uid();
        const target = new Set(editable);
        useDoc.setState((s) => ({
          objects: s.objects.map((o) =>
            target.has(o.id) ? ({ ...o, groupId: gid } as VecObject) : o
          ),
        }));
        markDirty();
        applied++;
        break;
      }
      case "ungroup": {
        const ids = refsOf(a.refs);
        if (ids.length === 0) { drop(`ungroup: no object matches ${JSON.stringify(((a as { refs?: unknown[] }).refs ?? []).slice(0, 3))}`); break; }
        const live = useDoc.getState();
        const gids = new Set<string>();
        for (const id of ids) {
          const o = live.objects.find((x) => x.id === id) as (VecObject & { groupId?: unknown }) | undefined;
          const g = o?.groupId;
          if (typeof g === "string" && g.length > 0) gids.add(g);
        }
        if (gids.size === 0) { drop("ungroup: selection is not grouped — nothing ungrouped"); break; }
        ensureLiveCheckpoint();
        useDoc.setState((s) => ({
          objects: s.objects.map((o) => {
            const g = (o as { groupId?: unknown }).groupId;
            if (typeof g === "string" && gids.has(g)) {
              const { groupId: _drop, ...rest } = o as VecObject & { groupId?: unknown };
              return rest as VecObject;
            }
            return o;
          }),
        }));
        markDirty();
        applied++;
        break;
      }
      case "boolean": {
        const ids = refsOf(a.refs);
        if (ids.length < 2) { drop("boolean: need 2+ matching shapes — nothing combined"); break; }
        const modes: BooleanMode[] = ["union", "subtract", "intersect", "exclude"];
        const mode: BooleanMode = modes.includes((a as { mode?: BooleanMode }).mode as BooleanMode)
          ? (a as { mode: BooleanMode }).mode
          : "union";
        const live = useDoc.getState();
        const res = combineObjects(live.objects, ids, mode, live.objects.length + 1);
        if ("error" in res) { drop(`boolean: ${res.error}`); break; }
        ensureLiveCheckpoint();
        useDoc.setState((s) => ({
          objects: applyCombine(s.objects, res),
          selection: [res.object.id],
        }));
        projectIds?.add(res.object.id);
        markDirty();
        applied++;
        break;
      }
      case "clip": {
        // NestClip through the same store ops the UI uses (one source of
        // truth for paint order, validation and fitting).
        const spec = (a as { frame?: unknown }).frame;
        let frameId: string | null = null;
        let createdFrame: string | null = null;
        let frameCheckpointed = false;
        if (spec && typeof spec === "object") {
          // inline frame: created here because same-batch objects can't be ref'd.
          // Through putOne: the batch's one history step, selection stays the user's.
          const f = spec as ClipFrameSpec;
          const frameObj = buildObject({ op: "add", kind: f.kind, x: f.x, y: f.y, w: f.w, h: f.h, fill: f.fill, rx: f.rx, sides: f.sides, points: f.points, rotation: f.rotation }, useDoc.getState());
          frameCheckpointed = !liveCheckpointed;
          const put = frameObj && putOne(frameObj);
          if (!put) { drop("clip: canvas is full — frame not created"); break; }
          applied--; // the frame is part of this one clip op (counted below)
          frameId = createdFrame = put.id;
        } else {
          frameId = refsOf([spec as number | string])[0] ?? null;
        }
        const live = useDoc.getState();
        const frame = frameId ? live.objects.find((o) => o.id === frameId) : undefined;
        if (!frame) { drop(`clip: frame ${JSON.stringify(spec).slice(0, 40)} not found`); break; }
        if (!isClipFrame(frame)) { drop(`clip: ${frame.kind} can't be a frame — use a closed shape (rect/ellipse/polygon/star/closed path) or text`); break; }
        // validate every content first: a rejected clip leaves nothing half-done
        const contentIds = refsOf((a as { refs?: (number | string)[] }).refs).filter((id) => id !== frame.id);
        const bad = contentIds.length ? nestManyError(live.objects, contentIds, frame.id) : null;
        if (contentIds.length === 0 || bad) {
          drop(contentIds.length === 0 ? "clip: no content matches those refs" : `clip: ${bad}`);
          if (createdFrame) {
            // roll the frame back fully: no dead id, no no-op undo step
            const dead = createdFrame;
            useDoc.setState((s) => ({
              objects: s.objects.filter((o) => o.id !== dead),
              selection: s.selection.filter((id) => id !== dead),
              ...(frameCheckpointed ? { past: s.past.slice(0, -1), pastPage: s.pastPage.slice(0, -1) } : {}),
            }));
            if (frameCheckpointed) liveCheckpointed = false;
            projectIds?.delete(dead);
          }
          break;
        }
        withSelection(contentIds, () => useDoc.getState().nestClipSelection(frame.id));
        const nested = useDoc.getState().objects.filter((o) => contentIds.includes(o.id) && clipRefOf(o) === frame.id);
        if (nested.length === 0) { drop("clip: nothing was clipped"); break; }
        // fit: images cover their frame by default (the "photo in a shape"
        // case); everything else keeps its position unless asked
        const want = (a as { fit?: string }).fit;
        const fit = want ?? (nested.every((o) => o.kind === "image") ? "fill" : "none");
        const ids = nested.map((o) => o.id);
        if (fit === "fill" || fit === "fit") withSelection(ids, () => useDoc.getState().fitClipContent(fit));
        else if (fit === "center") withSelection(ids, () => useDoc.getState().centerClipContent());
        markDirty();
        applied++;
        break;
      }
      case "unclip": {
        const ids = refsOf((a as { refs?: (number | string)[] }).refs);
        const live = useDoc.getState();
        // a content ref releases itself; a frame ref releases everything in it
        const release = new Set<string>();
        for (const id of ids) {
          const o = live.objects.find((x) => x.id === id);
          if (!o) continue;
          if (clipRefOf(o)) release.add(o.id);
          else for (const c of live.objects) if (clipRefOf(c) === o.id) release.add(c.id);
        }
        if (release.size === 0) { drop("unclip: nothing clipped matches those refs"); break; }
        withSelection([...release], () => useDoc.getState().extractClipSelection());
        markDirty();
        applied++;
        break;
      }
      case "delete":
      case "deleteSelection": {
        // full access: Jimoo may touch any user art, no warning (per product choice)
        void strict;
        void projectIds;
        const before = pastLen();
        if (a.op === "delete") {
          const ids = refsOf(a.refs);
          // Silent no-match is the duplicate factory: the model sees the
          // object still there next round and builds on top of it. Say so.
          if (ids.length === 0) {
            flash("couldn't match those refs — nothing deleted");
            drop("delete: couldn't match those refs — nothing deleted");
            break;
          }
          withSelection(ids, () => useDoc.getState().deleteSelection());
        } else if (userSel().length === 0) {
          flash("nothing selected — select objects first");
        } else {
          withSelection(userSel(), () => useDoc.getState().deleteSelection());
        }
        if (pastLen() > before) applied++;
        break;
      }
      default:
        break;
      }
    } catch {
      // one bad action never aborts the batch
      continue;
    }
  }
  // FIX LAYER v2: buried-text lift (repair only). Full access is preserved —
  // the model may still arrange/delete anything. If its own text ended up
  // fully covered by an opaque shape above it (the Omi bury bug), reorder it
  // to front in the same batch. No extra history: the loop's checkpoint/squash
  // already covers this batch; single-turn batches keep today's semantics.
  if (applied > 0) {
    try {
      const cur = useDoc.getState().objects;
      // only this session's own text is reordered; user z-order is theirs
      const fixed = liftBuriedTexts(cur, projectIds);
      if (fixed !== cur) {
        useDoc.setState({ objects: fixed, dirty: true, future: [], futurePage: [] });
      }
    } catch {
      // lift never breaks the batch
    }
  }
  return applied;
}
