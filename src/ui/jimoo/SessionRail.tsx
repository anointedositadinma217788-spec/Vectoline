import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m as motion } from "framer-motion";
import { Check, Pencil, Search, SquarePen, Trash2, X } from "lucide-react";

export interface RailThread {
  id: string;
  title: string;
  msgs: { role: string; text: string }[];
  sessionId: string | null;
  /** last activity (ms) — groups the list by day */
  at?: number;
}

const DAY = 86_400_000;

/** Today / Yesterday / Previous 7 days / Older, like Claude and ChatGPT. */
function bucketOf(at: number | undefined, now: number): string {
  if (!at) return "Older";
  const startToday = new Date(now).setHours(0, 0, 0, 0);
  if (at >= startToday) return "Today";
  if (at >= startToday - DAY) return "Yesterday";
  if (at >= startToday - 7 * DAY) return "Previous 7 days";
  return "Older";
}
const BUCKETS = ["Today", "Yesterday", "Previous 7 days", "Older"];

/** Chat history — a drawer over the chat (this project's chats only):
 *  new chat, search, chats grouped by day; rename/delete on hover. */
export default function SessionRail({
  open,
  onClose,
  threads,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  disabled,
}: {
  open: boolean;
  onClose: () => void;
  threads: RailThread[];
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <AnimatePresence>
      {open && (
        <Drawer
          onClose={onClose}
          threads={threads}
          activeId={activeId}
          onSelect={onSelect}
          onNew={onNew}
          onRename={onRename}
          onDelete={onDelete}
          disabled={disabled}
        />
      )}
    </AnimatePresence>
  );
}

/** The open drawer: mounts on each open, so search and rename start fresh
 *  and "Today" is measured from the moment it opened. */
function Drawer({
  onClose,
  threads,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDelete,
  disabled,
}: {
  onClose: () => void;
  threads: RailThread[];
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [now] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);
  // Escape closes the drawer (a rename in progress takes Escape first)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, onClose]);

  const needle = q.trim().toLowerCase();
  const filtered = threads
    .filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.msgs.some((m) => m.text.toLowerCase().includes(needle)))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const groups = BUCKETS.map((b) => ({ label: b, items: filtered.filter((t) => bucketOf(t.at, now) === b) })).filter((g) => g.items.length > 0);
  const preview = (t: RailThread) => {
    const last = [...t.msgs].reverse().find((m) => m.text.trim());
    return last ? last.text.replace(/\s+/g, " ").slice(0, 80) : "No messages yet";
  };
  const commitRename = (id: string) => {
    if (draft.trim()) onRename(id, draft.trim());
    setEditing(null);
  };

  return (
    <>
      <motion.div
        className="jm-hist-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.aside
        className="jm-hist"
        role="dialog"
        aria-label="Chat history"
        initial={{ x: "-6%", opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: "-6%", opacity: 0 }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }}
        onAnimationComplete={() => searchRef.current?.focus({ preventScroll: true })}
      >
        <div className="jm-hist-head">
          <span className="jm-hist-title">Chats</span>
          <button type="button" className="jm-ghost" onClick={onClose} aria-label="Close chat history" title="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="jm-hist-new"
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            onNew();
            onClose();
          }}
        >
          <SquarePen size={15} aria-hidden="true" />
          New chat
        </button>
        <label className="jm-hist-search">
          <Search size={14} aria-hidden="true" />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
          />
        </label>
        <div className="jm-hist-list">
          {groups.map((g) => (
            <section key={g.label} className="jm-hist-group" aria-label={g.label}>
              <div className="jm-hist-label">{g.label}</div>
              {g.items.map((t) => (
                <div key={t.id} className={`jm-hist-row${t.id === activeId ? " active" : ""}`}>
                  {editing === t.id ? (
                    <form
                      className="jm-hist-edit"
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(t.id);
                      }}
                    >
                      <input
                        autoFocus
                        value={draft}
                        maxLength={80}
                        onChange={(e) => setDraft(e.target.value)}
                        onBlur={() => commitRename(t.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditing(null);
                          }
                        }}
                        aria-label="Chat name"
                      />
                      <button type="submit" className="jm-ghost" aria-label="Save name">
                        <Check size={14} aria-hidden="true" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="jm-hist-main"
                        disabled={disabled}
                        onClick={() => {
                          if (disabled) return;
                          onSelect(t.id);
                          onClose();
                        }}
                      >
                        <span className="jm-hist-name">{t.title}</span>
                        <span className="jm-hist-prev">{preview(t)}</span>
                      </button>
                      <span className="jm-hist-acts">
                        <button
                          type="button"
                          className="jm-ghost"
                          title="Rename"
                          aria-label={`Rename ${t.title}`}
                          disabled={disabled}
                          onClick={() => {
                            setEditing(t.id);
                            setDraft(t.title);
                          }}
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="jm-ghost danger"
                          title="Delete"
                          aria-label={`Delete ${t.title}`}
                          disabled={disabled || threads.length <= 1}
                          onClick={() => onDelete(t.id)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </span>
                    </>
                  )}
                </div>
              ))}
            </section>
          ))}
          {groups.length === 0 && (
            <div className="jm-hist-empty">{needle ? `No chats match “${q.trim()}”.` : "No chats yet."}</div>
          )}
        </div>
        <div className="jm-hist-foot">Chats belong to this project only.</div>
      </motion.aside>
    </>
  );
}
