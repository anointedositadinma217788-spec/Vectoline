# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Jimoo vision

**Orion 2.0m Pro (Claude API, paid).** Set `ANTHROPIC_API_KEY` in `.env` to enable it. With the key set, auto mode leads with Claude (`claude-opus-5-5`), then OpenAI when its key is set, then the free tiers; `AI_CLAUDE_PRIMARY=false` keeps auto off Claude. New designs run at effort `medium` and edits at `low` (`CLAUDE_EFFORT_BUILD`, `CLAUDE_EFFORT_EDIT`). The shared system prompt is sent as a cached block, so repeat calls read it at the cache price. An estimated daily spend cap (`CLAUDE_DAILY_BUDGET_USD`, default 5, 0 disables) refuses further Claude calls until midnight Pacific and auto mode moves on; the model picker shows today's estimate. Refusals use the server-side fallback (`CLAUDE_FALLBACKS=false` turns it off) and never cool the provider down. All amounts are list-price estimates; the Claude Console bill is authoritative.

Set `GEMINI_API_KEY`, `GROQ_API_KEY`, or both in `.env`. `auto` prefers Gemini and falls back to Groq when Gemini is unavailable. Choosing Gemini or Groq explicitly tries that provider first, then crosses over once to the other provider for transient outages such as HTTP 5xx. Quota and rate-limit errors keep their actionable response. Provider failures are cooled down temporarily so later requests do not keep hitting a failing endpoint. When Gemini or Groq is configured, OpenAI is not tried automatically unless `AI_ALLOW_OPENAI_FALLBACK=true`; if OpenAI is the only configured key, auto uses it as the primary provider. Enable OpenAI fallback only if you accept possible charges.

The browser sends a JPEG preview for `Review & improve` and explicit visual-inspection requests on a populated canvas. Routine builds and edits use the compact vector summary instead, reducing image encoding work and vision-token use. Previews are limited to a 1536px longest edge and 1 MB, validated by the server, sent only with that request, and never stored in session history. Auto uses at most two providers per turn. `Review & improve` is one visual review request; Jimoo can return no actions when it finds no concrete issue. Normal vector actions keep the existing 60-operation project cap and group into one undo.

Vision model defaults are `gemini-3.1-flash-lite` and `qwen/qwen3.8-27b`. Set `GEMINI_VISION_MODEL` or `GROQ_VISION_MODEL` to override them. Provider quotas are project- and model-specific and can change; the app uses upstream `Retry-After` information when available and does not claim an exact remaining free quota.
