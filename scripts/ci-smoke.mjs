import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "redis";
import { SignJWT } from "jose";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { RedisConversationStore } from "../backend/lib/redis-conversations.js";
import { replyReference } from "../backend/lib/temporary-conversations.js";

if (process.env.CI !== "true")
  throw new Error("Run this smoke check only with an isolated CI environment.");
for (const name of ["DATABASE_URL", "REDIS_URL"])
  assert.ok(
    ["localhost", "127.0.0.1"].includes(new URL(process.env[name]).hostname),
    `${name} must target an isolated loopback service.`,
  );
assert.ok(
  process.env.AUTH_SECRET?.length >= 32 &&
    process.env.AI_SERVICE_TOKEN?.length >= 32 &&
    process.env.MFA_ENCRYPTION_KEY,
);
const children = [],
  output = new Map();
let user, redis, db;
async function port() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const value = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return value;
}
function start(name, command, args, env) {
  const child = spawn(command, args, {
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  output.set(child, "");
  const record = (data) =>
    output.set(child, (output.get(child) + data).slice(-5000));
  child.stdout.on("data", record);
  child.stderr.on("data", record);
  child.on("error", () => {
    output.set(child, name + " could not start.");
  });
  return child;
}
async function ready(url, child) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null)
      throw new Error("A service exited during startup.\n" + output.get(child));
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return response;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The service did not become ready.\n" + output.get(child));
}
try {
  const webPort = await port(),
    aiPort = await port();
  const base = `http://127.0.0.1:${webPort}`,
    ai = `http://127.0.0.1:${aiPort}`;
  const env = {
    ...process.env,
    NODE_ENV: "production",
    APP_URL: base,
    AI_ENGINE_URL: ai,
    AI_ENGINE_HOST: "127.0.0.1",
    AI_ENGINE_PORT: String(aiPort),
    PORT: String(aiPort),
    CHAT_SESSION_STORE: "redis",
    STORAGE_DRIVER: "local",
    MAIL_PROVIDER: "disabled",
    WEB_PUSH_ENABLED: "false",
    GEMINI_API_KEY: "",
    GOOGLE_API_KEY: "",
    BREVO_API_KEY: "",
    NEXT_DIST_DIR: ".next",
  };
  const python =
    process.env.PYTHON_EXECUTABLE ||
    (existsSync(
      process.platform === "win32"
        ? ".venv/Scripts/python.exe"
        : ".venv/bin/python",
    )
      ? process.platform === "win32"
        ? ".venv/Scripts/python.exe"
        : ".venv/bin/python"
      : "python");
  const engine = start(
    "Python AI",
    python,
    ["-m", "backend.ai_engine.main"],
    env,
  );
  assert.equal(
    (await (await ready(ai + "/health", engine)).json()).status,
    "ok",
  );
  const extraction = await fetch(ai + "/v1/extract", {
    method: "POST",
    headers: {
      "Content-Type": "text/plain",
      Authorization: `Bearer ${env.AI_SERVICE_TOKEN}`,
    },
    body: "CI document extraction is executable.",
  });
  assert.equal(extraction.status, 200);
  assert.ok((await extraction.json()).text.includes("CI document extraction"));
  assert.equal(
    (
      await fetch(ai + "/v1/extract", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "Unauthorized",
      })
    ).status,
    401,
  );
  console.log(
    "PASS Python service starts, extracts a real document and refuses unauthenticated requests.",
  );
  const web = start(
    "Web/API",
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(webPort),
    ],
    env,
  );
  assert.equal((await ready(base, web)).status, 200);
  assert.equal((await fetch(base + "/api/resources")).status, 401);
  db = createDatabaseClient();
  user = await db.user.create({
    data: {
      name: "CI Smoke Learner",
      email: `ci-smoke-${randomUUID()}@example.test`,
      role: "student",
    },
  });
  const sessionId = randomUUID();
  const actor = { ...user, sessionId };
  redis = createClient({
    url: process.env.REDIS_URL,
    RESP: 2,
    maintNotifications: "disabled",
  });
  redis.on("error", () => {});
  await redis.connect();
  const store = new RedisConversationStore({ getRedis: async () => redis });
  const active = await store.begin(
    actor,
    null,
    "Is cross-instance session memory working?",
  );
  const responseId = await store.finish(actor, active.id, active.leaseId, {
    content: "The separate process can retrieve this private temporary reply.",
    status: "complete",
  });
  const token = await new SignJWT({ version: actor.sessionVersion })
    .setSubject(user.id)
    .setJti(sessionId)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  const headers = { Cookie: `openlearn_session=${token}` };
  const conversations = await fetch(base + "/api/assistant/conversations", {
    headers,
  });
  assert.equal(conversations.status, 200);
  assert.equal((await conversations.json()).conversations[0].id, active.id);
  const result = await fetch(
    base + `/api/assistant/responses/${replyReference(responseId)}`,
    { headers },
  );
  assert.equal(result.status, 200);
  assert.equal((await result.json()).messageId, responseId);
  await store.purgeSession(user.id, sessionId);
  console.log(
    "PASS production frontend and authenticated API run with encrypted Redis conversations shared across independent processes.",
  );
  const worker = start(
    "Worker",
    process.execPath,
    ["backend/worker.mjs", "--once"],
    env,
  );
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.kill();
      reject(new Error("The worker cycle timed out."));
    }, 45000);
    worker.once("exit", (value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
  assert.equal(code, 0, output.get(worker));
  console.log(
    "PASS background worker executes email, push, knowledge and maintenance queues against the migrated CI database.",
  );
} finally {
  for (const child of children) if (child.exitCode === null) child.kill();
  await Promise.all(
    children
      .filter((child) => child.exitCode === null)
      .map(
        (child) =>
          new Promise((resolve) => {
            const timer = setTimeout(resolve, 3000);
            child.once("exit", () => {
              clearTimeout(timer);
              resolve();
            });
          }),
      ),
  );
  if (redis?.isOpen) redis.destroy();
  if (user) await db.user.delete({ where: { id: user.id } });
  await db?.$disconnect();
}
