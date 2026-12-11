// One motion vocabulary for Home: every spring/stagger comes from here so the
// page moves as one system. Only transform + opacity are ever animated.
import type { Transition, Variants } from "framer-motion";

export const SPRING: Transition = { type: "spring", stiffness: 260, damping: 26, mass: 0.9 };
export const SPRING_SOFT: Transition = { type: "spring", stiffness: 140, damping: 22 };

/** Parent that reveals its children one after another. */
export const stagger = (gap = 0.07, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: gap, delayChildren: delay } },
});

/** Child: rises a little and fades in. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: SPRING_SOFT },
};
