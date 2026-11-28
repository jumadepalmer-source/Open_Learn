import {
  requireRole,
  STAFF_ROLES,
  USER_SELECT,
  httpError,
} from "@backend/lib/auth";
import { api, privateJson, readFormData } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import {
  MAX_PROFILE_PHOTO,
  storeProfilePhoto,
  profilePhotoUrl,
  discardProfilePhoto,
} from "@backend/lib/profile-photos";
export const POST = api(async (request) => {
  const actor = await requireRole(...STAFF_ROLES);
  const rate = hit(`profile-photo:${actor.id}`, { max: 10, windowMs: 600000 });
  if (!rate.allowed) return tooManyAttempts(rate.retryAfter);
  const form = await readFormData(request, MAX_PROFILE_PHOTO + 16384);
  const stored = await storeProfilePhoto(form.get("photo"));
  let oldKey, user;
  try {
    user = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${actor.id} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: actor.id } });
      if (
        !current ||
        current.status !== "active" ||
        current.sessionVersion !== actor.sessionVersion ||
        !STAFF_ROLES.includes(current.role)
      )
        throw httpError(403, "Your access changed. Please sign in again.");
      oldKey = current.avatarFileKey;
      return tx.user.update({
        where: { id: actor.id },
        data: {
          avatarFileKey: stored.fileKey,
          avatarUrl: profilePhotoUrl(actor.id),
        },
        select: USER_SELECT,
      });
    });
  } catch (error) {
    await discardProfilePhoto(stored.fileKey);
    throw error;
  }
  await discardProfilePhoto(oldKey);
  return privateJson({ user });
});
export const DELETE = api(async () => {
  const actor = await requireRole(...STAFF_ROLES);
  let oldKey;
  const user = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${actor.id} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: actor.id } });
    if (
      !current ||
      current.status !== "active" ||
      current.sessionVersion !== actor.sessionVersion ||
      !STAFF_ROLES.includes(current.role)
    )
      throw httpError(403, "Your access changed. Please sign in again.");
    oldKey = current.avatarFileKey;
    return tx.user.update({
      where: { id: actor.id },
      data: { avatarFileKey: null, avatarUrl: null },
      select: USER_SELECT,
    });
  });
  await discardProfilePhoto(oldKey);
  return privateJson({ user });
});
