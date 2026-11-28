import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createClient } from "redis";
import { createDataCache } from "../backend/lib/data-cache.js";
import { searchCatalog } from "../backend/lib/search-catalog.js";

const executable =
  process.env.TEST_REDIS_BINARY ||
  (process.platform === "win32"
    ? "C:/Program Files/Redis/redis-server.exe"
    : "redis-server");
if (process.platform === "win32" && !existsSync(executable))
  throw new Error(
    "Set TEST_REDIS_BINARY to a local redis-server installation.",
  );
const reserve = createServer();
await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
await mkdir(".tmp/redis-cache-test", { recursive: true });
const server = spawn(
  executable,
  [
    "--bind",
    "127.0.0.1",
    "--port",
    String(port),
    "--save",
    "",
    "--appendonly",
    "no",
    "--dir",
    ".tmp/redis-cache-test",
  ],
  { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
let serverOutput = "";
server.stdout.on("data", (chunk) => {
  serverOutput = (serverOutput + chunk).slice(-2500);
});
server.stderr.on("data", (chunk) => {
  serverOutput = (serverOutput + chunk).slice(-2500);
});
let spawnError;
server.on("error", (error) => {
  spawnError = error;
});
const clients = [],
  checks = [];
const pass = (value) => {
  checks.push(value);
  console.log(`PASS ${value}`);
};
try {
  let ready, connectionError;
  for (let attempt = 0; attempt < 40 && !ready; attempt++) {
    if (spawnError) throw spawnError;
    const client = createClient({
      url: `redis://127.0.0.1:${port}`,
      RESP: 2,
      maintNotifications: "disabled",
      disableOfflineQueue: true,
      commandOptions: { timeout: 1000, rejectInFlight: true },
      socket: { connectTimeout: 500, reconnectStrategy: false },
    });
    client.on("error", () => {});
    try {
      await client.connect();
      clients.push(client);
      ready = client;
    } catch (error) {
      connectionError = error.message;
      client.destroy();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.ok(
    ready,
    "The isolated Redis process must be reachable. " +
      connectionError +
      " " +
      serverOutput,
  );
  const other = ready.duplicate();
  other.on("error", () => {});
  await other.connect();
  clients.push(other);
  const first = createDataCache({ getRedis: async () => ready });
  const second = createDataCache({ getRedis: async () => other });
  let reads = 0;
  const load = async () => ({ revision: ++reads });
  assert.equal((await first.remember("actual", load)).source, "miss");
  assert.equal((await second.remember("actual", load)).source, "redis");
  assert.equal(reads, 1);
  await second.invalidate();
  assert.equal((await first.remember("actual", load)).value.revision, 2);
  pass(
    "real Redis shares values between independent connections and invalidates other instances after a write",
  );
  const keys = await ready.keys("openlearn:read:v1:*");
  const entry = keys.find(
    (key) => key.includes(":data:") && key.endsWith(":actual"),
  );
  assert.ok(entry);
  const ttl = await ready.ttl(entry);
  assert.ok(ttl > 0 && ttl <= 20);
  pass(
    "real Redis entries have bounded expiration rather than indefinite persistence",
  );
  let catalogReads = 0;
  const db = {
    resource: {
      findMany: async () => [
        {
          id: String(++catalogReads),
          title: "Current catalog",
          description: "Metadata",
          subject: { id: "science", name: "Science" },
        },
      ],
    },
  };
  const user = { role: "student" };
  const a = await searchCatalog(db, user, { cache: first });
  const b = await searchCatalog(db, user, { cache: second });
  assert.equal(a.resources[0].id, b.resources[0].id);
  assert.equal(catalogReads, 1);
  await first.invalidate();
  const updated = await searchCatalog(db, user, { cache: second });
  assert.notEqual(updated.resources[0].id, b.resources[0].id);
  assert.equal(catalogReads, 2);
  pass(
    "the search catalog shares Redis invalidation across instances without a stale secondary memory cache",
  );
  await ready.close();
  assert.equal((await first.remember("offline", load)).source, "miss");
  assert.equal((await first.remember("offline", load)).source, "memory");
  pass("disconnecting Redis preserves usable local memory caching");
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/redis-cache-verification.json",
    JSON.stringify(
      {
        checks,
        service: "actual isolated local Redis process",
        railwayConnectionVerified: false,
      },
      null,
      2,
    ),
  );
} finally {
  for (const client of clients)
    try {
      client.destroy();
    } catch {}
  if (server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
}
