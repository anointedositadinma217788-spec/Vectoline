import { uid, type VecObject, type RectObj, type TextObj, type EllipseObj, type StarObj, type PolygonObj } from "../types";
import { DEFAULT_FONT, layoutText, measureTextBlock } from "../text";

// page is centered at world origin: page-space (0,0) -> world (-w/2, -h/2)
export const X0 = (w: number) => -w / 2;
export const Y0 = (h: number) => -h / 2;

export function rect(
  x: number, y: number, w: number, h: number,
  fill: string, name: string, extra?: Partial<RectObj>
): RectObj {
  return {
    id: uid(), name, kind: "rect", x: Math.round(x), y: Math.round(y),
    w: Math.round(w), h: Math.round(h), rotation: 0,
    fill, stroke: "none", strokeWidth: 0, opacity: 100, rx: 0, ...extra,
  };
}

export function ellipse(
  x: number, y: number, w: number, h: number, fill: string, name: string,
  extra?: Partial<EllipseObj>
): EllipseObj {
  return {
    id: uid(), name, kind: "ellipse", x: Math.round(x), y: Math.round(y),
    w: Math.round(w), h: Math.round(h), rotation: 0,
    fill, stroke: "none", strokeWidth: 0, opacity: 100, ...extra,
  };
}

export interface TextOpts {
  fontWeight?: number;
  fontFamily?: string;
  wrapW?: number | null;
}

export function text(
  x: number, y: number, content: string, fontSize: number, fill: string,
  name: string, opts: TextOpts = {}
): TextObj {
  const fontWeight = opts.fontWeight ?? 700;
  const fontFamily = opts.fontFamily ?? DEFAULT_FONT;
  const wrapW = opts.wrapW ?? null;
  // use the same measure/wrap as the runtime so templates never jump on first edit
  const lines = layoutText(content, fontSize, fontWeight, fontFamily, wrapW);
  const measured = measureTextBlock({ lines, fontSize, fontWeight, fontFamily });
  const w = Math.round(measured.w);
  return {
    id: uid(), name, kind: "text", x: Math.round(x), y: Math.round(y),
    w, h: Math.round(lines.length * fontSize * 1.2),
    rotation: 0, fill, stroke: "none", strokeWidth: 0, opacity: 100,
    text: content, lines, wrapW, fontSize, fontWeight, fontFamily,
  };
}

export function star(
  x: number, y: number, w: number, h: number, fill: string, name: string,
  points = 5, extra?: Partial<StarObj>
): StarObj {
  return {
    id: uid(), name, kind: "star", x: Math.round(x), y: Math.round(y),
    w: Math.round(w), h: Math.round(h), rotation: 0,
    fill, stroke: "none", strokeWidth: 0, opacity: 100,
    points: Math.min(24, Math.max(3, Math.round(points))), innerRatio: 0.45, ...extra,
  };
}

export function polygon(
  x: number, y: number, w: number, h: number, fill: string, name: string,
  sides = 6, extra?: Partial<PolygonObj>
): PolygonObj {
  return {
    id: uid(), name, kind: "polygon", x: Math.round(x), y: Math.round(y),
    w: Math.round(w), h: Math.round(h), rotation: 0,
    fill, stroke: "none", strokeWidth: 0, opacity: 100,
    sides: Math.min(24, Math.max(3, Math.round(sides))), ...extra,
  };
}

export type Builder = (w: number, h: number) => VecObject[];

export function photoWell(
  x: number, y: number, w: number, h: number, name: string,
  frame: string, labelFill: string, label: string
): VecObject[] {
  const cx = x + w / 2;
  return [
    rect(x, y, w, h, "#e8e4dc", name, { stroke: frame, strokeWidth: 2 }),
    {
      ...rect(x + 10, y + 10, w - 20, h - 20, "#d8d3c8", `${name} inner`),
    },
    text(
      Math.round(cx - 90), Math.round(y + h / 2 - 16), label, 26, labelFill, `${name} label`,
      { fontWeight: 500, fontFamily: "Inter" }
    ),
  ];
}
