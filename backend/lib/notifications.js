import { randomUUID } from "node:crypto";
import { categoryAllowed, safeNotificationHref } from "./push-security.js";
const recipientInclude = {
  notificationPreference: true,
  pushSubscriptions: {
    where: { active: true },
    select: { id: true, endpointHash: true, sessionId: true },
  },
};
export async function queueNotifications(
  tx,
  recipients,
  event,
  { onlyEndpointHash, onlySessionId } = {},
) {
  const href = safeNotificationHref(event.href);
  if (!href) throw new Error("Invalid notification destination.");
  const audience = recipients.filter(
    (user) =>
      user.status === "active" &&
      categoryAllowed(user.notificationPreference, event.category),
  );
  if (!audience.length) return [];
  const created = await tx.notification.createManyAndReturn({
    data: audience.map((user) => ({
      id: randomUUID(),
      userId: user.id,
      dedupeKey: event.key,
      category: event.category,
      title: event.title.slice(0, 180),
      body: event.body.slice(0, 500),
      href,
      resourceId: event.resourceId || null,
      noticeId: event.noticeId || null,
      relatedDueAt: event.relatedDueAt || null,
    })),
    skipDuplicates: true,
    select: { id: true, userId: true },
  });
  const jobs = created.flatMap((notification) => {
    const user = audience.find((item) => item.id === notification.userId);
    if (!user.notificationPreference?.enabled) return [];
    return (user.pushSubscriptions || [])
      .filter(
        (device) =>
          (!onlyEndpointHash || device.endpointHash === onlyEndpointHash) &&
          (!onlySessionId || device.sessionId === onlySessionId),
      )
      .map((device) => ({
        notificationId: notification.id,
        subscriptionId: device.id,
      }));
  });
  if (jobs.length)
    await tx.pushDelivery.createMany({ data: jobs, skipDuplicates: true });
  return created;
}
export async function queueUserNotification(tx, userId, event, options) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    include: recipientInclude,
  });
  return user ? queueNotifications(tx, [user], event, options) : [];
}
export async function queueResourceNotifications(
  tx,
  resource,
  { kind = "published", key } = {},
) {
  if (resource.status !== "published") return [];
  const filters = [
    {
      OR: [
        { preferredSubjectIds: { isEmpty: true } },
        { preferredSubjectIds: { has: resource.subjectId } },
      ],
    },
    {
      OR: [
        { preferredResourceTypes: { isEmpty: true } },
        { preferredResourceTypes: { has: resource.type } },
      ],
    },
  ];
  for (const field of ["educationLevel", "curriculum", "grade", "course"])
    if (resource[field])
      filters.push({ OR: [{ [field]: null }, { [field]: resource[field] }] });
  const recipients = await tx.user.findMany({
    where: { role: "student", status: "active", AND: filters },
    include: recipientInclude,
  });
  const category = resource.type === "assignment" ? "assignments" : "resources";
  return queueNotifications(tx, recipients, {
    key:
      key ||
      `resource:${resource.id}:${kind === "published" ? "published" : resource.updatedAt.toISOString()}`,
    category,
    title:
      kind === "reminder"
        ? `Assignment due soon: ${resource.title}`
        : kind === "updated"
          ? `Resource updated: ${resource.title}`
          : `New ${resource.type === "mock_exam" ? "mock exam" : resource.type === "predicted_exam" ? "predicted exam" : "learning resource"}: ${resource.title}`,
    body:
      kind === "reminder"
        ? "An assignment in your learning library is due soon."
        : "New material matches your learning preferences. Open it whenever you’re ready.",
    href: `/dashboard/library/${resource.id}`,
    resourceId: resource.id,
    relatedDueAt: kind === "reminder" ? resource.dueAt : null,
  });
}
export async function queueNoticeNotifications(tx, notice) {
  const recipients = await tx.user.findMany({
    where: { status: "active" },
    include: recipientInclude,
  });
  return queueNotifications(tx, recipients, {
    key: `notice:${notice.id}`,
    category: "announcements",
    title: notice.title,
    body: "A new announcement is available in OpenLearn.",
    href: `/dashboard#announcement-${notice.id}`,
    noticeId: notice.id,
  });
}
export async function queueCyiperReady(tx, resource) {
  if (resource.status !== "published") return;
  const recipients = await tx.user.findMany({
    where: {
      status: "active",
      bookmarks: { some: { resourceId: resource.id } },
    },
    include: recipientInclude,
  });
  return queueNotifications(tx, recipients, {
    key: `cyiper-ready:${resource.id}:${resource.indexContentHash}`,
    category: "cyiper",
    title: "Cyiper is ready to help with a saved resource",
    body: "A document in your saved collection is ready for contextual assistance.",
    href: `/dashboard/library/${resource.id}`,
    resourceId: resource.id,
  });
}
export async function queueAssignmentReminders(db) {
  const resources = await db.resource.findMany({
    where: {
      status: "published",
      type: "assignment",
      dueAt: { gt: new Date(), lte: new Date(Date.now() + 86400000) },
    },
    take: 100,
    orderBy: { dueAt: "asc" },
  });
  for (const resource of resources)
    await db.$transaction((tx) =>
      queueResourceNotifications(tx, resource, {
        kind: "reminder",
        key: `assignment-reminder:${resource.id}:${resource.dueAt.toISOString()}`,
      }),
    );
}
