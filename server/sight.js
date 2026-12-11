// ============================================================================
// sight.js — deterministic simulated vision (no model, no key, no network).
//
// The brain is blind: it only gets coordinates as JSON, so it re-emits text
// that is already on the canvas (stacked ghosts) and places things blindly.
// Sight is a ruler + checklist consulted on EVERY brain call, twice:
//
//   1. describeCanvas(canvas) -> prompt section: what text already exists
//      (with bboxes) + where free space is, so the model plans placement.
//   2. checkPlacements(actions, canvas, opts) -> post-call filter: drops
//      exact-duplicate texts (against the canvas AND within the batch),
//      with reasons the UI renders. Never silently drops.
//
// Both are pure functions over plain JSON, tolerant of missing/garbage
// input, and never throw — sight can never break chat.
// ============================================================================

function normText(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Overlap fraction of the smaller box — same math as the client audit. */
function overlapOf(A, B) {
  if (!A || !B) return 0;
  if (![A.x, A.y, A.w, A.h, B.x, B.y, B.w, B.h].every((v) => typeof v === "number" && Number.isFinite(v))) return 0;
  if (A.w <= 0 || A.h <= 0 || B.w <= 0 || B.h <= 0) return 0;
  const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
  const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
  if (ox <= 0 || oy <= 0) return 0;
  const smaller = Math.min(A.w * A.h, B.w * B.h);
  return smaller > 0 ? (ox * oy) / smaller : 0;
}

const TEXT_OVERLAP_LIMIT = 0.35;

/** Existing normalized texts on the canvas: Map norm -> "[x,y]"locator. */
function textInventory(canvas) {
  const inv = new Map();
  try {
    const objs = canvas && Array.isArray(canvas.objects) ? canvas.objects : [];
    for (const o of objs) {
      if (!o || o.kind !== "text" || typeof o.text !== "string") continue;
      const n = normText(o.text);
      if (!n) continue;
      if (!inv.has(n)) inv.set(n, `[${Math.round(o.x)},${Math.round(o.y)}]`);
    }
  } catch {
    // inventory is advisory — never fail
  }
  return inv;
}

/**
 * Short SIGHT inventory for the prompt ("" on empty canvas to save tokens).
 * Names what exists so the model doesn't duplicate it, and points at free
 * space so placements land deliberately.
 */
export function describeCanvas(canvas) {
  try {
    const objs = canvas && Array.isArray(canvas.objects) ? canvas.objects : [];
    if (objs.length === 0) return "";
    const inv = textInventory(canvas);
    const parts = [];
    if (inv.size > 0) {
      const listed = [...inv.entries()]
        .slice(0, 12)
        .map(([t, at]) => `"${t.slice(0, 60)}" @ ${at}`)
        .join(" | ");
      parts.push(`texts present: ${listed}${inv.size > 12 ? ` (+${inv.size - 12} more)` : ""}`);
    }
    parts.push(`objects: ${objs.length}`);
    const safe = canvas && canvas.safe;
    if (safe && typeof safe.x === "number") {
      parts.push(`free frame: [${safe.x},${safe.y} ${safe.w}x${safe.h}]`);
    }
    return (
      `SIGHT (live canvas — verify against this before emitting): ${parts.join("; ")}. ` +
      `RULE: never re-emit text already present (case-insensitive) unless the user asked to duplicate/copy; ` +
      `multi-line text MUST be one headline/stack (never overlapping add-text boxes); group finished sections; ` +
      `place foreground content in free space and avoid accidental text collisions; intentional backgrounds may bleed or sit behind text.`
    ).slice(0, 1200);
  } catch {
    return "";
  }
}

/**
 * Filter a sanitized actions array against the canvas + itself.
 * Returns { kept, dropped } where dropped holds UI-facing reasons.
 * opts.allowDuplicates (user said duplicate/copy/clone) skips the filter.
 */
export function checkPlacements(actions, canvas, opts = {}) {
  const dropped = [];
  if (!Array.isArray(actions)) return { kept: [], dropped };
  // Clipboard guard (runs before every early return): the USER's clipboard is
  // theirs — Jimoo may paste from it only when the latest user message asks
  // to paste. Mirrors PASTE_ASK in src/ai/client.ts.
  const askedPaste = /\bpaste\b|\bclipboard\b|what i (?:just )?(?:copied|cut)/i.test(String(opts.lastUserText || ""));
  actions = actions.filter((a) => {
    if (a && a.op === "paste" && a.source === "user" && !askedPaste) {
      dropped.push("paste: your clipboard is only used when you ask me to paste");
      return false;
    }
    return true;
  });
  // Objects this same batch deletes don't count as "already on canvas" —
  // otherwise delete + re-add of the same text dropped the re-add and the
  // text vanished.
  // Refs may be ids, short ids, "g:<group>", names or exact text (prompt).
  const deleting = new Set(
    actions.filter((a) => a && a.op === "delete" && Array.isArray(a.refs)).flatMap((a) => a.refs.map(String))
  );
  const deleted = (o) =>
    deleting.has(String(o.id)) || deleting.has(String(o.i)) ||
    (o.g != null && deleting.has(`g:${o.g}`)) ||
    (typeof o.name === "string" && deleting.has(o.name)) ||
    (typeof o.text === "string" && deleting.has(o.text));
  if (deleting.size > 0 && canvas && Array.isArray(canvas.objects)) {
    canvas = { ...canvas, objects: canvas.objects.filter((o) => !(o && deleted(o))) };
  }
  let inv;
  try {
    inv = textInventory(canvas);
  } catch {
    return { kept: actions, dropped };
  }
  const seen = new Set(); // norm texts emitted earlier in THIS batch
  // an explicit duplicate request skips ONLY this check: the compose guard
  // and overlap veto below still apply
  const dupe = (t) => {
    if (opts.allowDuplicates) return false;
    const n = normText(t);
    if (!n) return false;
    return inv.has(n) || seen.has(n);
  };
  const mark = (t) => {
    const n = normText(t);
    if (n) seen.add(n);
  };
  const kept = [];
  // Compose guard: in a batch that composes, every piece of copy belongs in a
  // compose slot — raw text added alongside lands blind on top of the layout
  // (measured: a stray brand line printed across a composed headline).
  const composing = actions.some((a) => a && a.op === "compose");
  if (composing) {
    actions = actions.filter((a) => {
      const textOp = a && ((a.op === "add" && a.kind === "text") || a.op === "headline" || (a.op === "stack" && Array.isArray(a.items) && a.items.some((it) => it && it.kind === "text")));
      if (textOp) dropped.push(`${a.op} text "${String(a.text ?? a.lines?.[0]?.text ?? "").slice(0, 30)}": put copy in a compose slot (kicker/subtitle/body/items/footer)`);
      return !textOp;
    });
  }
  // Overlap veto: raw add-text boxes that collide with live text (or with an
  // earlier text in this batch) are rejected so the model retries via
  // headline/stack. Composites are auto-stacked by construction — never vetoed.
  let liveTexts = [];
  let batchTexts = [];
  try {
    const objs = canvas && Array.isArray(canvas.objects) ? canvas.objects : [];
    liveTexts = objs
      .filter((o) => o && o.kind === "text" && !o.hidden && typeof o.x === "number")
      .map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
  } catch {
    liveTexts = [];
  }
  const collides = (box) => {
    for (const t of liveTexts) if (overlapOf(box, t) > TEXT_OVERLAP_LIMIT) return true;
    for (const t of batchTexts) if (overlapOf(box, t) > TEXT_OVERLAP_LIMIT) return true;
    return false;
  };
  for (const a of actions) {
    if (!a || typeof a !== "object") continue;
    if (a.op === "add" && a.kind === "text" && typeof a.text === "string") {
      if (dupe(a.text)) {
        dropped.push(`add "${String(a.text).slice(0, 40)}": already on canvas`);
        continue;
      }
      const box = { x: a.x, y: a.y, w: a.w, h: a.h };
      if (collides(box)) {
        dropped.push(`add "${String(a.text).slice(0, 40)}": overlaps existing text — use headline/stack`);
        continue;
      }
      mark(a.text);
      batchTexts.push(box);
      kept.push(a);
      continue;
    }
    if (a.op === "headline" && Array.isArray(a.lines)) {
      const lines = [];
      for (const L of a.lines) {
        if (!L || typeof L.text !== "string") continue;
        if (dupe(L.text)) {
          dropped.push(`headline "${String(L.text).slice(0, 40)}": already on canvas`);
          continue;
        }
        mark(L.text);
        lines.push(L);
      }
      if (lines.length === 0) continue; // whole stack was duplicate
      kept.push(lines.length === a.lines.length ? a : { ...a, lines });
      continue;
    }
    if (a.op === "stack" && Array.isArray(a.items)) {
      const items = [];
      for (const it of a.items) {
        if (it && it.kind === "text" && typeof it.text === "string" && dupe(it.text)) {
          dropped.push(`stack "${String(it.text).slice(0, 40)}": already on canvas`);
          continue;
        }
        if (it && it.kind === "text" && typeof it.text === "string") mark(it.text);
        items.push(it);
      }
      if (items.length === 0) continue;
      kept.push(items.length === a.items.length ? a : { ...a, items });
      continue;
    }
    kept.push(a);
  }
  return { kept, dropped: dropped.slice(0, 8) };
}
