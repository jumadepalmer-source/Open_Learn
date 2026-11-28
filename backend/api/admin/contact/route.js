import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  await requireRole("super_admin");
  return privateJson({
    messages: await prisma.contactMessage.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 50,
    }),
  });
});
