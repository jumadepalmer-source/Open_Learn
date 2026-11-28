import test from "node:test";
import assert from "node:assert/strict";
import { deploymentIssues } from "../backend/lib/deployment-environment.mjs";
const valid = {
  APP_URL: "https://learn.example.test",
  AUTH_SECRET: "a".repeat(48),
  DATABASE_URL: "postgresql://ci:ci@public-db.example.test:12345/openlearn",
  REDIS_URL: "rediss://cache.example.test:12345",
  MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  AI_ENGINE_URL: "https://ai.example.test",
  AI_SERVICE_TOKEN: "b".repeat(48),
  STORAGE_DRIVER: "s3",
  S3_ENDPOINT: "https://storage.example.test",
  S3_BUCKET: "example-bucket",
  S3_ACCESS_KEY_ID: "example-access",
  S3_SECRET_ACCESS_KEY: "example-secret",
  CHAT_SESSION_STORE: "redis",
};
test("deployment preflight accepts public service boundaries without disclosing credential values", () => {
  assert.deepEqual(deploymentIssues(valid), []);
  const issues = deploymentIssues({});
  assert.ok(issues.some((value) => value.startsWith("DATABASE_URL")));
  assert.ok(issues.every((value) => !value.includes(valid.AUTH_SECRET)));
});
test("Vercel deployment rejects Railway private DNS, loopback services, missing encryption and local storage", () => {
  const issues = deploymentIssues({
    ...valid,
    DATABASE_URL: "postgresql://ci:ci@postgres.railway.internal:5432/db",
    REDIS_URL: "redis://redis.railway.internal:6379",
    AI_ENGINE_URL: "http://127.0.0.1:8001",
    MFA_ENCRYPTION_KEY: "wrong-key",
    STORAGE_DRIVER: "local",
    CHAT_SESSION_STORE: "memory",
  });
  for (const name of [
    "DATABASE_URL",
    "REDIS_URL",
    "AI_ENGINE_URL",
    "MFA_ENCRYPTION_KEY",
    "STORAGE_DRIVER",
    "CHAT_SESSION_STORE",
  ])
    assert.ok(
      issues.some((issue) => issue.startsWith(name)),
      name,
    );
});
