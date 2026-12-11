// ============================================================================
// bench/edits.ts — edit-reliability benchmark (plan: dreamy-moseying-dusk).
//
// Builds a composed design per brief WITHOUT quota (offline spec), then sends
// scripted follow-up edits through the real backend + executor, sequentially
// like a real chat. Measures what users feel: did the edit land, what got
// rejected, did the layout break.
//
//   node --import ./bench/loader.mjs bench/edits.ts [--url http://127.0.0.1:8788] [--label NAME] [--gap 5000] [--briefs 6]
// ============================================================================

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { useDoc } from "../src/store/doc.ts";
import { presetById } from "../src/canvas/templates/index.ts";
import { buildCanvasSummary } from "../src/ai/summary.ts";
import { applyAgentActions } from "../src/ai/actions.ts";
import { repairAllTextContrast } from "../src/ai/visibility-fix.ts";
import { repairTextOverlaps } from "../src/ai/layout-repair.ts";
import { scoreDesign, autoFix } from "../src/ai/critic.ts";
import { composeFromBrief } from "../server/offline.js";

(globalThis as { window?: unknown }).window ??= globalThis;

const args = process.argv.slice(2);
const flag = (n: string, d = "") => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const base = flag("url", "http://127.0.0.1:8788");
const label = flag("label", "edits");
const gap = Number(flag("gap", "5000"));
const nBriefs = Number(flag("briefs", "6"));
const RETRY = !args.includes("--no-retry");

const EDITS = [
  "make the headline red",
  "change the button text to 'Book now'",
  "use a darker color palette",
  "align the list with the headline",
  "make the button bigger",
  "delete the badge",
  "add a tagline under the headline: 'Since 2020'",
  "make the first word of the headline blue",
  "try a different layout",
];

const pickIds = ["fl-plumb", "fl-tutor", "po-fest", "so-coffee", "fl-sale", "so-yt", "fl-clean", "po-jazz"];
const briefs: { id: string; text: string }[] = JSON.parse(readFileSync("bench/briefs.json", "utf8")).filter((b: { id: string }) => pickIds.includes(b.id)).slice(0, nBriefs);

interface Done { reply?: string; actions?: { op: string }[]; dropped?: string[]; fallback?: boolean; errorKind?: string; usage?: { in: number; out: number }; model?: string }

async function chat(payload: Record<string, unknown>): Promise<Done> {
  const res = await fetch(`${base}/api/jimoo/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "auto", mode: "build", ...payload }) });
  if (!res.ok) return { errorKind: `http_${res.status}` };
  let done: Done = {};
  for (const part of (await res.text()).split(/(?=data:)/g)) {
    const t = part.trim();
    if (!t.startsWith("data:")) continue;
    try {
      const ev = JSON.parse(t.slice(5).trim());
      if (ev.done) done = ev;
    } catch {
      // partial frame
    }
  }
  return done;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sig = () => JSON.stringify(useDoc.getState().objects.map((o) => [o.id, o.x, o.y, o.w, o.h, o.fill, (o as { text?: string }).text, (o as { spans?: unknown }).spans]));

const rows: Record<string, unknown>[] = [];
for (const b of briefs) {
  const built = composeFromBrief(b.text);
  if (!built) continue;
  const p = presetById(built.presetId)!;
  useDoc.setState({ objects: [], selection: [], past: [], future: [], pastPage: [], futurePage: [] });
  useDoc.getState().setPage({ w: p.w, h: p.h, name: p.name, presetId: p.id });
  const projectIds = new Set<string>();
  applyAgentActions([{ op: "compose", ...built.spec } as never], { projectIds });
  const history: { role: string; text: string }[] = [
    { role: "user", text: b.text },
    { role: "assistant", text: `Built a ${built.spec.layout} design.` },
  ];
  for (const edit of EDITS) {
    history.push({ role: "user", text: edit });
    const summary = buildCanvasSummary();
    const snapshot = new Map<number, string>(summary.objects.map((o) => [o.i, o.id]));
    const before = sig();
    let done = await chat({ messages: history.slice(-6), canvas: summary });
    let dropped: string[] = [...(done.dropped ?? [])];
    let applied = 0;
    let retried = false;
    try {
      applied = applyAgentActions((done.actions ?? []).filter((a) => a.op !== "newProject") as never, { strict: false, projectIds, snapshot, dropped });
      // mirror runAgentLoop: one corrective retry when an edit lands nothing
      const meaningful = (done.actions ?? []).some((a) => a.op !== "suggestPalette" && a.op !== "select");
      if (RETRY && applied === 0 && meaningful && dropped.length > 0) {
        retried = true;
        const reasons = dropped.slice(0, 3).join("; ");
        const s2 = buildCanvasSummary();
        s2.critique = [`Your previous attempt changed nothing: ${reasons}.`, "Target things with: a compose patch (CANVAS.composition), role refs (title, subtitle, kicker, cta, badge, items, contact, footer, background), g:<id> group refs, or ids from CANVAS.objects. One word inside a text: style with match."];
        await sleep(gap);
        done = await chat({ messages: [...history.slice(-6), { role: "assistant", text: `(That attempt changed nothing: ${reasons})` }], canvas: s2 });
        dropped = [...(done.dropped ?? [])];
        applied = applyAgentActions((done.actions ?? []).filter((a) => a.op !== "newProject") as never, { strict: false, projectIds, snapshot: new Map(s2.objects.map((o) => [o.i, o.id])), dropped });
      }
      if (applied > 0) {
        const sw = repairAllTextContrast(useDoc.getState().objects);
        if (sw.fixed > 0) useDoc.setState({ objects: sw.objects });
        repairTextOverlaps();
        const cur = useDoc.getState();
        const fx = autoFix(cur.objects, cur.page, projectIds);
        if (fx.fixed.length) useDoc.setState({ objects: fx.objects });
      }
    } catch (e) {
      dropped.push(`threw: ${(e as Error).message}`);
    }
    const changed = sig() !== before;
    const st = useDoc.getState();
    const rep = scoreDesign(st.objects, st.page);
    const broken = rep.issues.filter((i) => i.type === "overlap" || i.type === "off-page").length;
    history.push({ role: "assistant", text: (done.reply || "").slice(0, 300) || "(no reply)" });
    const row = { brief: b.id, edit, retried, ops: done.actions?.length ?? 0, opNames: (done.actions ?? []).map((a) => a.op), applied, changed, dropped, broken, critic: rep.score, fallback: !!done.fallback, errorKind: done.errorKind ?? null, reply: (done.reply || "").slice(0, 160) };
    rows.push(row);
    console.log(`${b.id.padEnd(10)} ${edit.slice(0, 40).padEnd(40)} ${changed ? "CHANGED" : "no-op  "} applied ${String(applied).padStart(2)} drops ${dropped.length} broken ${broken} [${row.opNames.join(",")}]${dropped.length ? "  :: " + dropped.slice(0, 2).join(" | ") : ""}${done.fallback ? " FALLBACK" : ""}${done.errorKind && !done.fallback ? " " + done.errorKind : ""}`);
    await sleep(gap);
  }
}
const live = rows.filter((r) => !r.fallback && !r.errorKind);
const pct = (n: number) => Math.round((n / Math.max(1, live.length)) * 1000) / 10;
const summary = {
  label,
  edits: rows.length,
  live: live.length,
  changedPct: pct(live.filter((r) => r.changed).length),
  editsWithDropsPct: pct(live.filter((r) => (r.dropped as string[]).length > 0).length),
  fullMissPct: pct(live.filter((r) => !r.changed && (r.ops as number) > 0).length),
  brokenAfterPct: pct(live.filter((r) => (r.broken as number) > 0).length),
  meanCritic: Math.round(live.reduce((a, r) => a + (r.critic as number), 0) / Math.max(1, live.length)),
};
console.log("\n" + JSON.stringify(summary, null, 2));
mkdirSync("bench/reports", { recursive: true });
writeFileSync(`bench/reports/${label}-${Date.now()}.json`, JSON.stringify({ summary, rows }, null, 2));
