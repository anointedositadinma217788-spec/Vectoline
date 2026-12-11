// Run: node --import ./bench/loader.mjs --test bench/stock.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedImageSrc, isRemoteStockSrc, type VecObject } from "../src/canvas/types.ts";
import { isValidObjectList } from "../src/store/persist.ts";
import { masonry, mergePhotos, parseDroppedPhoto, photoSource, type StockPhoto } from "../src/stock/unsplash.ts";
import { inlineRemoteImages, setInlineFetcher } from "../src/canvas/inlineImages.ts";
import { behindTextIndex, coverSize, fillShapeWithImage, insertImage, replaceImage } from "../src/canvas/insertImage.ts";
import { objectsToSVG } from "../src/canvas/export.ts";
import { useDoc } from "../src/store/doc.ts";

const CDN = "https://images.unsplash.com/photo-1?ixid=abc&w=2400&q=85&auto=format&fit=max";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

const photo = (id = "abcDEF123", w = 6000, h = 4000): StockPhoto => ({
  id, w, h, color: "#336699", alt: "mountain lake at dawn",
  thumb: `https://images.unsplash.com/photo-${id}?w=520`,
  full: `https://images.unsplash.com/photo-${id}?w=2400`,
  user: { name: "Ada Photo", username: "ada", link: "https://unsplash.com/@ada?utm_source=vectoline&utm_medium=referral" },
  page: `https://unsplash.com/photos/${id}?utm_source=vectoline&utm_medium=referral`,
});

function rect(id: string, extra: Partial<VecObject> = {}): VecObject {
  return { id, name: id, kind: "rect", rx: 0, x: 0, y: 0, w: 100, h: 100, rotation: 0, fill: "#ff0000", stroke: "none", strokeWidth: 0, opacity: 100, ...extra } as VecObject;
}
function image(id: string, extra: Partial<VecObject> = {}): VecObject {
  return { id, name: id, kind: "image", x: 0, y: 0, w: 300, h: 200, rotation: 0, fill: "transparent", stroke: "none", strokeWidth: 0, opacity: 100, src: PNG, naturalW: 300, naturalH: 200, ...extra } as VecObject;
}
function text(id: string): VecObject {
  return { id, name: id, kind: "text", x: 0, y: 0, w: 50, h: 20, rotation: 0, fill: "#000000", stroke: "none", strokeWidth: 0, opacity: 100, text: "Hi", lines: ["Hi"], wrapW: null, fontSize: 16, fontWeight: 400, fontFamily: "Inter" } as VecObject;
}
function reset(objects: VecObject[], selection: string[] = []) {
  useDoc.setState({ objects, selection, past: [], future: [], pastPage: [], futurePage: [], page: { w: 1000, h: 800, name: "t", presetId: "custom" }, gestureActive: false });
}

// ---------------------------------------------------------------- sources --

test("only Unsplash CDN https URLs count as remote stock sources", () => {
  assert.ok(isRemoteStockSrc(CDN));
  assert.ok(!isRemoteStockSrc("http://images.unsplash.com/photo-1"));
  assert.ok(!isRemoteStockSrc("https://images.unsplash.com.evil.com/x"));
  assert.ok(!isRemoteStockSrc("https://user:pw@images.unsplash.com/x"));
  assert.ok(!isRemoteStockSrc("https://example.com/cat.jpg"));
  assert.ok(isAllowedImageSrc(PNG));
  assert.ok(isAllowedImageSrc("data:image/jpeg;base64,/9j/"));
  assert.ok(!isAllowedImageSrc("data:text/html,<script>"));
  assert.ok(!isAllowedImageSrc("javascript:alert(1)"));
});

test("saved designs: Unsplash and legacy Openverse load; foreign remote images don't", () => {
  const unsplash = photoSource(photo());
  const ok = image("u", { src: unsplash.src, asset: unsplash.asset });
  assert.ok(isValidObjectList([ok]));
  const legacy = image("o", {
    asset: { provider: "openverse", id: "x", title: "t", creator: "c", source: "s", page: "https://x.org/p", license: "cc0", licenseVersion: "1.0" },
  });
  assert.ok(isValidObjectList([legacy]));
  assert.ok(!isValidObjectList([image("f", { src: "https://example.com/tracker.gif" })]));
  const noCredit = { ...unsplash.asset, creatorUrl: "" } as never;
  assert.ok(!isValidObjectList([image("n", { src: unsplash.src, asset: noCredit })]));
  assert.ok(!isValidObjectList([image("p", { asset: { ...unsplash.asset, provider: "pexels" } as never })]));
});

test("photoSource reports the pixels the CDN really serves, plus credits", () => {
  const big = photoSource(photo("abcDEF123", 6000, 4000));
  assert.equal(big.naturalW, 2400);
  assert.equal(big.naturalH, 1600);
  const small = photoSource(photo("abcDEF123", 1200, 800));
  assert.equal(small.naturalW, 1200);
  assert.equal(small.asset?.provider, "unsplash");
  assert.equal(small.asset && "creatorUrl" in small.asset ? small.asset.creatorUrl : "", photo().user.link);
  assert.equal(small.asset && "color" in small.asset ? small.asset.color : "", "#336699");
});

// ------------------------------------------------------------------- grid --

test("masonry is prefix-stable and balances columns", () => {
  const items = [1, 0.5, 1.5, 1, 0.7, 1.2].map((r, i) => ({ id: i, w: 100, h: 100 * r }));
  const a = masonry(items.slice(0, 4), 2).map((c) => c.map((x) => x.id));
  const b = masonry(items, 2).map((c) => c.map((x) => x.id));
  for (let c = 0; c < 2; c++) assert.deepEqual(b[c].slice(0, a[c].length), a[c]);
  const heights = masonry(items, 2).map((c) => c.reduce((s, x) => s + x.h / x.w, 0));
  assert.ok(Math.abs(heights[0] - heights[1]) <= 1.5);
  assert.equal(masonry(items, 0).length, 1);
});

test("mergePhotos drops repeats across pages", () => {
  const out = mergePhotos([photo("aaaaaa1"), photo("bbbbbb2")], [photo("bbbbbb2"), photo("cccccc3")]);
  assert.deepEqual(out.map((p) => p.id), ["aaaaaa1", "bbbbbb2", "cccccc3"]);
});

test("dropped photo data is re-validated", () => {
  assert.equal(parseDroppedPhoto(JSON.stringify(photo()))?.id, "abcDEF123");
  assert.equal(parseDroppedPhoto("{not json"), null);
  assert.equal(parseDroppedPhoto(JSON.stringify({ ...photo(), full: "https://evil.example/x.jpg" })), null);
  assert.equal(parseDroppedPhoto(JSON.stringify({ ...photo(), id: "../x" })), null);
  assert.equal(parseDroppedPhoto(JSON.stringify({ ...photo(), user: { name: "", link: "https://unsplash.com/@a" } })), null);
  assert.equal(parseDroppedPhoto(JSON.stringify({ ...photo(), color: "red" }))?.color, "#cfd3da");
});

// --------------------------------------------------------------- inlining --

test("inlineRemoteImages embeds stock photos, caches, and never throws", async () => {
  let calls = 0;
  setInlineFetcher(async (url) => {
    calls++;
    if (url.includes("broken")) return new Response("nope", { status: 404 });
    if (url.includes("html")) return new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0x01]), { status: 200, headers: { "content-type": "image/jpeg" } });
  });
  try {
    const keep = image("k");
    const objs = [keep, image("a", { src: CDN }), image("b", { src: CDN }), image("x", { src: "https://images.unsplash.com/broken" }), image("h", { src: "https://images.unsplash.com/html" })];
    const out = await inlineRemoteImages(objs);
    assert.equal(out[0], keep); // untouched objects keep their identity
    assert.match((out[1] as { src: string }).src, /^data:image\/jpeg;base64,/);
    assert.equal((out[1] as { src: string }).src, (out[2] as { src: string }).src);
    assert.equal((out[3] as { src: string }).src, "https://images.unsplash.com/broken"); // failure keeps the URL
    assert.equal((out[4] as { src: string }).src, "https://images.unsplash.com/html"); // non-image rejected
    assert.equal((objs[1] as { src: string }).src, CDN); // the document itself is not mutated
    const before = calls;
    await inlineRemoteImages([image("c", { src: CDN })]);
    assert.equal(calls, before); // cached
    const plain = [rect("r")];
    assert.equal(await inlineRemoteImages(plain), plain);
  } finally {
    setInlineFetcher(null);
  }
});

test("export: remote photo keeps a colour stand-in; disallowed sources are never written", () => {
  const src = photoSource(photo());
  const svg = objectsToSVG([image("u", { src: src.src, asset: src.asset, naturalW: 300, naturalH: 200 })]);
  assert.match(svg, /<rect[^>]*fill="#336699"/);
  assert.match(svg, /href="https:\/\/images\.unsplash\.com/);
  const bad = objectsToSVG([image("b", { src: "https://example.com/x.png" })]);
  assert.doesNotMatch(bad, /example\.com/);
});

// --------------------------------------------------------- insert/replace --

test("insertImage: fits the page, sits behind text, one undo step", () => {
  reset([rect("bg"), text("t1"), text("t2")]);
  const id = insertImage(photoSource(photo()))!;
  const s = useDoc.getState();
  const img = s.objects.find((o) => o.id === id)!;
  assert.equal(s.objects.findIndex((o) => o.id === id), 1); // just below the first text
  assert.ok(img.w <= 720 && img.h <= 448);
  assert.equal(Math.round(img.w / img.h * 100), 150); // aspect kept
  assert.equal(Math.round(img.x + img.w / 2), 0);
  assert.deepEqual(s.selection, [id]);
  assert.equal(s.past.length, 1);
  s.undo();
  assert.equal(useDoc.getState().objects.length, 3);
});

test("insertImage refuses unusable sources without a history step", () => {
  reset([]);
  assert.equal(insertImage({ src: CDN, naturalW: 0, naturalH: 10, name: "x" }), null);
  assert.equal(useDoc.getState().past.length, 0);
  assert.equal(behindTextIndex([rect("a")]), 1);
});

test("replaceImage keeps centre; free images fit the old box, clipped ones cover it", () => {
  reset([image("i", { x: 100, y: 100, w: 400, h: 400 })]);
  assert.ok(replaceImage("i", photoSource(photo("abcDEF123", 3000, 1500))));
  let o = useDoc.getState().objects[0];
  assert.equal(o.w, 400);
  assert.equal(o.h, 200);
  assert.equal(o.x + o.w / 2, 300);
  assert.equal(o.y + o.h / 2, 300);
  assert.equal((o as { asset?: { provider: string } }).asset?.provider, "unsplash");
  assert.equal(useDoc.getState().past.length, 1);
  // same photo again: no-op, no dead undo
  assert.equal(replaceImage("i", photoSource(photo("abcDEF123", 3000, 1500))), false);
  assert.equal(useDoc.getState().past.length, 1);

  reset([rect("f", { x: 0, y: 0, w: 200, h: 200 }), image("c", { x: 0, y: 0, w: 200, h: 200, clip: { frameId: "f" } })]);
  assert.ok(replaceImage("c", photoSource(photo("abcDEF123", 3000, 1500))));
  o = useDoc.getState().objects[1];
  assert.equal(o.h, 200);
  assert.equal(o.w, 400); // covers the frame
  assert.deepEqual((o as { clip?: unknown }).clip, { frameId: "f" });
});

test("replaceImage ignores locked targets and non-images", () => {
  reset([image("l", { locked: true }), rect("r")]);
  assert.equal(replaceImage("l", photoSource(photo())), false);
  assert.equal(replaceImage("r", photoSource(photo())), false);
  assert.equal(useDoc.getState().past.length, 0);
});

test("fillShapeWithImage clips a covering photo right above the shape in one step", () => {
  reset([rect("bg", { x: -500, y: -400, w: 1000, h: 800 }), { ...rect("circle", { x: 0, y: 0, w: 200, h: 100 }), kind: "ellipse" } as VecObject, text("t")]);
  const id = fillShapeWithImage("circle", photoSource(photo("abcDEF123", 1000, 1000)))!;
  const s = useDoc.getState();
  const img = s.objects.find((o) => o.id === id)!;
  assert.deepEqual((img as { clip?: unknown }).clip, { frameId: "circle" });
  assert.equal(s.objects.findIndex((o) => o.id === id), 2); // directly above the frame
  assert.deepEqual({ w: img.w, h: img.h }, coverSize(1000, 1000, 200, 100));
  assert.equal(img.x + img.w / 2, 100);
  assert.equal(s.past.length, 1);
});

test("fillShapeWithImage on a line falls back to a plain insert on top", () => {
  reset([{ ...rect("ln", { x: 0, y: 0, w: 100, h: 0 }), kind: "line" } as VecObject]);
  const id = fillShapeWithImage("ln", photoSource(photo()))!;
  const s = useDoc.getState();
  const img = s.objects.find((o) => o.id === id)!;
  assert.equal((img as { clip?: unknown }).clip, undefined);
  assert.equal(s.objects.at(-1)?.id, id);
});
