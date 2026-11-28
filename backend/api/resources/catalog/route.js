import { requireUser } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { api, privateJson } from "@backend/lib/api";
import { searchCatalog } from "@backend/lib/search-catalog";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
export const GET = api(async () => {
  const user = await requireUser();
  const limit = hit(`search-catalog:${user.id}`, { max: 30, windowMs: 60000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  return privateJson(await searchCatalog(prisma, user));
});
