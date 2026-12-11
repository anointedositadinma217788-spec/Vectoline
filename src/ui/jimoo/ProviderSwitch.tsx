// ProviderSwitch — the model picker under the Jimoo composer.
// A compact pill (current model + status dot) that opens a small menu of
// Orion models. Choice persists in localStorage, is sent per request
// (body.provider) and saved as the server default (POST /api/provider).
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Sparkles, Zap, Brain, Crown, Gem, Cpu } from "lucide-react";
import { fetchProviders, setServerProvider, bustHealthCache, type ProvidersInfo } from "../../ai/client";
import { getStoredProvider, storeProvider, MODELS, type ProviderChoice } from "../../ai/provider-settings";

const ORDER: ProviderChoice[] = ["auto", "claude", "openai", "gemini", "nvidia", "groq"];
const ICONS = { auto: Sparkles, claude: Gem, gemini: Brain, nvidia: Cpu, groq: Zap, openai: Crown } as const;
/** paid tiers only appear when their key is configured */
const PAID = new Set<ProviderChoice>(["claude", "openai"]);

type Status = { tone: "ready" | "wait" | "off"; text: string };

export default function ProviderSwitch({
  disabled,
  onChange,
}: {
  disabled?: boolean;
  onChange?: (p: ProviderChoice) => void;
}) {
  const [choice, setChoice] = useState<ProviderChoice>(() => getStoredProvider());
  const [info, setInfo] = useState<ProvidersInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void fetchProviders().then((p) => {
      if (alive && p) setInfo(p);
    });
    return () => {
      alive = false;
    };
  }, []);

  // refresh statuses each time the menu opens (cooldowns change)
  useEffect(() => {
    if (!open) return;
    void fetchProviders().then((p) => p && setInfo(p));
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const sync = (event: Event) => {
      const provider = (event as CustomEvent<ProviderChoice>).detail;
      if (ORDER.includes(provider)) setChoice(provider);
    };
    window.addEventListener("gimoo:provider-change", sync);
    return () => window.removeEventListener("gimoo:provider-change", sync);
  }, []);

  const pick = (p: ProviderChoice) => {
    setOpen(false);
    if (p === choice) return;
    setChoice(p);
    storeProvider(p);
    window.dispatchEvent(new CustomEvent("gimoo:provider-change", { detail: p }));
    onChange?.(p);
    setSaving(true);
    void setServerProvider(p).then((ok) => {
      setSaving(false);
      if (ok) {
        // the header pill reads /api/health: drop its 15s cache and tell it
        bustHealthCache();
        window.dispatchEvent(new CustomEvent("gimoo:provider-saved", { detail: p }));
        void fetchProviders().then((i) => i && setInfo(i));
      } else bustHealthCache();
    });
  };

  const statusOf = (p: ProviderChoice): Status => {
    if (!info) return { tone: "ready", text: "" };
    if (p === "auto") {
      const any = info.available.gemini || info.available.groq || !!info.available.nvidia || info.available.openai || !!info.available.claude;
      return any ? { tone: "ready", text: "Ready" } : { tone: "off", text: "Offline mode" };
    }
    if (!info.available[p]) return { tone: "off", text: "Not set up" };
    if (p === "claude") {
      // spend cap reached: resting until the Pacific day resets
      const t = info.budgets?.claude?.today;
      if (t && t.budgetUsd && (t.costUsd ?? 0) >= t.budgetUsd) return { tone: "wait", text: "Daily cap reached" };
    }
    const ms = info.cooldownMs?.[p] ?? 0;
    if (ms <= 0) return { tone: "ready", text: "Ready" };
    const min = Math.ceil(ms / 60000);
    return { tone: "wait", text: `Resting · back in ${min >= 60 ? `${Math.ceil(min / 60)}h` : `${min}m`}` };
  };

  const options = ORDER.filter((p) => !PAID.has(p) || !!info?.available[p as "claude" | "openai"]);
  // estimated paid spend today (list prices; the bill is authoritative)
  const claudeToday = info?.budgets?.claude?.today;
  const spendLine = info?.available.claude && claudeToday
    ? `Orion 2.0m Pro today: ${claudeToday.requests} request${claudeToday.requests === 1 ? "" : "s"} · ~$${(claudeToday.costUsd ?? 0).toFixed(2)}${claudeToday.budgetUsd ? ` of $${claudeToday.budgetUsd} cap` : ""} (estimate)`
    : null;
  const current = MODELS[choice];
  const CurrentIcon = ICONS[choice];
  const currentStatus = statusOf(choice);

  return (
    <div className="jm-model" ref={rootRef}>
      <button
        type="button"
        className={`jm-model-btn${open ? " open" : ""}`}
        disabled={disabled || saving}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${current.name} — ${current.blurb}`}
      >
        <span className={`jm-model-dot ${currentStatus.tone}`} aria-hidden="true" />
        <CurrentIcon size={14} aria-hidden="true" />
        <span className="jm-model-name">{current.name}</span>
        <ChevronDown size={14} className="jm-model-chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="jm-model-menu" role="listbox" aria-label="Choose a model">
          <div className="jm-model-head">Model</div>
          {spendLine && <div className="jm-model-head" title="Estimated from measured token usage at list prices">{spendLine}</div>}
          {options.map((p) => {
            const m = MODELS[p];
            const Icon = ICONS[p];
            const st = statusOf(p);
            const selected = p === choice;
            const unusable = p !== "auto" && st.tone === "off";
            return (
              <button
                key={p}
                type="button"
                role="option"
                aria-selected={selected}
                disabled={unusable}
                className={`jm-model-opt${selected ? " selected" : ""}`}
                onClick={() => pick(p)}
              >
                <span className="jm-model-opt-icon"><Icon size={16} aria-hidden="true" /></span>
                <span className="jm-model-opt-text">
                  <span className="jm-model-opt-name">{m.name}</span>
                  <span className="jm-model-opt-blurb">{m.blurb}</span>
                </span>
                <span className="jm-model-opt-side">
                  {selected ? (
                    <Check size={15} className="jm-model-check" aria-hidden="true" />
                  ) : st.text ? (
                    <span className={`jm-model-pill ${st.tone}`}>{st.text}</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
