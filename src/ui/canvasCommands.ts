// canvasCommands.ts — the button → canvas bridge for commands that only the
// viewport can run (it owns the live bezier, the text editor, the node
// selection and the context menu). Same CustomEvent pattern as the options
// bar's `vl:node-op` and `vl:import-image`. Touch chrome (TouchActions,
// ZoomPill, the phone contextual bar) and the options bar dispatch; the
// viewport listens and no-ops when the command does not apply.
export type CanvasCmd =
  | "finishPath" // bezier: finish the live path open
  | "closePath" // bezier: close the live path
  | "cancelPath" // bezier: drop the live path
  | "zoomIn"
  | "zoomOut"
  | "fitPage"
  | "more" // open the context menu for the selection (or the canvas)
  | "beneath" // select the next object beneath the selection (Alt-click)
  | "textDone" // commit the live text edit
  | "textSelectWord"
  | "textSelectAll"
  | "deleteNodes"
  | "selectAllNodes";

export const CANVAS_CMD_EVENT = "vl:canvas-cmd";

export function sendCanvasCmd(cmd: CanvasCmd) {
  window.dispatchEvent(new CustomEvent<CanvasCmd>(CANVAS_CMD_EVENT, { detail: cmd }));
}
