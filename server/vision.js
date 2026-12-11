export const MAX_PREVIEW_BYTES = 1_000_000;

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function boundedJpeg(bytes) {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let offset = 2;
  let dimensions = null;
  let hasScan = false;
  while (offset < bytes.length - 2) {
    if (bytes[offset++] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) break;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return false;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return false;
    if (FRAME_MARKERS.has(marker)) {
      if (length < 8) return false;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (!width || !height || width > 1536 || height > 1536) return false;
      dimensions = { width, height };
    }
    if (marker === 0xda) {
      hasScan = true;
      break;
    }
    offset += length;
  }
  return !!dimensions && hasScan && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
}

/** Validate the browser's page-only JPEG preview before it reaches a provider. */
export function validateCanvasPreview(value) {
  if (!value || typeof value !== "object") return null;
  if (value.mimeType !== "image/jpeg" || typeof value.data !== "string") return null;
  const { data } = value;
  if (!data || data.length > Math.ceil(MAX_PREVIEW_BYTES / 3) * 4 || !BASE64.test(data)) return null;
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MAX_PREVIEW_BYTES || bytes.toString("base64") !== data) return null;
  if (!boundedJpeg(bytes)) return null;
  return { mimeType: "image/jpeg", data };
}

export function geminiImagePart(preview) {
  return { inlineData: { mimeType: preview.mimeType, data: preview.data } };
}

export function groqImagePart(preview) {
  return {
    type: "image_url",
    image_url: { url: `data:${preview.mimeType};base64,${preview.data}` },
  };
}
