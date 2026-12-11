// Kit host — the trusted side of a design-program run (Jimoo 3, tasks/plan-2026-11-05-jimoo-3.md §2).
// The program runs inside QuickJS; every kit call crosses here as JSON
// through one bridge function. This file owns the REAL kit objects: the
// sandbox only ever holds numbered handles to them. Everything that comes
// in is untrusted (tagged JSON, see prelude.ts) and decoded with hard caps,
// so a hostile program can waste its own budget but never reach the app.
import {
  Kit, kit, linear, radial, shade, softShadow, photo, archD, scalePath, nextId,
  PALETTES, PAIRS, SCRIPTS, PHOTOS, ICONS,
} from "../../canvas/templates/kit/index";
import type { VecObject } from "../../canvas/types";
import type { ProgramError } from "./types";

/** Per-run limits (the sandbox fills in defaults). */
export interface BridgeLimits {
  /** every bridge crossing counts (kit calls, field reads/writes, k.objs) */
  maxCalls: number;
  /** objects a single kit may hold while the program runs */
  maxObjects: number;
  deadline: number;
}

/** caps on what one crossing may carry */
export const MAX_PAYLOAD = 128 * 1024;
export const MAX_STRING = 32 * 1024;
export const MAX_ARRAY = 4000;
/** |n| above this is never a design value; it also bounds kit loops (wave, barcode, fit) */
export const MAX_NUMBER = 100_000;
const MAX_DEPTH = 32;

/** Free functions a program may call (all pure, all from the real kit). */
const FREE: Record<string, (...a: never[]) => unknown> = {
  linear, radial, shade, softShadow, photo, archD, scalePath,
  uid: nextId,
};
/** Read-only data globals (served lazily, frozen in the sandbox). */
const DATA: Record<string, unknown> = { PALETTES, PAIRS, SCRIPTS, PHOTOS, ICONS };

// Kit surface, read off the class so new kit helpers are exposed without
// touching this file. TS-private members exist at runtime: keep them out.
const PRIVATE = new Set(["constructor", "base", "ox", "oy", "objs"]);
const proto = Object.getOwnPropertyDescriptors(Kit.prototype);
const METHODS = Object.keys(proto).filter((n) => typeof proto[n].value === "function" && !PRIVATE.has(n) && !n.startsWith("_"));
const GETTERS = Object.keys(proto).filter((n) => proto[n].get && !PRIVATE.has(n) && !n.startsWith("_"));
/** methods that never change existing objects (no cache invalidation in the sandbox) */
const PURE = ["top", "left", "below", "above", "right", "measure", "bounds"].filter((n) => METHODS.includes(n));
const METHOD_SET = new Set(METHODS);
/** fields a program may not write on an object handle */
const READ_ONLY = new Set(["__proto__", "constructor", "prototype", "id", "kind"]);

const PAL_KEYS = ["bg", "surface", "ink", "muted", "accent", "accent2", "onAccent"] as const;
const PAIR_KEYS = ["display", "body"] as const;

/** A limit/timeout: once raised, every later crossing fails and the run reports it. */
class Fatal extends Error {
  readonly err: ProgramError;
  constructor(err: ProgramError) {
    super(err.message);
    this.err = err;
  }
}

type Wire = unknown;
type Tagged = { $?: unknown; id?: unknown; v?: unknown };

const isVec = (v: object): v is VecObject =>
  !Array.isArray(v) && typeof (v as { id?: unknown }).id === "string" && typeof (v as { kind?: unknown }).kind === "string";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

export class Bridge {
  calls = 0;
  fatal: ProgramError | null = null;
  private readonly limits: BridgeLimits;
  private readonly objects: object[] = [];
  private readonly objectIds = new Map<object, number>();
  private readonly kits: Kit[] = [];
  private readonly kitIds = new Map<Kit, number>();
  /** which kit call (and program line) first put each object in a kit */
  readonly origins = new WeakMap<object, { call: string; line?: number }>();

  constructor(limits: BridgeLimits) {
    this.limits = limits;
  }

  /** The one function the sandbox can call: op + JSON in, JSON out. Never throws. */
  dispatch(op: string, json: string): string {
    if (this.fatal) return JSON.stringify({ e: this.fatal.message });
    try {
      if (++this.calls > this.limits.maxCalls) {
        throw new Fatal({ kind: "limit", message: `too many kit calls (over ${this.limits.maxCalls}) — build fewer objects or loop less` });
      }
      if (Date.now() > this.limits.deadline) throw new Fatal({ kind: "timeout", message: "program ran out of time" });
      if (json.length > MAX_PAYLOAD) {
        throw new Fatal({ kind: "limit", message: `a kit call carried ${Math.round(json.length / 1024)} KB (max ${MAX_PAYLOAD / 1024} KB)` });
      }
      const v = this.op(op, JSON.parse(json) as Record<string, unknown>);
      this.checkCounts();
      return JSON.stringify({ v });
    } catch (e) {
      if (e instanceof Fatal) {
        this.fatal = e.err;
        return JSON.stringify({ e: e.err.message });
      }
      return JSON.stringify({ e: errText(e) });
    }
  }

  private op(op: string, p: Record<string, unknown>): Wire {
    switch (op) {
      case "init":
        return { fns: ["kit", ...Object.keys(FREE)], data: Object.keys(DATA) };
      case "data": {
        const n = String(p.n);
        if (!Object.hasOwn(DATA, n)) throw new Error(`unknown data "${n}"`);
        return this.enc(DATA[n]);
      }
      case "fn": {
        const name = String(p.f);
        const args = this.args(p.a, name);
        if (name === "kit") return this.enc(this.newKit(args));
        if (!Object.hasOwn(FREE, name)) throw new Error(`${name} is not a kit function`);
        return this.enc((FREE[name] as (...a: unknown[]) => unknown)(...args));
      }
      case "call": {
        const k = this.kitById(p.k);
        const m = String(p.m);
        if (!METHOD_SET.has(m)) throw new Error(`k.${m} is not a kit method`);
        const args = this.args(p.a, `k.${m}`);
        const out = (k[m as keyof Kit] as (...a: unknown[]) => unknown).apply(k, args);
        const line = typeof p.l === "number" && Number.isInteger(p.l) && p.l > 0 && p.l < 100_000 ? p.l : undefined;
        for (const o of k.objs) if (!this.origins.has(o)) this.origins.set(o, { call: `k.${m}`, ...(line ? { line } : {}) });
        return this.enc(out);
      }
      case "get":
        return this.data(this.objectById(p.h));
      case "set":
      case "del": {
        const o = this.objectById(p.h) as Record<string, unknown>;
        const key = String(p.k);
        if (READ_ONLY.has(key) || key.length > 64) throw new Error(`"${key.slice(0, 64)}" can't be changed on a design object`);
        if (op === "del") delete o[key];
        else o[key] = this.dec(p.v, 0, `.${key}`);
        return this.data(o);
      }
      case "len":
        return this.kitById(p.k).objs.length;
      case "at": {
        const objs = this.kitById(p.k).objs;
        const i = Number(p.i);
        return Number.isInteger(i) && i >= 0 && i < objs.length ? this.ref(objs[i]) : { $: "u" };
      }
      case "objs":
        return this.kitById(p.k).objs.map((o) => this.ref(o));
      case "setObjs": {
        const k = this.kitById(p.k);
        const list = this.args(p.a, "k.objs");
        for (const o of list) {
          if (!o || typeof o !== "object" || Array.isArray(o) || o instanceof Kit) throw new Error("k.objs can only hold design objects");
        }
        k.objs.length = 0;
        k.objs.push(...(list as VecObject[]));
        return null;
      }
    }
    throw new Error(`unknown bridge op "${op}"`);
  }

  /** kit(w, h, palette, pair) with readable errors instead of a broken kit */
  private newKit(args: unknown[]): Kit {
    const [w, h, pal, pair] = args;
    if (typeof w !== "number" || typeof h !== "number" || w < 1 || h < 1 || w > 10000 || h > 10000) {
      throw new Error("kit(w, h, …): w and h must be the page size in px");
    }
    if (typeof pal === "string" && !Object.hasOwn(PALETTES, pal)) {
      throw new Error(`unknown palette "${pal}" (use one of: ${Object.keys(PALETTES).join(", ")})`);
    }
    if (pal !== undefined && typeof pal !== "string" && !(pal && typeof pal === "object" && PAL_KEYS.every((key) => typeof (pal as Record<string, unknown>)[key] === "string"))) {
      throw new Error(`a custom palette needs string colours for ${PAL_KEYS.join(", ")}`);
    }
    if (typeof pair === "string" && !Object.hasOwn(PAIRS, pair)) {
      throw new Error(`unknown font pair "${pair}" (use one of: ${Object.keys(PAIRS).join(", ")})`);
    }
    if (pair !== undefined && typeof pair !== "string" && !(pair && typeof pair === "object" && PAIR_KEYS.every((key) => typeof (pair as Record<string, unknown>)[key] === "string"))) {
      throw new Error("a custom font pair needs display and body font names");
    }
    return kit(w, h, pal as never, pair as never);
  }

  private checkCounts(): void {
    let total = 0;
    for (const k of this.kits) {
      if (k.objs.length > this.limits.maxObjects) {
        throw new Fatal({ kind: "limit", message: `too many objects (over ${this.limits.maxObjects} in one kit)` });
      }
      total += k.objs.length;
    }
    if (total > this.limits.maxObjects * 4) {
      throw new Fatal({ kind: "limit", message: `too many objects (over ${this.limits.maxObjects * 4} across all kits)` });
    }
  }

  // ---------- handles ----------

  private idOf(o: object): number {
    let id = this.objectIds.get(o);
    if (id === undefined) {
      id = this.objects.length;
      this.objects.push(o);
      this.objectIds.set(o, id);
    }
    return id;
  }

  private objectById(id: unknown): object {
    const o = typeof id === "number" && Number.isInteger(id) ? this.objects[id] : undefined;
    if (!o) throw new Error("unknown design object (stale handle)");
    return o;
  }

  private kitById(id: unknown): Kit {
    const k = typeof id === "number" && Number.isInteger(id) ? this.kits[id] : undefined;
    if (!k) throw new Error("unknown kit");
    return k;
  }

  /** handle without data: the sandbox fetches fields lazily */
  private ref(o: object): Wire {
    return isVec(o) ? { $: "h", id: this.idOf(o) } : this.enc(o);
  }

  private data(o: object): Wire {
    const out: Record<string, Wire> = {};
    for (const [key, v] of Object.entries(o)) out[key] = this.enc(v, 1);
    return { $: "o", v: out };
  }

  private kitRef(k: Kit): Wire {
    let id = this.kitIds.get(k);
    if (id === undefined) {
      id = this.kits.length;
      this.kits.push(k);
      this.kitIds.set(k, id);
    }
    const props: Record<string, Wire> = {};
    for (const key of Object.keys(k)) if (!PRIVATE.has(key) && !key.startsWith("_")) props[key] = this.enc((k as unknown as Record<string, unknown>)[key], 1);
    for (const key of GETTERS) props[key] = this.enc((k as unknown as Record<string, unknown>)[key], 1);
    return { $: "k", id, p: { $: "o", v: props }, m: METHODS, pure: PURE };
  }

  // ---------- codec (see prelude.ts for the other half) ----------

  /** host value → tagged JSON for the sandbox */
  private enc(v: unknown, depth = 0): Wire {
    if (depth > MAX_DEPTH) return { $: "u" };
    if (v === undefined) return { $: "u" };
    if (v === null || typeof v === "boolean" || typeof v === "string") return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : { $: "n", v: String(v) };
    if (typeof v !== "object") return { $: "u" }; // functions never cross
    if (v instanceof Kit) return this.kitRef(v);
    if (Array.isArray(v)) return v.map((x) => this.enc(x, depth + 1));
    if (isVec(v)) return { $: "h", id: this.idOf(v), d: this.data(v) };
    const out: Record<string, Wire> = {};
    for (const [key, x] of Object.entries(v)) out[key] = this.enc(x, depth + 1);
    return { $: "o", v: out };
  }

  private args(a: unknown, where: string): unknown[] {
    if (!Array.isArray(a)) throw new Error(`bad arguments for ${where}`);
    return a.map((x) => this.dec(x, 0, where));
  }

  /** tagged JSON from the sandbox → host value (untrusted: capped, no prototypes) */
  dec(w: Wire, depth: number, where: string): unknown {
    if (depth > MAX_DEPTH) throw new Error(`value passed to ${where} is nested too deeply`);
    if (w === null || typeof w === "boolean") return w;
    if (typeof w === "string") {
      if (w.length > MAX_STRING) throw new Error(`string passed to ${where} is too long (${w.length} chars, max ${MAX_STRING})`);
      return w;
    }
    if (typeof w === "number") {
      if (!Number.isFinite(w) || Math.abs(w) > MAX_NUMBER) throw new Error(`number ${w} passed to ${where} is out of range (±${MAX_NUMBER})`);
      return w;
    }
    if (Array.isArray(w)) {
      if (w.length > MAX_ARRAY) throw new Error(`array passed to ${where} is too long (max ${MAX_ARRAY})`);
      return w.map((x) => this.dec(x, depth + 1, where));
    }
    if (typeof w !== "object") throw new Error(`bad value passed to ${where}`);
    const t = w as Tagged;
    switch (t.$) {
      case "u":
        return undefined;
      case "n":
        throw new Error(`${String(t.v)} passed to ${where} (numbers must be finite)`);
      case "h":
        return this.objectById(t.id);
      case "k":
        return this.kitById(t.id);
      case "f":
        throw new Error(`functions can't be passed to ${where}`);
      case "o": {
        const src = t.v;
        if (!src || typeof src !== "object" || Array.isArray(src)) break;
        const out: Record<string, unknown> = {};
        for (const key of Object.keys(src)) {
          if (key === "__proto__") continue; // JSON.parse makes it an own key; never let it become a prototype
          out[key] = this.dec((src as Record<string, Wire>)[key], depth + 1, where);
        }
        return out;
      }
    }
    throw new Error(`bad value passed to ${where}`);
  }

  /** The program's return value → the real objects (handles) or plain objects. */
  result(json: string): { ok: true; objects: object[] } | { ok: false; message: string } {
    let w: unknown;
    try {
      w = JSON.parse(json);
    } catch {
      return { ok: false, message: "build() returned something that isn't a list of objects" };
    }
    if (!Array.isArray(w)) return { ok: false, message: "build() must return the object list (return k.build())" };
    const out: object[] = [];
    for (let i = 0; i < w.length; i++) {
      let v: unknown;
      try {
        v = this.dec(w[i], 0, "the result");
      } catch (e) {
        return { ok: false, message: `item ${i} of the result: ${errText(e)}` };
      }
      if (!v || typeof v !== "object" || Array.isArray(v) || v instanceof Kit) {
        return { ok: false, message: `item ${i} of the result is not a design object` };
      }
      out.push(v);
    }
    return { ok: true, objects: out };
  }
}
