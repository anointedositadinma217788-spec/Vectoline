// Jimoo Studio (Jimoo 3 Phase 2): design new pages by writing a kit program.
// run.ts orchestrates, commit.ts lands it on the canvas as one undo step,
// trigger.ts decides when Studio takes a turn. The QuickJS sandbox and the
// critique rasteriser load lazily on the first Studio turn.
export { runStudio, studioCheck, studioShouldFallback } from "./run";
export type { StudioDeps, StudioEditBase, StudioFailure, StudioFailureKind, StudioImage, StudioOptions, StudioPage, StudioResult, StudioStage, StudioSuccess } from "./run";
export { beginStudioCommit, replaceProgramObjects, type StudioCommit } from "./commit";
export { shouldUseStudio, studioRoute, editNeedsStudio, type StudioRoute, studioBrain, type StudioBrain, isClaudeBrain, canvasLooksEmpty, noteStudioUnavailable, resetStudioCooldown, type StudioTrigger } from "./trigger";
export { studioBase, inferTag, tagOfId, isProgramObject, type StudioBase } from "./base";
export { handChanges, describeSelection, keptEditIssues, type HandChanges } from "./diff";

/** Chat messages keep the program for later edits (Phase 4), size-capped. */
export const MAX_STORED_PROGRAM = 60 * 1024;

/** Timeline step for a stage: Designing · Checking · Polishing (an edit:
 *  Reading · Editing · Checking · Polishing). */
export const STUDIO_STEPS = ["Designing", "Checking", "Polishing"] as const;
export const STUDIO_EDIT_STEPS = ["Reading", "Editing", "Checking", "Polishing"] as const;
export function studioPhase(stage: import("./run").StudioStage, kind: "generate" | "edit" = "generate"): { i: number; n: number; label: string; steps: string[] } {
  if (kind === "edit") {
    const steps = [...STUDIO_EDIT_STEPS];
    switch (stage) {
      case "reading": return { i: 1, n: 4, label: "Reading the design…", steps };
      case "editing":
      case "designing": return { i: 2, n: 4, label: "Editing the code…", steps };
      case "checking": return { i: 3, n: 4, label: "Checking…", steps };
      case "fixing": return { i: 3, n: 4, label: "Fixing…", steps };
      case "polishing": return { i: 4, n: 4, label: "Polishing…", steps };
    }
  }
  const steps = [...STUDIO_STEPS];
  switch (stage) {
    case "reading":
    case "editing":
    case "designing": return { i: 1, n: 3, label: "Designing…", steps };
    case "checking": return { i: 2, n: 3, label: "Checking…", steps };
    case "fixing": return { i: 2, n: 3, label: "Fixing…", steps };
    case "polishing": return { i: 3, n: 3, label: "Polishing…", steps };
  }
}
