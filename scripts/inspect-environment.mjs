import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
loadEnvironment();
const url = new URL(process.env.DATABASE_URL);
console.log(
  "Database location:",
  ["localhost", "127.0.0.1"].includes(url.hostname) ? "local" : "remote",
);
const db = createDatabaseClient();
try {
  await db.$connect();
  console.log("Database connection available.");
} catch (error) {
  let message = error.message;
  for (const key of [
    "DATABASE_URL",
    "DATABASE_PUBLIC_URL",
    "GEMINI_API_KEY",
    "S3_SECRET_ACCESS_KEY",
  ])
    if (process.env[key])
      message = message.replaceAll(process.env[key], "[redacted]");
  message = message.replace(/postgres(?:ql)?:\/\/\S+/g, "[database-url]");
  console.log(
    "Database connection unavailable:",
    error.code || error.name,
    message,
  );
} finally {
  await db.$disconnect();
}
