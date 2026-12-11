// PAID live check of Jimoo Studio end to end (~$0.2): the real orchestrator
// (src/ai/studio/run.ts) → a running backend's POST /api/design → Claude.
// Start a temporary backend first:  JIMOO_PORT=8788 node server/index.js
//   node --import ./bench/loader.mjs bench/studio-live.ts "<brief>" [presetId] [out.png]
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { renderPng } from "./tpl/render.ts"; // installs real font metrics first
import { facesOf, preloadFaces } from "./tpl/node-fonts.ts";
import { runStudio } from "../src/ai/studio/run.ts";
import { presetById } from "../src/canvas/templates/presets.ts";

const [brief = "Flyer for Still Water Yoga — free first class. Mon–Sat 7am & 6pm. 42 Elm Street. stillwater.yoga", presetId = "flyer", out = "bench/renders/studio-live.png"] = process.argv.slice(2);
const p = presetById(presetId)!;
const page = { w: p.w, h: p.h, presetId: p.id, name: p.name };
const t0 = Date.now();
const r = await runStudio({
  brief,
  page,
  onStage: (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  stage: ${s}`),
  onDesign: (objs, info) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  design on canvas: ${objs.length} objects${info.final ? " (final)" : ""}`),
  deps: {
    endpoint: "http://127.0.0.1:8788/api/design",
    loadFonts: async (objs) => {
      await preloadFaces(facesOf(objs));
    },
    render: async (objs, pg) => {
      const png = await renderPng(objs, pg.w, pg.h, Math.min(1000, pg.w));
      const jpg = await sharp(png).jpeg({ quality: 85 }).toBuffer();
      return { mimeType: "image/jpeg", data: jpg.toString("base64") };
    },
  },
});
console.log(JSON.stringify({ ok: r.ok, kind: (r as { kind?: string }).kind, reply: (r as { reply?: string }).reply, costUsd: (r as { costUsd?: number }).costUsd, calls: (r as { calls?: number }).calls, revised: (r as { revised?: boolean }).revised, sec: Math.round((Date.now() - t0) / 1000) }));
const objs = (r as { objects?: unknown[] }).objects as Parameters<typeof renderPng>[0] | undefined;
if (objs?.length) {
  writeFileSync(out, await renderPng(objs, p.w, p.h, 700));
  console.log(out);
}
