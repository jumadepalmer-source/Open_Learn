import test from "node:test";
import assert from "node:assert/strict";
import {
  activityEvent,
  queueActivityNotification,
} from "../backend/lib/activity-notifications.js";
import {
  nativeNotificationPreview,
  notificationResourceAllowed,
  categoryAllowed,
} from "../backend/lib/push-security.js";

test("activity alerts cannot contain conversation text, filenames or session credentials; downloads and installation deduplicate retries", () => {
  const context = {
    sessionId: "private-session-value",
    messageId: "private-message-id",
    feedbackId: "private-feedback-id",
    resource: {
      id: "resource-one",
      updatedAt: new Date(0),
      title: "Secret resource",
      fileName: "secret-file.docx",
    },
    now: 60001,
  };
  for (const kind of [
    "signed_in",
    "file_uploaded",
    "download_ready",
    "cyiper_replied",
    "app_installed",
    "feedback_submitted",
  ]) {
    const event = activityEvent(kind, context),
      json = JSON.stringify(event);
    for (const privateText of [
      context.sessionId,
      context.messageId,
      context.feedbackId,
      context.resource.title,
      context.resource.fileName,
    ])
      assert.ok(!json.includes(privateText));
    const preview = nativeNotificationPreview({
      ...event,
      dedupeKey: event.key,
      title: "Sensitive user text",
      body: "Sensitive conversation text",
    });
    assert.ok(!JSON.stringify(preview).includes("Sensitive"));
    assert.equal(
      categoryAllowed({ [event.category]: false }, event.category),
      false,
    );
  }
  assert.equal(
    activityEvent("download_ready", context).key,
    activityEvent("download_ready", { ...context, now: 119999 }).key,
  );
  assert.notEqual(
    activityEvent("download_ready", context).key,
    activityEvent("download_ready", { ...context, now: 120001 }).key,
  );
  assert.equal(
    activityEvent("app_installed", context).key,
    activityEvent("app_installed", context).key,
  );
  assert.throws(() => activityEvent("custom", context));
});

test("private action pushes reach only the originating login session while sign-in alerts reach the account's registered devices", async () => {
  let jobs = [];
  const fixture = {
    id: "learner",
    status: "active",
    notificationPreference: { enabled: true, cyiper: true },
    pushSubscriptions: [
      { id: "this-device", sessionId: "session-one" },
      { id: "another-device", sessionId: "session-two" },
    ],
  };
  const tx = {
    user: { findUnique: async () => fixture },
    notification: {
      createManyAndReturn: async ({ data }) =>
        data.map((row) => ({ id: row.id, userId: row.userId })),
    },
    pushDelivery: {
      createMany: async ({ data }) => {
        jobs = data;
      },
    },
  };
  for (const kind of ["cyiper_replied", "download_ready", "app_installed"]) {
    await queueActivityNotification(tx, fixture.id, kind, {
      sessionId: "session-one",
      messageId: "message",
      resource: { id: "resource" },
    });
    assert.deepEqual(
      jobs.map((job) => job.subscriptionId),
      ["this-device"],
    );
  }
  await queueActivityNotification(tx, fixture.id, "signed_in", {
    sessionId: "new-session",
  });
  assert.equal(jobs.length, 2);
  assert.throws(() =>
    queueActivityNotification(tx, fixture.id, "cyiper_replied", {
      messageId: "message",
    }),
  );
});

test("queued action delivery rechecks resource publication, download access, staff scope and deleted materials", () => {
  const resource = {
    status: "published",
    fileKey: "private-key",
    subjectId: "physics",
    allowDownload: true,
  };
  const student = { role: "student" },
    staff = {
      role: "admin",
      staffPermissions: ["resources"],
      managedSubjectIds: ["physics"],
    };
  const event = activityEvent("cyiper_replied", { messageId: "message" });
  assert.ok(
    notificationResourceAllowed({
      category: "cyiper",
      href: event.href,
      dedupeKey: event.key,
    }),
  );
  assert.equal(
    notificationResourceAllowed({
      category: "cyiper",
      href: event.href,
      dedupeKey: "cyiper-ready:deleted",
    }),
    false,
  );
  assert.ok(
    notificationResourceAllowed({
      category: "downloads",
      resource,
      user: student,
    }),
  );
  assert.equal(
    notificationResourceAllowed({
      category: "downloads",
      resource: { ...resource, allowDownload: false },
      user: student,
    }),
    false,
  );
  assert.equal(
    notificationResourceAllowed({
      category: "downloads",
      resource: { ...resource, status: "archived" },
      user: student,
    }),
    false,
  );
  assert.ok(
    notificationResourceAllowed({
      category: "uploads",
      resource: { ...resource, status: "draft" },
      user: staff,
    }),
  );
  assert.equal(
    notificationResourceAllowed({
      category: "uploads",
      resource,
      user: { ...staff, managedSubjectIds: ["maths"] },
    }),
    false,
  );
  assert.equal(
    notificationResourceAllowed({
      category: "uploads",
      resource,
      user: { ...staff, staffPermissions: ["feedback"] },
    }),
    false,
  );
  for (const category of ["uploads", "downloads", "resources", "assignments"])
    assert.equal(
      notificationResourceAllowed({ category, resource: null, user: staff }),
      false,
    );
});
