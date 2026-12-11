import { useDoc } from "../store/doc";
import { isGradient, isShadow } from "../canvas/types";
import { activeBrand } from "../brand/kit";
import { blueprintGeometry, normalizeLayoutBlueprint } from "../layout/blueprint";
import { readComposition, type ComposeSpec } from "../layout/compose";
import { inferRoles, regionMap, groupSummaries, collapseForWire, wireObject, type GroupView, type WireObject } from "./scene";

export interface CanvasObjectView {
  i: number;
  id: string;
  kind: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  // text-only extras (cheap, big win for wrap prediction)
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  wrapW?: number | null;
  /** laid-out line count (stored) — wrap/height prediction without metrics */
  nl?: number;
  /** horizontal center (rounded) — alignment math without model arithmetic */
  cx?: number;
  // shape-identity extras (only when meaningful — a star must not look like a dot)
  rx?: number;
  sides?: number;
  points?: number;
  /** image pixel size — aspect + weight cue (bytes never leave) */
  naturalW?: number;
  naturalH?: number;
  /** drop shadow present (1) — token-light flag so the brain keeps it */
  sh?: 1;
  /** live repeat mode — the copies are drawn but are not separate objects */
  rp?: "radial" | "grid" | "mirror";
  /** text on an arc (degrees) / attached to a path (1) */
  curve?: number;
  onPath?: 1;
  /** groupId — members share it; address the whole group with ref "g:<id>" */
  g?: string;
  /** NestClip: id of the frame this object is cropped to */
  clip?: string;
  /** inferred role hint (scene.ts): bg/band/panel/button/headline/sub/body/cta/... */
  role?: string;
  /** image subject (asset title) — content cue without sending bytes */
  alt?: string;
}

export interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasIssue {
  type: "off-page" | "overlap" | "contrast";
  /** summary indexes (objects[].i) of the involved objects */
  refs: number[];
  note: string;
}

export interface CanvasSummary {
  page: { w: number; h: number; name: string; presetId: string };
  count: number;
  kinds: Record<string, number>;
  selection: { kind: string; x: number; y: number; w: number; h: number; rotation: number }[];
  selCount: number;
  selIdx: number[];
  recents: string[];
  /** Layer order = array order. Capped at 60 after group collapse; default-
   *  valued fields are omitted on the wire (see scene.wireObject). */
  objects: WireObject[];
  /** groups (largest first); collapsed ones are not listed in objects */
  groups?: GroupView[];
  /** members hidden inside collapsed groups (they exist; address via g: ref) */
  collapsedCount?: number;
  /** 3x3 page map: occupancy, ground colour, roles present */
  regions?: string[];
  /** largest texts first: the type hierarchy at a glance */
  hier?: string[];
  /** round 2 only: critic problems the local fixers could not resolve */
  critique?: string[];
  /** live compose recipe (layout/palette/type + slots) — edit it with a compose patch */
  composition?: ComposeSpec;
  /** clipboard COUNTS only (never contents): what a paste could insert */
  clipboard?: { user: number; userKinds: string; ai: number };
  truncated: boolean;
  droppedCount?: number;
  /** self-audit: layout problems the brain should fix in its next round */
  issues?: CanvasIssue[];
  /** token-light sight helpers: snap grid + safe area + largest empty rects.
   *  The brain MUST place new x,y inside safe (or inside a free box). */
  grid?: { step: number; margin: number };
  safe?: { x: number; y: number; w: number; h: number };
  free?: FreeRect[];
  /** % of safe area covered by visible objects (density signal) */
  coverPct?: number;
  /** Shared human/AI column and baseline guide geometry. */
  blueprint?: {
    columns: { x: number; w: number }[];
    gutter: number;
    margin: number;
    baseline: number;
    visible: boolean;
  };
}

const MAX_OBJECTS = 60;

const lum = (hex: string): number | null => {
  if (typeof hex !== "string") return null; // gradient fills have no single luminance
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** Mean stop luminance for the gradient view token `gradient(angle:c1→c2…)`. */
const gradLum = (token: string): number | null => {
  const m = /^gradient\(\d+:(.+)\)$/.exec(token);
  if (!m) return null;
  const ls = m[1].split("→").map((c) => lum(c)).filter((l): l is number => l != null);
  if (ls.length === 0) return null;
  return ls.reduce((a, b) => a + b, 0) / ls.length;
};

/** Luminance for audit sampling: hex directly, gradient tokens via stops. */
const paintLum = (fill: string): number | null =>
  lum(fill) ?? (fill.startsWith("gradient(") ? gradLum(fill) : null);

/** Token-light free-space: largest empty rects inside safe.
 *  Guillotine split of safe by each visible obstacle (+8px pad), keep 8
 *  largest >=40x40. O(60*8), sync, ~160 chars on the wire. */
function computeFree(
  safe: { x: number; y: number; w: number; h: number },
  obstacles: { x: number; y: number; w: number; h: number }[]
): FreeRect[] {
  let free: FreeRect[] = [{ ...safe }];
  for (const ob of obstacles) {
    const ox0 = Math.max(safe.x, ob.x - 8);
    const oy0 = Math.max(safe.y, ob.y - 8);
    const ox1 = Math.min(safe.x + safe.w, ob.x + ob.w + 8);
    const oy1 = Math.min(safe.y + safe.h, ob.y + ob.h + 8);
    if (ox0 >= ox1 || oy0 >= oy1) continue;
    const next: FreeRect[] = [];
    for (const f of free) {
      const fx0 = f.x, fy0 = f.y, fx1 = f.x + f.w, fy1 = f.y + f.h;
      // no overlap -> keep
      if (ox0 >= fx1 || ox1 <= fx0 || oy0 >= fy1 || oy1 <= fy0) {
        next.push(f);
        continue;
      }
      // split into left / right / top / bottom slabs
      if (ox0 > fx0) next.push({ x: fx0, y: fy0, w: ox0 - fx0, h: fy1 - fy0 });
      if (ox1 < fx1) next.push({ x: ox1, y: fy0, w: fx1 - ox1, h: fy1 - fy0 });
      const ix0 = Math.max(fx0, ox0), ix1 = Math.min(fx1, ox1);
      if (ix1 > ix0) {
        if (oy0 > fy0) next.push({ x: ix0, y: fy0, w: ix1 - ix0, h: oy0 - fy0 });
        if (oy1 < fy1) next.push({ x: ix0, y: oy1, w: ix1 - ix0, h: fy1 - oy1 });
      }
    }
    free = next;
    if (free.length > 24) {
      free.sort((a, b) => b.w * b.h - a.w * a.h);
      free = free.slice(0, 24);
    }
    if (free.length === 0) return [];
  }
  return free
    .filter((f) => f.w >= 40 && f.h >= 40)
    .sort((a, b) => b.w * b.h - a.w * a.h)
    .slice(0, 8)
    .map((f) => ({ x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h) }));
}

/** Luminance of the topmost opaque non-text layer under point (x,y),
 *  searching below index `underI`. White paper (1) when nothing under. */
function bgAt(
  objs: CanvasObjectView[],
  x: number,
  y: number,
  underI: number
): { bgLum: number | null; bgRef: number } {
  let bgLum: number | null = null;
  let bgRef = -1;
  for (let k = objs.length - 1; k >= 0; k--) {
    const s = objs[k];
    if (s.i >= underI || s.hidden) continue;
    if (s.kind === "text" || s.fill === "transparent" || s.opacity < 80) continue;
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
      const l = paintLum(s.fill);
      if (l == null) continue;
      bgLum = l;
      bgRef = s.i;
      break;
    }
  }
  return { bgLum, bgRef };
}

/** Self-audit for the brain: off-page, overlap (text-text AND text-shape),
 *  5-point contrast (catches band-edge straddle). Conservative, capped at 8. */
function auditIssues(objs: CanvasObjectView[], pageW: number, pageH: number): CanvasIssue[] {
  const issues: CanvasIssue[] = [];
  const halfW = pageW / 2;
  const halfH = pageH / 2;
  const pageArea = pageW * pageH;
  const isBackdrop = (o: CanvasObjectView) => {
    if (o.kind === "text" || pageArea <= 0 || o.w * o.h < pageArea * 0.72) return false;
    const ix = Math.max(0, Math.min(halfW, o.x + o.w) - Math.max(-halfW, o.x));
    const iy = Math.max(0, Math.min(halfH, o.y + o.h) - Math.max(-halfH, o.y));
    return ix * iy >= pageArea * 0.65;
  };
  const visible = objs.filter((o) => !o.hidden && !o.locked);
  const shown = objs.filter((o) => !o.hidden);
  for (const o of visible) {
    const outside =
      o.x < -halfW - 2 || o.y < -halfH - 2 || o.x + o.w > halfW + 2 || o.y + o.h > halfH + 2;
    if (outside && !isBackdrop(o)) {
      const label = o.kind === "text" ? `text "${(o.text ?? "").slice(0, 24)}"` : o.kind;
      issues.push({ type: "off-page", refs: [o.i], note: `${label} extends past the page edges` });
    }
  }
  const overlapOf = (
    A: { x: number; y: number; w: number; h: number },
    B: { x: number; y: number; w: number; h: number }
  ): number => {
    const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
    if (ox <= 0 || oy <= 0) return 0;
    const smaller = Math.min(A.w * A.h, B.w * B.h);
    return smaller > 0 ? (ox * oy) / smaller : 0;
  };
  const texts = visible.filter((o) => o.kind === "text");
  for (let a = 0; a < texts.length; a++) {
    for (let b = a + 1; b < texts.length; b++) {
      if (overlapOf(texts[a], texts[b]) > 0.35) {
        issues.push({ type: "overlap", refs: [texts[a].i, texts[b].i], note: `texts "${texts[a].text?.slice(0, 16)}" and "${texts[b].text?.slice(0, 16)}" overlap` });
      }
    }
  }
  // text-vs-shape: headline buried in a well/band by >35% of the text
  const shapes = shown.filter((o) => o.kind !== "text" && o.fill !== "transparent" && o.opacity >= 80);
  for (const t of texts) {
    for (const s of shapes) {
      if (s.i >= t.i) continue; // only shapes below the text can cover it meaningfully here
      // backdrops don't collide: a shape much larger than the text is a
      // background the text intentionally sits on (band/well), not clutter.
      // Without this every headline-on-band flags an issue and good builds
      // always roll back (the endless "canvas restored, say continue" loop).
      if (s.w * s.h > 3 * Math.max(1, t.w * t.h)) continue;
      if (overlapOf(t, s) > 0.5) {
        // large overlap with a shape below usually means straddle/misalignment,
        // not intentional framing — flag once per text
        issues.push({ type: "overlap", refs: [t.i, s.i], note: `text "${(t.text ?? "").slice(0, 20)}" overlaps ${s.kind} — check centering/padding` });
        break;
      }
    }
  }
  for (const t of texts) {
    const tLum = paintLum(t.fill);
    if (tLum == null) continue;
    // 5-point sample: center + 4 inset corners (catches straddle edges)
    const ix = Math.min(4, Math.max(0, t.w / 2 - 1));
    const iy = Math.min(4, Math.max(0, t.h / 2 - 1));
    const pts = [
      { x: t.x + t.w / 2, y: t.y + t.h / 2 },
      { x: t.x + ix, y: t.y + iy },
      { x: t.x + t.w - ix, y: t.y + iy },
      { x: t.x + ix, y: t.y + t.h - iy },
      { x: t.x + t.w - ix, y: t.y + t.h - iy },
    ];
    for (const p of pts) {
      const { bgLum, bgRef } = bgAt(objs, p.x, p.y, t.i);
      const eff = bgLum ?? 1; // nothing under = white paper
      if (Math.abs(tLum - eff) < 0.14) {
        issues.push({
          type: "contrast",
          refs: bgRef >= 0 ? [t.i, bgRef] : [t.i],
          note: `text "${(t.text ?? "").slice(0, 24)}" has low contrast on its background`,
        });
        break;
      }
    }
  }
  return issues.slice(0, 8);
}

/** Sighted canvas snapshot for the agent brain. The model addresses
 *  objects by their index `i` (refs); the client maps to live ids fresh
 *  every round. Image bytes never leave: images contribute metadata only. */
export function buildCanvasSummary(): CanvasSummary {
  const st = useDoc.getState();
  const layout = normalizeLayoutBlueprint(st.layoutBlueprint, st.page);
  const layoutGeometry = blueprintGeometry(st.page, layout);
  const kinds: Record<string, number> = {};
  for (const o of st.objects) kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
  const selSet = new Set(st.selection);
  const sel = st.objects
    .filter((o) => selSet.has(o.id))
    .slice(0, 50)
    .map((o) => ({
      kind: o.kind,
      x: Math.round(o.x),
      y: Math.round(o.y),
      w: Math.round(o.w),
      h: Math.round(o.h),
      rotation: o.rotation,
    }));
  const selIdx: number[] = [];
  st.objects.forEach((o, i) => {
    if (selSet.has(o.id)) selIdx.push(i);
  });
  const indexById = new Map(st.objects.map((o, i) => [o.id, i]));
  // gradient fills travel as a compact readable token, never "[object Object]"
  const fillView = (o: (typeof st.objects)[number]): string =>
    isGradient(o.fill)
      ? `gradient(${(o.fill.angle ?? 135)}:${o.fill.stops.map((s) => s.color).join("→")})`.slice(0, 64)
      : String(o.fill).slice(0, 24);
  const toView = (o: (typeof st.objects)[number]): CanvasObjectView => {
    const v: CanvasObjectView = {
      i: indexById.get(o.id) ?? 0,
      id: o.id,
      kind: o.kind,
      name: o.name.slice(0, 40),
      x: Math.round(o.x),
      y: Math.round(o.y),
      w: Math.round(o.w),
      h: Math.round(o.h),
      rotation: o.rotation,
      fill: fillView(o),
      stroke: String(o.stroke).slice(0, 24),
      strokeWidth: o.strokeWidth,
      opacity: o.opacity,
      locked: !!o.locked,
      hidden: !!o.hidden,
    };
    v.cx = Math.round(o.x + o.w / 2);
    if (o.groupId) v.g = o.groupId;
    if (o.clip && typeof o.clip.frameId === "string") v.clip = o.clip.frameId;
    if (isShadow((o as { shadow?: unknown }).shadow)) v.sh = 1;
    if (o.repeat && typeof o.repeat === "object") v.rp = (o.repeat as { mode?: unknown }).mode === "grid" ? "grid" : (o.repeat as { mode?: unknown }).mode === "mirror" ? "mirror" : "radial";
    if (o.kind === "text") {
      v.text = o.text.slice(0, 80);
      v.fontFamily = o.fontFamily;
      v.fontSize = Math.round(o.fontSize);
      v.fontWeight = o.fontWeight;
      v.wrapW = o.wrapW;
      if (Array.isArray(o.lines)) v.nl = o.lines.length;
      if (typeof o.curve === "number" && o.curve) v.curve = o.curve;
      if (o.onPath) v.onPath = 1;
    }
    if (o.kind === "rect" && o.rx > 0) v.rx = Math.round(o.rx);
    if (o.kind === "polygon" && o.sides !== 6) v.sides = o.sides;
    if (o.kind === "star") v.points = o.points;
    if (o.kind === "image") {
      if (o.naturalW > 0) v.naturalW = Math.round(o.naturalW);
      if (o.naturalH > 0) v.naturalH = Math.round(o.naturalH);
      if (o.asset?.title) v.alt = o.asset.title.slice(0, 40);
    }
    return v;
  };
  // sight uses the FULL canvas; only the wire list is capped at 60.
  // Scene graph v2: every view gets a role hint + group id; the WIRE list is
  // fitted by collapsing whole groups first (summarised in `groups`, ref
  // "g:<id>"), then tail-trimmed. Z-order is preserved either way.
  const allViews: CanvasObjectView[] = st.objects.map(toView);
  const roles = inferRoles(allViews, st.page);
  allViews.forEach((v, k) => { v.role = roles[k]; });
  const groupList = groupSummaries(allViews, roles);
  const { listed, collapsed } = collapseForWire(allViews, groupList, selSet, MAX_OBJECTS);
  const selectedViews = listed.filter((v) => selSet.has(v.id)).slice(-MAX_OBJECTS);
  const selectedIds = new Set(selectedViews.map((v) => v.id));
  const room = Math.max(0, MAX_OBJECTS - selectedViews.length);
  const tailViews = listed.filter((v) => !selectedIds.has(v.id)).slice(-room);
  const keepIds = new Set([...selectedViews, ...tailViews].map((v) => v.id));
  const wireViews = listed.filter((v) => keepIds.has(v.id));
  const collapsedCount = allViews.length - listed.length;
  const droppedCount = listed.length - wireViews.length;
  for (const g of groupList) if (collapsed.has(g.ref.slice(2))) g.collapsed = true;
  const groups = groupList.slice(0, 16);
  const regions = regionMap(allViews, roles, st.page);
  const hier = allViews
    .filter((v) => v.kind === "text" && !v.hidden)
    .sort((a, b) => (b.fontSize ?? 0) - (a.fontSize ?? 0))
    .slice(0, 6)
    .map((v) => `${v.fontSize}px "${(v.text ?? "").slice(0, 24)}"`);
  const objects = wireViews.map(wireObject);
  const composition = readComposition(st.objects);
  const isHex = (v: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
  const issues = auditIssues(allViews, st.page.w, st.page.h);
  // token-light placement frame: margin + safe + free rects so x,y are chosen
  // inside real empty space instead of blind guesses.
  const margin = Math.round(layoutGeometry.safe.x + st.page.w / 2);
  const pageArea = st.page.w * st.page.h;
  const isBackdrop = (o: CanvasObjectView) => {
    if (o.kind === "text" || pageArea <= 0 || o.w * o.h < pageArea * 0.72) return false;
    const ix = Math.max(0, Math.min(st.page.w / 2, o.x + o.w) - Math.max(-st.page.w / 2, o.x));
    const iy = Math.max(0, Math.min(st.page.h / 2, o.y + o.h) - Math.max(-st.page.h / 2, o.y));
    return ix * iy >= pageArea * 0.65;
  };
  const safe = {
    x: Math.round(layoutGeometry.safe.x),
    y: Math.round(layoutGeometry.safe.y),
    w: Math.round(layoutGeometry.safe.w),
    h: Math.round(layoutGeometry.safe.h),
  };
  const free = computeFree(
    safe,
    allViews.filter((o) => !o.hidden && !isBackdrop(o)).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }))
  );
  // whitespace % inside safe (0-100): density signal — crowded canvases need
  // air, empty ones need building. Union-area estimate, capped work.
  let coverPct = 0;
  try {
    const boxes = allViews.filter((o) => !o.hidden && !isBackdrop(o)).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
    const area = safe.w * safe.h;
    if (area > 0 && boxes.length > 0) {
      const cell = 40;
      const hit = new Set<string>();
      for (const b of boxes.slice(0, 60)) {
        const x0 = Math.max(safe.x, b.x), y0 = Math.max(safe.y, b.y);
        const x1 = Math.min(safe.x + safe.w, b.x + b.w), y1 = Math.min(safe.y + safe.h, b.y + b.h);
        for (let gx = Math.floor(x0 / cell); gx * cell < x1; gx++) {
          for (let gy = Math.floor(y0 / cell); gy * cell < y1; gy++) hit.add(gx + ":" + gy);
          if (hit.size > 4000) break;
        }
        if (hit.size > 4000) break;
      }
      coverPct = Math.min(100, Math.round((hit.size * cell * cell * 100) / area));
    }
  } catch {
    coverPct = 0;
  }
  // Key order is wire order: the server slices CANVAS at 4000 chars (the
  // client sends at most 4500), so the
  // frame (grid/safe/free/cover) AND the audit (issues) travel BEFORE the
  // object list — on crowded canvases objects truncate from the tail while
  // placement guidance and problems survive.
  const kit = activeBrand();
  return {
    page: { w: st.page.w, h: st.page.h, name: st.page.name, presetId: st.page.presetId },
    count: st.objects.length,
    kinds,
    grid: { step: 24, margin },
    blueprint: {
      columns: layoutGeometry.columns.map(({ x, w }) => ({ x: Math.round(x), w: Math.round(w) })),
      gutter: layout.gutter,
      margin: layout.margin,
      baseline: layout.baseline,
      visible: layout.visible,
    },
    // active brand kit: bounded (~120 chars) and early so it survives the
    // server's CANVAS slice. The palette token name is literally "brand" —
    // compose resolves it to the kit's colours (tokens.setBrandPalette).
    ...(kit
      ? {
          brand: {
            name: kit.name,
            palette: "brand",
            colors: { ground: kit.palette.ground, ink: kit.palette.ink, accent: kit.palette.accent },
            type: kit.type,
            ...(kit.voice ? { voice: kit.voice } : {}),
          },
        }
      : {}),
    safe,
    free,
    coverPct,
    ...(issues.length > 0 ? { issues } : {}),
    selection: sel,
    selCount: st.selection.length,
    selIdx: selIdx.slice(0, 50),
    // blank slate: empty canvas sends no taste history
    recents: st.objects.length === 0 ? [] : st.recents.filter(isHex).slice(0, 6),
    ...(groups.length > 0 ? { groups } : {}),
    ...(collapsedCount > 0 ? { collapsedCount } : {}),
    ...(allViews.length > 0 ? { regions, hier } : {}),
    ...(composition ? { composition } : {}),
    ...(st.clipboard || st.aiClipboard
      ? { clipboard: { user: st.clipboard?.objects.length ?? 0, userKinds: [...new Set((st.clipboard?.objects ?? []).map((o) => o.kind))].join(","), ai: st.aiClipboard?.objects.length ?? 0 } }
      : {}),
    objects,
    truncated: droppedCount > 0,
    droppedCount,
  };
}
