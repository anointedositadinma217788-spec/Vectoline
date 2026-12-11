import type { VecObject } from "../../canvas/types";

export type ProgramErrorKind = "syntax" | "runtime" | "timeout" | "memory" | "limit" | "output";

export interface ProgramError {
  kind: ProgramErrorKind;
  message: string;
  /** 1-based line in the program source, when known */
  line?: number;
}

export type ProgramResult =
  | {
      ok: true; objects: VecObject[]; ms: number; /** bridge crossings used */ calls: number;
      /** object id → the kit call (and 1-based program line) that drew it */
      origins: Record<string, ProgramOrigin>;
    }
  | { ok: false; error: ProgramError };

export interface ProgramOrigin { call: string; line?: number }

export interface RunOptions {
  /** wall-clock budget for the whole run, kit work included (default 1000) */
  timeoutMs?: number;
  /** most objects the design may return (default 500) */
  maxObjects?: number;
  /** id prefix tag: objects get ids `p<tag>_<n>` (default: random) */
  runTag?: string;
}

export interface ProgramPage {
  w: number;
  h: number;
}
