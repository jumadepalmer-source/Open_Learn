import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import bcrypt from "bcryptjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { smtpCapture, mimePart } from "../tests/helpers/smtp-capture.mjs";
import { sendMail } from "../backend/lib/mailer.js";
import { emailPreviews } from "../backend/lib/email-previews.js";
loadEnvironment({ local: true });
if (
  !["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Email tests require the isolated local database.");
const db = createDatabaseClient(),
  capture = await smtpCapture(),
  base = "http://127.0.0.1:3230",
  ids = [],
  checks = [];
let server,
  serverErrors = "";
const check = (label) => {
  checks.push(label);
  console.log(`PASS ${label}`);
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const post = async (path, body) => {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
};
try {
  Object.assign(process.env, {
    MAIL_PROVIDER: "smtp",
    BREVO_API_KEY: "",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(capture.port),
    SMTP_SECURE: "false",
    SMTP_USER: "capture@example.test",
    SMTP_PASSWORD: "local-fixture-only",
    SMTP_FROM: "OpenLearn <capture@example.test>",
    MAIL_FROM_EMAIL: "capture@example.test",
    APP_URL: base,
  });
  for (const preview of emailPreviews()) {
    await sendMail({
      to: "recipient@example.test",
      subject: preview.subject,
      text: preview.text,
      html: preview.html,
    });
    const captured = capture.messages.at(-1),
      html = mimePart(captured.mime, "text/html"),
      text = mimePart(captured.mime, "text/plain");
    assert.ok(html.includes("<!doctype html>"));
    assert.ok(html.includes('meta name="viewport"'));
    assert.ok(html.includes("/brand/openlearn-logo.png"));
    assert.ok(text.includes(base));
    assert.ok(!html.includes("<script"));
    assert.equal(captured.to, "recipient@example.test");
  }
  assert.equal(capture.messages.length, 11);
  check(
    "all eleven emitted email designs retain HTML and plain-text alternatives through the actual SMTP transport",
  );
  const owner = await db.user.create({
    data: {
      name: "Email Security Fixture",
      email: `mail-${randomUUID()}@example.test`,
      role: "admin",
      passwordHash: await bcrypt.hash("Before-fixture-Password7!", 12),
      mfaEnabledAt: new Date(),
      mfaSecret: "existing-encrypted-secret-fixture",
      mfaRecoveryHashes: ["retained-recovery-hash"],
    },
  });
  ids.push(owner.id);
  const student = await db.user.create({
    data: {
      name: "Email Student Fixture",
      email: `mail-${randomUUID()}@example.test`,
      role: "student",
    },
  });
  ids.push(student.id);
  const suspended = await db.user.create({
    data: {
      name: "Suspended Mail Fixture",
      email: `mail-${randomUUID()}@example.test`,
      role: "admin",
      status: "suspended",
    },
  });
  ids.push(suspended.id);
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3230",
    ],
    {
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_DIST_DIR: ".next",
        APP_URL: base,
        MAIL_CONTACT_RECIPIENT: "support@example.test",
        PAYSTACK_SECRET_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stderr.on("data", (chunk) => (serverErrors += chunk.toString()));
  server.stdout.on("data", () => {});
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(base + "/login");
      await response.body?.cancel();
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await pause(250);
  }
  assert.ok(ready, "Mail fixture server did not start");
  const before = capture.messages.length;
  const known = await post("/api/auth/forgot-password", { email: owner.email });
  assert.equal(known.status, 200);
  assert.equal(capture.messages.length, before + 1);
  const resetMail = capture.messages.at(-1),
    html = mimePart(resetMail.mime, "text/html"),
    text = mimePart(resetMail.mime, "text/plain");
  const link = text.match(
    /http:\/\/127\.0\.0\.1:3230\/reset-password\?token=([a-f0-9]{64})/,
  );
  assert.ok(link, "The delivered reset must contain its actual one-time link");
  assert.ok(html.includes(link[0]));
  assert.ok(text.includes("30 minutes"));
  const token = link[1],
    tokenHash = createHash("sha256").update(token).digest("hex");
  const stored = await db.passwordReset.findUnique({ where: { tokenHash } });
  assert.ok(stored && stored.expiresAt > Date.now());
  assert.ok(stored.expiresAt.getTime() - Date.now() <= 1800000);
  check(
    "administrator password recovery emits the responsive design and a real hashed, expiring reset link",
  );
  for (const email of [
    student.email,
    suspended.email,
    `absent-${randomUUID()}@example.test`,
  ]) {
    const result = await post("/api/auth/forgot-password", { email });
    assert.deepEqual(result, known);
  }
  assert.equal(capture.messages.length, before + 1);
  check(
    "student, suspended and unknown identities receive the same response without triggering a reset email",
  );
  const reset = await post("/api/auth/reset-password", {
    token,
    password: "After-fixture-Password8!",
  });
  assert.equal(reset.status, 200);
  const after = await db.user.findUnique({ where: { id: owner.id } });
  assert.ok(
    await bcrypt.compare("After-fixture-Password8!", after.passwordHash),
  );
  assert.ok(after.sessionVersion > owner.sessionVersion);
  assert.equal(after.mfaSecret, owner.mfaSecret);
  assert.ok(after.mfaEnabledAt);
  assert.deepEqual(after.mfaRecoveryHashes, owner.mfaRecoveryHashes);
  assert.equal(
    await db.passwordReset.count({ where: { userId: owner.id } }),
    0,
  );
  assert.equal(
    (
      await post("/api/auth/reset-password", {
        token,
        password: "Reused-fixture-Password9!",
      })
    ).status,
    400,
  );
  check(
    "reset links work once, revoke old sessions, and keep Google Authenticator and recovery codes connected",
  );
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/mail-delivery-verification.json",
    JSON.stringify(
      {
        checks,
        capturedMessages: capture.messages.length,
        transport: "loopback SMTP",
        externalEmailsSent: 0,
        liveInboxRenderingTested: false,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (serverErrors) console.error(serverErrors.slice(-1500));
  throw error;
} finally {
  server?.kill();
  await capture.close();
  await db.passwordReset.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
