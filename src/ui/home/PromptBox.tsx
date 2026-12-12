import { useEffect, useRef, useState } from "react";
import { m as motion } from "framer-motion";
import { ChevronDown, Plus } from "lucide-react";
import { useDoc } from "../../store/doc";
import { useLibrary } from "../../store/library";
import { presetById, presetPage } from "../../canvas/templates/presets";
import PageSizePanel, { type ChosenPage } from "../PageSizePanel";
import { guessPreset, sizeFromBrief, titleFromPrompt } from "./thumbs";
import { rise } from "./motion";
import PresetPicker from "./PresetPicker";
import { LiquidPools, useLiquid } from "../brand/liquid";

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

  // loadDoc (not newDoc + setPage): a fresh project must not inherit the
  // previous project's page size or undo history
  const start = (page: ChosenPage) => {
    useDoc.getState().loadDoc(page, []);
    saveCurrent("Untitled project");
  };
  const fromPreset = (id: string) => {
    const p = presetById(id);
    if (p) start(presetPage(p));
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
          footer={<PageSizePanel initial={{ w: 5760, h: 5760, print: { w: 5, h: 5, unit: "ft" } }} applyLabel="Create" onApply={(page) => start(page)} />}
        />
      )}
    </div>
  );
}

/** "Design type": the page the brief is built on (auto = guessed from it). */
function TypeMenu({ kind, setKind, custom, setCustom }: { kind: string; setKind: (k: string) => void; custom: ChosenPage | null; setCustom: (p: ChosenPage) => void }) {
  const pop = usePopover();
  const p = kind === "auto" ? null : kind === "custom" ? custom : presetById(kind);
  return (
    <div className="vh-start" ref={pop.wrap}>
      <button
        ref={pop.trigger}
        type="button"
        className={`vh-type${p ? " set" : ""}`}
        onClick={() => pop.setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        title={p ? `${p.name} · canvas ${p.w}×${p.h}px` : "Choose a design type"}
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
          footer={
            <PageSizePanel
              initial={custom ?? { w: 5760, h: 5760, print: { w: 5, h: 5, unit: "ft" } }}
              applyLabel="Use this size"
              onApply={(page) => { setCustom(page); setKind("custom"); pop.close(); }}
            />
          }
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
  const [custom, setCustom] = useState<ChosenPage | null>(null);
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
    const page = kind === "custom" && custom ? custom
      : (kind === "auto" && sizeFromBrief(text)) || presetPage((kind !== "auto" && presetById(kind)) || presetById(guessPreset(text)) || presetById("a4")!);
    useDoc.getState().loadDoc(page, []);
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
          <TypeMenu kind={kind} setKind={setKind} custom={custom} setCustom={setCustom} />
          <button type="submit" className="vl-button vl-button-primary vl-prism-edge vh-create" disabled={!draft.trim()} title="Create (Enter)">
            Create
          </button>
        </div>
      </form>
    </motion.div>
  );
}
