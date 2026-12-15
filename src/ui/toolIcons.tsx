// Vector Objects — the Prism Lab 2.0 tool icon set (spec pages 05/06).
// One original SVG per tool on a 24×24 grid: 1.5–1.8px core strokes in
// currentColor (white on the graphite rail, ink on light surfaces), a faint
// same-colour fill for depth, and at most one restrained spectrum accent
// (the pencil's ink stroke, the pipette's droplet, the image sun…). The Focus
// iris is the signature: six spectrum wedges around a dark pupil.
// Same call shape as a lucide icon (size, strokeWidth, aria-*), so the rail,
// its flyouts and the phone tool strip render them unchanged.
import type { ReactNode, SVGProps } from "react";
import type { ToolId } from "../store/doc";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number; strokeWidth?: number };
export type ToolIcon = (p: IconProps) => ReactNode;

// brand spectrum (prism.css --vl-*): fixed so the accents read on both rails
const V = "#7955E7", O = "#D853B1", C = "#F35F67", R = "#F99648", Y = "#F2C94C", J = "#32B98B";
const SPECTRUM = [V, O, C, R, Y, J];
/** depth: a faint fill in the glyph's own colour */
const BODY = { fill: "currentColor", fillOpacity: 0.16 } as const;
const GLINT = { strokeOpacity: 0.5, strokeWidth: 1.1 } as const;

function Svg({ size = 24, strokeWidth = 1.6, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

const pt = (cx: number, cy: number, r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
};

function starPath(cx: number, cy: number, outer: number, inner: number, n = 5) {
  let d = "";
  for (let i = 0; i < n * 2; i++) d += `${i ? "L" : "M"}${pt(cx, cy, i % 2 ? inner : outer, -90 + (i * 180) / n)} `;
  return `${d}Z`;
}
const STAR = starPath(12, 12.8, 8.8, 4.1);

/** the prismatic iris: six spectrum wedges */
const IRIS = SPECTRUM.map((c, i) => ({
  c,
  d: `M12 12 L${pt(12, 12, 4.3, -90 + i * 60)} A4.3 4.3 0 0 1 ${pt(12, 12, 4.3, -30 + i * 60)} Z`,
}));

export const MoveIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M5.2 3.6 18.9 10.1c.5.25.46.98-.07 1.17l-5.6 2-2 5.6c-.19.53-.92.57-1.17.07L3.6 5.2c-.27-.58.32-1.17.9-.9z" {...BODY} />
    <path d="M7.6 7.4 10 12.6" {...GLINT} />
  </Svg>
);

export const ZoomIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <circle cx="10.5" cy="10.5" r="6.3" {...BODY} />
    <path d="m15.3 15.3 4.9 4.9" strokeWidth={(p.strokeWidth ?? 1.6) + 0.7} />
    <path d="M8 10.5h5M10.5 8v5" />
  </Svg>
);

export const RectIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="16" height="16" rx="3.6" {...BODY} />
    <path d="M7.4 7.2h5.2" {...GLINT} />
  </Svg>
);

export const EllipseIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.2" {...BODY} />
    <path d="M7.3 9.4a5.6 5.6 0 0 1 3.5-3.1" {...GLINT} />
  </Svg>
);

export const LineIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M7.6 16.4 16.4 7.6" />
    <rect x="3.6" y="16.4" width="4" height="4" rx="1" {...BODY} fillOpacity={0.28} />
    <rect x="16.4" y="3.6" width="4" height="4" rx="1" {...BODY} fillOpacity={0.28} />
  </Svg>
);

export const PolygonIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M12 3.3 19.6 7.7v8.6L12 20.7l-7.6-4.4V7.7z" {...BODY} />
    <path d="M7 9.1 12 6.2" {...GLINT} />
  </Svg>
);

export const StarIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d={STAR} {...BODY} />
  </Svg>
);

export const SpiralIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M11 12.5a1 1 0 0 1 2 0 2 2 0 0 1-4 0 3 3 0 0 1 6 0 4 4 0 0 1-8 0 5 5 0 0 1 10 0 6 6 0 0 1-6 6" transform="translate(12 12) scale(1.32) translate(-12 -13)" vectorEffect="non-scaling-stroke" />
  </Svg>
);

/** Freehand: graphite pencil, a fine metallic highlight, a small ink stroke */
export const FreehandIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M14.7 5.3 18.7 9.3 8.9 19.1l-4.6.6.6-4.6z" {...BODY} />
    <path d="M14.7 5.3l1.4-1.4a1.6 1.6 0 0 1 2.2 0l1.8 1.8a1.6 1.6 0 0 1 0 2.2l-1.4 1.4" fill={C} fillOpacity={0.85} />
    <path d="M13.2 6.8l4 4" />
    <path d="M4.3 19.7l.4-2.9 2.5 2.5z" fill="currentColor" stroke="none" />
    <path d="M7.4 15.2l6.9-6.9" {...GLINT} />
    <path d="M12.6 20.2c1.5-1.3 3-1.4 4.2-.5 1.1.8 2.4.8 3.4-.3" stroke={V} strokeWidth={1.4} />
  </Svg>
);

/** Bezier pen: sculpted nib, dark aperture, restrained warm tip */
export const PenNibIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <g transform="rotate(45 12 12)">
      <rect x="8.6" y="2.6" width="6.8" height="4.6" rx="1.3" fill="currentColor" fillOpacity={0.38} />
      <path d="M12 21.4 7.6 12.6 9.2 8.2h5.6l1.6 4.4z" {...BODY} />
      <path d="M12 21.4v-6.6" />
      <circle cx="12" cy="13.4" r="1.25" fill="currentColor" stroke="none" />
      <path d="M12 21.2v-1.8" stroke={R} strokeWidth={1.9} />
    </g>
  </Svg>
);

/** Node: a connected path with square anchor points */
export const NodeIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M6.2 8.4v7.2M8.2 6.9l8.2 4M8.2 17.1l8.2-4" />
    <rect x="4.2" y="4.4" width="4" height="4" rx="0.9" {...BODY} fillOpacity={0.3} />
    <rect x="4.2" y="15.6" width="4" height="4" rx="0.9" {...BODY} fillOpacity={0.3} />
    <rect x="16.2" y="10" width="4" height="4" rx="0.9" fill={V} stroke={V} />
  </Svg>
);

export const TextIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M5.2 8.2V5.4h13.6v2.8M12 5.4v13.4M9 18.8h6" />
    <path d="M10.3 6.9v10.4" {...GLINT} strokeOpacity={0.3} />
  </Svg>
);

/** Pick: glass pipette, metallic grip, one coloured droplet */
export const PipetteIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M14.4 5a2.7 2.7 0 0 1 3.8 0l.8.8a2.7 2.7 0 0 1 0 3.8l-1.7 1.7-4.6-4.6z" fill="currentColor" fillOpacity={0.4} />
    <path d="M11.9 7.5l4.6 4.6" />
    <path d="M13.3 8.9 6.7 15.5l-.8 2.4.4.4 2.4-.8 6.6-6.6" {...BODY} fillOpacity={0.1} />
    <path d="M8.6 15.3l3.6-3.6" {...GLINT} />
    <path d="M4.6 18.6c.95 1.15 1.45 1.9 1.45 2.5a1.45 1.45 0 0 1-2.9 0c0-.6.5-1.35 1.45-2.5z" fill={C} stroke="none" />
  </Svg>
);

export const GridIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.7" {...BODY} />
    <rect x="13" y="4" width="7" height="7" rx="1.7" {...BODY} />
    <rect x="4" y="13" width="7" height="7" rx="1.7" {...BODY} />
    <rect x="13" y="13" width="7" height="7" rx="1.7" {...BODY} />
  </Svg>
);

/** Smart Layout: a snapping magnet with coloured poles */
export const MagnetIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M4.5 4h4.6v7.6a2.9 2.9 0 0 0 5.8 0V4h4.6v7.6a7.5 7.5 0 0 1-15 0z" {...BODY} />
    <path d="M4.6 4.1h4.4v3.6H4.6z" fill={C} stroke="none" />
    <path d="M15 4.1h4.4v3.6H15z" fill={V} stroke="none" />
    <path d="M4.5 4h4.6v7.6a2.9 2.9 0 0 0 5.8 0V4h4.6v7.6a7.5 7.5 0 0 1-15 0z" />
  </Svg>
);

/** Break: separated geometric fragments with a sharp split */
export const BreakIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M3.2 5.2h8.4L9.2 11l2.8 3.2-2.3 6.2H3.2z" {...BODY} />
    <path d="M14 3.6h6.8v15.2h-8.4l2.4-6.4-2.8-3.2z" {...BODY} />
    <path d="M10.9 1.9l1.3 2.2-1.9.6z" fill={O} stroke={O} strokeWidth={0.9} />
    <path d="M5.6 7.8v3" {...GLINT} />
  </Svg>
);

export const EraserIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <g transform="rotate(45 12 11)">
      <rect x="8" y="2.4" width="8" height="15.2" rx="1.8" {...BODY} />
      <path d="M8 12.4h8v3.4a1.8 1.8 0 0 1-1.8 1.8H9.8A1.8 1.8 0 0 1 8 15.8z" fill={C} fillOpacity={0.85} />
    </g>
    <path d="M12.6 20.6H20" />
  </Svg>
);

/** Focus — the signature: an eye with a prismatic iris and a dark pupil */
export const FocusIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M2.3 12C4.8 7.3 8.2 5 12 5s7.2 2.3 9.7 7c-2.5 4.7-5.9 7-9.7 7s-7.2-2.3-9.7-7z" {...BODY} fillOpacity={0.12} strokeWidth={(p.strokeWidth ?? 1.6) + 0.15} />
    {IRIS.map((w) => (
      <path key={w.c} d={w.d} fill={w.c} stroke="none" />
    ))}
    <circle cx="12" cy="12" r="1.9" fill="#16161b" stroke="none" />
    <circle cx="13.1" cy="10.9" r="0.65" fill="#ffffff" stroke="none" />
  </Svg>
);

export const ImageIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <rect x="3.4" y="4.8" width="17.2" height="14.4" rx="2.6" {...BODY} />
    <path d="M3.8 17.2 9 12a1.2 1.2 0 0 1 1.7 0l3.2 3.2 1.8-1.8a1.2 1.2 0 0 1 1.7 0l3 3" />
    <circle cx="15.6" cy="9.3" r="1.8" fill={R} stroke="none" />
  </Svg>
);

/** Photos (the stock photo search, not a canvas tool): stacked frames */
export const PhotosIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M7 4.4h11.2a2.4 2.4 0 0 1 2.4 2.4V16" strokeOpacity={0.6} />
    <rect x="3.4" y="7.6" width="14.2" height="12.4" rx="2.3" {...BODY} />
    <path d="M3.8 18.2 7.9 14a1.1 1.1 0 0 1 1.6 0l2.6 2.6 1.3-1.3a1.1 1.1 0 0 1 1.6 0l2.2 2.2" />
    <circle cx="13.4" cy="11.4" r="1.5" fill={Y} stroke="none" />
  </Svg>
);

/** Blur: a droplet with softer copies spreading out of it (the soft edge) */
export const BlurIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <path d="M12 3.4c3 3.9 6.2 7.5 6.2 10.7a6.2 6.2 0 1 1-12.4 0C5.8 10.9 9 7.3 12 3.4z" strokeOpacity={0.4} />
    <path d="M12 6.6c2.1 2.7 4.1 5.1 4.1 7.5a4.1 4.1 0 1 1-8.2 0c0-2.4 2-4.8 4.1-7.5z" strokeOpacity={0.65} />
    <path d="M12 9.9c1.2 1.5 2.1 2.7 2.1 4a2.1 2.1 0 1 1-4.2 0c0-1.3.9-2.5 2.1-4z" {...BODY} />
  </Svg>
);

/** Shadow: a card and the soft copy it casts down-right */
export const ShadowIcon: ToolIcon = (p) => (
  <Svg {...p}>
    <rect x="9.5" y="9.5" width="10" height="10" rx="2.4" strokeOpacity={0.45} />
    <rect x="4" y="4" width="10.5" height="10.5" rx="2.4" {...BODY} />
    <path d="M7.2 7.2h4.4" {...GLINT} />
  </Svg>
);

export const TOOL_ICONS: Record<ToolId | "photos", ToolIcon> = {
  move: MoveIcon,
  zoom: ZoomIcon,
  rect: RectIcon,
  ellipse: EllipseIcon,
  line: LineIcon,
  polygon: PolygonIcon,
  star: StarIcon,
  spiral: SpiralIcon,
  pen: FreehandIcon,
  bezier: PenNibIcon,
  node: NodeIcon,
  text: TextIcon,
  eye: PipetteIcon,
  break: BreakIcon,
  eraser: EraserIcon,
  image: ImageIcon,
  layout: GridIcon,
  smart: MagnetIcon,
  focus: FocusIcon,
  blur: BlurIcon,
  shadow: ShadowIcon,
  photos: PhotosIcon,
};
