// Homepage hero — Prismatic Studio v1.0.
// Header: logo · Studio / Templates / Projects capsule · Open editor.
// Stage: porcelain paper grid, vector shapes at the margins, the display
// headline "Every idea starts / with a line." + spectrum underline, and the
// Prism Edge composer. Below it, "Find your next idea." starter tiles.
// Motion: one short entrance (rise + the underline drawing in); no idle
// motion. "Homepage animations" off / once per session shows the final frame.
import { useEffect, useRef, useState } from "react";
import { MotionConfig, m as motion } from "framer-motion";
import { Menu as MenuIcon, Moon, Sun, X } from "lucide-react";
import { setting } from "../../settings/store";
import { presetById } from "../../canvas/templates/presets";
import { useDoc } from "../../store/doc";
import { useLibrary } from "../../store/library";
import { toggleTheme, useTheme } from "../theme";
import SettingsMenu from "../settings/SettingsMenu";
import Logo from "../brand/Logo";
import PromptBox from "./PromptBox";
import { rise, stagger } from "./motion";

const PLAYED_KEY = "vectoline.home.played";

/** Homepage animation setting: decided once per mount so a "once per
 *  session" hero never switches off halfway through playing. */
function useStillHero(): boolean {
  const [still] = useState(() => {
    const mode = setting("appearance.homeMotion");
    if (mode === "off") return true;
    if (mode === "once") {
      try {
        if (sessionStorage.getItem(PLAYED_KEY)) return true;
        sessionStorage.setItem(PLAYED_KEY, "1");
      } catch {
        // no sessionStorage: play it
      }
    }
    return false;
  });
  return still;
}

/** Start a fresh blank project (loadDoc, not newDoc: no inherited size/undo). */
export function startBlank(presetId = "a4") {
  const p = presetById(presetId) ?? presetById("a4")!;
  useDoc.getState().loadDoc({ w: p.w, h: p.h, name: p.name, presetId: p.id }, []);
  useLibrary.getState().saveCurrent("Untitled project");
}

/** "Open editor": the most recent project, or a blank page when there is none. */
function openEditor() {
  const lib = useLibrary.getState();
  const recent = [...lib.entries].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  if (recent && lib.openEntry(recent.id)) return;
  startBlank();
}

const NAV = [
  { id: "studio", label: "Studio", href: "#vh-studio" },
  { id: "templates", label: "Templates", href: "#vh-templates" },
  { id: "projects", label: "Projects", href: "#vh-recent" },
] as const;

function Nav({ onPick, className = "" }: { onPick?: () => void; className?: string }) {
  const [active, setActive] = useState<string>("studio");
  return (
    <nav className={`vh-nav ${className}`} aria-label="Home sections">
      {NAV.map((n) => (
        <a
          key={n.id}
          href={n.href}
          className={`vh-nav-item${active === n.id ? " vl-prism-edge active" : ""}`}
          aria-current={active === n.id ? "location" : undefined}
          onClick={() => {
            setActive(n.id);
            onPick?.();
          }}
        >
          {n.label}
        </a>
      ))}
    </nav>
  );
}

function HomeHeader() {
  const theme = useTheme();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);
  return (
    <header className="vh-header">
      <a className="vh-brand" href="#vh-studio" aria-label="Vectorline home">
        <Logo size={30} />
      </a>
      <Nav className="vh-nav-wide" />
      <div className="vh-header-actions" ref={ref}>
        <SettingsMenu />
        <button
          className="vl-icon-btn"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
        <button className="vl-button vl-button-primary vl-prism-edge vh-open" onClick={openEditor}>
          Open editor
        </button>
        <button
          className="vl-icon-btn vh-menu-btn"
          onClick={() => setMenu((v) => !v)}
          aria-label="Menu"
          aria-haspopup="true"
          aria-expanded={menu}
        >
          {menu ? <X size={19} aria-hidden="true" /> : <MenuIcon size={19} aria-hidden="true" />}
        </button>
        {menu && (
          <div className="vh-menu vl-prism-glass">
            <Nav className="vh-nav-stack" onPick={() => setMenu(false)} />
            <button className="vl-button vl-button-primary vl-prism-edge" onClick={openEditor}>Open editor</button>
          </div>
        )}
      </div>
    </header>
  );
}

/** Fireflies: tiny warm sparks that drift + glow near the paint (opacity/
 *  transform only; frozen under reduced motion / "animations off"). */
const FLIES: [x: number, y: number, r: number, d: number, t: number][] = [
  [262, 92, 3.2, 0, 4.6], [58, 236, 2.4, 1.2, 5.4], [212, 438, 2.8, 2.1, 4.2], [128, 30, 2.2, 0.6, 6],
];
const FLIES_R: [x: number, y: number, r: number, d: number, t: number][] = [
  [48, 120, 2.6, 0.4, 5.2], [270, 220, 3.4, 1.6, 4.4], [30, 330, 2.2, 2.6, 5.8], [214, 378, 2.8, 0.9, 4.8], [300, 470, 2.4, 3, 5],
];

function Flies({ list }: { list: typeof FLIES }) {
  return (
    <g className="vh-flies">
      {list.map(([x, y, r, d, t], i) => (
        <circle
          key={i}
          className="vh-fly"
          cx={x}
          cy={y}
          r={r * 1.8}
          fill="url(#vh-fly)"
          style={{ animationDelay: `${d}s`, animationDuration: `${t}s` }}
        />
      ))}
    </g>
  );
}

/** Vector shapes at the stage margins (decorative, hidden on narrow screens):
 *  oil-paint sheen (gradient body + a glossy highlight stroke), a soft glow
 *  in each shape's own colour, and a few fireflies. Static SVG filters only. */
function Shapes() {
  return (
    <div className="vh-shapes" aria-hidden="true">
      <svg width="0" height="0" className="vh-defs" focusable="false">
        <defs>
          <filter id="vh-glow" x="-40%" y="-40%" width="180%" height="180%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="b" />
            <feColorMatrix in="b" type="matrix" values="1 0 0 0 0.04  0 1 0 0 0.02  0 0 1 0 0  0 0 0 0.6 0" result="g" />
            <feMerge><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <radialGradient id="vh-fly">
            <stop offset="0" stopColor="#fffbe8" />
            <stop offset="0.35" stopColor="#ffd36b" />
            <stop offset="0.7" stopColor="#f99648" stopOpacity="0.55" />
            <stop offset="1" stopColor="#f35f67" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="vh-sun" cx="0.36" cy="0.32" r="0.75">
            <stop offset="0" stopColor="#fff1b8" />
            <stop offset="0.38" stopColor="#f6d35f" />
            <stop offset="1" stopColor="#e9a83a" />
          </radialGradient>
          <linearGradient id="vh-orchid" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ec8fd2" />
            <stop offset="0.5" stopColor="#d853b1" />
            <stop offset="1" stopColor="#b73a90" />
          </linearGradient>
          <linearGradient id="vh-violet" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a58bf5" />
            <stop offset="0.5" stopColor="#7955e7" />
            <stop offset="1" stopColor="#5a37cf" />
          </linearGradient>
          <linearGradient id="vh-jade" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#6fdcb3" />
            <stop offset="0.55" stopColor="#32b98b" />
            <stop offset="1" stopColor="#21946c" />
          </linearGradient>
          <radialGradient id="vh-ember" cx="0.38" cy="0.34" r="0.7">
            <stop offset="0" stopColor="#ffd2a6" />
            <stop offset="0.45" stopColor="#f99648" />
            <stop offset="1" stopColor="#e36d2c" />
          </radialGradient>
        </defs>
      </svg>
      <svg className="vh-shape-left" viewBox="0 0 320 460" fill="none">
        <g filter="url(#vh-glow)">
          <circle cx="200" cy="300" r="128" fill="url(#vh-sun)" />
          <path d="M24 90 C110 20 230 10 226 100 C222 190 60 220 50 300 C42 360 120 400 182 440" stroke="url(#vh-orchid)" strokeWidth="30" strokeLinecap="round" />
        </g>
        {/* paint gloss */}
        <ellipse cx="160" cy="236" rx="46" ry="22" fill="#fff" opacity="0.32" transform="rotate(-28 160 236)" />
        <path className="vh-gloss" d="M30 84 C110 18 224 12 220 96 C216 180 58 212 46 294" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.38" transform="translate(-3 -6)" />
        <Flies list={FLIES} />
      </svg>
      <svg className="vh-shape-right" viewBox="0 0 320 560" fill="none">
        <g filter="url(#vh-glow)">
          <path d="M100 32 C190 4 250 60 236 120 C222 180 150 170 110 180 C40 196 40 300 160 320 C220 330 260 324 290 322" stroke="url(#vh-violet)" strokeWidth="32" strokeLinecap="round" />
          <path d="M60 390 L300 430 L220 540 L16 470 Z" fill="url(#vh-jade)" />
          <circle cx="280" cy="520" r="38" fill="url(#vh-ember)" />
        </g>
        <path className="vh-gloss" d="M104 26 C188 0 244 54 232 110" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.4" transform="translate(-4 -5)" />
        <path d="M70 398 L250 428" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.3" />
        <ellipse cx="268" cy="505" rx="13" ry="7" fill="#fff" opacity="0.4" transform="rotate(-30 268 505)" />
        <Flies list={FLIES_R} />
      </svg>
    </div>
  );
}

const IDEAS = [
  { label: "Brand identity", tone: "orchid", text: "A brand identity board for a modern coffee roaster: logo, colours and type" },
  { label: "Posters", tone: "yellow", text: "A striking poster for a live music night" },
  { label: "Illustrations", tone: "violet", text: "A playful vector illustration of a city skyline at sunset" },
  { label: "Social design", tone: "jade", text: "Instagram post announcing a new product drop" },
] as const;

export default function Hero() {
  const still = useStillHero();
  const err = useDoc((s) => s.jimooError);
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  return (
    <MotionConfig reducedMotion={still ? "always" : "user"}>
      <HomeHeader />
      <section id="vh-studio" className={`vh-hero${still ? " vh-still" : ""}`} aria-labelledby="vh-title">
        <div className="vh-stage">
          <Shapes />
          <motion.div className="vh-hero-inner" variants={stagger(0.08, 0.05)} initial="hidden" animate="show">
            <motion.p className="vl-eyebrow vh-eyebrow" variants={rise}>The creative intelligence suite</motion.p>
            <motion.h1 id="vh-title" className="vh-title" variants={rise}>
              <span className="vl-display vh-title-a">Every idea starts</span>
              <span className="vl-editorial vh-title-b">
                with a line.
                <svg className="vh-underline" viewBox="0 0 400 18" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <defs>
                    <linearGradient id="vh-ul" x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
                      <stop offset="0" stopColor="#7955e7" />
                      <stop offset="0.25" stopColor="#d853b1" />
                      <stop offset="0.5" stopColor="#f35f67" />
                      <stop offset="0.75" stopColor="#f99648" />
                      <stop offset="0.9" stopColor="#f2c94c" />
                      <stop offset="1" stopColor="#32b98b" />
                    </linearGradient>
                  </defs>
                  <path d="M4 8 C120 15 280 15 396 5" stroke="url(#vh-ul)" strokeWidth="5" strokeLinecap="round" fill="none" pathLength={100} />
                </svg>
              </span>
            </motion.h1>
            <motion.p className="vh-sub" variants={rise}>Imagine freely. Design beautifully. Edit everything.</motion.p>
            <PromptBox seed={seed} />
            {err && <div className="vh-err" role="alert">{err}</div>}
          </motion.div>
        </div>
      </section>
      <section className="vh-ideas" aria-labelledby="vh-ideas-h">
        <h2 id="vh-ideas-h" className="vh-ideas-h">Find your next idea.</h2>
        <div className="vh-ideas-row">
          {IDEAS.map((i) => (
            <button
              key={i.label}
              type="button"
              className={`vh-idea tone-${i.tone}`}
              onClick={() => setSeed((s) => ({ text: i.text, n: (s?.n ?? 0) + 1 }))}
            >
              {i.label}
            </button>
          ))}
          <button type="button" className="vh-idea tone-coral" onClick={() => startBlank()}>
            Blank canvas
          </button>
        </div>
      </section>
    </MotionConfig>
  );
}
