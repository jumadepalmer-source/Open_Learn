import { createHash } from "node:crypto";
import { createClient } from "redis";

const PREFIX = "openlearn:read:v1";
const VERSION_KEY = `${PREFIX}:generation`;
const connection = (globalThis.__openLearnRedis ||= {
  client: null,
  connecting: null,
  retryAt: 0,
});

export async function redisClient() {
  const url = process.env.REDIS_URL;
  if (!url || Date.now() < connection.retryAt) return null;
  if (connection.client?.isReady) return connection.client;
  if (connection.connecting) return connection.connecting;
  connection.connecting = (async () => {
    let client;
    try {
      try {
        connection.client?.destroy();
      } catch {}
      connection.client = null;
      client = createClient({
        url,
        RESP: 2,
        maintNotifications: "disabled",
        disableOfflineQueue: true,
        commandsQueueMaxLength: 256,
        commandOptions: { timeout: 1000, rejectInFlight: true },
        socket: { connectTimeout: 1500, reconnectStrategy: false },
      });
      // Provider errors can contain connection details. Keep them out of logs.
      client.on("error", () => {
        connection.retryAt = Date.now() + 30000;
      });
      await client.connect();
      connection.client = client;
      return client;
    } catch {
      connection.retryAt = Date.now() + 30000;
      try {
        client?.destroy();
      } catch {}
      return null;
    } finally {
      connection.connecting = null;
    }
  })();
  return connection.connecting;
}

export function readCacheTtl(pathname) {
  if (
    pathname === "/api/categories" ||
    /^\/api\/resources\/(catalog|facets|suggestions)$/.test(pathname)
  )
    return 60;
  if (
    pathname === "/api/resources" ||
    /^\/api\/resources\/[^/]+$/.test(pathname)
  )
    return 30;
  if (
    [
      "/api/dashboard",
      "/api/admin/overview",
      "/api/admin/audit",
      "/api/admin/users",
      "/api/admin/invitations",
      "/api/admin/contact",
      "/api/profile",
      "/api/feedback",
    ].includes(pathname)
  )
    return 20;
  return 0;
}
export function invalidatesReadCache(pathname) {
  if (pathname === "/api/auth/me") return true;
  if (/^\/api\/resources\/[^/]+\/activity$/.test(pathname)) return false;
  if (/^\/api\/resources\/[^/]+\/file\/initiate$/.test(pathname)) return false;
  return (
    /^\/api\/(resources|categories|feedback|notices|profile)(?:\/|$)/.test(
      pathname,
    ) || /^\/api\/admin\/(users|invitations|contact)(?:\/|$)/.test(pathname)
  );
}
export function actorCacheKey(user, url) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        actor: user.id,
        version: user.sessionVersion,
        role: user.role,
        permissions: [...(user.staffPermissions || [])].sort(),
        subjects: [...(user.managedSubjectIds || [])].sort(),
        url,
      }),
    )
    .digest("hex");
}

export function createDataCache({
  getRedis = redisClient,
  now = Date.now,
  maximum = 256,
} = {}) {
  const memory = new Map(),
    inflight = new Map();
  let fallbackGeneration = 0;
  let sharedRetryAt = 0;
  let pendingInvalidation = false,
    recovering = null;
  const groupVersions = new Map();
  async function shared() {
    if (now() < sharedRetryAt) return null;
    try {
      const redis = await getRedis();
      if (redis && pendingInvalidation) {
        recovering ||= redis
          .incr(VERSION_KEY)
          .then(() => {
            pendingInvalidation = false;
          })
          .finally(() => {
            recovering = null;
          });
        await recovering;
      }
      return redis;
    } catch {
      sharedRetryAt = now() + 30000;
      return null;
    }
  }
  function keep(key, value, expiresAt) {
    memory.delete(key);
    memory.set(key, { value, expiresAt });
    while (memory.size > maximum) memory.delete(memory.keys().next().value);
  }
  async function remember(key, loader, { ttl = 20, group = "data" } = {}) {
    let redis = await shared();
    const localStamp = () =>
      `${fallbackGeneration}-${groupVersions.get(group) || 0}`;
    const initialGeneration = localStamp();
    let generation = `local-${initialGeneration}`;
    if (redis) {
      try {
        const [globalVersion, groupVersion] = await Promise.all([
          redis.get(VERSION_KEY),
          redis.get(`${VERSION_KEY}:${group}`),
        ]);
        generation = `shared-${globalVersion || "0"}-${groupVersion || "0"}`;
      } catch {
        sharedRetryAt = now() + 30000;
        redis = null;
      }
    }
    const full = `${PREFIX}:${group}:${generation}:${key}`;
    const existing = memory.get(full);
    if (existing && existing.expiresAt > now())
      return { value: existing.value, source: "memory" };
    if (inflight.has(full)) return inflight.get(full);
    const loading = (async () => {
      if (redis)
        try {
          const encoded = await redis.get(full);
          if (encoded && encoded.length <= 524288) {
            const entry = JSON.parse(encoded);
            if (
              entry &&
              entry.expiresAt > now() &&
              Object.hasOwn(entry, "value")
            ) {
              keep(full, entry.value, entry.expiresAt);
              return { value: entry.value, source: "redis" };
            }
          }
        } catch {
          sharedRetryAt = now() + 30000;
          redis = null;
        }
      const value = await loader();
      if (value?.cacheable !== false) {
        const expiresAt = now() + ttl * 1000;
        const encoded = JSON.stringify({ value, expiresAt });
        if (
          Buffer.byteLength(encoded) <= 524288 &&
          localStamp() === initialGeneration
        ) {
          keep(full, value, expiresAt);
          if (redis)
            try {
              await redis.set(full, encoded, { EX: ttl });
            } catch {
              sharedRetryAt = now() + 30000;
            }
        }
      }
      return { value, source: "miss" };
    })();
    inflight.set(full, loading);
    try {
      return await loading;
    } finally {
      if (inflight.get(full) === loading) inflight.delete(full);
    }
  }
  async function invalidate(group = null) {
    if (group) {
      groupVersions.set(group, (groupVersions.get(group) || 0) + 1);
      for (const key of memory.keys())
        if (key.startsWith(`${PREFIX}:${group}:`)) memory.delete(key);
    } else {
      fallbackGeneration++;
      memory.clear();
    }
    const redis = await shared();
    if (!redis) pendingInvalidation = true;
    if (redis)
      try {
        await redis.incr(group ? `${VERSION_KEY}:${group}` : VERSION_KEY);
      } catch {
        // A write must not immediately re-read an old shared value when Redis
        // accepted reads but rejected the invalidation command.
        sharedRetryAt = now() + 30000;
        pendingInvalidation = true;
      }
  }
  return { remember, invalidate };
}

export const dataCache = (globalThis.__openLearnDataCacheV3 ||=
  createDataCache());
export function sharedCacheStatus() {
  return {
    configured: Boolean(process.env.REDIS_URL),
    connected: Boolean(connection.client?.isReady),
    fallback: "process-memory",
  };
}

// One-shot maintenance commands should not remain alive on a Redis socket.
export async function closeSharedCache() {
  if (connection.connecting) await connection.connecting;
  const client = connection.client;
  connection.client = null;
  if (client)
    try {
      await client.close();
    } catch {
      try {
        client.destroy();
      } catch {}
    }
}
