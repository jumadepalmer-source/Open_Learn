import { requirePermission, requireUser } from "@backend/lib/auth";
import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { httpError } from "@backend/lib/auth";
import { api, readJson, audit } from "@backend/lib/api";
import { queueUserNotification } from "@backend/lib/notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
import {
  canReviewFeedback,
  canDeleteFeedback,
} from "@backend/lib/feedback-permissions";
async function currentFeedbackActor(tx, user) {
  const actor = await tx.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      role: true,
      status: true,
      sessionVersion: true,
      managedSubjectIds: true,
      staffPermissions: true,
    },
  });
  if (
    !actor ||
    actor.status !== "active" ||
    actor.sessionVersion !== user.sessionVersion
  )
    throw httpError(401, "Please sign in again.");
  return actor;
}
export const PATCH = api(async (request, { params }) => {
  const user = await requirePermission("feedback");
  const id = (await params).id;
  const data = z
    .object({
      status: z.enum(["open", "resolved"]),
      adminReply: z.string().trim().max(3000).nullable().optional(),
    })
    .parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const actor = await currentFeedbackActor(tx, user);
    const item = await tx.feedback.findUnique({
      where: { id },
      include: { resource: { select: { subjectId: true } } },
    });
    if (!item) throw httpError(404, "Feedback not found.");
    if (!canReviewFeedback(actor, item))
      throw httpError(403, "You cannot review this feedback.");
    await tx.feedback.update({ where: { id }, data });
    await audit(tx, user, "feedback.reviewed", "feedback", id, data.status);
    if (data.adminReply && data.adminReply !== item.adminReply)
      await queueUserNotification(tx, item.userId, {
        key: `feedback-reply:${id}:${Date.now()}`,
        category: "account",
        title: "An administrator replied to your feedback",
        body: "Your feedback has a new response. Open OpenLearn to read it.",
        href: "/dashboard/feedback",
      });
  });
  schedulePushDelivery();
  return Response.json({ ok: true });
});
export const DELETE = api(async (request, { params }) => {
  const user = await requireUser(),
    id = (await params).id;
  const target = new URL(request.url).searchParams.get("target") || "feedback";
  if (!["feedback", "reply"].includes(target))
    throw httpError(400, "Choose feedback or response to remove.");
  await prisma.$transaction(async (tx) => {
    const actor = await currentFeedbackActor(tx, user);
    const item = await tx.feedback.findUnique({
      where: { id },
      include: { resource: { select: { subjectId: true } } },
    });
    if (!item) throw httpError(404, "Feedback not found.");
    if (target === "reply") {
      if (!canReviewFeedback(actor, item))
        throw httpError(403, "You cannot remove this administrator response.");
      await tx.feedback.update({
        where: { id },
        data: { adminReply: null, status: "open" },
      });
    } else {
      if (!canDeleteFeedback(actor, item))
        throw httpError(
          403,
          "You can only remove your own feedback or feedback you manage.",
        );
      await tx.feedback.delete({ where: { id } });
    }
    await tx.notification.deleteMany({
      where: {
        userId: item.userId,
        dedupeKey: { startsWith: `feedback-reply:${id}:` },
      },
    });
    await audit(
      tx,
      actor,
      target === "reply" ? "feedback.response_removed" : "feedback.deleted",
      "feedback",
      id,
    );
  });
  return Response.json({ ok: true });
});
