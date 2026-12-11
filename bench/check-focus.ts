// Focus tool (toolbar eye): pin Gimoo to objects; chat shows the chip; the
// next command is scoped to them. Run: node --import ./bench/loader.mjs bench/check-focus.ts
import { readFileSync } from "node:fs";
import { focusLabel, focusName, focusPrompt, liveFocus } from "../src/ai/focus.ts";
import { MAX_AI_FOCUS, useDoc } from "../src/store/doc.ts";
import type { VecObject } from "../src/canvas/types.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const base = { x: 0, y: 0, w: 100, h: 50, rotation: 0, opacity: 100, fill: "#000000", stroke: "none", strokeWidth: 0 };
const objs = [
  { ...base, id: "a", kind: "rect", name: "Hero card" },
  { ...base, id: "b", kind: "text", name: "", text: "Summer   sale is here and it is very long indeed", fontSize: 20 },
  { ...base, id: "c", kind: "ellipse", name: "" },
  { ...base, id: "h", kind: "rect", name: "Ghost", hidden: true },
] as unknown as VecObject[];

// ---- helpers
check("live focus drops deleted, hidden and repeated ids", JSON.stringify(liveFocus(objs, ["a", "gone", "h", "a", "c"])) === '["a","c"]');
check("names: layer name first", focusName(objs[0]) === "Hero card");
check("names: text shows its words, trimmed", focusName(objs[1]).startsWith("“Summer sale") && focusName(objs[1]).endsWith("…”"), focusName(objs[1]));
check("names: else the kind", focusName(objs[2]) === "Ellipse");
check("label: one object", focusLabel(objs, ["a"]) === "Hero card");
check("label: several", focusLabel(objs, ["c", "a"]) === "Ellipse + 1 more");
check("label: nothing live → empty", focusLabel(objs, ["gone"]) === "");
const p = focusPrompt(objs, ["a"], "make it red");
check("prompt scopes the request to the selection", p.startsWith("[FOCUS") && p.includes("ONLY to the selected object") && p.endsWith("\nmake it red"));
check("prompt untouched when nothing is focused", focusPrompt(objs, ["gone"], "make it red") === "make it red");

// ---- store
{
  const d = useDoc.getState();
  d.setAiFocus(["a", "a", "b"]);
  check("store: set de-duplicates", JSON.stringify(useDoc.getState().aiFocus) === '["a","b"]');
  d.toggleAiFocus("b");
  check("store: toggle removes", JSON.stringify(useDoc.getState().aiFocus) === '["a"]');
  d.toggleAiFocus("c");
  check("store: toggle adds", JSON.stringify(useDoc.getState().aiFocus) === '["a","c"]');
  d.setAiFocus(Array.from({ length: 20 }, (_, i) => `o${i}`));
  check(`store: capped at ${MAX_AI_FOCUS}`, useDoc.getState().aiFocus.length === MAX_AI_FOCUS);
  d.setAiFocus(["a"]);
  useDoc.getState().newDoc();
  const after = useDoc.getState().aiFocus;
  check("store: a new project clears the focus", after.length === 0, JSON.stringify(after));
}

// ---- wiring
{
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const groups = src("../src/ui/toolGroups.ts");
  const icons = src("../src/ui/toolIcons.tsx");
  const vp = src("../src/ui/CanvasViewport.tsx");
  const dock = src("../src/ui/RightDock.tsx");
  const doc = src("../src/store/doc.ts");
  check("toolbar has the Focus tool (G)", groups.includes('id: "focus"') && groups.includes('key: "G"') && icons.includes("focus: FocusIcon"));
  check("G picks the tool", vp.includes('g: "focus"'));
  check("clicking an object pins it and opens the chat", vp.includes('st.tool === "focus"') && vp.includes("d.setAiFocus([target])") && vp.includes('d.setDockTab("jimoo")'));
  check("focused objects get a ring on the canvas", vp.includes("aiFocusNow.map("));
  check("chat shows the focus chip", dock.includes("<FocusChip />"));
  check("send: focus becomes the selection + scoped prompt, skips Studio", dock.includes("docAtSend.setSelection(focusIds)") && dock.includes("focusPrompt(") && dock.includes("focusIds.length ? null : studioRoute("));
  check("every new/opened project clears the focus", (doc.match(/docGen: s\.docGen \+ 1,\n {6}aiFocus: \[\],/g) ?? []).length === (doc.match(/docGen: s\.docGen \+ 1,/g) ?? []).length);
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
