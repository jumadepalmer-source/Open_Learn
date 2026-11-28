import { createHash, randomUUID } from "node:crypto";
import { TemporaryConversationStore } from "./temporary-conversations.js";
import { encryptTotpSecret, decryptTotpSecret } from "./mfa-crypto.js";

const fault = (status, message) =>
  Object.assign(new Error(message), { status });
const digest = (value) =>
  createHash("sha256").update(String(value)).digest("hex");
const unlockScript =
  "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";

// Each operation rehydrates a bounded session snapshot under an account lock.
// No live process, AbortController, credential or document text is serialized
// outside the encrypted, expiring value. Separate Vercel functions share it.
export class RedisConversationStore {
  constructor({
    getRedis,
    namespace = "openlearn:chats:v1",
    clock = Date.now,
    idleMs = 1800000,
    pollMs = 2000,
  } = {}) {
    this.getRedis = getRedis;
    this.namespace = namespace;
    this.clock = clock;
    this.idleMs = idleMs;
    this.pollMs = pollMs;
    this.executions = new Map();
  }
  keys(user) {
    if (!user?.sessionId)
      throw fault(401, "Sign in again to start an assistant session.");
    const account = `${this.namespace}:${digest(user.id)}`;
    return {
      account,
      session: `${account}:${digest(user.sessionId)}`,
      registry: `${account}:sessions`,
    };
  }
  async redis() {
    const client = await this.getRedis();
    if (!client)
      throw fault(
        503,
        "Assistant session memory is temporarily unavailable. Please try again shortly.",
      );
    return client;
  }
  async locked(account, operation) {
    const client = await this.redis(),
      key = account + ":lock",
      token = randomUUID();
    let acquired = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      if (await client.set(key, token, { NX: true, PX: 15000 })) {
        acquired = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    if (!acquired)
      throw fault(
        409,
        "Your assistant session is busy. Please try again in a moment.",
      );
    try {
      return await operation(client);
    } finally {
      await client
        .eval(unlockScript, { keys: [key], arguments: [token] })
        .catch(() => {});
    }
  }
  async access(user, operation, { create = false, absent = "error" } = {}) {
    const keys = this.keys(user);
    return this.locked(keys.account, async (client) => {
      const [encoded, closed, minimumVersion] = await Promise.all([
        client.get(keys.session),
        client.get(keys.session + ":closed"),
        client.get(keys.account + ":version"),
      ]);
      if (closed || Number(minimumVersion || 0) > (user.sessionVersion || 0)) {
        if (absent === "ignore") return null;
        throw fault(
          401,
          "This assistant session has ended. Sign in again to continue.",
        );
      }
      const local = new TemporaryConversationStore({
        clock: this.clock,
        idleMs: this.idleMs,
      });
      if (encoded) {
        const data = JSON.parse(decryptTotpSecret(encoded, keys.session));
        if (data.expiresAt > this.clock())
          local.sessions.set(local.key(user), {
            userId: user.id,
            sessionId: user.sessionId,
            expiresAt: data.expiresAt,
            conversations: new Map(
              data.conversations.map((item) => [item.id, item]),
            ),
          });
      }
      if (!local.sessions.size && !create) {
        if (absent === "ignore") return null;
        if (absent === "empty") return [];
        throw fault(
          404,
          "This temporary conversation is unavailable. Start a new chat.",
        );
      }
      const result = operation(local);
      const bucket = local.sessions.get(local.key(user));
      if (bucket) {
        const snapshot = JSON.stringify({
          expiresAt: bucket.expiresAt,
          conversations: [...bucket.conversations.values()].map(
            ({ abort, ...item }) => item,
          ),
        });
        if (Buffer.byteLength(snapshot) > 4000000)
          throw fault(
            429,
            "This temporary session is full. Clear a chat before continuing.",
          );
        const ttl = Math.max(
          1,
          Math.ceil((bucket.expiresAt - this.clock()) / 1000),
        );
        await client.set(
          keys.session,
          encryptTotpSecret(snapshot, keys.session),
          { EX: ttl },
        );
        await client.sAdd(keys.registry, keys.session);
        await client.expire(keys.registry, Math.ceil(this.idleMs / 500));
        if ((user.sessionVersion || 0) > Number(minimumVersion || 0))
          await client.set(
            keys.account + ":version",
            String(user.sessionVersion),
            { EX: 604800 },
          );
      }
      return result;
    });
  }
  list(user) {
    return this.access(user, (store) => store.list(user), { absent: "empty" });
  }
  get(user, id) {
    return this.access(user, (store) => store.get(user, id));
  }
  response(user, reference) {
    return this.access(user, (store) => store.response(user, reference));
  }
  begin(user, id, message) {
    return this.access(user, (store) => store.begin(user, id, message), {
      create: !id,
    });
  }
  async attach(user, id, leaseId, controller) {
    const valid = await this.access(
      user,
      (store) =>
        store.bucket(user, false)?.conversations.get(id)?.leaseId === leaseId,
      { absent: "ignore" },
    );
    if (!valid) {
      controller.abort();
      return false;
    }
    const { session, account } = this.keys(user),
      key = `${session}:${id}`;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const encoded = await (await this.redis()).get(session);
        const data = encoded && JSON.parse(decryptTotpSecret(encoded, session));
        if (
          !data?.conversations.some(
            (item) => item.id === id && item.leaseId === leaseId,
          )
        ) {
          controller.abort();
          this.detach(key);
        }
      } catch {
        controller.abort();
        this.detach(key);
      } finally {
        checking = false;
      }
    }, this.pollMs);
    timer.unref?.();
    this.executions.set(key, { account, session, controller, timer });
    return true;
  }
  detach(key) {
    const active = this.executions.get(key);
    if (active) clearInterval(active.timer);
    this.executions.delete(key);
  }
  async finish(user, id, leaseId, message) {
    try {
      return await this.access(
        user,
        (store) => store.finish(user, id, leaseId, message),
        { absent: "ignore" },
      );
    } finally {
      this.detach(`${this.keys(user).session}:${id}`);
    }
  }
  remove(user, id) {
    return this.access(user, (store) => store.remove(user, id));
  }
  clear(user) {
    return this.access(user, (store) => store.clear(user), {
      absent: "ignore",
    });
  }
  async purgeSession(userId, sessionId) {
    if (!sessionId) return;
    const keys = this.keys({ id: userId, sessionId });
    for (const [key, active] of this.executions)
      if (active.session === keys.session) {
        active.controller.abort();
        this.detach(key);
      }
    await this.locked(keys.account, async (client) => {
      await client.set(keys.session + ":closed", "1", { EX: 604800 });
      await client.del(keys.session);
      await client.sRem(keys.registry, keys.session);
    });
  }
  async purgeUser(userId, minimumVersion) {
    const account = `${this.namespace}:${digest(userId)}`,
      registry = account + ":sessions";
    for (const [key, active] of this.executions)
      if (active.account === account) {
        active.controller.abort();
        this.detach(key);
      }
    await this.locked(account, async (client) => {
      const current = Number((await client.get(account + ":version")) || 0);
      await client.set(
        account + ":version",
        String(Math.max(current, minimumVersion ?? current + 1)),
        { EX: 604800 },
      );
      for (const session of await client.sMembers(registry)) {
        await client.set(session + ":closed", "1", { EX: 604800 });
        await client.del(session);
      }
      await client.del(registry);
    });
  }
}
