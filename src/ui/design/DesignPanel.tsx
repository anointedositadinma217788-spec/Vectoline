import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Box,
  Circle,
  Heading,
  Pilcrow,
  Square,
  Eye,
  EyeOff,
  Layers,
  Link,
  Lock,
  LockOpen,
  MousePointerClick,
  Move,
  Paintbrush,
  Shapes,
  Spline,
  Type,
  Unlink,
  Pencil,
  type LucideIcon,
} from "lucide-react";
import { MiniNum, NumRow, Segmented, SliderRow, SwitchRow, TextRow } from "./rows";
import ArrangeGroup from "./ArrangeGroup";
import GuidesGroup from "./GuidesGroup";
import PageGroup from "./PageGroup";
import ChartInsert from "./ChartInsert";
import ShadowGroup from "./ShadowGroup";
import ImageGroup from "./ImageGroup";
import RepeatGroup from "./RepeatGroup";
import TextPathGroup from "./TextPathGroup";
import FillGroup from "./FillGroup";
import StrokeGroup from "./StrokeGroup";
import { cleanTracking, transformObject, type TextAlign, type VecObject } from "../../canvas/types";
import { alignedBoxX, fontWeights, nearestWeight, remapSpansAfterEdit, scaleSpans, syncTextBox } from "../../canvas/text";
import FontPicker from "../FontPicker";
import { useDoc } from "../../store/doc";
import { text as makeText, rect as makeRect, ellipse as makeEllipse } from "../../canvas/templates/helpers";
import { useCommitCounter } from "../PerfMeter";
import { useLiveOffset } from "../../canvas/gesture";
import PrismSelect from "../PrismSelect";

const KIND_ICON: Record<string, LucideIcon> = {
  rect: Box,
  ellipse: Box,
  line: Spline,
  text: Type,
  path: Spline,
  polygon: Shapes,
  star: Shapes,
  image: Box,
};

const TAB_KEY = "gimoo.design.tab.v1";
type TabId = "paint" | "text" | "arrange" | "layers";
function readTab(fallback: TabId): TabId {
  try {
    const raw = localStorage.getItem(TAB_KEY);
    if (raw === "paint" || raw === "text" || raw === "arrange" || raw === "layers") return raw;
  } catch {
    // ignore
  }
  return fallback;
}

/** Canva-style quick insert: one click drops a sensible, page-sized element
 *  at the page centre and selects it (one undo step via addObject). */
function QuickInsert() {
  const add = (kind: "heading" | "body" | "rect" | "circle") => {
    const st = useDoc.getState();
    const U = Math.min(st.page.w, st.page.h);
    const centre = (o: VecObject) => ({ ...o, x: Math.round(-o.w / 2), y: Math.round(-o.h / 2) }) as VecObject;
    const obj =
      kind === "heading" ? makeText(0, 0, "Add a heading", Math.round(U * 0.08), "#111214", "Heading", { fontWeight: 800, fontFamily: "Inter" })
      : kind === "body" ? makeText(0, 0, "Add a little bit of body text", Math.round(U * 0.032), "#3a3f47", "Body text", { fontWeight: 400, fontFamily: "Inter" })
      : kind === "rect" ? makeRect(0, 0, Math.round(U * 0.34), Math.round(U * 0.22), "#3cc8e8", "Rectangle", { rx: Math.round(U * 0.02) })
      : makeEllipse(0, 0, Math.round(U * 0.26), Math.round(U * 0.26), "#8b6cf6", "Circle");
    st.addObject(centre(obj));
  };
  return (
    <>
      <div className="ds-section-title">Quick add</div>
      <div className="ds-quick">
        <button className="ds-quick-btn" onClick={() => add("heading")} title="Add a heading">
          <Heading size={18} aria-hidden="true" />
          Heading
          <small>Big bold title</small>
        </button>
        <button className="ds-quick-btn" onClick={() => add("body")} title="Add body text">
          <Pilcrow size={18} aria-hidden="true" />
          Body text
          <small>Paragraph copy</small>
        </button>
        <button className="ds-quick-btn" onClick={() => add("rect")} title="Add a rectangle">
          <Square size={18} aria-hidden="true" />
          Rectangle
          <small>Rounded shape</small>
        </button>
        <button className="ds-quick-btn" onClick={() => add("circle")} title="Add a circle">
          <Circle size={18} aria-hidden="true" />
          Circle
          <small>Perfect circle</small>
        </button>
      </div>
    </>
  );
}

const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin", 200: "Extra light", 300: "Light", 400: "Regular", 500: "Medium",
  600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black",
};

function TextBasic({ o }: { o: Extract<VecObject, { kind: "text" }> }) {
  const updateObject = useDoc((s) => s.updateObject);
  const patch = (p: Partial<VecObject>) => updateObject(o.id, p);
  const isBold = o.fontWeight >= 700;
  // the size slider scales styled letters with the text, so a big first
  // letter stays big relative to the rest
  const setSize = (v: number) => {
    const fontSize = Math.round(v);
    const spans = scaleSpans(o.spans, fontSize / o.fontSize);
    patch({ fontSize, spans, ...syncTextBox({ ...o, fontSize, spans }) });
  };
  const setTracking = (pct: number) => {
    const letterSpacing = cleanTracking(pct / 100);
    patch({ letterSpacing, ...syncTextBox({ ...o, letterSpacing }) });
  };
  // line alignment inside the box; left is stored as unset (the default).
  // Segmented checkpoints first, so a click is one undo step.
  const pathText = !!o.onPath || Math.abs(o.curve ?? 0) >= 1;
  const setAlign = (a: TextAlign) => {
    const align = a === "left" ? undefined : a;
    const m = syncTextBox({ ...o, align });
    patch({ align, ...m, x: alignedBoxX({ ...o, align }, o.w, m.w) });
  };
  const body = (
    <>
      <TextRow
        label="Content"
        rows={3}
        value={o.text}
        onCommit={(v) => {
          // styled letters keep styling the same characters
          const spans = remapSpansAfterEdit(o.spans, o.text, v);
          const m = syncTextBox({ ...o, text: v, spans });
          patch({ text: v, spans, ...m, x: alignedBoxX(o, o.w, m.w) });
        }}
      />
      <div className="ds-row">
        <span className="ds-label">Font</span>
        <FontPicker
          value={o.fontFamily}
          label="Font family"
          onChange={(f) => {
            useDoc.getState().checkpoint();
            const w = nearestWeight(f, o.fontWeight);
            patch({ fontFamily: f, fontWeight: w, ...syncTextBox({ ...o, fontFamily: f, fontWeight: w }) });
          }}
        />
      </div>
      <SliderRow
        label="Size"
        value={o.fontSize}
        min={4}
        max={400}
        onCommit={setSize}
        onLive={setSize}
      />
      {/* tracking in % of the font size (stored as em); re-measured so the
          box keeps hugging the glyphs */}
      <SliderRow
        label="Spacing"
        value={Math.round((o.letterSpacing ?? 0) * 100)}
        min={-20}
        max={100}
        onCommit={(v) => setTracking(v)}
        onLive={(v) => setTracking(v)}
      />
      {/* the weights this font actually ships (1–9 depending on the font) */}
      <div className="ds-row">
        <span className="ds-label">Weight</span>
        <PrismSelect
          className="ds-text"
          value={nearestWeight(o.fontFamily, o.fontWeight)}
          aria-label="Font weight"
          onChange={(e) => {
            useDoc.getState().checkpoint();
            const w = nearestWeight(o.fontFamily, Number(e.target.value));
            patch({ fontWeight: w, ...syncTextBox({ ...o, fontWeight: w }) });
          }}
        >
          {fontWeights(o.fontFamily).map((w) => (
            <option key={w} value={w}>{WEIGHT_NAMES[w] ? `${WEIGHT_NAMES[w]} · ${w}` : w}</option>
          ))}
        </PrismSelect>
      </div>
      {!pathText && (
        <Segmented<TextAlign>
          label="Align"
          value={o.align ?? "left"}
          onPick={setAlign}
          options={[
            { value: "left", label: <AlignLeft size={15} aria-hidden="true" />, title: "Align left" },
            { value: "center", label: <AlignCenter size={15} aria-hidden="true" />, title: "Align center" },
            { value: "right", label: <AlignRight size={15} aria-hidden="true" />, title: "Align right" },
          ]}
        />
      )}
      <p className="ds-note">
        To style single letters, double-click the text and select them. A bar appears for their color, size and font.
      </p>
      <div className="ds-row">
        <span className="ds-label">Style</span>
        <button
          className={`ds-chip-btn${isBold ? " active" : ""}`}
          style={{ fontWeight: 700 }}
          aria-pressed={isBold}
          title="Bold (weight 700)"
          onClick={() => {
            useDoc.getState().checkpoint();
            const w = nearestWeight(o.fontFamily, isBold ? 400 : 700);
            patch({ fontWeight: w, ...syncTextBox({ ...o, fontWeight: w }) });
          }}
        >
          B
        </button>
        <button
          className="ds-chip-btn"
          style={{ fontStyle: "italic", opacity: 0.45 }}
          title="Italic needs a fontStyle model field — coming soon"
          disabled
        >
          I
        </button>
      </div>
      <SwitchRow
        label="Outline"
        on={!!o.outlineOn}
        hint={o.outlineOn ? "Turn the text outline off" : "Stroke the glyphs with the outline color"}
        onToggle={() => {
          if (o.outlineOn) patch({ outlineOn: false });
          else {
            const stroke = o.stroke === "none" || o.stroke === "transparent" ? "#00f0ff" : o.stroke;
            patch({ outlineOn: true, stroke, strokeWidth: o.strokeWidth > 0 ? o.strokeWidth : 2 });
          }
        }}
      />
      <TextPathGroup o={o} />
    </>
  );
  return <div className="ds-bare">{body}</div>;
}

function GeometryRows({ o }: { o: VecObject }) {
  const updateObject = useDoc((s) => s.updateObject);
  const patch = (p: Partial<VecObject>) => updateObject(o.id, p);
  if (o.kind === "rect")
    return (
      <SliderRow label="Radius" value={o.rx} min={0} max={500} onCommit={(v) => patch({ rx: Math.round(v) })} onLive={(v) => patch({ rx: Math.round(v) })} />
    );
  if (o.kind === "polygon")
    return (
      <NumRow label="Sides" value={o.sides} min={3} max={24} onCommit={(v) => patch({ sides: Math.round(v) })} />
    );
  if (o.kind === "star")
    return (
      <NumRow label="Points" value={o.points} min={3} max={24} onCommit={(v) => patch({ points: Math.round(v) })} />
    );
  return null;
}

type LayerRow = { id: string; kind: VecObject["kind"]; name: string; hidden: boolean; locked: boolean };
const SEP = "\u0001";

function LayersBasic() {
  // the row model only (id/kind/flags/name): moving or resizing — every drag
  // frame — doesn't change it, so the list doesn't re-render up to 2000 rows
  const rowKeys = useDoc(useShallow((s) => s.objects.map((o) => `${o.id}${SEP}${o.kind}${SEP}${o.hidden ? 1 : 0}${o.locked ? 1 : 0}${SEP}${o.name}`)));
  const objects = useMemo<LayerRow[]>(() => rowKeys.map((k) => {
    const [id, kind, flags, ...name] = k.split(SEP);
    return { id, kind: kind as VecObject["kind"], hidden: flags[0] === "1", locked: flags[1] === "1", name: name.join(SEP) };
  }), [rowKeys]);
  const selection = useDoc((s) => s.selection);
  const selectedIds = useMemo(() => new Set(selection), [selection]);
  const setSelection = useDoc((s) => s.setSelection);
  const updateObject = useDoc((s) => s.updateObject);
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const shown = q
    ? [...objects].reverse().filter((o) => o.name.toLowerCase().includes(q) || o.kind.includes(q))
    : [...objects].reverse();
  const toggleFlag = (id: string, key: "hidden" | "locked") => {
    const st = useDoc.getState();
    const target = st.objects.find((x) => x.id === id);
    if (!target) return;
    if (!st.gestureActive) st.checkpoint();
    updateObject(id, { [key]: !target[key] } as Partial<VecObject>);
  };
  const body = (
    <>
      {objects.length > 4 && (
        <input
          className="ds-text"
          value={filter}
          maxLength={40}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter layers…"
          aria-label="Filter layers"
        />
      )}
      <div className="ds-layer-list" role="listbox" aria-label="Layers">
        {shown.length === 0 ? (
          <div className="ds-note">No layers match “{filter.trim()}”.</div>
        ) : (
          shown.map((o) => {
            const Icon = KIND_ICON[o.kind] ?? Box;
            const selected = selectedIds.has(o.id);
            return (
              <div
                key={o.id}
                role="option"
                aria-selected={selected}
                tabIndex={0}
                className="ds-layer-row"
                style={{ opacity: o.hidden ? 0.5 : 1 }}
                onClick={(e) => {
                  if (e.shiftKey) useDoc.getState().toggleSelect(o.id);
                  else setSelection([o.id]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (e.shiftKey) useDoc.getState().toggleSelect(o.id);
                    else setSelection([o.id]);
                  }
                }}
              >
                <span className="ds-layer-kind">
                  <Icon size={13} aria-hidden="true" />
                </span>
                <span className="ds-layer-name">{o.name}</span>
                <button
                  className="ds-layer-flag"
                  title={o.hidden ? "Show" : "Hide"}
                  aria-label={o.hidden ? `Show ${o.name}` : `Hide ${o.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFlag(o.id, "hidden");
                  }}
                >
                  {o.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
                <button
                  className={`ds-layer-flag${o.locked ? " off" : ""}`}
                  title={o.locked ? "Unlock" : "Lock"}
                  aria-label={o.locked ? `Unlock ${o.name}` : `Lock ${o.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFlag(o.id, "locked");
                  }}
                >
                  {o.locked ? <Lock size={12} /> : <LockOpen size={12} />}
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );
  return <div className="ds-bare ds-bare-fill">{body}</div>;
}

/** Slim pinned transform strip: X Y W H + rotation + aspect lock. */
function TransformStrip({ o }: { o: VecObject }) {
  const updateObject = useDoc((s) => s.updateObject);
  const live = () => useDoc.getState().objects.find((x) => x.id === o.id);
  // locked objects stay read-only here, like X/Y (setObjectPosition refuses)
  const patch = (p: Partial<VecObject>) => {
    if (live()?.locked) return;
    updateObject(o.id, p);
  };
  // W/H go through the same box mapping as the canvas handles, so path
  // geometry scales and text re-measures (a raw {w} patch moved neither)
  const resize = (w: number, h: number) => {
    const cur = live();
    if (!cur || cur.locked) return;
    const t = transformObject(cur, { x: cur.x, y: cur.y, w: cur.w, h: cur.h }, { x: cur.x, y: cur.y, w, h });
    updateObject(o.id, t.kind === "text" ? { ...t, ...syncTextBox(t) } : t);
  };
  // X/Y go through the store's absolute placement (own undo step + carries
  // nested contents); W/H/Rot stay live patches as before.
  const place = (x: number, y: number) => useDoc.getState().setObjectPosition(o.id, x, y);
  const placeX = (v: number) => {
    const cur = useDoc.getState().objects.find((x) => x.id === o.id);
    place(v, cur?.y ?? o.y);
  };
  const placeY = (v: number) => {
    const cur = useDoc.getState().objects.find((x) => x.id === o.id);
    place(cur?.x ?? o.x, v);
  };
  const [lock, setLock] = useState(false);
  const liveRatio = () => {
    const cur = useDoc.getState().objects.find((x) => x.id === o.id);
    const w = cur?.w ?? o.w;
    const h = cur?.h ?? o.h;
    return h !== 0 ? w / h : 1;
  };
  // a move is drawn by translation until release: show where it is now (15 Hz)
  const [liveDx, liveDy] = useLiveOffset(o.id);
  return (
    <div className="ds-strip" role="group" aria-label="Transform">
      <MiniNum label="X" value={Math.round(o.x + liveDx)} onCommit={placeX} ownsHistory />
      <MiniNum label="Y" value={Math.round(o.y + liveDy)} onCommit={placeY} ownsHistory />
      <MiniNum
        label="W"
        value={Math.round(o.w)}
        min={1}
        onCommit={(v) => resize(v, lock ? Math.max(1, Math.round(v / liveRatio())) : live()?.h ?? o.h)}
      />
      <MiniNum
        label="H"
        value={Math.round(o.h)}
        min={1}
        onCommit={(v) => resize(lock ? Math.max(1, Math.round(v * liveRatio())) : live()?.w ?? o.w, v)}
      />
      <MiniNum label="Rot" value={o.rotation} onCommit={(v) => patch({ rotation: v })} />
      <button
        className={`ds-strip-lock${lock ? " active" : ""}`}
        onClick={() => setLock((v) => !v)}
        title={lock ? "Unlock aspect ratio" : "Lock aspect ratio"}
        aria-pressed={lock}
        aria-label="Lock aspect ratio"
      >
        {lock ? <Link size={12} aria-hidden="true" /> : <Unlink size={12} aria-hidden="true" />}
      </button>
    </div>
  );
}

const TABS: { id: TabId; label: string; Icon: LucideIcon }[] = [
  { id: "paint", label: "Paint", Icon: Paintbrush },
  { id: "text", label: "Text", Icon: Type },
  { id: "arrange", label: "Arrange", Icon: Move },
  { id: "layers", label: "Layers", Icon: Layers },
];

/** DESIGN panel v3 — tabbed (Inkscape notebook pattern) + pinned transform strip. */
export default function DesignPanel() {
  // the selected objects only: a move/resize elsewhere never re-renders the panel
  const sel = useDoc(useShallow((s) => s.objects.filter((o) => s.selection.includes(o.id))));
  const objectCount = useDoc((s) => s.objects.length);
  const pageSelected = useDoc((s) => s.pageSelected);
  const updateObject = useDoc((s) => s.updateObject);
  useCommitCounter("Design panel");
  // a locked object is read-only on canvas; the panel must not edit it either
  const lockedOne = sel.length === 1 && !!sel[0].locked;
  const unlockOne = () => {
    const st = useDoc.getState();
    if (!st.gestureActive) st.checkpoint();
    st.updateObject(sel[0].id, { locked: false } as Partial<VecObject>);
  };
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>(() => readTab("paint"));
  const pickTab = (t: TabId) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // ignore
    }
  };

  if (sel.length === 0) {
    return (
      <div className="ds-panel">
        {pageSelected ? (
          <PageGroup />
        ) : (
          <div className="ds-empty">
            <MousePointerClick size={22} aria-hidden="true" />
            <div>
              {objectCount === 0 ? "Nothing on canvas yet" : `${objectCount} object${objectCount === 1 ? "" : "s"} — click one to edit`}
            </div>
            <div className="ds-note">Click the page itself to colour its background · or ask Jimoo to build something.</div>
          </div>
        )}
        <QuickInsert />
        <GuidesGroup />
        {objectCount > 0 && <div className="ds-section-title">Layers</div>}
        <LayersBasic />
      </div>
    );
  }

  const textable = sel.length === 1 && sel[0].kind === "text";
  const active: TabId = tab === "text" && !textable ? "paint" : tab;

  return (
    <div className="ds-panel">
      <div className="ds-summary">
        {sel.length === 1 ? (
          <>
            {(() => {
              const Icon = KIND_ICON[sel[0].kind] ?? Move;
              return <Icon size={14} aria-hidden="true" />;
            })()}
            {nameEdit === sel[0].id ? (
              <input
                autoFocus
                className="ds-text"
                defaultValue={sel[0].name}
                maxLength={80}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== sel[0].name) {
                    useDoc.getState().checkpoint();
                    updateObject(sel[0].id, { name: v });
                  }
                  setNameEdit(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setNameEdit(null);
                }}
                aria-label="Object name"
              />
            ) : (
              <>
                <span
                  className="ds-summary-name"
                  title="Double-click to rename"
                  onDoubleClick={() => setNameEdit(sel[0].id)}
                >
                  {sel[0].name}
                </span>
                <button type="button" className="ds-rename" aria-label="Rename" title="Rename" onClick={() => setNameEdit(sel[0].id)}>
                  <Pencil size={12} aria-hidden="true" />
                </button>
              </>
            )}
            <small>{sel[0].kind}</small>
          </>
        ) : (
          <>
            <AlignCenter size={14} aria-hidden="true" />
            {sel.length} selected
            <small>{Array.from(new Set(sel.map((o) => o.kind))).join(" · ")}</small>
          </>
        )}
      </div>

      {sel.length === 1 && <TransformStrip key={sel[0].id} o={sel[0]} />}

      <div className="ds-tabs" role="tablist" aria-label="Design groups">
        {TABS.map(({ id, label, Icon }) => {
          const disabled = id === "text" && !textable;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={active === id}
              className={`ds-tab${active === id ? " active" : ""}`}
              disabled={disabled}
              title={disabled ? "Select a text object to edit text" : label}
              onClick={() => pickTab(id)}
            >
              <Icon size={13} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="ds-tabbody" role="tabpanel">
        {lockedOne && active !== "arrange" && (
          <div className="ds-note">
            Locked — unlock to edit.{" "}
            <button className="ds-linkbtn" onClick={unlockOne}>Unlock</button>
          </div>
        )}
        {active === "paint" && !lockedOne &&
          (sel.length === 1 && sel[0].kind !== "image" ? (
            <>
              <FillGroup key={`fill-${sel[0].id}`} o={sel[0]} />
              <StrokeGroup key={`stroke-${sel[0].id}`} o={sel[0]} />
              <ShadowGroup key={`shadow-${sel[0].id}`} o={sel[0]} />
            </>
          ) : sel.length === 1 ? (
            <>
              {sel[0].kind === "image" ? (
                <ImageGroup key={`image-${sel[0].id}`} o={sel[0]} />
              ) : (
                <div className="ds-note">Images carry their own pixels — fill editing is disabled.</div>
              )}
              <ShadowGroup key={`shadow-${sel[0].id}`} o={sel[0]} />
            </>
          ) : (
            <div className="ds-note">Paint edits single objects — select one to edit fill + stroke.</div>
          ))}
        {active === "text" && textable && !lockedOne && (
          <TextBasic key={`text-${sel[0].id}`} o={sel[0] as Extract<VecObject, { kind: "text" }>} />
        )}
        {active === "arrange" && (
          <>
            <ArrangeGroup count={sel.length} />
            <GuidesGroup />
            <ChartInsert />
            {sel.length === 1 && (
              <>
                <div className="ds-subhead">Geometry</div>
                {lockedOne ? (
                  <div className="ds-note">
                    Locked — unlock to edit.{" "}
                    <button className="ds-linkbtn" onClick={unlockOne}>Unlock</button>
                  </div>
                ) : (
                  <>
                    <GeometryRows key={`geo-${sel[0].id}`} o={sel[0]} />
                    {!sel[0].guide && <RepeatGroup key={`rep-${sel[0].id}`} o={sel[0]} />}
                  </>
                )}
                {sel[0].kind === "image" && (
                  <div className="ds-note">
                    Natural {sel[0].naturalW}×{sel[0].naturalH}.
                    {sel[0].asset?.provider === "unsplash" && (
                      <>
                        {" "}Photo by{" "}
                        <a href={sel[0].asset.creatorUrl} target="_blank" rel="noopener noreferrer">{sel[0].asset.creator}</a>
                        {" "}on{" "}
                        <a href={sel[0].asset.page} target="_blank" rel="noopener noreferrer">Unsplash</a>.{" "}
                        <button className="ds-linkbtn" onClick={() => useDoc.getState().openPhotos()}>Replace…</button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
        {active === "layers" && <LayersBasic />}
      </div>
    </div>
  );
}
