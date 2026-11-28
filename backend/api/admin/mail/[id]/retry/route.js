import { prisma } from "@backend/lib/db";
import { requireRole, httpError } from "@backend/lib/auth";
import { api, privateJson, audit } from "@backend/lib/api";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
export const POST = api(async (request, context) => {
  const user = await requireRole("super_admin");
  const limit = hit(`mail-retry:${user.id}`, { max: 20, windowMs: 600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { id } = await context.params;
  await prisma.$transaction(async (tx) => {
    const result = await tx.mailJob.updateMany({
      where: { id, status: "failed" },
      data: {
        status: "queued",
        attempts: 0,
        nextAttemptAt: new Date(),
        leaseId: null,
        leaseUntil: null,
        lastError: null,
      },
    });
    if (!result.count)
      throw httpError(
        409,
        "Only failed messages can be retried. Refresh the delivery list.",
      );
    await audit(
      tx,
      user,
      "mail_retry_queued",
      "mail",
      id,
      "Administrator requested another delivery attempt",
    );
  });
  scheduleMailDelivery();
  return privateJson({ queued: true });
});
