import test from "node:test";
import assert from "node:assert/strict";
import {
  queueResourceMail,
  queueContactMail,
} from "../backend/lib/mail-notifications.js";
import { deliverMailBatch } from "../backend/lib/mail-outbox.js";

test("resource emails target opted-in active students and escape resource HTML", async () => {
  let audience;
  let queued;
  const tx = {
    user: {
      findMany: async (query) => {
        audience = query.where;
        return [{ id: "student", email: "student@example.test" }];
      },
    },
    mailJob: {
      createMany: async (data) => {
        queued = data;
      },
    },
  };
  await queueResourceMail(tx, {
    id: "resource",
    title: '<img src=x onerror="alert(1)">',
    description: "A useful resource.",
    status: "published",
  });
  assert.deepEqual(audience, {
    role: "student",
    status: "active",
    emailResourceUpdates: true,
  });
  assert.equal(queued.skipDuplicates, true);
  assert.equal(queued.data.length, 1);
  assert.ok(queued.data[0].html.includes("&lt;img"));
  assert.ok(!queued.data[0].html.includes('<img src=x onerror="alert(1)">'));
  assert.equal((queued.data[0].html.match(/<img\s/g) || []).length, 1);
  assert.match(queued.data[0].html, /\/brand\/openlearn-logo\.png/);
  assert.equal(queued.data[0].recipient, "student@example.test");
});
test("contact receipts do not claim delivery and missing SMTP leaves jobs queued", async () => {
  let queued;
  await queueContactMail(
    {
      user: { findMany: async () => [] },
      mailJob: {
        createMany: async (data) => {
          queued = data;
        },
      },
    },
    {
      id: "contact",
      name: "A learner",
      email: "learner@example.test",
      subject: "Student account",
      message: "Please help me sign in.",
    },
  );
  assert.ok(
    queued.data.some(
      (job) =>
        job.contactId === "contact" && job.recipient === "learner@example.test",
    ),
  );
  const result = await deliverMailBatch(
    {
      mailJob: {
        findMany: () => assert.fail("Unconfigured SMTP must not consume jobs"),
      },
    },
    { configured: false },
  );
  assert.deepEqual(result, { sent: 0, deferred: true });
});
