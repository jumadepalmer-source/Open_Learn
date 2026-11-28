import { z } from "zod";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson, readJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import { initializeSupport } from "@backend/lib/support-payments";
export const POST = api(async (request) => {
  const user = await requireRole("student");
  const limit = hit(`support-checkout:${user.id}`, {
    max: 6,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const input = z
    .object({ amount: z.string().max(20), checkoutKey: z.string().uuid() })
    .strict()
    .parse(await readJson(request, 2048));
  return privateJson(await initializeSupport(prisma, user, input));
});
