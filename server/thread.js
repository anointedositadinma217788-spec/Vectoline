// thread.js — merge the client's chat list onto the stored session thread.

/**
 * Returns { messages, freshUsers }: the thread the prompt sees (stored copy
 * first — mock text never leaks into the model's thread) and the new user
 * turns to persist.
 *
 * Anchors on the NEWEST stored user turns, not the thread start: the client
 * interleaves local-only notes ("Built …", "Updated …") and the stored thread
 * is distilled to its tail, so a start-aligned walk re-appended old user turns
 * as "fresh" (duplicated history). Matches the last ≤3 stored user texts
 * against the client's user turns.
 *
 * Assistant turns after that anchor are the client's copy of replies the
 * server already stored: keeping them doubled every reply in the prompt
 * (USER / JIMOO r1 / JIMOO r1), and with only 3 history turns that pushed the
 * previous user message out.
 */
export function mergeThread(stored, messages) {
  const stored2 = Array.isArray(stored) ? stored : [];
  const list = Array.isArray(messages) ? messages : [];
  const storedUsers = stored2.filter((m) => m && m.role === "user").map((m) => m.text);
  const clientUsers = list.map((m, i) => [m, i]).filter(([m]) => m && m.role === "user");
  let cut = 0;
  for (let k = clientUsers.length - 1; k >= 0 && storedUsers.length > 0; k--) {
    const n = Math.min(3, storedUsers.length, k + 1);
    const hit = clientUsers
      .slice(k - n + 1, k + 1)
      .every(([m], j) => m.text === storedUsers[storedUsers.length - n + j]);
    if (hit) {
      cut = clientUsers[k][1] + 1;
      break;
    }
  }
  const tail = list.slice(cut);
  const storedReplies = new Set(stored2.slice(-10).filter((m) => m && m.role === "assistant").map((m) => m.text));
  // replies to the anchored (already stored) user turn come before the next user turn
  const firstUser = tail.findIndex((m) => m && m.role === "user");
  const answered = cut > 0 && stored2.length > 0 && stored2[stored2.length - 1]?.role === "assistant";
  const fresh = tail.filter((m, i) => {
    if (!m || m.role === "user") return !!m;
    if (storedReplies.has(m.text)) return false;
    return !(answered && (firstUser < 0 || i < firstUser));
  });
  return {
    messages: [...stored2.slice(-30), ...fresh].slice(-40),
    freshUsers: fresh.filter((m) => m.role === "user"),
  };
}
