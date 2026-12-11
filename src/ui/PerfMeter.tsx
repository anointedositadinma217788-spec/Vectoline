// PerfMeter — opt-in corner readout (Settings → Advanced → "Show performance
// meter"): while you drag, resize or rotate it records frame times, pointer →
// frame latency and how often each big component re-rendered, then shows the
// last gesture's numbers. For checking the feel budgets on real devices
// (tasks/plan-2026-11-02-feel.md, F0). Off = no listeners, no counting.
import { useEffect, useLayoutEffect, useState } from "react";
import { useDoc } from "../store/doc";
import { useSettings } from "../settings/store";
import { countCommit, perf, resetCounters, summarize, percentile, type FrameSummary } from "../perf/meter";

/** Count this component's React commits while the meter is on. */
export function useCommitCounter(name: string) {
  useLayoutEffect(() => {
    countCommit(name);
  });
}

interface Report {
  kind: string;
  frames: FrameSummary;
  latencyP95: number;
  commits: [string, number][];
}

export default function PerfMeter() {
  const on = useSettings((s) => s.values["advanced.perfMeter"]);
  const gesture = useDoc((s) => s.gestureActive);
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    perf.on = on;
    return () => {
      perf.on = false;
    };
  }, [on]);

  // record frames + latency for the duration of one gesture
  useEffect(() => {
    if (!on || !gesture) return;
    resetCounters();
    const frames: number[] = [];
    const latency: number[] = [];
    let lastEvent = 0;
    let prev = performance.now();
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      lastEvent = e.timeStamp;
    };
    const tick = (now: number) => {
      frames.push(now - prev);
      prev = now;
      if (lastEvent) {
        latency.push(now - lastEvent);
        lastEvent = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { capture: true, passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove, true);
      if (frames.length > 1) {
        setReport({
          kind: "gesture",
          frames: summarize(frames.slice(1)),
          latencyP95: Math.round(percentile(latency, 95) * 10) / 10,
          commits: [...perf.commits.entries()].sort((a, b) => b[1] - a[1]),
        });
      }
    };
  }, [on, gesture]);

  if (!on) return null;
  return (
    <div className="vl-perf" role="status" aria-live="off">
      <b>Performance</b>
      {report ? (
        <>
          <span>{report.frames.frames} frames · p50 {report.frames.p50} ms · p95 {report.frames.p95} ms</span>
          <span className={report.frames.long ? "bad" : ""}>{report.frames.long} long frames · input→frame p95 {report.latencyP95} ms</span>
          <span className="commits">
            {report.commits.length ? report.commits.map(([k, v]) => `${k} ${v}`).join(" · ") : "no React re-renders"}
          </span>
        </>
      ) : (
        <span>Drag, resize or rotate something to measure.</span>
      )}
    </div>
  );
}
