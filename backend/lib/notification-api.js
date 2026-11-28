import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "./db.js";
import { requireUser, httpError } from "./auth.js";
import { api, readJson, privateJson } from "./api.js";
import { NOTIFICATION_CATEGORIES } from "../../shared/learning.mjs";
import {
  deviceLabel,
  endpointHash,
  pushConfigured,
  sealSubscription,
  subscriptionInput,
} from "./push-security.js";
import { queueUserNotification } from "./notifications.js";
import { queueActivityNotification } from "./activity-notifications.js";
import { schedulePushDelivery } from "./schedule-push.js";
import { hit, clientAddress, tooManyAttempts } from "./rateLimit.js";
const defaults = {
  enabled: false,
  resources: true,
  announcements: true,
  assignments: true,
  account: true,
  cyiper: true,
  uploads: true,
  downloads: true,
  app: true,
};
export const listNotifications = api(async (request) => {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const cursor = params.get("cursor")?.slice(0, 100);
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        category: true,
        title: true,
        body: true,
        href: true,
        readAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 21,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const more = items.length > 20;
  if (more) items.pop();
  return privateJson({
    items,
    unread,
    nextCursor: more ? items.at(-1).id : null,
  });
});
export const markNotificationRead = api(async (request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const changed = await prisma.notification.updateMany({
    where: { id, userId: user.id },
    data: { readAt: new Date() },
  });
  if (!changed.count) throw httpError(404, "This notification is unavailable.");
  return privateJson({ ok: true });
});
export const markAllNotificationsRead = api(async () => {
  const user = await requireUser();
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return privateJson({ ok: true });
});
export const notificationSettings = api(async () => {
  const user = await requireUser();
  const [preference, devices] = await Promise.all([
    prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
    prisma.deviceSubscription.findMany({
      where: { userId: user.id, active: true },
      select: { id: true, deviceLabel: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  return privateJson({
    preferences: preference
      ? Object.fromEntries(
          Object.keys(defaults).map((key) => [key, preference[key]]),
        )
      : defaults,
    devices,
    configured: pushConfigured(),
    publicKey: pushConfigured() ? process.env.VAPID_PUBLIC_KEY : null,
  });
});
export const updateNotificationSettings = api(async (request) => {
  const user = await requireUser();
  const fields = Object.fromEntries(
    ["enabled", ...Object.keys(NOTIFICATION_CATEGORIES)].map((key) => [
      key,
      z.boolean().optional(),
    ]),
  );
  const values = z
    .object(fields)
    .strict()
    .parse(await readJson(request, 4096));
  await prisma.$transaction(async (tx) => {
    await tx.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...values },
      update: values,
    });
    if (values.enabled === false) {
      await tx.deviceSubscription.updateMany({
        where: { userId: user.id },
        data: { active: false },
      });
      await tx.pushDelivery.updateMany({
        where: { notification: { userId: user.id }, status: "queued" },
        data: { status: "cancelled" },
      });
    }
  });
  return privateJson({ ok: true });
});
export const registerSubscription = api(async (request) => {
  const user = await requireUser();
  if (!pushConfigured())
    throw httpError(
      503,
      "Desktop notifications are awaiting platform configuration.",
    );
  const limit = hit(`push-register:${user.id}`, { max: 20, windowMs: 600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { subscription } = z
    .object({ subscription: subscriptionInput })
    .strict()
    .parse(await readJson(request, 10000));
  if (subscription.expirationTime && subscription.expirationTime <= Date.now())
    throw httpError(
      400,
      "This browser subscription has expired. Enable notifications again.",
    );
  const hash = endpointHash(subscription.endpoint);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id} FOR UPDATE`;
    const old = await tx.deviceSubscription.findUnique({
      where: { endpointHash: hash },
    });
    if (old?.active && old.userId !== user.id)
      throw httpError(
        409,
        "This browser subscription belongs to a previous account. Refresh its registration.",
      );
    if (
      (!old?.active || old.userId !== user.id) &&
      (await tx.deviceSubscription.count({
        where: { userId: user.id, active: true },
      })) >= 10
    )
      throw httpError(
        400,
        "You have several devices registered. Remove an old device before adding another.",
      );
    const id = old?.id || randomUUID();
    if (old && old.userId !== user.id)
      await tx.pushDelivery.deleteMany({ where: { subscriptionId: old.id } });
    const device = await tx.deviceSubscription.upsert({
      where: { endpointHash: hash },
      create: {
        id,
        userId: user.id,
        endpointHash: hash,
        encryptedSubscription: sealSubscription(subscription, id),
        sessionId: user.sessionId,
        deviceLabel: deviceLabel(request.headers.get("user-agent")),
        active: true,
      },
      update: {
        userId: user.id,
        encryptedSubscription: sealSubscription(subscription, id),
        sessionId: user.sessionId,
        deviceLabel: deviceLabel(request.headers.get("user-agent")),
        active: true,
      },
    });
    await tx.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, enabled: true },
      update: { enabled: true },
    });
    return {
      id: device.id,
      deviceLabel: device.deviceLabel,
      endpointHash: hash,
    };
  });
  return privateJson({ active: true, ...result }, { status: 201 });
});
export const checkSubscription = api(async (request) => {
  const user = await requireUser();
  const { endpointHash: hash } = z
    .object({ endpointHash: z.string().regex(/^[a-f0-9]{64}$/) })
    .parse(await readJson(request, 4096));
  const device = await prisma.deviceSubscription.findFirst({
    where: { userId: user.id, endpointHash: hash, active: true },
    select: { id: true, deviceLabel: true },
  });
  if (device)
    await prisma.deviceSubscription.update({
      where: { id: device.id },
      data: { sessionId: user.sessionId },
    });
  return privateJson({ active: !!device, device });
});
export const removeSubscription = api(async (request) => {
  const user = await requireUser();
  const data = z
    .object({
      id: z.string().max(100).optional(),
      endpointHash: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .refine((value) => !!value.id || !!value.endpointHash)
    .parse(await readJson(request, 4096));
  await prisma.deviceSubscription.updateMany({
    where: {
      userId: user.id,
      ...(data.id ? { id: data.id } : { endpointHash: data.endpointHash }),
    },
    data: { active: false },
  });
  return privateJson({ ok: true });
});
export const testPushNotification = api(async (request) => {
  const user = await requireUser();
  if (!pushConfigured())
    throw httpError(
      503,
      "Desktop notifications are awaiting platform configuration.",
    );
  const limit = hit(`push-test:${user.id}`, { max: 5, windowMs: 3600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { endpointHash: hash } = z
    .object({ endpointHash: z.string().regex(/^[a-f0-9]{64}$/) })
    .parse(await readJson(request, 4096));
  const device = await prisma.deviceSubscription.findFirst({
    where: { userId: user.id, endpointHash: hash, active: true },
  });
  if (!device)
    throw httpError(
      400,
      "Enable notifications on this device before sending a test.",
    );
  const result = await prisma.$transaction((tx) =>
    queueUserNotification(
      tx,
      user.id,
      {
        key: `push-test:${randomUUID()}`,
        category: "test",
        title: "Your OpenLearn test notification",
        body: "This test uses the backend and browser push service.",
        href: "/dashboard/profile#notifications",
      },
      { onlyEndpointHash: hash },
    ),
  );
  if (!result.length)
    throw httpError(
      409,
      "Your notification settings changed. Enable this device and try again.",
    );
  schedulePushDelivery();
  return privateJson(
    { queued: true, notificationId: result[0].id },
    { status: 202 },
  );
});
export const notifyAppActivity = api(async (request) => {
  const user = await requireUser();
  const data = z
    .object({ event: z.literal("app_installed") })
    .strict()
    .parse(await readJson(request, 1024));
  const limit = hit(`push-activity:${user.id}`, { max: 5, windowMs: 3600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const result = await prisma.$transaction((tx) =>
    queueActivityNotification(tx, user.id, data.event, {
      sessionId: user.sessionId,
    }),
  );
  schedulePushDelivery();
  return privateJson({ queued: !!result.length }, { status: 202 });
});
export const notificationDeliveryStatus = api(async (request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  if (
    !(await prisma.notification.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    }))
  )
    throw httpError(404, "This notification is unavailable.");
  const jobs = await prisma.pushDelivery.findMany({
    where: { notificationId: id },
    select: { status: true, acceptedAt: true, receivedAt: true },
  });
  return privateJson({
    queued: jobs.filter((job) => ["queued", "processing"].includes(job.status))
      .length,
    accepted: jobs.filter((job) => !!job.acceptedAt).length,
    received: jobs.filter((job) => !!job.receivedAt).length,
    failed: jobs.filter((job) => job.status === "failed").length,
    cancelled: jobs.filter((job) => job.status === "cancelled").length,
  });
});
export const acknowledgePushReceipt = api(async (request) => {
  const limit = hit(`push-receipt:${clientAddress(request)}`, {
    max: 120,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { id, token } = z
    .object({
      id: z.string().min(1).max(100),
      token: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .parse(await readJson(request, 4096));
  await prisma.pushDelivery.updateMany({
    where: { id, receiptHash: endpointHash(token), receivedAt: null },
    data: { receivedAt: new Date() },
  });
  return privateJson({ ok: true }, { status: 202 });
});
