export interface PagePreset {
  id: string;
  name: string;
  w: number;
  h: number;
  group: "Print" | "Social" | "Web";
}

export const PRESETS: PagePreset[] = [
  { id: "a3", name: "A3", w: 1123, h: 1587, group: "Print" },
  { id: "a4", name: "A4", w: 794, h: 1123, group: "Print" },
  { id: "a5", name: "A5", w: 559, h: 794, group: "Print" },
  { id: "letter", name: "US Letter", w: 816, h: 1056, group: "Print" },
  { id: "flyer", name: "Flyer", w: 630, h: 891, group: "Print" },
  { id: "bizcard", name: "Business card", w: 336, h: 192, group: "Print" },
  { id: "poster", name: "Poster", w: 1587, h: 2245, group: "Print" },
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

export function presetById(id: string): PagePreset | undefined {
  return PRESETS.find((p) => p.id === id);
}
