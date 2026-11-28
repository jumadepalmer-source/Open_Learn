import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
loadEnvironment({ local: true });
assert.ok(
  ["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
  "Use the isolated local database.",
);
const base = process.env.TEST_CACHE_URL || "http://127.0.0.1:3213";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const db = createDatabaseClient(),
  users = [],
  resourceIds = [],
  checks = [],
  gates = [],
  browserErrors = [];
let browser;
const pass = (text) => {
  checks.push(text);
  console.log(`PASS ${text}`);
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  gates.push(resolve);
  return { promise, resolve };
};
async function actor(role, extra = {}) {
  const user = await db.user.create({
    data: {
      name: `Cache ${role}`,
      email: `cache-${randomUUID()}@example.test`,
      role,
      ...extra,
    },
  });
  users.push(user.id);
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return { ...user, token };
}
async function call(path, user, { method = "GET", body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Cookie: `openlearn_session=${user.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  return { response, data };
}
async function context(user) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  ctx.setDefaultTimeout(30000);
  ctx.setDefaultNavigationTimeout(60000);
  await ctx.addCookies([
    { name: "openlearn_session", value: user.token, url: base, httpOnly: true },
  ]);
  await ctx.addInitScript(() => {
    const realNow = Date.now;
    window.__cacheClockOffset = 0;
    Date.now = () => realNow() + window.__cacheClockOffset;
  });
  return ctx;
}
function watch(page) {
  const counts = new Map();
  page.on("pageerror", (error) => {
    browserErrors.push(error.message);
    console.log("BROWSER ERROR", error.message);
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname.startsWith("/api/"))
      counts.set(
        url.pathname + url.search,
        (counts.get(url.pathname + url.search) || 0) + 1,
      );
  });
  return (path) =>
    path.includes("?")
      ? counts.get(path) || 0
      : [...counts]
          .filter(([url]) => url.split("?")[0] === path)
          .reduce((sum, [, count]) => sum + count, 0);
}
async function nav(page, href) {
  await page.locator(`.app-nav a[href="${href}"]`).click();
  await page.waitForURL((url) => url.pathname === href);
}
async function signOut(page, expected) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Sign out of OpenLearn?" });
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  const entered = deferred(),
    release = deferred();
  let requests = 0;
  await page.route("**/api/auth/logout", async (route) => {
    requests++;
    entered.resolve();
    await release.promise;
    await route.continue();
  });
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await entered.promise;
  assert.equal(await dialog.locator('button[aria-busy="true"]').count(), 1);
  assert.equal(
    await dialog
      .getByRole("button", { name: "Cancel", exact: true })
      .isDisabled(),
    true,
  );
  assert.equal(requests, 1);
  release.resolve();
  await page.waitForURL((url) => url.pathname === expected, { timeout: 60000 });
  assert.equal(
    (await page.context().cookies()).some(
      (cookie) => cookie.name === "openlearn_session",
    ),
    false,
  );
}
try {
  const cleanupOnInterrupt = async () => {
    gates.forEach((resolve) => resolve());
    await browser?.close();
  };
  process.once("SIGINT", cleanupOnInterrupt);
  await mkdir("test-results", { recursive: true });
  const student = await actor("student"),
    owner = await actor("super_admin");
  const sample = await db.resource.findFirst({
    where: { status: "published" },
    include: { subject: true },
  });
  assert.ok(sample);
  for (const user of [student, owner]) {
    const first = await call("/api/categories", user),
      second = await call("/api/categories", user);
    assert.equal(first.response.status, 200);
    assert.equal(second.response.status, 200);
    assert.equal(second.response.headers.get("x-openlearn-cache"), "memory");
    assert.match(
      second.response.headers.get("cache-control"),
      /private, no-store/,
    );
  }
  pass(
    "authenticated API metadata is reused on the server while HTTP/shared browser caching stays disabled",
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const studentContext = await context(student),
    studentPage = await studentContext.newPage(),
    studentCounts = watch(studentPage);
  await studentPage.goto(base + "/dashboard", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await studentPage
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  const dashboardReads = studentCounts("/api/dashboard");
  await nav(studentPage, "/dashboard/library");
  await studentPage.locator(".resource-grid").waitFor();
  const listReads = studentCounts("/api/resources"),
    categoryReads = studentCounts("/api/categories"),
    facetReads = studentCounts("/api/resources/facets");
  await nav(studentPage, "/dashboard/feedback");
  await studentPage
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Your voice" })
    .waitFor();
  await nav(studentPage, "/dashboard");
  await studentPage
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  assert.equal(studentCounts("/api/dashboard"), dashboardReads);
  assert.equal(
    await studentPage
      .getByText("Loading learning resources", { exact: true })
      .count(),
    0,
  );
  await nav(studentPage, "/dashboard/library");
  await studentPage.locator(".resource-grid").waitFor();
  assert.equal(studentCounts("/api/resources"), listReads);
  assert.equal(studentCounts("/api/categories"), categoryReads);
  assert.equal(studentCounts("/api/resources/facets"), facetReads);
  pass(
    "student navigation reuses overview, library, category and filter data without repeat requests or loading skeletons",
  );
  const entered = deferred(),
    release = deferred();
  await studentPage.route("**/api/dashboard", async (route) => {
    entered.resolve();
    await release.promise;
    await route.continue();
  });
  await studentPage.evaluate(() => {
    window.__cacheClockOffset = 65000;
  });
  await nav(studentPage, "/dashboard");
  await entered.promise;
  await studentPage
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  assert.equal(
    await studentPage
      .getByText("Loading learning resources", { exact: true })
      .count(),
    0,
  );
  const refreshedDashboard = studentPage.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/dashboard",
  );
  release.resolve();
  await refreshedDashboard;
  await studentPage.unroute("**/api/dashboard");
  pass(
    "expired tab data refreshes in the background while the existing dashboard stays visible",
  );
  const ownerContext = await context(owner),
    page = await ownerContext.newPage(),
    counts = watch(page);
  await page.goto(base + "/dashboard", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await page
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  const adminReads = counts("/api/admin/overview"),
    ownerOverview = counts("/api/dashboard");
  await nav(page, "/dashboard/admin/resources");
  await page.locator(".data-table").waitFor();
  await nav(page, "/dashboard/feedback");
  await page.getByRole("heading", { name: "The feedback inbox" }).waitFor();
  await nav(page, "/dashboard");
  await page
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  assert.equal(counts("/api/admin/overview"), adminReads);
  assert.equal(counts("/api/dashboard"), ownerOverview);
  pass(
    "administrator navigation also retains operational reports and metadata instead of refetching on every tab visit",
  );
  await nav(page, "/dashboard/admin/resources");
  await page.getByRole("link", { name: "Add a resource", exact: true }).click();
  const title = `Cached draft ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Resource title", { exact: false }).fill(title);
  await page
    .getByLabel("Description", { exact: false })
    .fill(
      "An unsaved educational draft retained while switching dashboard tabs.",
    );
  await page
    .getByLabel("Subject", { exact: false })
    .selectOption(sample.subjectId);
  await page
    .getByLabel("Academic level", { exact: false })
    .selectOption(sample.educationLevel);
  await page
    .getByLabel("Curriculum", { exact: false })
    .selectOption(sample.curriculum);
  await page
    .getByLabel("Written learning content", { exact: false })
    .fill(
      "An original test lesson saved only after the administrator confirms.",
    );
  await nav(page, "/dashboard/feedback");
  await nav(page, "/dashboard/admin/resources");
  await page.getByRole("link", { name: "Add a resource", exact: true }).click();
  assert.equal(
    await page.getByLabel("Resource title", { exact: false }).inputValue(),
    title,
  );
  assert.equal(
    await page.getByLabel("Subject", { exact: false }).inputValue(),
    sample.subjectId,
  );
  pass(
    "unfinished resource forms are restored from session memory when staff return to the editor",
  );
  const listEntered = deferred(),
    listRelease = deferred();
  const resourceMatch = (url) => url.pathname === "/api/resources";
  await page.route(resourceMatch, async (route) => {
    if (route.request().method() === "GET") {
      listEntered.resolve();
      await listRelease.promise;
      return route.continue();
    }
    const result = await route.fetch();
    const data = await result.json();
    if (data.resource) resourceIds.push(data.resource.id);
    await route.fulfill({ response: result });
  });
  await page
    .getByRole("button", { name: "Save as draft", exact: true })
    .click();
  await page.waitForURL(
    (url) => url.pathname === "/dashboard/admin/resources",
    { timeout: 60000 },
  );
  await listEntered.promise;
  await page.getByRole("link", { name: title, exact: true }).waitFor();
  assert.equal(
    await page.getByText("Loading learning resources", { exact: true }).count(),
    0,
  );
  assert.equal(resourceIds.length, 1);
  assert.ok(await db.resource.findUnique({ where: { id: resourceIds[0] } }));
  const refreshedList = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/resources" &&
      response.request().method() === "GET",
  );
  listRelease.resolve();
  await refreshedList;
  await page.unroute(resourceMatch);
  pass(
    "a confirmed database save appears immediately in the cached list while its background refresh is still pending",
  );
  await page.getByRole("link", { name: "Add a resource", exact: true }).click();
  assert.equal(
    await page.getByLabel("Resource title", { exact: false }).inputValue(),
    "",
  );
  await nav(page, "/dashboard/admin/resources");
  const observer = await ownerContext.newPage();
  watch(observer);
  await observer.goto(base + "/dashboard/admin/resources", {
    waitUntil: "networkidle",
  });
  await observer.getByRole("link", { name: title, exact: true }).waitFor();
  const observerCounts = { catalog: 0 };
  observer.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/resources/catalog")
      observerCounts.catalog++;
  });
  const search = observer.locator(".header-search").getByRole("combobox");
  await search.fill(title);
  await observer.locator(".header-search [role=listbox]").waitFor();
  await search.press("Escape");
  await page.getByRole("link", { name: `Edit ${title}`, exact: true }).click();
  const changedTitle = title + " updated";
  await page.getByLabel("Resource title", { exact: false }).fill(changedTitle);
  await page
    .getByRole("button", { name: "Save as draft", exact: true })
    .click();
  await page.waitForURL((url) => url.pathname === "/dashboard/admin/resources");
  await observer
    .getByRole("link", { name: changedTitle, exact: true })
    .waitFor({ timeout: 30000 });
  await search.fill(changedTitle);
  await search.focus();
  await observer
    .locator(".header-search [role=listbox]")
    .getByText(changedTitle, { exact: true })
    .waitFor();
  assert.equal(observerCounts.catalog, 2);
  await observer.close();
  pass(
    "confirmed edits invalidate resource lists and local search suggestions in another signed-in tab",
  );
  const published = await call("/api/resources", student);
  assert.ok(
    published.data.resources.every((row) => !resourceIds.includes(row.id)),
  );
  const privateRead = await call(`/api/resources/${resourceIds[0]}`, student);
  assert.equal(privateRead.response.status, 404);
  await db.user.update({
    where: { id: student.id },
    data: { sessionVersion: { increment: 1 } },
  });
  const revoked = await call("/api/categories", student);
  assert.equal(revoked.response.status, 401);
  assert.equal(revoked.response.headers.get("x-openlearn-cache"), null);
  pass(
    "cached responses preserve student/staff visibility and freshly reject revoked authentication",
  );
  // Restore only this isolated fixture's epoch so its existing browser can exercise logout.
  await db.user.update({
    where: { id: student.id },
    data: { sessionVersion: student.sessionVersion },
  });
  await page
    .getByRole("button", { name: `Delete ${changedTitle}`, exact: true })
    .click();
  const removal = page.getByRole("dialog", { name: "Delete this resource?" });
  await removal
    .getByRole("button", { name: "Delete resource", exact: true })
    .click();
  await page
    .getByRole("link", { name: changedTitle, exact: true })
    .waitFor({ state: "hidden" });
  assert.equal(
    await db.resource.findUnique({ where: { id: resourceIds[0] } }),
    null,
  );
  const removed = await call(`/api/resources/${resourceIds[0]}`, owner);
  assert.equal(removed.response.status, 404);
  assert.ok(
    await db.auditLog.findFirst({
      where: {
        actorId: owner.id,
        entityId: resourceIds[0],
        action: "resource.deleted",
      },
    }),
  );
  pass(
    "confirmed deletion removes the cached row, invalidates the cached detail and retains its administrator audit record",
  );
  await signOut(studentPage, "/login");
  const otherStaffTab = await ownerContext.newPage();
  watch(otherStaffTab);
  await otherStaffTab.goto(base + "/dashboard", { waitUntil: "networkidle" });
  await signOut(page, "/admin/login");
  await otherStaffTab.waitForURL((url) => url.pathname === "/admin/login");
  await otherStaffTab.close();
  const nextOwner = await actor("super_admin", { name: "Another cache owner" });
  await ownerContext.addCookies([
    {
      name: "openlearn_session",
      value: nextOwner.token,
      url: base,
      httpOnly: true,
    },
  ]);
  await page.goto(base + "/dashboard/admin/resources/new", {
    waitUntil: "networkidle",
  });
  assert.equal(
    await page.getByLabel("Resource title", { exact: false }).inputValue(),
    "",
  );
  pass(
    "both roles have cancellable, single-request busy sign-out; the next account receives no previous editor draft",
  );
  assert.deepEqual(browserErrors, []);
  await writeFile(
    "test-results/api-cache-verification.json",
    JSON.stringify(
      {
        checks,
        browserErrors,
        browser: "installed Chrome",
        database: "isolated local PostgreSQL-compatible test database",
        externalEmailsSent: false,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (browser)
    for (const [index, ctx] of browser.contexts().entries())
      for (const [pageIndex, page] of ctx.pages().entries()) {
        console.log(
          "CACHE DIAGNOSTIC",
          new URL(page.url()).pathname,
          (
            await page
              .locator("main")
              .innerText()
              .catch(() => "No main")
          ).slice(0, 1700),
        );
        await page
          .screenshot({
            path: `test-results/cache-failure-${index}-${pageIndex}.png`,
          })
          .catch(() => {});
      }
  throw error;
} finally {
  gates.forEach((resolve) => resolve());
  await browser?.close();
  await db.mailJob.deleteMany({
    where: {
      OR: [{ userId: { in: users } }, { resourceId: { in: resourceIds } }],
    },
  });
  await db.notification.deleteMany({
    where: { resourceId: { in: resourceIds } },
  });
  await db.resource.deleteMany({ where: { id: { in: resourceIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
}
