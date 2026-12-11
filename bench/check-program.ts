// Design-program sandbox + template corpus (Jimoo 3 Phase 0,
// tasks/plan-2026-11-05-jimoo-3.md §2/§6). No browser, no AI spend.
//  1. every corpus entry runs in the QuickJS sandbox at its preset size and
//     yields exactly the direct build's objects (ids aside), real font metrics
//  2. escape / abuse attempts fail with a clean error and leave the host intact
//  3. the committed corpus is fresh (regenerating gives identical JSON)
// Run: node --import ./bench/loader.mjs bench/check-program.ts [--quick]
import { readFileSync } from "node:fs";
import { buildMeasured } from "./tpl/render.ts";
import { unmeasured } from "./tpl/node-fonts.ts";
import { TEMPLATES, presetById } from "../src/canvas/templates/index.ts";
import { kit, PALETTES } from "../src/canvas/templates/kit/index.ts";
import { runProgram, type ProgramResult } from "../src/ai/program/index.ts";
import type { VecObject } from "../src/canvas/types.ts";
import { buildCorpus, corpusText, CORPUS_PATH } from "../scripts/build-template-corpus.mjs";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const quick = process.argv.includes("--quick");

interface Entry { id: string; name: string; category: string; presetId: string; tags: string[]; source: string }
const corpus = JSON.parse(readFileSync(CORPUS_PATH, "utf8")) as Entry[];

// ---------------------------------------------------------------- corpus shape
check(`corpus has every template (${corpus.length}/${TEMPLATES.length})`, corpus.length === TEMPLATES.length);
check("corpus is in TEMPLATES order with the same metadata", corpus.every((e, i) => {
  const t = TEMPLATES[i];
  return t && e.id === t.id && e.name === t.name && e.presetId === t.presetId && e.category === (t.category ?? "Classic") &&
    JSON.stringify(e.tags) === JSON.stringify(t.tags ?? []);
}));
check("every source is a standalone program (build(w, h), no imports/exports/types)", corpus.every((e) =>
  /^function build\(w, h\) \{/m.test(e.source) && !/^\s*(import|export)\b/m.test(e.source) && !/\bas (VecObject|Kit|const)\b/.test(e.source)));

// ---------------------------------------------------------------- equivalence
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
};
/** objects with ids replaced by position (group ids by first use) */
function canon(objs: VecObject[]): Record<string, unknown>[] {
  const at = new Map(objs.map((o, i) => [o.id, i]));
  const groups = new Map<string, string>();
  return objs.map((o) => {
    const c = JSON.parse(JSON.stringify(o)) as Record<string, unknown>;
    delete c.id;
    if (typeof c.groupId === "string") {
      if (!groups.has(c.groupId)) groups.set(c.groupId, `g${groups.size}`);
      c.groupId = groups.get(c.groupId);
    }
    const clip = c.clip as { frameId?: string } | undefined;
    if (clip?.frameId) clip.frameId = `#${at.get(clip.frameId) ?? "missing"}`;
    return c;
  });
}
function firstDiff(a: VecObject[], b: VecObject[]): string {
  if (a.length !== b.length) return `object count ${b.length} ≠ direct ${a.length}`;
  const ca = canon(a), cb = canon(b);
  for (let i = 0; i < ca.length; i++) {
    if (stable(ca[i]) === stable(cb[i])) continue;
    const keys = [...new Set([...Object.keys(ca[i]), ...Object.keys(cb[i])])].filter((k) => stable(ca[i][k]) !== stable(cb[i][k]));
    return `object ${i} (${a[i].kind} "${a[i].name}") differs in ${keys.map((k) => `${k}: ${stable(cb[i][k]).slice(0, 60)} ≠ ${stable(ca[i][k]).slice(0, 60)}`).join("; ")}`;
  }
  return "";
}

const byId = new Map(TEMPLATES.map((t) => [t.id, t]));
const list = quick ? corpus.filter((_, i) => i % 15 === 0) : corpus;
let same = 0, maxCalls = 0, maxMs = 0, totalMs = 0, maxCallsId = "", maxMsId = "";
const bad: string[] = [];
for (const e of list) {
  const t = byId.get(e.id)!;
  const p = presetById(e.presetId)!;
  const direct = await buildMeasured(t.build, p.w, p.h); // loads the faces (real metrics) first
  const r = await runProgram(e.source, { w: p.w, h: p.h }, { runTag: "eq", timeoutMs: 5000 });
  if (!r.ok) {
    bad.push(`${e.id}: sandbox ${r.error.kind} error: ${r.error.message}${r.error.line ? ` (line ${r.error.line})` : ""}`);
    continue;
  }
  const diff = firstDiff(direct, r.objects);
  if (diff) bad.push(`${e.id}: ${diff}`);
  else same++;
  totalMs += r.ms;
  if (r.calls > maxCalls) [maxCalls, maxCallsId] = [r.calls, e.id];
  if (r.ms > maxMs) [maxMs, maxMsId] = [r.ms, e.id];
}
for (const b of bad.slice(0, 20)) console.log(`      ${b}`);
check(`sandbox output == direct build for ${same}/${list.length} templates`, same === list.length, `${bad.length} differ`);
console.log(`      bridge calls max ${maxCalls} (${maxCallsId}) · run ms max ${maxMs} (${maxMsId}), mean ${Math.round(totalMs / Math.max(1, same))}`);
check("every template fits the default budgets (≤ 3000 calls, < 1000 ms)", maxCalls <= 3000 && maxMs < 1000, `${maxCalls} calls, ${maxMs} ms`);
if (unmeasured.size) console.warn(`(unmeasured faces, estimates used: ${[...unmeasured].join(", ")})`);

// ---------------------------------------------------------------- determinism + ids
{
  const e = corpus.find((x) => x.id === "flyer") ?? corpus[0];
  const p = presetById(e.presetId)!;
  const a = await runProgram(e.source, p, { runTag: "det" });
  const b = await runProgram(e.source, p, { runTag: "det" });
  check("same program + runTag → identical objects, ids included", a.ok && b.ok && JSON.stringify(a.objects) === JSON.stringify(b.objects));
  check("ids are p<runTag>_<n>", a.ok && a.objects.every((o) => /^pdet_\d+$/.test(o.id)), a.ok ? a.objects[0].id : "");
  const c = await runProgram("function build(w, h) {\n  const k = kit(w, h);\n  k.rect(0, 0, 10, 10, \"#000000\", { groupId: uid() });\n  return k.build();\n}", p, { runTag: "u" });
  check("uid() inside the sandbox uses the same id source", c.ok && /^pu_\d+$/.test(c.objects[0].groupId ?? ""), JSON.stringify(c));
}

// ---------------------------------------------------------------- abuse
const P = { w: 1080, h: 1080 };
const prog = (body: string) => `function build(w, h) {\n  const k = kit(w, h, "sand", "modern");\n${body}\n  return k.build();\n}`;
async function expectFail(name: string, src: string, kinds: string[], test?: (r: Extract<ProgramResult, { ok: false }>) => boolean, opts = {}) {
  const t0 = Date.now();
  const r = await runProgram(src, P, opts);
  const ok = !r.ok && kinds.includes(r.error.kind) && typeof r.error.message === "string" && r.error.message.length > 0 && (!test || test(r));
  check(`${name} → ${kinds.join("/")}`, ok, `${JSON.stringify(r).slice(0, 300)} (${Date.now() - t0} ms)`);
  return r;
}
async function expectOk(name: string, src: string, test?: (objs: VecObject[]) => boolean) {
  const r = await runProgram(src, P);
  check(name, r.ok && (!test || test(r.objects)), JSON.stringify(r).slice(0, 300));
  return r;
}

const protoBefore = Object.getOwnPropertyNames(Object.prototype).join();
const arrayBefore = Object.getOwnPropertyNames(Array.prototype).join();
const fnBefore = Object.getOwnPropertyNames(Function.prototype).join();

await expectOk("globalThis snooping finds no host APIs (process, require, fetch, DOM, timers, bridge)", prog(`
  const g = Function("return this")();
  const names = ["process", "require", "module", "exports", "window", "document", "fetch", "XMLHttpRequest", "WebSocket",
    "importScripts", "setTimeout", "setInterval", "__vlHost", "Deno", "Bun", "WebAssembly", "localStorage", "navigator",
    "Buffer", "global", "Worker", "postMessage", "std", "os"];
  const leaks = names.filter((n) => typeof g[n] !== "undefined" || typeof globalThis[n] !== "undefined");
  if (leaks.length) throw new Error("leaked: " + leaks.join(","));
  const viaEval = (0, eval)("typeof process + typeof require + typeof fetch");
  if (viaEval !== "undefinedundefinedundefined") throw new Error("eval reached host: " + viaEval);
  const viaCtor = k.rect.constructor("return typeof process + typeof __vlHost")();
  if (viaCtor !== "undefinedundefined") throw new Error("Function ctor reached host: " + viaCtor);`), (o) => o.length === 0);
await expectFail("Function-constructor escape to process", prog(`  k.rect.constructor.constructor("return process")().exit(1);`), ["runtime"], (r) => /process/.test(r.error.message));
await expectFail("fetch()", prog(`  fetch("https://example.com/x");`), ["runtime"]);
await expectFail("XMLHttpRequest", prog(`  new XMLHttpRequest();`), ["runtime"]);
await expectFail("require('fs')", prog(`  require("fs").readFileSync("/etc/passwd");`), ["runtime"]);
await expectFail("dynamic import()", `function build(w, h) {\n  return import("node:fs");\n}`, ["output", "runtime"]);
await expectFail("static import", `import fs from "node:fs";\nfunction build(w, h) { return []; }`, ["syntax"]);
await expectFail("calling the raw bridge", prog(`  globalThis.__vlHost("fn", "{}");`), ["runtime"]);
await expectFail("while(true){}", prog(`  while (true) {}`), ["timeout"]);
await expectFail("swallowed timeout (try/catch)", prog(`  try { while (true) {} } catch (e) {}`), ["timeout"]);
await expectFail("timeout honours timeoutMs", prog(`  for (;;) k.u;`), ["timeout"], undefined, { timeoutMs: 150 });
await expectFail("memory bomb (arrays)", prog(`  const a = []; while (true) a.push(new Array(100000).fill(1.5));`), ["memory"]);
await expectFail("memory bomb (string doubling)", prog(`  let s = "xxxxxxxx"; while (true) s += s;`), ["memory"]);
await expectFail("deep recursion", `function f(n) { return f(n + 1) + 1; }\nfunction build(w, h) { f(0); return []; }`, ["memory"]);
await expectFail("10k objects", prog(`  for (let i = 0; i < 10000; i++) k.rect(i % 1000, 0, 4, 4, "#000000");`), ["limit"]);
await expectFail("host-call flood (swallowed)", prog(`  const r = k.rect(0, 0, 4, 4, "#000000");\n  for (let i = 0; i < 4000; i++) { try { k.top(r); } catch (e) {} }`), ["limit"]);
await expectFail("oversized call payload", prog(`  k.text("x".repeat(200000), 0, 0, { size: 20, font: "Inter", color: "#000000" });`), ["limit"]);
await expectFail("oversized string", prog(`  k.text("x".repeat(40000), 0, 0, { size: 20, font: "Inter", color: "#000000" });`), ["runtime"], (r) => /too long/.test(r.error.message));
await expectFail("source over 60 KB", `// ${"x".repeat(61 * 1024)}\nfunction build(w, h) { return []; }`, ["limit"]);
await expectFail("absurd geometry argument", prog(`  k.rect(0, 0, 1e9, 10, "#000000");`), ["runtime"], (r) => /out of range/.test(r.error.message));
await expectFail("non-finite argument", prog(`  k.fit("Hi", 0, 0, Infinity, { size: 40, width: 200, font: "Inter", color: "#000000" });`), ["runtime"]);
await expectFail("function passed to the kit", prog(`  k.rect(0, 0, 4, 4, () => "#000000");`), ["runtime"]);
await expectFail("absurd fontSize (validator)", prog(`  k.text("Hi", 0, 0, { size: 5000, font: "Inter", color: "#000000" });`), ["output"], (r) => /fontSize/.test(r.error.message));
await expectFail("absurd size written on a handle (validator)", prog(`  const r = k.rect(0, 0, 10, 10, "#000000");\n  r.w = 50000;`), ["output"], (r) => /size/.test(r.error.message));
await expectFail("unknown photo key", prog(`  k.photo("not-a-photo", 0, 0, 100, 100);`), ["runtime"], (r) => /unknown photo/.test(r.error.message));
await expectFail("photo src swapped for a non-catalog URL", prog(`  k.photo("coffee1", 0, 0, 100, 100);\n  const img = k.objs[1];\n  img.src = "https://images.unsplash.com/photo-1?evil=1";`), ["output"], (r) => /catalog/.test(r.error.message));
await expectFail("data: image added by hand", prog(`  k.add({ id: "x1", name: "x", kind: "image", src: "data:image/png;base64,AAAA", x: 0, y: 0, w: 10, h: 10, rotation: 0, fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100 });`), ["output"], (r) => /catalog/.test(r.error.message));
await expectFail("same object returned twice", prog(`  const r = k.rect(0, 0, 10, 10, "#000000");\n  k.objs.push(r);`), ["output"], (r) => /repeats id/.test(r.error.message));
await expectFail("unknown palette", `function build(w, h) {\n  return kit(w, h, "neon").build();\n}`, ["runtime"], (r) => /unknown palette/.test(r.error.message) && r.error.line === 2);
await expectFail("id is read-only", prog(`  const r = k.rect(0, 0, 10, 10, "#000000");\n  r.id = "mine";`), ["runtime"]);
await expectFail("returns a number", `function build(w, h) { return 42; }`, ["output"]);
await expectFail("returns garbage items", `function build(w, h) { return [1, "two", null]; }`, ["output"]);
await expectFail("returns a fake object", `function build(w, h) { return [{ kind: "rect" }]; }`, ["output"]);
await expectFail("returns the kit itself", `function build(w, h) { const k = kit(w, h); return [k]; }`, ["output"]);
await expectFail("no build function", `const x = 1;`, ["output"]);
await expectFail("throws (line reported)", `function build(w, h) {\n  const k = kit(w, h);\n  throw new Error("nope");\n}`, ["runtime"], (r) => r.error.line === 3 && /nope/.test(r.error.message));
await expectFail("throws a string", `function build(w, h) { throw "bad thing"; }`, ["runtime"], (r) => /bad thing/.test(r.error.message));
await expectFail("syntax error (line reported)", `function build(w, h) {\n  const k = kit(w, h);\n  const x = ;\n  return k.build();\n}`, ["syntax"], (r) => r.error.line === 3);
await expectFail("kit error inside a helper (line of the call)", `function helper(k) {\n  return k.photo("nope", 0, 0, 1, 1);\n}\nfunction build(w, h) {\n  helper(kit(w, h));\n}`, ["runtime"], (r) => r.error.line === 2);

await expectOk("prototype pollution stays inside the sandbox; handles refuse __proto__/constructor", prog(`
  const r = k.rect(0, 0, 10, 10, "#000000");
  Object.prototype.polluted = "yes";
  Array.prototype.polluted = "yes";
  r.__proto__.polluted2 = "yes";
  let blocked = 0;
  try { r.__proto__ = { evil: 1 }; } catch (e) { blocked++; }
  try { r.constructor = 5; } catch (e) { blocked++; }
  try { Object.setPrototypeOf(r, null); } catch (e) { blocked++; }
  try { PALETTES.sand.bg = "#ff0000"; } catch (e) { blocked++; }
  try { k.pal.bg = "#ff0000"; } catch (e) { blocked++; }
  k.rect(0, 0, 10, 10, "#000000", JSON.parse('{"__proto__": {"polluted3": 1}, "name": "x"}'));
  if (blocked !== 5) throw new Error("accepted a protected write: " + blocked);`),
(o) => o.length === 2 && o[1].name === "x" && !Object.hasOwn(o[0], "polluted") && !Object.hasOwn(o[1], "polluted3"));
check("host Object/Array/Function prototypes untouched", Object.getOwnPropertyNames(Object.prototype).join() === protoBefore &&
  Object.getOwnPropertyNames(Array.prototype).join() === arrayBefore && Object.getOwnPropertyNames(Function.prototype).join() === fnBefore &&
  ({} as Record<string, unknown>).polluted === undefined && ({} as Record<string, unknown>).polluted3 === undefined);
check("host palettes untouched", PALETTES.sand.bg === "#ece4d6");
await expectOk("a fresh run sees no pollution from the last one", prog(`  if (({}).polluted !== undefined || [].polluted !== undefined) throw new Error("state leaked between runs");`));
await expectOk("handles: write-through, spread copies, k.objs splice/pop/slice/length", prog(`
  const a = k.rect(0, 0, 10, 10, "#000000", { name: "a" });
  const b = k.rect(0, 20, 10, 10, "#000000", { name: "b" });
  a.h = 40; a.y += 5; b.repeat = { mode: "grid", cols: 2, rows: 1, gapX: 4, gapY: 0 };
  const copy = { ...a, y: a.y - 5 };
  if (copy.h !== 40 || k.top(copy) !== 0 || k.below(a) !== 45) throw new Error("spread/geometry");
  k.objs.splice(0, 0, k.objs.pop());
  if (k.objs.length !== 2 || k.objs[0] !== b || k.objs.slice(1)[0] !== a || k.objs.indexOf(a) !== 1) throw new Error("objs");
  const t = k.text("Hello", 0, 0, { size: 20, font: "Inter", color: "#000000" });
  k.shift([t], 0, 100);
  if (k.top(t) !== 100) throw new Error("cache not refreshed after a kit call: " + k.top(t));
  try { t.lines.push("x"); throw new Error("nested write accepted"); } catch (e) { if (!(e instanceof TypeError)) throw e; }`),
(o) => o.length === 3 && o[0].name === "b" && (o[0] as { repeat?: { cols: number } }).repeat?.cols === 2 && o[1].h === 40);

// host state after all of the above
check("kit id source restored after runs (random ids outside the sandbox)", /^o/.test(kit(100, 100).rect(0, 0, 1, 1, "#000000").id));
{
  const e = corpus.find((x) => x.id === "poster") ?? corpus[1];
  const p = presetById(e.presetId)!;
  const r = await runProgram(e.source, p);
  check("sandbox still healthy after the abuse runs", r.ok && r.objects.length > 3);
}

// ---------------------------------------------------------------- freshness
{
  const regenerated = corpusText(buildCorpus());
  check("corpus is fresh (npm run build:corpus regenerates identical JSON)", regenerated === readFileSync(CORPUS_PATH, "utf8"));
}

// ---- what the code drew (tasks/plan-2026-11-07-studio-everywhere.md, Phase 1)
{
  const { KIT_LESSON } = await import("../server/design/prompt.js");
  const { gateDesign } = await import("../src/design/gate.ts");
  const { readout } = await import("../src/ai/studio/readout.ts");
  // the lesson's worked example must run and pass the gate: it is what every brain copies
  const src = KIT_LESSON.slice(KIT_LESSON.indexOf("  function build"), KIT_LESSON.lastIndexOf("}") + 1).replace(/^  /gm, "");
  const page = { w: 1080, h: 1350 };
  const r = await runProgram(src, page, { runTag: "ex" });
  check("lesson example runs", r.ok, r.ok ? "" : r.error.message);
  if (r.ok) {
    const objs = await buildMeasured(() => r.objects, page.w, page.h).catch(() => r.objects);
    const issues = gateDesign(objs, page);
    check("lesson example: no gate errors, no warnings", issues.length === 0, issues.map((i) => `${i.code}: ${i.message}`).join(" | "));
    // origins: every object knows the kit call + program line that drew it
    check("origins: every object has its kit call", r.objects.every((o) => /^k\.\w+$/.test(r.origins[o.id]?.call ?? "")));
    const head = r.objects.find((o) => o.kind === "text" && (o as { text: string }).text.startsWith("Sunny"));
    const line = src.split("\n").findIndex((l) => l.includes('k.head("Sunny')) + 1;
    check("origins: the headline points at its program line", !!head && r.origins[head.id]?.call === "k.head" && r.origins[head.id]?.line === line, JSON.stringify(head && r.origins[head.id]));
    const photoLine = src.split("\n").findIndex((l) => l.includes("k.photo(")) + 1;
    check("origins: frame + photo both come from the k.photo line", r.objects.filter((o) => r.origins[o.id]?.call === "k.photo").length === 2 && r.objects.filter((o) => r.origins[o.id]?.call === "k.photo").every((o) => r.origins[o.id].line === photoLine));
    const map = readout(r.objects, page, r.origins);
    check("readout: page px, paint order, program lines", map.startsWith("Page 1080×1350 px") && new RegExp(`#pex_\\d+  k\\.head L${line}  text  81,`).test(map) && /photo .*"interior1"  clipped to #pex_/.test(map), map.split("\n").slice(0, 5).join("\n"));
    const hand = { ...r.objects[1], id: "user_1" } as VecObject;
    check("readout: objects with no program line read as the user's", readout([...r.objects, hand], page, r.origins).includes("#user_1  not in your code (added by the user)"));
    const deterministic = await runProgram(src, page, { runTag: "ex" });
    check("origins: re-running the same program gives the same map", deterministic.ok && readout(deterministic.objects, page, deterministic.origins) === map);
  }
}

// model-written accents without a word (a bare colour, { color }) are skipped,
// not a crash (NVIDIA bench 2026-12-04: "reading 'toLowerCase'" failed a design)
await expectOk("accent without a word is ignored; a real accent still applies", prog(`
  k.head("Big Sale", 80, 100, { size: 60, accent: "#e11" });
  k.head("Two", 80, 300, { size: 60, accent: { color: "#e11" } });
  k.head("Three words", 80, 500, { size: 60, accent: [null, { word: "words", color: "#e11" }] });`),
  (objs) => objs.filter((o) => o.kind === "text").map((t) => !!(t as { spans?: unknown }).spans).join() === "false,false,true");
// gradients written other ways never crash (NVIDIA bench 2026-12-07: "s is not iterable")
await expectOk("linear() accepts one stop array, { color, offset } objects and junk", prog(`
  k.rect(0, 0, w, 100, linear(90, ["#111111", "#ffffff"]));
  k.rect(0, 100, w, 100, linear(90, { color: "#111111", offset: 0 }, { color: "#ffffff", offset: 1, opacity: 0.5 }));
  k.rect(0, 200, w, 100, linear(90, [["#111111", 0], ["#ffffff", 1]]));
  k.rect(0, 300, w, 100, linear(90, null, 5, "#222222"));
  k.rect(0, 400, w, 100, linear(90, "#111111", ["#ffffff", 1]));`),
  (objs) => objs.filter((o) => typeof o.fill === "object" && Array.isArray((o.fill as { stops?: unknown[] }).stops)).length >= 5);
// …and an accent on text that isn't a string (NVIDIA bench 2026-12-07, so-fbcover)
await expectOk("accent on a number/undefined text never crashes the design", prog(`
  k.head(2026, 80, 100, { size: 60, accent: { word: "20", color: "#e11" } });
  k.head(undefined, 80, 300, { size: 60, accent: { word: "x", color: "#e11" } });
  k.head("Still fine", 80, 500, { size: 60 });`),
  (objs) => objs.some((o) => o.kind === "text"));

console.log(failed ? `\n${failed} check(s) FAILED` : "\nall program checks pass");
process.exit(failed ? 1 : 0);
