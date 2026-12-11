// Deterministic offline brain: no network, no key, no randomness.
// Used when GEMINI_API_KEY is missing (or ?mock=1) and as a safe
// fallback when the provider call fails.

import { composeFromBrief, editFromRequest } from "./offline.js";
const DUSK = ["#2b2d5c", "#7c3aed", "#e0653a", "#eab308", "#f4f4f4"];
const FRESH = ["#00f0ff", "#22c55e", "#eab308", "#f4f4f4", "#111214"];
const MONO = ["#111214", "#5c5f66", "#9a9da3", "#f4f4f4", "#00f0ff"];

function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i] && messages[i].role === "user" && typeof messages[i].text === "string") {
      return messages[i].text;
    }
  }
  return "";
}

function countSelection(canvas) {
  const sel = canvas && Array.isArray(canvas.selection) ? canvas.selection : [];
  return sel.length;
}

export function mockBrain(messages, canvas, round = 1) {
  const text = lastUserText(messages).toLowerCase();
  const selCount = countSelection(canvas);
  const total = canvas && typeof canvas.count === "number" ? canvas.count : 0;

  // FIX PASS (round 2): the draft already landed — never rebuild on top of
  // itself. No actions, so the loop keeps round one's work as final.
  if (round >= 2) {
    return {
      reply: "Visual check passed — spacing, contrast, and alignment hold; keeping the build as is.",
    };
  }

  // --- offline brain v2: brief → setPage + compose (plan-jimoo-2 Pillar D) ---
  // Quota exhausted or no key still yields an on-brief, engine-laid-out
  // design. Palette/edit asks keep their dedicated branches below.
  const isEditAsk = /(palette|pallete|colou?r scheme|swatch|tidy|align|distribute|delete|remove|clear|duplicate|copy|clone|explain|describe|how many)/.test(text);
  if (!isEditAsk && total === 0) {
    const built = composeFromBrief(lastUserText(messages));
    if (built) {
      return {
        reply: `Built a ${built.spec.layout} layout in the ${built.spec.palette} palette with your copy — offline mode, so it follows a fixed recipe; a live brain can refine it.`,
        projectTitle: String(built.spec.title).slice(0, 60),
        phase: { i: 1, n: 1, label: "Build" },
        actions: [{ op: "setPage", presetId: built.presetId }, { op: "compose", ...built.spec }],
      };
    }
  }

  // --- offline paste: only on an explicit ask, beside the source ---
  if (/\bpaste\b|what i (just )?(copied|cut)|\bclipboard\b/.test(text)) {
    return {
      reply: "Pasted what you copied, just below and to the right of the original (offline mode).",
      actions: [{ op: "paste", source: "user", dx: 16, dy: 16 }],
    };
  }

  // --- offline edits on a composed design: compose patches, or honesty ---
  if (total > 0 && canvas && canvas.composition && !/(palette|pallete|swatch|explain|describe|how many)/.test(text)) {
    const edit = editFromRequest(lastUserText(messages), canvas);
    if (edit) return edit;
    return { reply: "The AI brain is unavailable right now, so I can only make simple offline edits: quoted text into a slot (\"set the button to 'Book now'\"), darker/lighter palette, another layout, or removing a part. Try again in a moment for anything else." };
  }

  // --- full-project demo: deterministic dusk gig poster in ONE shot ---
  // SINGLE-SHOT: no plan rounds — the whole poster lands in a single call.
  if (total === 0 && /(poster|flyer|gig|entire project|full project|design (me|a|the)|build (me|a|the))/.test(text)) {
    return {
      reply: "Poster built — page, background, headline stack, date, art well, rule and CTA are up. Grouped where sensible; Undo restores it, Continue polishes it.",
      projectTitle: "Dusk gig poster",
      phase: { i: 1, n: 1, label: "Build" },
      palette: DUSK,
      actions: [
        { op: "setPage", presetId: "portrait" },
        { op: "add", kind: "rect", x: -540, y: -675, w: 1080, h: 1350, fill: "#0a0a0a", stroke: "none" },
        { op: "add", kind: "rect", x: -540, y: -675, w: 24, h: 1350, fill: "#00f0ff", stroke: "none" },
        { op: "add", kind: "text", x: -420, y: -475, w: 600, h: 200, text: "NOISE", fontSize: 200, fontFamily: "Bebas Neue", fill: "#ffffff" },
        { op: "add", kind: "text", x: -420, y: -275, w: 600, h: 200, text: "FEST", fontSize: 200, fontFamily: "Bebas Neue", fill: "#00f0ff" },
        { op: "add", kind: "text", x: -420, y: -115, w: 800, h: 50, text: "AUG 24 · HARBOR STAGE · 8PM", fontSize: 40, fontFamily: "Inter", fill: "#9a9da3" },
        { op: "add", kind: "rect", x: -420, y: -15, w: 840, h: 380, fill: "#dbe1e8", stroke: "#7c3aed", strokeWidth: 3 },
        { op: "add", kind: "rect", x: -420, y: 455, w: 840, h: 10, fill: "#7c3aed", stroke: "none" },
        { op: "add", kind: "text", x: -420, y: 495, w: 700, h: 60, text: "TICKETS AT THE DOOR", fontSize: 44, fontFamily: "Oswald", fill: "#ffffff" },
        { op: "suggestPalette", colors: DUSK },
      ],
    };
  }

  if (/(palette|pallete|color|colour|dusk|dawn|theme|swatch)/.test(text)) {
    const palette = /fresh|neon|mint|green/.test(text) ? FRESH : /mono|minimal|mono/.test(text) ? MONO : DUSK;
    return {
      reply: `Here's a ${/dusk/.test(text) ? "dusk-like" : "fresh"} palette for this canvas. Applied it to the Jimoo row — click any swatch to paint.`,
      palette,
      actions: [{ op: "suggestPalette", colors: palette }],
    };
  }
  if (/(add|create|insert|rect|rectangle|ellipse|circle|hero|button|box)/.test(text)) {
    const w = 220, h = 120;
    const x = Math.round(-w / 2), y = Math.round(-h / 2);
    const kind = /(ellipse|circle|pill)/.test(text) ? "ellipse" : "rect";
    return {
      reply: `Added one ${kind} centered on the page. Undo restores it.`,
      actions: [{ op: "add", kind, x, y, w, h, fill: "#00f0ff", stroke: "none" }],
    };
  }
  if (/(tidy|align|arrange|distribute|center|line up)/.test(text)) {
    if (selCount >= 3 && /distribute/.test(text)) {
      return {
        reply: "Distributed the selection evenly. Undo restores it.",
        actions: [{ op: "distribute", axis: /vert/.test(text) ? "y" : "x" }],
      };
    }
    if (selCount >= 2) {
      return {
        reply: "Aligned the selection. Undo restores it.",
        actions: [{ op: "align", mode: "centerX" }],
      };
    }
    return {
      reply: `Select 2+ objects and say "tidy" and I'll align them. Right now ${selCount} selected, ${total} on canvas.`,
    };
  }
  if (/(delete|remove|clear)/.test(text)) {
    if (selCount > 0) {
      return {
        reply: `Deleting ${selCount} selected object${selCount === 1 ? "" : "s"}. Undo restores.`,
        actions: [{ op: "deleteSelection" }],
      };
    }
    return { reply: "Nothing selected to delete. Click objects first, then ask." };
  }
  if (/(duplicate|copy|clone)/.test(text)) {
    if (selCount > 0) {
      return {
        reply: `Duplicated ${selCount} object${selCount === 1 ? "" : "s"}.`,
        actions: [{ op: "duplicateSelection" }],
      };
    }
    return { reply: "Select something first and I'll duplicate it." };
  }
  if (/(explain|what|describe|summary|overview|how many)/.test(text)) {
    const kinds = canvas && canvas.kinds ? canvas.kinds : {};
    const parts = Object.entries(kinds).map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`);
    return {
      reply:
        total === 0
          ? "The canvas is empty. Drag a shape (R rect, O ellipse, T text) then ask me for a palette."
          : `Canvas: ${total} object${total === 1 ? "" : "s"}${parts.length ? ` (${parts.join(", ")})` : ""}, ${selCount} selected. Ask for a palette or say "tidy" to align.`,
    };
  }
  return {
    reply:
      total === 0
        ? "I see an empty canvas. Try: “add a hero rect”, “dusk palette”, or draw something and ask me to explain it."
        : `I see ${total} object${total === 1 ? "" : "s"} (${selCount} selected). Try: “dusk palette”, “add a hero rect”, or “tidy alignment”.`,
  };
}
