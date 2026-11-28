import { prisma } from "@backend/lib/db";
import { requireRole, USER_SELECT } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { createInvitation } from "@backend/lib/invitations";
export const GET = api(async (request) => {
  await requireRole("super_admin");
  const q = new URL(request.url).searchParams.get("q")?.slice(0, 200) || "";
  const users = await prisma.user.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        }
      : {},
    select: USER_SELECT,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return privateJson({ users });
});
// Staff are created only through an invitation, profile submission, and approval.
export const POST = api(createInvitation);
