import { m as motion } from "framer-motion";
import { brandText } from "../../ai/provider-settings";
import JimooCore from "./JimooCore";

/** Phase timeline — round dots + progress bar. Error variant carries retry. */
export default function PhaseTimeline({
  phase,
  fallback,
  reason,
  onRetry,
  onSwitchProvider,
  onDismiss,
  pending,
}: {
  /** steps (Jimoo Studio): named stages shown instead of "i/n" */
  phase: { i: number; n: number; label: string; title?: string; steps?: string[] } | null;
  fallback?: { reason: string; errorKind?: string } | null;
  reason?: string;
  onRetry?: () => void;
  onSwitchProvider?: () => void;
  onDismiss?: () => void;
  pending?: boolean;
}) {
  if (!phase && !fallback) return null;
  if (fallback && !phase) {
    return (
      <motion.div
        className="jm-timeline error"
        role="alert"
        initial={{ y: 6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
      >
        <JimooCore state="fallback" size={18} />
        <span className="jm-timeline-txt">
          {fallback.errorKind === "quota" || fallback.errorKind === "auth"
            ? `Free limit reached (${brandText(fallback.reason)}). Nothing was changed.`
            : `AI unavailable (${brandText(fallback.reason)}) — an offline design was used.`}
        </span>
        <span className="jm-timeline-acts">
          <button className="jm-btn primary" onClick={onRetry} disabled={pending}>
            Retry
          </button>
          {(fallback.errorKind === "quota" || fallback.errorKind === "auth") && onSwitchProvider && <button className="jm-btn" onClick={onSwitchProvider} disabled={pending}>Try another model</button>}
          <button className="jm-btn" onClick={onDismiss} disabled={pending}>
            Keep
          </button>
        </span>
      </motion.div>
    );
  }
  const p = phase!;
  const pct = Math.max(4, Math.min(100, Math.round((p.i / Math.max(1, p.n)) * 100)));
  return (
    <motion.div
      className="jm-timeline"
      aria-live="polite"
      initial={{ y: 6, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      key={`${p.i}-${p.label}`}
    >
      <JimooCore state={fallback ? "fallback" : "thinking"} size={18} />
      <span className="jm-timeline-body">
        <span className="jm-timeline-txt">
          {p.title ? `${p.title} · ` : ""}
          {p.label}{p.steps ? "" : ` · ${p.i}/${p.n}`}
          {reason ? ` · ${brandText(reason)}` : ""}
        </span>
        {p.steps && (
          <span className="jm-steps" aria-hidden="true">
            {p.steps.map((s, i) => (
              <span key={s} className={`jm-step${i + 1 < p.i ? " done" : i + 1 === p.i ? " on" : ""}`}>{s}</span>
            ))}
          </span>
        )}
        <span className="jm-timeline-bar" aria-hidden="true">
          <motion.i animate={{ width: `${pct}%` }} transition={{ duration: 0.3 }} />
        </span>
        <span className="jm-timeline-dots" aria-hidden="true">
          {Array.from({ length: Math.min(p.n, 6) }).map((_, i) => (
            <b key={i} className={i < p.i ? "on" : undefined} />
          ))}
        </span>
      </span>
    </motion.div>
  );
}
