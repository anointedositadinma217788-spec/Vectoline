import { useEffect, useRef, useState, type ReactNode } from "react";
import { LiquidPools, useLiquid } from "../brand/liquid";
import { ArrowUp, Mic, Square } from "lucide-react";
import { useViewport } from "../viewport";

/** Composer — ChatGPT/Claude style: a soft rounded box, the message on top,
 *  a toolbar row inside it (mic, extra tools, model picker, round Send/Stop). */
export default function Composer({
  draft,
  setDraft,
  pending,
  streaming,
  onSend,
  onStop,
  tools,
  model,
}: {
  draft: string;
  setDraft: (v: string) => void;
  pending: boolean;
  streaming: string;
  onSend: (text: string) => void;
  onStop: () => void;
  /** left of the toolbar, after the mic (e.g. Review & improve) */
  tools?: ReactNode;
  /** right of the toolbar, before Send (the model picker) */
  model?: ReactNode;
}) {
  const [listening, setListening] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // touch keyboards have no Shift+Enter: Return adds a line there and the
  // Send button sends; with a hardware keyboard Enter sends as before
  const coarse = useViewport().coarse;
  // grow with the text up to 5 lines (field-sizing is not in mobile Safari)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);
  const canSend = draft.trim().length > 0 && !pending;
  // sending hands focus back to the canvas: while the caret blinks here,
  // every canvas shortcut (Del, arrows, PageUp/Dn) lands in this box.
  // the input is blurred on send, so its own Esc handler can't fire while a
  // turn runs: a window-level Esc stops it (capture phase, so the canvas's
  // Esc doesn't also clear the selection for the same keypress)
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc belongs to whatever is open on top: a text field being edited,
      // or a menu/popover/dialog (they close on their own bubble-phase Esc,
      // which the stopPropagation below would have swallowed — and the AI
      // turn used to stop instead)
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      // (listboxes are matched by class: the Layers and recent-searches lists
      // are permanent, only the model picker is a popover)
      // (a closed, kept-mounted sheet still carries role="dialog": skip it)
      // (rail flyouts stay mounted as role="menu", hidden by opacity: only an
      // opened one counts; the phone sheet holding this composer doesn't either)
      const open = Array.from(document.querySelectorAll('[role="menu"], [role="dialog"], .jm-model-menu')).some(
        (el) =>
          !el.closest(".vl-sheet-root:not(.open)") &&
          !(el.classList.contains("vl-flyout") && el.getAttribute("data-open") !== "true" && !el.closest(".vl-slot.open")) &&
          !(inputRef.current && el.contains(inputRef.current))
      );
      if (open) return;
      e.stopPropagation();
      onStop();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending, onStop]);

  const send = () => {
    if (!canSend) return;
    onSend(draft);
    inputRef.current?.blur();
  };
  const toggleMic = () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
      setListening(false);
      return;
    }
    const SR =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    if (!SR) {
      setListening(false);
      return;
    }
    try {
      const Rec = SR as new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: { transcript: string }[][] }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      const rec = new Rec();
      recRef.current = rec;
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.onresult = (e) => {
        const t = e.results?.[0]?.[0]?.transcript;
        if (t) setDraft(`${draftRef.current}${draftRef.current ? " " : ""}${t}`.slice(0, 2000));
        setListening(false);
        recRef.current = null;
      };
      rec.onend = () => {
        setListening(false);
        recRef.current = null;
      };
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };
  const liquidRef = useLiquid<HTMLFormElement>(draft);
  return (
    <form
      ref={liquidRef}
      className={`jm-composer vl-liquid-glass${pending ? " busy" : ""}`}
      aria-busy={pending || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onClick={(e) => {
        // a click on the box's padding focuses the message (like a text field)
        if (e.target === e.currentTarget) inputRef.current?.focus();
      }}
    >
      <LiquidPools />
      <textarea
        ref={inputRef}
        rows={1}
        value={draft}
        onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
        placeholder={pending ? (streaming ? "Jimoo is replying…" : "Jimoo is thinking…") : "Ask Jimoo to refine your design…"}
        aria-label="Ask Jimoo"
        disabled={pending}
        maxLength={2000}
        onKeyDown={(e) => {
          // IME: Enter that confirms a candidate (Firefox/Safari report it as
          // Enter with isComposing) must not send a half-composed message
          if (e.key === "Enter" && !coarse && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            send();
          }
          if (e.key === "Escape") {
            if (pending) onStop();
            // idle Esc hands focus back to the canvas (shortcuts work again)
            else inputRef.current?.blur();
          }
        }}
      />
      <div className="jm-composer-bar">
        <button
          type="button"
          className={`jm-ghost${listening ? " live" : ""}`}
          onClick={toggleMic}
          title={listening ? "Listening…" : "Dictate"}
          aria-label="Dictate"
          disabled={pending}
        >
          <Mic size={16} aria-hidden="true" />
        </button>
        {tools}
        <span className="jm-composer-gap" />
        {draft.length > 1800 && <span className="jm-count">{draft.length}/2000</span>}
        {model}
        {pending ? (
          <button type="button" className="jm-send stop" onClick={onStop} aria-label="Stop Jimoo" title="Stop">
            <Square size={12} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="jm-send" disabled={!canSend} aria-label="Send to Jimoo" title="Send">
            <ArrowUp size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );
}