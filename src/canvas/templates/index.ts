import type { VecObject } from "../types";
import type { Builder } from "./helpers";
import { CLASSIC_TEMPLATES } from "./classic";
import { SOCIAL_TEMPLATES } from "./social";
import { MARKETING_1_TEMPLATES } from "./marketing1";
import { MARKETING_2_TEMPLATES } from "./marketing2";
import { BUSINESS_TEMPLATES } from "./business";
import { ECOMMERCE_TEMPLATES } from "./ecommerce";
import { EVENTS_TEMPLATES } from "./events";
import { PERSONAL_TEMPLATES } from "./personal";
import { PRINT_TEMPLATES } from "./print";
import { WEB_TEMPLATES } from "./web";
import { ENTERTAINMENT_TEMPLATES } from "./entertainment";
import { NICHE_TEMPLATES } from "./niche";

export type { PagePreset } from "./presets";
export { PRESETS, presetById } from "./presets";

export type TemplateCategory =
  | "Classic" | "Social" | "Marketing" | "Business" | "E-commerce" | "Events"
  | "Personal" | "Print" | "Web" | "Entertainment" | "Niche";

export interface Template {
  id: string;
  name: string;
  presetId: string;
  category?: TemplateCategory;
  tags?: string[];
  palette?: string[];
  build: (w: number, h: number) => VecObject[];
}

export const TEMPLATES: Template[] = [
  ...CLASSIC_TEMPLATES,
  ...SOCIAL_TEMPLATES.map((t) => ({ ...t, category: "Social" as const })),
  ...MARKETING_1_TEMPLATES.map((t) => ({ ...t, category: "Marketing" as const })),
  ...MARKETING_2_TEMPLATES.map((t) => ({ ...t, category: "Marketing" as const })),
  ...BUSINESS_TEMPLATES.map((t) => ({ ...t, category: "Business" as const })),
  ...ECOMMERCE_TEMPLATES.map((t) => ({ ...t, category: "E-commerce" as const })),
  ...EVENTS_TEMPLATES.map((t) => ({ ...t, category: "Events" as const })),
  ...PERSONAL_TEMPLATES.map((t) => ({ ...t, category: "Personal" as const })),
  ...PRINT_TEMPLATES.map((t) => ({ ...t, category: "Print" as const })),
  ...WEB_TEMPLATES.map((t) => ({ ...t, category: "Web" as const })),
  ...ENTERTAINMENT_TEMPLATES.map((t) => ({ ...t, category: "Entertainment" as const })),
  ...NICHE_TEMPLATES.map((t) => ({ ...t, category: "Niche" as const })),
];

export type { Builder };
