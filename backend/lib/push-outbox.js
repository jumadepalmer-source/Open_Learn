import * as webpush from "web-push";
import { randomUUID } from "node:crypto";
import {
  categoryAllowed,
  endpointHash,
  openSubscription,
  pushConfigured,
  pushReceiptToken,
  safeNotificationHref,
  notificationResourceAllowed,
  nativeNotificationPreview,
} from "./push-security.js";
export async function deliverPushBatch(
  db,
  {
    send = webpush.sendNotification.bind(webpush),
    configured = pushConfigured(),
    limit = 10,
    jobIds,
  } = {},
) {
  if (!configured) return { sent: 0, deferred: true };
  const eligible = {
    attempts: { lt: 5 },
    OR: [
      { status: "queued", nextAttemptAt: { lte: new Date() } },
      { status: "processing", leaseUntil: { lt: new Date() } },
    ],
  };
  const jobs = await db.pushDelivery.findMany({
    where: jobIds ? { AND: [eligible, { id: { in: jobIds } }] } : eligible,
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  for (const job of jobs) {
    const leaseId = randomUUID();
    const claimed = await db.pushDelivery.updateMany({
      where: { id: job.id, ...eligible },
      data: {
        status: "processing",
        leaseId,
        leaseUntil: new Date(Date.now() + 120000),
        attempts: { increment: 1 },
      },
    });
    if (!claimed.count) continue;
    try {
      const current = await db.pushDelivery.findUnique({
        where: { id: job.id },
        include: {
          subscription: true,
          notification: {
            include: {
              user: { include: { notificationPreference: true } },
              resource: {
                select: {
                  status: true,
                  dueAt: true,
                  fileKey: true,
                  allowDownload: true,
                  subjectId: true,
                },
              },
              notice: { select: { id: true } },
            },
          },
        },
      });
      const { notification, subscription } = current;
      const preference = notification.user.notificationPreference;
      const unavailableResource = !notificationResourceAllowed(notification);
      const changedDeadline =
        notification.relatedDueAt &&
        notification.relatedDueAt.getTime() !==
          notification.resource?.dueAt?.getTime();
      const cancelled =
        !subscription.active ||
        subscription.userId !== notification.userId ||
        notification.user.status !== "active" ||
        !preference?.enabled ||
        !categoryAllowed(preference, notification.category) ||
        unavailableResource ||
        changedDeadline ||
        (notification.category === "announcements" && !notification.notice) ||
        !safeNotificationHref(notification.href);
      if (cancelled) {
        await db.pushDelivery.updateMany({
          where: { id: job.id, leaseId },
          data: { status: "cancelled", leaseId: null, leaseUntil: null },
        });
        continue;
      }
      const token = pushReceiptToken(job.id);
      await db.pushDelivery.updateMany({
        where: { id: job.id, leaseId },
        data: { receiptHash: endpointHash(token) },
      });
      const payload = {
        id: notification.id,
        deliveryId: job.id,
        receiptToken: token,
        ...nativeNotificationPreview(notification),
        href: notification.href,
        category: notification.category,
        timestamp: new Date(notification.createdAt).getTime(),
      };
      await send(
        openSubscription(subscription.encryptedSubscription, subscription.id),
        JSON.stringify(payload),
        {
          TTL: 3600,
          urgency: "normal",
          timeout: 15000,
          vapidDetails: {
            subject: process.env.VAPID_SUBJECT,
            publicKey: process.env.VAPID_PUBLIC_KEY,
            privateKey: process.env.VAPID_PRIVATE_KEY,
          },
        },
      );
      await db.pushDelivery.updateMany({
        where: { id: job.id, leaseId },
        data: {
          status: "sent",
          acceptedAt: new Date(),
          lastError: null,
          leaseId: null,
          leaseUntil: null,
        },
      });
      sent++;
    } catch (error) {
      const expired = [404, 410].includes(error.statusCode);
      if (expired)
        await db.deviceSubscription.updateMany({
          where: { id: job.subscriptionId },
          data: { active: false },
        });
      await db.pushDelivery.updateMany({
        where: { id: job.id, leaseId },
        data: {
          status: expired
            ? "cancelled"
            : job.attempts + 1 >= 5
              ? "failed"
              : "queued",
          nextAttemptAt: new Date(
            Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts),
          ),
          lastError: expired
            ? "subscription_expired"
            : error.statusCode
              ? `push_${Number(error.statusCode) || "rejected"}`
              : "push_connection",
          leaseId: null,
          leaseUntil: null,
        },
      });
    }
  }
  return { sent, deferred: false };
}
