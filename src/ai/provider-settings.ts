// provider-settings.ts — persists the brain choice (claude/openai/gemini/nvidia/groq/auto).
export type ProviderChoice = "auto" | "claude" | "gemini" | "nvidia" | "groq" | "openai";

const KEY = "gimoo.ai.provider";

export function getStoredProvider(): ProviderChoice {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === "claude" || raw === "gemini" || raw === "groq" || raw === "nvidia" || raw === "openai" || raw === "auto") return raw;
  } catch {
    // private mode: fall through
  }
  return "auto";
}

export function storeProvider(p: ProviderChoice) {
  try {
    localStorage.setItem(KEY, p);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Product names for the brains. The UI never shows vendor names or model ids;
// server notes ("Gemini is cooling down; Groq handled…") are rewritten
// through brandText() before they reach the chat.
// ---------------------------------------------------------------------------
export interface ModelInfo { name: string; blurb: string }

export const MODELS: Record<ProviderChoice, ModelInfo> = {
  auto: { name: "Orion Auto", blurb: "Picks the best available model" },
  claude: { name: "Orion 2.0m Pro", blurb: "Most capable · sees your canvas · paid" },
  gemini: { name: "Orion 1.5m", blurb: "Smartest · sees your canvas" },
  // NVIDIA NIM free trial (name is a placeholder until the user picks one)
  nvidia: { name: "Orion Nova", blurb: "Free · designs in Studio" },
  groq: { name: "Orion 1.0m", blurb: "Fastest replies" },
  openai: { name: "Orion Pro", blurb: "Premium · may use paid credits" },
};

export function modelName(p: string | null | undefined): string {
  return (p && MODELS[p as ProviderChoice]?.name) || "Orion";
}

/** Rewrite vendor names and raw model ids in user-facing text. */
export function brandText(text: string | null | undefined): string {
  if (!text) return "";
  return String(text)
    .replace(/\b(?:gemini|gpt|qwen|llama|openai\/gpt|meta-llama|claude|nvidia\/|nemotron|minimax)[\w./:-]*\d[\w./:-]*/gi, "") // raw model ids
    .replace(/\bGemini\b/gi, MODELS.gemini.name)
    .replace(/\bGroq\b/gi, MODELS.groq.name)
    .replace(/\bNVIDIA\b/gi, MODELS.nvidia.name)
    .replace(/\bOpenAI\b/gi, MODELS.openai.name)
    .replace(/\b(?:Claude|Anthropic)\b/gi, MODELS.claude.name)
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
