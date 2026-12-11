// bench/gallery.mjs — side-by-side contact sheet of bench runs (renders + judge).
//   node bench/gallery.mjs <label> [<label> …]   → bench/renders/gallery.html
// Each label = a design-code.ts run (newest report with that label). Rows are
// briefs, columns are runs; each cell shows the render, score and the judge's note.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";

const labels = process.argv.slice(2);
if (!labels.length) {
  console.error("usage: node bench/gallery.mjs <label> [<label> …]");
  process.exit(1);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const reports = readdirSync("bench/reports");

const runs = labels.map((label) => {
  const file = reports.filter((f) => f.startsWith(label + "-") && /-\d+\.json$/.test(f) && f.slice(label.length + 1).match(/^\d+\.json$/)).sort().pop();
  if (!file) return { label, rows: new Map(), summary: null };
  const rep = JSON.parse(readFileSync(`bench/reports/${file}`, "utf8"));
  const rows = new Map((rep.rows ?? []).map((r) => [r.id, r]));
  return { label, rows, summary: rep.summary };
});

const ids = [...new Set(runs.flatMap((r) => [...r.rows.keys()]))];
const scoreOf = (row) => {
  const j = row?.judge;
  if (!j) return null;
  const v = Number(typeof j === "number" ? j : j.score ?? j.overall ?? j.total);
  if (!Number.isFinite(v)) return null;
  return v <= 10 ? Math.round(v * 10) : Math.round(v); // per-design judge is 0–10; summaries are 0–100
};
const noteOf = (row) => {
  const j = row?.judge;
  return j && typeof j === "object" ? j.summary ?? j.note ?? j.critique ?? j.reason ?? "" : "";
};

const head = runs.map((r) => {
  const s = r.summary;
  return `<th><div class="lab">${esc(r.label)}</div>${s ? `<div class="sum">judge <b>${s.judgeMean}</b> · gate ${s.passRate}% · ${s.medianSec}s median</div>` : `<div class="sum">no report yet</div>`}</th>`;
}).join("");

const body = ids.map((id) => {
  const cells = runs.map((r) => {
    const row = r.rows.get(id);
    const png = `${r.label}-${id}.png`;
    if (!row) return `<td class="empty">—</td>`;
    const sc = scoreOf(row);
    const img = existsSync(`bench/renders/${png}`) ? `<a href="${esc(png)}" target="_blank"><img loading="lazy" src="${esc(png)}"></a>` : `<div class="noimg">no render${row.error ? ": " + esc(row.error) : ""}</div>`;
    const cls = sc == null ? "" : sc >= 70 ? "good" : sc >= 60 ? "ok" : "bad";
    return `<td>${img}<div class="meta"><span class="sc ${cls}">${sc ?? "—"}</span>${row.passed ? "" : ' <span class="warn">gate ✗</span>'}</div><div class="note">${esc(noteOf(row))}</div></td>`;
  }).join("");
  return `<tr><th class="id">${esc(id)}</th>${cells}</tr>`;
}).join("\n");

const html = `<!doctype html><meta charset="utf-8"><title>Bench gallery — ${esc(labels.join(" vs "))}</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:0;background:#f6f6f4;color:#222}
h1{font-size:18px;margin:16px 20px}
table{border-collapse:collapse;margin:0 20px 40px}
th,td{vertical-align:top;padding:10px;border-bottom:1px solid #e3e3df}
thead th{position:sticky;top:0;background:#fff;z-index:1;text-align:left;box-shadow:0 1px 0 #ddd}
.lab{font-weight:600}.sum{font-weight:400;color:#666;font-size:12px}
th.id{font-weight:600;white-space:nowrap;text-align:left}
td{width:300px}
img{width:300px;height:auto;display:block;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.15);background:#fff}
.meta{margin-top:6px}.sc{font-weight:700;padding:1px 8px;border-radius:10px;background:#eee}
.good{background:#d8f2dc;color:#145a22}.ok{background:#fdf0c8;color:#6b5000}.bad{background:#f9d8d6;color:#7a1a14}
.warn{color:#a33;font-size:12px}.note{color:#555;font-size:12px;margin-top:4px}
.noimg,.empty{color:#999;font-size:12px}
</style>
<h1>Bench gallery — ${esc(labels.join(" vs "))}</h1>
<table><thead><tr><th></th>${head}</tr></thead><tbody>
${body}
</tbody></table>`;
writeFileSync("bench/renders/gallery.html", html);
console.log(`bench/renders/gallery.html — ${ids.length} briefs × ${runs.length} runs`);
