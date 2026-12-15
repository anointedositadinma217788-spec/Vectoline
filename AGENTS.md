# AGENTS.md — working rules for any AI agent in this repo

These rules exist because agents hallucinate when nothing forces them to
prove things. Follow them every task, no exceptions.

## Evidence before claims
- Read the actual files before describing or editing them. Cite `path:line`
  for factual claims about the codebase.
- Never invent URLs, API shapes, model names, prices, or config fields.
  If you don’t know, say so and check (docs, code, CLI `--help`) or ask.
- Distinguish “verified” (ran it, saw output) from “suspected” (inferred).

## Plan, slice, verify, commit
- Big task? Plan first (tasks in `tasks/`, don’t overwrite an unfinished
  plan for different work). Then implement in thin vertical slices.
- After **each** slice run the gates and show the output:
  - `npm run build`
  - `npm run lint`
  - `npm run check:ai` (the bench suite; add new checks here)
  - `npm test` — note: 4 provider-routing tests fail locally *only* when
    real API keys are in the environment; verify against a clean env
    before blaming code.
- Never declare done on a slice whose gate you didn’t run. Re-running the
  same command on unchanged code adds nothing — don’t.
- Commit per slice with a descriptive message. Keep changes reviewable.

## Repo conventions (learned the hard way)
- Effects/rendering: single-source helpers in `src/canvas/paint.ts` are
  shared by canvas + export + raster. Don’t fork per-surface logic.
- Sanitizers exist in triplicate by design (client `types.ts`, load
  normalization in `store/doc.ts`, server `server/tools.js`). A new field
  must land in all relevant places or it silently disappears.
- On-canvas overlays inside `.vl-canvas` MUST carry `data-ui=""` and
  `onPointerDown` stopPropagation (see ZoomPill/HistoryPill) or the
  canvas gesture layer will steal their drags.
- Secrets: tokens/env values never go in committed files. Config may only
  reference `{env:NAME}`. `.env*` is git-ignored and Vercel-ignored.

## Deploying to Vercel (production = `vectoline` project)
- Production is deployed from the sibling copy `../vecoline vercel_exp`,
  NOT from this folder. That copy has deliberate adaptations (stateless
  `server/app.js` + `api/router.js`, device-local sessions) — preserve
  them; never blind-copy this repo over it.
- Flow: backup changed files → targeted sync → `npm ci` + build there →
  focused checks → `vercel deploy` (preview) → verify READY/files/health
  → production redeploy from the preview snapshot → verify all aliases
  (`vectoline.vercel.app`, `vectorline-studio.vercel.app`) + `/api/health`.
- Production is never touched before preview verification passes.

## Ask the user when…
- The target is ambiguous (which project/repo/branch, public vs private).
- The next step is destructive or hard to reverse (force-push, overwrite
  un-backed-up files, delete).
- Credentials/permissions are needed from their accounts.

## Debugging
- Reproduce/localize before fixing. State hypotheses, test them, report
  which survived. Fix root cause, add a regression check that fails
  without the fix (bench checks in `bench/check-*.ts` are the pattern).
