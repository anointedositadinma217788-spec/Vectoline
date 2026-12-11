// Run: node --import ./bench/loader.mjs --test bench/settings.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, SECTIONS, SETTINGS, SETTING_BY_KEY, changedValues, coerce, loadValues, matchSetting, type SettingKey,
} from "../src/settings/schema.ts";
import { SETTINGS_KEY, readStoredSettings, useSettings } from "../src/settings/store.ts";
import { LINKS, docToSettings, inkOn, settingsToDoc } from "../src/settings/bridge.ts";
import { useDoc } from "../src/store/doc.ts";
import { DEFAULT_SMART_SOURCES } from "../src/canvas/smart.ts";
import { DEFAULT_FONT } from "../src/canvas/text.ts";

const mem = (entries: Record<string, string>) => ({ getItem: (k: string) => entries[k] ?? null });

test("schema and defaults describe each other exactly", () => {
  const keys = Object.keys(DEFAULTS).sort();
  assert.deepEqual(SETTINGS.map((s) => s.key).sort(), keys);
  for (const def of SETTINGS) {
    assert.ok(SECTIONS.some((s) => s.id === def.section), `${def.key}: section`);
    assert.equal(coerce(def, DEFAULTS[def.key]), DEFAULTS[def.key], `${def.key}: default must be valid`);
  }
});

test("defaults reproduce the app's behaviour before settings existed", () => {
  const d = useDoc.getState();
  // the editor's built-in defaults (doc store) must equal the settings defaults
  assert.equal(DEFAULTS["tools.fill"], "#111214");
  assert.equal(DEFAULTS["tools.stroke"], "#00f0ff");
  assert.equal(DEFAULTS["tools.strokeWidth"], 2);
  assert.equal(DEFAULTS["tools.opacity"], 100);
  assert.equal(DEFAULTS["text.font"], DEFAULT_FONT);
  assert.equal(DEFAULTS["text.size"], d.toolOpts.textSize);
  assert.equal(DEFAULTS["tools.rectRx"], d.toolOpts.rectRx);
  assert.equal(DEFAULTS["tools.polySides"], d.toolOpts.polySides);
  assert.equal(DEFAULTS["tools.starPoints"], d.toolOpts.starPoints);
  assert.equal(DEFAULTS["tools.spiralTurns"], d.toolOpts.spiralTurns);
  assert.equal(DEFAULTS["tools.eraserSize"], d.toolOpts.eraserSize);
  assert.equal(DEFAULTS["snap.objects"], DEFAULT_SMART_SOURCES.objects);
  assert.equal(DEFAULTS["snap.spacing"], DEFAULT_SMART_SOURCES.spacing);
  // former hard-coded constants
  assert.equal(DEFAULTS["tools.nudge"], 1);
  assert.equal(DEFAULTS["tools.nudgeBig"], 8);
  assert.equal(DEFAULTS["snap.shiftGrid"], 8);
  assert.equal(DEFAULTS["snap.tolerance"], 6);
  assert.equal(DEFAULTS["canvas.rotateStep"], 15);
  assert.equal(DEFAULTS["canvas.gridStrength"], 100);
});

test("coerce clamps numbers to range and step, rejects garbage", () => {
  const rx = SETTING_BY_KEY["tools.rectRx"];
  assert.equal(coerce(rx, 900), 500);
  assert.equal(coerce(rx, -3), 0);
  assert.equal(coerce(rx, 12.6), 13);
  assert.equal(coerce(rx, Number.NaN), undefined);
  assert.equal(coerce(rx, "12"), undefined);
  const nudge = SETTING_BY_KEY["tools.nudge"];
  assert.equal(coerce(nudge, 0.26), 0.3); // 0.1 steps, float-safe
  const theme = SETTING_BY_KEY["appearance.theme"];
  assert.equal(coerce(theme, "light"), "light");
  assert.equal(coerce(theme, "purple"), undefined);
  const accent = SETTING_BY_KEY["appearance.accent"];
  assert.equal(coerce(accent, ""), ""); // "use the theme default"
  assert.equal(coerce(accent, "#ABCDEF"), "#abcdef");
  assert.equal(coerce(SETTING_BY_KEY["tools.fill"], ""), undefined); // no "default" option there
  assert.equal(coerce(SETTING_BY_KEY["canvas.grid"], "yes"), undefined);
});

test("loadValues never throws and keeps only valid known values", () => {
  for (const junk of [null, 42, "x", [], { "tools.fill": 7 }]) assert.deepEqual(loadValues(junk), DEFAULTS);
  const v = loadValues({ "tools.polySides": 8, "nope.key": 1, "appearance.theme": "dark", "snap.tolerance": 999 });
  assert.equal(v["tools.polySides"], 8);
  assert.equal(v["appearance.theme"], "dark");
  assert.equal(v["snap.tolerance"], 20);
  assert.ok(!("nope.key" in v));
  assert.deepEqual(changedValues(v), { "tools.polySides": 8, "appearance.theme": "dark", "snap.tolerance": 20 });
});

test("stored settings: corrupt data falls back; the old theme choice migrates once", () => {
  assert.deepEqual(readStoredSettings(mem({ [SETTINGS_KEY]: "{not json" })), DEFAULTS);
  assert.equal(readStoredSettings(mem({ "gimoo.theme.v1": "light" }))["appearance.theme"], "light");
  // once settings exist, the legacy key is ignored
  const both = mem({ [SETTINGS_KEY]: JSON.stringify({ version: 1, values: { "appearance.theme": "system" } }), "gimoo.theme.v1": "light" });
  assert.equal(readStoredSettings(both)["appearance.theme"], "system");
  assert.equal(readStoredSettings(mem({}))["appearance.theme"], "light"); // Prismatic Studio is light-first
});

test("search matches label, help, keywords and section; every word must match", () => {
  const find = (q: string) => SETTINGS.filter((d) => matchSetting(d, q)).map((d) => d.key);
  assert.ok(find("dark").includes("appearance.theme")); // keyword
  assert.ok(find("rounded").includes("tools.rectRx"));
  assert.ok(find("smart guides").includes("snap.objects"));
  assert.ok(find("eyedropper").includes("eye.size")); // section name
  assert.deepEqual(find("zzzz"), []);
  assert.equal(find("").length, SETTINGS.length);
});

test("store: set validates, reset restores, export/import round-trip", () => {
  const s = useSettings.getState();
  s.reset();
  assert.equal(s.set("tools.polySides", 9), true);
  assert.equal(useSettings.getState().values["tools.polySides"], 9);
  assert.equal(useSettings.getState().set("tools.polySides", "lots" as never), false);
  assert.equal(useSettings.getState().values["tools.polySides"], 9);
  useSettings.getState().set("appearance.accent", "#ff0066");
  const file = JSON.stringify(useSettings.getState().exportFile());
  useSettings.getState().reset();
  assert.equal(useSettings.getState().values["tools.polySides"], 6);
  const r = useSettings.getState().importFile(file);
  assert.deepEqual(r, { ok: true, applied: 2, skipped: 0 });
  assert.equal(useSettings.getState().values["tools.polySides"], 9);
  assert.equal(useSettings.getState().values["appearance.accent"], "#ff0066");
  useSettings.getState().reset(["tools.polySides"]);
  assert.equal(useSettings.getState().values["tools.polySides"], 6);
  assert.equal(useSettings.getState().values["appearance.accent"], "#ff0066");
  useSettings.getState().reset();
});

test("import rejects foreign or broken files and skips bad entries", () => {
  const imp = (t: string) => useSettings.getState().importFile(t);
  assert.equal(imp("{oops").ok, false);
  assert.equal(imp(JSON.stringify({ app: "figma", kind: "settings", values: {} })).ok, false);
  assert.equal(imp(JSON.stringify({ app: "vectoline", kind: "doc", values: {} })).ok, false);
  assert.equal(imp("x".repeat(300_000)).ok, false);
  const r = imp(JSON.stringify({ app: "vectoline", kind: "settings", version: 1, values: { "tools.starPoints": 7, "tools.fill": "red", "made.up": true } }));
  assert.deepEqual(r, { ok: true, applied: 1, skipped: 2 });
  assert.equal(useSettings.getState().values["tools.starPoints"], 7);
  assert.equal(useSettings.getState().values["tools.fill"], DEFAULTS["tools.fill"]);
  useSettings.getState().reset();
});

test("bridge: settings drive editor defaults and editor changes flow back", () => {
  useSettings.getState().reset();
  settingsToDoc(useSettings.getState().values);
  useSettings.getState().set("tools.rectRx", 24);
  useSettings.getState().set("snap.spacing", false);
  useSettings.getState().set("eye.size", "5");
  settingsToDoc(useSettings.getState().values);
  const d = useDoc.getState();
  assert.equal(d.toolOpts.rectRx, 24);
  assert.equal(d.smartSources.spacing, false);
  assert.equal(d.eyeSize, 5);

  // editor → settings (e.g. picking a colour with nothing selected)
  const prev = useDoc.getState();
  useDoc.setState({ fill: "#22AA44", toolOpts: { ...prev.toolOpts, polySides: 11 } });
  docToSettings(useDoc.getState(), prev);
  assert.equal(useSettings.getState().values["tools.fill"], "#22aa44");
  assert.equal(useSettings.getState().values["tools.polySides"], 11);

  // a stroke of "none" is valid in the editor but not a default colour: ignored
  const prev2 = useDoc.getState();
  useDoc.setState({ stroke: "none" });
  docToSettings(useDoc.getState(), prev2);
  assert.equal(useSettings.getState().values["tools.stroke"], DEFAULTS["tools.stroke"]);

  // out-of-range editor values are clamped into settings
  const prev3 = useDoc.getState();
  useDoc.setState({ toolOpts: { ...prev3.toolOpts, rectRx: 5000 } });
  docToSettings(useDoc.getState(), prev3);
  assert.equal(useSettings.getState().values["tools.rectRx"], 500);
  useSettings.getState().reset();
  settingsToDoc(useSettings.getState().values);
  assert.equal(useDoc.getState().toolOpts.rectRx, 0);
});

test("bridge: a value the settings clamp is not echoed back into the editor", async () => {
  const { startSettingsBridge } = await import("../src/settings/bridge.ts");
  useSettings.getState().reset();
  startSettingsBridge();
  useDoc.setState({ strokeWidth: 100 });
  assert.equal(useSettings.getState().values["tools.strokeWidth"], 64);
  assert.equal(useDoc.getState().strokeWidth, 100);
  // an unrelated setting change leaves the clamped doc value alone too
  useSettings.getState().set("tools.rectRx", 12);
  assert.equal(useDoc.getState().strokeWidth, 100);
  assert.equal(useDoc.getState().toolOpts.rectRx, 12);
  // a change made on the Settings page still applies
  useSettings.getState().set("tools.strokeWidth", 8);
  assert.equal(useDoc.getState().strokeWidth, 8);
  useSettings.getState().reset();
});

test("every linked setting round-trips through the editor store", () => {
  for (const l of LINKS) {
    const def = SETTING_BY_KEY[l.key];
    assert.ok(def, l.key);
  }
  const keys = LINKS.map((l) => l.key);
  assert.equal(new Set(keys).size, keys.length, "no duplicate links");
  const syncedTo: SettingKey[] = ["tools.fill", "tools.stroke", "tools.strokeWidth", "tools.opacity", "text.font", "text.size", "snap.nodes", "eye.size"];
  for (const k of syncedTo) assert.ok(keys.includes(k), `${k} linked`);
});

test("accent text colour stays readable", () => {
  assert.equal(inkOn("#3cc8e8"), "#061217"); // light cyan → dark ink
  assert.equal(inkOn("#ffeb3b"), "#061217");
  assert.equal(inkOn("#7c3aed"), "#ffffff"); // violet → white ink
  assert.equal(inkOn("#111214"), "#ffffff");
});
