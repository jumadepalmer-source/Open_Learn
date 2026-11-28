import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, readJson, audit } from "@backend/lib/api";
import { queueNoticeNotifications } from "@backend/lib/notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
export const POST = api(async (request) => {
  const user = await requireRole("super_admin");
  const data = z
    .object({
      title: z.string().trim().min(3).max(160),
      body: z.string().trim().min(5).max(3000),
    })
    .parse(await readJson(request));
  const notice = await prisma.$transaction(async (tx) => {
    const item = await tx.notice.create({
      data: { ...data, authorId: user.id },
    });
    await audit(tx, user, "notice.published", "notice", item.id, item.title);
    await queueNoticeNotifications(tx, item);
    return item;
  });
  schedulePushDelivery();
  return Response.json({ notice }, { status: 201 });
});
