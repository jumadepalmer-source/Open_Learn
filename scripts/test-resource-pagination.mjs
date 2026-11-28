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
const base = process.env.TEST_PAGINATION_URL || "http://127.0.0.1:3214";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const db = createDatabaseClient(),
  users = [],
  checks = [],
  errors = [];
const marker = `pagination${randomUUID().replaceAll("-", "")}`;
let browser;
const pass = (message) => {
  checks.push(message);
  console.log("PASS " + message);
};
try {
  await mkdir("test-results", { recursive: true });
  const subjects = await db.category.findMany({
    where: { kind: "subject" },
    take: 2,
  });
  assert.equal(subjects.length, 2);
  const student = await db.user.create({
    data: {
      name: "Pagination Student",
      email: `${marker}-student@example.test`,
      role: "student",
    },
  });
  users.push(student);
  const admin = await db.user.create({
    data: {
      name: "Pagination Staff",
      email: `${marker}-staff@example.test`,
      role: "admin",
      staffPermissions: ["resources"],
      managedSubjectIds: [subjects[0].id],
    },
  });
  users.push(admin);
  const ids = Array.from(
    { length: 29 },
    (_, index) => `${marker}-${String(index).padStart(2, "0")}`,
  );
  // Equal timestamps deliberately test stable ordering across page boundaries.
  await db.resource.createMany({
    data: ids.map((id, index) => ({
      id,
      title: `${marker} document ${String(index).padStart(2, "0")}`,
      description: "Isolated resource used to verify real database pagination.",
      educationLevel: "University",
      curriculum: "University",
      subjectId: subjects[index === 28 ? 1 : 0].id,
      authorId: admin.id,
      status: index < 25 ? "published" : "draft",
      content: "Pagination verification material.",
      indexStatus: "unsupported",
      createdAt: new Date("2026-11-28T00:00:00.000Z"),
    })),
  });
  await db.bookmark.createMany({
    data: ids
      .slice(0, 25)
      .map((resourceId) => ({ resourceId, userId: student.id })),
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const [actor, manage] of [
    [student, false],
    [admin, true],
  ]) {
    const token = await new SignJWT({ version: actor.sessionVersion })
      .setSubject(actor.id)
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
    context.setDefaultTimeout(30000);
    await context.addCookies([
      { name: "openlearn_session", value: token, url: base, httpOnly: true },
    ]);
    const read = async (query) => {
      const response = await context.request.get(
        `${base}/api/resources?q=${marker}&${query}`,
      );
      assert.equal(response.status(), 200);
      return response.json();
    };
    const total = manage ? 28 : 25;
    const all = [];
    for (let page = 1; page <= 5; page++) {
      const data = await read(`pageSize=6&page=${page}`);
      assert.equal(data.total, total);
      assert.equal(data.page, page);
      assert.equal(data.pages, 5);
      assert.equal(data.pageSize, 6);
      all.push(...data.resources.map((resource) => resource.id));
    }
    assert.equal(all.length, total);
    assert.equal(new Set(all).size, total);
    assert.ok(!all.includes(ids[28]));
    assert.deepEqual(all, ids.slice(0, total));
    const far = await read("pageSize=6&page=9999");
    assert.equal(far.page, 5);
    assert.equal(far.resources.length, total - 24);
    const invalidSize = await read("pageSize=100000");
    assert.equal(invalidSize.pageSize, 12);
    assert.equal(invalidSize.resources.length, 12);
    if (manage) {
      const draft = await read("pageSize=6&status=draft&page=9");
      assert.equal(draft.total, 3);
      assert.equal(draft.page, 1);
    }
    pass(
      `${actor.role}: actual scoped API pages have stable, distinct rows, safe limits and valid last-page recovery`,
    );
    const page = await context.newPage(),
      requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (
        new URL(request.url()).pathname === "/api/resources" &&
        request.method() === "GET"
      )
        requests.push(request.url());
    });
    const path = manage ? "/dashboard/admin/resources" : "/dashboard/library";
    await page.goto(`${base}${path}?q=${marker}`, { waitUntil: "networkidle" });
    const pager = page.getByRole("navigation", {
      name: "Resource pages",
      exact: true,
    });
    await pager.getByText(`Showing 1–6 of ${total}`, { exact: true }).waitFor();
    const rows = page.locator(
      manage ? ".data-table tbody tr" : ".resource-grid .resource-card",
    );
    assert.equal(await rows.count(), 6);
    assert.ok(
      await pager
        .getByRole("button", { name: "Previous resource page" })
        .isDisabled(),
    );
    const first = await rows.first().innerText();
    await pager.getByRole("button", { name: "Next resource page" }).click();
    await pager
      .getByText(`Showing 7–12 of ${total}`, { exact: true })
      .waitFor();
    assert.notEqual(await rows.first().innerText(), first);
    assert.ok(
      page.url().includes("q=" + marker) && page.url().includes("page=2"),
    );
    const before = requests.length;
    await pager.getByRole("button", { name: "Previous resource page" }).click();
    await pager.getByText(`Showing 1–6 of ${total}`, { exact: true }).waitFor();
    await page.waitForTimeout(150);
    assert.equal(
      requests.length,
      before,
      "returning to a cached page must not fetch it again",
    );
    assert.equal(
      await page.getByLabel("Loading learning resources").count(),
      0,
    );
    await pager
      .getByRole("button", { name: "Resource page 5", exact: true })
      .click();
    await pager
      .getByText(`Showing 25–${total} of ${total}`, { exact: true })
      .waitFor();
    await pager.getByLabel("Resources per page").selectOption("12");
    await pager
      .getByText(`Showing 1–12 of ${total}`, { exact: true })
      .waitFor();
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    assert.equal(await rows.count(), 12);
    assert.equal(await pager.locator('[aria-current="page"]').innerText(), "1");
    for (const width of [320, 390, 768, 1440])
      for (const dark of [false, true]) {
        await page.setViewportSize({ width, height: 950 });
        await page.evaluate(
          (value) => document.documentElement.classList.toggle("dark", value),
          dark,
        );
        await pager.scrollIntoViewIfNeeded();
        assert.ok(
          await pager.evaluate(
            (element) => element.scrollWidth <= element.clientWidth + 1,
          ),
        );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        if (width === 320 || width === 1440)
          await page.screenshot({
            path: `test-results/pagination-${actor.role}-${width}-${dark ? "dark" : "light"}.png`,
            animations: "disabled",
          });
      }
    pass(
      `${actor.role}: numbered controls, page-size reset, retained search, cached revisits and eight responsive/theme layouts`,
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${base}${path}?q=${marker}&page=999&pageSize=6`, {
      waitUntil: "networkidle",
    });
    await page.waitForURL((url) => url.searchParams.get("page") === "5");
    await pager
      .getByText(`Showing 25–${total} of ${total}`, { exact: true })
      .waitFor();
    await page
      .getByLabel("Search the resource library", { exact: true })
      .fill(marker + " missing");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await pager.getByText("0 resources", { exact: true }).waitFor();
    assert.ok(
      await pager
        .getByRole("button", { name: "Next resource page" })
        .isDisabled(),
    );
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    pass(
      `${actor.role}: invalid URLs recover to the last page and a new search resets pagination`,
    );
    if (!manage) {
      await page.goto(`${base}/dashboard/saved?q=${marker}&page=5`, {
        waitUntil: "networkidle",
      });
      await pager.getByText("Showing 25–25 of 25", { exact: true }).waitFor();
      const saved = await read("bookmarked=true&pageSize=6&page=5");
      assert.equal(saved.total, 25);
      assert.equal(saved.resources.length, 1);
      pass(
        "saved resources use the same pagination and authenticated ownership filters",
      );
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/resource-pagination-verification.json",
    JSON.stringify(
      {
        checks,
        browserErrors: errors,
        database: "isolated local PostgreSQL",
        realDatabasePagination: true,
        externalEmailsSent: false,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await db.resource.deleteMany({ where: { id: { startsWith: marker } } });
  await db.user.deleteMany({
    where: { id: { in: users.map((user) => user.id) } },
  });
  await db.$disconnect();
}
