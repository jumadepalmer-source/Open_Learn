import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const REPOSITORY_ROOT = fileURLToPath(
  new URL("../../", import.meta.url),
);
const LOCAL_FIELDS = [
  "DATABASE_URL",
  "REDIS_URL",
  "AUTH_SECRET",
  "AI_SERVICE_TOKEN",
  "AI_ENGINE_URL",
  "AI_ENGINE_PORT",
  "APP_URL",
  "SEED_ADMIN_EMAIL",
  "SEED_ADMIN_PASSWORD",
  "MAIL_PROVIDER",
  "BREVO_API_KEY",
  "MAIL_FROM_EMAIL",
  "MFA_ENCRYPTION_KEY",
  "WEB_PUSH_ENABLED",
  "VAPID_SUBJECT",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
];

export function loadEnvironment({
  local = false,
  remote = false,
  root = REPOSITORY_ROOT,
} = {}) {
  const file = resolve(root, ".env");
  // Deployment-provided variables take precedence over the one local file.
  if (existsSync(file)) process.loadEnvFile(file);
  if (local) {
    for (const field of LOCAL_FIELDS)
      if (Object.hasOwn(process.env, `LOCAL_${field}`))
        process.env[field] = process.env[`LOCAL_${field}`];
  }
  if (remote && process.env.DATABASE_PUBLIC_URL)
    process.env.DATABASE_URL = process.env.DATABASE_PUBLIC_URL;
  return process.env;
}
