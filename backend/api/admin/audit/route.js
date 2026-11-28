import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  await requireRole("super_admin");
  return privateJson({
    logs: await prisma.auditLog.findMany({
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  });
});
