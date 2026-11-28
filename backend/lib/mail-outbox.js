import { randomUUID } from "node:crypto";
import { sendMail, mailConfigured } from "./mailer.js";
import { resolveQueuedMail } from "./mail-delivery-content.js";

export async function deliverMailBatch(
  db,
  { deliver = sendMail, configured = mailConfigured(), limit = 5, jobIds } = {},
) {
  if (!configured) return { sent: 0, deferred: true };
  const now = new Date();
  const eligible = {
    attempts: { lt: 5 },
    OR: [
      { status: "queued", nextAttemptAt: { lte: now } },
      { status: "processing", leaseUntil: { lt: now } },
    ],
  };
  const jobs = await db.mailJob.findMany({
    where: jobIds ? { AND: [eligible, { id: { in: jobIds } }] } : eligible,
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  for (const job of jobs) {
    const leaseId = randomUUID();
    const claimed = await db.mailJob.updateMany({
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
      const { cancelled, message } = await resolveQueuedMail(db, job);
      if (cancelled) {
        await db.mailJob.updateMany({
          where: { id: job.id, leaseId },
          data: { status: "cancelled", leaseId: null, leaseUntil: null },
        });
        continue;
      }
      if (!(await deliver(message)))
        throw Object.assign(new Error("Mail not configured"), {
          code: "setup_required",
        });
      await db.mailJob.updateMany({
        where: { id: job.id, leaseId },
        data: {
          status: "sent",
          sentAt: new Date(),
          lastError: null,
          leaseId: null,
          leaseUntil: null,
        },
      });
      sent++;
    } catch (error) {
      await db.mailJob.updateMany({
        where: { id: job.id, leaseId },
        data: {
          status: job.attempts + 1 >= 5 ? "failed" : "queued",
          nextAttemptAt: new Date(
            Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts),
          ),
          lastError: String(error.code || "delivery_failed").slice(0, 80),
          leaseId: null,
          leaseUntil: null,
        },
      });
    }
  }
  return { sent, deferred: false };
}
