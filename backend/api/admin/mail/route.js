import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { mailConfigured, mailProvider } from "@backend/lib/mailer";
import { verifyMailConnection } from "@backend/lib/mailer";
import { z } from "zod";
export const GET = api(async (request) => {
  await requireRole("super_admin");
  const params = new URL(request.url).searchParams;
  const filter = z
    .enum(["all", "queued", "processing", "sent", "failed", "cancelled"])
    .parse(params.get("status") || "all");
  const cursor = params.get("cursor")?.slice(0, 100);
  const [queued, sent, failed] = await Promise.all([
    prisma.mailJob.count({
      where: { status: { in: ["queued", "processing"] } },
    }),
    prisma.mailJob.count({ where: { status: "sent" } }),
    prisma.mailJob.count({ where: { status: "failed" } }),
  ]);
  const jobs = await prisma.mailJob.findMany({
    where: filter === "all" ? {} : { status: filter },
    select: {
      id: true,
      type: true,
      recipient: true,
      subject: true,
      status: true,
      attempts: true,
      nextAttemptAt: true,
      lastError: true,
      sentAt: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 21,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = jobs.length > 20;
  if (hasMore) jobs.pop();
  const connection =
    params.get("verify") === "1" ? await verifyMailConnection() : null;
  return privateJson({
    configured: mailConfigured(),
    provider: mailProvider(),
    queued,
    sent,
    failed,
    jobs,
    nextCursor: hasMore ? jobs.at(-1).id : null,
    ...(connection ? { connection } : {}),
  });
});
