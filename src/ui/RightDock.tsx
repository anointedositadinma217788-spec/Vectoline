import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDoc } from "../store/doc";
import { projectKey, useLibrary } from "../store/library";
import { THREADS_KEY } from "../store/chatFiling";
import { appStorage } from "../store/appStorage";
import {
  checkHealth,
  bustHealthCache,
  runAgentLoop,
  createSession,
  fetchProviders,
  setServerProvider,
  isLiveProvider,
  lastProviders,
  type Provider,
  type ProvidersInfo,
  type ChatMessage,
} from "../ai/client";
import JimooCore, { type CoreState } from "./jimoo/JimooCore";
import SessionRail from "./jimoo/SessionRail";
import PromptCards from "./jimoo/PromptCards";
import { AiBubble, UserBubble } from "./jimoo/MessageBubble";
import type { Variant } from "../layout/variants";
import PhaseTimeline from "./jimoo/PhaseTimeline";
import Composer from "./jimoo/Composer";
import AssetPicker from "./jimoo/AssetPicker";
import FocusChip from "./jimoo/FocusChip";
import { focusLabel, focusPrompt, liveFocus } from "../ai/focus";
import DesignPanel from "./design/DesignPanel";
import { History as HistoryIcon, Images, Palette, Sparkles, SlidersHorizontal, SquarePen, WandSparkles } from "lucide-react";
import BrandPanel from "./brand/BrandPanel";
import PhotosPanel from "./photos/PhotosPanel";
// Provider switch: gemini <-> groq setting.
import ProviderSwitch from "./jimoo/ProviderSwitch";
import StudioToggle from "./jimoo/StudioToggle";
import { getStoredProvider, storeProvider, modelName, brandText, type ProviderChoice } from "../ai/provider-settings";
import { setting } from "../settings/store";
import { matchPreset, sizeFromBrief } from "./home/thumbs";
import { presetById, presetPage } from "../canvas/templates/presets";
import type { Page } from "../store/doc";
import {
  runStudio,
  beginStudioCommit,
  studioRoute,
  studioBase,
  describeSelection,
  studioBrain,
  studioShouldFallback,
  noteStudioUnavailable,
  studioPhase,
  MAX_STORED_PROGRAM,
  type StudioResult,
  type StudioImage,
} from "../ai/studio";

const DOCK_W_KEY = "gimoo.dock.w";
const DOCK_W_DEFAULT = 300;
const DOCK_W_MIN = 240;
const DOCK_W_MAX = 600;

const DOCK_OPEN_KEY = "gimoo.dock.open";
// never wider than 40 % of the window: a tablet must keep most of the
// width for the canvas (600 px of dock on an 820 px iPad left 156 px)
const clampDockW = (v: number) => {
  const max = typeof window === "undefined" ? DOCK_W_MAX : Math.min(DOCK_W_MAX, Math.max(DOCK_W_MIN, Math.floor(window.innerWidth * 0.4)));
  return Math.min(max, Math.max(DOCK_W_MIN, Math.round(v)));
};

const readDockW = (): number => {
  try {
    const raw = localStorage.getItem(DOCK_W_KEY);
    if (!raw) return DOCK_W_DEFAULT;
    const v = Number(raw);
    return Number.isFinite(v) ? clampDockW(v) : DOCK_W_DEFAULT;
  } catch {
    return DOCK_W_DEFAULT;
  }
};



interface JimooMsg {
  role: "user" | "assistant";
  text: string;
  /** mock-fallback note — rendered as a badge, never sent back to the server */
  note?: string;
  palette?: string[];
  /** sanitizer-rejected ops — rendered, never sent back to the server */
  dropped?: string[];
  assetQuery?: string;
  /** compose builds: free local alternatives (rendered as thumbnails) */
  variants?: Variant[];
  /** docGen the variants were built for: they only apply to that document */
  gen?: number;
  /** Jimoo Studio: the kit program behind the design on the canvas (for
   *  later program edits); ≤ MAX_STORED_PROGRAM, newest per chat persisted */
  program?: string;
  /** the id tag of that program's run (`p<tag>_<n>` ids on the canvas) */
  programTag?: string;
  /** Focus tool: what this message was aimed at (shown on the bubble) */
  focus?: string;
}

/** last document generation the chat panel has handled (survives remounts) */
let lastSeenDocGen: number | null = null;
/** { [projectKey]: chat id } — the chat each project reopens on */
const ACTIVE_BY_PROJECT_KEY = "gimoo.jimoo.activeByProject.v1";
/** chats kept per project, and in all (the rest of a project's history is
 *  never evicted by another project's chats) */
const MAX_PROJECT_THREADS = 10;
const MAX_THREADS = 60;

interface Thread {
  id: string;
  title: string;
  msgs: JimooMsg[];
  sessionId: string | null;
  /** project this chat belongs to (projectKey: library id, or the draft id of
   *  an unsaved canvas). null/undefined = a chat from before chats were
   *  filed per project: shown in no project, never sent to the AI. */
  docId?: string | null;
  /** last activity (ms): which chat a project reopens on, which go first */
  at?: number;
}

const EMPTY_MESSAGES: JimooMsg[] = [];

function withoutProgram(m: JimooMsg): JimooMsg {
  if (!m.program) return m;
  const out = { ...m };
  delete out.program;
  delete out.programTag;
  return out;
}

/** Only the newest Studio program in a chat is kept on save (it is the one
 *  a follow-up edit would start from; older ones would only fill storage). */
function newestProgramOnly(msgs: JimooMsg[]): JimooMsg[] {
  let seen = false;
  return msgs
    .slice()
    .reverse()
    .map((m) => {
      if (!m.program) return m;
      const keep = !seen;
      seen = true;
      return keep ? m : withoutProgram(m);
    })
    .reverse();
}

/** The note under a Studio reply: what was checked, and how to get back. */
function studioNote(r: Extract<StudioResult, { ok: true }>, polishKept: boolean, edit = false): string {
  if (edit && r.unchanged) return "Nothing on the canvas changed.";
  if (edit) {
    const kept = r.handEdits ? ` Kept your ${r.handEdits} hand edit${r.handEdits === 1 ? "" : "s"}.` : "";
    if (!r.passed) return `Edited the design's code; ${r.issues} check${r.issues === 1 ? "" : "s"} still flag a problem.${kept} Undo restores the previous version.`;
    if (polishKept) return `Edited the design's code and passed every check.${kept} You changed the canvas while I polished, so I kept your version.`;
    return `Edited the design's code and passed every check${r.revised ? ", then polished it after a visual review" : ""}.${kept} Undo restores the previous version.`;
  }
  if (!r.passed) return `${r.issues} design check${r.issues === 1 ? "" : "s"} still flag a problem — ask me to fix it, or Undo to start over.`;
  if (polishKept) return "Passed every design check. You edited the canvas while I polished, so I kept your version.";
  return r.revised
    ? "Passed every design check and was polished after a visual review. Undo restores the previous canvas."
    : "Passed every design check and a visual review. Undo restores the previous canvas.";
}
const newThreadId = () => `t${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function loadActiveByProject(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(ACTIVE_BY_PROJECT_KEY) || "{}");
    const out: Record<string, string> = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw)) if (typeof v === "string" && k.length <= 64 && k !== "__proto__") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Storage caps: every chat of the open project stays (up to its own cap);
 *  other projects' chats go oldest first. */
function capThreads(threads: Thread[], key: string): Thread[] {
  const byAge = (a: Thread, b: Thread) => (b.at ?? 0) - (a.at ?? 0);
  const mine = threads.filter((t) => t.docId === key).sort(byAge).slice(0, MAX_PROJECT_THREADS);
  const perProject = new Map<string, number>();
  const others = threads
    .filter((t) => t.docId !== key)
    .sort(byAge)
    .filter((t) => {
      const k = t.docId ?? "";
      const n = perProject.get(k) ?? 0;
      perProject.set(k, n + 1);
      return n < MAX_PROJECT_THREADS;
    })
    .slice(0, Math.max(0, MAX_THREADS - mine.length));
  const keep = new Set([...mine, ...others].map((t) => t.id));
  return threads.filter((t) => keep.has(t.id));
}

function loadThreads(): Thread[] {
  try {
    const raw = appStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .filter((t) => t && typeof t.id === "string" && !seen.has(t.id) && (seen.add(t.id), true))
      .slice(0, MAX_THREADS)
      .map((t) => ({
        id: t.id,
        title: typeof t.title === "string" ? t.title.slice(0, 80) : "Project chat",
        msgs: Array.isArray(t.msgs)
          ? t.msgs
              .filter((m: unknown) => !!m && typeof (m as { role?: unknown }).role === "string" && typeof (m as { text?: unknown }).text === "string")
              .map((m: { role: string; text: string; note?: unknown; palette?: unknown; dropped?: unknown; assetQuery?: unknown; program?: unknown; programTag?: unknown; focus?: unknown }) => ({
                role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
                text: m.text.slice(0, 2000),
                ...(typeof m.note === "string" ? { note: m.note.slice(0, 300) } : {}),
                ...(Array.isArray(m.palette) ? { palette: (m.palette as unknown[]).filter((c): c is string => typeof c === "string").slice(0, 6) } : {}),
                ...(Array.isArray(m.dropped) ? { dropped: (m.dropped as unknown[]).filter((c): c is string => typeof c === "string").slice(0, 8) } : {}),
                ...(typeof m.assetQuery === "string" ? { assetQuery: m.assetQuery.slice(0, 120) } : {}),
                ...(m.role === "user" && typeof m.focus === "string" && m.focus ? { focus: m.focus.slice(0, 80) } : {}),
                ...(typeof m.program === "string" && m.program.length <= MAX_STORED_PROGRAM ? { program: m.program } : {}),
                ...(typeof m.program === "string" && typeof m.programTag === "string" && /^[A-Za-z0-9]{1,16}$/.test(m.programTag) ? { programTag: m.programTag } : {}),
              }))
              .slice(-20)
          : [],
        sessionId: typeof t.sessionId === "string" ? t.sessionId : null,
        ...(typeof t.docId === "string" || t.docId === null ? { docId: t.docId as string | null } : {}),
        ...(typeof t.at === "number" && Number.isFinite(t.at) ? { at: t.at } : {}),
      }));
  } catch {
    return [];
  }
}

function JimooPanel({ count, err }: { count: number; err: string }) {
  const hasObjects = useDoc((s) => s.objects.length > 0);
  // every chat is filed under one project: the rail, the active chat and the
  // AI session only ever see the open project's chats
  const projKey = useLibrary((s) => projectKey(s));
  const [threads, setThreads] = useState<Thread[]>(loadThreads);
  const [activeByProject, setActiveByProject] = useState<Record<string, string>>(loadActiveByProject);
  const visible = useMemo(() => threads.filter((t) => t.docId === projKey), [threads, projKey]);
  const remembered = activeByProject[projKey];
  const activeId = visible.some((t) => t.id === remembered)
    ? remembered
    : visible.reduce<Thread | null>((a, t) => (!a || (t.at ?? 0) > (a.at ?? 0) ? t : a), null)?.id ?? "";
  const setActiveId = (id: string) => setActiveByProject((p) => ({ ...p, [projectKey()]: id }));
  const active = visible.find((t) => t.id === activeId);
  const msgs = active?.msgs ?? EMPTY_MESSAGES;
  const [draft, setDraft] = useState("");
  const [histOpen, setHistOpen] = useState(false);
  const closeHist = useCallback(() => setHistOpen(false), []);
  const [pending, setPending] = useState(false);
  const [streaming, setStreaming] = useState("");
  const [provider, setProvider] = useState<Provider | "checking">("checking");
  const [providersInfo, setProvidersInfo] = useState<ProvidersInfo | null>(null);
  const [phase, setPhase] = useState<{ i: number; n: number; label: string; title?: string; steps?: string[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);
  const errTimerRef = useRef<number | undefined>(undefined);
  const threadsRef = useRef(threads);
  const activeIdRef = useRef(activeId);
  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);
  const histRef = useRef<HTMLDivElement>(null);
  // fallback banner: set on mock answers, cleared on next live success or dismiss
  const [fallbackBanner, setFallbackBanner] = useState<{ reason: string; errorKind?: string; provider?: string } | null>(null);
  const lastUserByThread = useRef<Record<string, string>>({});
  const lastModeByThread = useRef<Record<string, "build" | "review">>({});
  const persistTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    void checkHealth().then((p) => {
      if (alive) setProvider(p);
    });
    // a model switch saved elsewhere (picker, settings) re-reads the status
    // pill now instead of naming the old model until a fallback happens
    const onSaved = () => {
      void checkHealth().then((p) => { if (alive) setProvider(p); });
      void fetchProviders().then((info) => { if (alive && info) setProvidersInfo(info); });
    };
    window.addEventListener("gimoo:provider-saved", onSaved);
    return () => {
      alive = false;
      window.removeEventListener("gimoo:provider-saved", onSaved);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void fetchProviders().then((info) => { if (alive) setProvidersInfo(info); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const el = histRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, streaming, pending, phase]);

  // persist threads locally so tab switches / reloads never wipe chat (debounced + capped)
  useEffect(() => {
    if (persistTimer.current) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      try {
        const capped = capThreads(threads, projKey).map((t) => ({ ...t, msgs: newestProgramOnly(t.msgs.slice(-20)) }));
        try {
          appStorage.setItem(THREADS_KEY, JSON.stringify(capped));
        } catch {
          // storage full: the chats matter more than the programs behind them
          appStorage.setItem(THREADS_KEY, JSON.stringify(capped.map((t) => ({ ...t, msgs: t.msgs.map(withoutProgram) }))));
        }
        // only projects that still have chats keep a remembered one
        const keys = new Set(capped.map((t) => t.docId));
        const act = Object.fromEntries(Object.entries(activeByProject).filter(([k]) => keys.has(k)));
        localStorage.setItem(ACTIVE_BY_PROJECT_KEY, JSON.stringify(act));
      } catch {
        // private mode / quota: keep working in memory
      }
    }, 500);
    return () => {
      if (persistTimer.current) window.clearTimeout(persistTimer.current);
    };
  }, [threads, activeByProject, projKey]);

  // a project with no chat yet (new, or never chatted) gets an empty one
  useEffect(() => {
    if (visible.length > 0) return;
    const id = newThreadId();
    setThreads((prev) => (prev.some((t) => t.docId === projKey) ? prev : [...prev, { id, title: "Chat 1", msgs: [], sessionId: null, docId: projKey, at: Date.now() }]));
    setActiveByProject((p) => ({ ...p, [projKey]: id }));
  }, [visible.length, projKey]);

  // coalesced streaming: batch deltas ~100ms to stop per-token re-render + scroll churn
  const deltaBuf = useRef("");
  const deltaTimer = useRef<number | undefined>(undefined);
  const flushDelta = () => {
    const d = deltaBuf.current;
    deltaBuf.current = "";
    if (d) setStreaming((s) => s + d);
  };
  const onDelta = (d: string) => {
    deltaBuf.current += d;
    if (deltaTimer.current) return;
    deltaTimer.current = window.setTimeout(() => {
      deltaTimer.current = undefined;
      flushDelta();
    }, 100);
  };

  const ensureSession = async (thread: Thread, firstText: string, signal?: AbortSignal): Promise<string | null> => {
    if (thread.sessionId) return thread.sessionId;
    const title = firstText.slice(0, 60) || thread.title;
    const id = (await createSession(title, thread.id, signal)) ?? `local-${thread.id}-${Date.now().toString(36)}`;
    setThreads((prev) => prev.map((t) => (t.id === thread.id ? { ...t, sessionId: id, title } : t)));
    return id;
  };

  const newThread = () => {
    const id = newThreadId();
    const key = projectKey();
    setThreads((prev) => {
      const n = prev.filter((t) => t.docId === key).length;
      return capThreads([...prev, { id, title: `Chat ${n + 1}`, msgs: [], sessionId: null, docId: key, at: Date.now() }], key);
    });
    setActiveId(id);
  };

  // Home → Jimoo hand-off: once the project's chat exists, send the prompt
  // typed on Home into a thread of its own (never appended to an older
  // chat). Re-runs after the new-thread state lands.
  const homePrompt = useLibrary((s) => s.pendingPrompt);
  const docGen = useDoc((s) => s.docGen);
  useEffect(() => {
    if (!homePrompt || pendingRef.current || docGenRef.current !== docGen) return;
    const cur = threadsRef.current.find((t) => t.id === activeIdRef.current && t.docId === projectKey());
    if (!cur) return; // the project's first chat is still being created
    if (cur.msgs.length > 0) {
      newThread();
      return;
    }
    const text = useLibrary.getState().takePendingPrompt();
    if (text) void send(text, { mode: "build" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homePrompt, activeId, threads, docGen]);

  const renameThread = (id: string, title: string) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title: title.slice(0, 80) } : t)));
  };

  // the active one may go too: activeId falls back to the project's newest
  // chat, and a project left with none gets a fresh one (effect above)
  const deleteThread = (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
  };

  // Document switches (newDoc/loadDoc/applyTemplate bump docGen) need no
  // fork: the new document's chats are filed under its own project key, so
  // reopening a project resumes its chat and a new one starts empty.
  // seeded from the module-level marker: Home creates the new document while
  // this panel is unmounted, so a ref seeded at mount never saw the change
  const docGenRef = useRef(lastSeenDocGen ?? docGen);
  useEffect(() => {
    if (docGenRef.current === docGen) {
      lastSeenDocGen = docGen;
      return;
    }
    // the USER replaced the document mid-turn (New/Open/template): stop the
    // turn so its later rounds never land in the new document. Jimoo's own
    // fresh project already moved docGenRef (onOwnDocChange), so it's equal.
    if (pendingRef.current) abortRef.current?.abort();
    docGenRef.current = docGen;
    lastSeenDocGen = docGen;
    setFallbackBanner(null);
    setPhase(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docGen, pending]);

  const send = useCallback(
    async (raw: string, opts: { retry?: boolean; mode?: "build" | "review" } = {}) => {
      const text = raw.trim().slice(0, 2000);
      if (!text || pendingRef.current) return;
      const threadIdAtSend = activeIdRef.current;
      // only this project's chat — never another project's (its session
      // carries that project's brief and palette)
      const threadNow = threadsRef.current.find((t) => t.id === threadIdAtSend && t.docId === projectKey());
      if (!threadNow) return;
      pendingRef.current = true;
      const requestMode = opts.mode ?? lastModeByThread.current[threadIdAtSend] ?? "build";
      lastModeByThread.current[threadIdAtSend] = requestMode;
      const msgsAtSend = threadNow?.msgs ?? [];
      // Focus tool: the pinned objects become the turn's selection (the brain
      // reads "selected" as the target) and the request is scoped to them
      const docAtSend = useDoc.getState();
      const focusIds = liveFocus(docAtSend.objects, docAtSend.aiFocus);
      const focusText = focusIds.length ? focusLabel(docAtSend.objects, focusIds) : "";
      if (focusIds.length) docAtSend.setSelection(focusIds);
      const setMsgsFor = (tid: string, next: JimooMsg[] | ((m: JimooMsg[]) => JimooMsg[])) => {
        setThreads((prev) =>
          prev.map((t) => (t.id === tid ? { ...t, msgs: typeof next === "function" ? next(t.msgs) : next, at: Date.now() } : t))
        );
      };
      // retry reuses the existing user bubble — no duplicate
      const next: JimooMsg[] = opts.retry ? [...msgsAtSend] : [...msgsAtSend, { role: "user", text, ...(focusText ? { focus: focusText } : {}) }];
      if (!opts.retry) setMsgsFor(threadIdAtSend, next);
      lastUserByThread.current[threadIdAtSend] = text;
      setFallbackBanner(null);
      setDraft("");
      setPending(true);
      setStreaming("");
      setPhase({ i: 1, n: 2, label: "Contacting brain…" });
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        if (provider === "offline") {
          const p = await checkHealth();
          setProvider(p);
          if (p === "offline") throw new Error("backend not running — start it with run.bat");
        }
        // Jimoo Studio: a new design on an empty canvas with the Claude, Gemini or OpenAI brain
        // is written as a kit program (tasks/plan-2026-11-05-jimoo-3.md).
        // No Claude / budget / network before anything landed → the existing
        // pipeline below takes the turn as if Studio never ran.
        // Follow-ups on a Studio design: big asks (redesign, polish, a new
        // style) are Studio EDITS of the program behind the canvas; small
        // tweaks (a colour, a size, a move) take the instant ops pipeline.
        const baseNow = studioBase(msgsAtSend, useDoc.getState().objects);
        // focused asks are targeted edits: the ops pipeline, never a Studio rewrite
        const route = focusIds.length ? null : studioRoute({
          enabled: setting("jimoo.studio"),
          choice: getStoredProvider(),
          active: lastProviders()?.active ?? (isLiveProvider(provider) ? provider : null),
          objects: useDoc.getState().objects,
          text,
          mode: requestMode,
          hasBase: !!baseNow,
        });
        if (route) {
          const doc = useDoc.getState();
          const editing = route === "edit" && baseNow ? baseNow : null;
          const brain = studioBrain(getStoredProvider(), lastProviders()?.active ?? (isLiveProvider(provider) ? provider : null)) ?? "claude";
          // a brief that names a format ("instagram post") sets the page —
          // only on a truly empty canvas, inside the turn's one undo step
          // an explicit size ("5x5 ft flex") wins; a print size the person chose
          // (custom + print) is never swapped for a preset the words suggest
          const empty = !editing && doc.objects.length === 0;
          const sized = empty ? sizeFromBrief(text) : null;
          const chosenPrint = doc.page.presetId === "custom" && !!doc.page.print;
          const preset = empty && !sized && !chosenPrint ? presetById(matchPreset(text) ?? "") : undefined;
          const target: Page | null = sized && (sized.w !== doc.page.w || sized.h !== doc.page.h || JSON.stringify(sized.print) !== JSON.stringify(doc.page.print))
            ? { ...doc.page, ...sized, print: sized.print }
            : preset && (preset.w !== doc.page.w || preset.h !== doc.page.h || preset.id !== doc.page.presetId)
              ? { ...doc.page, ...presetPage(preset), print: preset.print }
              : null;
          if (target && !target.print) delete target.print;
          const pg = target ?? doc.page;
          const studioPage = { w: pg.w, h: pg.h, presetId: pg.presetId, name: pg.name, ...(pg.fill ? { fill: pg.fill } : {}) };
          const commit = beginStudioCommit(editing ? { replaceTag: editing.tag } : { page: target });
          const kind = editing ? "edit" : "generate";
          let landedProgram = "";
          let polishKept = false;
          setPhase(studioPhase(editing ? "reading" : "designing", kind));
          let result: StudioResult;
          try {
            // an edit shows the brain the canvas as it is now (hand edits
            // included): Orion 2.0m Pro and Orion Pro look before they edit
            let image: StudioImage | null = null;
            if (editing && (brain === "claude" || brain === "openai")) {
              try {
                const { renderCritiqueImage } = await import("../ai/studio/raster");
                image = await renderCritiqueImage(doc.objects.filter((o) => !o.hidden), studioPage);
              } catch {
                image = null;
              }
            }
            result = await runStudio({
              brief: text,
              provider: brain,
              engine: setting("jimoo.engine"),
              page: studioPage,
              signal: ctrl.signal,
              ...(editing ? { base: {
                program: editing.program, tag: editing.tag, canvas: doc.objects,
                selection: describeSelection(doc.objects, doc.selection), image,
              } } : {}),
              onStage: (st) => setPhase(studioPhase(st, kind)),
              onDesign: (objs, info) => {
                if (commit.apply(objs)) landedProgram = info.program;
                else if (commit.committed()) polishKept = true;
              },
            });
          } finally {
            commit.finish();
          }
          const tagOf = (r: StudioResult) => (r.ok ? r.runTag : editing?.tag);
          const keepProgram = (src: string) => {
            const tag = tagOf(result);
            return src && src.length <= MAX_STORED_PROGRAM ? { program: src, ...(tag ? { programTag: tag } : {}) } : {};
          };
          if (result.ok && result.unchanged) {
            const r = result;
            setMsgsFor(threadIdAtSend, (m) => [...m, { role: "assistant", text: r.reply, note: studioNote(r, false, true) }]);
            return;
          }
          if (commit.committed() && !editing) {
            // a Studio chat is named after its brief, like a session-backed one
            setThreads((prev) => prev.map((t) => (t.id === threadIdAtSend && /^Chat \d+$/.test(t.title) ? { ...t, title: text.slice(0, 60) } : t)));
          }
          if (result.ok) {
            const r = result;
            setMsgsFor(threadIdAtSend, (m) => [...m, { role: "assistant", text: r.reply, note: studioNote(r, polishKept, !!editing), ...keepProgram(landedProgram || r.program) }]);
            return;
          }
          const fail = result;
          if (fail.kind === "cancelled") {
            if (fail.committed) {
              setMsgsFor(threadIdAtSend, (m) => [...m, { role: "assistant", text: fail.reply || "Here's a design.", note: "Stopped — kept this version. Undo restores the previous canvas.", ...keepProgram(landedProgram || fail.program || "") }]);
            }
            return;
          }
          if (!studioShouldFallback(fail)) {
            setMsgsFor(threadIdAtSend, (m) => [...m, {
              role: "assistant",
              text: fail.kind === "refusal"
                ? "I can't design that one — the request was declined. Try describing it differently."
                : `I couldn't get a working design this time (${brandText(fail.message)}). Nothing was changed — try again, or reword the brief.`,
            }]);
            return;
          }
          noteStudioUnavailable(fail.kind);
          setPhase({ i: 1, n: 2, label: "Contacting brain…" });
        }
        const sessionId = await ensureSession(threadNow, text, ctrl.signal);
        const history: ChatMessage[] = next.map((m) => ({ role: m.role, text: m.text }));
        if (focusIds.length && history.length && history[history.length - 1].role === "user") {
          const last = history[history.length - 1];
          history[history.length - 1] = { ...last, text: focusPrompt(useDoc.getState().objects, focusIds, last.text) };
        }
        let failReason = "";
        let failKind = "";
        // edits must not be summarised as "Built project"
        const startedEmpty = useDoc.getState().objects.length === 0;
        const outcome = await runAgentLoop(history, {
          signal: ctrl.signal,
          onDelta,
          sessionId,
          // brain choice (gemini/groq/auto) from the switch
          provider: getStoredProvider(),
          mode: requestMode,
          // Jimoo started a fresh project: this chat follows it (no fork)
          onOwnDocChange: (gen) => {
            docGenRef.current = gen;
            lastSeenDocGen = gen;
            // re-filed under the fresh project (a new draft) and opened there
            const key = projectKey();
            setThreads((prev) => prev.map((t) => (t.id === threadIdAtSend ? { ...t, docId: key, at: Date.now() } : t)));
            setActiveByProject((p) => ({ ...p, [key]: threadIdAtSend }));
          },
          onRound: (result, round) => {
            void round;
            deltaBuf.current = "";
            if (deltaTimer.current) {
              window.clearTimeout(deltaTimer.current);
              deltaTimer.current = undefined;
            }
            setStreaming("");
            if (result.phase) {
              setPhase({
                i: result.phase.i,
                n: result.phase.n,
                label: result.phase.label,
                title: result.projectTitle,
              });
            } else if (!result.fallback) {
              setPhase(null);
            }
            // empty bubble guard: no reply and no palette means nothing to show
            if (!result.reply && !result.palette?.length) return;
            if (result.fallback) {
              if (result.reason) failReason = result.reason;
              if (result.errorKind) failKind = result.errorKind;
              if (!result.phase) setPhase({ i: round, n: 2, label: "Mock answering…" });
            }
            if (result.fallbackNote) {
              bustHealthCache();
              void checkHealth().then(setProvider);
              void fetchProviders().then((info) => info && setProvidersInfo(info));
            }
            if (result.errorKind === "quota") {
              failReason = result.reason || result.reply;
              failKind = "quota";
              setFallbackBanner({ reason: failReason, errorKind: "quota", provider: result.provider });
            }
            setMsgsFor(threadIdAtSend, (m) => [...m, { role: "assistant", text: result.errorKind ? brandText(result.reply) : result.reply, note: result.fallbackNote, palette: result.palette, dropped: result.dropped, assetQuery: result.assetQuery, ...(result.variants?.length ? { variants: result.variants, gen: useDoc.getState().docGen } : {}) }]);
          },
        });
        if (outcome.fallbackRounds > 0) {
          if (outcome.lastError) failReason = outcome.lastError;
          if (outcome.errorKind) failKind = outcome.errorKind;
          // health cache would hide recovery for 15s — re-check now
          bustHealthCache();
          void checkHealth().then(setProvider);
          setFallbackBanner({ reason: failReason || "Brain failed", errorKind: failKind });
        } else if (outcome.errorKind === "quota") {
          setFallbackBanner((current) => current ?? { reason: outcome.lastError || "Provider quota reached", errorKind: "quota" });
        } else {
          setFallbackBanner(null);
        }
        const allFallback = outcome.fallbackRounds > 0 && outcome.fallbackRounds >= outcome.rounds;
        if (outcome.appliedOps > 0 && !allFallback) {
          const title = outcome.projectTitle ?? "project";
          const n = outcome.appliedOps;
          setMsgsFor(threadIdAtSend, (m) => [
            ...m,
            {
              role: "assistant",
              text: startedEmpty
                ? `Built "${title}" (${n} object${n === 1 ? "" : "s"}). Undo restores it, Continue polishes it.`
                : `Updated ${n} object${n === 1 ? "" : "s"}. Undo restores the previous version.`,
            },
          ]);
        } else if (outcome.appliedOps > 0 && allFallback) {
          // mark honestly: mock draft applied, the live brain never answered
          setMsgsFor(threadIdAtSend, (m) => [
            ...m,
            {
              role: "assistant",
              text: "Mock draft applied (brain never answered) — hit Retry for the real design. Undo restores it.",
            },
          ]);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "request failed";
        if (msg !== "stopped") {
          useDoc.setState({ jimooError: msg });
          if (errTimerRef.current) window.clearTimeout(errTimerRef.current);
          const at = Date.now();
          (errTimerRef as { _at?: number })._at = at;
          errTimerRef.current = window.setTimeout(() => {
            if ((errTimerRef as { _at?: number })._at === at) useDoc.setState({ jimooError: "" });
          }, 3000);
          setMsgsFor(threadIdAtSend, (m) => [...m, { role: "assistant", text: `Hmm — ${msg}.` }]);
        }
      } finally {
        abortRef.current = null;
        pendingRef.current = false;
        if (deltaTimer.current) {
          window.clearTimeout(deltaTimer.current);
          deltaTimer.current = undefined;
        }
        deltaBuf.current = "";
        setPending(false);
        setStreaming("");
        setPhase(null);
      }
    },
    // stable: all live state via refs, no stale-closure resubscribes
    [provider]
  );

  const retryBrain = () => {
    const id = activeIdRef.current;
    const t = (lastUserByThread.current[id] ?? "").trim();
    if (!t || pendingRef.current) return;
    void send(t, { retry: true, mode: lastModeByThread.current[id] ?? "build" });
  };

  const stop = () => {
    abortRef.current?.abort();
  };
  // unmount: never leave timers or fetches running
  useEffect(() => {
    return () => {
      if (deltaTimer.current) window.clearTimeout(deltaTimer.current);
      if (persistTimer.current) window.clearTimeout(persistTimer.current);
      if (errTimerRef.current) window.clearTimeout(errTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const applyPalette = (colors: string[]) => {
    if (!Array.isArray(colors) || colors.length < 3) return;
    useDoc.getState().setJimooPalette(colors.slice(0, 6));
  };
  const isLegacyFallbackText = (t: string) =>
    t.startsWith("[Gemini unavailable") || t.startsWith("[Brain unavailable") || t.startsWith("[mock fallback");
  // Only the LATEST answer decides: notes also ride on successful answers
  // ("Groq handled this request", "preview skipped…"), and scanning the whole
  // thread for any note pinned the pill to "offline answer" forever after one.
  const lastReply = [...msgs].reverse().find((m) => m.role === "assistant" && !/^(Built "|Updated \d|Mock draft applied)/.test(m.text));
  const fallbackActive =
    (fallbackBanner != null && fallbackBanner.errorKind !== "quota") ||
    (!!lastReply && (isLegacyFallbackText(lastReply.text) || /^Brain unavailable/.test(lastReply.note ?? "")));
  // variations belong to the newest build — the "Built…/Updated…" note that
  // follows it must not hide them (it is always the last message)
  let lastVariantIdx = -1;
  // …but only while that build is the latest exchange (reply + its note):
  // an older variation applied after later edits would replace those edits
  // …and only on the document they were built for (another thread's strip
  // would recompose the CURRENT canvas)
  for (let k = msgs.length - 1; k >= Math.max(0, msgs.length - 2); k--) if (msgs[k].variants?.length && msgs[k].gen === docGen) { lastVariantIdx = k; break; }
  const pill =
    fallbackActive && isLiveProvider(provider)
      ? { label: "offline answer", title: `${modelName(provider)} didn't answer — an offline design was used. Retry when ready.` }
      : isLiveProvider(provider)
        ? { label: `${modelName(provider)} · live`, title: `${modelName(provider)} is connected` }
        : provider === "mock"
          ? { label: "Offline mode", title: "No AI key set — add one in .env for the live Orion models" }
          : provider === "offline"
            ? { label: "Offline", title: "AI backend not running — start it with run.bat" }
            : { label: "…", title: "Connecting" };

  const coreState: CoreState =
    provider === "offline"
      ? "offline"
      : fallbackActive
        ? "fallback"
        : pending
            ? streaming
              ? "streaming"
              : "thinking"
            : "idle";
  const liveDot = isLiveProvider(provider) && !fallbackActive ? "" : fallbackActive ? "mock" : "off";

  return (
    <div className="jm-panel">
      <header className="jm-top">
        <JimooCore state={coreState} size={40} />
        <span className="jm-top-txt">
          <span className="jm-top-name">{active && active.msgs.length > 0 ? active.title : "Jimoo"}</span>
          <span className="jm-top-status" title={`${pill.title} · sees ${count} object${count === 1 ? "" : "s"} on the canvas`}>
            <span className={`jm-live-dot ${liveDot}`} aria-hidden="true" />
            {fallbackActive ? "offline answer" : pill.label}
          </span>
        </span>
        <button
          type="button"
          className="jm-ghost"
          onClick={() => setHistOpen(true)}
          title="Chat history"
          aria-label="Chat history"
          aria-haspopup="dialog"
          aria-expanded={histOpen}
        >
          <HistoryIcon size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="jm-ghost"
          onClick={() => {
            if (pendingRef.current) return;
            newThread();
          }}
          disabled={pending}
          title="New chat"
          aria-label="New chat"
        >
          <SquarePen size={17} aria-hidden="true" />
        </button>
      </header>
      <SessionRail
        open={histOpen}
        onClose={closeHist}
        threads={visible}
        activeId={activeId}
        onSelect={(id) => {
          if (pendingRef.current) return;
          setActiveId(id);
        }}
        onNew={() => {
          if (pendingRef.current) return;
          newThread();
        }}
        onRename={(id, t) => {
          if (pendingRef.current) return;
          renameThread(id, t);
        }}
        onDelete={(id) => {
          // never delete the thread mid-flight — messages would burn (idle, the
          // active one can go: deleteThread re-points activeId)
          if (pendingRef.current) return;
          deleteThread(id);
        }}
        disabled={pending}
      />
      <div
        className="jm-history"
        ref={histRef}
        role="log"
        aria-live="polite"
        aria-label="Jimoo conversation"
      >
        {msgs.length === 0 && !pending && <PromptCards onPick={(s) => void send(s)} disabled={pending} />}
        {msgs.map((m, i) => {
          // mock answers carry a "Brain unavailable…" note; older persisted
          // threads carry legacy "[Gemini unavailable" / "[Brain unavailable"
          // prefixes. Other notes (rerouted to Groq, preview skipped) are live.
          const isMock =
            m.role === "assistant" &&
            (/^Brain unavailable/.test(m.note ?? "") || isLegacyFallbackText(m.text));
          if (m.role === "user") return <UserBubble key={i} text={m.text} focus={m.focus} />;
          return (
            <div key={i}>
              <AiBubble
                text={m.text}
                note={m.note}
                dropped={m.dropped}
                isMock={isMock}
                palette={m.palette}
                onApplyPalette={m.palette?.length ? applyPalette : undefined}
                variants={!pending && i === lastVariantIdx ? m.variants : undefined}
                studio={!!m.program}
              />
              {m.assetQuery && <AssetPicker key={`${activeId}-${i}-${m.assetQuery}`} query={m.assetQuery} />}
            </div>
          );
        })}
        {pending && (
          <AiBubble text={streaming || undefined} streaming />
        )}
      </div>
      <PhaseTimeline
        phase={phase}
        fallback={fallbackBanner}
        onRetry={retryBrain}
        onSwitchProvider={(fallbackBanner?.errorKind === "quota" || fallbackBanner?.errorKind === "auth") && providersInfo?.available[
          (fallbackBanner.provider || getStoredProvider()) === "groq" ? "gemini" : "groq"
        ] ? async () => {
          const info = await fetchProviders();
          const current = fallbackBanner.provider || getStoredProvider();
          const target: ProviderChoice = current === "groq" ? "gemini" : "groq";
          if (!info?.available[target]) return;
          storeProvider(target);
          await setServerProvider(target);
          bustHealthCache();
          window.dispatchEvent(new CustomEvent("gimoo:provider-change", { detail: target }));
          setProvider(target);
          const text = lastUserByThread.current[activeIdRef.current];
          if (text) void send(text, { retry: true, mode: lastModeByThread.current[activeIdRef.current] ?? "build" });
        } : undefined}
        onDismiss={() => setFallbackBanner(null)}
        pending={pending}
      />
      {provider === "offline" && (
        <div className="jm-offline" role="status">
          <span className="jm-offline-dot" aria-hidden="true" />
          AI is offline — start it with run.bat
        </div>
      )}
      <FocusChip />
      <Composer
        draft={draft}
        setDraft={setDraft}
        pending={pending}
        streaming={streaming}
        onSend={(t) => void send(t)}
        onStop={stop}
        tools={<>
          <StudioToggle disabled={pending} />
          {hasObjects ? (
          <button
            type="button"
            className="jm-tool"
            disabled={pending}
            title="Jimoo looks at the design and fixes only real visual problems"
            onClick={() => void send("Review the visible design. Fix only concrete visual defects and preserve the current concept.", { mode: "review" })}
          >
            <WandSparkles size={14} aria-hidden="true" />
            Review
          </button>
          ) : null}
        </>}
        model={<ProviderSwitch disabled={pending} />}
      />
      <div className="jm-fine">Jimoo can make mistakes — Undo always brings back your design.</div>
      <div className="vl-jimoo-err">{err}</div>
    </div>
  );
}

const DOCK_TABS = [
  { id: "jimoo", label: "Jimoo AI", Icon: Sparkles },
  { id: "design", label: "Design", Icon: SlidersHorizontal },
  { id: "photos", label: "Photos", Icon: Images },
  { id: "brand", label: "Brand", Icon: Palette },
] as const;

export default function RightDock({ inSheet = false }: { inSheet?: boolean }) {
  const tab = useDoc((s) => s.dockTab);
  const setTab = useDoc((s) => s.setDockTab);
  const dockOpen = useDoc((s) => s.dockOpen);
  // remembered collapse (tablet/desktop); the phone sheet ignores it
  useEffect(() => {
    try {
      if (localStorage.getItem(DOCK_OPEN_KEY) === "0") useDoc.getState().setDockOpen(false);
    } catch {
      // storage blocked: default open
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(DOCK_OPEN_KEY, dockOpen ? "1" : "0");
    } catch {
      // ignore
    }
  }, [dockOpen]);
  // Photos mounts on first open (no quota spent at startup), then stays
  // mounted so results + scroll position survive tab switches
  const [photosMounted, setPhotosMounted] = useState(tab === "photos");
  if (tab === "photos" && !photosMounted) setPhotosMounted(true); // latch on first open
  const [dockW, setDockW] = useState<number>(() => readDockW());
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const err = useDoc((s) => s.jimooError);
  // the count only: subscribing to `objects` re-rendered the dock every drag frame
  const count = useDoc((s) => s.objects.length);

  // publish width to the shell grid (inherits via :root) + persist
  useEffect(() => {
    document.documentElement.style.setProperty("--dock-w", `${dockOpen || inSheet ? dockW : 0}px`);
    try {
      localStorage.setItem(DOCK_W_KEY, String(dockW));
    } catch {
      // private mode: keep working in memory
    }
  }, [dockW, dockOpen, inSheet]);

  const onResizerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      dragRef.current = { startX: e.clientX, startW: dockW };
      setResizing(true);
      document.body.classList.add("vl-dock-resizing");
    },
    [dockW]
  );

  useEffect(() => {
    if (!resizing) return;
    const move = (e: PointerEvent) => {
      const g = dragRef.current;
      if (!g) return;
      setDockW(clampDockW(g.startW + (g.startX - e.clientX)));
    };
    const up = () => {
      dragRef.current = null;
      setResizing(false);
      document.body.classList.remove("vl-dock-resizing");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [resizing]);

  const resetDockW = () => setDockW(DOCK_W_DEFAULT);
  const toggleWide = () =>
    setDockW((w) => (w > DOCK_W_DEFAULT + 40 ? DOCK_W_DEFAULT : 460));

  return (
    <aside className={`vl-dock${inSheet ? " in-sheet" : ""}${!dockOpen && !inSheet ? " closed" : ""}`} aria-label="Right dock" aria-hidden={!dockOpen && !inSheet ? true : undefined}>
      {!inSheet && (
      <div
        className={`vl-dock-resizer${resizing ? " dragging" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize AI panel"
        aria-valuemin={DOCK_W_MIN}
        aria-valuemax={DOCK_W_MAX}
        aria-valuenow={dockW}
        tabIndex={0}
        title="Drag to resize · double-click resets"
        onPointerDown={onResizerDown}
        onDoubleClick={resetDockW}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); setDockW((w) => clampDockW(w + 8)); }
          else if (e.key === "ArrowRight") { e.preventDefault(); setDockW((w) => clampDockW(w - 8)); }
          else if (e.key === "Home") { e.preventDefault(); resetDockW(); }
        }}
      />
      )}
      <div className="vl-tabs">
        {/* labels collapse to icons when the strip is narrow (container
            query in skin.css): the active tab keeps its label */}
        <div className="vl-tabs-pill" role="tablist" aria-label="Panel">
          {DOCK_TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              aria-label={label}
              title={label}
              className={`vl-tab${tab === id ? " active" : ""}`}
              onClick={() => setTab(id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span className="vl-tab-label">{label}</span>
            </button>
          ))}
        </div>
        {!inSheet && (
        <button
          className="vl-dock-toggle"
          onClick={toggleWide}
          title={dockW > DOCK_W_DEFAULT + 40 ? "Shrink panel to default" : "Expand panel wide"}
          aria-label={dockW > DOCK_W_DEFAULT + 40 ? "Shrink AI panel" : "Expand AI panel"}
        >
          {dockW > DOCK_W_DEFAULT + 40 ? "»" : "«"}
        </button>
        )}
      </div>
      <div className="vl-dock-body">
        {/* Jimoo stays MOUNTED while hidden: unmounting it on a tab switch
            aborted a running AI request and dropped unsaved chat */}
        <div style={{ display: tab === "jimoo" ? "contents" : "none" }}>
          <JimooPanel count={count} err={err} />
        </div>
        {tab === "design" && <DesignPanel />}
        {photosMounted && (
          <div style={{ display: tab === "photos" ? "contents" : "none" }}>
            <PhotosPanel />
          </div>
        )}
        {tab === "brand" && <BrandPanel />}
      </div>
    </aside>
  );
}
