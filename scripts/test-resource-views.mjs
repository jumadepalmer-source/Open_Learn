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
const base = process.env.TEST_VIEWS_URL || "http://127.0.0.1:3214",
  db = createDatabaseClient();
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const checks = [],
  errors = [];
let browser, user;
try {
  await mkdir("test-results", { recursive: true });
  user = await db.user.create({
    data: {
      name: "Views Learner",
      email: `resource-views-${randomUUID()}@example.test`,
      role: "student",
    },
  });
  const token = await new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 990 },
  });
  context.setDefaultTimeout(30000);
  await context.addCookies([
    { name: "openlearn_session", value: token, url: base, httpOnly: true },
  ]);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  let reads = 0;
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/resources" &&
      request.method() === "GET"
    )
      reads++;
  });
  await page.goto(base + "/dashboard/library", { waitUntil: "networkidle" });
  await page.locator(".resource-card").first().waitFor();
  await page.evaluate(() => {
    window.__viewFrames = [];
    window.__originalCards = [...document.querySelectorAll(".resource-card")];
    function sample() {
      const matrix = [...document.querySelectorAll(".resource-card")].map(
        (card) => new DOMMatrixReadOnly(getComputedStyle(card).transform),
      );
      window.__viewFrames.push({
        rootHeight: document.scrollingElement.scrollHeight,
        viewport: innerHeight,
        rootTop: document.scrollingElement.scrollTop,
        headerTop: document.querySelector(".app-header").getBoundingClientRect()
          .top,
        scales: matrix.map((m) => [m.a, m.d]),
      });
      requestAnimationFrame(sample);
    }
    sample();
  });
  const pager = page.getByRole("navigation", {
    name: "Resource pages",
    exact: true,
  });
  async function switchView(label, className) {
    const button = page.getByRole("button", { name: label, exact: true });
    await button.click();
    await page.waitForFunction(
      ({ label, className }) =>
        document
          .querySelector(`[aria-label="${label}"]`)
          ?.getAttribute("aria-pressed") === "true" &&
        !document.querySelector(`[aria-label="${label}"]`).disabled &&
        Boolean(document.querySelector(`.resource-view-${className}`)),
      { label, className },
    );
  }
  for (const width of [2560, 1920, 1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 990 });
    const bodyBounds = await page.locator(".app-body").boundingBox();
    const expectedWidth =
      width < 768 ? width - 28 : Math.min(width * 0.92, 1210);
    assert.ok(Math.abs(bodyBounds.width - expectedWidth) < 1);
    assert.ok(Math.abs(bodyBounds.x - (width - bodyBounds.width) / 2) < 1);
    const headerBounds = await page
      .locator(".app-header .page-gutter")
      .first()
      .boundingBox();
    assert.ok(Math.abs(headerBounds.width - bodyBounds.width) < 1);
    const before = reads;
    for (const [label, view] of [
      ["Compact grid view", "grid"],
      ["List view", "list"],
    ]) {
      await switchView(label, view);
      assert.ok(
        await page.evaluate(() =>
          window.__originalCards.every(
            (node, index) =>
              node === document.querySelectorAll(".resource-card")[index],
          ),
        ),
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    const main = page.locator(".workspace-main");
    await main.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await page.mouse.move(width / 2, 800);
    await page.mouse.wheel(0, 1800);
    await page.waitForTimeout(150);
    assert.ok(
      await page.evaluate(
        () =>
          document.scrollingElement.scrollHeight <= innerHeight + 1 &&
          document.scrollingElement.scrollTop === 0 &&
          document.querySelector(".app-header").getBoundingClientRect().top >=
            -0.5,
      ),
    );
    const footer = await page.locator(".workspace-footer").boundingBox();
    assert.ok(footer.y >= 100 && footer.y + footer.height <= 990);
    await pager.getByLabel("Resources per page").waitFor();
    await page.screenshot({
      path: `test-results/resource-list-bottom-${width}.png`,
      animations: "disabled",
    });
    await switchView("Cards view", "cards");
    assert.equal(
      reads,
      before,
      "display-only changes must reuse the existing data",
    );
    checks.push(
      `${width}px: cards → grid → list → cards retain nodes/data, no stretched text and no outer scrolling at list bottom`,
    );
    console.log("PASS " + checks.at(-1));
  }
  await page.setViewportSize({ width: 1920, height: 990 });
  await switchView("List view", "list");
  await pager.getByRole("button", { name: "Next resource page" }).click();
  await pager.getByText("Showing 7–12 of 12", { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () =>
        document.scrollingElement.scrollTop === 0 &&
        document.querySelector(".app-header").getBoundingClientRect().top >=
          -0.5,
    ),
  );
  await page.locator(".workspace-main").evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.screenshot({
    path: "test-results/resource-list-page-two.png",
    animations: "disabled",
  });
  const beforeReturn = reads;
  await page.locator('.app-nav a[href="/dashboard"]').click();
  await page
    .getByRole("heading", { level: 1 })
    .filter({ hasText: "Welcome back" })
    .waitFor();
  await page.locator('.app-nav a[href^="/dashboard/library"]').click();
  await pager.getByText("Showing 7–12 of 12", { exact: true }).waitFor();
  assert.equal(await page.locator(".resource-view-list").count(), 1);
  assert.equal(reads, beforeReturn);
  checks.push(
    "returning to the library keeps the chosen list view and page without refetching its data",
  );
  const frames = await page.evaluate(() => window.__viewFrames);
  assert.ok(
    frames.every(
      (frame) =>
        frame.rootHeight <= frame.viewport + 1 &&
        frame.rootTop === 0 &&
        frame.headerTop >= -0.5,
    ),
  );
  assert.ok(
    frames.every((frame) =>
      frame.scales.every(
        ([x, y]) => Math.abs(x - 1) < 0.002 && Math.abs(y - 1) < 0.002,
      ),
    ),
    "no frame may scale the card or its text to fit another display mode",
  );
  checks.push(
    "pagination in list mode keeps the header, footer and only the intended inner scrollbar; all animation frames retain 1:1 card scale",
  );
  console.log("PASS " + checks.at(-1));
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/resource-views-verification.json",
    JSON.stringify(
      {
        checks,
        animationFrames: frames,
        browserErrors: errors,
        resourceRequests: reads,
        database: "isolated local PostgreSQL",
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
