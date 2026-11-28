import { resourceScope } from "./permissions.js";
import { createHash } from "node:crypto";
import { dataCache } from "./data-cache.js";

const root = globalThis;
const state = (root[Symbol.for("openlearn.searchCatalog")] ||= {
  revision: 0,
});
export async function invalidateSearchCatalog() {
  state.revision++;
  await dataCache.invalidate("catalog");
}
export async function searchCatalog(
  db,
  user,
  { now = Date.now, cache = dataCache } = {},
) {
  const where = resourceScope(user);
  const key =
    "search:" +
    createHash("sha256").update(JSON.stringify(where)).digest("hex");
  const result = await cache.remember(
    key,
    () =>
      db.resource
        .findMany({
          where,
          select: {
            id: true,
            title: true,
            type: true,
            description: true,
            educationLevel: true,
            curriculum: true,
            grade: true,
            course: true,
            topic: true,
            subtopic: true,
            targetGroup: true,
            educationalCategory: true,
            fileName: true,
            mimeType: true,
            subject: { select: { id: true, name: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 5001,
        })
        .then((rows) => ({
          resources: rows.slice(0, 5000).map((row) => ({
            ...row,
            description: row.description?.slice(0, 700) || "",
          })),
          hasMore: rows.length > 5000,
          revision: state.revision,
          cachedAt: now(),
        })),
    { ttl: 60, group: "catalog" },
  );
  return result.value;
}
