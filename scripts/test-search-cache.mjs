import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";
loadEnvironment({ local: true });
assert.ok(
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const base = process.env.TEST_SEARCH_URL || "http://127.0.0.1:3212",
  db = createDatabaseClient(),
  userIds = [],
  resourceIds = [],
  checks = [];
let browser;
async function user(role, extra = {}) {
  const record = await db.user.create({
    data: {
      name: `Search ${role}`,
      email: `search-${randomUUID()}@example.test`,
      role,
      ...extra,
    },
  });
  userIds.push(record.id);
  const token = await new SignJWT({ version: record.sessionVersion })
    .setSubject(record.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return { ...record, token };
}
async function call(path, actor, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: `openlearn_session=${actor.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  assert.ok(response.ok, `${path}: ${response.status} ${data.error || ""}`);
  return data;
}
function pass(text) {
  checks.push(text);
  console.log(`PASS ${text}`);
}
try {
  await mkdir("test-results", { recursive: true });
  const sample = await db.resource.findFirst({
    where: { status: "published" },
    include: { subject: true },
  });
  const owner = await user("super_admin"),
    student = await user("student"),
    staff = await user("admin", { managedSubjectIds: [sample.subjectId] });
  for (const status of ["published", "draft"]) {
    const { resource } = await call("/api/resources", owner, {
      title: `Cache ${status} ${randomUUID()}`,
      description: "An isolated educational search catalog fixture.",
      subjectId: sample.subjectId,
      type: "notes",
      status,
      educationLevel: sample.educationLevel,
      curriculum: sample.curriculum,
      content: "Learning content for a controlled search-cache check.",
    });
    resourceIds.push(resource.id);
  }
  const learnerCatalog = await call("/api/resources/catalog", student),
    staffCatalog = await call("/api/resources/catalog", staff);
  assert.ok(learnerCatalog.resources.some((row) => row.id === resourceIds[0]));
  assert.ok(!learnerCatalog.resources.some((row) => row.id === resourceIds[1]));
  assert.ok(staffCatalog.resources.some((row) => row.id === resourceIds[1]));
  assert.ok(
    staffCatalog.resources.every((row) => row.subject.id === sample.subjectId),
  );
  for (const catalog of [learnerCatalog, staffCatalog])
    for (const row of catalog.resources)
      for (const key of ["fileKey", "extractedText", "content", "authorId"])
        assert.equal(row[key], undefined);
  const repeated = await call("/api/resources/catalog", student);
  assert.equal(repeated.cachedAt, learnerCatalog.cachedAt);
  assert.equal(repeated.revision, learnerCatalog.revision);
  pass(
    "catalog snapshots preserve publication/staff subject boundaries, omit private file/document fields, and reuse the same server cache",
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const actor of [student, staff]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    await context.addCookies([
      { name: "openlearn_session", value: actor.token, url: base },
    ]);
    const page = await context.newPage();
    const counts = { catalog: 0, suggestions: 0, results: 0 };
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/resources/catalog") counts.catalog++;
      if (url.pathname === "/api/resources/suggestions") counts.suggestions++;
      if (url.pathname === "/api/resources") counts.results++;
    });
    await page.goto(base + "/dashboard/library", { waitUntil: "networkidle" });
    const initialResults = counts.results;
    const header = page.locator(".header-search").getByRole("combobox");
    await header.focus();
    await header.pressSequentially(sample.subject.name.toLowerCase(), {
      delay: 150,
    });
    await page.locator(".header-search [role=listbox]").waitFor();
    assert.equal(counts.catalog, 1);
    assert.equal(counts.suggestions, 0);
    assert.equal(counts.results, initialResults);
    assert.ok(await page.locator(".header-search mark").count());
    const library = page
      .locator(".resource-search-host")
      .nth(1)
      .getByRole("combobox");
    await library.focus();
    await library.pressSequentially(sample.subject.name.toLowerCase(), {
      delay: 150,
    });
    await page
      .locator(".resource-search-host")
      .nth(1)
      .locator("[role=listbox]")
      .waitFor();
    assert.equal(counts.catalog, 1);
    assert.equal(counts.suggestions, 0);
    assert.equal(counts.results, initialResults);
    await header.focus();
    const refreshedResults = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/resources",
    );
    await header.press("Enter");
    await page.waitForURL(/q=/);
    await refreshedResults;
    assert.equal(counts.catalog, 1);
    assert.ok(counts.results > initialResults);
    assert.equal(await page.locator(".notification-bell-host").count(), 0);
    assert.ok(
      await page
        .locator(".app-header")
        .getByRole("link", { name: "Return to homepage" })
        .isVisible(),
    );
    await context.close();
    pass(
      `${actor.role} typing shares one catalog request across both search boxes, sends zero per-letter suggestion/result requests, and fetches current results only on Search`,
    );
  }
  const changed = await call("/api/resources", owner, {
    title: `Fresh cached resource ${randomUUID()}`,
    description: "A newly published resource must invalidate the old catalog.",
    subjectId: sample.subjectId,
    type: "notes",
    status: "published",
    educationLevel: sample.educationLevel,
    curriculum: sample.curriculum,
    content: "Updated material for the library.",
  });
  resourceIds.push(changed.resource.id);
  const fresh = await call("/api/resources/catalog", student);
  assert.ok(fresh.revision > learnerCatalog.revision);
  assert.ok(fresh.resources.some((row) => row.id === changed.resource.id));
  pass(
    "a committed resource mutation invalidates cached suggestions immediately",
  );
  await writeFile(
    "test-results/search-cache-verification.json",
    JSON.stringify(
      {
        checks,
        browser: "installed Chrome",
        typingRequestsPerRole: { catalog: 1, suggestions: 0, resultQueries: 0 },
        cachedData: "in memory only; metadata with a 60-second lifetime",
      },
      null,
      2,
    ),
  );
} finally {
  if (browser) await browser.close();
  if (resourceIds.length) {
    await db.notification.deleteMany({
      where: { resourceId: { in: resourceIds } },
    });
    await db.mailJob.deleteMany({ where: { resourceId: { in: resourceIds } } });
    await db.resource.deleteMany({ where: { id: { in: resourceIds } } });
  }
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
}
