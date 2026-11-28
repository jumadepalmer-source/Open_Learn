import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import bcrypt from "bcryptjs";
import { chromium } from "playwright-core";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import { totpAtStep, matchingTotpStep } from "../backend/lib/mfa-crypto.js";
loadEnvironment({ local: true });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Security tests require the isolated local database.");
const base = process.env.TEST_SECURITY_URL || "http://127.0.0.1:3210";
const db = createDatabaseClient();
const ids = [];
const jobs = [];
const report = [];
let browser;
const password = `Security-${randomUUID()}`;
const log = (text) => {
  report.push(text);
  console.log(`PASS ${text}`);
};
const jar = () => new Map();
async function request(path, { method = "GET", body, cookies = jar() } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: [...cookies]
        .filter(
          ([name]) =>
            name !== "openlearn_admin_challenge" ||
            path.startsWith("/api/auth/mfa"),
        )
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  for (const value of response.headers.getSetCookie()) {
    const [name, content] = value.split(";", 1)[0].split("=");
    if (!content || /max-age=0/i.test(value)) cookies.delete(name);
    else cookies.set(name, content);
  }
  const data = await response.json();
  return { status: response.status, data };
}
async function ok(path, options) {
  const result = await request(path, options);
  assert.equal(
    result.status,
    200,
    `${path}: ${result.status} ${result.data.error || ""}`,
  );
  return result.data;
}
async function createUser(role) {
  const user = await db.user.create({
    data: {
      name: `Security ${role}`,
      email: `security-${randomUUID()}@example.test`,
      role,
      status: "active",
      passwordHash: await bcrypt.hash(password, 12),
    },
  });
  ids.push(user.id);
  return user;
}
async function login(user, cookies) {
  return request("/api/auth/login", {
    method: "POST",
    body: { email: user.email, password },
    cookies,
  });
}
try {
  await mkdir("test-results", { recursive: true });
  const admin = await createUser("admin");
  const superadmin = await createUser("super_admin");
  const student = await createUser("student");
  const staffCookies = jar(),
    superCookies = jar();
  assert.equal((await login(admin, staffCookies)).status, 200);
  assert.equal((await login(superadmin, superCookies)).status, 200);
  assert.equal(
    (
      await request("/api/auth/login", {
        method: "POST",
        body: { email: student.email, password },
      })
    ).status,
    401,
  );
  const overview = await ok("/api/admin/overview", { cookies: staffCookies });
  assert.equal(overview.governance, null);
  assert.equal(overview.engagement.series.length, 7);
  assert.equal(
    overview.library.published,
    await db.resource.count({ where: { status: "published" } }),
  );
  assert.ok(
    (await ok("/api/admin/overview", { cookies: superCookies })).governance
      .staff >= 2,
  );
  assert.equal(
    (await request("/api/admin/mail", { cookies: staffCookies })).status,
    403,
  );
  const job = await db.mailJob.create({
    data: {
      dedupeKey: `security-test-${randomUUID()}`,
      type: "contact_receipt",
      recipient: "security@example.test",
      subject: "Test transport only",
      text: "A test fixture",
      status: "failed",
      attempts: 5,
    },
  });
  jobs.push(job.id);
  assert.equal(
    (
      await request(`/api/admin/mail/${job.id}/retry`, {
        method: "POST",
        cookies: staffCookies,
      })
    ).status,
    403,
  );
  await ok(`/api/admin/mail/${job.id}/retry`, {
    method: "POST",
    cookies: superCookies,
  });
  const retried = await db.mailJob.findUnique({ where: { id: job.id } });
  assert.equal(retried.status, "queued");
  assert.equal(retried.attempts, 0);
  assert.equal(
    (
      await request(`/api/admin/mail/${job.id}/retry`, {
        method: "POST",
        cookies: superCookies,
      })
    ).status,
    409,
  );
  log(
    "role-scoped administration overview, real metrics, and guarded email retries",
  );
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--disable-gpu"],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies([
    {
      name: "openlearn_session",
      value: staffCookies.get("openlearn_session"),
      url: base,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(base + "/dashboard/admin/security", {
    waitUntil: "networkidle",
  });
  await page
    .getByRole("button", { name: "Connect Google Authenticator", exact: true })
    .click();
  await page.getByLabel("Current password", { exact: false }).fill(password);
  const setupResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/mfa/enroll" &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Continue to setup", exact: true })
    .click();
  const setup = await (await setupResponse).json();
  assert.equal(
    setup.error,
    undefined,
    `Authenticator enrollment failed: ${setup.error || ""}`,
  );
  assert.match(setup.qrCode, /^data:image\/png;base64,/);
  assert.match(setup.secret, /^[A-Z2-7]{32}$/);
  await page
    .getByAltText("Scan to add OpenLearn to your authenticator app")
    .waitFor();
  const step = Math.floor(Date.now() / 30000);
  const code = totpAtStep(setup.secret, step);
  await page.getByLabel("Authenticator code", { exact: false }).fill(code);
  const enabledResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/mfa/enable" &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Verify and enable", exact: true })
    .click();
  const enabled = await (await enabledResponse).json();
  assert.equal(enabled.recoveryCodes.length, 10);
  await page
    .getByRole("dialog", { name: "Save your recovery codes", exact: true })
    .waitFor();
  assert.equal(await page.locator(".recovery-code-grid code").count(), 10);
  await page
    .getByRole("button", { name: "I’ve saved my codes", exact: true })
    .click();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  await page.screenshot({
    path: "test-results/admin-security-mobile.png",
    animations: "disabled",
    fullPage: true,
  });
  const record = await db.user.findUnique({ where: { id: admin.id } });
  assert.ok(record.mfaEnabledAt);
  assert.ok(!record.mfaSecret.includes(setup.secret));
  assert.equal(record.mfaRecoveryHashes.length, 10);
  assert.equal(
    (await request("/api/auth/mfa", { cookies: staffCookies })).status,
    401,
  );
  log(
    "browser authenticator QR enrollment, ten recovery codes, encrypted storage, session revocation, and responsive security controls",
  );
  const challengeCookies = jar();
  const challenged = await login(admin, challengeCookies);
  assert.equal(challenged.status, 200);
  assert.equal(challenged.data.mfaRequired, true);
  assert.ok(!challengeCookies.has("openlearn_session"));
  assert.equal(
    (await request("/api/dashboard", { cookies: challengeCookies })).status,
    401,
  );
  if (matchingTotpStep(setup.secret, code) !== null)
    assert.equal(
      (
        await request("/api/auth/mfa/verify", {
          method: "POST",
          body: { code },
          cookies: challengeCookies,
        })
      ).status,
      401,
    );
  const verified = await ok("/api/auth/mfa/verify", {
    method: "POST",
    body: { code: enabled.recoveryCodes[0] },
    cookies: challengeCookies,
  });
  assert.equal(verified.recoveryCodeUsed, true);
  assert.equal(
    (await ok("/api/auth/mfa", { cookies: challengeCookies }))
      .recoveryCodesRemaining,
    9,
  );
  const nextCookies = jar();
  await login(admin, nextCookies);
  assert.equal(
    (
      await request("/api/auth/mfa/verify", {
        method: "POST",
        body: { code: enabled.recoveryCodes[0] },
        cookies: nextCookies,
      })
    ).status,
    401,
  );
  const racing = await Promise.all(
    [0, 1].map(() =>
      request("/api/auth/mfa/verify", {
        method: "POST",
        body: { code: enabled.recoveryCodes[1] },
        cookies: new Map(nextCookies),
      }),
    ),
  );
  assert.deepEqual(racing.map((item) => item.status).sort(), [200, 401]);
  log(
    "password-only access blocked, authenticator replay rejected, recovery codes consumed once, and concurrent challenge replay rejected",
  );
  const oldSession = new Map(challengeCookies);
  const replacement = await ok("/api/auth/mfa/recovery", {
    method: "POST",
    body: { password, code: enabled.recoveryCodes[2] },
    cookies: challengeCookies,
  });
  assert.equal(replacement.recoveryCodes.length, 10);
  assert.equal(
    (await request("/api/auth/mfa", { cookies: oldSession })).status,
    401,
  );
  await ok("/api/auth/mfa/sessions", {
    method: "POST",
    body: { password, code: replacement.recoveryCodes[0] },
    cookies: challengeCookies,
  });
  const oldCodesChallenge = jar();
  await login(admin, oldCodesChallenge);
  assert.equal(
    (
      await request("/api/auth/mfa/verify", {
        method: "POST",
        body: { code: enabled.recoveryCodes[3] },
        cookies: oldCodesChallenge,
      })
    ).status,
    401,
  );
  const disabled = await ok("/api/auth/mfa/disable", {
    method: "POST",
    body: { password, code: replacement.recoveryCodes[1] },
    cookies: challengeCookies,
  });
  assert.equal(disabled.user.mfaEnabledAt, null);
  assert.equal(
    (await db.user.findUnique({ where: { id: admin.id } })).mfaSecret,
    null,
  );
  assert.equal((await login(admin, jar())).data.mfaRequired, undefined);
  assert.deepEqual(pageErrors, []);
  log(
    "verified recovery-code rotation, old-code invalidation, other-device sign-out, and protected authenticator removal",
  );
  await writeFile(
    "test-results/admin-security-verification.json",
    JSON.stringify({ checks: report, browserErrors: pageErrors }, null, 2),
  );
} finally {
  await browser?.close();
  if (jobs.length) await db.mailJob.deleteMany({ where: { id: { in: jobs } } });
  if (ids.length) {
    await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
    await db.mfaChallenge.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
  await db.$disconnect();
}
