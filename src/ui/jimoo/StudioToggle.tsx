// StudioToggle — the Jimoo Studio switch in the composer toolbar.
// On: new designs and big changes (redesign, polish, a new style/layout) are
// written as design code — slower, best quality. Small tweaks (a colour, a
// size, a move) always take the instant path. Off: everything takes the
// instant path. Backed by the "jimoo.studio" setting (same as Settings → Jimoo).
import { useEffect, useId, useState } from "react";
import { m as motion, AnimatePresence } from "framer-motion";
import { useSettings } from "../../settings/store";
import { getStoredProvider, type ProviderChoice } from "../../ai/provider-settings";

/** Brains Studio can design with (Orion 2.0m Pro / Pro / 1.5m; Auto picks one). */
const STUDIO_BRAINS = new Set<ProviderChoice>(["auto", "claude", "openai", "gemini", "nvidia"]);

/** Code brackets holding a four-point spark: "design, written as code". */
export function StudioIcon({ on, size = 16 }: { on: boolean; size?: number }) {
  const raw = useId();
  const id = `jmst${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
  const paint = on ? `url(#${id})` : "currentColor";
  return (
    <svg className="jm-studio-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="2" y1="4" x2="22" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7955e7" />
          <stop offset="0.25" stopColor="#d853b1" />
          <stop offset="0.5" stopColor="#f35f67" />
          <stop offset="0.75" stopColor="#f99648" />
          <stop offset="1" stopColor="#32b98b" />
        </linearGradient>
      </defs>
      <path d="M7 6.5 2.6 12 7 17.5" stroke={paint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 6.5 21.4 12 17 17.5" stroke={paint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <AnimatePresence initial={false} mode="popLayout">
        <motion.g
          key={on ? "on" : "off"}
          style={{ transformOrigin: "12px 12px", transformBox: "view-box" }}
          initial={{ scale: 0.3, rotate: -90, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          exit={{ scale: 0.3, rotate: 90, opacity: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 22 }}
        >
          <path
            className="jm-spark"
            d="M12 6.6c.45 3 1.55 4.1 4.6 5.4-3.05 1.3-4.15 2.4-4.6 5.4-.45-3-1.55-4.1-4.6-5.4 3.05-1.3 4.15-2.4 4.6-5.4Z"
            fill={paint}
          />
        </motion.g>
      </AnimatePresence>
      {on && <circle className="jm-spark-dot" cx="19.6" cy="4.4" r="1.25" fill="#d946ef" />}
    </svg>
  );
}

export default function StudioToggle({ disabled }: { disabled?: boolean }) {
  const on = useSettings((s) => s.values["jimoo.studio"]);
  const set = useSettings((s) => s.set);
  const [brain, setBrain] = useState<ProviderChoice>(() => getStoredProvider());
  useEffect(() => {
    const sync = (e: Event) => setBrain((e as CustomEvent<ProviderChoice>).detail);
    window.addEventListener("gimoo:provider-change", sync);
    return () => window.removeEventListener("gimoo:provider-change", sync);
  }, []);
  const supported = STUDIO_BRAINS.has(brain);
  const live = on && supported;
  const title = !supported
    ? "Jimoo Studio needs Orion 2.0m Pro, Orion Pro or Orion 1.5m — switch the model to use it"
    : on
      ? "Studio is on — Jimoo writes design code for new designs and big changes (redesign, polish, new style). Small tweaks stay instant. Click to turn off."
      : "Studio is off — every reply takes the fast path. Click to turn on for the best designs.";
  return (
    <button
      type="button"
      className={`jm-tool jm-studio-btn${live ? " on" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Jimoo Studio on" : "Jimoo Studio off"}
      title={title}
      disabled={disabled}
      onClick={() => set("jimoo.studio", !on)}
    >
      <StudioIcon on={live} />
      <span className="jm-studio-lbl">Studio</span>
    </button>
  );
}
