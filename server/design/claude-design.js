// ============================================================================
// claude-design.js — one Claude call for Jimoo 3 design programs
// (tasks/plan-2026-11-05-jimoo-3.md §5). Shared by the Phase 1 bench and the
// future /api/design route.
//
//   designCall(client, { messages, effort, maxTokens, signal })
//     -> { text, content, usage, costUsd, model, servedByFallback, truncated }
//
// Contract (same as server/claude.js for Opus 5.5): no `thinking`/temperature
// (adaptive thinking is always on), explicit output_config.effort, the
// byte-identical system prompt in ONE cached block, server-side refusal
// fallbacks, streaming (programs + thinking can be long). `content` is the
// assistant's full block list — append it unchanged on the next turn so
// thinking blocks stay valid (preserved thinking).
// ============================================================================
import { CLAUDE_FALLBACK_BETA, claudeConfig, claudeCostUsd, readClaudeMessage } from "../claude.js";
import { designSystem } from "./prompt.js";

export async function designCall(client, { messages, effort = "high", maxTokens = 32000, signal } = {}) {
  const cfg = claudeConfig();
  const body = {
    model: cfg.model,
    max_tokens: maxTokens,
    system: [{ type: "text", text: designSystem(), cache_control: { type: "ephemeral" } }],
    messages,
    output_config: { effort },
  };
  if (cfg.fallbacks) {
    body.betas = [CLAUDE_FALLBACK_BETA];
    body.fallbacks = "default";
  }
  const msg = await client.beta.messages.stream(body, signal ? { signal } : undefined).finalMessage();
  const read = readClaudeMessage(msg);
  return {
    text: read.text,
    content: msg.content,
    usage: read.usage,
    costUsd: claudeCostUsd(read.usage, cfg),
    model: read.model,
    servedByFallback: read.servedByFallback,
    truncated: read.truncated,
  };
}
