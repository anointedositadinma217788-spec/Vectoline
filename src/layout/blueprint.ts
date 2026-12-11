import type { Page } from "../store/doc";

export interface LayoutBlueprint {
  columns: number;
  gutter: number;
  margin: number;
  baseline: number;
  visible: boolean;
}

export interface BlueprintGeometry {
  safe: { x: number; y: number; w: number; h: number };
  columns: { x: number; w: number }[];
  baselines: number[];
}

export function defaultLayoutBlueprint(page: Page): LayoutBlueprint {
  const margin = Math.round(Math.min(page.w, page.h) * 0.06);
  const isCard = page.presetId === "bizcard";
  const isSquare = page.w === page.h || page.presetId === "sq";
  return {
    columns: isCard ? 3 : isSquare ? 3 : 4,
    gutter: Math.max(8, Math.round(page.w * 0.025)),
    margin,
    baseline: 8,
    visible: false,
  };
}

export function normalizeLayoutBlueprint(value: unknown, page: Page): LayoutBlueprint {
  const fallback = defaultLayoutBlueprint(page);
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const raw = value as Record<string, unknown>;
  const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const columns = finite(raw.columns) ? Math.round(Math.min(12, Math.max(1, raw.columns))) : fallback.columns;
  const margin = finite(raw.margin)
    ? Math.round(Math.min(Math.min(page.w, page.h) * 0.4, Math.max(0, raw.margin)))
    : fallback.margin;
  const safeW = Math.max(0, page.w - margin * 2);
  const maxGutter = columns > 1 ? safeW / (columns * 2) : 0;
  return {
    columns,
    gutter: finite(raw.gutter) ? Math.round(Math.min(maxGutter, Math.max(0, raw.gutter))) : Math.min(fallback.gutter, maxGutter),
    margin,
    baseline: finite(raw.baseline) ? Math.round(Math.min(256, Math.max(0, raw.baseline))) : fallback.baseline,
    visible: typeof raw.visible === "boolean" ? raw.visible : fallback.visible,
  };
}

export function blueprintGeometry(page: Page, input: LayoutBlueprint): BlueprintGeometry {
  const layout = normalizeLayoutBlueprint(input, page);
  const margin = Math.min(layout.margin, Math.min(page.w, page.h) * 0.4);
  const safe = {
    x: -page.w / 2 + margin,
    y: -page.h / 2 + margin,
    w: Math.max(0, page.w - margin * 2),
    h: Math.max(0, page.h - margin * 2),
  };
  const columnsCount = layout.columns;
  const gutter = Math.min(layout.gutter, columnsCount > 1 ? safe.w / (columnsCount - 1) : 0);
  const columnW = Math.max(0, (safe.w - gutter * (columnsCount - 1)) / columnsCount);
  const columns = Array.from({ length: columnsCount }, (_, i) => ({
    x: safe.x + i * (columnW + gutter),
    w: columnW,
  }));
  const baselines: number[] = [];
  if (layout.baseline > 0) {
    // cap only guards runaway counts: tall posters need ~260 baselines
    const count = Math.min(2000, Math.floor(safe.h / layout.baseline));
    for (let i = 1; i < count; i++) baselines.push(safe.y + i * layout.baseline);
  }
  return { safe, columns, baselines };
}
