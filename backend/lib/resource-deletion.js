import { randomUUID } from "node:crypto";
import { prisma } from "./db.js";
import { httpError, USER_SELECT } from "./auth.js";
import { hasPermission, resourceScope } from "./permissions.js";
import { removeStoredFile } from "./storage.js";
import { invalidateSearchCatalog } from "./search-catalog.js";

export async function deleteResources(
  user,
  ids,
  { expectedVersions = {} } = {},
) {
  if (!hasPermission(user, "resources"))
    throw httpError(403, "Resource management permission is required.");
  const unique = [...new Set(ids)];
  if (!unique.length || unique.length > 100)
    throw httpError(400, "Choose between one and 100 resources.");
  const removed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id} FOR UPDATE`;
    const actor = await tx.user.findUnique({
      where: { id: user.id },
      select: USER_SELECT,
    });
    if (
      !actor ||
      actor.status !== "active" ||
      actor.sessionVersion !== user.sessionVersion ||
      !hasPermission(actor, "resources")
    )
      throw httpError(
        403,
        "Your access changed. Sign in again before removing resources.",
      );
    const unrestricted =
      actor.role === "super_admin" || !actor.managedSubjectIds.length;
    const encodedIds = JSON.stringify(unique),
      subjects = JSON.stringify(actor.managedSubjectIds);
    await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" IN (SELECT jsonb_array_elements_text(${encodedIds}::jsonb)) AND (${unrestricted} OR "subjectId" IN (SELECT jsonb_array_elements_text(${subjects}::jsonb))) ORDER BY "id" FOR UPDATE`;
    const resources = await tx.resource.findMany({
      where: { AND: [resourceScope(actor), { id: { in: unique } }] },
      select: {
        id: true,
        title: true,
        fileName: true,
        fileKey: true,
        updatedAt: true,
      },
    });
    if (resources.length !== unique.length)
      throw httpError(
        403,
        "One or more selected resources are unavailable or outside your assigned subjects. Nothing was removed.",
      );
    for (const resource of resources)
      if (
        expectedVersions[resource.id] &&
        new Date(expectedVersions[resource.id]).getTime() !==
          resource.updatedAt.getTime()
      )
        throw httpError(
          409,
          "A selected resource changed. Refresh the list and review your selection before deleting.",
        );
    const batch = randomUUID();
    await tx.auditLog.createMany({
      data: resources.map((resource) => ({
        actorId: actor.id,
        action: "resource.deleted",
        entityType: "resource",
        entityId: resource.id,
        detail: `${resource.title}${resource.fileName ? ` · ${resource.fileName}` : ""}${resources.length > 1 ? ` · Bulk action ${batch}` : ""}`,
      })),
    });
    await tx.resource.deleteMany({ where: { id: { in: unique } } });
    return resources;
  });
  await invalidateSearchCatalog();
  await Promise.all(
    removed.map(async (resource) => {
      try {
        await removeStoredFile(resource.fileKey);
      } catch {
        console.error(
          "Private file cleanup required for deleted resource:",
          resource.id,
        );
        await prisma.auditLog
          .create({
            data: {
              actorId: user.id,
              action: "resource.file_cleanup_pending",
              entityType: "resource",
              entityId: resource.id,
              detail: resource.title,
            },
          })
          .catch(() => {});
      }
    }),
  );
  return {
    ok: true,
    deletedIds: removed.map((resource) => resource.id),
    deleted: removed.length,
  };
}
