// Vectorline logo (Prismatic Studio v1.0): the V-to-line symbol + the
// lowercase "vectorline." wordmark. The V's left stroke runs violet → coral,
// then the right stroke rises and turns over into a line (orange → jade):
// a vector that becomes a line. Graphite wordmark on white; the symbol goes
// monochrome (currentColor) at small sizes, per the brand guide.
import { useId } from "react";

/** Symbol geometry on a 48-unit grid, shared with the favicon builder. */
export const MARK_PATH = "M7.5 10 L20.5 38.5 L30.5 14.5 C33 8.6 38.6 8.6 40.6 14.2";
export const MARK_STOPS = [
  ["0", "#7955e7"],
  ["0.2", "#d853b1"],
  ["0.42", "#f35f67"],
  ["0.62", "#f99648"],
  ["0.8", "#f2c94c"],
  ["1", "#32b98b"],
] as const;

export function LogoMark({ size = 28, mono = false, title }: { size?: number; mono?: boolean; title?: string }) {
  const raw = useId();
  const id = `vlmark${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      className="vl-logo-mark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {!mono && (
        <defs>
          <linearGradient id={id} x1="7.5" y1="0" x2="40.6" y2="0" gradientUnits="userSpaceOnUse">
            {MARK_STOPS.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
          </linearGradient>
        </defs>
      )}
      <path d={MARK_PATH} stroke={mono ? "currentColor" : `url(#${id})`} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Symbol + wordmark. `size` is the symbol height; the word scales with it. */
export default function Logo({ size = 28, mono = false, word = true }: { size?: number; mono?: boolean; word?: boolean }) {
  return (
    <span className="vl-logo" style={{ fontSize: Math.round(size * 0.82) }}>
      <LogoMark size={size} mono={mono} />
      {word ? (
        <span className="vl-logo-word">vectorline<span className="vl-logo-dot">.</span></span>
      ) : (
        <span className="vh-sr">Vectorline</span>
      )}
    </span>
  );
}
