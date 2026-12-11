import { useState } from "react";
import { historyAnchor, squashSince } from "../../store/doc";
import { applyAgentActions } from "../../ai/actions";

/** Manual chart insert: paste numbers (CSV) → static grouped vector chart.
 *  Reuses the AI `chart` expander so manual + Jimoo output is identical.
 *  One history step (squashed), one undo restores. */
export default function ChartInsert() {
  const [kind, setKind] = useState<"bar" | "pie" | "line">("bar");
  const [values, setValues] = useState("8, 5, 9, 4");
  const [labels, setLabels] = useState("Q1, Q2, Q3, Q4");
  const [err, setErr] = useState("");

  const insert = () => {
    const data = values.split(/[,;\s]+/).filter(Boolean).map(Number);
    if (data.length < 2 || data.length > 12 || data.some((v) => !Number.isFinite(v) || v < 0) || data.every((v) => v === 0)) {
      setErr("Enter 2–12 non-negative numbers, not all zero.");
      return;
    }
    const labs = labels.split(",").map((l) => l.trim().slice(0, 24)).filter(Boolean).slice(0, 12);
    setErr("");
    const w = 480, h = 300;
    const anchor = historyAnchor();
    applyAgentActions(
      [{ op: "chart", chartType: kind, x: Math.round(-w / 2), y: Math.round(-h / 2), w, h, data, ...(labs.length ? { labels: labs } : {}) }],
      { strict: false }
    );
    squashSince(anchor);
  };

  return (
    <div>
      <div className="ds-subhead">Chart</div>
      <div className="ds-row" role="group" aria-label="Chart type">
        {(["bar", "pie", "line"] as const).map((k) => (
          <button key={k} className={`ds-chip-btn${kind === k ? " active" : ""}`} onClick={() => setKind(k)}>
            {k}
          </button>
        ))}
      </div>
      <label className="ds-row">
        <span className="ds-label">Values</span>
        <input
          className="ds-text"
          value={values}
          onChange={(e) => setValues(e.target.value)}
          placeholder="8, 5, 9, 4"
          aria-label="Chart values (comma separated)"
        />
      </label>
      <label className="ds-row">
        <span className="ds-label">Labels</span>
        <input
          className="ds-text"
          value={labels}
          onChange={(e) => setLabels(e.target.value)}
          placeholder="Q1, Q2, Q3, Q4 (optional)"
          aria-label="Chart labels (optional)"
        />
      </label>
      <div className="ds-row">
        <button className="ds-chip-btn" onClick={insert}>Insert chart</button>
      </div>
      {err && <div className="ds-note">{err}</div>}
    </div>
  );
}
