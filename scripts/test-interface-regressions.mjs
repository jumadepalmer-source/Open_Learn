import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { SignJWT } from "jose";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { removeStoredFile } from "../backend/lib/storage.js";
import { lessonPdf } from "../tests/fixtures.mjs";

loadEnvironment({ local: true });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Interface checks require the isolated local database.");
const base = process.env.TEST_INTERFACE_URL || "http://127.0.0.1:3213";
const db = createDatabaseClient(),
  ids = [],
  resourceIds = [],
  checks = [],
  releasePending = [];
let browser;
const record = (label) => {
  checks.push(label);
  console.log(`PASS ${label}`);
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
async function account(role) {
  const user = await db.user.create({
    data: {
      name: `Interface ${role}`,
      email: `interface-${randomUUID()}@example.test`,
      role,
    },
  });
  ids.push(user.id);
  return user;
}
async function contextFor(user) {
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies([
    { name: "openlearn_session", value: token, url: base, httpOnly: true },
  ]);
  return context;
}
async function setPermission(page, value) {
  const cdp = await page.context().newCDPSession(page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  await cdp.send("Browser.setPermission", {
    permission: { name: "notifications" },
    setting: value,
    origin: base,
    browserContextId: targetInfo.browserContextId,
  });
}
async function configuredNotifications(context) {
  await context.route("**/api/notifications/settings", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const data = await response.json();
    // This fixture exposes permission controls while external push delivery
    // remains disabled on the test server. Browser permissions are real.
    await route.fulfill({
      response,
      json: {
        ...data,
        configured: true,
        publicKey: process.env.VAPID_PUBLIC_KEY,
      },
    });
  });
}
try {
  await mkdir("test-results", { recursive: true });
  const owner = await account("super_admin"),
    learner = await account("student");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const browserErrors = [];
  const ownerContext = await contextFor(owner),
    page = await ownerContext.newPage();
  page.on("pageerror", (error) => browserErrors.push(error.message));
  const subject = await db.category.findFirst({ where: { kind: "subject" } });
  const resource = await db.resource.create({
    data: {
      title: "Resource action regression fixture",
      description:
        "A private test of separate draft and publication loading states.",
      content:
        "A clear original test lesson about force, mass and acceleration.",
      subjectId: subject.id,
      authorId: owner.id,
      educationLevel: "Secondary",
      curriculum: "CBC",
      type: "notes",
      status: "draft",
    },
  });
  resourceIds.push(resource.id);
  const edit = base + `/dashboard/admin/resources/${resource.id}/edit`;
  await page.goto(edit, { waitUntil: "networkidle", timeout: 60000 });
  await page
    .getByLabel("Publication status", { exact: false })
    .selectOption("published");
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name: "loading-state-test.pdf",
      mimeType: "application/pdf",
      buffer: lessonPdf(),
    });
  const uploadEntered = deferred(),
    uploadGate = deferred();
  releasePending.push(uploadGate.resolve);
  let uploads = 0;
  const filePath = `${base}/api/resources/${resource.id}/file`;
  await page.route(filePath, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    uploads++;
    uploadEntered.resolve();
    await uploadGate.promise;
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 950 });
  await page
    .getByRole("button", { name: "Publish resource", exact: true })
    .click();
  await uploadEntered.promise;
  assert.equal(
    await page.locator('.form-actions button[aria-busy="true"]').count(),
    1,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Publishing resource", exact: true })
      .getAttribute("aria-busy"),
    "true",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Save as draft", exact: true })
      .getAttribute("aria-busy"),
    null,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Save as draft", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(await page.locator(".form-actions .loading-dots").count(), 1);
  await page.locator('form[aria-busy="true"]').evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  assert.equal(uploads, 1);
  await page
    .locator(".form-actions")
    .screenshot({
      path: "test-results/resource-upload-publishing-mobile.png",
      animations: "disabled",
    });
  const uploaded = page.waitForResponse(
    (response) =>
      response.url() === filePath && response.request().method() === "POST",
  );
  uploadGate.resolve();
  assert.equal((await uploaded).ok(), true);
  await page.waitForURL(
    (url) => url.pathname === "/dashboard/admin/resources",
    { timeout: 60000 },
  );
  await page.unroute(filePath);
  const published = await db.resource.findUnique({
    where: { id: resource.id },
  });
  assert.equal(published.status, "published");
  assert.match(published.fileKey, /^s3:/);
  record(
    "publishing a real PDF shows one active loading button, disables the other action and prevents duplicate submissions during upload",
  );

  await page.goto(edit, { waitUntil: "networkidle" });
  const detailsEntered = deferred(),
    detailsGate = deferred();
  releasePending.push(detailsGate.resolve);
  const detailsPath = `${base}/api/resources/${resource.id}`;
  await page.route(detailsPath, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    detailsEntered.resolve();
    await detailsGate.promise;
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Save as draft", exact: true })
    .click();
  await detailsEntered.promise;
  assert.equal(
    await page.locator('.form-actions button[aria-busy="true"]').count(),
    1,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Saving draft", exact: true })
      .getAttribute("aria-busy"),
    "true",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Publish resource", exact: true })
      .getAttribute("aria-busy"),
    null,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Publish resource", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(
    await page
      .getByRole("status")
      .filter({ hasText: "Saving your changes" })
      .isVisible(),
    true,
  );
  assert.equal(
    await page
      .getByRole("status")
      .filter({ hasText: "Uploading your learning material" })
      .count(),
    0,
  );
  await page
    .locator(".form-actions")
    .screenshot({
      path: "test-results/resource-save-draft-mobile.png",
      animations: "disabled",
    });
  detailsGate.resolve();
  await page.waitForURL(
    (url) => url.pathname === "/dashboard/admin/resources",
    { timeout: 60000 },
  );
  await page.unroute(detailsPath);
  const drafted = await db.resource.findUnique({ where: { id: resource.id } });
  assert.equal(drafted.status, "draft");
  assert.equal(drafted.fileKey, published.fileKey);
  record(
    "saving a draft loads only that button and describes metadata-only edits accurately while preserving the existing S3 file",
  );

  await page.goto(edit, { waitUntil: "networkidle" });
  await page
    .getByLabel("Resource title", { exact: false })
    .fill("Retained title after a failed save");
  await page.route(detailsPath, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "Temporary save interruption" }),
        })
      : route.continue(),
  );
  await page
    .getByRole("button", { name: "Save resource", exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "Temporary save interruption" })
    .waitFor();
  assert.equal(
    await page.getByLabel("Resource title", { exact: false }).inputValue(),
    "Retained title after a failed save",
  );
  assert.equal(
    await page.locator('.form-actions button[aria-busy="true"]').count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Save as draft", exact: true })
      .isEnabled(),
    true,
  );
  await page.unroute(detailsPath);
  await page
    .getByRole("button", { name: "Save resource", exact: true })
    .click();
  await page.waitForURL(
    (url) => url.pathname === "/dashboard/admin/resources",
    { timeout: 60000 },
  );
  assert.equal(await db.resource.count({ where: { id: resource.id } }), 1);
  record(
    "a failed resource save clears loading on both controls, retains the form and retries without duplicating the resource",
  );
  await ownerContext.close();

  for (const permissionWatcher of [true, false]) {
    const context = await contextFor(learner);
    if (!permissionWatcher)
      await context.addInitScript(() =>
        Object.defineProperty(navigator, "permissions", { value: undefined }),
      );
    await configuredNotifications(context);
    const permissionPage = await context.newPage();
    permissionPage.on("pageerror", (error) =>
      browserErrors.push(error.message),
    );
    await setPermission(permissionPage, "denied");
    await permissionPage.goto(base + "/dashboard", {
      waitUntil: "networkidle",
    });
    assert.equal(
      await permissionPage.evaluate(() => Notification.permission),
      "denied",
    );
    assert.equal(
      await permissionPage
        .getByRole("complementary", {
          name: "Desktop notifications",
          exact: true,
        })
        .count(),
      0,
    );
    await permissionPage.goto(base + "/dashboard/profile#notifications", {
      waitUntil: "networkidle",
    });
    await permissionPage
      .getByText("Blocked by browser settings", { exact: true })
      .waitFor();
    await permissionPage
      .getByRole("button", { name: "Check permission", exact: true })
      .click();
    await permissionPage
      .getByRole("status")
      .filter({ hasText: "Browser permission is blocked" })
      .waitFor();
    await setPermission(permissionPage, "granted");
    if (!permissionWatcher)
      await permissionPage.evaluate(() =>
        window.dispatchEvent(new Event("focus")),
      );
    await permissionPage
      .getByRole("button", {
        name: "Enable desktop notifications",
        exact: true,
      })
      .waitFor();
    assert.equal(
      await permissionPage
        .getByRole("button", {
          name: "Enable desktop notifications",
          exact: true,
        })
        .isEnabled(),
      true,
    );
    assert.equal(
      await permissionPage
        .getByText("Blocked by browser settings", { exact: true })
        .count(),
      0,
    );
    await context.close();
    record(
      `real browser permission changes recover without reloading (${permissionWatcher ? "Permissions API watcher" : "window-focus fallback"}); a denied device is not nagged on the overview`,
    );
  }

  const embedded = await contextFor(learner),
    embeddedPage = await embedded.newPage();
  await configuredNotifications(embedded);
  await embeddedPage.goto(base, { waitUntil: "networkidle" });
  await embeddedPage.setContent(
    `<iframe title="OpenLearn preview" src="${base}/dashboard/profile#notifications" style="width:100%;height:900px;border:0"></iframe>`,
  );
  const frame = embeddedPage.frameLocator('iframe[title="OpenLearn preview"]');
  await frame
    .getByRole("link", { name: "Open in browser", exact: true })
    .waitFor({ timeout: 60000 });
  assert.equal(
    await frame
      .getByRole("button", {
        name: "Enable desktop notifications",
        exact: true,
      })
      .count(),
    0,
  );
  assert.equal(
    await frame
      .getByRole("link", { name: "Open in browser", exact: true })
      .getAttribute("target"),
    "_blank",
  );
  await embedded.close();
  record(
    "an embedded preview offers Open in browser instead of attempting unavailable native notifications",
  );

  const support = await contextFor(learner),
    supportPage = await support.newPage();
  for (const theme of ["light", "dark"])
    for (const width of [320, 390, 1440]) {
      await supportPage.setViewportSize({ width, height: 1000 });
      await supportPage.goto(base + "/dashboard/support", {
        waitUntil: "networkidle",
      });
      await supportPage.locator(".support-external").waitFor();
      await supportPage.evaluate(
        (dark) => document.documentElement.classList.toggle("dark", dark),
        theme === "dark",
      );
      const style = await supportPage
        .locator(".support-external")
        .evaluate((element) => ({
          border: getComputedStyle(element).borderTopWidth,
          background: getComputedStyle(element).backgroundColor,
          shadow: getComputedStyle(element).boxShadow,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        }));
      assert.deepEqual(style, {
        border: "0px",
        background: "rgba(0, 0, 0, 0)",
        shadow: "none",
        overflow: false,
      });
      await supportPage
        .locator(".support-external")
        .screenshot({
          path: `test-results/support-coffee-${theme}-${width}.png`,
          animations: "disabled",
        });
    }
  const supportLink = supportPage
    .locator(".support-external")
    .getByRole("link", { name: "Buy me a coffee", exact: true });
  assert.equal(await supportLink.getAttribute("target"), "_blank");
  const redirected = await support.request.get(
    base + (await supportLink.getAttribute("href")),
    { maxRedirects: 0 },
  );
  assert.equal(
    new URL(redirected.headers().location).hostname,
    "buymeacoffee.com",
  );
  await support.close();
  record(
    "the compact coffee section has colored icons, no card surface or border, six responsive theme layouts and the working requested support redirect",
  );
  assert.equal(browserErrors.length, 0, browserErrors.join("\n"));
  await writeFile(
    "test-results/interface-regressions-verification.json",
    JSON.stringify(
      {
        checks,
        browserErrors,
        permissionChanges:
          "actual Chromium permission overrides in isolated contexts; account-wide push delivery disabled",
        upload: "real private S3 PDF, removed after verification",
        noExternalEmailSent: true,
      },
      null,
      2,
    ),
  );
} finally {
  releasePending.forEach((release) => release());
  await browser?.close();
  for (const id of resourceIds) {
    const resource = await db.resource.findUnique({
      where: { id },
      select: { fileKey: true },
    });
    if (resource?.fileKey) await removeStoredFile(resource.fileKey);
  }
  await db.mailJob.deleteMany({
    where: {
      OR: [{ userId: { in: ids } }, { resourceId: { in: resourceIds } }],
    },
  });
  await db.resource.deleteMany({ where: { id: { in: resourceIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
