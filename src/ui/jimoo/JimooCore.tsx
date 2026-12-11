import { useId } from "react";

export type CoreState = "idle" | "thinking" | "streaming" | "confirming" | "fallback" | "offline";

const SPECTRUM = ["#7955E7", "#D853B1", "#F35F67", "#F99648", "#F2C94C", "#32B98B"];

/** JIMOO — the Prism Lab mascot (spec page 07). One silhouette, two
 *  materials that follow the app theme through CSS variables (jimoo.css):
 *  Porcelain = white ceramic shell; Obsidian = smoked graphite with a
 *  controlled orchid rim light. Dark visor, glowing expressive eyes, small
 *  antenna and a static prismatic orbit (from 28 px up). Idle is still — no
 *  looping glow; thinking / streaming animate (CSS, transform + opacity). */
export default function JimooCore({
  state,
  size = 32,
}: {
  state: CoreState;
  size?: number;
}) {
  // gradient ids must be unique per instance (many robots on one page)
  const uid = `jb${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // tiny avatars drop the orbit, floor shadow and glints (mush below ~28 px)
  const detail = size >= 28;
  return (
    <span
      className={`jm-core jm-bot jm-bot-${state}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      data-state={state}
    >
      <span className="jm-bot-halo" />
      <svg className="jm-bot-svg" viewBox="0 0 64 64" focusable="false">
        <defs>
          <linearGradient id={`${uid}-shell`} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" style={{ stopColor: "var(--bot-shell-a)" }} />
            <stop offset="1" style={{ stopColor: "var(--bot-shell-b)" }} />
          </linearGradient>
          <linearGradient id={`${uid}-visor`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--bot-visor-a)" }} />
            <stop offset="1" style={{ stopColor: "var(--bot-visor-b)" }} />
          </linearGradient>
          <linearGradient id={`${uid}-orbit`} x1="0" y1="0" x2="1" y2="0">
            {SPECTRUM.map((c, i) => (
              <stop key={c} offset={i / (SPECTRUM.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
          <radialGradient id={`${uid}-bulb`} cx=".38" cy=".35" r=".7">
            <stop offset="0" stopColor="#ffd6f1" />
            <stop offset=".5" stopColor="#e86cc4" />
            <stop offset="1" stopColor="#b13a92" />
          </radialGradient>
        </defs>
        {detail && <ellipse className="jm-bot-floor" cx="32" cy="61" rx="15" ry="1.7" />}
        <g className="jm-bot-body">
          {/* orbit, back half (behind the head) */}
          {detail && (
            <g transform="rotate(-14 32 40)">
              <path className="jm-bot-orbit" d="M2.5 40 A29.5 7.5 0 0 1 61.5 40" stroke={`url(#${uid}-orbit)`} opacity=".55" />
            </g>
          )}
          <g className="jm-bot-antenna">
            <rect x="30.9" y="9" width="2.2" height="10" rx="1.1" className="jm-bot-ink" />
            <circle className="jm-bot-bulb-glow" cx="32" cy="7.4" r="5.6" />
            <circle className="jm-bot-bulb" cx="32" cy="7.4" r="3.7" style={{ fill: `url(#${uid}-bulb)` }} />
          </g>
          <rect className="jm-bot-ear jm-bot-ear-l" x="5.5" y="28" width="7" height="15" rx="3.5" style={{ fill: `url(#${uid}-shell)` }} />
          <rect className="jm-bot-ear jm-bot-ear-r" x="51.5" y="28" width="7" height="15" rx="3.5" style={{ fill: `url(#${uid}-shell)` }} />
          <rect x="7.6" y="31" width="2.4" height="9" rx="1.2" fill={SPECTRUM[0]} opacity=".85" />
          <rect x="54" y="31" width="2.4" height="9" rx="1.2" fill={SPECTRUM[1]} opacity=".85" />
          <rect className="jm-bot-head" x="11" y="17" width="42" height="35" rx="15" style={{ fill: `url(#${uid}-shell)` }} />
          {/* Obsidian rim light (transparent on Porcelain) */}
          <path className="jm-bot-rim" d="M44 18.6 A14 14 0 0 1 52 31 V38" />
          {/* ceramic gloss */}
          <path d="M17.5 25 q1.2-5.6 8-6.4" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" fill="none" className="jm-bot-gloss" />
          <rect className="jm-bot-visor" x="16" y="23.5" width="32" height="22" rx="10" style={{ fill: `url(#${uid}-visor)` }} />
          {detail && <path d="M21 26.4 h12" stroke="#ffffff" strokeOpacity=".16" strokeWidth="1.4" strokeLinecap="round" />}
          <g className="jm-bot-eyes">
            <g className="jm-bot-pupils">
              {detail && (
                <>
                  <ellipse className="jm-bot-eye-glow" cx="25.5" cy="33.8" rx="5" ry="5.8" />
                  <ellipse className="jm-bot-eye-glow" cx="38.5" cy="33.8" rx="5" ry="5.8" />
                </>
              )}
              <rect className="jm-bot-eye" x="22.6" y="29.4" width="5.8" height="8.8" rx="2.9" />
              <rect className="jm-bot-eye" x="35.6" y="29.4" width="5.8" height="8.8" rx="2.9" />
            </g>
          </g>
          <rect className="jm-bot-mouth" x="29" y="40.2" width="6" height="1.8" rx=".9" />
          {/* orbit, front half (over the shell) */}
          {detail && (
            <g transform="rotate(-14 32 40)">
              <path className="jm-bot-orbit" d="M61.5 40 A29.5 7.5 0 0 1 2.5 40" stroke={`url(#${uid}-orbit)`} />
              <circle cx="61.5" cy="40" r="1.5" fill={SPECTRUM[4]} />
            </g>
          )}
        </g>
      </svg>
    </span>
  );
}
