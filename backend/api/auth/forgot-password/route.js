import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import { api, readJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { isStaff } from "@backend/lib/auth";
import { sendMail, mailConfigured } from "@backend/lib/mailer";
import { hit, clientAddress, tooManyAttempts } from "@backend/lib/rateLimit";
import { passwordResetEmail } from "@backend/lib/email-templates";
export const POST = api(async (request) => {
  const limit = hit(`reset:${clientAddress(request)}`, {
    max: 5,
    windowMs: 3600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { email } = z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(200)
        .transform((s) => s.toLowerCase()),
    })
    .parse(await readJson(request, 4096));
  const user = await prisma.user.findUnique({ where: { email } });
  if (
    user &&
    isStaff(user) &&
    user.status === "active" &&
    mailConfigured() &&
    process.env.APP_URL
  ) {
    const token = randomBytes(32).toString("hex");
    const reset = await prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + 1800000),
      },
    });
    try {
      const accepted = await sendMail({
        to: user.email,
        ...passwordResetEmail({
          name: user.name,
          token,
          expiresAt: reset.expiresAt,
        }),
      });
      if (!accepted)
        await prisma.passwordReset.deleteMany({ where: { id: reset.id } });
    } catch {
      await prisma.passwordReset.deleteMany({ where: { id: reset.id } });
    }
  }
  return Response.json({
    message:
      "If an administrator account matches and email delivery is configured, a reset link will arrive shortly. Students sign in with Google.",
  });
});
