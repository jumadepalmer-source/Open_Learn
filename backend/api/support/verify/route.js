import { z } from "zod";
import { requireUser, httpError } from "@backend/lib/auth";
import { api, privateJson, readJson } from "@backend/lib/api";
import { prisma } from "@backend/lib/db";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import { verifySupport } from "@backend/lib/support-payments";
export const POST = api(async (request) => {
  const user = await requireUser();
  const limit = hit(`support-verify:${user.id}`, { max: 15, windowMs: 60000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const { reference } = z
    .object({ reference: z.string().regex(/^ol_support_[a-f0-9]{32}$/) })
    .strict()
    .parse(await readJson(request, 1024));
  const item = await prisma.supportContribution.findFirst({
    where: { reference, userId: user.id },
  });
  if (!item)
    throw httpError(
      404,
      "This payment reference was not found in your account.",
    );
  return privateJson({ contribution: await verifySupport(prisma, item) });
});
