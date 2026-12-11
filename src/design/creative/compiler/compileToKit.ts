// ============================================================================
// compiler/compileToKit.ts — the engine draws with the REAL kit through a
// recorder; every drawing call is written down as a line of a kit program
// (PDF §09: "the compiler emits trusted kit programs; keep QuickJS"). The
// program is what Jimoo stores and edits later, and the sandbox re-runs it
// before commit, so the canvas always comes from the same contract as Studio.
//
// Numbers are rounded to 0.01 BEFORE the real call, so the host run and the
// program run see identical inputs. Query methods (top/below/measure/…) are
// not emitted: their answers are already inlined as numbers.
// ============================================================================
import { kit, type Kit, type Palette, type FontPair, type PaletteId, type PairId } from "../../../canvas/templates/kit/index";
import type { VecObject } from "../../../canvas/types";

export const COMPILER_VERSION = 1;

const QUERY = new Set(["top", "left", "below", "above", "right", "measure", "bounds"]);
const IDENT = /^[A-Za-z_$][\w$]*$/;

export interface Recording {
  /** draw with this: a Kit that records */
  k: Kit;
  /** the kit program for everything drawn so far */
  program(header?: string): string;
  /** the objects (k.build()) */
  objects(): VecObject[];
}

export function recordKit(w: number, h: number, palette: PaletteId | Palette, pair: PairId | FontPair): Recording {
  const real = kit(w, h, palette as never, pair as never);
  const lines: string[] = [];
  const names = new Map<object, string>();
  let n = 0;

  const round = (v: unknown): unknown => {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
    if (Array.isArray(v)) return names.has(v) ? v : v.map(round);
    if (v && typeof v === "object") {
      if (names.has(v)) return v;
      const o: Record<string, unknown> = {};
      for (const [key, x] of Object.entries(v)) if (x !== undefined) o[key] = round(x);
      return o;
    }
    return v;
  };
  const ser = (v: unknown): string => {
    if (typeof v === "number") return String(v);
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "boolean") return String(v);
    if (v == null) return "undefined";
    if (typeof v === "object" && names.has(v)) return names.get(v)!;
    if (Array.isArray(v)) return `[${v.map(ser).join(", ")}]`;
    return `{ ${Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).map(([key, x]) => `${IDENT.test(key) ? key : JSON.stringify(key)}: ${ser(x)}`).join(", ")} }`;
  };
  const register = (r: unknown, name: string) => {
    if (!r || typeof r !== "object") return;
    names.set(r, name);
    if (Array.isArray(r)) r.forEach((x, i) => x && typeof x === "object" && names.set(x, `${name}[${i}]`));
    else {
      const rr = r as Record<string, unknown>;
      if (rr.box && typeof rr.box === "object") names.set(rr.box, `${name}.box`);
      if (rr.label && typeof rr.label === "object") names.set(rr.label, `${name}.label`);
    }
  };

  const k = new Proxy(real, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function" || typeof prop !== "string" || prop === "constructor") return v;
      return (...args: unknown[]) => {
        const a = args.map(round);
        const r = (v as (...x: unknown[]) => unknown).apply(target, a);
        if (QUERY.has(prop) || prop === "build") return r;
        // trailing undefined args are dropped (defaults apply the same in the program)
        while (a.length && a[a.length - 1] === undefined) a.pop();
        const call = `k.${prop}(${a.map(ser).join(", ")})`;
        if (r && typeof r === "object") {
          const name = `o${++n}`;
          lines.push(`  const ${name} = ${call};`);
          register(r, name);
        } else lines.push(`  ${call};`);
        return r;
      };
    },
  }) as Kit;

  return {
    k,
    program(header = "") {
      const pal = typeof palette === "string" ? JSON.stringify(palette) : ser(palette);
      const pr = typeof pair === "string" ? JSON.stringify(pair) : ser(pair);
      return `${header ? header.split("\n").map((l) => `// ${l}`).join("\n") + "\n" : ""}function build(w, h) {\n  const k = kit(w, h, ${pal}, ${pr});\n${lines.join("\n")}\n  return k.build();\n}\n`;
    },
    objects: () => real.build(),
  };
}
