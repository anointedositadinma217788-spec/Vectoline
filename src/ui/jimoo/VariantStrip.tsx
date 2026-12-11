// VariantStrip — free design alternatives under a compose reply (Pillar F).
// Thumbnails are compiled locally from the same spec (no provider call);
// clicking one swaps the composition in a single undo step.
import { useMemo, useState } from "react";
import { compileCompose } from "../../layout/compose";
import type { Variant } from "../../layout/variants";
import { objectsToSVG } from "../../canvas/export";
import { applyAgentActions } from "../../ai/actions";
import { useDoc, historyAnchor, squashSince } from "../../store/doc";

function thumb(v: Variant, page: { w: number; h: number; presetId?: string }): string {
  try {
    const svg = objectsToSVG(compileCompose(v.spec, page), page as never);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return "";
  }
}

export default function VariantStrip({ variants }: { variants: Variant[] }) {
  const page = useDoc((s) => s.page);
  const [picked, setPicked] = useState<number | null>(null);
  const thumbs = useMemo(() => variants.map((v) => thumb(v, page)), [variants, page]);
  const apply = (k: number) => {
    const anchor = historyAnchor();
    const n = applyAgentActions([{ op: "compose", ...variants[k].spec }], { strict: false, projectIds: new Set() });
    if (n > 0) {
      // one Ctrl+Z restores the previous composition
      squashSince(anchor);
      setPicked(k);
    }
  };
  const box = 64;
  const scale = box / Math.max(page.w, page.h);
  return (
    <div className="jm-palcard" style={{ gap: 6 }}>
      <span className="jm-palcard-tag">Try a variation (free)</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {variants.map((v, k) =>
          thumbs[k] ? (
            <button
              key={v.label}
              type="button"
              onClick={() => apply(k)}
              title={`Switch to: ${v.label} — one undo restores`}
              aria-label={`Apply variation: ${v.label}`}
              style={{
                padding: 2,
                border: picked === k ? "2px solid var(--cyan)" : "1px solid var(--line)",
                borderRadius: 6,
                background: "transparent",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
              }}
            >
              <img src={thumbs[k]} alt="" width={Math.round(page.w * scale)} height={Math.round(page.h * scale)} style={{ display: "block", borderRadius: 3 }} />
              <span style={{ fontSize: 9, opacity: 0.7, maxWidth: box + 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.label}</span>
            </button>
          ) : null
        )}
      </div>
    </div>
  );
}
