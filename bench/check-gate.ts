// The shared design gate (src/design/gate.ts, tasks/plan-2026-11-05-jimoo-3.md
// §4): small synthetic designs that trigger — and stay clear of — every
// issue code, with real font metrics. No browser, no network.
// Run: node --import ./bench/loader.mjs bench/check-gate.ts
import { installMeasure, preloadFaces } from "./tpl/node-fonts.ts";
import type { Gradient, TextObj, VecObject } from "../src/canvas/types.ts";
import { syncTextBox } from "../src/canvas/text.ts";
import { gateDesign, formatIssues, type GateCode, type GateIssue } from "../src/design/gate.ts";

installMeasure();
await preloadFaces([
  { family: "Inter", weight: 400 }, { family: "Inter", weight: 700 },
  { family: "Playfair Display", weight: 700 }, { family: "Oswald", weight: 500 }, { family: "Space Grotesk", weight: 400 },
]);

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};

// page 1000×1000 → safe margin 25, min size 18, large text ≥ 45 (≥ 35 bold)
const PAGE = { w: 1000, h: 1000 };
const X0 = -500, Y0 = -500;
let seq = 0;
const base = (kind: string, x: number, y: number, w: number, h: number, extra: object) =>
  ({ id: `${kind}${++seq}`, name: `${kind}${seq}`, kind, x: X0 + x, y: Y0 + y, w, h, rotation: 0, opacity: 100, fill: "#000000", stroke: "none", strokeWidth: 0, ...extra }) as VecObject;
const rect = (x: number, y: number, w: number, h: number, fill: string | Gradient, extra: object = {}) => base("rect", x, y, w, h, { rx: 0, fill, ...extra });
const ellipse = (x: number, y: number, w: number, h: number, fill: string, extra: object = {}) => base("ellipse", x, y, w, h, { fill, ...extra });
const photo = (x: number, y: number, w: number, h: number, color: string, extra: object = {}) =>
  base("image", x, y, w, h, { src: "https://images.unsplash.com/photo-x", naturalW: w, naturalH: h, fill: "none", asset: { provider: "unsplash", id: "x", title: "x", creator: "x", creatorUrl: "", source: "Unsplash", page: "", license: "Unsplash License", color }, ...extra });
/** page-space text, measured like the kit does */
function text(t: string, x: number, y: number, size: number, extra: Partial<TextObj> = {}): TextObj {
  const o = { ...base("text", x, y, 1, 1, {}), text: t, lines: [t], wrapW: null, fontSize: size, fontWeight: 400, fontFamily: "Inter", fill: "#111111", ...extra } as TextObj;
  const m = syncTextBox(o);
  return { ...o, ...m };
}
const bg = (fill: string | Gradient = { angle: 180, stops: [{ offset: 0, color: "#ffffff" }, { offset: 1, color: "#f4f1ea" }] }) => rect(0, 0, 1000, 1000, fill, { name: "background" });
const codes = (is: GateIssue[]) => is.map((i) => i.code);
const has = (is: GateIssue[], c: GateCode) => is.some((i) => i.code === c);
const get = (is: GateIssue[], c: GateCode) => is.find((i) => i.code === c);
/** the message quotes the object and carries a measured number */
const concrete = (i: GateIssue | undefined, snippet: string) => !!i && i.message.includes(snippet) && /\d/.test(i.message) && i.fix.length > 10;

// ---- a clean design passes
{
  // (the layout fixtures below sit at the top of an empty page: leave the
  //  dead-zone warning out of the codes they test)
  const is = gateDesign([bg(), text("Grand Opening", 100, 100, 64, { fontWeight: 700 }), text("Sat · Oct 18 · 10am", 100, 200, 24)], PAGE, { skip: ["dead-zone"] });
  check("clean design: no issues", is.length === 0, JSON.stringify(is));
  check("formatIssues on none", formatIssues(is) === "No issues.");
}

// ---- off-page
{
  const off = rect(1200, 100, 80, 80, "#ff0000", { name: "stray dot" });
  const part = rect(950, 100, 200, 80, "#ff0000", { name: "bleed bar" });
  const is = gateDesign([bg(), off, part, text("Hello there", 100, 100, 40)], PAGE);
  const i = get(is, "off-page");
  check("off-page: a shape entirely outside", !!i && i.ids.length === 1 && i.ids[0] === off.id && i.severity === "error", JSON.stringify(is));
  check("off-page: message names it, gives page-px position", concrete(i, "stray dot") && i!.message.includes("x 1200"), i?.message);
  check("off-page: a bleeding shape is fine", is.filter((x) => x.code === "off-page").length === 1);
  check("off-page: hidden objects ignored", !has(gateDesign([bg(), rect(1200, 0, 10, 10, "#000", { hidden: true }), text("Hi there", 100, 100, 40)], PAGE), "off-page"));
}

// ---- safe area (incl. centred wrapped text whose box reaches the edge)
{
  const edge = text("Left edge", 8, 100, 40);
  const is = gateDesign([bg(), edge], PAGE);
  const i = get(is, "safe-area");
  check("safe-area: text 8px from the left edge", !!i && i.ids[0] === edge.id, JSON.stringify(is));
  check("safe-area: says how far and which side", concrete(i, "Left edge") && /17px past the left/.test(i!.message) && /right 17px/.test(i!.fix), `${i?.message} | ${i?.fix}`);
  const centred = text("Centred column of copy that wraps", 5, 300, 32, { wrapW: 990, align: "center" });
  check("…centred text in an edge-to-edge column: ink is inside", centred.x === X0 + 5 && centred.w >= 990 && !has(gateDesign([bg(), centred], PAGE), "safe-area"));
  const right = text("Right aligned and pushed off", 5, 400, 32, { wrapW: 993, align: "right" });
  check("…right-aligned ink past the right margin is caught", has(gateDesign([bg(), right], PAGE), "safe-area"));
  const tall = text("A\nB\nC\nD\nE\nF\nG\nH\nI\nJ\nK\nL\nM\nN\nO\nP\nQ\nR\nS", 100, -40, 60);
  const ti = get(gateDesign([bg(), tall], PAGE), "safe-area");
  check("…too tall for the page: fix says reduce", !!ti && /content height/.test(ti.fix), ti?.fix);
}

// ---- collisions
{
  const head = text("Grand Opening", 100, 100, 64, { fontWeight: 700 });
  const date = text("SAT · OCT 18", 120, 130, 24);
  const is = gateDesign([bg(), head, date], PAGE);
  const i = get(is, "collision");
  check("collision: overlapping text", !!i && i.ids.includes(head.id) && i.ids.includes(date.id), JSON.stringify(is));
  check("collision: message names both + overlap size", concrete(i, "Grand Opening") && i!.message.includes("SAT · OCT 18") && /\d+px×\d+px/.test(i!.message), i?.message);
  check("collision: fix moves the lower one below the upper", /move "SAT · OCT 18" down \d+px/.test(i!.fix) && i!.fix.includes("k.below"), i?.fix);
  const below = text("SAT · OCT 18", 120, 100 + head.h + 10, 24);
  check("collision: stacked with a gap is fine", !has(gateDesign([bg(), head, below], PAGE), "collision"));
  const tight = text("Opening", 100, 100 + head.h - 12, 64, { fontWeight: 700 });
  check("collision: tight title stack (leading only) is fine", !has(gateDesign([bg(), head, tight], PAGE), "collision"));
  const beside = text("SAT", 100 + head.w + 20, 110, 24);
  check("collision: side by side is fine", !has(gateDesign([bg(), head, beside], PAGE), "collision"));
}

// ---- contrast (+ page fill, gradient scrim over a photo, rotated badge)
{
  const pale = text("Fresh bread daily", 100, 100, 24, { fill: "#c9b79c" });
  const i = get(gateDesign([bg("#ffffff"), pale], PAGE), "contrast");
  check("contrast: tan text on white", !!i && i.ids[0] === pale.id);
  check("contrast: ratio, backdrop and need in the message", concrete(i, "Fresh bread daily") && /contrast \d\.\d\d on #ffffff/.test(i!.message) && i!.message.includes("needs 4.5"), i?.message);
  check("contrast: fix suggests a colour with its ratio", /set its fill to #111111 \(contrast [\d.]+\)/.test(i!.fix), i?.fix);
  const big = text("Fresh", 100, 300, 50, { fill: "#8a8a8a" });
  check("contrast: large text needs only 3", !has(gateDesign([bg("#ffffff"), big], PAGE), "contrast"));

  const white = text("Night market", 100, 100, 30, { fill: "#ffffff" });
  check("page fill: white text on a white page fails", has(gateDesign([white, rect(0, 0, 10, 10, { stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#333333" }] })], PAGE), "contrast"));
  check("page fill: …and passes on a navy page fill", !has(gateDesign([white, rect(0, 0, 10, 10, { stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#333333" }] })], { ...PAGE, fill: "#0b2545" }), "contrast"));
  check("page fill: short hex works too", !has(gateDesign([white], { ...PAGE, fill: "#000" }), "contrast"));

  const pic = photo(0, 0, 1000, 1000, "#d8d0c0", { name: "hero photo" });
  const cap = text("Summer in Lisbon", 60, 860, 48, { fill: "#ffffff", fontWeight: 700 });
  const pi = get(gateDesign([pic, cap], PAGE), "contrast");
  check("photo: white text on a light photo fails", !!pi && pi.message.includes("(photo)"), pi?.message);
  check("photo: fix asks for a scrim", !!pi && /scrim/.test(pi.fix) && /k\.scrim/.test(pi.fix), pi?.fix);
  const scrim: Gradient = { angle: 180, stops: [{ offset: 0, color: "#000000", opacity: 0 }, { offset: 0.55, color: "#000000", opacity: 0.51 }, { offset: 1, color: "#000000", opacity: 0.85 }] };
  check("photo: a gradient scrim (stop opacity) behind the text fixes it", !has(gateDesign([pic, rect(0, 500, 1000, 500, scrim, { name: "scrim" }), cap], PAGE), "contrast"));
  const weakScrim: Gradient = { angle: 180, stops: [{ offset: 0, color: "#000000", opacity: 0 }, { offset: 1, color: "#000000", opacity: 0.2 }] };
  check("photo: a too-weak scrim still fails", has(gateDesign([pic, rect(0, 500, 1000, 500, weakScrim), cap], PAGE), "contrast"));
  const clipped = photo(0, 0, 1000, 1000, "#d8d0c0", { clip: { frameId: "frameA" } });
  const frame = rect(600, 0, 400, 400, "#ffffff", { id: "frameA", opacity: 0 });
  const dark = text("Outside the frame", 60, 860, 30, { fill: "#111111" });
  check("photo: a clip frame limits where the photo counts", !has(gateDesign([frame, clipped, dark], PAGE), "contrast"));

  // rotated badge: dark rect + white text, both turned 30° about the same centre
  const badge = rect(500, 470, 300, 60, "#b00020", { rotation: 30, name: "badge" });
  const label = text("SALE 50% OFF", 0, 0, 40, { fill: "#ffffff", fontWeight: 700 });
  const lab = { ...label, x: badge.x + badge.w / 2 - label.w / 2, y: badge.y + badge.h / 2 - label.h / 2, rotation: 30 };
  check("rotated badge text on a rotated badge reads", !has(gateDesign([bg("#ffffff"), badge, lab], PAGE), "contrast"), JSON.stringify(gateDesign([bg("#ffffff"), badge, lab], PAGE)));
  const flatBadge = { ...badge, rotation: 0 };
  check("…rotated text off an upright badge is caught", has(gateDesign([bg("#ffffff"), flatBadge, lab], PAGE), "contrast"));
  const disc = ellipse(400, 400, 200, 200, "#1d3557");
  const discT = text("NEW", 0, 0, 40, { fill: "#ffffff", fontWeight: 700 });
  check("ellipse badge: text on the disc reads", !has(gateDesign([bg("#ffffff"), disc, { ...discT, x: disc.x + 100 - discT.w / 2, y: disc.y + 100 - discT.h / 2, rotation: -12 }], PAGE), "contrast"));
  check("rotated text is not a collision or safe-area candidate", !has(gateDesign([bg(), { ...lab, x: X0 - 10 }, { ...text("SALE 50% OFF", 0, 0, 40), x: X0 - 10, y: lab.y }], PAGE), "collision"));
}

// ---- min size
{
  const tiny = text("Terms apply", 100, 100, 12);
  const i = get(gateDesign([bg(), tiny], PAGE), "min-size");
  check("min-size: 12px on a 1000px page", !!i && concrete(i, "Terms apply") && i.message.includes("18px") && /at least 18/.test(i.fix), i?.message);
  check("min-size: 18px is fine", !has(gateDesign([bg(), text("Terms apply", 100, 100, 18)], PAGE), "min-size"));
  check("min-size: floor of 7 on a tiny page", has(gateDesign([text("Tiny", 10, 10, 6)], { w: 200, h: 200, fill: "#ffffff" }), "min-size"));
}

// ---- families
{
  const fam = ["Inter", "Playfair Display", "Oswald", "Space Grotesk"].map((f, n) => text(`Line in ${f}`, 100, 100 + n * 80, 30, { fontFamily: f }));
  const i = get(gateDesign([bg(), ...fam], PAGE), "families");
  check("families: four is too many", !!i && /4 font families/.test(i.message) && i.message.includes("max 3") && i.ids.length === 1, i?.message);
  check("families: fix names what to keep", !!i && /keep /.test(i.fix) && /switch the/.test(i.fix), i?.fix);
  check("families: three is fine", !has(gateDesign([bg(), ...fam.slice(0, 3)], PAGE), "families"));
  const spanFam = { ...fam[0], spans: [{ start: 0, end: 4, fontFamily: "Lobster" }] } as TextObj;
  check("families: span families count", has(gateDesign([bg(), spanFam, ...fam.slice(1, 3)], PAGE), "families"));
}

// ---- placeholder
{
  const i = get(gateDesign([bg(), text("Photo here", 100, 100, 30)], PAGE), "placeholder");
  check("placeholder: \"Photo here\"", !!i && i.message.includes("Photo here"), i?.message);
  check("placeholder: lorem ipsum", has(gateDesign([bg(), text("Lorem ipsum dolor sit", 100, 100, 30)], PAGE), "placeholder"));
  check("placeholder: real copy is fine", !has(gateDesign([bg(), text("Fresh bread daily", 100, 100, 30)], PAGE), "placeholder"));
}

// ---- flat
{
  const plain = [rect(0, 0, 1000, 1000, "#f4f1ea"), text("Hello world", 100, 100, 40)];
  const i = get(gateDesign(plain, PAGE), "flat");
  check("flat: solid fills + plain text", !!i && i.severity === "error" && /gradient/.test(i.fix));
  check("flat: a shadow is enough", !has(gateDesign([rect(0, 0, 1000, 1000, "#f4f1ea", { shadow: { x: 0, y: 4, blur: 12, color: "#000000", opacity: 20 } }), plain[1]], PAGE), "flat"));
  check("flat: an accent span is enough", !has(gateDesign([plain[0], { ...plain[1], spans: [{ start: 0, end: 5, fill: "#e4572e" }] } as TextObj], PAGE), "flat"));
  check("flat: a photo is enough", !has(gateDesign([...plain, photo(500, 500, 200, 200, "#336699")], PAGE), "flat"));
}

// ---- overflow
{
  const narrow = text("Supercalifragilistic", 100, 100, 40, { wrapW: 120 });
  const i = get(gateDesign([bg(), narrow], PAGE), "overflow");
  check("overflow: one word wider than its column", !!i && concrete(i, "Supercalifragilistic") && i.message.includes("wrapW is 120px"), i?.message);
  check("overflow: fix gives the width it needs", !!i && /≥ \d+/.test(i.fix), i?.fix);
  check("overflow: wrapped copy is fine", !has(gateDesign([bg(), text("Fresh bread baked every single morning", 100, 100, 30, { wrapW: 300 })], PAGE), "overflow"));
}

// ---- no text, unframed photo (warn), hidden text, skip
{
  check("no-text: only shapes", has(gateDesign([bg()], PAGE), "no-text"));
  check("no-text: hidden text doesn't count", has(gateDesign([bg(), text("Hidden", 100, 100, 30, { hidden: true })], PAGE), "no-text"));
  const ph = photo(100, 300, 400, 300, "#336699", { name: "storefront" });
  const w = get(gateDesign([bg(), ph, text("Hello there", 100, 100, 40)], PAGE), "unframed-photo");
  check("unframed photo is a warning", !!w && w.severity === "warn" && w.message.includes("storefront"));
  const skipped = gateDesign([rect(0, 0, 1000, 1000, "#ffffff"), text("Photo here", 100, 100, 12)], PAGE, { skip: ["flat", "min-size", "dead-zone"] });
  check("skip leaves codes out", codes(skipped).join() === "placeholder", codes(skipped).join());
}

// ---- blanks + consistency (all warnings; tasks/plan-2026-11-07-studio-everywhere.md)
{
  const warnOnly = (is: GateIssue[], c: GateCode) => { const i = get(is, c); return !!i && i.severity === "warn"; };
  // duplicate facts
  const head = text("2 LARGE PIZZAS $25", 100, 100, 48, { fontWeight: 700 });
  const sub = text("2 large pizzas for $25 on Tuesdays.", 100, 200, 24);
  const d = gateDesign([bg(), head, sub], PAGE);
  const di = get(d, "duplicate");
  check("duplicate: a price printed twice", warnOnly(d, "duplicate") && di!.message.includes("$25"), JSON.stringify(di));
  check("duplicate: names the smaller text as the one to drop", !!di && di.ids[0] === sub.id && di.fix.includes("2 large pizzas"), di?.fix);
  const dt = gateDesign([bg(), text("Aug 21–23", 100, 100, 54), text("Aug 21 · Riverside Park", 100, 200, 30)], PAGE);
  check("duplicate: a date printed twice", has(dt, "duplicate"), codes(dt).join());
  const dp = gateDesign([bg(), text("No joining fee in March.", 100, 100, 30), text("No joining fee in March.", 100, 300, 20)], PAGE);
  check("duplicate: the same phrase twice", has(dp, "duplicate"), codes(dp).join());
  const dpc = gateDesign([bg(), text("Aug 21–23 · Riverside Park · noisefest.live", 100, 100, 30), text("Riverside Park · Live music", 100, 300, 24)], PAGE);
  check("duplicate: the same piece between separators", has(dpc, "duplicate") && /Riverside Park/.test(get(dpc, "duplicate")!.message), codes(dpc).join());
  const ok = gateDesign([bg(), text("Summer Sale", 100, 100, 60), text("Everything 30% off until Sunday", 100, 200, 24), text("hello@shop.co", 100, 300, 20)], PAGE);
  check("duplicate: different facts are fine", !has(ok, "duplicate"), JSON.stringify(get(ok, "duplicate")));
  // empty card
  const card = rect(100, 400, 600, 300, "#ffffff", { rx: 24, name: "offer card", shadow: { color: "#000000", dx: 0, dy: 8, blur: 24, opacity: 0.2 } });
  const ec = gateDesign([bg(), text("Hello there", 100, 100, 40), card], PAGE);
  check("empty-card: a shadowed card with nothing on it", warnOnly(ec, "empty-card") && get(ec, "empty-card")!.message.includes("offer card"), JSON.stringify(get(ec, "empty-card")));
  const full = gateDesign([bg(), text("Hello there", 100, 100, 40), card, text("Inside the card", 150, 500, 30)], PAGE);
  check("empty-card: a card holding text is fine", !has(full, "empty-card"));
  const framed = rect(100, 400, 600, 300, "#ffffff", { rx: 24, name: "frame" });
  const pic = photo(100, 400, 600, 300, "#336699", { clip: { frameId: framed.id } });
  check("empty-card: a photo frame is not a card", !has(gateDesign([bg(), text("Hello there", 100, 100, 40), framed, pic], PAGE), "empty-card"));
  // dead zone
  const dz = gateDesign([bg(), text("Top line", 100, 60, 40), text("Second line", 100, 130, 30)], PAGE);
  const dzi = get(dz, "dead-zone");
  check("dead-zone: content only at the top", warnOnly(dz, "dead-zone") && /y \d+–1000/.test(dzi!.message), dzi?.message);
  const centred = gateDesign([bg(), text("Centred", 300, 450, 60), text("block", 300, 530, 30)], PAGE);
  check("dead-zone: a centred block (equal air both ends) is fine", !has(centred, "dead-zone"), get(centred, "dead-zone")?.message);
  const spread = gateDesign([bg(), text("Top", 100, 60, 40), text("Middle", 100, 350, 40), text("Lower", 100, 620, 40), text("Bottom", 100, 860, 40)], PAGE);
  check("dead-zone: content spread over the page is fine", !has(spread, "dead-zone"));
  // near-miss left edges
  const ne = gateDesign([bg(), text("First line", 100, 100, 30), text("Second line", 104, 150, 30)], PAGE, { skip: ["dead-zone"] });
  check("near-edge: left edges 4px apart", warnOnly(ne, "near-edge") && get(ne, "near-edge")!.fix.includes("x 100"), JSON.stringify(get(ne, "near-edge")));
  check("near-edge: exactly aligned is fine", !has(gateDesign([bg(), text("First line", 100, 100, 30), text("Second line", 100, 150, 30)], PAGE), "near-edge"));
  // uneven list
  const rows = [text("Lawn care", 100, 100, 24), text("Hedge trimming", 100, 140, 24), text("Garden design", 100, 220, 24)];
  const ug = gateDesign([bg(), ...rows], PAGE, { skip: ["dead-zone"] });
  check("uneven-gaps: list rows spaced 11 / 51 px", warnOnly(ug, "uneven-gaps"), JSON.stringify(get(ug, "uneven-gaps")));
  const even = [text("Lawn care", 100, 100, 24), text("Hedge trimming", 100, 140, 24), text("Garden design", 100, 180, 24)];
  check("uneven-gaps: an evenly spaced list is fine", !has(gateDesign([bg(), ...even], PAGE), "uneven-gaps"));
  // none of the new checks are errors (they never fail the gate on their own)
  const all = [...d, ...ec, ...dz, ...ne, ...ug].filter((i) => ["duplicate", "empty-card", "dead-zone", "near-edge", "uneven-gaps", "empty-text"].includes(i.code));
  check("blanks + consistency are warnings only", all.length > 0 && all.every((i) => i.severity === "warn"));
}

// ---- formatter
{
  const many = gateDesign([ph2(), ...Array.from({ length: 6 }, (_, n) => text(`Tiny ${n} lorem ipsum`, 100, 100 + n * 30, 10, { fill: "#cccccc" }))], PAGE);
  const s = formatIssues(many, 5);
  const lines = s.split("\n");
  check("formatIssues: numbered, capped, with a tail", lines.length === 6 && lines[0].startsWith("1. [") && /… and \d+ more/.test(lines[5]), s);
  check("formatIssues: errors before warnings", !lines.slice(0, 5).some((l) => l.includes(", warn]")), s);
  check("formatIssues: message + fix on one line", lines[0].includes(". Fix: "), lines[0]);
  console.log("\n" + formatIssues(many, 4) + "\n");
}
function ph2() { return photo(0, 0, 200, 200, "#336699"); }

console.log(failed ? `\n${failed} FAILED` : "\nall gate checks passed");
process.exit(failed ? 1 : 0);
