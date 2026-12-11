import { useEffect, useRef, useState } from "react";
import { m as motion } from "framer-motion";
import { ChevronDown, Plus } from "lucide-react";
import { useDoc } from "../../store/doc";
import { useLibrary } from "../../store/library";
import { presetById } from "../../canvas/templates/presets";
import { guessPreset, titleFromPrompt } from "./thumbs";
import { rise } from "./motion";
import PresetPicker from "./PresetPicker";
import { LiquidPools, useLiquid } from "../brand/liquid";

function flash(msg: string) {
  useDoc.setState({ jimooError: msg });
  setTimeout(() => {
    if (useDoc.getState().jimooError === msg) useDoc.setState({ jimooError: "" });
  }, 3000);
}

/** Open/close a popover: outside press + Escape close it, focus returns. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", down);
    return () => window.removeEventListener("pointerdown", down);
  }, [open]);
  return { open, setOpen, wrap, trigger, close };
}

/** "+": start a blank project at a preset or custom size. */
function StartMenu() {
  const saveCurrent = useLibrary((s) => s.saveCurrent);
  const pop = usePopover();
  const [cw, setCw] = useState("794");
  const [ch, setCh] = useState("1123");

  // loadDoc (not newDoc + setPage): a fresh project must not inherit the
  // previous project's page size or undo history
  const start = (page: { w: number; h: number; name: string; presetId: string }) => {
    useDoc.getState().loadDoc(page, []);
    saveCurrent("Untitled project");
  };
  const fromPreset = (id: string) => {
    const p = presetById(id);
    if (p) start({ w: p.w, h: p.h, name: p.name, presetId: p.id });
  };
  const custom = () => {
    const w = Math.round(Number(cw)), h = Math.round(Number(ch));
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 72 || h < 72 || w > 4800 || h > 4800) {
      flash("canvas size must be 72–4800 px");
      return;
    }
    start({ w, h, name: `${w}×${h}`, presetId: "custom" });
  };

  return (
    <div className="vh-start" ref={pop.wrap}>
      <button
        ref={pop.trigger}
        type="button"
        className="vh-round"
        onClick={() => pop.setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        aria-label="Start from a blank canvas"
        title="Start from a blank canvas"
      >
        <Plus size={18} aria-hidden="true" />
      </button>
      {pop.open && (
        <PresetPicker
          label="Start a blank canvas"
          selected={null}
          onPick={fromPreset}
          onClose={() => pop.close()}
          footer={
            <form
              className="vh-pp-custom"
              onSubmit={(e) => {
                e.preventDefault();
                custom();
              }}
            >
              <span className="vh-pp-custom-lbl">Custom size</span>
              <input value={cw} onChange={(e) => setCw(e.target.value)} aria-label="Width px" inputMode="numeric" />
              <span aria-hidden="true">×</span>
              <input value={ch} onChange={(e) => setCh(e.target.value)} aria-label="Height px" inputMode="numeric" />
              <span className="vh-pp-custom-unit">px</span>
              <button type="submit" className="vl-button vl-button-primary vl-button-sm">Create</button>
            </form>
          }
        />
      )}
    </div>
  );
}

/** "Design type": the page the brief is built on (auto = guessed from it). */
function TypeMenu({ kind, setKind }: { kind: string; setKind: (k: string) => void }) {
  const pop = usePopover();
  const p = kind === "auto" ? null : presetById(kind);
  return (
    <div className="vh-start" ref={pop.wrap}>
      <button
        ref={pop.trigger}
        type="button"
        className={`vh-type${p ? " set" : ""}`}
        onClick={() => pop.setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        title={p ? `${p.name} · ${p.w}×${p.h}px` : "Choose a design type"}
      >
        <span>{p ? p.name : "Design type"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {pop.open && (
        <PresetPicker
          label="Design type"
          auto
          selected={kind}
          onPick={(id) => {
            setKind(id);
            pop.close();
          }}
          onClose={() => pop.close()}
        />
      )}
    </div>
  );
}

/**
 * Home's centrepiece (liquid-glass composer with a Prism Edge): describe a
 * design and Jimoo builds it. Creates a blank project sized for the brief
 * (or the chosen design type), opens the editor, and hands the prompt to the
 * AI panel (sent once, after it mounts — see RightDock).
 */
export default function PromptBox({ seed = null }: { seed?: { text: string; n: number } | null }) {
  const [draft, setDraft] = useState("");
  const [kind, setKind] = useState("auto");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useLiquid<HTMLFormElement>(draft);
  // grow with the text, including seeded text and the reset after sending
  // (mobile Safari has no field-sizing: content)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);
  // a starter tile below the hero fills the brief
  useEffect(() => {
    if (!seed) return;
    setDraft(seed.text);
    inputRef.current?.focus();
  }, [seed]);

  const go = (raw: string) => {
    const text = raw.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    const p = (kind !== "auto" && presetById(kind)) || presetById(guessPreset(text)) || presetById("a4")!;
    useDoc.getState().loadDoc({ w: p.w, h: p.h, name: p.name, presetId: p.id }, []);
    const lib = useLibrary.getState();
    lib.setPendingPrompt(text);
    // also switches to the editor; null + still home = library full
    if (lib.saveCurrent(titleFromPrompt(text)) === null && useLibrary.getState().view === "home") lib.setPendingPrompt(null);
  };

  return (
    <motion.div className="vh-prompt-wrap" variants={rise}>
      <form
        ref={formRef}
        className="vh-prompt vl-liquid-glass"
        onSubmit={(e) => {
          e.preventDefault();
          go(draft);
        }}
      >
        <LiquidPools />
        <textarea
          ref={inputRef}
          value={draft}
          rows={2}
          maxLength={2000}
          placeholder="Describe your imagination…"
          aria-label="Describe a design for Jimoo to build"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && !window.matchMedia?.("(pointer: coarse)").matches) {
              e.preventDefault();
              go(draft);
            }
          }}
        />
        <div className="vh-prompt-row">
          <StartMenu />
          <TypeMenu kind={kind} setKind={setKind} />
          <button type="submit" className="vl-button vl-button-primary vl-prism-edge vh-create" disabled={!draft.trim()} title="Create (Enter)">
            Create
          </button>
        </div>
      </form>
    </motion.div>
  );
}
