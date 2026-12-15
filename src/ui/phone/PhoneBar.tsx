// PhoneBar — the bottom of the phone shell (tasks/plan-2026-10-22-mobile.md,
// decision 3): a tool strip (toggled), the contextual row (touch actions +
// the tool's options), the five-item nav, the sheets the nav opens, and the
// status toast. Everything inside the sheets is the desktop component
// unchanged: RightDock (Design / Jimoo / Photos / Brand), ColorBar.
import { useEffect, useRef, useState } from "react";
import { Images, Ruler, Save, MoreHorizontal, Palette, Settings, Shapes, SlidersHorizontal, Sparkles, Sun, Moon, House, Code2 } from "lucide-react";
import { flashStatus, useDoc } from "../../store/doc";
import { useLibrary } from "../../store/library";
import { useSettings } from "../../settings/store";
import { objectsToSVG } from "../../canvas/export";
import Sheet from "../Sheet";
import RightDock from "../RightDock";
import ColorBar from "../ColorBar";
import OptionsBar from "../OptionsBar";
import { TouchStrip, useTouchActionItems } from "../TouchActions";
import { TOOL_GROUPS, type RailTool } from "../toolGroups";
import { ICON_SIZE, ICON_STROKE, PhotosIcon, TOOL_ICONS } from "../icons";
import { toggleTheme, useTheme } from "../theme";
import { copyText } from "../copyText";
import { backupWithStatus, goHomeSafe } from "../../store/persist";
import { toggleRulers, useRulersVisible } from "../Rulers";

type SheetKind = null | "dock" | "color" | "more";
type DockTab = "jimoo" | "design" | "photos" | "brand";

const DOCK_TITLES: Record<DockTab, string> = { jimoo: "Jimoo AI", design: "Design", photos: "Photos", brand: "Brand" };
const ALL_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);

export default function PhoneBar() {
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [dockSnap, setDockSnap] = useState<"half" | "full">("half");
  const tool = useDoc((s) => s.tool);
  const setTool = useDoc((s) => s.setTool);
  const dockTab = useDoc((s) => s.dockTab);
  const setDockTab = useDoc((s) => s.setDockTab);
  const textEditing = useDoc((s) => s.textEditing);
  const err = useDoc((s) => s.jimooError);
  const theme = useTheme();
  const items = useTouchActionItems(textEditing);
  const rulersOn = useRulersVisible();
  // non-modal sheets sit ABOVE the bottom bar (nav + actions stay usable):
  // publish its height for the sheet CSS
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--phone-bar-h", `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--phone-bar-h");
    };
  }, []);
  // a prompt typed on Home runs in the Jimoo panel: show it, not a hidden sheet
  const pendingPrompt = useLibrary((s) => s.pendingPrompt);
  useEffect(() => {
    if (!pendingPrompt) return;
    setDockTab("jimoo");
    setDockSnap("full");
    setSheet("dock");
    setToolsOpen(false);
  }, [pendingPrompt, setDockTab]);

  const openDock = (tab: DockTab, snap: "half" | "full" = tab === "jimoo" ? "full" : "half") => {
    setDockTab(tab);
    setDockSnap(snap);
    setSheet("dock");
    setToolsOpen(false);
  };
  // store-driven tab changes (the rail's Photos slot, Jimoo's "More in
  // Photos") must surface the sheet too
  const prevTab = useRef(dockTab);
  useEffect(() => {
    if (prevTab.current !== dockTab && dockTab === "photos") setSheet("dock");
    prevTab.current = dockTab;
  }, [dockTab]);
  // picking a tool from the strip closes it (one less tap before drawing);
  // panel actions (Stock photos) open their dock sheet instead of setting a tool
  const pickTool = (t: RailTool) => {
    if ("panel" in t) {
      openDock("photos");
      return;
    }
    setTool(t.id);
    setToolsOpen(false);
  };
  const navTap = (k: "tools" | "design" | "color" | "jimoo" | "more") => {
    if (k === "tools") {
      setSheet(null);
      setToolsOpen((v) => !v);
      return;
    }
    if (k === "design") return sheet === "dock" && dockTab === "design" ? setSheet(null) : openDock("design");
    if (k === "jimoo") return sheet === "dock" && dockTab === "jimoo" ? setSheet(null) : openDock("jimoo");
    setToolsOpen(false);
    setSheet((s) => (s === k ? null : k));
  };
  const copySvg = async () => {
    const st = useDoc.getState();
    if (await copyText(objectsToSVG(st.objects, st.page))) flashStatus("SVG copied", 2000);
    else flashStatus("clipboard blocked by browser", 3000);
    setSheet(null);
  };

  const dockActive = (t: DockTab) => sheet === "dock" && dockTab === t;
  return (
    <>
      <div className="vl-phone-bottom" ref={barRef}>
        {toolsOpen && (
          <div className="vl-phone-tools" role="toolbar" aria-label="Tools">
            {ALL_TOOLS.map((t) => {
              const Icon = t.id === "photos" ? PhotosIcon : TOOL_ICONS[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`vl-phone-tool${tool === t.id ? " active" : ""}`}
                  aria-pressed={tool === t.id}
                  onClick={() => pickTool(t)}
                >
                  <Icon size={ICON_SIZE + 2} strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="vl-phone-ctx">
          {items.length > 0 && (
            <div className="vl-phone-acts" role="toolbar" aria-label="Selection actions" onPointerDown={(e) => e.preventDefault() /* keep the text editor focused */}>
              <TouchStrip items={items} />
            </div>
          )}
          <OptionsBar />
        </div>
        <nav className="vl-phone-nav" aria-label="Panels">
          <button type="button" className={toolsOpen ? "active" : ""} aria-pressed={toolsOpen} onClick={() => navTap("tools")}>
            <Shapes size={22} aria-hidden="true" /><span>Tools</span>
          </button>
          <button type="button" className={dockActive("design") ? "active" : ""} aria-pressed={dockActive("design")} onClick={() => navTap("design")}>
            <SlidersHorizontal size={22} aria-hidden="true" /><span>Design</span>
          </button>
          <button type="button" className={sheet === "color" ? "active" : ""} aria-pressed={sheet === "color"} onClick={() => navTap("color")}>
            <Palette size={22} aria-hidden="true" /><span>Colour</span>
          </button>
          <button type="button" className={dockActive("jimoo") ? "active" : ""} aria-pressed={dockActive("jimoo")} onClick={() => navTap("jimoo")}>
            <Sparkles size={22} aria-hidden="true" /><span>Jimoo</span>
          </button>
          <button type="button" className={sheet === "more" ? "active" : ""} aria-pressed={sheet === "more"} onClick={() => navTap("more")}>
            <MoreHorizontal size={22} aria-hidden="true" /><span>More</span>
          </button>
        </nav>
      </div>

      {/* the dock stays mounted: Jimoo's running request and chat survive closing the sheet */}
      <Sheet open={sheet === "dock"} keepMounted title={DOCK_TITLES[dockTab]} snap={dockSnap} onClose={() => setSheet(null)} className="vl-sheet-dock">
        <RightDock inSheet />
      </Sheet>
      <Sheet open={sheet === "color"} title="Colour" onClose={() => setSheet(null)} className="vl-sheet-color">
        <ColorBar />
      </Sheet>
      <Sheet open={sheet === "more"} modal title="More" onClose={() => setSheet(null)} className="vl-sheet-more">
        <div className="vl-phone-more" role="menu">
          <button type="button" role="menuitem" onClick={() => openDock("photos")}><Images size={20} aria-hidden="true" />Photos</button>
          <button type="button" role="menuitem" onClick={() => openDock("brand")}><Palette size={20} aria-hidden="true" />Brand kit</button>
          <button type="button" role="menuitem" onClick={() => { setSheet(null); useSettings.getState().openSettings(); }}><Settings size={20} aria-hidden="true" />Settings</button>
          <button type="button" role="menuitem" onClick={() => { toggleRulers(rulersOn); setSheet(null); }}><Ruler size={20} aria-hidden="true" />{rulersOn ? "Hide rulers" : "Show rulers"}</button>
          <button type="button" role="menuitem" onClick={toggleTheme}>
            {theme === "dark" ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button type="button" role="menuitem" onClick={() => void copySvg()}><Code2 size={20} aria-hidden="true" />Copy SVG code</button>
          <button type="button" role="menuitem" onClick={() => { setSheet(null); void backupWithStatus(); }}><Save size={20} aria-hidden="true" />Back up all projects</button>
          <button type="button" role="menuitem" onClick={() => { setSheet(null); void goHomeSafe(); }}><House size={20} aria-hidden="true" />Home (autosaves)</button>
        </div>
      </Sheet>
      {err && <div className="vl-phone-toast" role="status">{err}</div>}
    </>
  );
}
