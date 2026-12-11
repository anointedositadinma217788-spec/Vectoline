// UI state for background removal: per-image job progress (canvas shimmer,
// design panel bar) and the one-time model download consent prompt.
import { create } from "zustand";
import type { BgModel } from "./cutout";

export type BgStage = "prepare" | "download" | "run" | "finish";

export interface BgJob {
  stage: BgStage;
  /** 0–1 within the stage (download bytes; other stages indeterminate) */
  progress: number;
  /** "2 of 5" when several images were sent together */
  index: number;
  count: number;
}

interface BgState {
  jobs: Record<string, BgJob>;
  consent: { model: BgModel; resolve: (ok: boolean) => void } | null;
}

export const useBgRemoval = create<BgState>(() => ({ jobs: {}, consent: null }));

export function setJob(id: string, job: BgJob | null) {
  useBgRemoval.setState((s) => {
    const jobs = { ...s.jobs };
    if (job) jobs[id] = job;
    else delete jobs[id];
    return { jobs };
  });
}

/** Ask once per model before its first download. Resolves false on cancel. */
export function askDownloadConsent(model: BgModel): Promise<boolean> {
  return new Promise((resolve) => {
    useBgRemoval.setState({
      consent: {
        model,
        resolve: (ok) => {
          useBgRemoval.setState({ consent: null });
          resolve(ok);
        },
      },
    });
  });
}
