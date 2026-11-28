import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import {
  requireUser,
  requireRole,
  STAFF_ROLES,
  accessibleResource,
} from "@backend/lib/auth";
import { api, readJson, privateJson, audit } from "@backend/lib/api";
import {
  serializeResource,
  validateResource,
  resourceInclude,
} from "@backend/lib/resources";
import { resourceInput, parseResourceChanges } from "@backend/lib/validation";
import { invalidateSearchCatalog } from "@backend/lib/search-catalog";
import { deleteResources } from "@backend/lib/resource-deletion";
import { queueResourceMail } from "@backend/lib/mail-notifications";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
import { invalidateKnowledge } from "@backend/lib/knowledge";
import { scheduleKnowledge } from "@backend/lib/schedule-knowledge";
import { queueResourceNotifications } from "@backend/lib/notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
export const GET = api(async (_, { params }) => {
  const user = await requireUser();
  const resource = await accessibleResource(user, (await params).id);
  const bookmark = await prisma.bookmark.findUnique({
    where: { userId_resourceId: { userId: user.id, resourceId: resource.id } },
  });
  return privateJson({
    resource: {
      ...serializeResource(resource, true),
      bookmarked: Boolean(bookmark),
    },
  });
});
export const PATCH = api(async (request, { params }) => {
  const user = await requirePermission("resources");
  const existing = await accessibleResource(user, (await params).id);
  const changes = parseResourceChanges(await readJson(request, 450000));
  const data = resourceInput.parse({ ...existing, ...changes });
  await validateResource(user, data, existing);
  const resource = await prisma.$transaction(async (tx) => {
    const updated = await tx.resource.update({
      where: { id: existing.id },
      data: {
        ...data,
        publishedAt:
          data.status === "published"
            ? existing.publishedAt || new Date()
            : existing.publishedAt,
      },
      include: resourceInclude(user.id),
    });
    await audit(
      tx,
      user,
      `resource.${data.status !== existing.status ? data.status : "updated"}`,
      "resource",
      existing.id,
      data.title,
    );
    if (existing.status !== "published") await queueResourceMail(tx, updated);
    await queueResourceNotifications(tx, updated, {
      kind: existing.status === "published" ? "updated" : "published",
    });
    await invalidateKnowledge(tx, updated.id);
    return updated;
  });
  await invalidateSearchCatalog();
  scheduleMailDelivery();
  scheduleKnowledge(resource.id);
  schedulePushDelivery();
  return privateJson({ resource: serializeResource(resource, true) });
});
export const DELETE = api(async (_, { params }) => {
  const user = await requirePermission("resources");
  const resource = await accessibleResource(user, (await params).id);
  return privateJson(await deleteResources(user, [resource.id]));
});
