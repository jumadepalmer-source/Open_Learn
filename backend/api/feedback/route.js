import { z } from "zod";
import { prisma } from "@backend/lib/db";
import {
  requireUser,
  requireRole,
  accessibleResource,
  isStaff,
  resourceScope,
} from "@backend/lib/auth";
import { api, readJson, privateJson } from "@backend/lib/api";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import { hasPermission } from "@backend/lib/permissions";
import { queueActivityNotification } from "@backend/lib/activity-notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
import {
  canReviewFeedback,
  canDeleteFeedback,
} from "@backend/lib/feedback-permissions";
export const GET = api(async () => {
  const user = await requireUser();
  const where = hasPermission(user, "feedback")
    ? user.role === "admin" && user.managedSubjectIds.length
      ? {
          OR: [
            { resource: resourceScope(user) },
            { resourceId: null },
            { userId: user.id },
          ],
        }
      : {}
    : { userId: user.id };
  const feedback = await prisma.feedback.findMany({
    where,
    include: {
      user: { select: { name: true } },
      resource: { select: { title: true, subjectId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return privateJson({
    feedback: feedback.map((item) => ({
      ...item,
      canReview: canReviewFeedback(user, item),
      canDelete: canDeleteFeedback(user, item),
    })),
  });
});
export const POST = api(async (request) => {
  const user = await requireRole("student");
  const limit = hit(`feedback:${user.id}`, { max: 20, windowMs: 3600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const data = z
    .object({
      resourceId: z.string().max(100).nullable().optional(),
      kind: z.enum(["feedback", "issue", "rating"]).default("feedback"),
      message: z
        .string()
        .trim()
        .min(5, "Please add a little more detail.")
        .max(3000),
      rating: z.number().int().min(1).max(5).nullable().optional(),
    })
    .parse(await readJson(request));
  if (data.resourceId) await accessibleResource(user, data.resourceId);
  const feedback = await prisma.$transaction(async (tx) => {
    const saved = await tx.feedback.create({
      data: { ...data, userId: user.id },
    });
    await queueActivityNotification(tx, user.id, "feedback_submitted", {
      feedbackId: saved.id,
      sessionId: user.sessionId,
    });
    return saved;
  });
  schedulePushDelivery();
  return privateJson({ feedback }, { status: 201 });
});
