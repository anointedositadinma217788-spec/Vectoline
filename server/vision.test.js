import test from "node:test";
import assert from "node:assert/strict";
import { geminiImagePart, groqImagePart, validateCanvasPreview } from "./vision.js";

const jpeg = Buffer.from("ffd8ffc0000b080001000101011100ffda0008010100003f0000ffd9", "hex").toString("base64");
const wideJpeg = (width) => Buffer.from(
  `ffd8ffc0000b080001${width.toString(16).padStart(4, "0")}01011100ffda0008010100003f0000ffd9`,
  "hex",
).toString("base64");

test("accepts a bounded JPEG canvas preview", () => {
  assert.deepEqual(validateCanvasPreview({ mimeType: "image/jpeg", data: jpeg }), {
    mimeType: "image/jpeg",
    data: jpeg,
  });
});

test("rejects malformed, unsupported, and oversized previews", () => {
  assert.equal(validateCanvasPreview({ mimeType: "image/png", data: "AA==" }), null);
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: "not base64" }), null);
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: "iVBORw0KGgo=" }), null);
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: "/9j/2Q==" }), null);
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: wideJpeg(1537) }), null);
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: "" }), null);
  const oversized = Buffer.alloc(1_000_001).toString("base64");
  assert.equal(validateCanvasPreview({ mimeType: "image/jpeg", data: oversized }), null);
});

test("builds provider-specific image parts without changing preview bytes", () => {
  const preview = { mimeType: "image/jpeg", data: jpeg };
  assert.deepEqual(geminiImagePart(preview), {
    inlineData: { mimeType: "image/jpeg", data: jpeg },
  });
  assert.deepEqual(groqImagePart(preview), {
    type: "image_url",
    image_url: { url: `data:image/jpeg;base64,${jpeg}` },
  });
});
