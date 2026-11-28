import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { SignJWT } from "jose";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";

loadEnvironment({ local: true });
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const base = process.env.TEST_NOTIFICATION_NAV_URL || "http://127.0.0.1:3214";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const db = createDatabaseClient(),
  checks = [],
  errors = [];
let browser, user;
const pass = (text) => {
  checks.push(text);
  console.log("PASS " + text);
};
const sign = (actor) =>
  new SignJWT({ version: actor.sessionVersion })
    .setSubject(actor.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
try {
  await mkdir("test-results", { recursive: true });
  user = await db.user.create({
    data: {
      name: "Navigation Learner",
      email: `notification-nav-${randomUUID()}@example.test`,
      role: "student",
      notificationPreference: { create: { enabled: false, cyiper: true } },
    },
  });
  const token = await sign(user);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  context.setDefaultTimeout(30000);
  await context.addCookies([
    { name: "openlearn_session", value: token, url: base, httpOnly: true },
  ]);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/dashboard?assistant=open", {
    waitUntil: "networkidle",
  });
  await page
    .getByLabel("Message Cyiper")
    .fill(
      "Hello. Find two university mathematics resources for me, with their document links.",
    );
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page
    .getByRole("button", { name: "Copy answer", exact: true })
    .waitFor({ timeout: 90000 });
  const target = await page
    .locator("article[data-response-id]")
    .getAttribute("data-response-id");
  const originalAnswer = await page.locator(".cyiper-answer-body").innerText();
  const alert = await db.notification.findFirst({
    where: { userId: user.id, category: "cyiper" },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(
    alert &&
      /^\/dashboard\?assistant=open&reply=[a-f0-9]{64}$/.test(alert.href),
  );
  const reference = new URL(alert.href, base).searchParams.get("reply");
  assert.ok(!alert.href.includes(target));
  await page.getByLabel("Message Cyiper").fill("Keep this unsent draft.");
  await page.getByRole("button", { name: "Close chat", exact: true }).click();
  await page.locator('.app-nav a[href^="/dashboard/library"]').click();
  await page.locator(".resource-grid .resource-card").first().waitFor();
  await page.locator('.app-nav a[href="/dashboard"]').click();
  await page
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  await page.locator('.app-nav a[href^="/dashboard/library"]').click();
  await page.locator(".resource-grid .resource-card").first().waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    window.__navigationSentinel = "keep-this-document";
  });
  const worker = context.serviceWorkers()[0];
  assert.ok(worker);
  let documents = 0,
    chatRequests = 0,
    resolverRequests = 0,
    dataRequests = 0;
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      documents++;
    if (path === "/api/chat") chatRequests++;
    if (path.startsWith("/api/assistant/responses/")) resolverRequests++;
    if (["/api/dashboard", "/api/resources"].includes(path)) dataRequests++;
  });
  async function openFromWorker(href) {
    const currentUrl = page.url();
    return worker.evaluate(
      async ({ destination, currentUrl }) => {
        const client = (
          await self.clients.matchAll({
            type: "window",
            includeUncontrolled: true,
          })
        ).find((item) => new URL(item.url).origin === new URL(currentUrl).origin);
        if (!client) return false;
        return new Promise((resolve) => {
          const channel = new MessageChannel(),
            requestId = crypto.randomUUID();
          const timer = setTimeout(() => {
            channel.port1.close();
            resolve(false);
          }, 4000);
          channel.port1.onmessage = (event) => {
            if (
              event.data?.type === "OPENLEARN_NOTIFICATION_HANDLED" &&
              event.data.requestId === requestId
            ) {
              clearTimeout(timer);
              channel.port1.close();
              resolve(true);
            }
          };
          client.postMessage(
            {
              type: "OPENLEARN_NOTIFICATION_OPEN",
              href: destination,
              requestId,
            },
            [channel.port2],
          );
        });
      },
      { destination: new URL(href, base).href, currentUrl },
    );
  }
  assert.ok(await openFromWorker(alert.href));
  await page.locator(`[data-response-id="${target}"]`).waitFor();
  await page.waitForFunction(
    (id) => document.activeElement?.dataset.responseId === id,
    target,
  );
  assert.equal(
    await page.locator(".cyiper-answer-body").innerText(),
    originalAnswer,
  );
  assert.equal(
    await page.getByLabel("Message Cyiper").inputValue(),
    "Keep this unsent draft.",
  );
  assert.equal(
    await page.evaluate(() => window.__navigationSentinel),
    "keep-this-document",
  );
  assert.deepEqual(
    { documents, chatRequests, resolverRequests, dataRequests },
    { documents: 0, chatRequests: 0, resolverRequests: 0, dataRequests: 0 },
  );
  pass(
    "actual service-worker messages open and focus the exact existing reply, preserving the draft and cached tabs with zero reloads or duplicate requests",
  );
  await page
    .getByRole("button", { name: "New Cyiper chat", exact: true })
    .click();
  await page.locator("article[data-response-id]").waitFor({ state: "hidden" });
  assert.ok(await openFromWorker(alert.href));
  await page.locator(`[data-response-id="${target}"]`).waitFor();
  await page.waitForFunction(
    (id) => document.activeElement?.dataset.responseId === id,
    target,
  );
  assert.equal(resolverRequests, 1);
  assert.equal(chatRequests, 0);
  assert.equal(documents, 0);
  pass(
    "an alert for another temporary conversation retrieves only that response once without regenerating it or reloading the page",
  );
  const otherSession = await context.request.get(
    base + `/api/assistant/responses/${reference}`,
    { headers: { Cookie: `openlearn_session=${await sign(user)}` } },
  );
  assert.equal(otherSession.status(), 404);
  pass(
    "the same account in a different login session cannot open a private reply notification",
  );
  const cold = await context.newPage();
  cold.on("pageerror", (error) => errors.push(error.message));
  await cold.goto(base + alert.href, { waitUntil: "networkidle" });
  await cold.locator(`[data-response-id="${target}"]`).waitFor();
  assert.equal(
    await cold.locator(".cyiper-answer-body").innerText(),
    originalAnswer,
  );
  await cold.close();
  pass(
    "opening a new app window can restore the same authorized reply through the notification URL",
  );
  await page.screenshot({
    path: "test-results/notification-direct-response.png",
    animations: "disabled",
  });
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/notification-navigation-verification.json",
    JSON.stringify(
      {
        checks,
        browserErrors: errors,
        realGemini: true,
        actualServiceWorkerMessages: true,
        osNotificationClickVisuallyTested: false,
        existingWindowDocumentReloads: documents,
        regeneratedAnswers: chatRequests,
        externalEmailsSent: false,
      },
      null,
      2,
    ),
  );
  await context.close();
} finally {
  await browser?.close();
  if (user) await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
}
