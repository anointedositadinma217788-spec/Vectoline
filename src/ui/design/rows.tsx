import { useRef, useState, type ReactNode } from "react";
import { useDoc } from "../../store/doc";
import { rangeFill } from "../rangeFill";

/** Commit-on-blur/Enter number row. Empty/Esc cancels (no no-op history). */
export function NumRow(props: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onCommit: (v: number) => void;
}) {
  const [txt, setTxt] = useState<string | null>(null);
  const done = (raw: string) => {
    setTxt(null);
    if (raw.trim() === "") return;
    const v = Number(raw);
    if (Number.isNaN(v)) return;
    const c = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, v));
    if (c !== props.value) {
      const st = useDoc.getState();
      if (!st.gestureActive) st.checkpoint();
      props.onCommit(c);
    }
  };
  return (
    <label className="ds-row">
      <span className="ds-label">{props.label}</span>
      <input
        className="ds-num"
        type="number"
        step={props.step ?? 1}
        value={txt ?? String(props.value)}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={(e) => done(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setTxt(null);
        }}
      />
    </label>
  );
}

/** Slider + number pair. Exactly one history step per slider gesture. */
export function SliderRow(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (v: number) => void;
  onLive?: (v: number) => void;
}) {
  const armed = useRef(true);
  const [numTxt, setNumTxt] = useState<string | null>(null);
  const numCancel = useRef(false);
  const fireOnce = () => {
    if (armed.current) {
      armed.current = false;
      const st = useDoc.getState();
      if (!st.gestureActive) st.checkpoint();
    }
  };
  const reset = () => {
    armed.current = true;
  };
  const apply = (v: number) => {
    const c = Math.min(props.max, Math.max(props.min, v));
    if (props.onLive) props.onLive(c);
    else props.onCommit(c);
  };
  return (
    <div className="ds-row">
      <span className="ds-label">{props.label}</span>
      <input
        className="ds-slider"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        style={rangeFill(props.value, props.min, props.max)}
        onPointerDown={() => {
          armed.current = true;
        }}
        onFocus={() => {
          armed.current = true;
        }}
        onChange={(e) => {
          fireOnce();
          apply(Number(e.target.value));
        }}
        onPointerUp={reset}
        onBlur={() => {
          reset();
          const st = useDoc.getState();
          void st;
        }}
        aria-label={props.label}
      />
      <input
        className="ds-num ds-num-sm"
        type="number"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        // commit on Enter/blur (like NumRow): committing per keystroke turned
        // "24" into 4 then 44 (clamped partial values) with two undo steps
        value={numTxt ?? String(props.value)}
        onChange={(e) => setNumTxt(e.target.value)}
        onBlur={(e) => {
          setNumTxt(null);
          // Escape blurs before React re-renders: the value is still the draft
          if (numCancel.current) {
            numCancel.current = false;
            return;
          }
          const raw = e.target.value.trim();
          if (raw === "") return;
          const v = Number(raw);
          if (Number.isNaN(v)) return;
          const c = Math.min(props.max, Math.max(props.min, v));
          if (c === props.value) return;
          const st = useDoc.getState();
          if (!st.gestureActive) st.checkpoint();
          props.onCommit(c);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setNumTxt(null);
            numCancel.current = true;
            (e.target as HTMLInputElement).blur();
          }
        }}
        aria-label={`${props.label} value`}
      />
    </div>
  );
}

/** Text row: commits once on blur/Enter. */
export function TextRow(props: {
  label: string;
  value: string;
  rows?: number;
  onCommit: (v: string) => void;
}) {
  const [txt, setTxt] = useState<string | null>(null);
  const done = (raw: string) => {
    setTxt(null);
    if (raw !== props.value) {
      const st = useDoc.getState();
      if (!st.gestureActive) st.checkpoint();
      props.onCommit(raw);
    }
  };
  return (
    <label className="ds-row ds-row-col">
      <span className="ds-label">{props.label}</span>
      {props.rows ? (
        <textarea
          className="ds-text"
          rows={props.rows}
          value={txt ?? props.value}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={(e) => done(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setTxt(null);
          }}
        />
      ) : (
        <input
          className="ds-text"
          value={txt ?? props.value}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={(e) => done(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setTxt(null);
          }}
        />
      )}
    </label>
  );
}

/** Mini number for the pinned transform strip: tiny label over the field. */
export function MiniNum(props: {
  label: string;
  value: number;
  min?: number;
  onCommit: (v: number) => void;
  /** the commit pushes its own history step (setObjectPosition) — don't add a second */
  ownsHistory?: boolean;
}) {
  const [txt, setTxt] = useState<string | null>(null);
  const done = (raw: string) => {
    setTxt(null);
    if (raw.trim() === "") return;
    const v = Number(raw);
    if (Number.isNaN(v)) return;
    const c = Math.max(props.min ?? -Infinity, v);
    if (c !== props.value) {
      const st = useDoc.getState();
      if (!st.gestureActive && !props.ownsHistory) st.checkpoint();
      props.onCommit(c);
    }
  };
  return (
    <label className="ds-mini">
      <span className="ds-mini-label">{props.label}</span>
      <input
        className="ds-mini-num"
        type="number"
        value={txt ?? String(props.value)}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={(e) => done(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setTxt(null);
        }}
        aria-label={props.label}
      />
    </label>
  );
}

/** Segmented options (weight, align). */
export function Segmented<T extends string | number>(props: {
  label: string;
  /** label: text, or an icon (then title doubles as its accessible name) */
  options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div className="ds-row">
      <span className="ds-label">{props.label}</span>
      <div className="ds-seg" role="group" aria-label={props.label}>
        {props.options.map((o) => (
          <button
            key={String(o.value)}
            className={`ds-seg-btn${o.value === props.value ? " active" : ""}`}
            title={o.title}
            aria-label={typeof o.label === "string" ? undefined : o.title}
            aria-pressed={o.value === props.value}
            disabled={o.disabled}
            onClick={() => {
              if (o.value !== props.value) {
                const st = useDoc.getState();
                if (!st.gestureActive) st.checkpoint();
                props.onPick(o.value);
              }
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Switch row (outline, aspect lock). */
export function SwitchRow(props: {
  label: string;
  on: boolean;
  onToggle: () => void;
  hint?: string;
}) {
  return (
    <div className="ds-row">
      <span className="ds-label">{props.label}</span>
      <button
        role="switch"
        aria-checked={props.on}
        title={props.hint}
        className={`ds-switch${props.on ? " on" : ""}`}
        onClick={() => {
          const st = useDoc.getState();
          if (!st.gestureActive) st.checkpoint();
          props.onToggle();
        }}
      >
        <i />
      </button>
    </div>
  );
}

/**
 * One undo step per colour-picker gesture. Native `type="color"` fires
 * onChange continuously while dragging; checkpointing on every tick made one
 * drag cost dozens of Ctrl+Z presses. Re-arms on pointer-down / focus / blur.
 */
export function usePickerCheckpoint() {
  const armed = useRef(true);
  return {
    arm: () => {
      armed.current = true;
    },
    once: () => {
      if (!armed.current) return;
      armed.current = false;
      const st = useDoc.getState();
      if (!st.gestureActive) st.checkpoint();
    },
  };
}
