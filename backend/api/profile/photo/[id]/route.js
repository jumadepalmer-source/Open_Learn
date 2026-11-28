import { requireUser, httpError } from "@backend/lib/auth";
import { hasPermission } from "@backend/lib/permissions";
import { api } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { readStoredFile } from "@backend/lib/storage";
export const GET = api(async (request, { params }) => {
  const actor = await requireUser(),
    id = (await params).id;
  if (id.length > 100 || !/^[a-zA-Z0-9-]+$/.test(id))
    throw httpError(404, "Photo not found.");
  if (actor.id !== id && actor.role !== "super_admin") {
    if (
      !hasPermission(actor, "invitations") ||
      !(await prisma.staffInvitation.findFirst({
        where: { applicantId: id, invitedById: actor.id },
      }))
    )
      throw httpError(403, "This profile photo is private.");
  }
  const user = await prisma.user.findUnique({
    where: { id },
    select: { avatarFileKey: true },
  });
  if (!user?.avatarFileKey) throw httpError(404, "Photo not found.");
  return new Response(await readStoredFile(user.avatarFileKey), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
