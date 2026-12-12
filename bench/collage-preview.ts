// bench/collage-preview.ts — force one family (default collage) on a few briefs
// and draw a contact sheet, to eyeball new grammar before it competes in search.
//   node --import ./bench/loader.mjs bench/collage-preview.ts [family] [ids]
import { readFileSync } from "node:fs";
import { renderPng, contactSheet } from "./tpl/render.ts";
import { blueprintFor } from "../src/design/creative/engine.ts";
import { spaceFor, randomGenome, rng } from "../src/design/creative/search/generate.ts";
import { renderGenome, type Genome } from "../src/design/creative/layout/grammar.ts";
import { kit } from "../src/canvas/templates/kit/index";
import { presetById } from "../src/canvas/templates/presets.ts";
import { photosFor } from "../src/design/creative/knowledge/assets.ts";
import { facesOf, preloadFaces } from "./tpl/node-fonts.ts";

const family = (process.argv[2] ?? "collage") as Genome["family"];
const ids = (process.argv[3] ?? "so-coffee,po-jazz,fl-yoga,so-story,fl-garden,so-fbcover").split(",");
const BRIEFS = JSON.parse(readFileSync("bench/briefs.json", "utf8")) as { id: string; text: string; presetId: string }[];
const tiles = [];
for (const b of BRIEFS.filter((x) => ids.includes(x.id))) {
  const p = presetById(b.presetId)!;
  const { blueprint } = blueprintFor(b.text, p);
  const sp = spaceFor(blueprint, p, photosFor(blueprint.imagery.subject, b.text).map((x) => x.key));
  for (const seed of [1, 2]) {
    const g = randomGenome(blueprint, sp, rng(seed * 31), seed);
    g.family = family; g.variant = seed - 1; g.photo = g.photo ?? sp.photos[0] ?? null; g.photo2 = sp.photos[1] ?? null;
    const k = kit(p.w, p.h, g.palette as never, g.pair as never);
    renderGenome(k, blueprint, g);
    const objs = k.build();
    await preloadFaces(facesOf(objs));
    tiles.push({ png: await renderPng(objs, p.w, p.h, 380), label: `${b.id} ${g.frame} v${g.variant} ${g.headStyle}${g.layer ? " layer" : ""}` });
  }
}
await contactSheet(tiles, 4, 380, `bench/renders/preview-${family}.png`);
console.log("→ bench/renders/preview-" + family + ".png");
