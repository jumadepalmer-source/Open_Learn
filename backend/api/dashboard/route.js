import { prisma } from "@backend/lib/db";
import { requireUser, isStaff, resourceScope } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { resourceInclude, serializeResource } from "@backend/lib/resources";
export const GET = api(async () => {
  const user = await requireUser();
  const scope = resourceScope(user);
  const [resources, total, saved, viewed, recent, subjects, notices, drafts] =
    await Promise.all([
      prisma.resource.findMany({
        where: { AND: [scope, { status: "published" }] },
        include: resourceInclude(user.id),
        orderBy: { publishedAt: "desc" },
        take: 6,
      }),
      prisma.resource.count({
        where: { AND: [scope, { status: "published" }] },
      }),
      prisma.bookmark.count({ where: { userId: user.id, resource: scope } }),
      prisma.resourceActivity.findMany({
        where: { userId: user.id, action: "view", resource: scope },
        distinct: ["resourceId"],
        select: { resourceId: true },
      }),
      prisma.resourceActivity.findMany({
        where: { userId: user.id, action: "view", resource: scope },
        include: { resource: { include: resourceInclude(user.id) } },
        distinct: ["resourceId"],
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      prisma.category.findMany({
        where: {
          kind: "subject",
          resources: { some: { AND: [scope, { status: "published" }] } },
          ...(user.role === "admin" && user.managedSubjectIds.length
            ? { id: { in: user.managedSubjectIds } }
            : {}),
        },
        include: {
          _count: { select: { resources: { where: { status: "published" } } } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.notice.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
      isStaff(user)
        ? prisma.resource.count({
            where: { AND: [scope, { status: "draft" }] },
          })
        : 0,
    ]);
  const staff = isStaff(user)
    ? await Promise.all([
        prisma.resourceActivity.count({
          where: { resource: scope, action: "download" },
        }),
        prisma.feedback.count({
          where: {
            status: "open",
            ...(user.role === "admin" && user.managedSubjectIds.length
              ? { OR: [{ resource: scope }, { resourceId: null }] }
              : {}),
          },
        }),
        user.role === "super_admin"
          ? prisma.user.count({ where: { role: "student", status: "active" } })
          : null,
      ])
    : null;
  return privateJson({
    resources: resources.map((r) => serializeResource(r)),
    stats: {
      resources: total,
      saved,
      viewed: viewed.length,
      subjects: subjects.length,
      drafts,
      ...(staff
        ? { downloads: staff[0], feedback: staff[1], students: staff[2] }
        : {}),
    },
    recent: recent.map((entry) => ({
      ...serializeResource(entry.resource),
      viewedAt: entry.createdAt,
    })),
    subjects,
    notices,
  });
});
