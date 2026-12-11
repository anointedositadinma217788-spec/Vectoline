// Contact sheet of templates: node --import ./bench/loader.mjs bench/tpl/sheet.ts <category|all|id,id> <outDir> [tileW]
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { buildMeasured, contactSheet, renderPng } from "./render.ts";
import { TEMPLATES, presetById } from "../../src/canvas/templates/index.ts";

const [sel = "all", outDir = ".", tw = "300"] = process.argv.slice(2);
const tileW = Number(tw);
const ids = sel.includes(",") ? new Set(sel.split(",")) : null;
const list = TEMPLATES.filter((t) => (ids ? ids.has(t.id) : sel === "all" || t.id === sel || (t.category ?? "Classic").toLowerCase() === sel.toLowerCase()));
await mkdir(outDir, { recursive: true });
const tiles: { png: Buffer; label: string }[] = [];
for (const t of list) {
  const p = presetById(t.presetId)!;
  try {
    const objs = await buildMeasured(t.build, p.w, p.h);
    tiles.push({ png: await renderPng(objs, p.w, p.h, tileW), label: `${t.id} · ${p.id}` });
  } catch (e) {
    console.error("FAIL", t.id, (e as Error).message);
  }
}
const chunk = 12;
for (let i = 0; i < tiles.length; i += chunk) {
  const out = join(outDir, `${sel.replace(/[^\w-]/g, "_").slice(0, 40)}-${i / chunk + 1}.png`);
  await contactSheet(tiles.slice(i, i + chunk), 4, tileW, out);
  console.log(out);
}
