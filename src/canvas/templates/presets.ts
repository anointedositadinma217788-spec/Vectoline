import { pageForPrint, physicalOf, type PrintSize, type PrintUnit } from "../printSize";

export interface PagePreset {
  id: string;
  name: string;
  w: number;
  h: number;
  group: "Print" | "Large" | "Social" | "Web";
  /** what it measures on paper (print + large formats) */
  print?: PrintSize;
}

/** a print preset whose canvas follows from its physical size */
const sized = (id: string, name: string, w: number, h: number, unit: PrintUnit, group: "Print" | "Large"): PagePreset => ({
  id, name, group, ...pageForPrint(w, h, unit),
});

// Existing presets keep their pixel sizes (templates, the AI and saved
// projects are keyed on them) and now say what they measure on paper.
export const PRESETS: PagePreset[] = [
  { id: "a3", name: "A3", w: 1123, h: 1587, group: "Print", print: { w: 29.7, h: 42, unit: "cm" } },
  { id: "a4", name: "A4", w: 794, h: 1123, group: "Print", print: { w: 21, h: 29.7, unit: "cm" } },
  { id: "a5", name: "A5", w: 559, h: 794, group: "Print", print: { w: 14.8, h: 21, unit: "cm" } },
  sized("a6", "A6", 10.5, 14.8, "cm", "Print"),
  { id: "letter", name: "US Letter", w: 816, h: 1056, group: "Print", print: { w: 8.5, h: 11, unit: "in" } },
  { id: "flyer", name: "Flyer", w: 630, h: 891, group: "Print", print: { w: 14.8, h: 21, unit: "cm" } },
  { id: "bizcard", name: "Business card", w: 336, h: 192, group: "Print", print: { w: 3.5, h: 2, unit: "in" } },
  sized("invite", "Invitation", 5, 7, "in", "Print"),
  { id: "poster", name: "Poster", w: 1587, h: 2245, group: "Print", print: { w: 42, h: 59.4, unit: "cm" } },
  sized("poster18", "Poster 18×24", 18, 24, "in", "Print"),
  sized("poster24", "Poster 24×36", 24, 36, "in", "Print"),
  // flex & banners: sold by the foot (researched: Lagos printers list
  // 2×3, 3×4, 4×5, 6×5 ft + custom; roll-ups are ~33×79 in)
  sized("flex2x3", "Flex 2×3 ft", 2, 3, "ft", "Large"),
  sized("flex3x4", "Flex 3×4 ft", 3, 4, "ft", "Large"),
  sized("flex4x6", "Flex 4×6 ft", 4, 6, "ft", "Large"),
  sized("flex5x5", "Flex 5×5 ft", 5, 5, "ft", "Large"),
  sized("banner6x3", "Banner 6×3 ft", 6, 3, "ft", "Large"),
  sized("banner8x4", "Banner 8×4 ft", 8, 4, "ft", "Large"),
  sized("banner10x4", "Banner 10×4 ft", 10, 4, "ft", "Large"),
  sized("rollup", "Roll-up banner", 33, 79, "in", "Large"),
  sized("backdrop", "Backdrop 8×8 ft", 8, 8, "ft", "Large"),
  { id: "sq", name: "Square post", w: 1080, h: 1080, group: "Social" },
  { id: "portrait", name: "Portrait post", w: 1080, h: 1350, group: "Social" },
  { id: "story", name: "Story / Reel", w: 1080, h: 1920, group: "Social" },
  { id: "yt", name: "YouTube thumb", w: 1280, h: 720, group: "Social" },
  { id: "xhead", name: "X header", w: 1500, h: 500, group: "Social" },
  { id: "fbcover", name: "FB cover", w: 851, h: 315, group: "Social" },
  { id: "link", name: "Link preview", w: 1200, h: 630, group: "Social" },
  { id: "hd", name: "HD 16:9", w: 1920, h: 1080, group: "Web" },
  { id: "logo", name: "Logo master", w: 1200, h: 1200, group: "Web" },
];

export const PRESET_GROUPS = ["Print", "Large", "Social", "Web"] as const;
export const GROUP_LABEL: Record<PagePreset["group"], string> = {
  Print: "Print", Large: "Flex & banners", Social: "Social", Web: "Web",
};

export function presetById(id: string): PagePreset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** The page record a preset creates. */
export function presetPage(p: PagePreset): { w: number; h: number; name: string; presetId: string; print?: PrintSize } {
  return { w: p.w, h: p.h, name: p.name, presetId: p.id, ...(p.print ? { print: { ...p.print } } : {}) };
}

/** What a page measures on paper: its own print record, else its preset's
 *  (pages made before print sizes existed), else px / 96. */
export function physicalPage(page: { w: number; h: number; presetId?: string; print?: PrintSize }) {
  return physicalOf({ ...page, print: page.print ?? (page.presetId ? presetById(page.presetId)?.print : undefined) });
}

/** The page with its print record filled in from the preset when missing. */
export function withPrint<T extends { w: number; h: number; presetId?: string; print?: PrintSize }>(page: T): T {
  const ph = physicalPage(page);
  return ph.print ? { ...page, print: ph.print } : page;
}
