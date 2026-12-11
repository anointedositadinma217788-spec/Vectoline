// meter.ts — the opt-in performance meter's data (tasks/plan-2026-11-02-feel.md,
// F0.1). Pure statistics + module-level counters; the UI is ui/PerfMeter.tsx.
// Counting costs nothing while the meter is off (`perf.on` is checked first).

/** Value at percentile p (0–100) of a list (nearest-rank). */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i];
}

/** One frame at 60 Hz. A frame over 1.5× this is a visible hitch. */
export const FRAME_MS = 1000 / 60;

export interface FrameSummary {
  frames: number;
  p50: number;
  p95: number;
  /** frames over 1.5 × 16.7 ms */
  long: number;
}

export function summarize(frameTimes: number[]): FrameSummary {
  return {
    frames: frameTimes.length,
    p50: Math.round(percentile(frameTimes, 50) * 10) / 10,
    p95: Math.round(percentile(frameTimes, 95) * 10) / 10,
    long: frameTimes.filter((t) => t > FRAME_MS * 1.5).length,
  };
}

/** Live counters (only touched while the meter is on). */
export const perf = {
  on: false,
  /** React commits per component during the current/last gesture */
  commits: new Map<string, number>(),
};

export function countCommit(name: string) {
  if (!perf.on) return;
  perf.commits.set(name, (perf.commits.get(name) ?? 0) + 1);
}

export function resetCounters() {
  perf.commits.clear();
}
