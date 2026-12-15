// Self-generated PDF fixtures for bench/check-pdf.ts (no third-party files,
// no licences to track). A tiny writer with a correct xref table, content
// streams written by hand so each operator under test is exercised exactly.

export function makePdf(objs: string[], trailerExtra = ""): Uint8Array {
  let out = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n";
  const offs: number[] = [];
  objs.forEach((body, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R ${trailerExtra}>>\nstartxref\n${x}\n%%EOF\n`;
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0) & 0xff);
}
export const stream = (s: string, dict = "") => `<< /Length ${s.length} ${dict} >>\nstream\n${s}\nendstream`;

const circle = (cx: number, cy: number, r: number) => {
  const q = 0.5523 * r;
  return `${cx + r} ${cy} m ${cx + r} ${cy + q} ${cx + q} ${cy + r} ${cx} ${cy + r} c ${cx - q} ${cy + r} ${cx - r} ${cy + q} ${cx - r} ${cy} c ${cx - r} ${cy - q} ${cx - q} ${cy - r} ${cx} ${cy - r} c ${cx + q} ${cy - r} ${cx + r} ${cy - q} ${cx + r} ${cy} c`;
};

/** Letter page exercising every mapped construct. Objects:
 *  1 catalog · 2 pages · 3 page · 4 content · 5 Helvetica-Bold · 6 Times-Roman ·
 *  7 axial shading · 8 ExtGState ca .5 · 9 image 2×1 · 10 form XObject ·
 *  11 tiling pattern · 12 soft-mask ExtGState · 13 mask group form */
export function flyerPdf(): Uint8Array {
  const content = [
    // 1 page background (→ page fill)
    "0.95 0.95 0.9 rg 0 0 612 792 re f",
    // 2 red rectangle
    "1 0 0 rg 72 600 144 72 re f",
    // 3 dashed blue curve
    "q 0 0 1 RG 3 w 1 J [6 3] 0 d 72 500 m 200 560 260 440 380 500 c S Q",
    // 4 green circle as four Béziers
    `q 0 0.5 0 rg ${circle(450, 636, 36)} f Q`,
    // 5 hairline
    "q 0 g 1 w 72 400 m 540 400 l S Q",
    // 6 title
    "BT /F1 28 Tf 0.1 0.2 0.3 rg 1 0 0 1 72 720 Tm (Big Sale) Tj ET",
    // 7 paragraph, leading 14 on 12 pt
    "BT /F2 12 Tf 14 TL 0 g 1 0 0 1 72 350 Tm (First line of body text) Tj T* (Second line of body text) Tj T* (Third line here) Tj ET",
    // 8 colour change + TJ kerning on one line
    "BT /F1 16 Tf 72 300 Td 0 g (Price: ) Tj 1 0 0 rg [(4) 20 (9)] TJ ET",
    // 9 rotated label
    "BT /F2 14 Tf 0 0 0 rg 0 1 -1 0 560 100 Tm (Vertical label) Tj ET",
    // 10 invisible OCR text
    "BT 3 Tr /F2 10 Tf 72 80 Td (hidden ocr) Tj ET",
    // 11 half-transparent rectangle
    "q /GS1 gs 0 1 0 rg 300 250 100 60 re f Q",
    // 12 gradient: rectangle clip + sh
    "q 72 150 m 272 150 l 272 220 l 72 220 l h W n /Sh1 sh Q",
    // 13 even-odd donut (both subpaths wound the same way)
    "q 0 0 0 rg 400 150 m 500 150 l 500 230 l 400 230 l h 420 170 m 480 170 l 480 210 l 420 210 l h f* Q",
    // 14 rectangle clipped to a circle (NestClip frame)
    `q ${circle(450, 500, 40)} h W n 0.5 0 0.5 rg 400 450 100 100 re f Q`,
    // 15 image XObject
    "q 100 0 0 50 72 30 cm /Im1 Do Q",
    // 16 form XObject with a matrix
    "q 1 0 0 1 300 30 cm /Fm1 Do Q",
    // 17 tiling pattern fill (→ raster tile)
    "q /Pattern cs /P1 scn 520 40 60 60 re f Q",
    // 18 soft-masked content (→ raster tile)
    "q /GS2 gs 0.2 0.6 0.9 rg 200 30 80 40 re f Q",
  ].join("\n");
  return makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> /Shading << /Sh1 7 0 R >> /ExtGState << /GS1 8 0 R /GS2 12 0 R >> /XObject << /Im1 9 0 R /Fm1 10 0 R >> /Pattern << /P1 11 0 R >> >> >>",
    stream(content),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
    "<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [72 0 272 0] /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> /Extend [true true] >>",
    "<< /Type /ExtGState /ca 0.5 /CA 0.5 >>",
    stream("FF00000000FF>", "/Type /XObject /Subtype /Image /Width 2 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode"),
    stream("0 0 1 rg 0 0 40 40 re f", "/Type /XObject /Subtype /Form /BBox [0 0 40 40]"),
    stream("1 0 0 rg 0 0 5 5 re f", "/PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 10 10] /XStep 10 /YStep 10 /Resources << >>"),
    "<< /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G 13 0 R >> >>",
    stream("1 g 0 0 612 792 re f", "/Type /XObject /Subtype /Form /BBox [0 0 612 792] /Group << /S /Transparency /CS /DeviceGray >>"),
  ]);
}

/** Two pages: A5 portrait, and a landscape page stored with /Rotate 90. */
export function multiPagePdf(): Uint8Array {
  return makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Contents 4 0 R /Resources << >> >>",
    stream("0 0 1 rg 10 10 100 50 re f"),
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Rotate 90 /Contents 6 0 R /Resources << >> >>",
    // bottom-left 30×20 square: with /Rotate 90 it lands at the TOP-left
    stream("1 0 0 rg 0 0 30 20 re f"),
  ]);
}

/** Optional content: layer L1 is OFF by default, L2 ON. */
export function layersPdf(): Uint8Array {
  return makePdf([
    "<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [5 0 R 6 0 R] /D << /OFF [5 0 R] /ON [6 0 R] >> >> >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Properties << /L1 5 0 R /L2 6 0 R >> >> >>",
    stream("/OC /L1 BDC 1 0 0 rg 10 10 50 50 re f EMC /OC /L2 BDC 0 0 1 rg 100 100 50 50 re f EMC"),
    "<< /Type /OCG /Name (Hidden draft) >>",
    "<< /Type /OCG /Name (Artwork) >>",
  ]);
}

/** A scanned page: one full-page image and nothing else. */
export function scanPdf(): Uint8Array {
  return makePdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>",
    stream("q 200 0 0 300 0 0 cm /Im1 Do Q"),
    stream("FFFFFF000000000000FFFFFF>", "/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode"),
  ]);
}
