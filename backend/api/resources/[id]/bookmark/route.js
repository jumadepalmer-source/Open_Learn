import { prisma } from "@backend/lib/db";
import { requireRole, accessibleResource } from "@backend/lib/auth";
import { api } from "@backend/lib/api";
export const PUT = api(async (_, { params }) => {
  const user = await requireRole("student");
  const resource = await accessibleResource(user, (await params).id);
  const key = { userId: user.id, resourceId: resource.id };
  await prisma.bookmark.upsert({
    where: { userId_resourceId: key },
    create: key,
    update: {},
  });
  return Response.json({ bookmarked: true });
});
export const DELETE = api(async (_, { params }) => {
  const user = await requireRole("student");
  await prisma.bookmark.deleteMany({
    where: { userId: user.id, resourceId: (await params).id },
  });
  return Response.json({ bookmarked: false });
});
