import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { requireUser, requireRole, STAFF_ROLES } from "@backend/lib/auth";
import { api, readJson, privateJson, audit } from "@backend/lib/api";
import {
  libraryWhere,
  resourceInclude,
  serializeResource,
  validateResource,
} from "@backend/lib/resources";
import { resourceInput } from "@backend/lib/validation";
import { queueResourceMail } from "@backend/lib/mail-notifications";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
import { scheduleKnowledge } from "@backend/lib/schedule-knowledge";
import { queueResourceNotifications } from "@backend/lib/notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
import { invalidateSearchCatalog } from "@backend/lib/search-catalog";
import { relevanceScore } from "@shared/resource-search.mjs";
import { z } from "zod";
import { deleteResources } from "@backend/lib/resource-deletion";
import { paginationInput, paginationRange } from "@shared/pagination.mjs";
export const dynamic = "force-dynamic";
export const DELETE = api(async (request) => {
  const user = await requirePermission("resources");
  const data = z
    .object({
      ids: z.array(z.string().min(1).max(100)).min(1).max(100),
      expectedVersions: z
        .record(z.string().max(100), z.string().datetime())
        .optional(),
    })
    .parse(await readJson(request, 24000));
  return privateJson(await deleteResources(user, data.ids, data));
});
export const GET = api(async (request) => {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const { requestedPage, pageSize } = paginationInput(params);
  const where = libraryWhere(user, params);
  const query = (params.get("q") || "").trim().slice(0, 200);
  const orderBy = [{ createdAt: "desc" }, { id: "asc" }];
  const [count, candidates] = await Promise.all([
    prisma.resource.count({ where }),
    query
      ? prisma.resource.findMany({
          where,
          select: {
            id: true,
            title: true,
            description: true,
            topic: true,
            course: true,
            grade: true,
            educationLevel: true,
            curriculum: true,
            fileName: true,
            mimeType: true,
            subject: { select: { name: true } },
            createdAt: true,
          },
          take: 10000,
          orderBy,
        })
      : null,
  ]);
  const pagination = paginationRange(count, pageSize, requestedPage);
  let orderedIds = null;
  if (candidates) {
    candidates.sort(
      (a, b) => relevanceScore(b, query) - relevanceScore(a, query),
    );
    orderedIds = candidates
      .slice(pagination.skip, pagination.skip + pageSize)
      .map((row) => row.id);
  }
  const resources = await prisma.resource.findMany({
    where: orderedIds ? { AND: [where, { id: { in: orderedIds } }] } : where,
    include: resourceInclude(user.id),
    orderBy,
    skip: orderedIds ? 0 : pagination.skip,
    take: pageSize,
  });
  if (orderedIds)
    resources.sort(
      (a, b) => orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id),
    );
  return privateJson({
    resources: resources.map((r) => serializeResource(r)),
    total: pagination.total,
    page: pagination.page,
    pageSize,
    pages: pagination.pages,
    start: pagination.start,
    end: pagination.end,
  });
});
export const POST = api(async (request) => {
  const user = await requirePermission("resources");
  const data = resourceInput.parse(await readJson(request, 450000));
  await validateResource(user, data);
  const resource = await prisma.$transaction(async (tx) => {
    const created = await tx.resource.create({
      data: {
        ...data,
        authorId: user.id,
        publishedAt: data.status === "published" ? new Date() : null,
      },
      include: resourceInclude(user.id),
    });
    await audit(
      tx,
      user,
      "resource.created",
      "resource",
      created.id,
      created.title,
    );
    await queueResourceMail(tx, created);
    await queueResourceNotifications(tx, created);
    return created;
  });
  await invalidateSearchCatalog();
  scheduleMailDelivery();
  scheduleKnowledge(resource.id);
  schedulePushDelivery();
  return privateJson(
    { resource: serializeResource(resource, true) },
    { status: 201 },
  );
});
