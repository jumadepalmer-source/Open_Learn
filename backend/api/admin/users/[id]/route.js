import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { requireRole, httpError, USER_SELECT } from "@backend/lib/auth";
import { STAFF_PERMISSIONS } from "@backend/lib/permissions";
import { temporaryConversations } from "@backend/lib/conversation-store";
import { api, readJson, privateJson, audit } from "@backend/lib/api";
export const PATCH = api(async (request, { params }) => {
  const actor = await requireRole("super_admin");
  const id = (await params).id;
  const data = z
    .object({
      role: z.enum(["student", "admin", "super_admin"]).optional(),
      status: z.enum(["active", "suspended"]).optional(),
      managedSubjectIds: z.array(z.string().max(100)).max(100).optional(),
      staffPermissions: z
        .array(z.enum(STAFF_PERMISSIONS))
        .min(1)
        .max(STAFF_PERMISSIONS.length)
        .optional(),
    })
    .parse(await readJson(request));
  if (actor.id === id)
    throw httpError(
      400,
      "Ask another super administrator to change your own access.",
    );
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw httpError(404, "Account not found.");
  if (["pending_review", "rejected"].includes(target.status))
    throw httpError(
      409,
      "Review this profile through Staff invitations before changing its access.",
    );
  if (target.role === "student" && data.staffPermissions)
    throw httpError(
      400,
      "Student accounts do not receive administrator permissions.",
    );
  if (data.role === "super_admin") {
    data.staffPermissions = [...STAFF_PERMISSIONS];
    data.managedSubjectIds = [];
  }
  // Google-only student identities cannot become staff through account linking.
  if (
    data.role &&
    data.role !== target.role &&
    (target.role === "student" || data.role === "student")
  )
    throw httpError(
      400,
      "Student and staff identities are separate. Create a dedicated staff account instead.",
    );
  if (
    data.managedSubjectIds &&
    (await prisma.category.count({
      where: {
        id: { in: [...new Set(data.managedSubjectIds)] },
        kind: "subject",
      },
    })) !== new Set(data.managedSubjectIds).size
  )
    throw httpError(400, "Choose valid subject assignments.");
  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id },
      data: { ...data, sessionVersion: { increment: 1 } },
      select: USER_SELECT,
    });
    await audit(
      tx,
      actor,
      "user.access_updated",
      "user",
      id,
      `${updated.email}: ${updated.role}, ${updated.status}`,
    );
    await tx.deviceSubscription.updateMany({
      where: { userId: id },
      data: { active: false },
    });
    return updated;
  });
  await temporaryConversations.purgeUser(id, user.sessionVersion);
  return privateJson({ user });
});
