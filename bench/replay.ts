// Replays the user's reported session (YouTube banner edits) against the live backend.
// Run: node --import ./bench/loader.mjs bench/replay.ts [--url http://127.0.0.1:8788]
import { useDoc } from "../src/store/doc.ts";
import { presetById } from "../src/canvas/templates/index.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { scoreDesign } from "../src/ai/critic.ts";

(globalThis as { window?: unknown }).window ??= globalThis;
const url = process.argv.includes("--url") ? process.argv[process.argv.indexOf("--url") + 1] : "http://127.0.0.1:8788";

const p = presetById("yt")!;
useDoc.setState({ objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
useDoc.getState().setPage({ w: p.w, h: p.h, name: p.name, presetId: p.id });
applyAgentActions([{ op: "compose", layout: "sidebar", palette: "electric-night", type: "condensed", kicker: "New every Friday", title: "Live streaming tonight", accent: "streaming", cta: "Watch latest", mark: "circle", initials: "MC" } as never], { projectIds: new Set() });

const history = [
  { role: "user", text: "make a youtube banner for my gaming channel, live streaming tonight, button watch latest" },
  { role: "assistant", text: "Built a sidebar banner with your title and a Watch latest button." },
];
const edits = ["add 'maring channel' text to the banner", "change the streaming color to blue", "make the button text say WATCH NOW and center it"];
for (const edit of edits) {
  history.push({ role: "user", text: edit });
  const summary = buildCanvasSummary();
  const res = await fetch(`${url}/api/jimoo/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history, canvas: summary, provider: "auto", mode: "build" }) });
  let done: { reply?: string; actions?: unknown[]; dropped?: string[] } = {};
  for (const part of (await res.text()).split(/(?=data:)/g)) {
    try { const ev = JSON.parse(part.trim().slice(5)); if (ev.done) done = ev; } catch { /* partial */ }
  }
  const dropped = [...(done.dropped ?? [])];
  const applied = applyAgentActions(done.actions as never, { projectIds: new Set(), snapshot: new Map(summary.objects.map((o) => [o.i, o.id])), dropped });
  const texts = useDoc.getState().objects.filter((o) => o.kind === "text").map((o) => `${(o as { text: string }).text}${(o as { spans?: { fill?: string }[] }).spans?.length ? ` [spans:${JSON.stringify((o as { spans: unknown }).spans)}]` : ""}`);
  const st = useDoc.getState();
  const broken = scoreDesign(st.objects, st.page).issues.filter((i) => i.type === "overlap" || i.type === "off-page").map((i) => i.note);
  console.log(`\n> ${edit}\n  ops: ${JSON.stringify(done.actions).slice(0, 300)}\n  applied ${applied} · not applied: ${JSON.stringify(dropped)} · broken: ${JSON.stringify(broken)}\n  reply: ${done.reply}\n  texts now: ${texts.join(" | ").slice(0, 300)}`);
  history.push({ role: "assistant", text: done.reply ?? "" });
  await new Promise((r) => setTimeout(r, 5000));
}
