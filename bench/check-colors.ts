// Colour search by name (tasks/plan-2026-10-31-rulers-colors.md, Phase C).
// Run: node --import ./bench/loader.mjs bench/check-colors.ts
import { readFile } from "node:fs/promises";
import { CSS_COLORS, DESIGN_COLORS } from "../src/color/names.data.ts";
import {
  applyModifier, colorDistance, compact, findColors, hexForName, looksLikeHex, nearestName, parseColorList, parseHex,
} from "../src/color/names.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

const list = parseColorList({ text: CSS_COLORS, css: true }, { text: DESIGN_COLORS });

// ---- C.1 data
{
  const lines = (t: string) => t.split("\n").filter((l) => l.trim());
  const bad = [...lines(CSS_COLORS), ...lines(DESIGN_COLORS)].filter((l) => !/^#[0-9a-f]{6} \S.*$/.test(l));
  check("every data line is '#rrggbb Name'", bad.length === 0, bad.slice(0, 3).join(" | "));
  check("all 148 CSS colours present", lines(CSS_COLORS).length === 148, String(lines(CSS_COLORS).length));
  const rawDesign = lines(DESIGN_COLORS).map((l) => compact(l.slice(8)));
  const cssKeys = new Set(lines(CSS_COLORS).map((l) => compact(l.slice(8))));
  const dupDesign = rawDesign.filter((k, i) => rawDesign.indexOf(k) !== i || cssKeys.has(k));
  check("design names never repeat a name", dupDesign.length === 0, dupDesign.join(", "));
  check("list has 500+ unique names", list.length >= 500, String(list.length));
  check("names are unique after grey/gray folding", new Set(list.map((e) => compact(e.name))).size === list.length);
}

// ---- C.2 lookup
{
  const first = (q: string) => findColors(list, q)[0];
  check("exact name", first("sage")?.hex === "#9caf88");
  check("case and spaces don't matter", first("Light Blue")?.name === "Light Blue" && first("lightblue")?.name === "Light Blue");
  check("grey finds gray", first("dark grey")?.name === "Dark Gray");
  check("prefix", first("terra")?.name === "Terracotta");
  check("one typo", first("terracota")?.name === "Terracotta");
  check("word inside a name", findColors(list, "navy").some((e) => e.name === "Navy"));
  check("CSS colour wins a tie", first("tan")?.name === "Tan");
  check("hex text is not searched", findColors(list, "#1f9e").length === 0 && looksLikeHex("#1f9e9a"));
  check("nonsense finds nothing", findColors(list, "zzqx").length === 0);
  check("limit respected", findColors(list, "a", 5).length === 5);
  const dark = findColors(list, "dark sage");
  check("modifier makes a variant", dark[0]?.name === "Dark Sage" && dark[0]?.derived === true);
  check("the variant is darker than the base", colorDistance(dark[0].hex, "#000000") < colorDistance("#9caf88", "#000000"));
  check("a stored modifier name stays first", findColors(list, "light blue")[0]?.name === "Light Blue");
  check("pastel keeps the hue, lightens", (() => { const h = applyModifier("#ff0000", "pastel")!; return parseInt(h.slice(1, 3), 16) > parseInt(h.slice(3, 5), 16); })());
  check("exact name lookup", hexForName(list, "rose gold") === "#b76e79" && hexForName(list, "nope") === null);
  check("hex parsing", parseHex("abc") === "#aabbcc" && parseHex("#1F9E9A") === "#1f9e9a" && parseHex("#12") === null);
}

// ---- nearest name
{
  check("exact hex → exact name", nearestName(list, "#9caf88")?.name === "Sage" && nearestName(list, "#9caf88")?.exact === true);
  const near = nearestName(list, "#9db089");
  check("near hex → closest name, not exact", near?.name === "Sage" && near?.exact === false, JSON.stringify(near));
  check("pure red is Red", nearestName(list, "#ff0000")?.name === "Red");
  check("bad hex → null", nearestName(list, "blue") === null);
}

// ---- C.3/C.4 wiring (source checks; the field is DOM code)
{
  const read = (p: string) => readFile(new URL(p, import.meta.url), "utf8");
  for (const f of ["../src/ui/ColorBar.tsx", "../src/ui/design/FillGroup.tsx", "../src/ui/design/StrokeGroup.tsx", "../src/ui/brand/BrandPanel.tsx"]) {
    const src = await read(f);
    check(`${f.split("/").pop()} uses ColorField`, src.includes("<ColorField"));
  }
  const field = await read("../src/ui/ColorField.tsx");
  check("ColorField is a combobox", field.includes('role="combobox"') && field.includes('role="listbox"'));
  check("ColorField keeps the list lazy", field.includes("loadColorNames") && !field.includes("names.data"));
}

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall colour checks passed");
