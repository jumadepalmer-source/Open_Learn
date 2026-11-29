import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { RedisConversationStore } from "../backend/lib/redis-conversations.js";
import { replyReference } from "../backend/lib/temporary-conversations.js";
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");

function fixture() {
  let now = 1000;
  const values = new Map(),
    sets = new Map();
  const client = {
    async get(key) {
      const value = values.get(key);
      return value && value.until > now ? value.text : null;
    },
    async set(key, text, options = {}) {
      if (options.NX && (await this.get(key))) return null;
      values.set(key, {
        text,
        until: now + (options.PX || options.EX * 1000 || Infinity),
      });
      return "OK";
    },
    async del(key) {
      values.delete(key);
      sets.delete(key);
    },
    async sAdd(key, value) {
      if (!sets.has(key)) sets.set(key, new Set());
      sets.get(key).add(value);
    },
    async sRem(key, value) {
      sets.get(key)?.delete(value);
    },
    async sMembers(key) {
      return [...(sets.get(key) || [])];
    },
    async expire(key, seconds) {
      if (values.has(key)) values.get(key).until = now + seconds * 1000;
    },
    async eval(script, { keys, arguments: args }) {
      if ((await this.get(keys[0])) === args[0]) await this.del(keys[0]);
    },
  };
  const factory = () =>
    new RedisConversationStore({
      getRedis: async () => client,
      clock: () => now,
      idleMs: 100,
      pollMs: 10,
    });
  const user = {
    id: "learner",
    sessionId: "private-session",
    sessionVersion: 0,
  };
  return {
    first: factory(),
    second: factory(),
    user,
    values,
    client,
    advance: (ms) => {
      now += ms;
    },
  };
}

test("independent function instances share encrypted temporary conversations and exact reply references", async () => {
  const f = fixture(),
    active = await f.first.begin(f.user, null, "Private learner question");
  const id = await f.first.finish(f.user, active.id, active.leaseId, {
    content: "Private assistant answer",
    status: "complete",
  });
  assert.equal(
    (await f.second.get(f.user, active.id)).messages[1].content,
    "Private assistant answer",
  );
  assert.equal(
    (await f.second.response(f.user, replyReference(id))).messageId,
    id,
  );
  assert.equal((await f.second.list(f.user)).length, 1);
  for (const [key, value] of f.values) {
    assert.ok(!key.includes(f.user.sessionId));
    assert.ok(
      !value.text.includes("Private learner") &&
        !value.text.includes("Private assistant"),
    );
  }
  await assert.rejects(
    f.second.get({ ...f.user, sessionId: "different-session" }, active.id),
    { status: 404 },
  );
  await assert.rejects(
    f.second.get({ ...f.user, id: "different-user" }, active.id),
    { status: 404 },
  );
});
test("shared execution leases reject overlapping requests and logout cannot resurrect a late answer", async () => {
  const f = fixture(),
    active = await f.first.begin(f.user, null, "Question");
  await assert.rejects(
    f.second.begin(f.user, active.id, "Overlapping request"),
    { status: 409 },
  );
  const controller = new AbortController();
  await f.first.attach(f.user, active.id, active.leaseId, controller);
  await f.second.purgeSession(f.user.id, f.user.sessionId);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("A remote logout must abort the active request")),
      500,
    );
    controller.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
  assert.equal(
    await f.first.finish(f.user, active.id, active.leaseId, {
      content: "Too late",
      status: "complete",
    }),
    null,
  );
  await assert.rejects(f.second.begin(f.user, null, "Old session request"), {
    status: 401,
  });
});
test("shared Atlas and Cyiper histories remain separate for one authenticated session", async () => {
  const f = fixture();
  const student = { ...f.user, role: "student" };
  const admin = { ...f.user, role: "super_admin" };
  const studentChat = await f.first.begin(
    student,
    null,
    "Find a learning resource",
  );
  await f.first.finish(student, studentChat.id, studentChat.leaseId, {
    content: "A student-focused answer",
    status: "complete",
  });
  assert.deepEqual(await f.second.list(admin), []);
  await assert.rejects(f.second.get(admin, studentChat.id), { status: 404 });
  const adminChat = await f.second.begin(
    admin,
    null,
    "Review my resource drafts",
  );
  await f.second.finish(admin, adminChat.id, adminChat.leaseId, {
    content: "An administrator-focused answer",
    status: "complete",
  });
  assert.equal((await f.first.list(student)).length, 1);
  assert.equal((await f.second.list(admin)).length, 1);
});
test("shared memory expires, rejects old account versions and permits a newly authenticated session", async () => {
  const f = fixture(),
    active = await f.first.begin(f.user, null, "Question");
  await f.first.finish(f.user, active.id, active.leaseId, {
    content: "Answer",
    status: "complete",
  });
  f.advance(101);
  assert.deepEqual(await f.second.list(f.user), []);
  await f.second.purgeUser(f.user.id, 1);
  await assert.rejects(f.first.begin(f.user, null, "Old token"), {
    status: 401,
  });
  const next = { ...f.user, sessionId: "new-session", sessionVersion: 1 };
  assert.ok((await f.second.begin(next, null, "New question")).id);
});
test("a missing shared connection cannot silently create a separate in-process chat", async () => {
  const store = new RedisConversationStore({ getRedis: async () => null });
  await assert.rejects(
    store.begin({ id: "one", sessionId: "one" }, null, "Question"),
    { status: 503 },
  );
});
