import { requireUser } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { api, privateJson } from "@backend/lib/api";
import { searchCatalog } from "@backend/lib/search-catalog";
import { resourceSuggestions } from "@shared/resource-search.mjs";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
export const GET = api(async (request) => {
  const user = await requireUser();
  const q = (new URL(request.url).searchParams.get("q") || "")
    .trim()
    .slice(0, 200);
  if (q.length < 2) return privateJson({ suggestions: [] });
  const limit = hit("suggestions:" + user.id, { max: 120, windowMs: 60000 });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  const catalog = await searchCatalog(prisma, user);
  return privateJson({
    suggestions: resourceSuggestions(catalog.resources, q),
  });
});
