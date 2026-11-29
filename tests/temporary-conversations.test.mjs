import test from "node:test";
import assert from "node:assert/strict";
import {
  TemporaryConversationStore,
  replyReference,
} from "../backend/lib/temporary-conversations.js";
test("conversation contents belong only to one authenticated login session", () => {
  const store = new TemporaryConversationStore();
  const user = { id: "student", sessionId: "session-one" },
    second = { ...user, sessionId: "session-two" };
  const active = store.begin(user, null, "A private question");
  store.finish(user, active.id, active.leaseId, {
    content: "A private answer",
    status: "complete",
  });
  assert.equal(store.list(user).length, 1);
  assert.equal(store.list(second).length, 0);
  assert.throws(() => store.get(second, active.id), { status: 404 });
  store.purgeSession(user.id, user.sessionId);
  assert.equal(store.list(user).length, 0);
  assert.throws(() => store.get(user, active.id), { status: 404 });
});
test("logout cancels active execution and a late completion cannot recreate the transcript", () => {
  const store = new TemporaryConversationStore();
  const user = { id: "student", sessionId: "session" };
  const active = store.begin(user, null, "Question");
  const controller = new AbortController();
  store.attach(user, active.id, active.leaseId, controller);
  assert.throws(() => store.begin(user, active.id, "Another question"), {
    status: 409,
  });
  store.purgeSession(user.id, user.sessionId);
  assert.equal(controller.signal.aborted, true);
  assert.equal(
    store.finish(user, active.id, active.leaseId, {
      content: "A late answer",
      status: "complete",
    }),
    null,
  );
  assert.deepEqual(store.list(user), []);
});
test("idle expiry and authentication expiry remove temporary memory", () => {
  let now = 1000;
  const store = new TemporaryConversationStore({
    clock: () => now,
    idleMs: 100,
  });
  const user = { id: "student", sessionId: "idle", sessionExpiresAt: 1050 };
  const active = store.begin(user, null, "Question");
  store.finish(user, active.id, active.leaseId, {
    content: "Answer",
    status: "complete",
  });
  now = 1051;
  store.sweep();
  assert.equal(store.sessions.size, 0);
});
test("a notification resolves its exact completed response only within the originating account and login session", () => {
  const store = new TemporaryConversationStore();
  const user = { id: "student", sessionId: "one" };
  const active = store.begin(user, null, "Private question");
  const id = store.finish(user, active.id, active.leaseId, {
    content: "The completed answer",
    status: "complete",
  });
  const reference = replyReference(id);
  assert.equal(store.response(user, reference).messageId, id);
  assert.equal(store.response(user, reference).conversation.id, active.id);
  for (const actor of [
    { ...user, sessionId: "two" },
    { ...user, id: "different" },
  ])
    assert.throws(() => store.response(actor, reference), { status: 404 });
  assert.throws(() => store.response(user, "malformed"), { status: 404 });
  store.purgeSession(user.id, user.sessionId);
  assert.throws(() => store.response(user, reference), { status: 404 });
});
test("Atlas and Cyiper conversations stay isolated for the same login session", () => {
  const store = new TemporaryConversationStore();
  const student = {
      id: "shared-user",
      sessionId: "shared-session",
      role: "student",
    },
    admin = { ...student, role: "super_admin" };
  const cyiper = store.begin(student, null, "Find a learning resource");
  const cyiperAnswer = store.finish(student, cyiper.id, cyiper.leaseId, {
    content: "A student-focused answer",
    status: "complete",
  });
  assert.equal(store.list(admin).length, 0);
  assert.throws(() => store.get(admin, cyiper.id), { status: 404 });
  assert.throws(() => store.response(admin, replyReference(cyiperAnswer)), {
    status: 404,
  });
  const atlas = store.begin(admin, null, "Review my resource drafts");
  store.finish(admin, atlas.id, atlas.leaseId, {
    content: "An administrator-focused answer",
    status: "complete",
  });
  assert.equal(store.list(student).length, 1);
  assert.equal(store.list(admin).length, 1);
  store.clear(admin);
  assert.equal(store.list(admin).length, 0);
  assert.equal(
    store.get(student, cyiper.id).messages[1].content,
    "A student-focused answer",
  );
});
