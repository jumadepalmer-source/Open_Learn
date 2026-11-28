import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { hashPassword, httpError, isStaff } from "@backend/lib/auth";
import { api, readJson } from "@backend/lib/api";
import { passwordInput } from "@backend/lib/validation";
import { hit, clientAddress, tooManyAttempts } from "@backend/lib/rateLimit";
import { temporaryConversations } from "@backend/lib/conversation-store";
export const POST = api(async (request) => {
  const limit = hit(`reset-submit:${clientAddress(request)}`, {
    max: 10,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { token, password } = z
    .object({
      token: z.string().regex(/^[a-f0-9]{64}$/),
      password: passwordInput,
    })
    .parse(await readJson(request, 4096));
  const passwordHash = await hashPassword(password);
  const userId = await prisma.$transaction(async (tx) => {
    const reset = await tx.passwordReset.findUnique({
      where: { tokenHash: createHash("sha256").update(token).digest("hex") },
      include: { user: true },
    });
    if (
      !reset ||
      reset.expiresAt < new Date() ||
      !isStaff(reset.user) ||
      reset.user.status !== "active"
    )
      throw httpError(400, "This reset link is invalid or has expired.");
    const consumed = await tx.passwordReset.deleteMany({
      where: { id: reset.id },
    });
    if (!consumed.count)
      throw httpError(400, "This reset link has already been used.");
    const updated = await tx.user.update({
      where: { id: reset.userId },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
        mfaPendingSecret: null,
        mfaPendingExpiresAt: null,
      },
    });
    await tx.passwordReset.deleteMany({ where: { userId: reset.userId } });
    await tx.deviceSubscription.updateMany({
      where: { userId: reset.userId },
      data: { active: false },
    });
    return { id: reset.userId, sessionVersion: updated.sessionVersion };
  });
  await temporaryConversations.purgeUser(userId.id, userId.sessionVersion);
  return Response.json({ ok: true });
});
