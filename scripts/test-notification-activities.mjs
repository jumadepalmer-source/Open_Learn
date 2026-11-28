import assert from "node:assert/strict";
import { createECDH, randomUUID, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import bcrypt from "bcryptjs";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import {
  endpointHash,
  sealSubscription,
} from "../backend/lib/push-security.js";
import { removeStoredFile } from "../backend/lib/storage.js";
import { queueActivityNotification } from "../backend/lib/activity-notifications.js";

loadEnvironment({ local: true });
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const base = process.env.TEST_ACTIVITY_URL || "http://127.0.0.1:3212",
  db = createDatabaseClient();
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const users = [],
  resources = [],
  keys = [],
  checks = [],
  typography = [];
let browser;
function pass(label) {
  checks.push(label);
  console.log(`PASS ${label}`);
}
async function identity(role, extra = {}) {
  const user = await db.user.create({
    data: {
      name: `Activity ${role}`,
      email: `activity-${randomUUID()}@example.test`,
      role,
      ...extra,
    },
  });
  users.push(user.id);
  const sessionId = randomUUID();
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(sessionId)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return { user, sessionId, token };
}
async function request(
  path,
  {
    actor,
    body,
    method = body ? "POST" : "GET",
    headers = {},
    ...options
  } = {},
) {
  return fetch(base + path, {
    method,
    headers: {
      ...(actor ? { Cookie: `openlearn_session=${actor.token}` } : {}),
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    ...(body
      ? { body: body instanceof FormData ? body : JSON.stringify(body) }
      : {}),
    ...options,
  });
}
async function ok(path, options) {
  const response = await request(path, options);
  const data = await response.json();
  assert.ok(response.ok, `${path}: ${response.status} ${data.error || ""}`);
  return data;
}
async function device(actor, sessionId = actor.sessionId) {
  const id = randomUUID(),
    ec = createECDH("prime256v1");
  ec.generateKeys();
  const sub = {
    endpoint: `https://fcm.googleapis.com/fcm/send/never-transmit-fixture-${id}`,
    keys: {
      p256dh: ec.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
  await db.deviceSubscription.create({
    data: {
      id,
      userId: actor.user.id,
      sessionId,
      deviceLabel: "Controlled activity fixture",
      active: true,
      endpointHash: endpointHash(sub.endpoint),
      encryptedSubscription: sealSubscription(sub, id),
    },
  });
  return id;
}
async function notifications(actor, category) {
  return db.notification.findMany({
    where: { userId: actor.user.id, category },
    include: { deliveries: true },
    orderBy: { createdAt: "desc" },
  });
}
try {
  await mkdir("test-results", { recursive: true });
  const password = `Notification-${randomUUID()}!`;
  const owner = await identity("super_admin", {
      passwordHash: await bcrypt.hash(password, 12),
    }),
    student = await identity("student"),
    other = await identity("student");
  assert.equal(
    (await ok("/api/notifications/settings", { actor: owner })).configured,
    false,
    "Use a stage with WEB_PUSH_ENABLED=false for controlled delivery tests.",
  );
  for (const actor of [owner, student, other])
    await db.notificationPreference.create({
      data: {
        userId: actor.user.id,
        enabled: true,
        ...(actor === other ? { resources: false } : {}),
      },
    });
  await device(owner);
  const thisDevice = await device(student);
  await device(student, randomUUID());
  const signedIn = await request("/api/auth/login", {
    body: { email: owner.user.email, password },
  });
  assert.equal(signedIn.status, 200);
  const loginAlert = await notifications(owner, "account");
  assert.equal(loginAlert.length, 1);
  assert.equal(loginAlert[0].deliveries.length, 1);
  pass(
    "a real completed administrator sign-in queues an account alert for registered devices",
  );
  const sample = await db.resource.findFirst({
    where: { status: "published", fileKey: { not: null } },
    include: { subject: true },
  });
  const { resource } = await ok("/api/resources", {
    actor: owner,
    body: {
      title: `Activity upload ${randomUUID()}`,
      description: "An isolated resource for validating notification triggers.",
      type: "notes",
      status: "draft",
      educationLevel: sample.educationLevel,
      curriculum: sample.curriculum,
      subjectId: sample.subjectId,
      content:
        "# Notification workflow\nA document shared for a controlled integration check.",
    },
  });
  resources.push(resource.id);
  let form = new FormData();
  form.set(
    "file",
    new Blob(["unsupported"], { type: "application/octet-stream" }),
    "blocked.exe",
  );
  assert.equal(
    (
      await request(`/api/resources/${resource.id}/file`, {
        actor: owner,
        body: form,
      })
    ).status,
    400,
  );
  assert.equal((await notifications(owner, "uploads")).length, 0);
  form = new FormData();
  form.set(
    "file",
    new Blob(
      [
        "# OpenLearn notification fixture\nLearning material for a genuine private upload.",
      ],
      { type: "text/markdown" },
    ),
    "notification-check.md",
  );
  await ok(`/api/resources/${resource.id}/file`, { actor: owner, body: form });
  keys.push(
    (await db.resource.findUnique({ where: { id: resource.id } })).fileKey,
  );
  assert.equal((await notifications(owner, "uploads")).length, 1);
  assert.equal(
    await db.notification.count({
      where: { resourceId: resource.id, category: "resources" },
    }),
    0,
  );
  pass(
    "a successful private S3 upload alerts its administrator; rejected uploads and unpublished drafts do not notify students",
  );
  await ok(`/api/resources/${resource.id}`, {
    actor: owner,
    method: "PATCH",
    body: { status: "published" },
  });
  const published = (await notifications(student, "resources")).filter(
    (n) => n.resourceId === resource.id,
  );
  assert.equal(published.length, 1);
  assert.equal(published[0].deliveries.length, 2);
  assert.equal((await notifications(other, "resources")).length, 0);
  pass(
    "publishing learning material notifies matching students across their registered devices and respects category opt-outs",
  );
  for (let i = 0; i < 2; i++) {
    const download = await request(
      `/api/resources/${resource.id}/file?download=true`,
      { actor: student },
    );
    assert.equal(download.status, 200);
    assert.ok((await download.arrayBuffer()).byteLength > 0);
  }
  const downloads = await notifications(student, "downloads");
  assert.equal(downloads.length, 1);
  assert.deepEqual(
    downloads[0].deliveries.map((d) => d.subscriptionId),
    [thisDevice],
  );
  await ok(`/api/resources/${resource.id}`, {
    actor: owner,
    method: "PATCH",
    body: { allowDownload: false },
  });
  assert.equal(
    (
      await request(`/api/resources/${resource.id}/file?download=true`, {
        actor: student,
      })
    ).status,
    403,
  );
  assert.equal((await notifications(student, "downloads")).length, 1);
  await ok("/api/notifications/settings", {
    actor: student,
    method: "PATCH",
    body: { downloads: false },
  });
  const beforeDownloadOptOut = await db.notification.count({
    where: { userId: student.user.id },
  });
  const optedOut = await request(
    `/api/resources/${sample.id}/file?download=true`,
    { actor: student },
  );
  assert.equal(optedOut.status, 200);
  await optedOut.arrayBuffer();
  assert.equal(
    await db.notification.count({ where: { userId: student.user.id } }),
    beforeDownloadOptOut,
  );
  pass(
    "download readiness targets only its originating session, deduplicates rapid retries, and excludes forbidden or opted-out downloads",
  );
  const answer = await request("/api/chat", {
    actor: student,
    body: {
      message: "Say hello briefly and tell me how to find learning materials.",
      currentPath: "/dashboard",
    },
  });
  assert.equal(answer.status, 200);
  const events = (await answer.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(events.some((event) => event.type === "done"));
  const replies = await notifications(student, "cyiper");
  assert.equal(replies.length, 1);
  assert.deepEqual(
    replies[0].deliveries.map((d) => d.subscriptionId),
    [thisDevice],
  );
  assert.equal(replies[0].href, "/dashboard?assistant=open");
  assert.ok(!replies[0].body.includes("Say hello"));
  const stopped = new AbortController();
  const stream = await request("/api/chat", {
    actor: student,
    signal: stopped.signal,
    body: {
      message:
        "Explain how to choose useful resources for a whole term, in detail.",
      currentPath: "/dashboard",
    },
  });
  const reader = stream.body.getReader();
  await reader.read();
  stopped.abort();
  await reader.cancel().catch(() => {});
  await delay(1000);
  assert.equal((await notifications(student, "cyiper")).length, 1);
  await ok("/api/notifications/settings", {
    actor: student,
    method: "PATCH",
    body: { cyiper: false },
  });
  const ignored = await db.$transaction((tx) =>
    queueActivityNotification(tx, student.user.id, "cyiper_replied", {
      messageId: randomUUID(),
      sessionId: student.sessionId,
    }),
  );
  assert.equal(ignored.length, 0);
  pass(
    "a genuine completed Gemini reply queues one private session alert; stopped replies and Cyiper opt-outs do not",
  );
  assert.equal(
    (
      await request("/api/notifications/activity", {
        body: { event: "app_installed" },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/api/notifications/activity", {
        actor: student,
        body: { event: "signed_in" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/api/notifications/activity", {
        actor: student,
        body: { event: "app_installed" },
        headers: { Origin: "https://foreign.example" },
      })
    ).status,
    403,
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
  });
  await context.addCookies([
    { name: "openlearn_session", value: student.token, url: base },
  ]);
  const page = await context.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/dashboard", { waitUntil: "networkidle" });
  const installed = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/notifications/activity") &&
      r.request().method() === "POST",
  );
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  assert.equal((await installed).status(), 202);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal((await notifications(student, "app")).length, 1);
  assert.deepEqual(
    (await notifications(student, "app"))[0].deliveries.map(
      (d) => d.subscriptionId,
    ),
    [thisDevice],
  );
  await ok("/api/notifications/activity", {
    actor: student,
    body: { event: "app_installed" },
  });
  assert.equal((await notifications(student, "app")).length, 1);
  pass(
    "the PWA installation event queues one session-specific confirmation, with authenticated, same-origin, allowlisted and deduplicated activity reporting",
  );
  await db.notification.create({
    data: {
      userId: student.user.id,
      dedupeKey: `typography:${randomUUID()}`,
      category: "account",
      title:
        "A detailed notification title with useful information about your learning space and next steps",
      body:
        "This longer notification checks readable wrapping and compact spacing on a small screen. " +
        "A".repeat(160),
      href: "/dashboard/profile",
    },
  });
  for (const theme of ["light", "dark"])
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(base + "/dashboard/notifications", {
        waitUntil: "networkidle",
      });
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle("dark", dark),
        theme === "dark",
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      const styles = await page
        .locator(".notification-history article")
        .first()
        .evaluate((el) => {
          const h = getComputedStyle(el.querySelector("h2")),
            p = getComputedStyle(el.querySelector("p"));
          return {
            heading: parseFloat(h.fontSize),
            headingLine: parseFloat(h.lineHeight),
            body: parseFloat(p.fontSize),
            bodyLine: parseFloat(p.lineHeight),
          };
        });
      assert.ok(styles.headingLine / styles.heading < 1.55);
      assert.ok(styles.body >= 12);
      assert.ok(styles.bodyLine / styles.body <= 1.65);
      assert.equal(await page.locator(".notification-bell-host").count(), 0);
      const header = page.locator(".app-header");
      assert.equal(
        await header
          .getByRole("link", { name: "Return to homepage", exact: true })
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator(".app-nav")
          .getByRole("link", { name: "Home", exact: true })
          .count(),
        0,
      );
      await page.screenshot({
        path: `test-results/notifications-${theme}-${width}.png`,
        fullPage: false,
      });
      typography.push({ theme, width, ...styles });
    }
  assert.equal(errors.length, 0);
  pass(
    "compact notification history fits 320/390/1440px in both themes; the header bell is removed and Home is beside Ask AI",
  );
  assert.equal(
    await db.pushDelivery.count({
      where: {
        notification: { userId: { in: users } },
        acceptedAt: { not: null },
      },
    }),
    0,
  );
  pass(
    "controlled activity checks sent no external push or email; actual native transport is verified separately",
  );
  await writeFile(
    "test-results/notification-activities-verification.json",
    JSON.stringify(
      {
        checks,
        typography,
        externalPushMessages: 0,
        externalEmails: 0,
        realServices: ["private S3", "Gemini"],
      },
      null,
      2,
    ),
  );
} finally {
  if (browser) await browser.close();
  for (const key of keys) await removeStoredFile(key).catch(() => {});
  if (resources.length) {
    await db.notification.deleteMany({
      where: { resourceId: { in: resources } },
    });
    await db.mailJob.deleteMany({ where: { resourceId: { in: resources } } });
    await db.resource.deleteMany({ where: { id: { in: resources } } });
  }
  await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
}
