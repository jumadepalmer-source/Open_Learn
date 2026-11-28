import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { emailPreviews } from "../backend/lib/email-previews.js";
import {
  contactAlertEmail,
  resourcePublishedEmail,
} from "../backend/lib/email-templates.js";
const report = { cases: [], screenshots: [], liveInboxClientsTested: false };
let browser;
try {
  await mkdir("test-results/email-previews", { recursive: true });
  const logo = await readFile("public/brand/openlearn-logo.png");
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route("**/*", (route) =>
    new URL(route.request().url()).pathname === "/brand/openlearn-logo.png"
      ? route.fulfill({ status: 200, contentType: "image/png", body: logo })
      : route.abort(),
  );
  const previews = emailPreviews();
  const check = async (
    label,
    html,
    width,
    scheme,
    { css = true, screenshot = false } = {},
  ) => {
    await page.setViewportSize({ width, height: 1100 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setContent(
      css ? html : html.replace(/<style>[\s\S]*?<\/style>/g, ""),
      { waitUntil: "load" },
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
      `${label} overflows at ${width}px (${scheme}, styles ${css})`,
    );
    assert.equal(
      await page.locator("script,[onclick],[onerror]").count(),
      0,
      `${label} contains executable HTML`,
    );
    const action = page.locator('[data-email-action="primary"]');
    assert.equal(await action.count(), 1);
    const bounds = await action.boundingBox();
    assert.ok(
      bounds.height >= 44 &&
        bounds.x >= 0 &&
        bounds.x + bounds.width <= width + 1,
      `${label}: action does not fit the phone`,
    );
    const links = await page
      .locator("a")
      .evaluateAll((elements) => elements.map((element) => element.href));
    assert.ok(
      links.every((href) => new URL(href).origin === new URL(links[0]).origin),
    );
    assert.ok(
      await page
        .locator("img")
        .evaluate((image) => image.complete && image.naturalWidth > 0),
    );
    if (css) {
      const background = await page
        .locator("body")
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      assert.equal(
        background,
        scheme === "dark" ? "rgb(16, 23, 34)" : "rgb(244, 246, 250)",
      );
    }
    if (screenshot) {
      const path = `test-results/email-${label}-${width}-${scheme}${css ? "" : "-inline"}.png`;
      await page.screenshot({ path, fullPage: true });
      report.screenshots.push(path);
    }
    report.cases.push({
      template: label,
      width,
      scheme,
      css,
      overflow: false,
      actionFits: true,
    });
  };
  for (const preview of previews) {
    await writeFile(
      `test-results/email-previews/${preview.id}.html`,
      preview.html,
    );
    await writeFile(
      `test-results/email-previews/${preview.id}.txt`,
      preview.text,
    );
    for (const width of [320, 390, 760])
      for (const scheme of ["light", "dark"])
        await check(preview.id, preview.html, width, scheme, {
          screenshot:
            [
              "welcome",
              "resource",
              "staff-invitation",
              "password-reset",
            ].includes(preview.id) && width === 390,
        });
    await check(preview.id, preview.html, 320, "light", { css: false });
  }
  const attack =
    '</td><img src=x onerror="window.bad=true"><script>window.bad=true</script>';
  const stress = [
    contactAlertEmail({
      name: "A long display name " + "N".repeat(160),
      email: "student@example.test",
      subject: "Learning resources",
      message:
        attack +
        "A".repeat(2600) +
        "\nUnicode learning: العربية · English · Kiswahili",
    }),
    resourcePublishedEmail({
      id: "sample",
      title: "A".repeat(180),
      description:
        "A resource with a long title and filename for mobile verification.",
      fileName: "long-learning-file-" + "f".repeat(150) + ".pdf",
      mimeType: "application/pdf",
      type: "mock_exam",
      grade: "Grade 10",
    }),
  ];
  for (let i = 0; i < stress.length; i++)
    for (const css of [true, false])
      await check(`long-content-${i + 1}`, stress[i].html, 320, "light", {
        css,
        screenshot: css,
      });
  assert.equal(await page.evaluate(() => window.bad), undefined);
  await writeFile(
    "test-results/email-design-verification.json",
    JSON.stringify(report, null, 2),
  );
  console.log(
    `PASS ${report.cases.length} rendered email cases: all ${previews.length} flows at 320/390/760px, light/dark, inline-style fallback, long text, links, buttons, and escaped content.`,
  );
  console.log(
    "Live Gmail/Outlook inbox rendering is a separate check; these tests use installed Chrome and never send email.",
  );
} finally {
  await browser?.close();
}
