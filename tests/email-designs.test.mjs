import test from "node:test";
import assert from "node:assert/strict";
import { emailPreviews } from "../backend/lib/email-previews.js";
import {
  welcomeEmail,
  contactAlertEmail,
  staffDecisionEmail,
  passwordResetEmail,
} from "../backend/lib/email-templates.js";
import { emailUrl, emailSubject } from "../backend/lib/email-layout.js";
import { safeMailMessage } from "../backend/lib/mail-message.js";
import { resolveQueuedMail } from "../backend/lib/mail-delivery-content.js";
test("every transactional flow has matching HTML and plain-text actions without live preview credentials", () => {
  const previews = emailPreviews();
  assert.equal(previews.length, 11);
  for (const preview of previews) {
    assert.match(preview.html, /<!doctype html>/i);
    assert.match(preview.html, /lang="en"/);
    assert.ok(
      preview.text.includes(preview.subject) || preview.text.length > 80,
    );
    const match = preview.html.match(
      /data-email-action="primary" href="([^"]+)"/,
    );
    assert.ok(match, preview.id);
    assert.ok(
      preview.text.includes(match[1].replaceAll("&amp;", "&")),
      preview.id,
    );
    assert.ok(!/[\r\n]/.test(preview.subject));
  }
  assert.match(
    previews.find((item) => item.id === "password-reset").html,
    /preview-only-reset/,
  );
});
test("names, contact messages, reviewer notes, and long unbroken content remain escaped email text", () => {
  const attack = '</td><img src=x onerror="alert(1)"><script>bad()</script>&';
  for (const mail of [
    welcomeEmail({ name: attack }),
    contactAlertEmail({
      name: attack,
      email: "learner@example.test",
      subject: attack,
      message: attack + "a".repeat(3000),
    }),
    staffDecisionEmail({ name: attack, approved: false, note: attack }),
  ]) {
    assert.ok(mail.html.includes("&lt;"));
    assert.ok(!mail.html.includes("<script>"));
    assert.ok(!mail.html.includes("<img src=x"));
    assert.equal((mail.html.match(/<img\s/g) || []).length, 1);
    assert.ok(mail.text.includes(attack));
  }
});
test("email actions reject executable, foreign-origin, credential-bearing, and control-character links", () => {
  const env = { APP_URL: "https://learn.example.test" };
  assert.equal(
    emailUrl("/dashboard/library?subject=physics", env),
    "https://learn.example.test/dashboard/library?subject=physics",
  );
  for (const path of [
    "javascript:alert(1)",
    "https://outside.example.test/reset",
    "//outside.example.test/reset",
    "https://a:b@learn.example.test/dashboard",
    "/\\outside.example.test",
    "/dashboard\r\nBcc:bad@example.test",
  ])
    assert.throws(() => emailUrl(path, env));
  assert.equal(emailSubject("Resource\r\nBcc: extra"), "Resource Bcc: extra");
});
test("mail header validation prevents recipient injection and keeps multipart alternatives", () => {
  assert.throws(
    () =>
      safeMailMessage({
        to: "learner@example.test\r\nBcc:other@example.test",
        subject: "Hello",
        text: "Hello",
      }),
    { code: "invalid_recipient" },
  );
  assert.throws(
    () =>
      safeMailMessage({
        to: "learner@example.test,other@example.test",
        subject: "Hello",
        text: "Hello",
      }),
    { code: "invalid_recipient" },
  );
  const mail = safeMailMessage({
    to: "learner@example.test",
    subject: "Hello\r\nworld",
    text: "Hello",
    html: "<p>Hello</p>",
  });
  assert.equal(mail.subject, "Hello world");
  assert.equal(mail.text, "Hello");
  assert.equal(mail.html, "<p>Hello</p>");
});
test("password reset email preserves its private one-time destination and expiry without changing MFA", () => {
  const token = "a".repeat(64),
    expiresAt = new Date("2026-11-28T10:30:00Z"),
    mail = passwordResetEmail({ name: "Amina", token, expiresAt });
  assert.ok(mail.html.includes(`/reset-password?token=${token}`));
  assert.ok(mail.text.includes(token));
  assert.match(mail.text, /30 minutes|UTC/);
  assert.match(mail.text, /Google Authenticator remains connected/);
});
test("queued welcomes are rebuilt with the current layout and cancelled for suspended identities", async () => {
  let user = {
    name: "Current name",
    email: "learner@example.test",
    role: "student",
    status: "active",
  };
  const db = { user: { findUnique: async () => user } };
  const job = {
    type: "welcome",
    userId: "student",
    recipient: user.email,
    html: "<p>Old design</p>",
  };
  const resolved = await resolveQueuedMail(db, job);
  assert.match(resolved.message.html, /Current name/);
  assert.match(resolved.message.html, /<!doctype html>/i);
  user = { ...user, status: "suspended" };
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
});
test("resource emails check publication and opt-in again immediately before delivery", async () => {
  const user = {
    email: "learner@example.test",
    role: "student",
    status: "active",
    emailResourceUpdates: true,
  };
  const resource = {
    id: "resource",
    status: "published",
    title: "Physics",
    description: "A current learning resource.",
    type: "notes",
  };
  const db = {
    user: { findUnique: async () => user },
    resource: { findUnique: async () => resource },
  };
  const job = {
    type: "resource",
    userId: "student",
    resourceId: resource.id,
    recipient: user.email,
  };
  assert.equal((await resolveQueuedMail(db, job)).cancelled, false);
  user.emailResourceUpdates = false;
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
  user.emailResourceUpdates = true;
  resource.status = "draft";
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
});
test("staff decision messages cannot announce access after suspension or a changed review outcome", async () => {
  const user = {
      id: "applicant",
      name: "Amina",
      email: "staff@example.test",
      status: "active",
    },
    invitation = { status: "approved", applicantId: user.id, reviewNote: null };
  const db = {
    user: { findUnique: async () => user },
    staffInvitation: { findUnique: async () => invitation },
  };
  const job = {
    type: "staff_decision",
    userId: user.id,
    invitationId: "invitation",
    recipient: user.email,
  };
  assert.match((await resolveQueuedMail(db, job)).message.text, /approved/);
  user.status = "suspended";
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
  user.status = "rejected";
  invitation.status = "rejected";
  invitation.reviewNote = "Please confirm the school.";
  const rejected = await resolveQueuedMail(db, job);
  assert.match(rejected.message.text, /Please confirm the school/);
  assert.ok(!rejected.message.text.includes("Sign in to administration"));
});
test("expired or revoked invitations cannot be emitted and an inviter must retain assigned permissions", async () => {
  const invitation = {
    status: "pending",
    email: "staff@example.test",
    expiresAt: new Date(Date.now() - 1000),
    encryptedToken: "encrypted",
    role: "admin",
    permissions: ["resources"],
    managedSubjectIds: [],
    invitedBy: { status: "active", role: "super_admin" },
  };
  const db = { staffInvitation: { findUnique: async () => invitation } },
    job = {
      type: "staff_invitation",
      recipient: invitation.email,
      invitationId: "invite",
    };
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
  invitation.expiresAt = new Date(Date.now() + 600000);
  invitation.invitedBy = {
    status: "active",
    role: "admin",
    staffPermissions: ["invitations"],
    managedSubjectIds: [],
  };
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
  invitation.status = "revoked";
  assert.equal((await resolveQueuedMail(db, job)).cancelled, true);
});
test("private contact alerts cannot be sent to a removed support recipient", async () => {
  const contact = {
    id: "contact",
    email: "learner@example.test",
    name: "Amina",
    subject: "Support",
    message: "Please help me find a resource.",
  };
  const db = {
    contactMessage: { findUnique: async () => contact },
    user: { findMany: async () => [] },
  };
  const job = {
    type: "contact",
    contactId: contact.id,
    dedupeKey: "contact:contact:staff:old",
    recipient: "former-support@example.test",
  };
  assert.equal(
    (
      await resolveQueuedMail(db, job, {
        env: { MAIL_CONTACT_RECIPIENT: "support@example.test" },
      })
    ).cancelled,
    true,
  );
  job.dedupeKey = "contact:contact:receipt";
  job.recipient = contact.email;
  assert.equal((await resolveQueuedMail(db, job)).cancelled, false);
});
