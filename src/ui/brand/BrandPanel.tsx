// BrandPanel — create/edit brand kits and pick the active one (plan:
// docs/vectorline-feature-upgrades.md, Pick 2 slice 2). The active kit feeds
// Jimoo through the canvas summary and the "brand" palette token; this panel
// is plain local state over src/brand/kit.ts.
import { useState } from "react";
import { Check, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import { useBrand, paletteProblems, activeBrand, MAX_KITS, type BrandKit } from "../../brand/kit";
import { TYPE_PAIRS, pickPalette, type Palette } from "../../layout/tokens";
import { useDoc } from "../../store/doc";
import { readComposition } from "../../layout/compose";
import ColorField from "../ColorField";
import PrismColorInput from "../PrismColor";
import PrismSelect from "../PrismSelect";

const ROLES: { key: keyof Omit<Palette, "mood" | "accent2">; label: string; hint: string }[] = [
  { key: "ground", label: "Background", hint: "page background" },
  { key: "surface", label: "Surface", hint: "cards and panels" },
  { key: "ink", label: "Text", hint: "main text" },
  { key: "muted", label: "Muted", hint: "secondary text" },
  { key: "accent", label: "Accent", hint: "the one loud colour" },
  { key: "accentInk", label: "On accent", hint: "text placed on accent" },
];

const BLANK: Palette = {
  ground: "#f7f4ee", surface: "#ffffff", ink: "#16161a",
  muted: "#5b5b63", accent: "#e4572e", accentInk: "#16161a",
  mood: "the user's brand colours",
};

interface Draft {
  id?: string;
  name: string;
  palette: Palette;
  type: string;
  voice: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

function KitSwatch({ p }: { p: Palette }) {
  return (
    <span className="vl-brand-swatch" aria-hidden="true">
      {[p.ground, p.ink, p.accent].map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

function Editor({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const saveKit = useBrand((s) => s.saveKit);
  const [d, setD] = useState(draft);
  const [error, setError] = useState("");
  const problems = paletteProblems(d.palette);
  const setColor = (key: keyof Omit<Palette, "mood" | "accent2">, value: string) =>
    setD((v) => ({ ...v, palette: { ...v.palette, [key]: value } }));

  const save = (force: boolean) => {
    const r = saveKit(
      {
        ...(d.id ? { id: d.id } : {}),
        name: d.name.trim() || "My brand",
        palette: d.palette,
        type: d.type,
        ...(d.voice.trim() ? { voice: d.voice.trim() } : {}),
      },
      force
    );
    if (r.ok) onClose();
    else setError(r.problems[0] ?? "could not save");
  };

  return (
    <div className="vl-brand-editor">
      <div className="ds-row">
        <span className="ds-label">Name</span>
        <input
          className="ds-text"
          value={d.name}
          maxLength={40}
          placeholder="My brand"
          onChange={(e) => setD((v) => ({ ...v, name: e.target.value }))}
          aria-label="Brand name"
        />
      </div>
      {ROLES.map((r) => (
        <div className="ds-row" key={r.key}>
          <span className="ds-label" title={r.hint}>{r.label}</span>
          <PrismColorInput
            value={HEX.test(d.palette[r.key]) ? d.palette[r.key].toLowerCase() : "#000000"}
            onChange={(e) => setColor(r.key, e.target.value)}
            aria-label={`${r.label} colour`}
          />
          <ColorField
            className="ds-text vl-brand-hex"
            value={d.palette[r.key]}
            placeholder="#hex or name"
            ariaLabel={`${r.label} colour: hex or name`}
            onCommit={(v) => setColor(r.key, v)}
          />
        </div>
      ))}
      <div className="ds-row">
        <span className="ds-label">Type</span>
        <PrismSelect
          className="ds-text"
          value={d.type}
          onChange={(e) => setD((v) => ({ ...v, type: e.target.value }))}
          aria-label="Brand type pairing"
        >
          {Object.entries(TYPE_PAIRS).map(([k, t]) => (
            <option key={k} value={k}>
              {k} — {t.display}
            </option>
          ))}
        </PrismSelect>
      </div>
      <div className="ds-row">
        <span className="ds-label">Voice</span>
        <input
          className="ds-text"
          value={d.voice}
          maxLength={120}
          placeholder="friendly, short sentences (optional)"
          onChange={(e) => setD((v) => ({ ...v, voice: e.target.value }))}
          aria-label="Brand voice"
        />
      </div>
      {/* live contrast report: the same bar the stock palettes pass */}
      {problems.length > 0 && (
        <div className="vl-brand-problems" role="alert">
          {problems.map((p) => (
            <div key={p}>⚠ {p}</div>
          ))}
        </div>
      )}
      {error && <div className="vl-brand-problems" role="alert">⚠ {error}</div>}
      <div className="vl-brand-actions">
        <button className="vl-btn" onClick={onClose}>Cancel</button>
        {problems.length > 0 ? (
          <button className="vl-btn" title="Low-contrast brands make designs harder to read" onClick={() => save(true)}>
            Save anyway
          </button>
        ) : (
          <button className="vl-btn primary" onClick={() => save(false)}>Save brand</button>
        )}
      </div>
    </div>
  );
}

export default function BrandPanel() {
  const kits = useBrand((s) => s.kits);
  const activeId = useBrand((s) => s.activeId);
  const setActive = useBrand((s) => s.setActive);
  const removeKit = useBrand((s) => s.removeKit);
  const [editing, setEditing] = useState<Draft | null>(null);

  // seed a draft from the live composition (its palette + type pairing)
  const fromDesign = (): Draft => {
    const spec = readComposition(useDoc.getState().objects);
    const pal = spec ? pickPalette(spec.palette) : BLANK;
    return {
      name: "",
      palette: { ...pal, mood: "the user's brand colours" },
      type: spec?.type && TYPE_PAIRS[spec.type] ? spec.type : "grotesk",
      voice: "",
    };
  };

  if (editing) return <Editor draft={editing} onClose={() => setEditing(null)} />;

  const active = activeBrand();
  return (
    <div className="vl-brand">
      <div className="vl-menu-group">Brand kits</div>
      <div className="vl-menu-note" style={{ padding: "0 10px 8px" }}>
        {active
          ? `Jimoo designs with “${active.name}” — colours, type and voice.`
          : "No active brand — Jimoo picks palettes per brief. Create a kit to make every design on-brand."}
      </div>

      <div className="vl-brand-list">
        <button
          className={`vl-brand-row${activeId === null ? " active" : ""}`}
          onClick={() => setActive(null)}
          aria-pressed={activeId === null}
        >
          <span className="vl-brand-name">No brand</span>
          {activeId === null && <Check size={14} aria-hidden="true" />}
        </button>
        {kits.map((k: BrandKit) => (
          <div key={k.id} className={`vl-brand-row${activeId === k.id ? " active" : ""}`}>
            <button
              className="vl-brand-pick"
              onClick={() => setActive(k.id)}
              aria-pressed={activeId === k.id}
              title={`Design with ${k.name}`}
            >
              <KitSwatch p={k.palette} />
              <span className="vl-brand-name">{k.name}</span>
              {activeId === k.id && <Check size={14} aria-hidden="true" />}
            </button>
            <button
              className="vl-brand-icon"
              title="Edit brand"
              aria-label={`Edit ${k.name}`}
              onClick={() =>
                setEditing({ id: k.id, name: k.name, palette: { ...k.palette }, type: k.type, voice: k.voice ?? "" })
              }
            >
              <Pencil size={13} aria-hidden="true" />
            </button>
            <button
              className="vl-brand-icon"
              title="Delete brand"
              aria-label={`Delete ${k.name}`}
              onClick={() => removeKit(k.id)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div className="vl-brand-actions">
        <button
          className="vl-btn primary"
          disabled={kits.length >= MAX_KITS}
          onClick={() => setEditing({ name: "", palette: { ...BLANK }, type: "grotesk", voice: "" })}
        >
          <Plus size={13} aria-hidden="true" /> New brand
        </button>
        <button
          className="vl-btn"
          disabled={kits.length >= MAX_KITS}
          title="Start from the current design's palette and type"
          onClick={() => setEditing(fromDesign())}
        >
          <Wand2 size={13} aria-hidden="true" /> From this design
        </button>
      </div>
    </div>
  );
}
