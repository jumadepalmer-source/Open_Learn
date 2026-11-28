import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const base = process.env.TEST_PUBLIC_URL || "http://127.0.0.1:3210",
  cases = [];
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  await mkdir("test-results", { recursive: true });
  const context = await browser.newContext(),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const theme of ["light", "dark"])
    for (const width of [320, 390, 1440])
      for (const path of ["/", "/about", "/contact", "/terms", "/privacy"]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(base + path, { waitUntil: "networkidle" });
        await page.evaluate(
          (theme) =>
            document.documentElement.classList.toggle("dark", theme === "dark"),
          theme,
        );
        const typography = await page.evaluate(() => {
          const title = document.querySelector("main h1"),
            copy = document.querySelector(
              ".public-page-heading > p, .hero-copy > p",
            );
          const titleStyle = getComputedStyle(title),
            copyStyle = getComputedStyle(copy);
          return {
            headingSize: parseFloat(titleStyle.fontSize),
            headingLine: parseFloat(titleStyle.lineHeight),
            bodySize: parseFloat(copyStyle.fontSize),
            bodyLine: parseFloat(copyStyle.lineHeight),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
          };
        });
        assert.equal(
          typography.overflow,
          false,
          `${path} overflow at ${width}px`,
        );
        if (width <= 390) {
          assert.ok(
            typography.headingSize >= 26 && typography.headingSize <= 35,
          );
          assert.ok(typography.headingLine <= 42);
          assert.equal(typography.bodySize, 14);
          assert.ok(typography.bodyLine <= 26);
        }
        if (path === "/contact")
          assert.ok(
            await page
              .locator('input[name="email"]')
              .evaluate((el) => el.getBoundingClientRect().height >= 44),
          );
        if (
          width === 390 &&
          theme === "light" &&
          ["/about", "/contact"].includes(path)
        )
          await page.screenshot({
            path: `test-results/public-tight-type-${path.slice(1)}-${width}.png`,
            fullPage: true,
            animations: "disabled",
          });
        cases.push({ path, theme, width, ...typography });
      }
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/public-typography-verification.json",
    JSON.stringify({ cases, browser: "installed Chrome" }, null, 2),
  );
  console.log(
    `PASS ${cases.length} public-page typography layouts: compact 320/390px headings and body copy, desktop preservation, light/dark themes, contact touch controls and no horizontal overflow.`,
  );
} finally {
  await browser.close();
}
