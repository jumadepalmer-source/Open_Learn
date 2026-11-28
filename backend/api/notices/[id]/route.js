import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, audit } from "@backend/lib/api";
export const DELETE = api(async (_, { params }) => {
  const user = await requireRole("super_admin");
  const id = (await params).id;
  await prisma.$transaction(async (tx) => {
    await tx.notice.delete({ where: { id } });
    await audit(tx, user, "notice.deleted", "notice", id);
  });
  return Response.json({ ok: true });
});
