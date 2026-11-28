import { loadEnvironment } from "./lib/environment.mjs";
import { createDatabaseClient } from "./lib/database-client.js";
import { deliverMailBatch } from "./lib/mail-outbox.js";
import { deliverPushBatch } from "./lib/push-outbox.js";
import { indexKnowledgeBatch } from "./lib/knowledge.js";
import { queueAssignmentReminders } from "./lib/notifications.js";
const remote = process.argv.includes("--remote"),
  once = process.argv.includes("--once");
loadEnvironment({ local: process.argv.includes("--local"), remote });
if (remote)
  process.env.DATABASE_URL =
    process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL;
const db = createDatabaseClient();
let stopped = false;
process.on("SIGINT", () => {
  stopped = true;
});
process.on("SIGTERM", () => {
  stopped = true;
});
async function housekeeping() {
  await queueAssignmentReminders(db);
  const expired = await db.staffInvitation.findMany({
    where: { status: "pending", expiresAt: { lte: new Date() } },
    select: { id: true },
    take: 100,
  });
  if (expired.length)
    await db.$transaction(async (tx) => {
      const ids = expired.map((item) => item.id);
      await tx.staffInvitation.updateMany({
        where: { id: { in: ids }, status: "pending" },
        data: { status: "expired", encryptedToken: null },
      });
      await tx.mailJob.updateMany({
        where: { invitationId: { in: ids }, status: "queued" },
        data: { status: "cancelled" },
      });
    });
  await db.notification.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 90 * 86400000) } },
  });
  await db.deviceSubscription.deleteMany({
    where: {
      active: false,
      updatedAt: { lt: new Date(Date.now() - 90 * 86400000) },
    },
  });
  await db.mfaChallenge.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
}
async function loop(label, task, interval) {
  do {
    try {
      const result = await task();
      if (result?.sent || result?.indexed)
        console.log(`${label}: ${result.sent || result.indexed} completed.`);
    } catch (error) {
      if (once) process.exitCode = 1;
      console.error(
        `${label} is waiting for retry (${error.code || error.name || "unavailable"}).`,
      );
    }
    if (once) break;
    await new Promise((resolve) => setTimeout(resolve, interval));
  } while (!stopped);
}
try {
  console.log(
    "OpenLearn worker running: document indexing, email, native push, and reminders.",
  );
  await Promise.all([
    loop("Email", () => deliverMailBatch(db), 5000),
    loop("Push", () => deliverPushBatch(db), 3000),
    loop("Knowledge", () => indexKnowledgeBatch(db), 10000),
    loop("Maintenance", housekeeping, 60000),
  ]);
} finally {
  await db.$disconnect();
}
