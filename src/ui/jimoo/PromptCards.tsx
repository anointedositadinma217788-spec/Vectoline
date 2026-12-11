import { m as motion } from "framer-motion";
import { LayoutGrid, MoonStar, ScanLine, Sparkles } from "lucide-react";
import JimooCore from "./JimooCore";

const CARDS = [
  { icon: LayoutGrid, title: "Design a gig poster", sub: "Palette, type and layout" },
  { icon: MoonStar, title: "Dusk palette", sub: "Colours you apply in one click" },
  { icon: ScanLine, title: "Explain canvas", sub: "What's here and what to fix" },
  { icon: Sparkles, title: "Tidy alignment", sub: "Align and space things evenly" },
];

/** Empty state — Jimoo says hello, with a few starting points. Hidden after
 *  the first message. */
export default function PromptCards({
  onPick,
  disabled,
}: {
  onPick: (prompt: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="jm-hero">
      <motion.div
        className="jm-hero-logo"
        initial={{ scale: 0.6, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 16 }}
      >
        <JimooCore state="idle" size={92} />
      </motion.div>
      <motion.div className="jm-hero-title" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
        Hi, I'm Jimoo
      </motion.div>
      <motion.div className="jm-hero-sub" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}>
        Describe a design and I'll build it on your canvas.
      </motion.div>
      <div className="jm-hero-grid">
        {CARDS.map((c, i) => (
          <motion.button
            key={c.title}
            type="button"
            className="jm-hero-card"
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.18 + 0.05 * i, duration: 0.22 }}
            disabled={disabled}
            onClick={() => onPick(c.title)}
          >
            <span className="jm-hero-card-icon"><c.icon size={15} strokeWidth={1.9} aria-hidden="true" /></span>
            <span className="jm-hero-card-text">
              <span className="jm-hero-card-t">{c.title}</span>
              <span className="jm-hero-card-s">{c.sub}</span>
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
