// One insert path for every image source (file import, Unsplash photos).
// Pure builders compute geometry; the store helpers commit each operation as
// exactly ONE undo step (never add + nest as two), and refuse no-ops.
import { uid, type ImageAsset, type ImageObj, type VecObject } from "./types";
import { isClipFrame, nestClipError, worldBBox } from "./clip";
import { useDoc, MAX_CANVAS_OBJECTS } from "../store/doc";

export interface ImageSource {
  src: string;
  naturalW: number;
  naturalH: number;
  name: string;
  asset?: ImageAsset;
}

interface Box { x: number; y: number; w: number; h: number }

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Uniform size that fits inside `maxW`×`maxH` (never upscales past natural). */
export function fitInside(nw: number, nh: number, maxW: number, maxH: number): { w: number; h: number } {
  const k = Math.min(1, maxW / nw, maxH / nh);
  return { w: Math.max(1, Math.round(nw * k)), h: Math.max(1, Math.round(nh * k)) };
}

/** Uniform size that covers `bw`×`bh` completely (may upscale). */
export function coverSize(nw: number, nh: number, bw: number, bh: number): { w: number; h: number } {
  const k = Math.max(bw / nw, bh / nh);
  return { w: Math.max(1, round1(nw * k)), h: Math.max(1, round1(nh * k)) };
}

/** Default placement size: fits 72% × 56% of the page (the old picker's rule). */
export function defaultImageSize(nw: number, nh: number, page: { w: number; h: number }) {
  return fitInside(nw, nh, page.w * 0.72, page.h * 0.56);
}

export function validSource(s: ImageSource): boolean {
  return (
    typeof s.src === "string" && s.src.length > 0 &&
    Number.isFinite(s.naturalW) && Number.isFinite(s.naturalH) &&
    s.naturalW > 0 && s.naturalH > 0 && s.naturalW <= 100000 && s.naturalH <= 100000
  );
}

/** Image object centred on (cx, cy) with the given size. */
export function buildImage(s: ImageSource, cx: number, cy: number, size: { w: number; h: number }, opacity = 100): ImageObj {
  return {
    id: uid(),
    name: (s.name || "image").slice(0, 100),
    kind: "image",
    x: Math.round(cx - size.w / 2),
    y: Math.round(cy - size.h / 2),
    w: size.w,
    h: size.h,
    rotation: 0,
    fill: "transparent",
    stroke: "none",
    strokeWidth: 0,
    opacity,
    src: s.src,
    naturalW: Math.round(s.naturalW),
    naturalH: Math.round(s.naturalH),
    ...(s.asset ? { asset: { ...s.asset } } : {}),
  };
}

/** Index to insert a photo at so it sits behind the copy: just below the first
 *  text object (end of stack when there is no text). */
export function behindTextIndex(objects: VecObject[]): number {
  const i = objects.findIndex((o) => o.kind === "text" && !o.hidden);
  return i < 0 ? objects.length : i;
}

/** True when any pixel is not fully opaque (sampled on a stride for speed;
 *  a transparent region is never a single pixel). */
export function hasAlpha(data: Uint8ClampedArray, stride = 4): boolean {
  for (let i = 3; i < data.length; i += 4 * stride) if (data[i] < 255) return true;
  return false;
}

/** Encode a decoded image for embedding: JPEG 0.9 for opaque photos, PNG only
 *  when it has transparency. A 1600-px photo as PNG is 3–8 MB — one of them
 *  filled the ~5 MB autosave quota and multiplied undo-history memory. */
export function encodeForEmbed(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): string {
  let opaque = false;
  try {
    opaque = !hasAlpha(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  } catch {
    // tainted / unreadable: keep the lossless default
  }
  return opaque ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
}

function flash(msg: string) {
  useDoc.setState({ jimooError: msg });
  setTimeout(() => {
    if (useDoc.getState().jimooError === msg) useDoc.setState({ jimooError: "" });
  }, 3000);
}

/** Commit a computed object list as one undo step and select `select`.
 *  Shared by every insert path (images here, SVG import in svgImport.ts). */
export function commitObjects(next: VecObject[], select: string[]) {
  const st = useDoc.getState();
  const before = st.objects;
  useDoc.setState({ objects: next, selection: select, dirty: true });
  if (!st.gestureActive) st.pushHistory(before);
}

/**
 * Add an image: at `at` (world point) or the page centre, default-sized,
 * behind text unless `onTop`. Returns the new id (null when refused).
 */
export function insertImage(
  s: ImageSource,
  opts: { at?: { x: number; y: number }; onTop?: boolean; opacity?: number; size?: { w: number; h: number } } = {},
): string | null {
  if (!validSource(s)) { flash("that image has no usable size"); return null; }
  const st = useDoc.getState();
  if (st.objects.length >= MAX_CANVAS_OBJECTS) { flash(`canvas is full (${MAX_CANVAS_OBJECTS} objects max)`); return null; }
  const size = opts.size ?? defaultImageSize(s.naturalW, s.naturalH, st.page);
  const img = buildImage(s, opts.at?.x ?? 0, opts.at?.y ?? 0, size, opts.opacity ?? 100);
  const at = opts.onTop ? st.objects.length : behindTextIndex(st.objects);
  const next = [...st.objects.slice(0, at), img, ...st.objects.slice(at)];
  commitObjects(next, [img.id]);
  return img.id;
}

/**
 * Swap the photo of image `targetId`, keeping its place: centre and frame are
 * kept; a clipped image re-covers its frame area, a free image fits the old
 * box. Rotation, opacity, clip, group and z-order are untouched.
 */
export function replaceImage(targetId: string, s: ImageSource): boolean {
  if (!validSource(s)) return false;
  const st = useDoc.getState();
  const t = st.objects.find((o) => o.id === targetId);
  if (!t || t.kind !== "image" || t.locked || t.hidden) return false;
  if (t.src === s.src) return false; // same photo: no dead undo
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
  // clipped: keep the frame filled (cover). Free: fit the old box exactly —
  // upscaling allowed, so a small photo never shrinks the layout.
  const bw = Math.max(1, t.w), bh = Math.max(1, t.h);
  const k = t.clip ? Math.max(bw / s.naturalW, bh / s.naturalH) : Math.min(bw / s.naturalW, bh / s.naturalH);
  const fitted = { w: Math.max(1, round1(s.naturalW * k)), h: Math.max(1, round1(s.naturalH * k)) };
  const patch: Partial<ImageObj> = {
    src: s.src,
    naturalW: Math.round(s.naturalW),
    naturalH: Math.round(s.naturalH),
    name: (s.name || t.name).slice(0, 100),
    w: fitted.w,
    h: fitted.h,
    x: round1(cx - fitted.w / 2),
    y: round1(cy - fitted.h / 2),
  };
  const next = st.objects.map((o) => {
    if (o.id !== targetId) return o;
    const out = { ...o, ...patch } as ImageObj;
    if (s.asset) out.asset = { ...s.asset };
    else delete out.asset;
    return out;
  });
  commitObjects(next, [targetId]);
  return true;
}

/** Shapes that can hold a photo (NestClip frame rules). */
export function canHoldImage(o: VecObject | undefined): boolean {
  return !!o && !o.locked && !o.hidden && isClipFrame(o);
}

/**
 * Fill a closed shape with a photo: the photo covers the shape's box, is
 * clipped into it (NestClip) and sits right above it — one undo step.
 * Falls back to a plain insert at the shape's centre when the shape can't
 * clip (reason flashed).
 */
export function fillShapeWithImage(frameId: string, s: ImageSource): string | null {
  if (!validSource(s)) return null;
  const st = useDoc.getState();
  const frame = st.objects.find((o) => o.id === frameId);
  if (!frame) return null;
  const b: Box = worldBBox(frame);
  if (!canHoldImage(frame)) {
    flash("that shape can't hold a photo — added it on top instead");
    return insertImage(s, { at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, onTop: true });
  }
  if (st.objects.length >= MAX_CANVAS_OBJECTS) { flash(`canvas is full (${MAX_CANVAS_OBJECTS} objects max)`); return null; }
  const size = coverSize(s.naturalW, s.naturalH, Math.max(1, b.w), Math.max(1, b.h));
  const loose = buildImage(s, b.x + b.w / 2, b.y + b.h / 2, size);
  // keep the clip group together: above the frame and anything already in it
  let at = st.objects.findIndex((o) => o.id === frameId) + 1;
  while (at < st.objects.length && st.objects[at].clip?.frameId === frameId) at++;
  // validate the UNclipped photo (a pre-set ref reads as "already nested")
  const err = nestClipError([...st.objects.slice(0, at), loose, ...st.objects.slice(at)], loose.id, frameId);
  if (err) {
    flash(`can't fill that shape (${err}) — added the photo on top instead`);
    return insertImage(s, { at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, onTop: true });
  }
  const img: ImageObj = { ...loose, clip: { frameId } };
  commitObjects([...st.objects.slice(0, at), img, ...st.objects.slice(at)], [img.id]);
  return img.id;
}

/** Where a photo lands for a target object: replace an image (or the photo
 *  already filling a frame), or fill an empty closed shape. Shared by the
 *  canvas drop handler and the tap paths (Photos "Fill"/"Replace", touch). */
export function photoTargetFor(objects: VecObject[], id: string): { id: string; mode: "fill" | "replace" } | null {
  const o = objects.find((x) => x.id === id);
  if (!o || o.locked || o.hidden) return null;
  if (o.kind === "image") return { id, mode: "replace" };
  if (canHoldImage(o)) {
    const child = objects.find((x) => x.kind === "image" && x.clip?.frameId === o.id && !x.locked && !x.hidden);
    return child ? { id: child.id, mode: "replace" } : { id, mode: "fill" };
  }
  return null;
}

/** The single selected object as a photo target (null for 0 or 2+ selected). */
export function selectionPhotoTarget(objects: VecObject[], selection: string[]): { id: string; mode: "fill" | "replace" } | null {
  return selection.length === 1 ? photoTargetFor(objects, selection[0]) : null;
}

/** Put a photo into a target from photoTargetFor; true when something changed. */
export function applyPhotoTarget(t: { id: string; mode: "fill" | "replace" }, s: ImageSource): boolean {
  return t.mode === "replace" ? replaceImage(t.id, s) : !!fillShapeWithImage(t.id, s);
}
