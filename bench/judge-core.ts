// bench/judge-core.ts — the visual judge (rubric + one Gemini call), shared by
// bench/judge.ts and bench/design-code.ts so every score uses the same ruler.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

function loadEnv() {
  const f = path.join(process.cwd(), ".env");
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

const KEY = (process.env.GEMINI_API_KEY || "").trim();
// One judge model for every run, or scores are not comparable. gemini-3.5-flash
// is only 20 free requests/day/project (measured 2026-10-07), so the judge uses
// the separate gemini-3.1-flash-lite pool.
export const MODEL = (process.env.BENCH_JUDGE_MODEL || "gemini-3.1-flash-lite").trim();

export const RUBRIC = `You are a strict senior art director grading one design for a design-tool benchmark.
Grade ONLY what is visible. Score each criterion 1-10 (10 = portfolio-grade professional work, 5 = acceptable amateur, 1 = broken):
- hierarchy: one clear focal point, obvious reading order, sizes/weights that rank information
- layout: grid, alignment, margins, spacing rhythm, use of negative space, balance
- typography: font choice and pairing, scale contrast, line length, legibility, no awkward wraps/collisions
- color: purposeful palette, contrast, harmony, appropriate to the brief's tone
- briefFit: communicates the brief's purpose to its audience; required facts are present and findable
- polish: looks finished and intentional (no stray, clipped, overlapping, or placeholder-looking elements)
Then "overall" 1-10: your holistic grade (not an average). Be calibrated: simple-but-clean amateur work is 4-6; reserve 8+ for designs that would pass at an agency.
Return ONE JSON object: {"hierarchy":n,"layout":n,"typography":n,"color":n,"briefFit":n,"polish":n,"overall":n,"critique":"<=200 chars: the single biggest problem"}`;

export interface Verdict {
  hierarchy: number;
  layout: number;
  typography: number;
  color: number;
  briefFit: number;
  polish: number;
  overall: number;
  critique: string;
  model: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function askJudge(png: string, brief: string, model = MODEL, tries = 0): Promise<Verdict | { error: string }> {
  if (!KEY) return { error: "no GEMINI_API_KEY" };
  const data = readFileSync(png).toString("base64");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: RUBRIC }] },
      contents: [{ role: "user", parts: [{ text: `BRIEF: ${brief}` }, { inlineData: { mimeType: "image/png", data } }] }],
      // thinking models spend output budget on reasoning first — leave room
      generationConfig: { temperature: 0, maxOutputTokens: 4096, responseMimeType: "application/json" },
    }),
  });
  // never silently switch judges mid-run: a different model is a different ruler
  // 429 here is usually the per-minute limit; a daily-quota 429 has a long
  // retryDelay and is reported instead of retried forever.
  if ((res.status === 429 || res.status >= 500) && tries < 3) {
    await sleep(15000 * (tries + 1));
    return askJudge(png, brief, model, tries + 1);
  }
  if (!res.ok) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 160)}` };
  const body = await res.json();
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    const v = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return { ...v, model };
  } catch {
    return { error: `bad judge JSON: ${text.slice(0, 120)}` };
  }
}

export const toScore = (v: Verdict) => Math.round(v.overall * 10);
export const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);

