import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { loadEnvironment } from "../backend/lib/environment.mjs";
loadEnvironment();

const configPath = resolve(".env");
let config = "";
try {
  config = await readFile(configPath, "utf8");
} catch {}
const values = Object.fromEntries(
  Object.entries(process.env)
    .filter(([key]) => key.startsWith("LOCAL_"))
    .map(([key, value]) => [key.slice(6), value]),
);
if (
  values.DATABASE_URL &&
  !values.DATABASE_URL.includes("@127.0.0.1:55432/postgres")
)
  throw new Error(
    "LOCAL_DATABASE_URL in .env does not describe this local database. Check its configuration first.",
  );
const port = Number(process.env.LOCAL_DB_PORT || 55432);
const password = values.DATABASE_URL
  ? decodeURIComponent(new URL(values.DATABASE_URL).password)
  : randomBytes(24).toString("hex");
const url = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres?schema=public&connection_limit=1`;
const generated = {
  DATABASE_URL: url,
  AUTH_SECRET: values.AUTH_SECRET || randomBytes(48).toString("hex"),
  AI_SERVICE_TOKEN: values.AI_SERVICE_TOKEN || randomBytes(32).toString("hex"),
  AI_ENGINE_URL: values.AI_ENGINE_URL || "http://127.0.0.1:8002",
  AI_ENGINE_PORT:
    values.AI_ENGINE_PORT ||
    new URL(values.AI_ENGINE_URL || "http://127.0.0.1:8002").port ||
    "8002",
  APP_URL: values.APP_URL || "http://localhost:3000",
  SEED_ADMIN_EMAIL: values.SEED_ADMIN_EMAIL || "admin@openlearn.local",
  SEED_ADMIN_PASSWORD:
    values.SEED_ADMIN_PASSWORD || randomBytes(16).toString("base64url"),
  MAIL_PROVIDER: values.MAIL_PROVIDER || "disabled",
  WEB_PUSH_ENABLED: values.WEB_PUSH_ENABLED || "false",
  MFA_ENCRYPTION_KEY:
    values.MFA_ENCRYPTION_KEY || randomBytes(32).toString("base64"),
};
await mkdir(".local", { recursive: true });
const databaseDir = resolve(".local/pglite");
const db = await PGlite.create(databaseDir);
const server = new PGLiteSocketServer({
  db,
  port,
  host: "127.0.0.1",
  maxConnections: 10,
});
await server.start();
let updatedConfig = config;
for (const [key, value] of Object.entries(generated)) {
  if (values[key]) continue;
  const pattern = new RegExp(`^LOCAL_${key}=.*$`, "m");
  const line = `LOCAL_${key}=${JSON.stringify(value)}`;
  updatedConfig = pattern.test(updatedConfig)
    ? updatedConfig.replace(pattern, () => line)
    : `${updatedConfig.trimEnd()}\n${line}\n`;
}
if (updatedConfig !== config)
  await writeFile(configPath, updatedConfig, {
    mode: 0o600,
  });
const env = {
  ...process.env,
  ...generated,
  PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK: "1",
};
for (const args of [["scripts/db-setup.mjs"], ["backend/prisma/seed.mjs"]]) {
  const status = await new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { env, stdio: "inherit" });
    child.on("error", fail);
    child.on("exit", done);
  });
  if (status !== 0) {
    await server.stop();
    await db.close();
    process.exit(status || 1);
  }
}
console.log(
  `Local PostgreSQL is ready on 127.0.0.1:${port}. Local configuration is in the root .env (LOCAL_* variables).`,
);
console.log(
  "Keep this terminal running. In another terminal: npm run dev:local",
);
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await server.stop();
    await db.close();
    process.exit(0);
  });
setInterval(() => {}, 60000);
