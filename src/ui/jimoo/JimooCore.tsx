import { useId } from "react";

export type CoreState = "idle" | "thinking" | "streaming" | "confirming" | "fallback" | "offline";

/** JIMOO — the robot mascot (brand/gimoo_nobg.png, redrawn as vector so every
 *  part can move and it stays crisp from 18 px to the Home logo). Soft
 *  gradient shell, a gloss, rosy cheeks; a halo breathes behind it. Per
 *  state: idle floats, looks around and blinks; thinking pulses the antenna,
 *  wiggles the ears and glances up; streaming talks; confirming glows violet;
 *  fallback amber; offline dims and sleeps. CSS keyframes on
 *  transform/opacity only (jimoo.css, .jm-bot-*). */
export default function JimooCore({
  state,
  size = 32,
}: {
  state: CoreState;
  size?: number;
}) {
  // gradient ids must be unique per instance (many robots on one page)
  const uid = `jb${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // tiny avatars drop the floor shadow, cheeks and glints (mush below ~28 px)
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
          <linearGradient id={`${uid}-shell`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7ff6ff" />
            <stop offset=".42" stopColor="#1fe6f8" />
            <stop offset="1" stopColor="#06c3dc" />
          </linearGradient>
          <linearGradient id={`${uid}-ear`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6ff1ff" />
            <stop offset="1" stopColor="#12cfe6" />
          </linearGradient>
          <radialGradient id={`${uid}-bulb`} cx=".38" cy=".35" r=".7">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".45" stopColor="#62f2ff" />
            <stop offset="1" stopColor="#0ccbe3" />
          </radialGradient>
        </defs>
        {detail && <ellipse className="jm-bot-floor" cx="32" cy="60.5" rx="17" ry="1.8" />}
        <g className="jm-bot-body">
          <g className="jm-bot-antenna">
            <rect x="30.9" y="10" width="2.2" height="10" rx="1.1" className="jm-bot-ink" />
            <circle className="jm-bot-bulb-glow" cx="32" cy="7.6" r="6" />
            <circle className="jm-bot-bulb" cx="32" cy="7.6" r="3.8" style={{ fill: `url(#${uid}-bulb)` }} />
          </g>
          <rect className="jm-bot-ear jm-bot-ear-l" x="4.5" y="27.5" width="7" height="13" rx="2" style={{ fill: `url(#${uid}-ear)` }} />
          <rect className="jm-bot-ear jm-bot-ear-r" x="52.5" y="27.5" width="7" height="13" rx="2" style={{ fill: `url(#${uid}-ear)` }} />
          <rect className="jm-bot-head" x="13" y="19" width="38" height="34" rx="6" style={{ fill: `url(#${uid}-shell)` }} />
          {/* gloss: a soft top sheen and a corner glint */}
          <rect x="17" y="21.8" width="30" height="2" rx="1" fill="#ffffff" opacity=".5" />
          {detail && <path d="M16.2 26.5 q0 -3.6 3.6 -3.6 h2.4 q-4.6 1.2 -6 6.4 z" fill="#ffffff" opacity=".55" />}
          <rect x="16.5" y="46.2" width="31" height="3.8" rx="1.9" className="jm-bot-band" />
          <g className="jm-bot-eyes">
            <rect className="jm-bot-eye" x="20" y="27" width="8" height="9" rx="1.6" />
            <rect className="jm-bot-eye" x="36" y="27" width="8" height="9" rx="1.6" />
            <g className="jm-bot-pupils">
              <circle className="jm-bot-pupil" cx="23" cy="31.5" r="2.3" />
              <circle className="jm-bot-pupil" cx="39" cy="31.5" r="2.3" />
              {detail && (
                <>
                  <circle cx="22.2" cy="30.6" r=".8" fill="#ffffff" />
                  <circle cx="38.2" cy="30.6" r=".8" fill="#ffffff" />
                </>
              )}
            </g>
          </g>
          {detail && (
            <>
              <ellipse className="jm-bot-cheek" cx="18.6" cy="40.4" rx="2.6" ry="1.5" />
              <ellipse className="jm-bot-cheek" cx="45.4" cy="40.4" rx="2.6" ry="1.5" />
            </>
          )}
          <rect className="jm-bot-mouth" x="25" y="40.6" width="14" height="3.2" rx="1.6" />
        </g>
      </svg>
    </span>
  );
}
