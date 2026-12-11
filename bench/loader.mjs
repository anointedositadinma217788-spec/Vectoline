// Bench loader: run the app's TS headless under plain node.
//  - extensionless relative imports resolve to .ts (vite does this in-app)
//  - polygon-clipping is CJS; node can't see its named exports, so serve a
//    tiny ESM shim that re-exports them from the default export.
import { register } from "node:module";
register(new URL("./loader-hooks.mjs", import.meta.url));
// history shares objects with the live canvas: freeze them so any in-place
// edit in app code throws here instead of silently rewriting undo
globalThis.__VL_FREEZE_HISTORY__ = true;
