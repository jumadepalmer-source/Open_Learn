import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { CHUNK_RECOVERY_SCRIPT } from "../src/lib/chunk-recovery.mjs";
test("failed app chunks clear only public asset caches and reload once, preserving account storage", async () => {
  const handlers = {},
    values = new Map(),
    deleted = [];
  let reloads = 0;
  const context = {
    navigator: { onLine: true },
    sessionStorage: {
      getItem: (key) => values.get(key),
      setItem: (key, value) => values.set(key, value),
    },
    Date,
    URL,
    Promise,
    setTimeout: (done) => {
      queueMicrotask(done);
    },
    caches: {
      keys: async () => ["openlearn-public-v4", "other-app-private"],
      delete: async (key) => deleted.push(key),
    },
    location: {
      origin: "http://localhost:3000",
      href: "http://localhost:3000/",
      reload: () => reloads++,
    },
  };
  context.window = {
    ...context,
    addEventListener: (name, handler) => {
      handlers[name] = handler;
    },
  };
  vm.runInNewContext(CHUNK_RECOVERY_SCRIPT, context);
  handlers.error({
    target: {
      tagName: "SCRIPT",
      src: "http://localhost:3000/_next/static/chunks/app/layout.js",
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reloads, 1);
  assert.deepEqual(deleted, ["openlearn-public-v4"]);
  handlers.unhandledrejection({ reason: { name: "ChunkLoadError" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reloads, 1);
  vm.runInNewContext(CHUNK_RECOVERY_SCRIPT, context);
  handlers.unhandledrejection({ reason: { name: "ChunkLoadError" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reloads, 1);
});
test("unrelated script failures and offline connections never trigger app reload", async () => {
  const handlers = {};
  let reloads = 0;
  const context = {
    navigator: { onLine: false },
    URL,
    Promise,
    location: {
      origin: "http://localhost:3000",
      href: "http://localhost:3000/",
      reload: () => reloads++,
    },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    Date,
    setTimeout,
  };
  context.window = {
    addEventListener: (name, handler) => {
      handlers[name] = handler;
    },
  };
  vm.runInNewContext(CHUNK_RECOVERY_SCRIPT, context);
  handlers.error({
    target: {
      tagName: "SCRIPT",
      src: "https://third-party.example/library.js",
    },
  });
  handlers.unhandledrejection({ reason: { name: "ChunkLoadError" } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reloads, 0);
});
