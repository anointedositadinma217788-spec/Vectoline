# Engine Guard Pass — completed ledger (critical + low-risk only)

Scope rule: guard fixes only, identity on valid input, no rendering-behavior changes.
Deferred as higher-risk: history-semantics rework (T7), text-frame clip baseline (T10),
shape-param canonicalization (T11), right-click auto-select gating (T12), blueprint off-by-one.

## Done
- T1 `export.ts`: `esc`/`safeId` total (non-string → safe fallback)
- T2 `export.ts`: `fin()` gate + finite x/y/w/h gate in `nodeBody`, clamped
  strokeWidth/opacity/rotation/fontSize/weight/innerRatio, try/catch asset
  metadata, non-object entries dropped in `objectsToSVG`
- T3 `types.ts` `isClosedPath` typeof guard; `text.ts` `layoutText`/`measureTextBlock`/
  `styledRuns` guards; `export.ts` + `clip.ts` text-lines `Array.isArray` guards
- T4 `doc.ts`: `normalizeText`/`normalizeObjects` coerce (non-array → [],
  non-objects dropped, finite x/y/w/h fallbacks), `applyColor` non-string,
  `updateObjects` malformed-batch guards (`commitProject` covered via normalize)
- T5 `persist.ts`: validator `JSON.stringify` try/catch; headless early-returns
  in `startAutosave`/`downloadVL`; `globalThis` timers in all flash fns
  (`doc.ts` + `persist.ts`)
- T6 `doc.ts` `nestClipSelection`: rejection/hint flashes moved out of the
  `set()` updater (nested setState gets clobbered by the outer stale merge —
  same bug class as the reorder fix; rejected-nest reasons were swallowed)
- T8 `CanvasViewport.tsx`: Esc rolls back segDrag + drops node marquee;
  nest-cancel hoisted above generic Esc rollback (was dead code); marquee
  cleared centrally in `commitDocGestures` (covers tool-switch)
- T9 `CanvasViewport.tsx`: node-tool Del with no nodes hints instead of
  falling through to whole-object delete (data loss)

## Verification (all green)
- `.tmp-verify/engine-guards-check.ts` 21/21 (garbage fixtures, identity checks)
- `.tmp-verify/export-check.ts`, `nestclip-follow-check.ts`, `reorder-repro.ts` 0 failures
- `npm run build` ✓ · `npm test` 19/19 ✓ · `npm run lint` clean on touched files ✓
