import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { resolve, relative } from "node:path";

loadEnvironment({ local: true });
assert.ok(
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const db = createDatabaseClient(),
  base = process.env.TEST_NATIVE_URL || "http://127.0.0.1:3210";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const report = {
  browser: "installed Chrome, separate persistent profile",
  simulatedPushEvents: false,
  registered: false,
  foregroundReceipt: false,
  closedPageReceipt: false,
  nativeNotifications: 0,
  osBannerVisuallyVerified: false,
};
let context, user, auth;
async function call(path, body) {
  const result = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: `openlearn_session=${auth}`,
      ...(body ? { "Content-Type": "application/json", Origin: base } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await result.json();
  assert.ok(result.ok, `${path}: ${result.status} ${data.error || ""}`);
  return data;
}
async function receipt(id) {
  for (let i = 0; i < 30; i++) {
    const state = await call(`/api/notifications/${id}/delivery`);
    if (state.received) return true;
    if (state.failed || state.cancelled) {
      report.deliveryState = state;
      return false;
    }
    if (i % 5 === 0)
      console.log(JSON.stringify({ phase: "delivery", ...state }));
    await delay(2000);
  }
  return false;
}
try {
  await mkdir("test-results", { recursive: true });
  user = await db.user.create({
    data: {
      name: "Native Push Test",
      email: `push-${randomUUID()}@example.test`,
      role: "student",
    },
  });
  auth = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  const profile =
    process.env.NATIVE_TEST_PROFILE || "test-results/native-push-profile";
  assert.ok(
    relative(resolve("test-results"), resolve(profile)).startsWith(
      "native-push-profile",
    ),
    "Use an isolated test profile, never a personal browser profile.",
  );
  context = await chromium.launchPersistentContext(profile, {
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" }),
    headless: process.env.NATIVE_HEADLESS === "true",
    ignoreDefaultArgs: [
      "--disable-background-networking",
      "--disable-component-extensions-with-background-pages",
      "--disable-component-update",
      "--disable-sync",
      "--disable-extensions",
      "--metrics-recording-only",
      "--no-service-autorun",
    ],
    permissions: ["notifications"],
    viewport: { width: 1180, height: 860 },
  });
  await context.addInitScript(() => {
    window.__pushCheckStages = [];
    for (const [type, method] of [
      [PushManager, "subscribe"],
      [PushManager, "getSubscription"],
      [ServiceWorkerContainer, "register"],
      [ServiceWorkerRegistration, "update"],
    ]) {
      const original = type.prototype[method];
      type.prototype[method] = function (...args) {
        window.__pushCheckStages.push(`${method}:start`);
        return original.apply(this, args).then(
          (value) => {
            window.__pushCheckStages.push(`${method}:done`);
            return value;
          },
          (error) => {
            window.__pushCheckStages.push(`${method}:${error.name}`);
            throw error;
          },
        );
      };
    }
  });
  await context.addCookies([
    { name: "openlearn_session", value: auth, url: base },
  ]);
  const page = context.pages()[0] || (await context.newPage());
  await page.goto(base + "/dashboard");
  await page
    .getByRole("complementary", { name: "Desktop notifications", exact: true })
    .waitFor();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `Notification prompt overflows at ${width}px.`,
    );
  }
  await page.screenshot({
    path: "test-results/native-push-opt-in.png",
    fullPage: false,
  });
  await page
    .getByRole("button", { name: "Enable desktop notifications", exact: true })
    .waitFor();
  assert.equal(
    await db.deviceSubscription.count({ where: { userId: user.id } }),
    0,
    "Opening the dashboard must not automatically subscribe the device.",
  );
  console.log("Requesting a real browser push subscription.");
  const registration = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/notifications/subscriptions") &&
      response.request().method() === "POST" &&
      response.status() === 201,
    { timeout: 100000 },
  );
  // Keep the rejection handled while the test exercises the visible retry.
  registration.catch(() => {});
  await page
    .getByRole("button", { name: "Enable desktop notifications", exact: true })
    .click();
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const registered = await Promise.race([
        registration.then(() => true),
        delay(30000).then(() => false),
      ]);
      if (registered) break;
      const retry = page.getByRole("button", {
        name: "Enable desktop notifications",
        exact: true,
      });
      if (await retry.isEnabled()) {
        console.log(
          "Retrying the real browser connection after its recoverable timeout.",
        );
        await retry.click();
      }
    }
    await registration;
  } catch {
    report.browserState = await page.evaluate(() => ({
      permission: Notification.permission,
      secure: isSecureContext,
      supported: "PushManager" in window,
      controller: !!navigator.serviceWorker.controller,
      stages: window.__pushCheckStages,
    }));
    report.notice = (
      await page.locator('[role="alert"],.toast').allTextContents()
    )
      .join(" ")
      .slice(0, 500);
    report.failure =
      "The browser did not complete push registration within the test window.";
    console.log(
      JSON.stringify({
        registered: false,
        ...report.browserState,
        notice: report.notice,
      }),
    );
    const internals = await context.newPage();
    await internals.goto("chrome://gcm-internals/");
    await internals.waitForTimeout(1000);
    await internals.locator("#refresh").click();
    await internals.waitForTimeout(500);
    report.browserPushConnection = await internals.evaluate(() =>
      Object.fromEntries(
        [
          "gcm-enabled",
          "gcm-client-state",
          "connection-client-created",
          "connection-state",
        ].map((id) => [
          id,
          document.getElementById(id)?.textContent?.slice(0, 80),
        ]),
      ),
    );
    console.log(JSON.stringify(report.browserPushConnection));
    await internals.close();
    await page.screenshot({
      path: "test-results/native-push-registration.png",
      fullPage: false,
    });
    process.exitCode = 2;
    throw new Error(report.failure);
  }
  await page
    .getByRole("complementary", { name: "Desktop notifications", exact: true })
    .waitFor({ state: "hidden" });
  await page.goto(base + "/dashboard/profile#notifications");
  const devices = await call("/api/notifications/settings");
  report.registered = devices.devices.length === 1;
  assert.ok(report.registered);
  const endpointHash = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const subscription = await reg.pushManager.getSubscription();
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(subscription.endpoint),
    );
    return [...new Uint8Array(hash)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  });
  const queued = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/notifications/test") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Send test notification", exact: true })
    .click();
  report.foregroundReceipt = await receipt(
    (await (await queued).json()).notificationId,
  );
  assert.ok(
    report.foregroundReceipt,
    "The browser service worker did not acknowledge the real push.",
  );
  report.nativeNotifications = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.getNotifications()).length;
  });
  assert.ok(report.nativeNotifications > 0);
  // Close every app page, while leaving Chrome running on a blank page.
  const blank = await context.newPage();
  await blank.goto("about:blank");
  for (const other of context.pages()) if (other !== blank) await other.close();
  assert.ok(context.pages().every((p) => !p.url().startsWith(base)));
  console.log(
    "All OpenLearn tabs are closed. Sending a second real backend push.",
  );
  const second = await call("/api/notifications/test", { endpointHash });
  report.closedPageReceipt = await receipt(second.notificationId);
  assert.ok(
    report.closedPageReceipt,
    "No receipt arrived while all app pages were closed.",
  );
  console.log(JSON.stringify(report));
} catch (error) {
  report.failure ||= error.message;
  console.log(`Native push verification: ${report.failure}`);
  process.exitCode = 2;
} finally {
  if (context) {
    for (const worker of context.serviceWorkers())
      await worker
        .evaluate(async () => {
          const reg = self.registration;
          for (const note of await reg.getNotifications()) note.close();
          const sub = await reg.pushManager.getSubscription();
          if (sub) await sub.unsubscribe();
        })
        .catch(() => {});
    await context.close();
  }
  if (user) await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
  await writeFile(
    "test-results/native-push-verification.json",
    JSON.stringify(report, null, 2),
  );
}
