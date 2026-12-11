// Design-program sandbox (Jimoo 3, tasks/plan-2026-11-05-jimoo-3.md §2).
// The model's code runs ONLY inside QuickJS (wasm, sync build, no asyncify):
// no DOM, network, timers, storage or host objects — its one way out is the
// kit bridge (host.ts), and what comes back is validated like any untrusted
// document before it can reach the canvas. Loaded lazily (index.ts).
import {
  newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline,
  type QuickJSContext, type QuickJSHandle, type QuickJSWASMModule,
} from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-wasmfile-release-sync";
import { setKitIdSource } from "../../canvas/templates/kit/index";
import { Bridge } from "./host";
import { PRELUDE } from "./prelude";
import { checkOutput } from "./output";
import type { ProgramError, ProgramPage, ProgramResult, RunOptions } from "./types";

export const MAX_SOURCE = 60 * 1024;
export const MAX_CALLS = 3000;
export const MEMORY_LIMIT = 32 * 1024 * 1024;
// QuickJS counts its own stack; the wasm frames under it live on the host
// (V8) stack, which overflows near 512 KB of QuickJS stack in node/Chrome.
// 256 KB ≈ 1300 nested calls — plenty, with headroom for the kit's own work.
export const STACK_LIMIT = 256 * 1024;
const PROGRAM_FILE = "program.js";

let modP: Promise<QuickJSWASMModule> | null = null;

function loadModule(): Promise<QuickJSWASMModule> {
  if (!modP) {
    modP = newQuickJSWASMModuleFromVariant(variant);
    modP.catch(() => {
      modP = null;
    });
  }
  return modP;
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const clamp = (v: unknown, lo: number, hi: number, fb: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fb;

/** QuickJS error dump → a ProgramError with the program's line, if any. */
function classify(dumped: unknown, phase: "load" | "run", timeoutMs: number): ProgramError {
  const e = (dumped && typeof dumped === "object" ? dumped : { message: String(dumped) }) as {
    name?: unknown; message?: unknown; stack?: unknown; lineNumber?: unknown; fileName?: unknown;
  };
  const name = typeof e.name === "string" ? e.name : "";
  const message = (typeof e.message === "string" ? e.message : String(dumped)).slice(0, 500);
  const stack = typeof e.stack === "string" ? e.stack : "";
  const m = new RegExp(`${PROGRAM_FILE.replace(".", "\\.")}:(\\d+)`).exec(stack);
  let line = m ? Number(m[1]) : undefined;
  if (line === undefined && typeof e.lineNumber === "number" && e.fileName === PROGRAM_FILE) line = e.lineNumber;
  if (name === "InternalError" && /interrupted/i.test(message)) {
    return { kind: "timeout", message: `program ran longer than ${timeoutMs} ms (endless loop?)`, line };
  }
  if (/out of memory/i.test(message)) return { kind: "memory", message: "program ran out of memory", line };
  if (/stack overflow/i.test(message)) return { kind: "memory", message: "stack overflow (recursion too deep)", line };
  if (/string too long|invalid (string|array) length/i.test(message)) return { kind: "memory", message: `${name || "RangeError"}: ${message}`, line };
  if (name === "SyntaxError" && phase === "load") return { kind: "syntax", message: `SyntaxError: ${message}`, line };
  return { kind: "runtime", message: name ? `${name}: ${message}` : message, line };
}

function safeDump(vm: QuickJSContext, h: QuickJSHandle): unknown {
  try {
    return vm.dump(h);
  } catch {
    return { message: "out of memory" };
  } finally {
    h.dispose();
  }
}

export async function runInSandbox(source: string, page: ProgramPage, opts: RunOptions = {}): Promise<ProgramResult> {
  if (typeof source !== "string") return { ok: false, error: { kind: "output", message: "program source must be a string" } };
  if (source.length > MAX_SOURCE) {
    return { ok: false, error: { kind: "limit", message: `program is ${Math.round(source.length / 1024)} KB (max ${MAX_SOURCE / 1024} KB)` } };
  }
  const w = page?.w, h = page?.h;
  if (typeof w !== "number" || typeof h !== "number" || !(w >= 1 && w <= 10000 && h >= 1 && h <= 10000)) {
    return { ok: false, error: { kind: "limit", message: "page size must be 1–10000 px" } };
  }
  let mod: QuickJSWASMModule;
  try {
    mod = await loadModule();
  } catch (e) {
    return { ok: false, error: { kind: "runtime", message: `sandbox failed to load: ${(e as Error)?.message ?? e}` } };
  }
  return runSync(mod, source, w, h, opts);
}

function runSync(mod: QuickJSWASMModule, source: string, w: number, h: number, opts: RunOptions): ProgramResult {
  const t0 = now();
  const timeoutMs = clamp(opts.timeoutMs, 20, 10_000, 1000);
  const maxObjects = clamp(opts.maxObjects, 1, 2000, 500);
  const tag = typeof opts.runTag === "string" && /^[A-Za-z0-9]{0,16}$/.test(opts.runTag)
    ? opts.runTag
    : Math.random().toString(36).slice(2, 6);
  const deadline = Date.now() + timeoutMs;
  const bridge = new Bridge({ maxCalls: MAX_CALLS, maxObjects, deadline });

  const rt = mod.newRuntime();
  rt.setMemoryLimit(MEMORY_LIMIT);
  rt.setMaxStackSize(STACK_LIMIT);
  rt.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
  const vm = rt.newContext();
  const held: QuickJSHandle[] = [];
  const fail = (error: ProgramError): ProgramResult => ({ ok: false, error: bridge.fatal ?? error });

  let n = 0, poisoned = false;
  setKitIdSource(() => `p${tag}_${n++}`);
  try {
    const hostFn = vm.newFunction("__vlHost", (opH, payloadH) =>
      vm.newString(bridge.dispatch(vm.getString(opH), vm.getString(payloadH))),
    );
    vm.setProp(vm.global, "__vlHost", hostFn);
    hostFn.dispose();

    const pre = vm.evalCode(PRELUDE, "vl-prelude.js", { type: "global", strict: true });
    if (pre.error) return fail({ kind: "runtime", message: `sandbox prelude failed: ${JSON.stringify(safeDump(vm, pre.error))}` });
    const api = pre.value;
    held.push(api);
    const run = vm.getProp(api, "run");
    held.push(run);

    // strict, like the template modules the contract comes from: frozen
    // nested fields throw instead of silently ignoring a write
    const ev = vm.evalCode(source, PROGRAM_FILE, { type: "global", strict: true });
    if (ev.error) return fail(classify(safeDump(vm, ev.error), "load", timeoutMs));
    ev.value.dispose();

    const find = vm.evalCode("typeof build === 'function' ? build : undefined", "vl-runner.js", { type: "global" });
    if (find.error) return fail(classify(safeDump(vm, find.error), "run", timeoutMs));
    const build = find.value;
    held.push(build);
    if (vm.typeof(build) !== "function") {
      return fail({ kind: "output", message: "the program must define function build(w, h) that returns k.build()" });
    }

    const wH = vm.newNumber(w), hH = vm.newNumber(h);
    held.push(wH, hH);
    const res = vm.callFunction(run, vm.undefined, build, wH, hH);
    if (res.error) return fail(classify(safeDump(vm, res.error), "run", timeoutMs));
    const json = vm.getString(res.value);
    res.value.dispose();
    if (bridge.fatal) return fail(bridge.fatal);

    const got = bridge.result(json);
    if (!got.ok) return fail({ kind: "output", message: got.message });
    const checked = checkOutput(got.objects, maxObjects);
    if (!checked.ok) return fail(checked.error);
    const origins: Record<string, { call: string; line?: number }> = {};
    for (const o of got.objects) {
      const id = (o as { id?: unknown }).id, at = bridge.origins.get(o);
      if (typeof id === "string" && at) origins[id] = at;
    }
    return { ok: true, objects: checked.objects, ms: Math.round((now() - t0) * 10) / 10, calls: bridge.calls, origins };
  } catch (e) {
    // an exception thrown THROUGH the wasm frames (e.g. a host stack
    // overflow) leaves the QuickJS heap inconsistent: drop this module
    poisoned = true;
    const message = String((e as Error)?.message ?? e);
    if (/call stack/i.test(message)) return fail({ kind: "memory", message: "stack overflow (recursion too deep)" });
    return fail({ kind: "runtime", message: `sandbox error: ${message}` });
  } finally {
    setKitIdSource(null);
    if (poisoned) modP = null;
    else {
      try {
        for (const hd of held) if (hd.alive) hd.dispose();
        vm.dispose();
        rt.dispose();
      } catch {
        // a run that died mid-allocation can leave the wasm heap unusable:
        // start the next run on a fresh module
        modP = null;
      }
    }
  }
}
