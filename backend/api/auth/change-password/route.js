import { z } from "zod";
import { prisma } from "@backend/lib/db";
import {
  createSession,
  requireRole,
  STAFF_ROLES,
  verifyPassword,
  hashPassword,
  httpError,
} from "@backend/lib/auth";
import { api, readJson, audit } from "@backend/lib/api";
import { passwordInput } from "@backend/lib/validation";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
export const POST = api(async (request) => {
  const user = await requireRole(...STAFF_ROLES);
  const limit = hit(`password-change:${user.id}`, { max: 5, windowMs: 600000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const data = z
    .object({
      currentPassword: z.string().min(1).max(100),
      password: passwordInput,
    })
    .parse(await readJson(request, 4096));
  const record = await prisma.user.findUnique({ where: { id: user.id } });
  if (
    !record.passwordHash ||
    !(await verifyPassword(data.currentPassword, record.passwordHash))
  )
    throw httpError(400, "Your current password is incorrect.");
  const passwordHash = await hashPassword(data.password);
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.user.update({
      where: { id: user.id, sessionVersion: user.sessionVersion },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
        mfaPendingSecret: null,
        mfaPendingExpiresAt: null,
      },
    });
    await audit(tx, user, "user.password_changed", "user", user.id);
    return result;
  });
  await createSession(updated, { mfaVerified: !!user.mfaEnabledAt });
  return Response.json({ ok: true });
});
