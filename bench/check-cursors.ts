// Canvas cursor set (src/canvas/cursors.ts): every activity has its own cursor
// and the canvas actually uses them. Visual sheet: bench/cursor-sheet.ts.
// Run: node --import ./bench/loader.mjs bench/check-cursors.ts
import { readFileSync } from "node:fs";
import { CURSOR, guideCursor, objectCursor, resizeCursor, toolCursor } from "../src/canvas/cursors.ts";
import { TOOL_GROUPS } from "../src/ui/toolGroups.ts";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !extra ? "" : "  :: " + extra}`);
  if (!ok) failed++;
};
const RX = /^url\("data:image\/svg\+xml,([^"]+)"\) (\d+) (\d+), [a-z-]+$/;
const parse = (css: string) => {
  const m = RX.exec(css);
  return m ? { svg: decodeURIComponent(m[1]), x: +m[2], y: +m[3] } : null;
};

// ---- every value is a well-formed SVG cursor with a native fallback
{
  const all = { ...CURSOR, r0: resizeCursor(0), r45: resizeCursor(45), gx: guideCursor("x") };
  const broken = Object.entries(all).filter(([, v]) => {
    const p = parse(v);
    return !p || p.x > 31 || p.y > 31 || !p.svg.startsWith("<svg") || !p.svg.endsWith("</svg>") ||
      (p.svg.match(/<g/g) ?? []).length !== (p.svg.match(/<\/g>/g) ?? []).length;
  }).map(([k]) => k);
  check("every cursor is a valid 32px SVG with a hotspot inside it", broken.length === 0, broken.join(", "));
  const values = Object.values(CURSOR);
  check("no two activities share a cursor", new Set(values).size === values.length);
}

// ---- tools: each canvas tool has its own cursor (over empty canvas)
{
  const tools = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.id));
  const seen = new Map<string, string>();
  const clash: string[] = [];
  for (const t of tools) {
    const c = toolCursor(t);
    if (seen.has(c)) clash.push(`${t}=${seen.get(c)}`);
    seen.set(c, t);
  }
  check(`all ${tools.length} toolbar tools have distinct cursors`, clash.length === 0, clash.join(", "));
  check("Alt flips the zoom tool to zoom-out", toolCursor("zoom", { alt: true }) === CURSOR.zoomOut && toolCursor("zoom") === CURSOR.zoomIn);
}

// ---- over objects
check("move tool over an object = move cursor; Alt = duplicate", objectCursor("move") === CURSOR.moveObject && objectCursor("move", { alt: true }) === CURSOR.duplicate);
check("locked objects say so", objectCursor("move", { locked: true }) === CURSOR.locked);
check("node tool over a path = edit-nodes cursor", objectCursor("node") === CURSOR.nodeObject && toolCursor("node") === CURSOR.node);
check("focus tool locks on over an object", objectCursor("focus") === CURSOR.focusOn && toolCursor("focus") === CURSOR.focus);
check("draw tools keep their cursor over objects", objectCursor("rect") === CURSOR.rect);

// ---- resize arrows follow the handle (and a rotated frame). SelectionBox
// maps handle → angle (e 0, s 90, se 45 …) + the frame rotation.
{
  const e = parse(resizeCursor(0))!.svg, n = parse(resizeCursor(270))!.svg, turned = parse(resizeCursor(0 + 90))!.svg;
  check("side handles: horizontal vs vertical arrows", e.includes("rotate(0 16 16)") && n.includes("rotate(90 16 16)"));
  check("a frame rotated 90°: its east handle points vertically", turned.includes("rotate(90 16 16)"));
  check("an odd angle snaps to 15° steps", parse(resizeCursor(37))!.svg.includes("rotate(30 16 16)"));
  check("resize keeps a native fallback", resizeCursor(315).endsWith(", nesw-resize") && resizeCursor(180).endsWith(", ew-resize"));
}

// ---- wiring
{
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const vp = src("../src/ui/CanvasViewport.tsx");
  const on = src("../src/canvas/ObjectNode.tsx");
  const nodes = src("../src/canvas/NodeOverlay.tsx");
  const guides = src("../src/canvas/GuidesLayer.tsx");
  const sb = src("../src/canvas/SelectionBox.tsx");
  check("canvas sets the tool cursor + object cursor variables", vp.includes("style={canvasCursorStyle}") && vp.includes('"--vl-obj-cursor"') && vp.includes('"--vl-lock-cursor"'));
  check("objects read the cursor variables", on.includes("var(--vl-obj-cursor, move)") && on.includes("var(--vl-lock-cursor, not-allowed)"));
  check("NestClip: pick / clip-into / can't-clip cursors", vp.includes("CURSOR.clipPick") && vp.includes("CURSOR.clipInto") && vp.includes("CURSOR.clipNo"));
  check("drags use their own cursors (objects, nodes, bend, rotate, pivot, pan)",
    ["CURSOR.dragging", "CURSOR.nodeDragging", "CURSOR.bending", "CURSOR.rotate", "CURSOR.pivot", "CURSOR.panning"].every((k) => vp.includes(`setDragCursor(${k})`)));
  check("no generic grab/move cursors left on the canvas", !/setDragCursor\("(grabbing|move)"\)/.test(vp) && !nodes.includes('cursor: "grab"'));
  check("node overlay: point / handle / segment cursors", nodes.includes("CURSOR.nodePoint") && nodes.includes("CURSOR.nodeHandle") && nodes.includes("CURSOR.nodeSegment"));
  check("guides use the pink guide cursor", guides.includes("guideCursor("));
  check("selection box: rotate + pivot + resize from the set", sb.includes("CURSOR.rotate") && sb.includes("CURSOR.pivot") && sb.includes("resizeCursor(HANDLE_ANGLE[h]"));
}

console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
process.exit(failed ? 1 : 0);
