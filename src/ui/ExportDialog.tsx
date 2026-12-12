import { useEffect, useRef, useState } from "react";
import { deliverFile, fitRasterScale, rasterAreaLimit, takePendingDelivery } from "../canvas/deliver";
import { flashStatus, useDoc } from "../store/doc";
import {
  clampQuality,
  downloadPDF,
  downloadRaster,
  downloadSVG,
  effectiveDpi,
  exportFileName,
  pdfPage,
  printFileName,
  scaleForDpiOf,
  type RasterScale,
} from "../canvas/export";
import { DPI_CHOICES, presetDim, recommendedDpi } from "../canvas/printSize";
import { physicalPage, withPrint } from "../canvas/templates/presets";
import { rangeFill } from "./rangeFill";

type Format = "png" | "jpeg" | "pdf" | "svg";

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const page = useDoc((s) => s.page);
  const [format, setFormat] = useState<Format>("png");
  const [scale, setScale] = useState<RasterScale>(2);
  // print pages export by dpi at their real size (a 5×5 ft flex at 100 dpi)
  const phys = physicalPage(page);
  const isPrint = !!phys.print;
  const [dpi, setDpi] = useState<number>(() => recommendedDpi(phys.w, phys.h));
  const sizeText = presetDim(withPrint(page));
  const [transparent, setTransparent] = useState(false);
  const [quality, setQuality] = useState(92);
  const [pdfVector, setPdfVector] = useState(false);
  const [svgOutline, setSvgOutline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // the share sheet needed a fresh tap (the export outlived the first one)
  const [ready, setReady] = useState<{ blob: Blob; name: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // closing mid-export cancels it: the work may finish in the background,
  // but the file is dropped instead of downloading out of nowhere
  const cancel = () => {
    abortRef.current?.abort();
    onClose();
  };
  const close = () => {
    if (busy) cancel();
    else onClose();
  };
  useEffect(() => {
    // capture phase + stopImmediatePropagation: the canvas registers a
    // window keydown listener too. Esc used to close the dialog AND clear the
    // selection behind it; Delete/arrows/Ctrl+Z/D still edited the hidden
    // canvas. The dialog is modal: no key reaches the canvas. Default actions
    // (Tab, Enter/Space on buttons) are untouched.
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const ext = format === "jpeg" ? "jpg" : format;
  const preview =
    isPrint && format !== "svg" && !(format === "pdf" && pdfVector)
      ? format === "pdf" ? `untitled-${pdfPage(page).name}-${Math.round(effectiveDpi(page, dpi))}dpi.pdf` : printFileName(ext, page, effectiveDpi(page, dpi))
      : format === "pdf" && pdfVector && isPrint ? `untitled-${pdfPage(page).name}-vector.pdf`
      : format === "svg"
      ? `untitled-${Math.round(page.w)}x${Math.round(page.h)}.svg`
      : format === "pdf" && pdfVector
        ? `untitled-${Math.round(page.w)}x${Math.round(page.h)}-vector.pdf`
        : fitRasterScale(page.w, page.h, scale, rasterAreaLimit()) < scale
          ? `untitled-${Math.round(page.w * fitRasterScale(page.w, page.h, scale, rasterAreaLimit()))}x${Math.round(page.h * fitRasterScale(page.w, page.h, scale, rasterAreaLimit()))}.${ext}`
          : exportFileName(ext, page, scale);
  // what this device can actually encode (phones: ~16M px)
  const askedScale = isPrint ? scaleForDpiOf(page, dpi) : scale;
  const effScale = fitRasterScale(page.w, page.h, askedScale, rasterAreaLimit());
  const reduced = effScale < askedScale * 0.999;
  const pxW = Math.round(page.w * effScale);
  const pxH = Math.round(page.h * effScale);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const ac = new AbortController();
    abortRef.current = ac;
    takePendingDelivery(); // a file parked by an earlier run must not answer for this one
    try {
      const st = useDoc.getState();
      if (format === "svg") {
        await downloadSVG(st.objects, st.page, { transparent, outlineText: svgOutline, signal: ac.signal });
      } else if (format === "pdf") {
        await downloadPDF(st.objects, st.page, { scale, ...(isPrint ? { dpi } : {}), vector: pdfVector, signal: ac.signal });
      } else {
        await downloadRaster(st.objects, st.page, {
          format,
          scale,
          ...(isPrint ? { dpi } : {}),
          transparent: format === "png" && transparent,
          quality: format === "jpeg" ? clampQuality(quality / 100) : undefined,
          signal: ac.signal,
        });
      }
      if (ac.signal.aborted) return;
      const waiting = takePendingDelivery();
      if (waiting) {
        setReady(waiting);
        return;
      }
      onClose();
    } catch (e) {
      if (ac.signal.aborted) return;
      const msg = e instanceof Error ? e.message : "export failed";
      setError(msg);
      flashStatus(msg, 3000);
    } finally {
      setBusy(false);
    }
  };
  const shareReady = async () => {
    if (!ready) return;
    const out = await deliverFile(ready.blob, ready.name);
    if (out === "needs-tap") {
      setReady(takePendingDelivery());
      return;
    }
    setReady(null);
    onClose();
  };

  return (
    <>
      <div className="vl-export-scrim" onClick={close} />
      <div className="vl-export" role="dialog" aria-modal="true" aria-label="Export design">
        <div className="vl-export-title">
          Export <span className="vl-menu-note">{isPrint ? `prints at ${sizeText}` : `${page.w}×${page.h}`}</span>
        </div>

        <div className="vl-menu-group">Format</div>
        <div className="vl-export-formats">
          {(["png", "jpeg", "pdf", "svg"] as Format[]).map((f) => (
            <button
              key={f}
              className={`vl-size-btn${format === f ? " active" : ""}`}
              onClick={() => setFormat(f)}
              aria-pressed={format === f}
            >
              {f === "jpeg" ? "JPEG" : f.toUpperCase()}
            </button>
          ))}
        </div>

        {!(format === "svg" || (format === "pdf" && pdfVector)) ? (
          <>
            <div className="vl-menu-group">{isPrint ? "Print resolution" : "Resolution"}</div>
            {isPrint ? (
            <div className="vl-export-formats">
              {DPI_CHOICES.map((d) => (
                <button
                  key={d}
                  className={`vl-size-btn${dpi === d ? " active" : ""}`}
                  onClick={() => setDpi(d)}
                  aria-pressed={dpi === d}
                  title={`${Math.round(phys.w * d)}×${Math.round(phys.h * d)} px${d === recommendedDpi(phys.w, phys.h) ? " · recommended for this size" : ""}`}
                >
                  {d} dpi{d === recommendedDpi(phys.w, phys.h) ? " ★" : ""}
                </button>
              ))}
            </div>
            ) : (
            <div className="vl-export-formats">
              {([1, 2, 3] as RasterScale[]).map((s) => (
                <button
                  key={s}
                  className={`vl-size-btn${scale === s ? " active" : ""}`}
                  onClick={() => setScale(s)}
                  aria-pressed={scale === s}
                  title={`${Math.round(page.w * s)}×${Math.round(page.h * s)} px`}
                >
                  {s}X
                </button>
              ))}
            </div>
            )}
            <div className="vl-menu-note" style={{ padding: "2px 10px" }}>
              {pxW}×{pxH} px{isPrint && ` · ${sizeText} at ${Math.round(effectiveDpi(page, dpi))} dpi`}
              {reduced && <span style={{ display: "block" }}>reduced to fit this device's image limit</span>}
            </div>
          </>
        ) : (
          <div className="vl-menu-note" style={{ padding: "2px 10px" }}>
            Vector output — sharp at any size{isPrint && format === "pdf" && ` · page size ${sizeText}`}
          </div>
        )}

        <div className="vl-menu-sep" />
        <div className="vl-export-row">
          <span>
            Transparent background
            <span className="vl-menu-note" style={{ display: "block" }}>
              {format === "png" || format === "svg"
                ? "removes the white page behind your design"
                : "PNG/SVG only — JPEG/PDF have no transparency"}
            </span>
          </span>
          <button
            role="switch"
            aria-checked={transparent}
            aria-label="Transparent background"
            disabled={format !== "png" && format !== "svg"}
            className={`vl-switch${transparent && (format === "png" || format === "svg") ? " on" : ""}`}
            onClick={() => setTransparent((v) => !v)}
          >
            <i />
          </button>
        </div>

        {format === "svg" && (
          <div className="vl-export-row">
            <span>
              Outline text
              <span className="vl-menu-note" style={{ display: "block" }}>
                letters become paths — opens anywhere without the fonts, but the
                text is no longer editable
              </span>
            </span>
            <button
              role="switch"
              aria-checked={svgOutline}
              aria-label="Outline text"
              className={`vl-switch${svgOutline ? " on" : ""}`}
              onClick={() => setSvgOutline((v) => !v)}
            >
              <i />
            </button>
          </div>
        )}

        {format === "pdf" && (
          <div className="vl-export-row">
            <span>
              Vector PDF
              <span className="vl-menu-note" style={{ display: "block" }}>
                sharp at any zoom, smaller file — text is outlined with the
                exact fonts; drop shadows need the raster PDF (switch off)
              </span>
            </span>
            <button
              role="switch"
              aria-checked={pdfVector}
              aria-label="Vector PDF"
              className={`vl-switch${pdfVector ? " on" : ""}`}
              onClick={() => setPdfVector((v) => !v)}
            >
              <i />
            </button>
          </div>
        )}

        {format === "jpeg" && (
          <>
            <div className="vl-menu-group">QUALITY — {quality}%</div>
            <input
              className="vl-export-quality"
              type="range"
              min={50}
              max={100}
              value={quality}
              style={rangeFill(quality, 50, 100)}
              onChange={(e) => setQuality(Number(e.target.value))}
              aria-label="JPEG quality"
            />
          </>
        )}

        {error && <div className="vl-export-error">{error}</div>}

        <div className="vl-menu-sep" />
        <div className="vl-menu-note" style={{ padding: "2px 10px 6px" }}>{preview}</div>
        <div className="vl-export-actions">
          <button className="vl-btn" onClick={cancel}>
            Cancel
          </button>
          {ready ? (
            <button className="vl-btn primary" onClick={() => void shareReady()}>
              Save / Share
            </button>
          ) : (
            <button className="vl-btn primary" onClick={run} disabled={busy}>
              {busy ? "Working…" : "Export"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
