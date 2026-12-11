// Jimoo 3 design programs: run model-written kit code in a QuickJS sandbox.
// This module is tiny on purpose — the sandbox (QuickJS wasm ≈ 0.5 MB, the
// bridge, the validator) loads on the first run only.
//
// Program contract = template contract (src/canvas/templates/*.ts):
//   function build(w, h) { const k = kit(w, h, "sand", "modern"); …; return k.build(); }
// plus any local helper functions/consts. Globals: kit, linear, radial, shade,
// softShadow, photo, archD, scalePath, uid, PALETTES, PAIRS, SCRIPTS, PHOTOS,
// ICONS and the JS builtins. No imports, DOM, network or timers.
import type { ProgramPage, ProgramResult, RunOptions } from "./types";

export type { ProgramError, ProgramErrorKind, ProgramOrigin, ProgramPage, ProgramResult, RunOptions } from "./types";

/** Run a design program for a page; resolves with its objects or a clean error. */
export async function runProgram(source: string, page: ProgramPage, opts: RunOptions = {}): Promise<ProgramResult> {
  let mod: typeof import("./sandbox");
  try {
    mod = await import("./sandbox");
  } catch (e) {
    return { ok: false, error: { kind: "runtime", message: `sandbox failed to load: ${(e as Error)?.message ?? e}` } };
  }
  return mod.runInSandbox(source, page, opts);
}
