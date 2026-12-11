// When does Jimoo send the canvas image? Orion 2.0m Pro (Claude) sees it from
// round 1 of an edit; the free brains keep round 1 text-only.
// Run: node --import ./bench/loader.mjs bench/check-vision.ts
import { wantsOptionalPreview } from "../src/ai/client.ts";

let failed = 0;
const check = (n: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}`);
  if (!ok) failed++;
};

check("explicit Claude pick: round-1 edit sends an optional image", wantsOptionalPreview("claude", "openai", 5, 1, false));
check("auto while the server serves Claude: sends it", wantsOptionalPreview("auto", "claude", 5, 1, false));
check("no stored pick counts as auto", wantsOptionalPreview(undefined, "claude", 5, 1, false));
check("auto while the server serves OpenAI: stays text-only", !wantsOptionalPreview("auto", "openai", 5, 1, false));
check("explicit free brain: stays text-only", !wantsOptionalPreview("gemini", "claude", 5, 1, false));
check("empty canvas (new design): nothing to see", !wantsOptionalPreview("claude", "claude", 0, 1, false));
check("round 2 already sends a required image", !wantsOptionalPreview("claude", "claude", 5, 2, false));
check("a required image is never downgraded to optional", !wantsOptionalPreview("claude", "claude", 5, 1, true));

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
