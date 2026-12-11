// evaluation/technical.ts — the pass/fail half of evaluation (PDF §07): the
// existing quality gate, plus content coverage (every required fact is on the
// page) and the solver's own verdict (a column that did not fit).
import { gateDesign, type GateIssue } from "../../gate";
import { fontDef } from "../../../canvas/text";
import type { TextObj, VecObject } from "../../../canvas/types";
import type { Blueprint } from "../blueprint/schema";
import { requiredTexts } from "../layout/constraints";
import type { Rendered } from "../layout/grammar";

export interface Technical {
  pass: boolean;
  errors: GateIssue[];
  warnings: GateIssue[];
  missing: string[];
  unknownFonts: string[];
  overflow: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s ]+/g, " ").trim();

export function technicalCheck(objects: VecObject[], page: { w: number; h: number }, bp: Blueprint, r?: Rendered): Technical {
  const issues = gateDesign(objects, page);
  const texts = objects.filter((o): o is TextObj => o.kind === "text");
  const all = norm(texts.map((t) => t.text).join(" \n "));
  const missing = requiredTexts(bp).filter((s) => !all.includes(norm(s)));
  const unknownFonts = [...new Set(texts.map((t) => t.fontFamily).filter((f) => !fontDef(f)))];
  const overflow = !!r && r.columns.some((c) => !c.fits);
  const errors = issues.filter((i) => i.severity === "error");
  return { pass: !errors.length && !missing.length && !unknownFonts.length && !overflow, errors, warnings: issues.filter((i) => i.severity === "warn"), missing, unknownFonts, overflow };
}
