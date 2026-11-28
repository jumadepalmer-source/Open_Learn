import test from "node:test";
import assert from "node:assert/strict";
import {
  createDataCache,
  actorCacheKey,
  readCacheTtl,
} from "../backend/lib/data-cache.js";
import {
  createApiDataCache,
  clientCacheTtl,
} from "../src/lib/api-data-cache.mjs";

test("Redis shares scoped reads across processes; confirmed writes invalidate older generations", async () => {
  const values = new Map();
  const redis = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => {
      values.set(key, value);
    },
    incr: async (key) => {
      const next = Number(values.get(key) || 0) + 1;
      values.set(key, String(next));
      return next;
    },
  };
  const first = createDataCache({ getRedis: async () => redis }),
    second = createDataCache({ getRedis: async () => redis });
  let reads = 0;
  const load = async () => ({ revision: ++reads });
  assert.equal((await first.remember("scoped", load)).source, "miss");
  assert.equal((await second.remember("scoped", load)).source, "redis");
  assert.equal(reads, 1);
  await second.invalidate();
  assert.equal((await first.remember("scoped", load)).value.revision, 2);
  const actor = {
    id: "one",
    role: "admin",
    sessionVersion: 1,
    staffPermissions: ["resources"],
    managedSubjectIds: ["math"],
  };
  for (const change of [
    { id: "two" },
    { role: "student" },
    { sessionVersion: 2 },
    { managedSubjectIds: ["physics"] },
    { staffPermissions: ["feedback"] },
  ])
    assert.notEqual(
      actorCacheKey(actor, "/api/resources"),
      actorCacheKey({ ...actor, ...change }, "/api/resources"),
    );
});

test("server cache coalesces cold reads, expires safely and works while Redis is unavailable", async () => {
  let clock = 1000,
    reads = 0,
    finish;
  const cache = createDataCache({
    now: () => clock,
    getRedis: async () => {
      throw new Error("offline");
    },
  });
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const load = async () => {
    reads++;
    await pending;
    return { cached: true };
  };
  const first = cache.remember("same", load, { ttl: 1 }),
    second = cache.remember("same", load, { ttl: 1 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(reads, 1);
  finish();
  await Promise.all([first, second]);
  await cache.remember("same", load, { ttl: 1 });
  assert.equal(reads, 1);
  clock += 1001;
  await cache.remember("same", load, { ttl: 1 });
  assert.equal(reads, 2);
  for (const path of [
    "/api/auth/google/popup",
    "/api/auth/mfa/verify",
    "/api/chat",
    "/api/resources/id/file",
    "/api/invitations/token",
  ])
    assert.equal(readCacheTtl(path), 0);
});

test("returning to a client tab reuses data and stale refresh preserves rendered content", async () => {
  let clock = 1000,
    reads = 0,
    release;
  const cache = createApiDataCache({
    now: () => clock,
    fetcher: async () => ({ revision: ++reads }),
  });
  cache.retain();
  const unsubscribe = cache.subscribe("/api/dashboard", () => {});
  await cache.load("/api/dashboard");
  unsubscribe();
  await cache.load("/api/dashboard");
  assert.equal(reads, 1);
  clock += 60001;
  const refreshing = cache.load("/api/dashboard");
  assert.equal(cache.snapshot("/api/dashboard").data.revision, 1);
  assert.equal(cache.snapshot("/api/dashboard").loading, false);
  await refreshing;
  assert.equal(reads, 2);
  cache.saveDraft("resource-form:new", { form: { title: "Unsaved" } });
  assert.equal(cache.readDraft("resource-form:new").form.title, "Unsaved");
  cache.clear();
  assert.equal(cache.readDraft("resource-form:new"), null);
  assert.equal(cache.snapshot("/api/dashboard").data, null);
});

test("client invalidation rejects an older in-flight response and confirmed creation updates the cached list", async () => {
  let release,
    reads = 0;
  const first = new Promise((resolve) => {
    release = resolve;
  });
  const cache = createApiDataCache({
    fetcher: async () =>
      ++reads === 1 ? first : { resources: [], total: 0, pages: 0 },
  });
  cache.retain();
  const previous = cache.load("/api/resources?");
  await new Promise((resolve) => setTimeout(resolve, 0));
  cache.invalidate("/api/resources?");
  await cache.load("/api/resources?");
  release({ resources: [{ id: "stale" }], total: 1 });
  await previous;
  assert.equal(cache.snapshot("/api/resources?").data.total, 0);
  cache.mutate({
    url: "/api/resources",
    method: "POST",
    data: {
      resource: {
        id: "confirmed",
        title: "Saved in PostgreSQL",
        status: "draft",
      },
    },
  });
  assert.equal(
    cache.snapshot("/api/resources?").data.resources[0].id,
    "confirmed",
  );
  assert.equal(cache.snapshot("/api/resources?").loading, false);
  for (const path of [
    "/api/auth/google/popup",
    "/api/auth/mfa/verify",
    "/api/assistant/conversations",
    "/api/invitations/token",
  ])
    assert.equal(clientCacheTtl(path), 0);
  assert.equal(clientCacheTtl("/api/auth/mfa"), 15000);
});

test("activity updates expire analytics without flushing resource or search snapshots", async () => {
  const cache = createDataCache({ getRedis: async () => null });
  const counts = { analytics: 0, data: 0, catalog: 0 };
  const read = (group) =>
    cache.remember(group, async () => ++counts[group], { group });
  for (const group of Object.keys(counts)) await read(group);
  await cache.invalidate("analytics");
  for (const group of Object.keys(counts)) await read(group);
  assert.deepEqual(counts, { analytics: 2, data: 1, catalog: 1 });
  await cache.invalidate();
  for (const group of Object.keys(counts)) await read(group);
  assert.deepEqual(counts, { analytics: 3, data: 2, catalog: 2 });
});

test("a failed Redis invalidation cannot resurrect an old shared response", async () => {
  const values = new Map();
  const redis = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => values.set(key, value),
    incr: async () => {
      throw new Error("Redis unavailable during write");
    },
  };
  const cache = createDataCache({ getRedis: async () => redis });
  let revision = 1;
  const read = () => cache.remember("record", async () => ({ revision }));
  assert.equal((await read()).value.revision, 1);
  revision = 2;
  await cache.invalidate();
  assert.equal((await read()).value.revision, 2);
  assert.equal((await read()).source, "memory");
});

test("confirmed mutation and component refresh share one request; deleted filtered rows disappear immediately", async () => {
  let reads = 0,
    finish;
  const cache = createApiDataCache({
    fetcher: async () => {
      reads++;
      return reads === 1
        ? { resources: [{ id: "remove" }, { id: "keep" }], total: 2 }
        : new Promise((resolve) => {
            finish = resolve;
          });
    },
  });
  cache.retain();
  const url = "/api/resources?status=draft";
  await cache.load(url);
  const off = cache.subscribe(url, () => {});
  cache.mutate({
    url: "/api/resources/remove",
    method: "DELETE",
    data: { ok: true },
  });
  cache.refresh(url);
  assert.deepEqual(cache.snapshot(url).data.resources, [{ id: "keep" }]);
  assert.equal(cache.snapshot(url).loading, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(reads, 2);
  finish({ resources: [{ id: "keep" }], total: 1 });
  await cache.load(url);
  off();
  cache.clear();
});

test("authorization failures clear the affected cached view; logout cancels pending reads and drafts", async () => {
  let fail = false;
  const cache = createApiDataCache({
    fetcher: async () => {
      if (fail)
        throw Object.assign(new Error("Access removed"), { status: 403 });
      return { privateValue: "only this account" };
    },
  });
  cache.retain();
  const url = "/api/admin/users";
  await cache.load(url);
  fail = true;
  cache.invalidate(url);
  await assert.rejects(cache.load(url), { status: 403 });
  assert.equal(cache.snapshot(url).data, null);
  assert.equal(cache.snapshot(url).error.status, 403);
  cache.saveDraft("new", { form: { title: "Private draft" } });
  cache.clear();
  assert.equal(cache.readDraft("new"), null);
  assert.equal(cache.snapshot(url).data, null);
});

test("writes made while Redis is offline invalidate shared values before using a recovered connection", async () => {
  let online = true,
    clock = 1000,
    revision = 1;
  const values = new Map();
  const redis = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => values.set(key, value),
    incr: async (key) => {
      const next = Number(values.get(key) || 0) + 1;
      values.set(key, String(next));
      return next;
    },
  };
  const cache = createDataCache({
    now: () => clock,
    getRedis: async () => (online ? redis : null),
  });
  const read = () => cache.remember("recover", async () => ({ revision }));
  assert.equal((await read()).value.revision, 1);
  online = false;
  revision = 2;
  await cache.invalidate();
  assert.equal((await read()).value.revision, 2);
  online = true;
  clock += 100;
  assert.equal((await read()).value.revision, 2);
  const other = createDataCache({
    now: () => clock,
    getRedis: async () => redis,
  });
  assert.equal(
    (await other.remember("recover", async () => ({ revision: -1 }))).value
      .revision,
    2,
  );
});

test("a stalled client read times out, resets its loading state, and can be retried", async () => {
  let stalled = true;
  const cache = createApiDataCache({
    requestTimeoutMs: 25,
    fetcher: async (_url, { signal }) => {
      if (!stalled) return { recovered: true };
      return new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    },
  });
  cache.retain();
  await assert.rejects(cache.load("/api/dashboard"), /taking longer/);
  assert.equal(cache.snapshot("/api/dashboard").loading, false);
  assert.equal(cache.snapshot("/api/dashboard").refreshing, false);
  stalled = false;
  await cache.load("/api/dashboard");
  assert.equal(cache.snapshot("/api/dashboard").data.recovered, true);
  cache.clear();
});
