import { prisma } from "@backend/lib/db";
import { requireUser, accessibleResource } from "@backend/lib/auth";
import { api } from "@backend/lib/api";
export const POST = api(async (_, { params }) => {
  const user = await requireUser();
  const resource = await accessibleResource(user, (await params).id);
  const recent = await prisma.resourceActivity.findFirst({
    where: {
      userId: user.id,
      resourceId: resource.id,
      action: "view",
      createdAt: { gte: new Date(Date.now() - 60000) },
    },
  });
  if (!recent)
    await prisma.resourceActivity.create({
      data: { userId: user.id, resourceId: resource.id, action: "view" },
    });
  return Response.json({ ok: true });
});
