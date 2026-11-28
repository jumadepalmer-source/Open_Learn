import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { readStoredFile, removeStoredFile } from "../backend/lib/storage.js";

loadEnvironment({ local: true });
assert.ok(
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const base = process.env.TEST_S3_URL || "http://127.0.0.1:3214";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const db = createDatabaseClient(),
  checks = [];
let browser, user, resource;
const pass = (message) => {
  checks.push(message);
  console.log("PASS " + message);
};
try {
  const subject = await db.category.findFirst({ where: { kind: "subject" } });
  user = await db.user.create({
    data: {
      email: `s3-transfers-${randomUUID()}@example.test`,
      name: "Storage Verification",
      role: "admin",
      staffPermissions: ["resources"],
      managedSubjectIds: [subject.id],
    },
  });
  resource = await db.resource.create({
    data: {
      title: "Isolated direct upload verification",
      description: "Test fixture removed after the check.",
      subjectId: subject.id,
      authorId: user.id,
      educationLevel: "University",
      curriculum: "University",
      content: "Private transfer verification.",
      status: "draft",
      indexStatus: "unsupported",
    },
  });
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext();
  await context.addCookies([
    { name: "openlearn_session", value: token, url: base, httpOnly: true },
  ]);
  const page = await context.newPage();
  await page.goto(base + "/dashboard/admin/resources", {
    waitUntil: "networkidle",
  });
  const path = `/api/resources/${resource.id}/file`;
  const transfer = await page.evaluate(
    async ({ path }) => {
      const bytes = new Uint8Array(3500000).fill(32);
      bytes.set(new TextEncoder().encode("%PDF-1.4\n% Private test fixture\n"));
      const prepare = await fetch(path + "/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "transfer-verification.pdf",
          size: bytes.length,
        }),
      });
      const grant = await prepare.json();
      if (!prepare.ok || !grant.direct)
        throw new Error("A private direct upload grant was not returned.");
      const put = await fetch(grant.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": grant.contentType },
        credentials: "omit",
        body: bytes,
      });
      if (!put.ok)
        throw new Error(
          "The browser-to-storage PUT failed (" + put.status + ").",
        );
      const complete = await fetch(path + "/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: grant.ticket }),
      });
      const result = await complete.json();
      const replay = await fetch(path + "/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: grant.ticket }),
      });
      return {
        uploadStatus: put.status,
        completeStatus: complete.status,
        result,
        replayStatus: replay.status,
      };
    },
    { path },
  );
  assert.equal(transfer.completeStatus, 200, JSON.stringify(transfer.result));
  assert.equal(transfer.result.fileName, "transfer-verification.pdf");
  assert.equal(transfer.replayStatus, 409);
  resource = await db.resource.findUnique({ where: { id: resource.id } });
  assert.ok(resource.fileKey.startsWith("s3:resources/"));
  assert.equal(resource.fileSize, 3500000);
  const actual = await readStoredFile(resource.fileKey);
  assert.equal(actual.length, 3500000);
  assert.equal(actual.subarray(0, 8).toString(), "%PDF-1.4");
  assert.equal(
    await db.auditLog.count({
      where: {
        entityId: resource.id,
        action: "resource.file_uploaded",
        actorId: user.id,
      },
    }),
    1,
  );
  pass(
    "A real Chrome browser uploads 3.5 MB straight to private S3, finalizes the validated file once, and records the responsible administrator.",
  );
  const download = await context.request.get(base + path + "?download=true", {
    maxRedirects: 0,
  });
  assert.equal(download.status(), 307);
  const signedUrl = download.headers().location;
  const attachment = await fetch(signedUrl);
  assert.equal(attachment.status, 200);
  assert.match(attachment.headers.get("content-disposition"), /attachment/);
  assert.equal((await attachment.arrayBuffer()).byteLength, 3500000);
  pass(
    "Authenticated downloads redirect to an expiring S3 URL; document bytes bypass the web function response limit.",
  );
  const invalid = await page.evaluate(
    async ({ path }) => {
      const bytes = new Uint8Array(3500000).fill(65);
      const grant = await (
        await fetch(path + "/initiate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: "invalid.pdf", size: bytes.length }),
        })
      ).json();
      const put = await fetch(grant.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": grant.contentType },
        credentials: "omit",
        body: bytes,
      });
      if (!put.ok) throw new Error("Invalid file staging failed.");
      const result = await fetch(path + "/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket: grant.ticket }),
      });
      return result.status;
    },
    { path },
  );
  assert.equal(invalid, 400);
  assert.equal(
    (await db.resource.findUnique({ where: { id: resource.id } })).fileKey,
    resource.fileKey,
  );
  assert.equal((await context.request.get(base + path)).status(), 200);
  assert.equal((await fetch(base + path, { redirect: "manual" })).status, 401);
  pass(
    "Invalid PDF bytes cannot replace the existing attachment, and unauthenticated users cannot obtain a private download URL.",
  );
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/s3-transfer-verification.json",
    JSON.stringify(
      {
        checks,
        fileSize: 3500000,
        storage: "real S3-compatible bucket",
        browser: "installed Chrome",
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  if (resource) {
    const current = await db.resource.findUnique({
      where: { id: resource.id },
    });
    await removeStoredFile(current?.fileKey);
    await db.notification.deleteMany({ where: { resourceId: resource.id } });
    await db.resource.delete({ where: { id: resource.id } });
  }
  if (user) {
    await db.auditLog.deleteMany({ where: { actorId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  }
  await db.$disconnect();
}
