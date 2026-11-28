import { loadEnvironment } from "../backend/lib/environment.mjs";
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
const remote = process.argv.includes("--remote");
loadEnvironment({ local: process.argv.includes("--local") });
if (remote) {
  if (!process.env.DATABASE_PUBLIC_URL)
    throw new Error(
      "Set DATABASE_PUBLIC_URL before running remote migrations.",
    );
  process.env.DATABASE_URL = process.env.DATABASE_PUBLIC_URL;
}
if (!process.env.DATABASE_URL?.startsWith("postgres"))
  throw new Error("Set DATABASE_URL to a PostgreSQL connection string.");
if (remote && process.argv.includes("--ipv4")) {
  const target = new URL(process.env.DATABASE_URL);
  target.hostname = (await lookup(target.hostname, { family: 4 })).address;
  process.env.DATABASE_URL = target.href;
}
const localUrl = new URL(process.env.DATABASE_URL);
const local = localUrl.hostname === "127.0.0.1" && localUrl.port === "55432";
if (local) {
  // The local PGlite socket multiplexes one database session. Clear prepared
  // statements left by a previous migration client before starting a new one.
  const { createDatabaseClient } =
    await import("../backend/lib/database-client.js");
  const db = createDatabaseClient();
  try {
    await db.$executeRawUnsafe("DEALLOCATE ALL");
  } finally {
    await db.$disconnect();
  }
  localUrl.searchParams.set("sslmode", "disable");
  localUrl.searchParams.set("statement_cache_size", "0");
  process.env.DATABASE_URL = localUrl.href;
}
// Applies reviewed migrations only. Never reset or overwrite an existing database.
const child = spawn(
  process.execPath,
  [
    "node_modules/prisma/build/index.js",
    "migrate",
    "deploy",
    "--schema",
    "backend/prisma/schema.prisma",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ...(new URL(process.env.DATABASE_URL).hostname === "127.0.0.1" &&
      new URL(process.env.DATABASE_URL).port === "55432"
        ? { PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK: "1" }
        : {}),
    },
  },
);
process.exitCode = await new Promise((resolve, reject) => {
  child.once("error", reject);
  child.once("exit", (code) => resolve(code ?? 1));
});
