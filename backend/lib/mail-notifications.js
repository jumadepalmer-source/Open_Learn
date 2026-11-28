import { createHash } from "node:crypto";
import { renderTransactionalEmail } from "./email-layout.js";
import {
  welcomeEmail,
  resourcePublishedEmail,
  contactReceiptEmail,
  contactAlertEmail,
} from "./email-templates.js";

// Kept for the small number of callers that compose their own transactional copy.
export function mailContent(title, body, path, button) {
  return renderTransactionalEmail({
    title,
    paragraphs: String(body).split(/\r?\n\r?\n/),
    action: { href: path, label: button },
  });
}
export async function queueStudentWelcome(tx, user) {
  const now = new Date();
  const first = await tx.user.updateMany({
    where: {
      id: user.id,
      role: "student",
      status: "active",
      firstSignedInAt: null,
    },
    data: {
      firstSignedInAt: now,
      welcomeEmailQueuedAt: now,
      emailVerifiedAt: now,
      lastSignInAt: now,
    },
  });
  if (!first.count) return false;
  await tx.mailJob.createMany({
    data: [
      {
        dedupeKey: `student-welcome:${user.id}`,
        type: "welcome",
        userId: user.id,
        recipient: user.email,
        ...welcomeEmail(user),
      },
    ],
    skipDuplicates: true,
  });
  return true;
}
export async function queueResourceMail(tx, resource) {
  if (resource.status !== "published") return;
  const students = await tx.user.findMany({
    where: { role: "student", status: "active", emailResourceUpdates: true },
    select: { id: true, email: true },
  });
  if (!students.length) return;
  const message = resourcePublishedEmail(resource);
  await tx.mailJob.createMany({
    data: students.map((student) => ({
      dedupeKey: `resource:${resource.id}:${student.id}`,
      type: "resource",
      recipient: student.email,
      userId: student.id,
      resourceId: resource.id,
      ...message,
    })),
    skipDuplicates: true,
  });
}
export async function queueContactMail(tx, contact) {
  const data = [
    {
      dedupeKey: `contact:${contact.id}:receipt`,
      type: "contact",
      recipient: contact.email,
      contactId: contact.id,
      ...contactReceiptEmail(contact),
    },
  ];
  const configured = (process.env.MAIL_CONTACT_RECIPIENT || "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  const recipients = configured.length
    ? configured
    : (
        await tx.user.findMany({
          where: { role: "super_admin", status: "active" },
          select: { email: true },
        })
      )
        .map((user) => user.email)
        .filter((value) => !/\.(local|test)$/i.test(value));
  const alert = contactAlertEmail(contact);
  for (const email of new Set(recipients))
    data.push({
      dedupeKey: `contact:${contact.id}:staff:${createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24)}`,
      type: "contact",
      recipient: email,
      contactId: contact.id,
      ...alert,
    });
  await tx.mailJob.createMany({ data, skipDuplicates: true });
}
