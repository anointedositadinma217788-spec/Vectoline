import test from "node:test";
import assert from "node:assert/strict";
import { mergeThread } from "./thread.js";

const u = (text) => ({ role: "user", text });
const j = (text) => ({ role: "assistant", text });

test("round 2 does not repeat the stored reply (regression: USER / r1 / r1)", () => {
  const stored = [u("make a flyer"), j("Here's your flyer")];
  const client = [u("make a flyer"), j("Here's your flyer"), j("Built 12 objects")];
  const { messages, freshUsers } = mergeThread(stored, client);
  assert.deepEqual(messages, stored);
  assert.equal(freshUsers.length, 0);
});

test("a new user turn and the notes after it are kept, once", () => {
  const stored = [u("make a flyer"), j("Here's your flyer")];
  const client = [u("make a flyer"), j("Here's your flyer"), j("Built 12 objects"), u("make it blue")];
  const { messages, freshUsers } = mergeThread(stored, client);
  assert.deepEqual(messages, [...stored, u("make it blue")]);
  assert.deepEqual(freshUsers, [u("make it blue")]);
});

test("stored copy wins over a client-side mock reply", () => {
  const stored = [u("hi"), j("real reply")];
  const client = [u("hi"), j("Mock draft applied")];
  assert.deepEqual(mergeThread(stored, client).messages, stored);
});

test("first turn of a session keeps the whole client list", () => {
  const client = [u("hello")];
  assert.deepEqual(mergeThread([], client), { messages: client, freshUsers: client });
});

test("reply not yet stored (stored ends on a user turn) is kept", () => {
  const stored = [u("a")];
  const client = [u("a"), j("client-only note")];
  assert.deepEqual(mergeThread(stored, client).messages, [u("a"), j("client-only note")]);
});
