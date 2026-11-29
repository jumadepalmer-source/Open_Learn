import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { lessonPdf } from "../tests/fixtures.mjs";
import { deliverMailBatch } from "../backend/lib/mail-outbox.js";

loadEnvironment({ local: true });
const databaseUrl = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(databaseUrl.hostname))
  throw new Error(
    "End-to-end tests require the isolated local database. Run npm run db:local first.",
  );
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3200";
const db = createDatabaseClient();
const run = randomUUID().slice(0, 8);
const records = [];
const userIds = [];
const contactIds = [];
let server;
let browser;
let serverErrors = "";
const report = { checks: [], screenshots: [], liveAssistant: false };
const check = (label) => {
  report.checks.push(label);
  console.log(`PASS ${label}`);
};
async function assertAuthLinksUnderlineOnHover(page) {
  const links = page.locator(
    ".auth-modern.auth-simple a:not(.auth-form-brand)",
  );
  const count = await links.count();
  assert.ok(count > 0);
  await page.mouse.move(0, 0);
  for (let index = 0; index < count; index++) {
    const link = links.nth(index);
    assert.equal(
      await link.evaluate(
        (element) => getComputedStyle(element).textDecorationLine,
      ),
      "none",
    );
    await link.hover();
    assert.ok(
      (
        await link.evaluate(
          (element) => getComputedStyle(element).textDecorationLine,
        )
      ).includes("underline"),
    );
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function call(
  path,
  { cookie, body, method = "GET", headers = {}, ...options } = {},
) {
  return fetch(base + path, {
    method,
    ...options,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    body:
      body instanceof FormData
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
  });
}
async function json(path, options) {
  const response = await call(path, options);
  const data = await response.json();
  assert.ok(
    response.ok,
    `${path}: HTTP ${response.status}: ${data.error || ""}`,
  );
  return data;
}
async function session(user) {
  return new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
}
async function status(path, expected, options) {
  const response = await call(path, options);
  assert.equal(
    response.status,
    expected,
    `${path}: expected ${expected}, got ${response.status}`,
  );
  await response.body?.cancel();
}
async function waitFor(predicate, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await sleep(200);
  }
  throw new Error("Timed out waiting for the expected state.");
}
async function screenshot(page, name) {
  const path = `test-results/${name}.png`;
  await page.screenshot({ path, fullPage: true, animations: "disabled" });
  report.screenshots.push(path);
}

try {
  await mkdir("test-results", { recursive: true });
  if (!process.env.TEST_BASE_URL) {
    server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3200",
      ],
      {
        env: {
          ...process.env,
          NODE_ENV: "production",
          NEXT_DIST_DIR: ".next",
          APP_URL: base,
          MAIL_PROVIDER: "disabled",
          BREVO_API_KEY: "",
          MAIL_FROM_EMAIL: "",
          SMTP_HOST: "",
          SMTP_USER: "",
          SMTP_PASSWORD: "",
          SMTP_FROM: "",
          MAIL_CONTACT_RECIPIENT: "",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let errors = "";
    server.stderr.on("data", (chunk) => {
      errors += chunk.toString();
      serverErrors = errors;
    });
    server.stdout.on("data", () => {});
    await waitFor(async () => {
      if (server.exitCode !== null)
        throw new Error(`Preview failed to start: ${errors.slice(-500)}`);
      try {
        return (await fetch(base)).ok;
      } catch {
        return false;
      }
    }, 30000);
  }
  await status("/", 200);
  for (const path of [
    "/about",
    "/contact",
    "/terms",
    "/privacy",
    "/admin/login",
  ])
    await status(path, 200);
  await status("/api/resources", 401);
  await status("/dashboard/library?q=biology", 307, { redirect: "manual" });
  check("public landing, protected dashboard, and authentication boundaries");
  await status("/landlord", 404);
  await status("/api/landlord/properties", 404);
  await status("/api/listings", 404);
  check("retired landlord pages and property-listing API routes are absent");
  const popupChallenge = await call("/api/auth/google/popup");
  assert.equal(popupChallenge.status, 200);
  const popup = await popupChallenge.json();
  assert.ok(popup.nonce && popup.csrf && popup.clientId);
  assert.equal(popup.clientSecret, undefined);
  const popupCookie = popupChallenge.headers.get("set-cookie").split(";")[0];
  await status("/api/auth/google/popup", 400, {
    method: "POST",
    cookie: popupCookie,
    body: { credential: "not-a-google-token", csrf: popup.csrf },
  });
  check(
    "Google popup challenge, secure cookie binding, and forged credential rejection",
  );
  const login = await call("/api/auth/login", {
    method: "POST",
    body: {
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    },
  });
  assert.equal(login.status, 200);
  const auth = login.headers.get("set-cookie");
  assert.match(auth, /HttpOnly/i);
  assert.match(auth, /SameSite=lax/i);
  const rootCookie = auth.split(";")[0];
  const root = (await login.json()).user;
  const categories = (await json("/api/categories", { cookie: rootCookie }))
    .categories;
  const subjects = categories.filter((category) => category.kind === "subject");
  assert.ok(subjects.length >= 2);
  const student = await db.user.create({
    data: {
      name: `Test Student ${run}`,
      email: `e2e-student-${run}@example.test`,
      googleSubject: `e2e-google-${run}`,
      role: "student",
    },
  });
  userIds.push(student.id);
  const other = await db.user.create({
    data: {
      name: `Other Student ${run}`,
      email: `e2e-other-${run}@example.test`,
      googleSubject: `e2e-other-google-${run}`,
      role: "student",
    },
  });
  userIds.push(other.id);
  const studentToken = await session(student);
  const studentCookie = `openlearn_session=${studentToken}`;
  await json("/api/auth/me", {
    cookie: studentCookie,
    method: "PATCH",
    body: { name: student.name, emailResourceUpdates: true },
  });
  const otherCookie = `openlearn_session=${await session(other)}`;
  await status("/api/resources", 403, {
    cookie: studentCookie,
    method: "POST",
    body: {},
  });
  await status("/api/admin/users", 403, { cookie: studentCookie });
  await status("/api/notices", 403, {
    cookie: studentCookie,
    method: "POST",
    body: {},
  });
  await status("/api/auth/login", 400, {
    method: "POST",
    body: { email: { contains: "" }, password: "invalid" },
  });
  await status("/api/feedback", 403, {
    cookie: studentCookie,
    method: "POST",
    headers: { Origin: "https://untrusted.example" },
    body: { message: "Should not be accepted" },
  });
  check(
    "role enforcement, query injection rejection, and cross-site mutation rejection",
  );
  const staffPassword = `E2e-staff-${randomUUID()}`;
  const invitation = await json("/api/admin/users", {
    cookie: rootCookie,
    method: "POST",
    body: {
      email: `e2e-admin-${run}@example.test`,
      role: "admin",
      permissions: ["resources", "feedback", "reports"],
      managedSubjectIds: [subjects[0].id],
    },
  });
  const invitationToken = new URL(invitation.invitationUrl).pathname
    .split("/")
    .at(-1);
  await json(`/api/invitations/${invitationToken}`, {
    method: "POST",
    body: {
      name: `Test Administrator ${run}`,
      password: staffPassword,
      bio: "A dedicated administrator for the integration test.",
      staffTitle: "Test educator",
      institution: "OpenLearn test school",
    },
  });
  await status("/api/auth/login", 403, {
    method: "POST",
    body: { email: `e2e-admin-${run}@example.test`, password: staffPassword },
  });
  await json(`/api/admin/invitations/${invitation.invitation.id}`, {
    cookie: rootCookie,
    method: "POST",
    body: { action: "approve" },
  });
  const staff = await db.user.findUnique({
    where: { email: `e2e-admin-${run}@example.test` },
  });
  userIds.push(staff.id);
  records.push(staff.id);
  const staffLogin = await call("/api/auth/login", {
    method: "POST",
    body: { email: staff.email, password: staffPassword },
  });
  assert.equal(staffLogin.status, 200);
  const staffCookie = staffLogin.headers.get("set-cookie").split(";")[0];
  await status("/api/admin/contact", 403, { cookie: staffCookie });
  await status("/api/admin/mail", 403, { cookie: studentCookie });
  await status("/api/admin/users", 403, { cookie: staffCookie });
  await status("/api/admin/audit", 403, { cookie: staffCookie });
  const input = {
    title: `E2E resource ${run}`,
    description:
      "An integration-test resource with controlled learning material.",
    subjectId: subjects[0].id,
    educationLevel: "Secondary",
    curriculum: "CBC",
    grade: "Grade 10",
    topic: "Test mechanics",
    type: "document",
    status: "draft",
    content: null,
    externalUrl: null,
    allowDownload: true,
  };
  const resource = (
    await json("/api/resources", {
      cookie: staffCookie,
      method: "POST",
      body: input,
    })
  ).resource;
  records.push(resource.id);
  await status(`/api/resources/${resource.id}`, 404, { cookie: studentCookie });
  await status(`/api/resources/${resource.id}/file`, 404, {
    cookie: studentCookie,
  });
  await status(`/api/resources/${resource.id}`, 400, {
    cookie: staffCookie,
    method: "PATCH",
    body: { status: "published" },
  });
  await status(`/api/resources/${resource.id}`, 403, {
    cookie: staffCookie,
    method: "PATCH",
    body: { subjectId: subjects[1].id },
  });
  const fake = new FormData();
  fake.set(
    "file",
    new File(["not a pdf"], "fake.pdf", { type: "application/pdf" }),
  );
  await status(`/api/resources/${resource.id}/file`, 400, {
    cookie: staffCookie,
    method: "POST",
    body: fake,
  });
  const pdf = lessonPdf(
    `Integration check ${run}: force equals mass times acceleration.`,
  );
  const form = new FormData();
  form.set(
    "file",
    new File([pdf], "mechanics.pdf", { type: "application/pdf" }),
  );
  await json(`/api/resources/${resource.id}/file`, {
    cookie: staffCookie,
    method: "POST",
    body: form,
  });
  await json(`/api/resources/${resource.id}`, {
    cookie: staffCookie,
    method: "PATCH",
    body: { status: "published" },
  });
  const opened = (
    await json(`/api/resources/${resource.id}`, { cookie: studentCookie })
  ).resource;
  assert.equal(opened.hasFile, true);
  assert.equal(opened.fileKey, undefined);
  assert.equal(opened.extractedText, undefined);
  const file = await call(`/api/resources/${resource.id}/file?download=true`, {
    cookie: studentCookie,
  });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "application/pdf");
  assert.match(file.headers.get("cache-control"), /no-store/);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdf);
  const resourceMail = await db.mailJob.findMany({
    where: { resourceId: resource.id, userId: student.id },
  });
  assert.equal(
    resourceMail.length,
    1,
    "Publishing should queue one update for the opted-in student",
  );
  await json(`/api/resources/${resource.id}`, {
    cookie: staffCookie,
    method: "PATCH",
    body: { status: "published" },
  });
  assert.equal(
    await db.mailJob.count({
      where: { resourceId: resource.id, userId: student.id },
    }),
    1,
  );
  await deliverMailBatch(db, {
    configured: true,
    jobIds: resourceMail.map((job) => job.id),
    deliver: async () => {
      throw Object.assign(
        new Error("Private SMTP details must not be stored"),
        { code: "ETIMEDOUT" },
      );
    },
  });
  const retry = await db.mailJob.findUnique({
    where: { id: resourceMail[0].id },
  });
  assert.equal(retry.status, "queued");
  assert.equal(retry.lastError, "ETIMEDOUT");
  assert.equal(retry.attempts, 1);
  await db.mailJob.update({
    where: { id: retry.id },
    data: { nextAttemptAt: new Date(0) },
  });
  const delivered = [];
  await deliverMailBatch(db, {
    configured: true,
    jobIds: [retry.id],
    deliver: async (message) => {
      delivered.push(message);
      return true;
    },
  });
  assert.equal(delivered.length, 1);
  assert.equal(
    (await db.mailJob.findUnique({ where: { id: retry.id } })).status,
    "sent",
  );
  await json("/api/auth/me", {
    cookie: studentCookie,
    method: "PATCH",
    body: { name: student.name, emailResourceUpdates: false },
  });
  const unsubscribed = await db.mailJob.create({
    data: {
      dedupeKey: `unsubscribe:${run}`,
      type: "resource",
      recipient: student.email,
      userId: student.id,
      resourceId: resource.id,
      subject: "Unsubscribe fixture",
      text: "Fixture",
    },
  });
  await deliverMailBatch(db, {
    configured: true,
    jobIds: [unsubscribed.id],
    deliver: async () => {
      assert.fail("Unsubscribed students must not receive a resource email");
    },
  });
  assert.equal(
    (await db.mailJob.findUnique({ where: { id: unsubscribed.id } })).status,
    "cancelled",
  );
  check(
    "opt-in resource emails, duplicate prevention, safe retry records, test-transport delivery, and unsubscribe checks",
  );
  check(
    "draft isolation, subject permissions, validated S3 upload, publishing, and authorized PDF download",
  );
  await json(`/api/resources/${resource.id}/bookmark`, {
    cookie: studentCookie,
    method: "PUT",
  });
  await json(`/api/resources/${resource.id}/bookmark`, {
    cookie: studentCookie,
    method: "PUT",
  });
  assert.equal(
    await db.bookmark.count({
      where: { userId: student.id, resourceId: resource.id },
    }),
    1,
  );
  await json(`/api/resources/${resource.id}/activity`, {
    cookie: studentCookie,
    method: "POST",
  });
  await json(`/api/resources/${resource.id}/activity`, {
    cookie: studentCookie,
    method: "POST",
  });
  assert.equal(
    await db.resourceActivity.count({
      where: { userId: student.id, resourceId: resource.id, action: "view" },
    }),
    1,
  );
  const feedback = (
    await json("/api/feedback", {
      cookie: studentCookie,
      method: "POST",
      body: {
        resourceId: resource.id,
        kind: "issue",
        message: "Please check the explanation in this test resource.",
      },
    })
  ).feedback;
  records.push(feedback.id);
  await status(`/api/feedback/${feedback.id}`, 403, {
    cookie: studentCookie,
    method: "PATCH",
    body: { status: "resolved" },
  });
  await json(`/api/feedback/${feedback.id}`, {
    cookie: staffCookie,
    method: "PATCH",
    body: { status: "resolved", adminReply: "The material has been reviewed." },
  });
  assert.equal(
    (await json("/api/feedback", { cookie: studentCookie })).feedback[0]
      .adminReply,
    "The material has been reviewed.",
  );
  check(
    "idempotent bookmarks, recent activity, student feedback, and staff responses",
  );
  const streamed = await call("/api/chat", {
    cookie: studentCookie,
    method: "POST",
    body: {
      message:
        "Show me where I can open my saved resources. Please provide the platform navigation.",
      currentPath: "/dashboard",
    },
  });
  assert.equal(streamed.status, 200);
  const events = (await streamed.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(
    events.some((event) => event.type === "done"),
    JSON.stringify(events.find((event) => event.type === "error") || {}),
  );
  assert.ok(events.filter((event) => event.type === "delta").length > 1);
  const action = events
    .flatMap((event) => event.actions || [])
    .find((action) => action.href === "/dashboard/saved");
  assert.ok(
    action,
    "Cyiper should return a verified saved-resources navigation card",
  );
  const conversationId = events.find(
    (event) => event.type === "meta",
  ).conversationId;
  await status(`/api/assistant/conversations/${conversationId}`, 404, {
    cookie: otherCookie,
  });
  const conversation = (
    await json(`/api/assistant/conversations/${conversationId}`, {
      cookie: studentCookie,
    })
  ).conversation;
  assert.ok(
    conversation.messages
      .at(-1)
      .actions.some((action) => action.href === "/dashboard/saved"),
  );
  report.liveAssistant = true;
  check(
    "live Next.js → Python → LangGraph → Gemini streaming, navigation, temporary session history, and conversation isolation",
  );
  const cancellation = new AbortController();
  const interrupted = await call("/api/chat", {
    cookie: studentCookie,
    method: "POST",
    signal: cancellation.signal,
    body: {
      message:
        "Help me find my saved resources and explain the navigation steps.",
      currentPath: "/dashboard",
    },
  });
  assert.equal(interrupted.status, 200);
  const interruptionReader = interrupted.body.getReader();
  const firstChunk = new TextDecoder().decode(
    (await interruptionReader.read()).value,
  );
  const interruptedId = firstChunk
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .find((event) => event.type === "meta")?.conversationId;
  assert.ok(interruptedId);
  cancellation.abort();
  await interruptionReader.cancel().catch(() => {});
  await waitFor(async () => {
    const stopped = (
      await json(`/api/assistant/conversations/${interruptedId}`, {
        cookie: studentCookie,
      })
    ).conversation;
    return (
      !stopped.receiving &&
      stopped.messages.some(
        (message) =>
          message.role === "assistant" &&
          ["interrupted", "complete"].includes(message.status),
      )
    );
  }, 20000);
  check(
    "stopping a live response updates temporary status and releases its execution lock",
  );
  const executable =
    process.env.CHROME_PATH ||
    [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find(existsSync);
  if (!executable)
    throw new Error("Set CHROME_PATH to a Chromium browser for the UI checks.");
  browser = await chromium.launch({
    executablePath: executable,
    headless: true,
    args: ["--disable-gpu"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await screenshot(page, "homepage-desktop");
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    true,
  );
  await page
    .getByRole("button", { name: "Use dark theme", exact: true })
    .click();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("class"), "dark");
  await screenshot(page, "homepage-dark");
  await page
    .getByRole("button", { name: "Use light theme", exact: true })
    .click();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.defineProperties(event, {
      prompt: {
        value: async () => {
          window.installDismissalChecked = true;
        },
      },
      userChoice: { value: Promise.resolve({ outcome: "dismissed" }) },
    });
    window.dispatchEvent(event);
  });
  await page
    .getByRole("button", { name: "Install OpenLearn", exact: true })
    .click();
  assert.equal(await page.evaluate(() => window.installDismissalChecked), true);
  assert.equal(
    await page.getByRole("dialog", { name: "Keep learning close" }).count(),
    0,
  );
  await context.addCookies([
    {
      name: "openlearn_session",
      value: studentToken,
      url: base,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto(base + "/dashboard", { waitUntil: "networkidle" });
  await page
    .getByRole("heading", { name: "Fresh from the library", exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByRole("link", { name: "Manage resources", exact: true })
      .count(),
    0,
  );
  await screenshot(page, "student-dashboard-desktop");
  assert.equal(await page.locator(".dashboard-stat").count(), 3);
  assert.equal(
    await page
      .locator(".dashboard-stats-container")
      .evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(" ").length,
      ),
    3,
  );
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      `Dashboard overflows at ${width}px`,
    );
    if (width <= 390)
      assert.equal(
        await page
          .locator(".dashboard-stats-container")
          .evaluate(
            (element) =>
              getComputedStyle(element).gridTemplateColumns.split(" ").length,
          ),
        1,
      );
  }
  await screenshot(page, "student-dashboard-tablet");
  await page.route("**/api/dashboard", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: "The service is temporarily unavailable. Please try again.",
      }),
    }),
  );
  await page.reload({ waitUntil: "networkidle" });
  const loadToast = page.locator('.multiplayer-toast[data-toast-kind="error"]');
  await loadToast.waitFor();
  assert.match(await loadToast.innerText(), /temporarily unavailable/);
  assert.equal(
    await page.locator(".error-message,.success-message").count(),
    0,
  );
  await loadToast.getByRole("button", { name: "Dismiss notification" }).click();
  await page.unroute("**/api/dashboard");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await page
    .getByRole("heading", { name: "Fresh from the library", exact: true })
    .waitFor();
  await page.goto(base + "/dashboard/profile", { waitUntil: "networkidle" });
  await page
    .getByLabel("Your name", { exact: false })
    .fill("Profile remains editable");
  await page.route("**/api/auth/me", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Your profile could not be saved. Try again.",
          }),
        })
      : route.continue(),
  );
  await page
    .getByRole("button", { name: "Save your profile", exact: true })
    .click();
  await loadToast.waitFor();
  assert.equal(
    await page.getByLabel("Your name", { exact: false }).inputValue(),
    "Profile remains editable",
  );
  assert.equal(
    await page.locator(".error-message,.success-message").count(),
    0,
  );
  await loadToast.getByRole("button", { name: "Dismiss notification" }).click();
  await page.unroute("**/api/auth/me");
  await page.goto(base + "/dashboard", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.getByRole("dialog", { name: "Cyiper chat" }).waitFor();
  const chatRequests = [];
  const streamEvents = (conversationId, text, messageId) =>
    [
      { type: "meta", conversationId },
      { type: "delta", text },
      { type: "metrics", metrics: { totalMs: 1, stages: [] } },
      { type: "done", messageId, replyRef: "a".repeat(64) },
    ]
      .map((event) => JSON.stringify(event))
      .join("\n") + "\n";
  await page.route("**/api/chat", async (route) => {
    const body = route.request().postDataJSON();
    chatRequests.push(body);
    if (chatRequests.length === 2) {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "This temporary conversation is unavailable. Start a new chat.",
        }),
      });
      return;
    }
    const initial = chatRequests.length === 1;
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: streamEvents(
        initial ? "stale-chat-fixture" : "recovered-chat-fixture",
        initial ? "Initial chat response." : "Recovered in a new chat.",
        initial ? "initial-answer" : "recovered-answer",
      ),
    });
  });
  await page.getByLabel("Message Cyiper").fill("Start a test conversation");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("Initial chat response.", { exact: true }).waitFor();
  await page
    .getByLabel("Message Cyiper")
    .fill("Continue the test conversation");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.getByText("Recovered in a new chat.", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Initial chat response.", { exact: true }).count(),
    0,
  );
  assert.equal(chatRequests[1].conversationId, "stale-chat-fixture");
  assert.equal(chatRequests[2].conversationId, null);
  assert.equal(chatRequests[2].message, "Continue the test conversation");
  await page.unroute("**/api/chat");
  check(
    "expired temporary conversations retry as new chats without losing the student message",
  );
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: "Cyiper could not connect. Please try again.",
      }),
    }),
  );
  await page.getByLabel("Message Cyiper").fill("Help me find the library");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await loadToast.waitFor();
  assert.equal(await page.locator(".cyiper-error").count(), 0);
  await page.locator(".cyiper-retry").waitFor();
  await screenshot(page, "cyiper-error-toast-mobile");
  await page.unroute("**/api/chat");
  await loadToast.getByRole("button", { name: "Dismiss notification" }).click();
  await page.getByRole("button", { name: "Close chat", exact: true }).click();
  check(
    "toast-only page, profile, and assistant failures preserve form values and recovery controls",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.getByRole("dialog", { name: "Cyiper chat" }).waitFor();
  await page.getByRole("button", { name: "Chat menu", exact: true }).click();
  await page
    .getByRole("menuitem", {
      name: /^Show me where I can open my saved resources\./,
    })
    .click();
  await page
    .getByRole("link", { name: "Open saved resources", exact: false })
    .click();
  await page.waitForURL("**/dashboard/saved");
  await page
    .getByRole("heading", { name: "Saved for later", exact: true })
    .waitFor();
  await screenshot(page, "cyiper-navigation");
  await page.getByRole("button", { name: "Close chat", exact: true }).click();
  const previewResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        `/api/resources/${resource.id}/file` &&
      response.request().method() === "GET",
  );
  await page.goto(base + `/dashboard/library/${resource.id}`, {
    waitUntil: "networkidle",
  });
  assert.equal((await previewResponse).status(), 200);
  await page.getByTitle(`Document viewer: ${resource.title}`).waitFor();
  assert.match(
    await page
      .getByTitle(`Document viewer: ${resource.title}`)
      .getAttribute("src"),
    /^blob:/,
  );
  await screenshot(page, "resource-viewer");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/dashboard/library", { waitUntil: "networkidle" });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    true,
  );
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.getByRole("dialog", { name: "Cyiper chat" }).waitFor();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.getElementById("cyiper-panel")).opacity === "1",
  );
  const panelBounds = await page.locator("#cyiper-panel").boundingBox();
  assert.ok(panelBounds.width <= 390 && panelBounds.height <= 844);
  assert.equal(
    await page.locator(".workspace-main").evaluate((element) => element.inert),
    true,
  );
  await screenshot(page, "cyiper-mobile");
  await page.keyboard.press("Escape");
  assert.equal(
    await page.locator(".workspace-main").evaluate((element) => element.inert),
    false,
  );
  await page.goto(base, { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "Open navigation", exact: true })
    .click();
  await page
    .locator("#public-mobile-nav")
    .getByRole("link", { name: "Meet Cyiper", exact: true })
    .click();
  await screenshot(page, "homepage-mobile");
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
    true,
  );
  check(
    "responsive homepage and navbar, themes, direct native PWA prompt, student dashboard, document viewer, and Cyiper navigation",
  );
  await context.clearCookies();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/admin/login", { waitUntil: "networkidle" });
  await page.getByLabel("Email address", { exact: false }).fill(staff.email);
  await page.getByLabel(/^Password/).fill(staffPassword);
  await page.route("**/api/auth/login", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: "The service is temporarily unavailable. Please try again.",
      }),
    }),
  );
  const loginBounds = await page.locator(".login-form").boundingBox();
  for (let attempt = 0; attempt < 2; attempt++) {
    await page
      .getByRole("button", { name: "Sign in to administration", exact: true })
      .click();
    await page.locator('.multiplayer-toast[data-toast-kind="error"]').waitFor();
    await page.waitForFunction(
      () => !document.querySelector('.login-form button[aria-busy="true"]'),
    );
  }
  assert.equal(await page.locator(".multiplayer-toast").count(), 1);
  assert.equal(await page.locator(".login-form .error-message").count(), 0);
  assert.equal(
    await page.getByLabel("Email address", { exact: false }).inputValue(),
    staff.email,
  );
  assert.equal(
    (await page.locator(".login-form").boundingBox()).height,
    loginBounds.height,
  );
  await screenshot(page, "administrator-error-toast");
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.unroute("**/api/auth/login");
  check(
    "administrator login failures use one dismissible Multiplayer-style toast without shifting the form",
  );
  await page.setViewportSize({ width: 900, height: 900 });
  const authForm = page.locator(".auth-form");
  const authFormBox = await authForm.boundingBox();
  const authHeaderLinks = await authForm
    .locator(":scope > a")
    .evaluateAll((links) =>
      links.map((link) => {
        const { x, width } = link.getBoundingClientRect();
        return { x, width };
      }),
    );
  const authHeadingAlignment = await authForm
    .locator(".login-form > h1, .login-intro")
    .evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).textAlign),
    );
  assert.ok(
    authHeaderLinks.every(
      ({ x, width }) =>
        Math.abs(x - (authFormBox.x + (authFormBox.width - width) / 2)) < 1,
    ),
  );
  assert.deepEqual(authHeadingAlignment, ["center", "center"]);
  await assertAuthLinksUnderlineOnHover(page);
  check("administrator sign-in links underline only on hover");
  check(
    "administrator sign-in branding, return link, heading and subtitle are centered",
  );
  const adminLoginForm = page.locator(".login-form > form");
  const adminFormBox = await adminLoginForm.boundingBox();
  const adminInputBoxes = await adminLoginForm
    .locator(".field .control")
    .evaluateAll((inputs) =>
      inputs.map((input) => {
        const { x, width } = input.getBoundingClientRect();
        return { x, width };
      }),
    );
  const adminSubmitBox = await adminLoginForm
    .locator('button[type="submit"]')
    .boundingBox();
  assert.ok(
    adminInputBoxes.every(
      ({ x, width }) =>
        Math.abs(width - adminFormBox.width * 0.6) < 1 &&
        Math.abs(x - (adminFormBox.x + (adminFormBox.width - width) / 2)) < 1,
    ),
  );
  assert.ok(Math.abs(adminSubmitBox.width - adminFormBox.width * 0.6) < 1);
  assert.ok(
    Math.abs(
      adminSubmitBox.x -
        (adminFormBox.x + (adminFormBox.width - adminSubmitBox.width) / 2),
    ) < 1,
  );
  check(
    "administrator inputs and submit button are centered and 40% narrower at medium width",
  );
  await page.goto(base + "/student/login", { waitUntil: "networkidle" });
  await assertAuthLinksUnderlineOnHover(page);
  check("student sign-in links underline only on hover");
  const studentLogin = page.locator(".login-form-student");
  const studentLoginBox = await studentLogin.boundingBox();
  const studentCopyBoxes = await studentLogin
    .locator(
      ":scope > .login-intro, .login-mode-panel > h2, .login-mode-panel > p:first-of-type",
    )
    .evaluateAll((elements) =>
      elements.map((element) => {
        const { x, width } = element.getBoundingClientRect();
        return { x, width };
      }),
    );
  assert.equal(studentCopyBoxes.length, 3);
  assert.ok(
    studentCopyBoxes.every(
      ({ x, width }) =>
        Math.abs(width - studentLoginBox.width * 0.8) < 1 &&
        Math.abs(
          x - (studentLoginBox.x + (studentLoginBox.width - width) / 2),
        ) < 1,
    ),
  );
  check("student sign-in copy is 20% narrower and centered at medium width");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileStudentLoginBox = await studentLogin.boundingBox();
  const mobileIntroBox = await studentLogin
    .locator(":scope > .login-intro")
    .boundingBox();
  assert.ok(Math.abs(mobileIntroBox.width - mobileStudentLoginBox.width) < 1);
  check("student sign-in copy retains its full mobile width");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/admin/login", { waitUntil: "networkidle" });
  await page.route("**/api/auth/login", async (route) => {
    await sleep(500);
    await route.continue();
  });
  await page.getByLabel("Email address", { exact: false }).fill(staff.email);
  await page.getByLabel(/^Password/).fill(staffPassword);
  await page
    .getByRole("button", { name: "Sign in to administration", exact: true })
    .click();
  const loadingButton = page.locator('button[aria-busy="true"]');
  await loadingButton.locator(".MuiCircularProgress-root").waitFor();
  assert.equal(await loadingButton.locator(".loading-dot").count(), 3);
  await screenshot(page, "administrator-loading-button");
  await page.waitForURL("**/dashboard");
  await page.unroute("**/api/auth/login");
  await page.getByRole("button", { name: "Ask Atlas", exact: true }).click();
  const atlasDialog = page.getByRole("dialog", { name: "Atlas chat" });
  await atlasDialog.waitFor();
  await atlasDialog
    .getByText("Your administration assistant", { exact: true })
    .waitFor();
  const atlasModelBounds = await atlasDialog
    .locator(".atlas-model")
    .boundingBox();
  const promptButtonBounds = await atlasDialog
    .getByRole("button", { name: "Prompts", exact: true })
    .boundingBox();
  assert.ok(atlasModelBounds.x < promptButtonBounds.x);
  await atlasDialog
    .getByRole("button", { name: "Prompts", exact: true })
    .click();
  await atlasDialog
    .getByRole("menuitem", { name: "Show me the drafts I can manage" })
    .waitFor();
  await atlasDialog.getByRole("button", { name: "Close chat" }).click();
  const compactAdminButton = page.locator(".admin-shell .btn:visible").first();
  await compactAdminButton.waitFor();
  assert.equal(
    await compactAdminButton.evaluate(
      (element) => getComputedStyle(element).minHeight,
    ),
    "36px",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await compactAdminButton.evaluate(
      (element) => getComputedStyle(element).minHeight,
    ),
    "40px",
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  check(
    "resource-authorized staff receive Atlas, admin prompts and left-side badge; admin controls retain mobile touch targets",
  );
  await page
    .getByRole("link", { name: "Manage resources", exact: true })
    .click();
  await page.getByRole("link", { name: "Add a resource", exact: true }).click();
  await page
    .getByLabel("Resource title", { exact: false })
    .fill(`UI workflow ${run}`);
  await page
    .getByLabel("Description", { exact: false })
    .fill("A resource created through the real administrator interface.");
  await page
    .getByLabel("Subject", { exact: false })
    .selectOption(subjects[0].id);
  await page
    .getByLabel("Academic level", { exact: false })
    .selectOption("Secondary");
  await page
    .getByLabel("Curriculum or programme", { exact: false })
    .selectOption("CBC");
  await page
    .getByLabel("Written learning content", { exact: false })
    .fill(
      "## A useful note\nThis learning material was added through the real upload form.",
    );
  await page
    .getByLabel("Publication status", { exact: false })
    .selectOption("published");
  await page
    .getByRole("button", { name: "Publish resource", exact: true })
    .click();
  await page.waitForURL("**/dashboard/admin/resources");
  const ui = await db.resource.findFirst({
    where: { title: `UI workflow ${run}` },
  });
  assert.ok(ui);
  records.push(ui.id);
  await screenshot(page, "administrator-resources");
  assert.equal(errors.length, 0, errors.join("\n"));
  check(
    "administrator browser sign-in, content form, publication, and resource management",
  );
  await json(`/api/admin/users/${staff.id}`, {
    cookie: rootCookie,
    method: "PATCH",
    body: { status: "suspended" },
  });
  await status("/api/resources", 401, { cookie: staffCookie });
  check("account suspension revokes existing sessions immediately");
  await page.goto(base + "/contact", { waitUntil: "networkidle" });
  await page
    .getByLabel("Your name", { exact: false })
    .fill(`Contact Tester ${run}`);
  await page
    .getByLabel("Email address", { exact: false })
    .fill(`e2e-contact-${run}@example.test`);
  await page
    .getByLabel("Your message", { exact: false })
    .fill(
      `Integration contact message ${run}, please help me with the resource library.`,
    );
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page
    .getByRole("heading", { name: "Thanks for reaching out.", exact: true })
    .waitFor();
  const contact = await db.contactMessage.findFirst({
    where: { email: `e2e-contact-${run}@example.test` },
  });
  assert.ok(contact);
  contactIds.push(contact.id);
  assert.equal(
    await db.mailJob.count({
      where: {
        contactId: contact.id,
        recipient: contact.email,
        status: "queued",
      },
    }),
    1,
  );
  await status("/api/admin/contact", 401);
  await json(`/api/admin/contact/${contact.id}`, {
    cookie: rootCookie,
    method: "PATCH",
    body: { status: "resolved" },
  });
  await screenshot(page, "contact-confirmation");
  for (const path of ["/about", "/terms", "/privacy"]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + path, { waitUntil: "networkidle" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      `${path} overflows on mobile`,
    );
  }
  check(
    "responsive public pages, working contact form, private administrator inbox, and queued contact receipt",
  );
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const prompt = new Event("beforeinstallprompt", { cancelable: true });
    Object.defineProperties(prompt, {
      prompt: {
        value: async () => {
          window.openLearnInstallPrompted = true;
        },
      },
      userChoice: { value: Promise.resolve({ outcome: "accepted" }) },
    });
    window.dispatchEvent(prompt);
  });
  await page
    .locator("#install")
    .getByRole("button", { name: "Install OpenLearn", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.openLearnInstallPrompted),
    true,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await page
    .locator("#install")
    .getByRole("button", { name: "Install OpenLearn", exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await page
      .getByText("OpenLearn is already installed", { exact: true })
      .count(),
    0,
  );
  await page
    .locator("#install")
    .getByRole("link", { name: "Open app", exact: true })
    .waitFor();
  assert.equal(
    await page
      .locator("#install")
      .getByRole("link", { name: "Open app", exact: true })
      .getAttribute("target"),
    "_blank",
  );
  const alreadyInstalled = await browser.newContext();
  await alreadyInstalled.addInitScript(() =>
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      value: async () => [
        {
          platform: "webapp",
          url: new URL("/manifest.webmanifest", location.origin).href,
          id: new URL("/", location.origin).href,
        },
      ],
    }),
  );
  const installedPage = await alreadyInstalled.newPage();
  await installedPage.goto(base, { waitUntil: "networkidle" });
  await installedPage
    .locator("#install")
    .getByRole("link", { name: "Open app", exact: true })
    .waitFor();
  await installedPage
    .locator("#install")
    .getByRole("button", { name: "Install OpenLearn", exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await installedPage
      .getByText("OpenLearn is already installed", { exact: true })
      .count(),
    0,
  );
  assert.equal(
    await installedPage
      .getByRole("button", { name: "Install OpenLearn", exact: true })
      .count(),
    0,
  );
  await alreadyInstalled.close();
  check(
    "PWA installed-state detection and install-prompt lifecycle using browser capability fixtures",
  );
  const cachedPaths = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(
      names.map(async (name) => (await caches.open(name)).keys()),
    );
    return requests.flat().map((request) => new URL(request.url).pathname);
  });
  assert.ok(cachedPaths.includes("/offline.html"));
  assert.ok(
    cachedPaths.every(
      (path) => !path.startsWith("/api/") && !path.startsWith("/dashboard"),
    ),
  );
  await context.setOffline(true);
  await page.goto(base + "/dashboard/library", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("heading", {
      name: "A little pause in your learning.",
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page.evaluate(() =>
      fetch("/api/resources")
        .then(() => "cached")
        .catch(() => "unavailable"),
    ),
    "unavailable",
  );
  await screenshot(page, "pwa-offline");
  await context.setOffline(false);
  check(
    "PWA offline fallback works without caching authenticated pages, files, or API data",
  );
  await writeFile(
    "test-results/verification.json",
    JSON.stringify(report, null, 2),
  );
  console.log(`Completed ${report.checks.length} end-to-end workflow groups.`);
} catch (error) {
  let detail = `${error.stack}\n${serverErrors}`;
  for (const [key, value] of Object.entries(process.env))
    if (/SECRET|PASSWORD|TOKEN|KEY|URL/.test(key) && value)
      detail = detail.replaceAll(value, "[redacted]");
  await writeFile("test-results/failure.log", detail);
  throw error;
} finally {
  await browser?.close();
  // Only this run’s explicitly recorded fixtures are removed. Seed resources are retained.
  try {
    const resources = await db.resource.findMany({
      where: { OR: [{ id: { in: records } }, { title: `UI workflow ${run}` }] },
      select: { id: true },
    });
    for (const resource of resources) {
      try {
        const root = await db.user.findUnique({
          where: { email: process.env.SEED_ADMIN_EMAIL },
        });
        await call(`/api/resources/${resource.id}`, {
          cookie: `openlearn_session=${await session(root)}`,
          method: "DELETE",
        });
      } catch {}
    }
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: userIds } },
          { entityId: { in: [...records, ...contactIds] } },
        ],
      },
    });
    await db.mailJob.deleteMany({
      where: {
        OR: [
          { userId: { in: userIds } },
          { resourceId: { in: records } },
          { contactId: { in: contactIds } },
        ],
      },
    });
    await db.contactMessage.deleteMany({
      where: {
        OR: [
          { id: { in: contactIds } },
          { email: `e2e-contact-${run}@example.test` },
        ],
      },
    });
    await db.user.deleteMany({
      where: {
        id: { in: userIds },
        email: { contains: `-${run}@example.test` },
      },
    });
    const testInvitations = await db.staffInvitation.findMany({
      where: { email: `e2e-admin-${run}@example.test` },
      select: { id: true },
    });
    if (testInvitations.length) {
      await db.mailJob.deleteMany({
        where: { invitationId: { in: testInvitations.map((item) => item.id) } },
      });
      await db.staffInvitation.deleteMany({
        where: { id: { in: testInvitations.map((item) => item.id) } },
      });
    }
  } catch (error) {
    console.error("Fixture cleanup needs review:", error.code || error.name);
  }
  await db.$disconnect();
  if (server && server.exitCode === null)
    await new Promise((resolve) => {
      server.once("close", resolve);
      server.kill();
    });
}
