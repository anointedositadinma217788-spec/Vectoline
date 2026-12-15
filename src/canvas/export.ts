import { deliverFile, downloadBlob, fitRasterScale, rasterAreaLimit } from "./deliver";
import type { VecObject } from "./types";
import { polygonPoints, starPoints, isClosedPath, strokeStyle, isAllowedImageSrc, isRemoteStockSrc, imageMayHaveAlpha, sanitizeBlur, sanitizeOverlay } from "./types";
import { collectGradientDefs, resolveFill, collectObjectFilterDefs, objectFilterUrl } from "./paint";
import { fontCss, lineOffsets, lineStarts, pathLine, styledRuns, textLineMetrics, textPathD } from "./text";
import { clipId, collectClipDefs, isClipFrame } from "./clip";
import { inlineRemoteImages } from "./inlineImages";
import { embedFonts } from "./embedFonts";
import { pageBgSvg, pageBorderSvg, pageFill, type PagePaint } from "./pagePaint";
import { applyMat, matSvg, repeatMatrices } from "./repeat";
import { fmtNum, pdfPageSize, withJpegDpi, withPngDpi, type PrintSize } from "./printSize";
import { physicalPage, withPrint } from "./templates/presets";

export const esc = (s: unknown) =>
  typeof s !== "string"
    ? ""
    // XML 1.0 forbids C0 controls (bar tab/LF/CR) and U+FFFE/FFFF: one stray
    // char from a paste would make the whole export unparseable
    // eslint-disable-next-line no-control-regex
    : s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** ZS-safe element id: unique per export, never the display name. */
export const safeId = (id: unknown, i: number) =>
  `vl-${i}-${typeof id !== "string" ? "x" : id.replace(/[^A-Za-z0-9_-]/g, "_")}`;

/** Shared geometry clamp: canvas and export agree on degenerate sizes. */
export const clampW = (w: unknown) => Math.max(0, fin(w, 0));
export const clampR = (r: unknown, w: unknown, h: unknown) =>
  Math.min(Math.max(0, fin(r, 0)), Math.min(fin(w, 0), fin(h, 0)) / 2);

/** Finite-number gate: identity on valid input, safe fallback on garbage
 *  (NaN/Infinity/undefined from malformed file/AI payloads). Prevents
 *  invalid SVG attributes and downstream poison — never throws. */
export const fin = (v: unknown, fb: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fb;

function nodeBody(orig: VecObject, i: number): string {
  const id = safeId(orig.id, i);
  // finite-geometry gate: store data is normalized on load, but direct
  // callers can hand garbage — clamp x/y/w/h once so every branch below
  // interpolates finite numbers. Identity on all valid input.
  const o = { ...orig, x: fin(orig.x, 0), y: fin(orig.y, 0), w: fin(orig.w, 1), h: fin(orig.h, 1) };
  // gradient fills resolve to url(#…) — defs are collected once per document
  // in objectsToSVG under the same per-object id (see paint.ts).
  const fill = resolveFill(o.fill, o.id);
  const op = (clampW(o.opacity) / 100).toString();
  // caps/joins/dashes from the same resolver as the canvas (defaults = old look)
  const ss = strokeStyle(o);
  const sa = ` stroke-linecap="${ss.cap}" stroke-linejoin="${ss.join}"${ss.dash ? ` stroke-dasharray="${esc(ss.dash)}"` : ""}`;
  const rot = fin(o.rotation, 0);
  const tr = rot ? ` transform="rotate(${rot} ${o.x + o.w / 2} ${o.y + o.h / 2})"` : "";
  switch (o.kind) {
    case "rect": {
      const w = clampW(o.w), h = clampW(o.h);
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      return `<g id="${id}"${tr} opacity="${op}"><rect x="${o.x}" y="${o.y}" width="${w}" height="${h}" rx="${clampR(o.rx, w, h)}" fill="${esc(fill)}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "ellipse": {
      const rx = Math.max(0, o.w / 2), ry = Math.max(0, o.h / 2);
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      return `<g id="${id}"${tr} opacity="${op}"><ellipse cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" rx="${rx}" ry="${ry}" fill="${esc(fill)}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "line": {
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      return `<g id="${id}"${tr} opacity="${op}"><line x1="${o.x}" y1="${o.y}" x2="${o.x + o.w}" y2="${o.y + o.h}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "text": {
      // total lines: truthy non-arrays (e.g. a stray string) must not reach .map
      const rawLines = Array.isArray(o.lines) ? o.lines.filter((l) => typeof l === "string") : [];
      const textStr = typeof o.text === "string" ? o.text : "";
      const lines = rawLines.length ? rawLines : [textStr];
      const fs = fin(o.fontSize, 16);
      const fw = fin(o.fontWeight, 400);
      const bl = textLineMetrics({ text: textStr, lines, fontSize: fs, spans: Array.isArray(o.spans) ? o.spans : undefined, lineHeight: o.lineHeight }).baselines;
      const baseY = o.y + bl[0];
      // outline: stroke painted under the fill, identical to the canvas render
      const outlineOn =
        o.outlineOn === true && o.stroke !== "none" && o.stroke !== "transparent" && o.strokeWidth > 0;
      const outlineAttrs = outlineOn
        ? ` stroke="${esc(o.stroke)}" stroke-width="${clampW(o.strokeWidth)}" stroke-linejoin="${ss.join}"${ss.dash ? ` stroke-dasharray="${esc(ss.dash)}"` : ""} paint-order="stroke"`
        : "";
      const ls = fin(o.letterSpacing, 0);
      const tracking = ls ? ` letter-spacing="${Math.round(ls * fs * 100) / 100}"` : "";
      // per-letter spans: identical run-splitting to the canvas renderer
      const starts = lineStarts(textStr, lines);
      const spans = Array.isArray(o.spans) ? o.spans : [];
      const spanAttr = (k: string, v: unknown) =>
        v === undefined || v === null ? "" : ` ${k}="${esc(String(v))}"`;
      const runXml = (line: string, start: number) =>
        styledRuns(line, start, spans)
          .map((r) =>
            r.style
              ? `<tspan${spanAttr("fill", r.style.fill)}${spanAttr("font-weight", r.style.fontWeight)}${spanAttr("font-size", r.style.fontSize)}${spanAttr("font-family", r.style.fontFamily)}>${esc(r.text) || " "}</tspan>`
              : esc(r.text) || " "
          )
          .join("");
      // type on a path: the baseline lives next to the text (ids prefixed
      // vl-tp- so repeat copies can re-key them)
      const tp = textPathD({ ...o, fontSize: fs, fontWeight: fw, spans, text: textStr });
      if (tp) {
        const pid = `vl-tp-${id}`;
        return `<g id="${id}"${tr} opacity="${op}"><g transform="translate(${o.x} ${o.y})"><defs><path id="${pid}" d="${esc(tp.d)}"/></defs><text font-family="${esc(fontCss(o.fontFamily))}" font-size="${fs}" font-weight="${fw}" fill="${esc(fill)}" text-anchor="${tp.arc ? "middle" : "start"}"${tracking}${outlineAttrs}><textPath href="#${pid}" xlink:href="#${pid}" startOffset="${tp.offset}%">${runXml(pathLine(textStr), 0)}</textPath></text></g></g>`;
      }
      // align: per-line offset inside the box (all 0 when unset/left, so the
      // markup is unchanged for unaligned text)
      const offs = lineOffsets({ ...o, fontSize: fs, fontWeight: fw, letterSpacing: ls, spans, text: textStr }, lines, starts);
      const spanXml = lines
        .map((l, li) => {
          const runs = styledRuns(l, starts[li] ?? 0, spans);
          const attrs = `x="${o.x + offs[li]}" y="${o.y + bl[li]}"`;
          const inner = runs
            .map((r) =>
              r.style
                ? `<tspan${spanAttr("fill", r.style.fill)}${spanAttr("font-weight", r.style.fontWeight)}${spanAttr("font-size", r.style.fontSize)}${spanAttr("font-family", r.style.fontFamily)}>${esc(r.text) || " "}</tspan>`
                : esc(r.text) || " "
            )
            .join("");
          return `<tspan ${attrs}>${inner}</tspan>`;
        })
        .join("");
      return `<g id="${id}"${tr} opacity="${op}"><text x="${o.x + offs[0]}" y="${baseY}" font-family="${esc(fontCss(o.fontFamily))}" font-size="${fs}" font-weight="${fw}" fill="${esc(fill)}"${tracking}${outlineAttrs}>${spanXml}</text></g>`;
    }
    case "path": {
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      const d = o.d ?? "";
      const showFill = isClosedPath(d) && o.fill !== "transparent" ? esc(fill) : "none";
      return `<g id="${id}" transform="translate(${o.x} ${o.y})${rot ? ` rotate(${rot} ${o.w / 2} ${o.h / 2})` : ""}" opacity="${op}"><path d="${esc(d)}" fill="${showFill}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "polygon": {
      const w = clampW(o.w), h = clampW(o.h);
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      const pts = polygonPoints(o.x + o.w / 2, o.y + o.h / 2, Math.max(0, w / 2), Math.max(0, h / 2), o.sides);
      return `<g id="${id}"${tr} opacity="${op}"><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "star": {
      const w = clampW(o.w), h = clampW(o.h);
      const sw = o.stroke === "none" ? 0 : clampW(o.strokeWidth);
      const pts = starPoints(o.x + o.w / 2, o.y + o.h / 2, Math.max(0, w / 2), Math.max(0, h / 2), o.points, fin(o.innerRatio, 0.45));
      return `<g id="${id}"${tr} opacity="${op}"><polygon points="${pts}" fill="${esc(fill)}" stroke="${esc(o.stroke)}" stroke-width="${sw}"${sa}/></g>`;
    }
    case "image": {
      const w = Math.max(1, o.w), h = Math.max(1, o.h);
      // circular asset metadata must fail closed, never throw the export
      let metadata = "";
      if (o.asset && typeof o.asset === "object") {
        try {
          metadata = `<title>${esc((o.asset as { title?: unknown }).title)}</title><metadata>${esc(JSON.stringify(o.asset))}</metadata>`;
        } catch {
          metadata = "";
        }
      }
      // only embedded data URLs or Unsplash CDN photos are ever written out
      if (!isAllowedImageSrc(o.src)) return `<g id="${id}"${tr} opacity="${op}">${metadata}</g>`;
      // a stock photo still remote here (fetch failed) gets its colour stand-in
      const asset = o.asset as { provider?: string; color?: string } | undefined;
      let ph = "";
      if (isRemoteStockSrc(o.src) && asset?.provider === "unsplash" && /^#[0-9a-f]{6}$/i.test(asset.color ?? "")) {
        const k = o.naturalW > 0 && o.naturalH > 0 ? Math.min(w / o.naturalW, h / o.naturalH) : 1;
        const pw = o.naturalW > 0 ? o.naturalW * k : w, phh = o.naturalH > 0 ? o.naturalH * k : h;
        ph = `<rect x="${o.x + (w - pw) / 2}" y="${o.y + (h - phh) / 2}" width="${pw}" height="${phh}" fill="${asset.color}"/>`;
      }
      // colour overlay over the drawn photo (masked to a cut-out's pixels)
      let ov = "";
      const overlay = sanitizeOverlay((o as { overlay?: unknown }).overlay);
      if (overlay && overlay.opacity > 0) {
        const k = o.naturalW > 0 && o.naturalH > 0 ? Math.min(w / o.naturalW, h / o.naturalH) : 1;
        const pw = o.naturalW > 0 ? o.naturalW * k : w, phh = o.naturalH > 0 ? o.naturalH * k : h;
        const ox = o.x + (w - pw) / 2, oy = o.y + (h - phh) / 2;
        const mid = `vl-ovm-${id}`;
        const masked = imageMayHaveAlpha(o.src);
        ov = (masked
          ? `<defs><mask id="${mid}" maskUnits="userSpaceOnUse" x="${ox}" y="${oy}" width="${pw}" height="${phh}" style="mask-type:alpha"><image href="${esc(o.src)}" xlink:href="${esc(o.src)}" x="${o.x}" y="${o.y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/></mask></defs>`
          : "") +
          `<rect x="${ox}" y="${oy}" width="${pw}" height="${phh}" fill="${overlay.color}" fill-opacity="${overlay.opacity / 100}"${masked ? ` mask="url(#${mid})"` : ""}/>`;
      }
      return `<g id="${id}"${tr} opacity="${op}">${metadata}${ph}<image href="${esc(o.src)}" xlink:href="${esc(o.src)}" x="${o.x}" y="${o.y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>${ov}</g>`;
    }
  }
}

/** The page box, plus its paint when the caller has it (canvas/pagePaint.ts;
 *  a bare { w, h } is the classic white page with no border). */
export interface PageBounds extends PagePaint {
  w: number; h: number;
  /** print pages (printSize.ts): what the page measures on paper */
  presetId?: string; print?: PrintSize;
}

/** "5x5ft", "8.27x11.69in" for print pages, null for screen pages. */
function printSlug(page: PageBounds): string | null {
  const ph = physicalPage(page);
  if (!ph.print) return null;
  return ph.print.unit === "ft" ? `${fmtNum(ph.print.w)}x${fmtNum(ph.print.h)}ft` : `${fmtNum(ph.w)}x${fmtNum(ph.h)}in`;
}

/** Background control for page exports. `transparent: true` omits the
 *  white page rect so PNG exports keep their alpha channel. JPEG/PDF
 *  callers must leave this false (those formats have no transparency). */
export interface ExportSvgOptions {
  transparent?: boolean;
  /** downloadSVG only: text → glyph paths (no font needed to open the file) */
  outlineText?: boolean;
  /** downloads only: aborted = Export → Cancel, the file is dropped */
  signal?: AbortSignal;
}

/**
 * NestClip: wrap a clipped object's node in its frame's clip-path. The frame
 * set is precomputed by objectsToSVG from the FULL object list, so a content
 * stays clipped even when its frame is hidden (excluded from export body).
 */
function node(o: VecObject, i: number, frames: Set<string>): string {
  let inner = nodeBody(o, i);
  const filt = objectFilterUrl(o);
  if (filt) inner = inner.replace(/^<g /, `<g filter="${filt}" `);
  // live repeat: the copies are the same markup under a matrix (ids stripped
  // so the file keeps unique ids); one clip below covers the whole repeat
  const mats = repeatMatrices(o);
  if (mats.length) {
    const copy = inner.replace(/^<g id="[^"]*"/, "<g").replace(/^<g filter="([^"]*)" id="[^"]*"/, "<g filter=\"$1\"");
    // text-path baselines carry ids too: re-key them per copy
    inner = `<g>${mats.map((m, k) => `<g transform="${matSvg(m)}">${copy.replace(/vl-tp-/g, `vl-tp-c${k}-`)}</g>`).join("")}${inner}</g>`;
  }
  const fid = o.clip && typeof o.clip.frameId === "string" ? o.clip.frameId : null;
  if (!fid || !frames.has(fid)) return inner;
  // wrap, never inject: userSpaceOnUse resolves in the referencing element's
  // space, which would include the node's own translate/rotate
  return `<g clip-path="url(#${clipId(fid)})">${inner}</g>`;
}

export function boundsOf(objects: VecObject[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const corners = (o: VecObject): { x: number; y: number }[] => {
    const pts = [
      { x: o.x, y: o.y },
      { x: o.x + o.w, y: o.y },
      { x: o.x + o.w, y: o.y + o.h },
      { x: o.x, y: o.y + o.h },
    ];
    if (!o.rotation) return pts;
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const a = (o.rotation * Math.PI) / 180;
    const cos = Math.cos(a), sin = Math.sin(a);
    return pts.map((p) => ({
      x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
      y: cy + (p.x - cx) * sin + (p.y - cy) * cos,
    }));
  };
  let maxStroke = 0;
  let maxShadow = 0;
  let maxBlur = 0;
  for (const o of objects) {
    const c = corners(o);
    const pts = [...c];
    for (const m of repeatMatrices(o)) for (const p of c) pts.push(applyMat(m, p));
    for (const p of pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    if (typeof o.strokeWidth === "number" && Number.isFinite(o.strokeWidth)) {
      maxStroke = Math.max(maxStroke, o.strokeWidth);
    }
    const sh = (o as { shadow?: { blur?: unknown; dx?: unknown; dy?: unknown } }).shadow;
    if (sh && typeof sh === "object") {
      const b = typeof sh.blur === "number" && Number.isFinite(sh.blur) ? sh.blur : 0;
      const dx = typeof sh.dx === "number" && Number.isFinite(sh.dx) ? Math.abs(sh.dx) : 0;
      const dy = typeof sh.dy === "number" && Number.isFinite(sh.dy) ? Math.abs(sh.dy) : 0;
      maxShadow = Math.max(maxShadow, b + Math.max(dx, dy));
    }
    // a blurred halo bleeds roughly the radius past the box (stdDev = r/2)
    const bl = sanitizeBlur((o as { blur?: unknown }).blur);
    if (bl) maxBlur = Math.max(maxBlur, bl);
  }
  if (!isFinite(x0)) return { x: -500, y: -500, w: 1000, h: 1000 };
  const pad = 40 + maxStroke / 2 + maxShadow + maxBlur;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

export function objectsToSVG(objects: VecObject[], page?: PageBounds, opts?: ExportSvgOptions): string {
  const transparent = opts?.transparent === true;
  // total input: stray non-object entries (malformed payloads) are dropped,
  // never dereferenced. Identity on all valid documents.
  const list = Array.isArray(objects) ? objects : [];
  const live = list.filter((o) => o && typeof o === "object" && !o.hidden && !o.guide);
  // frame eligibility from the FULL list: hidden/guide frames still clip
  const frames = new Set(objects.filter((f) => isClipFrame(f)).map((f) => f.id));
  const body = live.map((o, i) => node(o, i, frames)).join("\n");
  const gradDefs = collectGradientDefs(live);
  const shadowDefs = collectObjectFilterDefs(live);
  // v3 fix: clipPath userSpaceOnUse coords resolve in the REFERENCING
  // element's user space — which is world space (the page-centering group
  // transform applies on top). Raw world coords; mapping by the group's own
  // transform double-transformed the region and clipped content away.
  const clipDefs = collectClipDefs(live, objects);
  if (!page) {
    const b = boundsOf(live);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="${Math.max(1, Math.round(b.w))}" height="${Math.max(1, Math.round(b.h))}">\n<defs>${clipDefs}${gradDefs}${shadowDefs}</defs>\n${body}\n</svg>`;
  }
  // page is centered at world origin: shift so page top-left lands on (0,0).
  // bleed outside the page is clipped out of the file (canvas still shows it).
  // transparent PNG: skip the page background, keep everything else identical.
  // The page border is a frame: above the content (canvas draws it the same).
  const clipId = `vl-page-${Math.random().toString(36).slice(2, 8)}`;
  const pageBg = transparent ? "" : pageBgSvg(page);
  const border = pageBorderSvg(page);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${page.w} ${page.h}" width="${page.w}" height="${page.h}">\n<defs><clipPath id="${clipId}"><rect x="0" y="0" width="${page.w}" height="${page.h}"/></clipPath>${clipDefs}${gradDefs}${shadowDefs}</defs>\n<g clip-path="url(#${clipId})">${pageBg}<g transform="translate(${page.w / 2} ${page.h / 2})">\n${body}\n</g>${border}</g>\n</svg>`;
}

/** Self-contained SVG file: hotlinked stock photos are embedded first.
 *  Returns the saved filename (untitled-794x1123.svg for page exports). */
export async function downloadSVG(
  objects: VecObject[],
  page?: PageBounds,
  opts?: ExportSvgOptions
): Promise<string> {
  let list = await inlineRemoteImages(objects);
  if (opts?.outlineText) list = await (await import("./outline")).outlineTextsForExport(list);
  const blob = new Blob([objectsToSVG(list, page, opts)], {
    type: "image/svg+xml",
  });
  const name = page
    ? `untitled-${Math.round(page.w)}x${Math.round(page.h)}.svg`
    : "untitled.svg";
  await deliverFile(blob, name, { signal: opts?.signal, onNeedsTap: "pending" });
  return name;
}

export type RasterFormat = "png" | "jpeg";
export type RasterScale = 1 | 2 | 3;

export interface RasterOptions {
  format: RasterFormat;
  /** Pixel scale factor: exported pixels = page CSS px × scale. Default 2. */
  scale?: RasterScale;
  /** print pages: dots per inch at the printed size (overrides scale) and
   *  written into the file so print software opens it at that size */
  dpi?: number;
  /** PNG only: omit the white page background. Forced off for JPEG. */
  transparent?: boolean;
  /** JPEG only: 0.5–1. Default 0.92. */
  quality?: number;
  /** downloads only: aborted = Export → Cancel, the file is dropped */
  signal?: AbortSignal;
}

export const clampScale = (s: unknown): RasterScale =>
  s === 1 || s === 2 || s === 3 ? s : 2;

export const clampQuality = (q: unknown): number => {
  const n = typeof q === "number" ? q : 0.92;
  if (!Number.isFinite(n)) return 0.92;
  return Math.min(1, Math.max(0.5, n));
};

/** untitled-794x1123@2x.png — matches the agreed filename pattern. */
export function exportFileName(ext: string, page: PageBounds, scale: number): string {
  return `untitled-${Math.round(page.w)}x${Math.round(page.h)}@${scale}x.${ext}`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // WebKit can fire load before an SVG's embedded images/fonts decode:
    // wait for decode() too, or the PNG comes out with blank pictures
    img.onload = () => {
      if (typeof img.decode === "function") img.decode().then(() => resolve(img), () => resolve(img));
      else resolve(img);
    };
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("encode"))),
      type,
      quality
    );
  });
}

/**
 * Render the page to a raster Blob via SVG serialization.
 * Fonts: the used faces are embedded as data URLs (embedFonts.ts) so the
 * sandboxed SVG image draws the editor's fonts, not a fallback.
 * Throws with a human-readable message the dialog surfaces via jimooError.
 */
export async function objectsToRasterBlob(
  objects: VecObject[],
  page: PageBounds,
  opts: RasterOptions
): Promise<{ blob: Blob; w: number; h: number; reduced: boolean }> {
  const asked = opts.dpi ? scaleForDpiOf(page, opts.dpi) : clampScale(opts.scale);
  // phones cap canvas area (iOS: 16.7M px): shrink the scale, never fail
  const scale = fitRasterScale(page.w, page.h, asked, rasterAreaLimit());
  const transparent = opts.format === "png" && opts.transparent === true;
  try {
    if (typeof document !== "undefined" && document.fonts) {
      await document.fonts.ready;
    }
  } catch {
    // font wait is best-effort; fall back to system fonts below
  }
  // remote stock photos never load inside an <img>-rendered SVG: embed them
  const live = await inlineRemoteImages(objects);
  // <img> SVGs can't see the page's webfonts: embed the faces in use
  const svg = await embedFonts(objectsToSVG(live, page, { transparent }), live);
  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await loadImage(url);
    const w = Math.max(1, Math.round(page.w * scale));
    const h = Math.max(1, Math.round(page.h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("this page is too large to export as an image on this device — try 1X or PDF");
    if (!transparent) {
      // opaque floor for PNG-off and JPEG (JPEG has no alpha — without
      // this some viewers render the background black).
      ctx.fillStyle = pageFill(page);
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    const type = opts.format === "jpeg" ? "image/jpeg" : "image/png";
    let blob: Blob;
    try {
      blob = await canvasToBlob(
        canvas,
        type,
        opts.format === "jpeg" ? clampQuality(opts.quality) : undefined
      );
    } finally {
      // Safari counts canvas memory per page (~384 MB): release it now
      canvas.width = 0;
      canvas.height = 0;
    }
    if (opts.dpi) blob = await stampDpi(blob, opts.format, (opts.dpi * scale) / asked);
    return { blob, w, h, reduced: scale < asked * 0.999 };
  } catch (e) {
    if (e instanceof Error && e.message === "decode") {
      throw new Error("could not render the page — a remote image may be blocking export");
    }
    if (e instanceof Error && e.message === "encode") {
      throw new Error("this page is too large to export as an image on this device — try 1X or PDF");
    }
    throw e instanceof Error ? e : new Error("export failed");
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export { downloadBlob };

/** output px per canvas px that prints the page at `dpi` */
export const scaleForDpiOf = (page: PageBounds, dpi: number): number => (physicalPage(page).w * dpi) / page.w;

/** The dpi actually delivered on this device (a phone may cap the pixels). */
export function effectiveDpi(page: PageBounds, dpi: number): number {
  const asked = scaleForDpiOf(page, dpi);
  return (dpi * fitRasterScale(page.w, page.h, asked, rasterAreaLimit())) / asked;
}

async function stampDpi(blob: Blob, format: RasterFormat, dpi: number): Promise<Blob> {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const out = format === "jpeg" ? withJpegDpi(bytes, dpi) : withPngDpi(bytes, dpi);
    return new Blob([out as BlobPart], { type: blob.type });
  } catch {
    return blob; // metadata is a courtesy: never fail the export for it
  }
}

/** untitled-5x5ft-100dpi.png */
export function printFileName(ext: string, page: PageBounds, dpi: number): string {
  return `untitled-${printSlug(page) ?? `${Math.round(page.w)}x${Math.round(page.h)}`}-${Math.round(dpi)}dpi.${ext}`;
}

/** One-call raster download: renders then saves with the agreed filename. */
export async function downloadRaster(
  objects: VecObject[],
  page: PageBounds,
  opts: RasterOptions
): Promise<string> {
  const scale = clampScale(opts.scale);
  const { blob, w, h, reduced } = await objectsToRasterBlob(objects, page, opts);
  const ext = opts.format === "jpeg" ? "jpg" : "png";
  // a capped export says so in its name (it is not the @3x file asked for)
  const name = opts.dpi ? printFileName(ext, page, effectiveDpi(page, opts.dpi))
    : reduced ? `untitled-${w}x${h}.${ext}` : exportFileName(ext, page, scale);
  await deliverFile(blob, name, { signal: opts.signal, onNeedsTap: "pending" });
  return name;
}

export interface PdfOptions {
  /** Raster scale of the embedded image. Default 2 (sharp, modest size). */
  scale?: RasterScale;
  /** print pages: raster resolution at the printed size (overrides scale) */
  dpi?: number;
  /** True vector PDF via svg2pdf.js: sharp at any zoom, much smaller files.
   *  Text is outlined first (exact glyphs, arcs/paths included). Opt-in
   *  because svg2pdf drops SVG filters, so drop shadows only survive in the
   *  raster path below (the pixel-exact default). */
  vector?: boolean;
  /** aborted = Export → Cancel, the file is dropped */
  signal?: AbortSignal;
}

/** The PDF page: the printed size in points (screen pages: px at 96 dpi →
 *  72 pt/in, as before). PDF stops at 200 in a side: larger prints come out
 *  at 1:N and the file name says so. */
export function pdfPage(page: PageBounds): { pw: number; ph: number; name: string } {
  const p = pdfPageSize(withPrint(page));
  const base = printSlug(page) ?? `${Math.round(page.w)}x${Math.round(page.h)}`;
  return { pw: Math.max(1, p.pw), ph: Math.max(1, p.ph), name: p.reduceBy > 1 ? `${base}-scale-1to${p.reduceBy}` : base };
}

/** WebP images (background-removed cut-outs) re-encoded as PNG: jsPDF's
 *  WebP path isn't relied on to keep transparency, PNG's is (SMask). */
async function webpToPng(objects: VecObject[]): Promise<VecObject[]> {
  const isWebp = (o: VecObject) => o.kind === "image" && /^data:image\/webp[;,]/i.test(o.src);
  if (!objects.some(isWebp)) return objects;
  const convert = async (src: string): Promise<string> => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    return c.toDataURL("image/png");
  };
  return Promise.all(objects.map(async (o) => (isWebp(o) && o.kind === "image" ? { ...o, src: await convert(o.src) } : o)));
}

/** Vector PDF: the export SVG drawn as real PDF paths/text. Throws on any
 *  conversion problem — downloadPDF catches and falls back to raster. */
async function downloadVectorPDF(objects: VecObject[], page: PageBounds, signal?: AbortSignal): Promise<string> {
  // text → outlines: svg2pdf can't embed the bundled webfonts and has no
  // textPath, so live text would print in a stand-in font (or straight)
  const { outlineTextsForExport } = await import("./outline");
  const svg = objectsToSVG(await outlineTextsForExport(await webpToPng(await inlineRemoteImages(objects))), page);
  const el = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (!el || el.tagName.toLowerCase() !== "svg") throw new Error("could not build the page SVG");
  const { jsPDF } = await import("jspdf");
  await import("svg2pdf.js"); // registers jsPDF.prototype.svg
  const { pw, ph, name: sized } = pdfPage(page);
  const pdf = new jsPDF({
    orientation: page.w > page.h ? "landscape" : "portrait",
    unit: "pt",
    format: [pw, ph],
    compress: true,
  });
  await pdf.svg(el, { x: 0, y: 0, width: pw, height: ph });
  const name = `untitled-${sized}-vector.pdf`;
  await deliverFile(pdf.output("blob"), name, { signal, onNeedsTap: "pending" });
  return name;
}

/**
 * PDF export: raster by default (a high-res opaque page image embedded at
 * exact page aspect — pixel-identical to the editor), or true vector when
 * `opts.vector` is set (falls back to raster if conversion fails). Always
 * white-background — the PNG transparency toggle never applies here.
 * Lazily imports jspdf/svg2pdf so the main bundle stays lean.
 */
export async function downloadPDF(
  objects: VecObject[],
  page: PageBounds,
  opts?: PdfOptions
): Promise<string> {
  if (opts?.vector) {
    try {
      return await downloadVectorPDF(objects, page, opts.signal);
    } catch {
      // unsupported content: deliver the exact-look raster PDF instead
    }
  }
  const scale = clampScale(opts?.scale);
  // opaque by design: PDF has no page-level alpha in this path
  const { blob, w: rw, h: rh, reduced } = await objectsToRasterBlob(objects, page, {
    format: "png",
    scale,
    dpi: opts?.dpi,
    transparent: false,
  });
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("could not encode the PDF image"));
    r.readAsDataURL(blob);
  });
  const { jsPDF } = await import("jspdf");
  const { pw, ph, name: sized } = pdfPage(page);
  const pdf = new jsPDF({
    orientation: page.w > page.h ? "landscape" : "portrait",
    unit: "pt",
    format: [pw, ph],
    compress: true,
  });
  pdf.addImage(dataUrl, "PNG", 0, 0, pw, ph);
  // a reduced raster says so in its name (it is not the @3x file asked for)
  const name = opts?.dpi ? `untitled-${sized}-${Math.round(effectiveDpi(page, opts.dpi))}dpi.pdf`
    : reduced ? `untitled-${rw}x${rh}.pdf` : exportFileName("pdf", page, scale);
  await deliverFile(pdf.output("blob"), name, { signal: opts?.signal, onNeedsTap: "pending" });
  return name;
}
