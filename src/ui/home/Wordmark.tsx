// Hero wordmark, drawn the way the editor draws: outlines trace in like a
// pen stroke, the letters fill, a selection frame with handles snaps around
// the word (it was just "designed"), then the cyan O lands with a glow.
// Pure SVG + CSS keyframes (home.css); reduced motion shows the final frame.

// textLength pins the word to an exact width, so the frame and handles can be
// placed without measuring the font at runtime.
const W = 1110; // VECTORLINE, 10 letters
const BASE = 160; // text baseline
const CAP = 118; // cap height for the font size below (Space Grotesk 700 @168)
const PAD = 18;

const box = { x: 6 - PAD, y: BASE - CAP - PAD, w: W - 12 + PAD * 2, h: CAP + PAD * 2 };
const handles = [
  [box.x, box.y], [box.x + box.w / 2, box.y], [box.x + box.w, box.y],
  [box.x + box.w, box.y + box.h / 2],
  [box.x + box.w, box.y + box.h], [box.x + box.w / 2, box.y + box.h], [box.x, box.y + box.h],
  [box.x, box.y + box.h / 2],
] as const;

export default function Wordmark() {
  return (
    <h1 className="vh-wordmark">
      <span className="vh-sr">Vectorline</span>
      <svg viewBox={`${box.x - 8} ${box.y - 8} ${box.w + 16} ${box.h + 16}`} aria-hidden="true" focusable="false">
        <text
          className="vh-word"
          x={6}
          y={BASE}
          textLength={W - 12}
          lengthAdjust="spacingAndGlyphs"
        >
          VECT<tspan className="vh-word-o">O</tspan>RLINE
        </text>
        <g className="vh-frame">
          <rect x={box.x} y={box.y} width={box.w} height={box.h} pathLength={100} />
          {handles.map(([x, y], i) => (
            <rect
              key={i}
              className="vh-handle"
              x={x - 7} y={y - 7} width={14} height={14} rx={2}
              style={{ animationDelay: `${1.55 + i * 0.045}s` }}
            />
          ))}
        </g>
      </svg>
    </h1>
  );
}
