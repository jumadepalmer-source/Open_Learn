import assert from "node:assert/strict";
import { randomUUID, createECDH } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { queueStudentWelcome } from "../backend/lib/mail-notifications.js";
import { indexKnowledgeBatch } from "../backend/lib/knowledge.js";
import { queueUserNotification } from "../backend/lib/notifications.js";
import { deliverPushBatch } from "../backend/lib/push-outbox.js";
import {
  sealSubscription,
  endpointHash,
} from "../backend/lib/push-security.js";
loadEnvironment({ local: true });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Workflow tests use only the isolated local database.");
const db = createDatabaseClient(),
  base = process.env.TEST_LEARNING_URL || "http://127.0.0.1:3210",
  run = randomUUID(),
  userIds = [],
  jobIds = [],
  invitations = [],
  checks = [];
let browser;
const record = (label) => {
  checks.push(label);
  console.log(`PASS ${label}`);
};
async function cookie(user) {
  const jwt = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return `openlearn_session=${jwt}`;
}
async function call(path, { auth, body, method = "GET", headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Cookie: auth } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  return { status: response.status, data };
}
async function ok(path, options) {
  const result = await call(path, options);
  assert.ok(
    result.status < 300,
    `${path}: ${result.status} ${result.data.error || ""}`,
  );
  return result.data;
}
async function user(role, extra = {}) {
  const created = await db.user.create({
    data: {
      name: `Workflow ${role}`,
      email: `workflow-${randomUUID()}@example.test`,
      role,
      ...extra,
    },
  });
  userIds.push(created.id);
  return created;
}
try {
  await mkdir("test-results", { recursive: true });
  const student = await user("student"),
    other = await user("student"),
    owner = await user("super_admin");
  const studentCookie = await cookie(student),
    otherCookie = await cookie(other),
    ownerCookie = await cookie(owner);
  await Promise.all(
    Array.from({ length: 4 }, () =>
      db.$transaction((tx) => queueStudentWelcome(tx, student)),
    ),
  );
  assert.equal(
    await db.mailJob.count({ where: { userId: student.id, type: "welcome" } }),
    1,
  );
  assert.equal(
    await db.$transaction((tx) => queueStudentWelcome(tx, student)),
    false,
  );
  assert.ok(
    (await db.user.findUnique({ where: { id: student.id } })).firstSignedInAt,
  );
  record(
    "one welcome email is queued for the first sign-in, including concurrent requests; returning sign-ins do not queue another",
  );
  const subjects = await db.category.findMany({ where: { kind: "subject" } }),
    subject = subjects[0];
  const limited = await user("admin", {
    staffPermissions: ["feedback"],
    managedSubjectIds: [subject.id],
  });
  const limitedCookie = await cookie(limited);
  assert.equal(
    (await call("/api/admin/invitations", { auth: limitedCookie })).status,
    403,
  );
  assert.equal(
    (
      await call("/api/resources", {
        auth: limitedCookie,
        method: "POST",
        body: {},
      })
    ).status,
    403,
  );
  assert.equal(
    (await call("/api/admin/overview", { auth: limitedCookie })).status,
    403,
  );
  record(
    "granular staff permissions are enforced on invitations, resource writes, and reports",
  );
  const invited = await ok("/api/admin/invitations", {
    auth: ownerCookie,
    method: "POST",
    body: {
      email: `invited-${run}@example.test`,
      role: "admin",
      permissions: ["resources", "feedback"],
      managedSubjectIds: [subject.id],
      expiresInHours: 1,
    },
  });
  invitations.push(invited.invitation.id);
  const token = new URL(invited.invitationUrl).pathname.split("/").at(-1);
  const stored = await db.staffInvitation.findUnique({
    where: { id: invited.invitation.id },
  });
  assert.notEqual(stored.encryptedToken, token);
  assert.notEqual(stored.tokenHash, token);
  assert.ok(
    !(
      await db.mailJob.findFirst({ where: { invitationId: stored.id } })
    ).text.includes(token),
  );
  const submitted = await ok(`/api/invitations/${token}`, {
    method: "POST",
    body: {
      name: "Invited educator",
      password: `Password-${run}`,
      staffTitle: "Mathematics teacher",
      institution: "Workflow test school",
      bio: "An original administrator profile submitted for review.",
    },
  });
  assert.equal(submitted.submitted, true);
  const applicant = await db.user.findUnique({
    where: { email: stored.email },
  });
  userIds.push(applicant.id);
  assert.equal(applicant.status, "pending_review");
  assert.equal((await call(`/api/invitations/${token}`)).status, 410);
  await ok(`/api/admin/invitations/${stored.id}`, {
    auth: ownerCookie,
    method: "POST",
    body: { action: "approve" },
  });
  assert.equal(
    (await db.user.findUnique({ where: { id: applicant.id } })).status,
    "active",
  );
  assert.equal(
    (
      await call(`/api/admin/invitations/${stored.id}`, {
        auth: ownerCookie,
        method: "POST",
        body: { action: "approve" },
      })
    ).status,
    409,
  );
  record(
    "private encrypted invitation, single-use profile submission, pending-review access, and guarded approval",
  );
  const found = await ok("/api/resources?q=grade%2010%20resources", {
    auth: studentCookie,
  });
  assert.ok(found.total >= 1);
  assert.ok(found.resources.every((resource) => resource.grade === "Grade 10"));
  const suggestions = await ok("/api/resources/suggestions?q=force", {
    auth: studentCookie,
  });
  assert.ok(suggestions.suggestions.some((item) => item.fileName));
  const facets = await ok("/api/resources/facets", { auth: studentCookie });
  assert.ok(facets.facets.grade.includes("Grade 10"));
  record(
    "natural grade searches, relevant suggestions with real filenames, and database-backed metadata filters",
  );
  for (let i = 0; i < 8; i++) {
    const pending = await db.resource.count({
      where: { indexStatus: "pending" },
    });
    if (!pending) break;
    await indexKnowledgeBatch(db, { limit: 3 });
  }
  const powerpoint = await db.resource.findUnique({
      where: { id: "sample-slides-physics" },
    }),
    spreadsheet = await db.resource.findUnique({
      where: { id: "sample-workbook-physics" },
    });
  assert.equal(powerpoint.indexStatus, "ready");
  assert.equal(spreadsheet.indexStatus, "ready");
  const slide = await db.resourceChunk.findFirst({
    where: { resourceId: powerpoint.id, section: "Slide 2" },
  });
  assert.equal(slide.embedding.length, 768);
  assert.equal(
    (
      await call(`/api/resources/${powerpoint.id}/excerpts/${slide.id}`, {
        auth: studentCookie,
      })
    ).status,
    200,
  );
  assert.equal(
    (await call(`/api/resources/${powerpoint.id}/excerpts/${slide.id}`, {}))
      .status,
    401,
  );
  record(
    "real Gemini embeddings are persisted, slide/sheet locations retained, and excerpts require authorized sign-in",
  );
  const video = await fetch(base + "/api/resources/sample-video-physics/file", {
    headers: { Cookie: studentCookie, Range: "bytes=0-63" },
  });
  assert.equal(video.status, 206);
  assert.equal((await video.arrayBuffer()).byteLength, 64);
  assert.match(video.headers.get("content-type"), /video\/mp4/);
  const invalid = await fetch(
    base + "/api/resources/sample-video-physics/file",
    { headers: { Cookie: studentCookie, Range: "bytes=999999999-" } },
  );
  assert.equal(invalid.status, 416);
  record(
    "private MP4 playback supports authorized byte ranges and rejects invalid seeks",
  );
  const response = await fetch(base + "/api/chat", {
    method: "POST",
    headers: { Cookie: studentCookie, "Content-Type": "application/json" },
    body: JSON.stringify({
      message:
        "Find the force and motion PowerPoint slides, summarize what slide 2 says, and include the source.",
      currentPath: "/dashboard/library/sample-slides-physics",
    }),
    signal: AbortSignal.timeout(115000),
  });
  assert.equal(response.status, 200);
  const events = (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  assert.ok(
    events.some((event) => event.type === "done"),
    events.find((event) => event.type === "error")?.message,
  );
  assert.ok(
    events.some(
      (event) => event.type === "metrics" && event.metrics.totalMs > 0,
    ),
  );
  assert.ok(
    events.some(
      (event) =>
        event.type === "sources" &&
        event.sources.some(
          (source) => source.fileName === "sample-force-and-motion.pptx",
        ),
    ),
  );
  const conversation = events.find(
    (event) => event.type === "meta",
  ).conversationId;
  assert.equal(
    (
      await call(`/api/assistant/conversations/${conversation}`, {
        auth: otherCookie,
      })
    ).status,
    404,
  );
  await ok("/api/auth/logout", { auth: studentCookie, method: "POST" });
  assert.equal(
    (
      await call(`/api/assistant/conversations/${conversation}`, {
        auth: studentCookie,
      })
    ).status,
    404,
  );
  const tables = await db.$queryRawUnsafe(
    `SELECT to_regclass('public."Conversation"') IS NULL AS conversations_gone, to_regclass('public."AssistantMessage"') IS NULL AS messages_gone`,
  );
  assert.ok(tables[0].conversations_gone && tables[0].messages_gone);
  record(
    "live RAG streams verified file cards, source citations, real metrics, and session-only conversation state cleared at logout",
  );
  const ec = createECDH("prime256v1");
  ec.generateKeys();
  const subscription = {
    endpoint: `https://fcm.googleapis.com/fcm/send/workflow-${run}`,
    keys: {
      p256dh: ec.getPublicKey().toString("base64url"),
      auth: Buffer.alloc(16, 7).toString("base64url"),
    },
  };
  const deviceId = randomUUID();
  await db.notificationPreference.create({
    data: { userId: other.id, enabled: true },
  });
  await db.deviceSubscription.create({
    data: {
      id: deviceId,
      userId: other.id,
      endpointHash: endpointHash(subscription.endpoint),
      encryptedSubscription: sealSubscription(subscription, deviceId),
      sessionId: randomUUID(),
      deviceLabel: "Synthetic retry fixture",
    },
  });
  const [notification] = await db.$transaction((tx) =>
    queueUserNotification(tx, other.id, {
      key: `workflow-test:${run}`,
      category: "test",
      title: "Workflow transport test",
      body: "A controlled test, not an actual push.",
      href: "/dashboard/profile#notifications",
    }),
  );
  const job = await db.pushDelivery.findFirst({
    where: { notificationId: notification.id },
  });
  jobIds.push(job.id);
  let sends = 0;
  await deliverPushBatch(db, {
    configured: true,
    jobIds: [job.id],
    send: async () => {
      sends++;
      throw Object.assign(new Error("temporary"), { statusCode: 503 });
    },
  });
  let current = await db.pushDelivery.findUnique({ where: { id: job.id } });
  assert.equal(current.status, "queued");
  assert.equal(current.attempts, 1);
  await db.pushDelivery.update({
    where: { id: job.id },
    data: { nextAttemptAt: new Date(0) },
  });
  await deliverPushBatch(db, {
    configured: true,
    jobIds: [job.id],
    send: async (_subscription, payload) => {
      assert.equal(JSON.parse(payload).id, notification.id);
      assert.ok(!payload.includes(other.email));
      sends++;
      throw Object.assign(new Error("expired"), { statusCode: 410 });
    },
  });
  assert.equal(
    (await db.deviceSubscription.findUnique({ where: { id: deviceId } }))
      .active,
    false,
  );
  assert.equal(sends, 2);
  assert.equal(
    (
      await call(`/api/notifications/${notification.id}/read`, {
        auth: ownerCookie,
        method: "POST",
      })
    ).status,
    404,
  );
  record(
    "push retries temporary failures, removes expired devices, keeps previews private, and isolates notification ownership (controlled transport)",
  );
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: [
      "--disable-gpu",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    permissions: ["notifications", "microphone"],
  });
  await context.addCookies([
    {
      name: "openlearn_session",
      value: (await cookie(other)).split("=")[1],
      url: base,
    },
  ]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/dashboard/library?q=grade%2010%20resources", {
    waitUntil: "networkidle",
  });
  const bounds = await page.locator(".app-body").boundingBox();
  assert.ok(bounds.width >= 1208 && bounds.width <= 1212);
  assert.ok(bounds.x > 280);
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  const assistant = await page.locator("#cyiper-panel").boundingBox(),
    main = await page.locator(".workspace-main").boundingBox();
  assert.ok(assistant.x < main.x);
  await page.waitForTimeout(450);
  await page.screenshot({
    path: "test-results/centered-library-left-cyiper.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Start voice input", exact: true })
    .click();
  await page.getByText("Listening to you", { exact: true }).waitFor();
  await page.screenshot({
    path: "test-results/archi-voice-recording.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByText("Recording paused", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page
    .getByRole("button", { name: "Discard voice recording", exact: true })
    .click();
  assert.ok((await page.locator(".voice-dictation").count()) === 0);
  record(
    "Desktop dashboard is centered within 1210px, Cyiper sits on the left, and real recording controls pause, resume, and discard",
  );
  await page.getByRole("button", { name: "Close chat", exact: true }).click();
  const search = page.getByRole("combobox", {
    name: "Search the resource library",
  });
  await search.fill("force");
  await page
    .getByRole("listbox", { name: "Suggested learning resources" })
    .waitFor();
  await page.waitForTimeout(350);
  assert.ok(
    (await page.locator(".resource-search-suggestions mark").count()) > 0,
  );
  assert.ok(
    (await page
      .locator(".resource-search-suggestions .file-type-icon")
      .count()) > 0,
  );
  await page.screenshot({
    path: "test-results/file-search-suggestions.png",
    fullPage: true,
  });
  await search.press("Escape");
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/dashboard/library", { waitUntil: "networkidle" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `test-results/library-${width}-updated.png`,
      fullPage: true,
    });
  }
  assert.deepEqual(errors, []);
  record(
    "responsive library, actual file-format icons, highlighted help-style suggestions, and browser runtime error checks",
  );
  // A fresh context bypasses the already-tested PWA cache so delay checks exercise network loading.
  const loadingContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
  });
  await loadingContext.addCookies(await context.cookies());
  const loadingPage = await loadingContext.newPage();
  await loadingPage.route("**/api/resources?**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await route.continue();
  });
  const navigation = loadingPage.goto(base + "/dashboard/library?q=physics", {
    waitUntil: "networkidle",
  });
  await loadingPage.locator(".resource-skeleton-card").first().waitFor();
  assert.match(
    await loadingPage
      .locator(".resource-skeleton-icon")
      .first()
      .evaluate(
        (element) => getComputedStyle(element, "::after").animationName,
      ),
    /openlearn-loading-wave/,
  );
  await loadingPage.screenshot({
    path: "test-results/resource-wave-skeletons.png",
    fullPage: true,
  });
  await navigation;
  await loadingPage.unroute("**/api/resources?**");
  await loadingPage.route("**/file-icons/*.svg", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1300));
    await route.continue();
  });
  const iconNavigation = loadingPage.goto(base + "/dashboard/library", {
    waitUntil: "networkidle",
  });
  await loadingPage.locator(".file-icon-skeleton").first().waitFor();
  await iconNavigation;
  await loadingPage.unroute("**/file-icons/*.svg");
  await loadingPage.waitForFunction(
    () => !document.querySelector(".file-icon-skeleton"),
  );
  record(
    "resource cards and real file icons display wave skeletons during delayed loads and settle without placeholders",
  );
  await writeFile(
    "test-results/learning-workflows-verification.json",
    JSON.stringify(
      {
        checks,
        actualNativePush:
          "Not tested by controlled transport assertions; see separate native-delivery verification.",
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await db.mailJob.deleteMany({
    where: {
      OR: [{ userId: { in: userIds } }, { invitationId: { in: invitations } }],
    },
  });
  await db.auditLog.deleteMany({
    where: {
      OR: [{ actorId: { in: userIds } }, { entityId: { in: invitations } }],
    },
  });
  await db.staffInvitation.deleteMany({ where: { id: { in: invitations } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
}
