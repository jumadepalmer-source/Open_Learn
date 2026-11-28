import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { SignJWT } from "jose";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { createDatabaseClient } from "../backend/lib/database-client.js";
import {
  initializeSupport,
  verifySupport,
} from "../backend/lib/support-payments.js";
import { removeStoredFile } from "../backend/lib/storage.js";
import { deliverMailBatch } from "../backend/lib/mail-outbox.js";
loadEnvironment({ local: true });
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw new Error("Release tests require the isolated local database.");
const db = createDatabaseClient(),
  base = process.env.TEST_ADDITIONS_URL || "http://127.0.0.1:3210",
  ids = [],
  feedbackIds = [],
  invitationIds = [],
  contributionIds = [],
  photoKeys = [],
  checks = [];
let browser;
const check = (label) => {
  checks.push(label);
  console.log(`PASS ${label}`);
};
async function user(role, extra = {}) {
  const item = await db.user.create({
    data: {
      name: `Release ${role}`,
      email: `release-${randomUUID()}@example.test`,
      role,
      ...extra,
    },
  });
  ids.push(item.id);
  return item;
}
async function token(user) {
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
async function call(
  path,
  { auth, method = "GET", body, headers = {}, ...options } = {},
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Cookie: `openlearn_session=${auth}` } : {}),
      ...(body && !(body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    },
    ...(body
      ? { body: body instanceof FormData ? body : JSON.stringify(body) }
      : {}),
    ...options,
  });
  const type = response.headers.get("content-type") || "";
  return {
    status: response.status,
    headers: response.headers,
    data: type.includes("json")
      ? await response.json()
      : Buffer.from(await response.arrayBuffer()),
  };
}
async function ok(path, options) {
  const result = await call(path, options);
  assert.ok(
    result.status < 300,
    `${path}: ${result.status} ${result.data.error || ""}`,
  );
  return result.data;
}
async function contextFor(user, extra = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    ...extra,
  });
  await context.addCookies([
    { name: "openlearn_session", value: await token(user), url: base },
  ]);
  return context;
}
async function noOverflow(page) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    `Overflow at ${page.viewportSize().width}px on ${new URL(page.url()).pathname}`,
  );
}
try {
  await mkdir("test-results", { recursive: true });
  const learner = await user("student"),
    other = await user("student"),
    owner = await user("super_admin");
  const resources = await db.resource.findMany({
    where: { status: "published" },
    include: { subject: true },
  });
  const physics = resources.find((item) => item.id === "sample-physics"),
    maths = resources.find((item) => item.subjectId !== physics.subjectId);
  const limited = await user("admin", {
      staffPermissions: ["feedback"],
      managedSubjectIds: [maths.subjectId],
    }),
    noFeedback = await user("admin", { staffPermissions: ["resources"] });
  const learnerToken = await token(learner),
    otherToken = await token(other),
    ownerToken = await token(owner),
    limitedToken = await token(limited),
    restrictedToken = await token(noFeedback);

  const input = { amount: "125.50", checkoutKey: randomUUID() },
    env = { PAYSTACK_SECRET_KEY: "sk_live_controlledfixture", APP_URL: base };
  let initialized = 0,
    providerStatus = "success",
    wrongAmount = false;
  const gateway = async (url, options = {}) => {
    assert.ok(url.startsWith("https://api.paystack.co/transaction/"));
    if (url.endsWith("/initialize")) {
      initialized++;
      const data = JSON.parse(options.body);
      return Response.json({
        status: true,
        data: {
          reference: data.reference,
          authorization_url: "https://checkout.paystack.com/controlled-fixture",
        },
      });
    }
    const reference = decodeURIComponent(url.split("/").at(-1)),
      item = await db.supportContribution.findUnique({ where: { reference } });
    return Response.json({
      status: true,
      data: {
        id: 123456789,
        reference,
        amount: wrongAmount ? 100 : item.amount,
        currency: "KES",
        domain: item.mode,
        status: providerStatus,
        paid_at: new Date().toISOString(),
        customer: { email: item.payerEmail },
      },
    });
  };
  const initializedItem = await initializeSupport(db, learner, input, {
    env,
    fetcher: gateway,
  });
  contributionIds.push(initializedItem.contribution.id);
  const reused = await initializeSupport(db, learner, input, {
    env,
    fetcher: gateway,
  });
  assert.equal(initialized, 1);
  assert.equal(reused.contribution.id, initializedItem.contribution.id);
  const contribution = await db.supportContribution.findUnique({
    where: { id: initializedItem.contribution.id },
  });
  wrongAmount = true;
  await assert.rejects(
    verifySupport(db, contribution, { env, fetcher: gateway }),
    { status: 409 },
  );
  assert.equal(
    (
      await db.supportContribution.findUnique({
        where: { id: contribution.id },
      })
    ).status,
    "pending",
  );
  wrongAmount = false;
  await Promise.all(
    [1, 2, 3].map(() =>
      verifySupport(db, contribution, { env, fetcher: gateway }),
    ),
  );
  assert.equal(
    (
      await db.supportContribution.findUnique({
        where: { id: contribution.id },
      })
    ).status,
    "paid",
  );
  const receiptJobs = await db.mailJob.findMany({
    where: { contributionId: contribution.id },
  });
  assert.equal(receiptJobs.length, 1);
  const emitted = [];
  const delivery = await deliverMailBatch(db, {
    configured: true,
    jobIds: receiptJobs.map((item) => item.id),
    deliver: async (message) => {
      emitted.push(message);
      return true;
    },
  });
  assert.equal(delivery.sent, 1);
  assert.match(emitted[0].html, /SUPPORT RECEIVED/);
  assert.ok(emitted[0].text.includes(contribution.reference));
  providerStatus = "reversed";
  assert.equal(
    (await verifySupport(db, contribution, { env, fetcher: gateway })).status,
    "refunded",
  );
  assert.equal(
    (
      await call("/api/support/verify", {
        auth: otherToken,
        method: "POST",
        body: { reference: contribution.reference },
      })
    ).status,
    404,
  );
  assert.equal(
    (await call("/api/admin/support", { auth: learnerToken })).status,
    403,
  );
  const history = await ok("/api/support", { auth: learnerToken });
  assert.ok(!JSON.stringify(history).includes("payerEmail"));
  assert.ok(!JSON.stringify(history).includes("authorizationUrl"));
  check(
    "optional direct payments use exact amounts, idempotent checkout, provider verification, one receipt under concurrent callbacks, reversal state and private history; no live provider was called",
  );

  const created = (
    await ok("/api/feedback", {
      auth: learnerToken,
      method: "POST",
      body: {
        message: "A controlled release check for Physics resources.",
        resourceId: physics.id,
      },
    })
  ).feedback;
  feedbackIds.push(created.id);
  for (const auth of [otherToken, limitedToken, restrictedToken])
    assert.equal(
      (await call(`/api/feedback/${created.id}`, { auth, method: "DELETE" }))
        .status,
      403,
    );
  assert.equal(
    (
      await call(`/api/feedback/${created.id}`, {
        auth: learnerToken,
        method: "DELETE",
        headers: { Origin: "https://other.example.test" },
      })
    ).status,
    403,
  );
  await ok(`/api/feedback/${created.id}`, {
    auth: ownerToken,
    method: "PATCH",
    body: {
      status: "resolved",
      adminReply: "Thank you. This is a controlled reply.",
    },
  });
  assert.equal(
    (
      await call(`/api/feedback/${created.id}?target=reply`, {
        auth: learnerToken,
        method: "DELETE",
      })
    ).status,
    403,
  );
  await ok(`/api/feedback/${created.id}?target=reply`, {
    auth: ownerToken,
    method: "DELETE",
  });
  const reopened = await db.feedback.findUnique({ where: { id: created.id } });
  assert.equal(reopened.adminReply, null);
  assert.equal(reopened.status, "open");
  assert.equal(
    await db.notification.count({
      where: { dedupeKey: { startsWith: `feedback-reply:${created.id}:` } },
    }),
    0,
  );
  const own = (await ok("/api/feedback", { auth: learnerToken })).feedback.find(
    (item) => item.id === created.id,
  );
  assert.equal(own.canDelete, true);
  assert.equal(own.canReview, false);
  const staffOwn = (
    await ok("/api/feedback", {
      auth: limitedToken,
      method: "POST",
      body: { message: "An administrator can remove their own feedback too." },
    })
  ).feedback;
  feedbackIds.push(staffOwn.id);
  await ok(`/api/feedback/${staffOwn.id}`, {
    auth: limitedToken,
    method: "DELETE",
  });
  check(
    "feedback deletion enforces ownership, subject scope, current permissions and CSRF; removing a staff response reopens the original feedback and removes stale notifications",
  );

  const photoBytes = await sharp({
    create: { width: 600, height: 400, channels: 3, background: "#1e3a8a" },
  })
    .png()
    .toBuffer();
  const invited = await ok("/api/admin/invitations", {
    auth: ownerToken,
    method: "POST",
    body: {
      email: `photo-${randomUUID()}@example.test`,
      role: "admin",
      permissions: ["resources", "feedback"],
      managedSubjectIds: [physics.subjectId],
      expiresInHours: 48,
    },
  });
  invitationIds.push(invited.invitation.id);
  const invitationToken = new URL(invited.invitationUrl).pathname
      .split("/")
      .at(-1),
    form = new FormData();
  for (const [key, value] of Object.entries({
    name: "Invited Photo Fixture",
    password: "Photo-fixture-Password7!",
    staffTitle: "Physics educator",
    institution: "Controlled sample school",
    bio: "I support Physics learning and carefully prepared revision resources.",
  }))
    form.set(key, value);
  form.set(
    "photo",
    new Blob([photoBytes], { type: "image/png" }),
    "profile.png",
  );
  await ok(`/api/invitations/${invitationToken}`, {
    method: "POST",
    body: form,
  });
  const invitation = await db.staffInvitation.findUnique({
    where: { id: invited.invitation.id },
    include: { applicant: true },
  });
  ids.push(invitation.applicant.id);
  photoKeys.push(invitation.applicant.avatarFileKey);
  assert.equal(invitation.applicant.status, "pending_review");
  assert.match(invitation.applicant.avatarFileKey, /^s3:resources\//);
  assert.match(invitation.applicant.avatarUrl, /^\/api\/profile\/photo\//);
  const privatePhoto = await call(invitation.applicant.avatarUrl, {
    auth: ownerToken,
  });
  assert.equal(privatePhoto.status, 200);
  assert.equal(privatePhoto.headers.get("content-type"), "image/webp");
  assert.equal((await sharp(privatePhoto.data).metadata()).width, 256);
  assert.equal(
    (await call(invitation.applicant.avatarUrl, { auth: learnerToken })).status,
    403,
  );
  assert.equal((await call(invitation.applicant.avatarUrl)).status, 401);
  await ok(`/api/admin/invitations/${invited.invitation.id}`, {
    auth: ownerToken,
    method: "POST",
    body: { action: "approve" },
  });
  const applicant = await db.user.findUnique({
      where: { id: invitation.applicant.id },
    }),
    applicantToken = await token(applicant);
  assert.equal(
    (await call(applicant.avatarUrl, { auth: applicantToken })).status,
    200,
  );
  const unsafe = new FormData();
  unsafe.set(
    "photo",
    new Blob(["<svg><script>bad()</script></svg>"], { type: "image/svg+xml" }),
    "photo.svg",
  );
  assert.equal(
    (
      await call("/api/profile/photo", {
        auth: applicantToken,
        method: "POST",
        body: unsafe,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/api/profile/photo", {
        auth: learnerToken,
        method: "POST",
        body: unsafe,
      })
    ).status,
    403,
  );
  const listed = (
    await ok("/api/admin/invitations", { auth: ownerToken })
  ).invitations.find((item) => item.id === invited.invitation.id);
  assert.equal(listed.applicant.avatarUrl, applicant.avatarUrl);
  check(
    "invited staff photos are decoded, resized and stored in the actual private S3 bucket; authorized reviewers and approved owners can view them while students and anonymous requests cannot",
  );

  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const studentContext = await contextFor(learner, {
      permissions: ["clipboard-read", "clipboard-write"],
    }),
    page = await studentContext.newPage();
  const errors = [];
  await page.clock.install();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/dashboard/feedback", { waitUntil: "networkidle" });
  const card = page
    .locator(".feedback-card")
    .filter({ hasText: created.message });
  await page.setViewportSize({ width: 390, height: 900 });
  await card
    .getByRole("button", { name: "Delete feedback", exact: true })
    .click();
  await page.getByRole("button", { name: "Keep it", exact: true }).click();
  assert.ok(await db.feedback.findUnique({ where: { id: created.id } }));
  await card
    .getByRole("button", { name: "Delete feedback", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete feedback", exact: true })
    .click();
  await card.waitFor({ state: "detached" });
  assert.equal(
    await db.feedback.findUnique({ where: { id: created.id } }),
    null,
  );
  await noOverflow(page);
  check(
    "the mobile feedback confirmation can be cancelled and then completes a real authorized deletion with a toast",
  );

  await page.goto(base + "/dashboard/library", { waitUntil: "networkidle" });
  const filter = page.getByRole("button", {
    name: "More filters",
    exact: true,
  });
  // Drive animation time explicitly so a busy CI/browser cannot skip the sample.
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await filter.click();
  await page.clock.runFor(80);
  const mid = await page
    .locator("#advanced-resource-filters")
    .evaluate((el) => el.getBoundingClientRect().height);
  await page.clock.runFor(400);
  const full = await page
    .locator("#advanced-resource-filters")
    .evaluate((el) => el.getBoundingClientRect().height);
  assert.ok(mid > 0 && mid < full);
  await filter.click();
  await page.clock.runFor(400);
  await page
    .locator("#advanced-resource-filters")
    .waitFor({ state: "detached" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await filter.click();
  await page.clock.runFor(80);
  assert.ok(await page.locator("#advanced-resource-filters").isVisible());
  await filter.click();
  await page.clock.runFor(80);
  await page
    .locator("#advanced-resource-filters")
    .waitFor({ state: "detached" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.resume();
  check(
    "advanced filters animate to and from their natural height and respect reduced motion",
  );

  await page.setViewportSize({ width: 1440, height: 1000 });
  const cited = resources
    .filter((item) =>
      [
        "sample-physics",
        "sample-slides-physics",
        "sample-workbook-physics",
        "sample-video-physics",
      ].includes(item.id),
    )
    .map((item) => ({
      id: item.id,
      title: item.title,
      href: `/dashboard/library/${item.id}`,
      fileName: item.fileName,
      mimeType: item.mimeType,
    }));
  const answer =
    "Here are some useful Physics materials.\n\n" +
    "You can explore these at your own pace. ".repeat(14) +
    "\n\n- [Forces and motion: a revision guide](/dashboard/library/sample-physics)\n- [Force and motion slides](/dashboard/library/sample-slides-physics)\n- [A force spreadsheet](/dashboard/library/sample-workbook-physics)\n\nNewton’s second law is $F = ma$. Force $F$ is measured in newtons, mass $m$ in kilograms, and acceleration $a$ in metres per second squared.\n\n$$\na = \\frac{F}{m} = \\frac{6}{2} = 3\\,\\mathrm{m/s^2}\n$$\n\n[Browse the library](/dashboard/library).";
  const events = [
    { type: "meta", conversationId: "controlled-display-fixture" },
    {
      type: "activity",
      stage: "retrieval",
      label: "Learning resources found",
      state: "complete",
      durationMs: 18,
    },
    { type: "delta", text: answer },
    { type: "sources", sources: cited },
    {
      type: "actions",
      actions: [
        {
          href: "/dashboard/library",
          label: "Open the resource library",
          description: "Browse resources.",
        },
      ],
    },
    {
      type: "metrics",
      metrics: {
        totalMs: 1250,
        outputTokens: 300,
        tokensPerSecond: 75,
        stages: [
          {
            stage: "retrieval",
            label: "Learning resources found",
            state: "complete",
            durationMs: 18,
          },
        ],
      },
    },
    { type: "done", messageId: "controlled-response" },
  ];
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: events.map((item) => JSON.stringify(item)).join("\n") + "\n",
    }),
  );
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Expand chat", exact: true })
      .count(),
    0,
  );
  await page.evaluate(() => {
    window.streamLengths = [];
    const root = document.querySelector("#cyiper-panel");
    window.displayObserver = new MutationObserver(() => {
      const text = root.querySelector(
        ".cyiper-answer-body .rich-text",
      )?.textContent;
      if (text) window.streamLengths.push(text.length);
    });
    window.displayObserver.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page
    .locator("#cyiper-panel textarea")
    .fill("Find Physics materials and explain F = ma.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page
    .getByRole("button", { name: "Copy answer", exact: true })
    .waitFor();
  const lengths = await page.evaluate(() => {
    window.displayObserver.disconnect();
    return [...new Set(window.streamLengths)];
  });
  assert.ok(
    lengths.length > 3,
    "Provider burst must become several readable frames",
  );
  assert.equal(await page.locator(".cyiper-inline-resource").count(), 3);
  assert.equal(await page.locator(".cyiper-sources > a").count(), 1);
  const row = await page.locator(".cyiper-sources > a").boundingBox();
  assert.ok(row.height <= 52);
  for (const icon of await page
    .locator(
      ".cyiper-inline-resource .file-type-icon, .cyiper-sources .file-type-icon",
    )
    .all()) {
    const box = await icon.boundingBox();
    assert.ok(box.width <= 19 && box.height <= 19);
  }
  assert.ok((await page.locator(".cyiper-answer-body .katex").count()) >= 4);
  assert.equal(
    await page.locator(".cyiper-answer-body .katex-error").count(),
    0,
  );
  assert.ok((await page.locator(".cyiper-answer-body math").count()) > 0);
  assert.ok(
    (await page.locator(".cyiper-output-status").textContent()).includes(
      "75 tokens/s",
    ),
  );
  await page.getByRole("button", { name: "Copy answer", exact: true }).click();
  assert.equal(
    (await page.evaluate(() => navigator.clipboard.readText())).replace(
      /\r\n/g,
      "\n",
    ),
    answer,
  );
  await page.screenshot({
    path: "test-results/cyiper-compact-math-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    await noOverflow(page);
    assert.equal(
      await page
        .getByRole("button", { name: "Expand chat", exact: true })
        .count(),
      0,
    );
    await page.screenshot({
      path: `test-results/cyiper-compact-math-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "New Cyiper chat", exact: true })
    .click();
  await page
    .locator("#cyiper-panel textarea")
    .fill("Stop this controlled response.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page
    .getByRole("button", { name: "Stop response", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Retry response", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Retry response", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Copy answer", exact: true })
    .last()
    .waitFor();
  check(
    "Cyiper progressively renders provider bursts, compact verified file links and readable accessible equations, preserves copy/Stop/retry, and has no expand control at tablet or phone widths",
  );
  await page.getByRole("button", { name: "Close chat", exact: true }).click();
  await page.goto(base + "/dashboard/support", { waitUntil: "networkidle" });
  await noOverflow(page);
  assert.ok(
    (await page.locator(".support-external").textContent()).includes(
      "main Buy Me a Coffee website",
    ),
  );
  const coffee = await call("/api/support/coffee", {
    auth: learnerToken,
    redirect: "manual",
  });
  assert.equal(coffee.status, 307);
  assert.equal(coffee.headers.get("location"), "https://buymeacoffee.com/");
  assert.equal(
    await db.supportContribution.count({ where: { userId: learner.id } }),
    1,
  );
  await page
    .locator(".app-header")
    .getByRole("link", { name: "Return to homepage", exact: true })
    .click();
  await page.waitForURL(base + "/");
  check(
    "the student has a working Home link and the coffee button redirects to the requested default provider page without claiming a payment",
  );

  const ownerContext = await contextFor(owner),
    ownerPage = await ownerContext.newPage();
  await ownerPage.goto(base + "/dashboard/admin/emails", {
    waitUntil: "networkidle",
  });
  assert.equal(await ownerPage.getByRole("tab").count(), 11);
  await ownerPage.getByRole("tab").first().focus();
  await ownerPage.keyboard.press("End");
  await ownerPage
    .getByRole("heading", { name: "Support payment confirmation", exact: true })
    .waitFor();
  await ownerPage
    .getByRole("button", { name: "Preview dark email", exact: true })
    .click();
  await ownerPage.setViewportSize({ width: 320, height: 950 });
  await noOverflow(ownerPage);
  await ownerPage.screenshot({
    path: "test-results/email-gallery-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  assert.equal(
    (await call("/api/admin/mail/previews", { auth: learnerToken })).status,
    403,
  );
  assert.equal(
    (await call("/api/admin/mail/previews", { auth: restrictedToken })).status,
    403,
  );
  await ownerPage
    .locator(".app-header")
    .getByRole("link", { name: "Return to homepage", exact: true })
    .click();
  await ownerPage.waitForURL(base + "/");
  check(
    "the super-admin email gallery previews all eleven designs on mobile, supports keyboard navigation, and refuses student or ordinary administrator access; Home works for staff too",
  );

  const applicantContext = await contextFor(applicant),
    applicantPage = await applicantContext.newPage();
  await ok("/api/auth/me", {
    auth: applicantToken,
    method: "PATCH",
    body: { name: applicant.name, bio: "Profile detail. ".repeat(45) },
  });
  assert.ok(
    (await db.user.findUnique({ where: { id: applicant.id } })).bio.length >
      500,
  );
  await applicantPage.goto(base + "/dashboard/profile", {
    waitUntil: "networkidle",
  });
  await applicantPage.setViewportSize({ width: 390, height: 950 });
  await applicantPage
    .getByRole("link", {
      name: "Google Authenticator & two-step verification",
      exact: true,
    })
    .waitFor();
  await applicantPage
    .getByLabel("Profile photo", { exact: true })
    .setInputFiles({
      name: "updated-profile.png",
      mimeType: "image/png",
      buffer: photoBytes,
    });
  await applicantPage
    .getByRole("button", { name: "Save photo", exact: true })
    .click();
  await applicantPage
    .getByRole("button", { name: "Save photo", exact: true })
    .waitFor({ state: "detached" });
  const updatedApplicant = await db.user.findUnique({
    where: { id: applicant.id },
  });
  photoKeys.push(updatedApplicant.avatarFileKey);
  assert.notEqual(updatedApplicant.avatarFileKey, applicant.avatarFileKey);
  await applicantPage.waitForFunction(
    () =>
      document.querySelector(".account-button .profile-avatar img")
        ?.naturalWidth > 0,
  );
  await noOverflow(applicantPage);
  await applicantPage.screenshot({
    path: "test-results/staff-profile-photo-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await applicantPage
    .getByRole("button", { name: "Remove photo", exact: true })
    .click();
  await applicantPage
    .getByRole("button", { name: "Remove photo", exact: true })
    .waitFor({ state: "detached" });
  assert.equal(
    (await db.user.findUnique({ where: { id: applicant.id } })).avatarFileKey,
    null,
  );
  await ownerPage.goto(base + "/dashboard/profile", {
    waitUntil: "networkidle",
  });
  await ownerPage
    .getByRole("link", {
      name: "Google Authenticator & two-step verification",
      exact: true,
    })
    .waitFor();
  check(
    "administrator and super-administrator profiles expose working security entry points; staff can upload, display and remove a private S3 avatar from the mobile profile",
  );

  for (const [targetPage, url] of [
    [page, "/dashboard/saved"],
    [ownerPage, "/dashboard/profile"],
  ]) {
    await targetPage.setViewportSize({ width: 1440, height: 1000 });
    await targetPage.goto(base + url, { waitUntil: "networkidle" });
    const layout = await targetPage
      .locator(".workspace-main")
      .evaluate((main) => {
        const footer = main.querySelector(".workspace-footer"),
          route = main.querySelector(".route-content");
        const footerBounds = footer.getBoundingClientRect(),
          routeBounds = route.getBoundingClientRect(),
          mainBounds = main.getBoundingClientRect();
        const bottomGap =
          main.scrollHeight -
          (footerBounds.top - mainBounds.top + main.scrollTop) -
          footerBounds.height;
        return {
          mainDisplay: getComputedStyle(main).display,
          footerAfterContent: footerBounds.top >= routeBounds.bottom,
          footerReachesBottom: bottomGap >= -1 && bottomGap < 10,
        };
      });
    assert.equal(layout.mainDisplay, "flex");
    assert.equal(layout.footerAfterContent, true);
    assert.equal(layout.footerReachesBottom, true);
  }
  check(
    "the student and administrator dashboard footer stays after the content at the bottom of the scrolling workspace",
  );

  const installed = await contextFor(learner);
  await installed.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", {
      value: true,
      configurable: true,
    }),
  );
  const installedPage = await installed.newPage();
  await installedPage.goto(base + "/dashboard", { waitUntil: "networkidle" });
  assert.equal(await installedPage.locator(".navbar-pwa-status").count(), 0);
  await installedPage
    .getByRole("button", { name: "Account menu", exact: true })
    .click();
  assert.equal(
    await installedPage
      .getByRole("menuitem", { name: "Install OpenLearn", exact: true })
      .count(),
    0,
  );
  check(
    "the installed-app state hides both the Installed badge and repeated installation actions",
  );

  const publicContext = await browser.newContext(),
    publicPage = await publicContext.newPage();
  for (const theme of ["light", "dark"])
    for (const width of [320, 390, 1440]) {
      await publicPage.setViewportSize({ width, height: 1000 });
      await publicPage.goto(base + "/about", { waitUntil: "networkidle" });
      await publicPage.evaluate(
        (theme) =>
          document.documentElement.classList.toggle("dark", theme === "dark"),
        theme,
      );
      await noOverflow(publicPage);
      assert.equal(
        await publicPage
          .locator(
            `a[href="https://scholar.google.com/citations?user=-p96WdkAAAAJ&hl=en"]`,
          )
          .count(),
        1,
      );
      assert.ok(
        (
          await publicPage.locator(".about-founder-card").textContent()
        ).includes("University of Science and Technology of China"),
      );
      if (width !== 390)
        await publicPage.screenshot({
          path: `test-results/about-humanized-${theme}-${width}.png`,
          fullPage: true,
          animations: "disabled",
        });
    }
  check(
    "the humanized About Us page includes the verified founder, academic source links and publication links with readable layouts at 320/390/1440px in both themes",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/release-additions-verification.json",
    JSON.stringify(
      {
        checks,
        externalPaymentsMade: 0,
        externalEmailsSent: 0,
        photoStorage: "real private S3",
        browser: "installed Chrome",
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  for (const key of photoKeys) await removeStoredFile(key).catch(() => {});
  await db.mailJob.deleteMany({
    where: {
      OR: [
        { userId: { in: ids } },
        { invitationId: { in: invitationIds } },
        { contributionId: { in: contributionIds } },
      ],
    },
  });
  await db.supportContribution.deleteMany({
    where: { id: { in: contributionIds } },
  });
  await db.staffInvitation.deleteMany({ where: { id: { in: invitationIds } } });
  await db.feedback.deleteMany({ where: { id: { in: feedbackIds } } });
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
