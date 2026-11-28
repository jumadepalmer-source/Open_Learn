import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, lstat, rm, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const base = process.env.TEST_PWA_URL || "http://localhost:3000";
const temporaryRoot = resolve(".tmp");
const profile = resolve(temporaryRoot, `pwa-installability-${randomUUID()}`);
await mkdir(temporaryRoot, { recursive: true });
await mkdir("test-results", { recursive: true });
// Incognito contexts intentionally cannot install apps. Use a separate, empty
// persistent profile rather than the user's own Chrome profile.
const context = await chromium.launchPersistentContext(profile, {
  channel: "chrome",
  headless: true,
});
try {
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle", timeout: 60000 });
  assert.equal(await page.locator('head link[rel="manifest"]').count(), 1);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Page.enable");
  const manifest = await cdp.send("Page.getAppManifest");
  assert.equal(new URL(manifest.url).pathname, "/manifest.webmanifest");
  assert.equal(manifest.errors.length, 0);
  assert.equal(JSON.parse(manifest.data).short_name, "OpenLearn");
  const eligibility = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(eligibility.installabilityErrors, []);
  await page
    .locator(".platform-demo")
    .getByRole("tab", { name: "Overview", exact: true })
    .click();
  await page.waitForFunction(
    () => window.__openLearnInstallPrompt?.isTrusted === true,
    null,
    { timeout: 45000 },
  );
  const button = page
    .locator("#install")
    .getByRole("button", { name: "Install OpenLearn", exact: true });
  await button.waitFor();
  await page.evaluate(() => {
    const event = window.__openLearnInstallPrompt;
    const originalPrompt = event.prompt.bind(event);
    window.__nativeInstallCalls = 0;
    event.prompt = () => {
      window.__nativeInstallCalls++;
      return originalPrompt();
    };
  });
  await button.click();
  assert.equal(await page.evaluate(() => window.__nativeInstallCalls), 1);
  assert.equal(
    await page.evaluate(() => window.__openLearnInstallPrompt === null),
    true,
  );
  assert.equal(
    await page.getByRole("dialog", { name: "Keep learning close" }).count(),
    0,
  );
  assert.equal(
    await page.getByText(/Your browser isn’t offering installation/).count(),
    0,
  );
  const worker = await page.evaluate(async () => {
    let timeout;
    try {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => {
          timeout = setTimeout(() => resolve(null), 8000);
        }),
      ]);
      return {
        script: registration?.active?.scriptURL || null,
        cacheNames: await caches.keys(),
      };
    } finally {
      clearTimeout(timeout);
    }
  });
  assert.ok(
    worker.script,
    "The service worker must register in development too.",
  );
  if (worker.script.includes("development=true"))
    assert.equal(
      worker.cacheNames.filter((name) => name.startsWith("openlearn-public-"))
        .length,
      0,
    );
  await writeFile(
    "test-results/pwa-installability-verification.json",
    JSON.stringify(
      {
        origin: base,
        manifestInInitialHead: true,
        chromiumInstallabilityErrors: eligibility.installabilityErrors,
        genuineTrustedInstallEvent: true,
        realNativePromptInvoked: true,
        operatingSystemInstallationAccepted: false,
        nativeDialogVisuallyInspected: false,
        context:
          "installed Chrome, isolated persistent profile, normal browser eligibility checks",
        worker,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS Chromium recognizes the head manifest, reports zero installability errors and supplies a genuine native install event; the real install button invokes its prompt exactly once. No OS installation accepted.",
  );
} finally {
  await context.close();
  const target = resolve(profile);
  if (
    !target.startsWith(temporaryRoot + sep) ||
    (await lstat(target)).isSymbolicLink()
  )
    throw new Error("Refusing to remove an unexpected browser-profile path.");
  await rm(target, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
