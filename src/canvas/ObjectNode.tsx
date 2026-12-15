import { memo } from "react";
import type { VecObject } from "./types";
import { imageMayHaveAlpha, isAllowedImageSrc, isRemoteStockSrc, polygonPoints, starPoints, strokeStyle } from "./types";
import { objectFilterUrl, resolveFill } from "./paint";
import { fontCss, lineOffsets, lineStarts, pathLine, styledRuns, textLineMetrics, textPathD } from "./text";
import { SEL } from "./selColor";
import { matSvg, repeatBounds, repeatMatrices } from "./repeat";
import { RepeatRadiusHandle, TextPathStartHandle } from "./handles";
import { viewport } from "../ui/viewport";

/** Invisible hit-stroke width (screen px) for hairlines: fingers need more. */
const hitStroke = () => (viewport().coarse ? 16 : 8);

interface Props {
  o: VecObject;
  selected: boolean;
  zoom: number;
  dimmed?: boolean;
  /** NestClip: fragment id (`#vl-clip-<frameId>`) when this object is clipped. */
  clipUrl?: string;
  onDown: (e: React.MouseEvent, id: string) => void;
}

function ObjectNodeInner({ o, selected, zoom, dimmed, clipUrl, onDown }: Props) {
  if (o.hidden) return null;
  const selW = 1 / zoom;
  const op = o.opacity / 100;

  // construction guide: dashed violet shell, never filled, skipped on export
  if (o.guide) {
    return (
      <g
        className="vl-obj"
        data-oid={o.id}
        opacity={dimmed ? 0.4 : 0.9}
        transform={o.rotation ? `rotate(${o.rotation} ${o.x + o.w / 2} ${o.y + o.h / 2})` : undefined}
        onPointerDown={(e: React.PointerEvent) => onDown(e, o.id)}
        style={{ cursor: "var(--vl-obj-cursor, move)" }}
      >
        <rect
          x={o.x} y={o.y} width={Math.max(0.1, o.w)} height={Math.max(0.1, o.h)}
          fill="none" stroke="#7c3aed" strokeWidth={selW}
          strokeDasharray={`${6 / zoom} ${4 / zoom}`}
        />
        {selected && (
          <rect
            x={o.x - 4 / zoom} y={o.y - 4 / zoom}
            width={o.w + 8 / zoom} height={o.h + 8 / zoom}
            fill="none" stroke={SEL} strokeWidth={selW}
            strokeDasharray={`${4 / zoom} ${3 / zoom}`}
            pointerEvents="none"
          />
        )}
      </g>
    );
  }

  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  // gradient fills resolve to url(#…) — defs are emitted once per document
  // (viewport <defs> / export header) under the same per-object id.
  const fill = resolveFill(o.fill, o.id);
  const filter = objectFilterUrl(o);
  const common = {
    opacity: op,
    ...(filter ? { filter } : {}),
    onPointerDown: (e: React.PointerEvent) => onDown(e, o.id),
    style: { cursor: o.locked ? "var(--vl-lock-cursor, not-allowed)" : "var(--vl-obj-cursor, move)" },
  };

  // caps/joins/dashes: one resolver shared with export (defaults = old look)
  const ss = strokeStyle(o);
  const sk = { strokeLinecap: ss.cap, strokeLinejoin: ss.join, strokeDasharray: ss.dash ?? undefined };

  let body: React.ReactNode = null;
  switch (o.kind) {
    case "rect":
      body = (
        <rect
          x={o.x} y={o.y} width={Math.max(0, o.w)} height={Math.max(0, o.h)}
          rx={Math.min(Math.max(0, o.rx), Math.min(o.w, o.h) / 2)} fill={fill} stroke={o.stroke} strokeWidth={o.strokeWidth}
          {...sk}
        />
      );
      break;
    case "ellipse":
      body = (
        <ellipse
          cx={cx} cy={cy} rx={Math.max(0, o.w / 2)} ry={Math.max(0, o.h / 2)}
          fill={fill} stroke={o.stroke} strokeWidth={o.strokeWidth}
          {...sk}
        />
      );
      break;
    case "line": {
      // invisible fat hit-stroke: a hairline is nearly impossible to click
      // or double-click (node insert) at low zoom without a padded target
      const hitW = Math.max(o.strokeWidth, hitStroke() / zoom);
      body = (
        <>
          {o.stroke !== "none" && (
            <line
              x1={o.x} y1={o.y} x2={o.x + o.w} y2={o.y + o.h}
              stroke="transparent" strokeWidth={hitW} strokeLinecap="round"
              style={{ pointerEvents: "stroke" }}
            />
          )}
          <line
            x1={o.x} y1={o.y} x2={o.x + o.w} y2={o.y + o.h}
            stroke={o.stroke} strokeWidth={o.stroke === "none" ? 0 : o.strokeWidth}
            {...sk}
          />
        </>
      );
      break;
    }
    case "text": {
      const lines = (o.lines && o.lines.length ? o.lines : [o.text ?? ""]) as string[];
      // outline: stroke painted UNDER the fill (paint-order) so glyphs stay crisp
      const outlineOn =
        o.outlineOn === true && o.stroke !== "none" && o.stroke !== "transparent" && o.strokeWidth > 0;
      // per-letter spans: map raw-text ranges onto the laid-out lines
      const starts = lineStarts(o.text ?? "", lines);
      const spans = o.spans ?? [];
      // per-line baselines: a line grows with its biggest span letter
      const bl = textLineMetrics({ text: o.text, lines, fontSize: o.fontSize, spans, lineHeight: o.lineHeight }).baselines;
      const tp = textPathD(o);
      if (tp) {
        // type on a path: one line riding the baseline path (arc or attached)
        const pid = `vl-tp-${o.id.replace(/[^\w-]/g, "_")}`;
        const line = pathLine(o.text);
        body = (
          <g transform={`translate(${o.x} ${o.y})`}>
            <defs><path id={pid} d={tp.d} /></defs>
            {/* fat invisible hit band along the baseline + the glyph band */}
            <path
              d={tp.d} fill="none" stroke="transparent" strokeWidth={Math.max(o.fontSize, hitStroke() / zoom)}
              style={{ pointerEvents: "stroke" }}
            />
            {selected && (
              <path d={tp.d} fill="none" stroke={SEL} strokeWidth={selW} opacity={0.6} pointerEvents="none" />
            )}
            <text
              fontFamily={fontCss(o.fontFamily)}
              fontSize={o.fontSize} fontWeight={o.fontWeight}
              fill={fill}
              stroke={outlineOn ? o.stroke : "none"}
              strokeWidth={outlineOn ? o.strokeWidth : 0}
              paintOrder={outlineOn ? "stroke" : undefined}
              strokeLinejoin={ss.join}
              strokeDasharray={outlineOn ? ss.dash ?? undefined : undefined}
              letterSpacing={o.letterSpacing ? o.letterSpacing * o.fontSize : undefined}
              textAnchor={tp.arc ? "middle" : "start"}
            >
              <textPath href={`#${pid}`} startOffset={`${tp.offset}%`}>
                {styledRuns(line, 0, spans).map((r, ri) =>
                  r.style ? (
                    <tspan
                      key={ri}
                      fill={r.style.fill}
                      fontWeight={r.style.fontWeight}
                      fontSize={r.style.fontSize}
                      fontFamily={r.style.fontFamily}
                    >
                      {r.text || " "}
                    </tspan>
                  ) : (
                    (r.text || " ")
                  )
                )}
              </textPath>
            </text>
          </g>
        );
        break;
      }
      // align: per-line offset inside the box (all 0 when unset/left)
      const offs = lineOffsets(o, lines, starts);
      body = (
        <text
          x={o.x + offs[0]} y={o.y + bl[0]}
          fontFamily={fontCss(o.fontFamily)}
          fontSize={o.fontSize} fontWeight={o.fontWeight}
          fill={fill}
          stroke={outlineOn ? o.stroke : "none"}
          strokeWidth={outlineOn ? o.strokeWidth : 0}
          paintOrder={outlineOn ? "stroke" : undefined}
          strokeLinejoin={ss.join}
          strokeDasharray={outlineOn ? ss.dash ?? undefined : undefined}
          letterSpacing={o.letterSpacing ? o.letterSpacing * o.fontSize : undefined}
        >
          {lines.map((l, li) => {
            const runs = styledRuns(l, starts[li] ?? 0, spans);
            return (
              <tspan key={li} x={o.x + offs[li]} y={o.y + bl[li]}>
                {runs.map((r, ri) =>
                  r.style ? (
                    <tspan
                      key={ri}
                      fill={r.style.fill}
                      fontWeight={r.style.fontWeight}
                      fontSize={r.style.fontSize}
                      fontFamily={r.style.fontFamily}
                    >
                      {r.text || " "}
                    </tspan>
                  ) : (
                    (r.text || " ")
                  )
                )}
              </tspan>
            );
          })}
        </text>
      );
      break;
    }
    case "path": {
      // closed paths (converted shapes) keep their fill; open strokes stay hollow
      const d = o.d ?? "";
      const closed = /z\s*$/i.test(d.trimEnd());
      const showFill = closed && o.fill !== "transparent" ? fill : "none";
      // invisible fat hit-stroke for open paths: hairline strokes are nearly
      // impossible to hit at low zoom (click select + dbl-click node insert)
      const hitW = Math.max(o.strokeWidth, hitStroke() / zoom);
      body = (
        <g transform={`translate(${o.x} ${o.y})`}>
          {!closed && (
            <path
              d={d} fill="none" stroke="transparent" strokeWidth={hitW}
              strokeLinecap="round" strokeLinejoin="round"
              style={{ pointerEvents: "stroke" }}
            />
          )}
          <path d={d} fill={showFill} stroke={o.stroke} strokeWidth={o.stroke === "none" ? 0 : o.strokeWidth} {...sk} />
        </g>
      );
      break;
    }
    case "polygon":
      body = (
        <polygon
          points={polygonPoints(cx, cy, Math.max(0, o.w / 2), Math.max(0, o.h / 2), o.sides)}
          fill={fill} stroke={o.stroke} strokeWidth={o.strokeWidth}
          {...sk}
        />
      );
      break;
    case "star":
      body = (
        <polygon
          points={starPoints(cx, cy, Math.max(0, o.w / 2), Math.max(0, o.h / 2), o.points, o.innerRatio)}
          fill={fill} stroke={o.stroke} strokeWidth={o.strokeWidth}
          {...sk}
        />
      );
      break;
    case "image": {
      // hotlinked stock photos sit on their dominant colour: it shows while
      // the photo streams in and stays as a stand-in when offline. Only
      // while the src is still the remote photo (as in export.ts): an
      // embedded copy — e.g. a background-removed cut-out — keeps its credit
      // but must stay see-through
      const ph = isRemoteStockSrc(o.src) && o.asset?.provider === "unsplash" && o.asset.color ? o.asset.color : null;
      const iw = Math.max(1, o.w), ih = Math.max(1, o.h);
      // fit box of the photo inside the frame (preserveAspectRatio meet)
      const k = o.naturalW > 0 && o.naturalH > 0 ? Math.min(iw / o.naturalW, ih / o.naturalH) : 1;
      const pw = o.naturalW > 0 ? o.naturalW * k : iw, phh = o.naturalH > 0 ? o.naturalH * k : ih;
      body = (
        <>
          {ph && (
            <rect x={o.x + (iw - pw) / 2} y={o.y + (ih - phh) / 2} width={pw} height={phh} fill={ph} />
          )}
          {isAllowedImageSrc(o.src) ? (
            <image
              href={o.src}
              x={o.x} y={o.y} width={iw} height={ih}
              preserveAspectRatio="xMidYMid meet"
            />
          ) : (
            // never render an arbitrary remote URL: transparent hit box only
            <rect x={o.x} y={o.y} width={iw} height={ih} fill="transparent" />
          )}
          {o.overlay && o.overlay.opacity > 0 && isAllowedImageSrc(o.src) && (() => {
            // colour overlay over the DRAWN photo; a cut-out (may be see-through)
            // is masked by its own pixels so only the subject is tinted
            const ox = o.x + (iw - pw) / 2, oy = o.y + (ih - phh) / 2;
            const mid = imageMayHaveAlpha(o.src) ? `vl-ovm-${o.id}` : null;
            return (
              <>
                {mid && (
                  <defs>
                    <mask id={mid} maskUnits="userSpaceOnUse" x={ox} y={oy} width={pw} height={phh} style={{ maskType: "alpha" }}>
                      <image href={o.src} x={o.x} y={o.y} width={iw} height={ih} preserveAspectRatio="xMidYMid meet" />
                    </mask>
                  </defs>
                )}
                <rect
                  x={ox} y={oy} width={pw} height={phh}
                  fill={o.overlay.color} fillOpacity={o.overlay.opacity / 100}
                  mask={mid ? `url(#${mid})` : undefined}
                  pointerEvents="none"
                />
              </>
            );
          })()}
        </>
      );
      break;
    }
  }

  const rot = o.rotation ? `rotate(${o.rotation} ${cx} ${cy})` : undefined;
  // live repeat: each copy re-renders the body under its matrix inside the
  // same data-oid wrapper, so clicking any copy selects (and drags) the source
  const copies = repeatMatrices(o).map((m, i) => (
    <g key={i} transform={matSvg(m)}>
      <g transform={rot}>
        <g {...common}>{body}</g>
      </g>
    </g>
  ));
  const node = (
    <g
      className="vl-obj"
      data-oid={o.id}
      transform={copies.length ? undefined : rot}
      opacity={dimmed ? 0.45 : 1}
    >
      {copies}
      {selected && copies.length > 0 && (() => {
        // the full extent of the repeat: copies are part of the object
        const rb = repeatBounds(o);
        return (
          <rect
            x={rb.x - 6 / zoom} y={rb.y - 6 / zoom}
            width={rb.w + 12 / zoom} height={rb.h + 12 / zoom}
            fill="none" stroke={SEL} strokeWidth={selW} opacity={0.45}
            strokeDasharray={`${2 / zoom} ${4 / zoom}`}
            pointerEvents="none"
          />
        );
      })()}
      <g transform={copies.length ? rot : undefined}>
      <g {...common}>{body}</g>
      {selected && (
        <rect
          x={o.x - 4 / zoom} y={o.y - 4 / zoom}
          width={o.w + 8 / zoom} height={Math.max(o.h, o.kind === "text" ? o.fontSize : 0) + 8 / zoom}
          fill="none" stroke={SEL} strokeWidth={selW}
          strokeDasharray={`${4 / zoom} ${3 / zoom}`}
          pointerEvents="none"
        />
      )}
      {selected && o.kind === "text" && o.onPath && (
        <g transform={`translate(${o.x} ${o.y})`}>
          <TextPathStartHandle o={o} zoom={zoom} />
        </g>
      )}
      </g>
      {/* world space: the wrapper carries no transform while copies exist */}
      {selected && copies.length > 0 && <RepeatRadiusHandle o={o} zoom={zoom} />}
    </g>
  );
  // NestClip: the wrapper carries NO transform, so the clipPath's
  // userSpaceOnUse coordinates resolve in world space — exactly the space
  // clipShapeSvg() emits into. Also crops hit-testing (no click-through).
  return clipUrl ? <g clipPath={`url(${clipUrl})`}>{node}</g> : node;
}

// callbacks ignored: behavior comes from event args + store/refs, and any
// state they close over (e.g. spaceHeld) is mirrored to a ref (see viewport)
export default memo(
  ObjectNodeInner,
  (a, b) =>
    a.o === b.o && a.selected === b.selected && a.zoom === b.zoom &&
    a.dimmed === b.dimmed && a.clipUrl === b.clipUrl
);
