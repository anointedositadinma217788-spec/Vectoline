// bench/render.ts — rasterize a design headlessly with the system Chrome/Edge.
// Uses the app's own objectsToSVG (same renderer as export) plus the bundled
// @fontsource files, so the judge sees real typography, not fallbacks.
import { writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { statSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import path from "node:path";
import { objectsToSVG } from "../src/canvas/export.ts";
import type { VecObject } from "../src/canvas/types.ts";

const BROWSERS = [
  process.env.BENCH_BROWSER,
  // Edge first on Windows: measured 2.7s/render vs ~35s for this machine's Chrome
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean) as string[];

/** Kill Chrome and all its helpers (Windows needs a tree kill). */
function killTree(pid: number | undefined) {
  if (!pid) return;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

// Throwaway browser profiles live in the OS temp dir, never in the repo: a
// profile is ~7 MB / 250 files, and when Edge helpers outlive the screenshot
// the delete fails — inside the project those leftovers piled up (27k files)
// and Vite's file watcher crawled all of them on every dev start.
const PROFILE_DIR = path.join(tmpdir(), "vectorline-bench-profiles");

/** Delete leftover profiles older than a few minutes (their helpers are long gone). */
function sweepProfiles() {
  try {
    const cutoff = Date.now() - 5 * 60_000;
    for (const name of readdirSync(PROFILE_DIR)) {
      const p = path.join(PROFILE_DIR, name);
      try {
        if (statSync(p).mtimeMs < cutoff) rmSync(p, { recursive: true, force: true, maxRetries: 2 });
      } catch { /* still locked: next sweep */ }
    }
  } catch { /* no dir yet */ }
}

export function browserPath(): string {
  const hit = BROWSERS.find((p) => existsSync(p));
  if (!hit) throw new Error("no Chrome/Edge found — set BENCH_BROWSER");
  return hit;
}

const FONT_FILES: [string, string, number[]][] = [
  ["Inter", "inter", [400, 500, 600, 700, 800, 900]],
  ["Space Grotesk", "space-grotesk", [300, 400, 500, 600, 700]],
  ["Playfair Display", "playfair-display", [400, 500, 600, 700, 800, 900]],
  ["Bebas Neue", "bebas-neue", [400]],
  ["Oswald", "oswald", [200, 300, 400, 500, 600, 700]],
  ["Merriweather", "merriweather", [300, 400, 700, 900]],
  ["Lobster", "lobster", [400]],
  ["JetBrains Mono", "jetbrains-mono", [400, 500, 700]],
];

function fontFaces(root: string): string {
  const out: string[] = [];
  for (const [family, slug, weights] of FONT_FILES) {
    for (const w of weights) {
      const f = path.join(root, "node_modules", "@fontsource", slug, "files", `${slug}-latin-${w}-normal.woff2`);
      if (existsSync(f)) out.push(`@font-face{font-family:'${family}';font-weight:${w};src:url('${pathToFileURL(f).href}') format('woff2');}`);
    }
  }
  return out.join("\n");
}

export interface BenchMark { i: number; x: number; y: number; w: number; h: number; role?: string }

/** Same tag style/placement rules as src/ai/preview.ts drawMarks (set-of-marks). */
function marksHtml(marks: BenchMark[], page: { w: number; h: number }, scale: number, W: number, H: number): string {
  const font = Math.max(11, Math.round(12 * Math.min(1.4, Math.max(0.9, W / 700))));
  const th = font + 4;
  const placed: { x: number; y: number; w: number }[] = [];
  const out: string[] = [];
  for (const m of marks) {
    if (out.length >= 40) break;
    if (m.role === "bg") continue;
    if (m.w * scale < 6 && m.h * scale < 6) continue;
    const label = `#${m.i}`;
    const tw = Math.round(label.length * font * 0.62 + 6);
    const x = Math.max(0, Math.min(W - tw, (m.x + page.w / 2) * scale));
    let y = Math.max(0, Math.min(H - th, (m.y + page.h / 2) * scale));
    for (let g = 0; g < 6 && placed.some((p) => x < p.x + p.w && x + tw > p.x && y < p.y + th && y + th > p.y); g++) y = Math.min(H - th, y + th);
    placed.push({ x, y, w: tw });
    out.push(`<div style="position:absolute;left:${x}px;top:${y}px;height:${th}px;padding:0 3px;background:rgba(229,9,127,.92);color:#fff;font:700 ${font}px sans-serif;line-height:${th}px">${label}</div>`);
  }
  return out.join("");
}

/** Render to PNG or JPEG by extension (longest edge <= maxEdge); optional set-of-marks tags. */
export async function renderPng(objects: VecObject[], page: { w: number; h: number }, outPng: string, maxEdge = 1024, marks?: BenchMark[]): Promise<string> {
  const root = process.cwd();
  const scale = Math.min(1, maxEdge / Math.max(page.w, page.h));
  const W = Math.max(1, Math.round(page.w * scale));
  const H = Math.max(1, Math.round(page.h * scale));
  const svg = objectsToSVG(objects, page as never).replace(/<svg\b/, `<svg style="width:${W}px;height:${H}px;display:block"`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces(root)}html,body{margin:0;background:#fff;overflow:hidden}</style></head><body style="position:relative">${svg}${marks?.length ? marksHtml(marks, page, scale, W, H) : ""}</body></html>`;
  mkdirSync(path.dirname(outPng), { recursive: true });
  const htmlPath = outPng.replace(/\.(png|jpe?g)$/, ".html");
  writeFileSync(htmlPath, html);
  rmSync(outPng, { force: true });
  // fresh profile per render: a lingering helper can never lock the next one
  sweepProfiles();
  const profile = path.join(PROFILE_DIR, String(process.pid) + "-" + Date.now());
  // Chrome on Windows may linger after writing the screenshot (updater IPC),
  // so watch for the file and kill the process once it is complete.
  const child = spawn(
    browserPath(),
    [
      "--headless=new",
      // own throwaway profile: never attach to (or hang on) the user's Chrome
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-sync",
      "--disable-extensions",
      "--disable-component-update",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${W},${H}`,
      `--screenshot=${path.resolve(outPng)}`,
      pathToFileURL(path.resolve(htmlPath)).href,
    ],
    { stdio: "ignore", windowsHide: true }
  );
  const started = Date.now();
  let lastSize = -1;
  try {
    while (Date.now() - started < 60000) {
      await new Promise((r) => setTimeout(r, 150));
      if (!existsSync(outPng)) continue;
      const size = statSync(outPng).size;
      if (size > 0 && size === lastSize) break; // stable = fully written
      lastSize = size;
    }
  } finally {
    killTree(child.pid);
    // taskkill is async: retry briefly while helpers exit; the next render's
    // sweep removes anything still locked
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* swept later */ }
  }
  if (!existsSync(outPng) || statSync(outPng).size === 0) throw new Error(`render failed: ${outPng}`);
  return outPng;
}
