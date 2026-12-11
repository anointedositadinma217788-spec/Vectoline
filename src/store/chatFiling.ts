// Jimoo chats are filed per project (RightDock reads/writes THREADS_KEY; each
// chat's `docId` is the project key). The library keeps that filing in step
// with a project's life: a duplicate gets copies of its chats, a project that
// is deleted for good takes its chats with it. These run on Home, where the
// chat panel is unmounted (it reloads from storage when the editor opens).

import { appStorage } from "./appStorage";

export const THREADS_KEY = "gimoo.jimoo.threads.v1";

type StoredThread = { id: string; docId?: string | null; sessionId?: string | null; [k: string]: unknown };

function read(): StoredThread[] | null {
  try {
    const raw = appStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t) => t && typeof t === "object" && typeof t.id === "string") : null;
  } catch {
    return null; // unreadable: leave it alone
  }
}

function write(threads: StoredThread[]): void {
  try {
    appStorage.setItem(THREADS_KEY, JSON.stringify(threads));
  } catch {
    // quota: the copy simply has no chats
  }
}

/** A duplicated project gets copies of the source's chats (new ids; no AI
 *  session — the copy's first message starts its own). */
export function copyProjectChats(from: string, to: string): void {
  const threads = read();
  if (!threads) return;
  const stamp = Date.now().toString(36);
  const copies = threads
    .filter((t) => t.docId === from)
    .map((t, i) => ({ ...t, id: `t${stamp}-c${i}${Math.random().toString(36).slice(2, 5)}`, docId: to, sessionId: null }));
  if (copies.length) write([...threads, ...copies]);
}

/** A project deleted for good: its chats go too. */
export function dropProjectChats(id: string): void {
  const threads = read();
  if (!threads) return;
  const next = threads.filter((t) => t.docId !== id);
  if (next.length !== threads.length) write(next);
}

/** Clear cache: chats filed under a project that no longer exists. Chats with
 *  no project (older versions) are kept. */
export function dropOrphanChats(keep: Set<string>): { count: number; chars: number } {
  const threads = read();
  if (!threads) return { count: 0, chars: 0 };
  const gone = threads.filter((t) => typeof t.docId === "string" && t.docId && !keep.has(t.docId));
  if (!gone.length) return { count: 0, chars: 0 };
  write(threads.filter((t) => !gone.includes(t)));
  return { count: gone.length, chars: JSON.stringify(gone).length };
}
