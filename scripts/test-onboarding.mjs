import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { createDatabaseClient } from "../backend/lib/database-client.js";

loadEnvironment({ local: true });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Onboarding checks require the isolated local database.");
const base = process.env.TEST_ONBOARDING_URL || "http://127.0.0.1:3210";
const db = createDatabaseClient(),
  ids = [],
  invitations = [],
  checks = [];
let browser;
const record = (label) => {
  checks.push(label);
  console.log(`PASS ${label}`);
};
async function call(path, { auth, body, method = "GET" } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Cookie: `openlearn_session=${auth}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: "manual",
  });
  return {
    status: response.status,
    headers: response.headers,
    data: response.headers.get("content-type")?.includes("json")
      ? await response.json()
      : null,
  };
}
async function cookie(user) {
  return new SignJWT({ version: user.sessionVersion })
    .setSubject(user.id)
    .setJti(randomUUID())
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn")
    .setAudience("openlearn-web")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
}
async function fillProfile(page, name) {
  await page.locator('[name="name"]').fill(name);
  await page.locator('[name="staffTitle"]').fill("Science teacher");
  await page.locator('[name="institution"]').fill("Example Learning School");
  await page
    .locator('[name="bio"]')
    .fill("I prepare clear science revision materials for secondary students.");
}
async function finish(page, invitation, password, ownerToken) {
  const submitted = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname.startsWith("/api/invitations/") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Submit profile for review", exact: true })
    .click();
  assert.equal((await submitted).status(), 201);
  await page
    .getByRole("heading", { name: "Your next step is in good hands." })
    .waitFor();
  const saved = await db.staffInvitation.findUnique({
    where: { id: invitation.id },
    include: { applicant: true },
  });
  ids.push(saved.applicant.id);
  assert.equal(saved.status, "submitted");
  assert.equal(saved.applicant.status, "pending_review");
  assert.equal(
    await bcrypt.compare(password, saved.applicant.passwordHash),
    true,
  );
  assert.equal(
    (
      await call("/api/auth/login", {
        method: "POST",
        body: { email: invitation.email, password },
      })
    ).status,
    403,
  );
  const review = await call(`/api/admin/invitations/${invitation.id}`, {
    auth: ownerToken,
    method: "POST",
    body: { action: "approve" },
  });
  assert.equal(review.status, 200);
  assert.equal(
    (
      await call("/api/auth/login", {
        method: "POST",
        body: { email: invitation.email, password },
      })
    ).status,
    200,
  );
}
try {
  await mkdir("test-results", { recursive: true });
  const owner = await db.user.create({
    data: {
      email: `onboarding-owner-${randomUUID()}@example.test`,
      name: "Onboarding Owner",
      role: "super_admin",
    },
  });
  ids.push(owner.id);
  const ownerToken = await cookie(owner);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage(),
    browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  for (const mode of ["generated", "own"]) {
    const created = await call("/api/admin/invitations", {
      auth: ownerToken,
      method: "POST",
      body: {
        email: `onboarding-${mode}-${randomUUID()}@example.test`,
        role: "admin",
        permissions: ["resources", "feedback"],
        expiresInHours: 24,
      },
    });
    assert.equal(created.status, 201);
    const invitation = created.data.invitation;
    invitations.push(invitation.id);
    await page.goto(created.data.invitationUrl, { waitUntil: "networkidle" });
    await page.locator("#new-password").waitFor();
    assert.equal(
      await page.locator("#new-password").getAttribute("autocomplete"),
      "new-password",
    );
    assert.equal(
      await page.locator("#confirm-password").getAttribute("autocomplete"),
      "new-password",
    );
    assert.equal(
      await page.locator("#invited-username").getAttribute("autocomplete"),
      "username",
    );
    assert.equal(
      await page.locator("#invited-username").inputValue(),
      invitation.email,
    );
    if (mode === "generated") {
      for (const theme of ["light", "dark"])
        for (const width of [320, 390, 768, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          await page.evaluate(
            (dark) => document.documentElement.classList.toggle("dark", dark),
            theme === "dark",
          );
          const layout = await page.evaluate(() => ({
            width: document.documentElement.scrollWidth,
            viewport: innerWidth,
            passwordSize: parseFloat(
              getComputedStyle(document.querySelector("#new-password"))
                .fontSize,
            ),
          }));
          assert.ok(
            layout.width <= layout.viewport + 1,
            `${theme} ${width}px invitation overflow`,
          );
          if (width <= 390) assert.ok(layout.passwordSize >= 16);
          await page
            .locator(".invitation-password")
            .screenshot({
              path: `test-results/invitation-password-${theme}-${width}.png`,
              animations: "disabled",
            });
        }
      record(
        "invited profile layouts fit 320/390/768/1440px in both themes and expose password-manager fields",
      );
      await page
        .getByRole("radio", { name: "Generate a password", exact: true })
        .check();
      const first = await page.locator("#new-password").inputValue();
      assert.equal(first.length, 20);
      assert.equal(await page.locator("#confirm-password").inputValue(), first);
      await page
        .getByRole("button", { name: "Generate another", exact: true })
        .click();
      assert.notEqual(await page.locator("#new-password").inputValue(), first);
      await page
        .getByRole("button", { name: "Show password", exact: true })
        .click();
      assert.equal(
        await page.locator("#new-password").getAttribute("type"),
        "text",
      );
      await page
        .getByRole("button", { name: "Hide password", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Copy password", exact: true })
        .click();
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        await page.locator("#new-password").inputValue(),
      );
      await page
        .getByRole("radio", { name: "Choose my own", exact: true })
        .check();
      assert.equal(await page.locator("#new-password").inputValue(), "");
      assert.equal(await page.locator("#confirm-password").inputValue(), "");
      await page
        .getByRole("radio", { name: "Generate a password", exact: true })
        .check();
      record(
        "generated passwords fill both fields, regenerate, reveal, copy, and clear when choosing a custom password",
      );
    } else {
      await page.locator("#new-password").fill("Custom-Staff-Password8!");
      await page
        .locator("#confirm-password")
        .fill("Different-Staff-Password8!");
      await fillProfile(page, "Custom Password Applicant");
      let submissions = 0;
      const count = (request) => {
        if (
          request.method() === "POST" &&
          new URL(request.url()).pathname.startsWith("/api/invitations/")
        )
          submissions++;
      };
      page.on("request", count);
      await page
        .getByRole("button", { name: "Submit profile for review", exact: true })
        .click();
      await page
        .getByRole("alert")
        .filter({ hasText: "Your passwords do not match" })
        .waitFor();
      assert.equal(submissions, 0);
      page.off("request", count);
      await page.locator("#confirm-password").fill("Custom-Staff-Password8!");
      record(
        "mismatched custom passwords produce a toast before submitting personal data",
      );
    }
    const password = await page.locator("#new-password").inputValue();
    await fillProfile(page, `${mode} Password Applicant`);
    await finish(page, invitation, password, ownerToken);
    const used = await call(
      new URL(created.data.invitationUrl).pathname.replace(
        "/invite/",
        "/api/invitations/",
      ),
    );
    assert.equal(used.status, 410);
    record(
      `${mode} password creates a hashed pending profile; sign-in requires owner approval and the invitation cannot be reused`,
    );
  }
  await context.close();

  const googleContext = await browser.newContext();
  await googleContext.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google={accounts:{id:{initialize(config){window.testGoogleConfig=config},renderButton(host){const button=document.createElement('button');button.textContent='Continue with Google';button.onclick=()=>window.testGoogleConfig.callback({credential:'forged-browser-fixture'});host.append(button)}}}};`,
    }),
  );
  const googlePage = await googleContext.newPage();
  await googlePage.goto(base + "/student/login", { waitUntil: "networkidle" });
  await googlePage
    .getByRole("button", { name: "Continue with Google", exact: true })
    .waitFor();
  const config = await googlePage.evaluate(() => ({
    popup: window.testGoogleConfig.ux_mode,
    fedcm: window.testGoogleConfig.use_fedcm_for_button,
    nonce: Boolean(window.testGoogleConfig.nonce),
  }));
  assert.deepEqual(config, { popup: "popup", fedcm: false, nonce: true });
  const fallback = googlePage.getByRole("link", {
    name: "continue in this tab",
    exact: true,
  });
  assert.equal(await fallback.isVisible(), true);
  const rejected = googlePage.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/google/popup" &&
      response.request().method() === "POST",
  );
  await googlePage
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  assert.equal((await rejected).status(), 400);
  await googlePage
    .getByRole("button", { name: "Continue with Google", exact: true })
    .waitFor();
  assert.equal(await fallback.isVisible(), true);
  const authorization = await googleContext.request.get(
    base + (await fallback.getAttribute("href")),
    { maxRedirects: 0 },
  );
  assert.equal(authorization.status(), 303);
  const destination = new URL(authorization.headers().location);
  assert.equal(destination.origin, "https://accounts.google.com");
  assert.ok(destination.searchParams.get("state"));
  assert.ok(destination.searchParams.get("nonce"));
  assert.equal(destination.searchParams.get("code_challenge_method"), "S256");
  record(
    "Google popup avoids forced FedCM; a forged credential is rejected and the visible redirect fallback retains state, nonce and PKCE",
  );
  await googleContext.close();
  assert.equal(browserErrors.length, 0, browserErrors.join("\n"));
  await writeFile(
    "test-results/onboarding-verification.json",
    JSON.stringify(
      {
        checks,
        browserErrors,
        googleIdentitySdk:
          "controlled fixture; no real Google account was signed in",
        externalEmailSent: false,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await db.mailJob.deleteMany({
    where: {
      OR: [{ userId: { in: ids } }, { invitationId: { in: invitations } }],
    },
  });
  await db.staffInvitation.deleteMany({ where: { id: { in: invitations } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
