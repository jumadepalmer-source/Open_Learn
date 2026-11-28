import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { resourceScope } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  const user = await requirePermission("reports");
  const scope = resourceScope(user);
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - 6);
  const unrestricted = user.role !== "admin" || !user.managedSubjectIds.length;
  const subjectIds = JSON.stringify(user.managedSubjectIds || []);
  const [
    states,
    daily,
    feedback,
    attachmentIssues,
    drafts,
    topCounts,
    recentChanges,
    governance,
  ] = await Promise.all([
    prisma.resource.groupBy({
      by: ["status"],
      where: scope,
      _count: { _all: true },
    }),
    // Keep the SQL shape fixed: fragment objects from separately bundled Prisma
    // modules can become a literal $2 parameter and break PostgreSQL parsing.
    prisma.$queryRaw`SELECT date_trunc('day', a."createdAt") AS day, a.action, COUNT(*)::int AS count FROM "ResourceActivity" a INNER JOIN "Resource" r ON r.id=a."resourceId" WHERE a."createdAt">=${since} AND (${unrestricted} OR r."subjectId" IN (SELECT jsonb_array_elements_text(${subjectIds}::jsonb))) GROUP BY 1,2 ORDER BY 1`,
    prisma.feedback.count({
      where: {
        status: "open",
        OR: [{ resource: scope }, { resourceId: null }],
      },
    }),
    prisma.resource.count({ where: { ...scope, extractionStatus: "failed" } }),
    prisma.resource.findMany({
      where: { ...scope, status: "draft" },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        subject: { select: { name: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 4,
    }),
    prisma.resourceActivity.groupBy({
      by: ["resourceId"],
      where: { action: "view", createdAt: { gte: since }, resource: scope },
      _count: { _all: true },
      orderBy: { _count: { resourceId: "desc" } },
      take: 5,
    }),
    prisma.auditLog.findMany({
      where: user.role === "super_admin" ? {} : { actorId: user.id },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    user.role === "super_admin"
      ? Promise.all([
          prisma.user.count({ where: { role: "student", status: "active" } }),
          prisma.user.count({
            where: { role: { in: ["admin", "super_admin"] }, status: "active" },
          }),
          prisma.user.count({
            where: {
              role: { in: ["admin", "super_admin"] },
              status: "active",
              mfaEnabledAt: { not: null },
            },
          }),
          prisma.contactMessage.count({ where: { status: "open" } }),
          prisma.mailJob.count({ where: { status: "failed" } }),
        ])
      : null,
  ]);
  const topResources = topCounts.length
    ? await prisma.resource.findMany({
        where: {
          AND: [
            scope,
            { id: { in: topCounts.map((item) => item.resourceId) } },
          ],
        },
        select: {
          id: true,
          title: true,
          subject: { select: { name: true, color: true } },
        },
      })
    : [];
  const series = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(since);
    date.setUTCDate(date.getUTCDate() + index);
    const day = date.toISOString().slice(0, 10);
    const totals = { day, views: 0, downloads: 0 };
    for (const item of daily)
      if (new Date(item.day).toISOString().slice(0, 10) === day) {
        if (item.action === "view") totals.views += item.count;
        if (item.action === "download") totals.downloads += item.count;
      }
    return totals;
  });
  return privateJson({
    library: Object.fromEntries(
      ["published", "draft", "archived"].map((status) => [
        status,
        states.find((item) => item.status === status)?._count._all || 0,
      ]),
    ),
    engagement: {
      views: series.reduce((sum, day) => sum + day.views, 0),
      downloads: series.reduce((sum, day) => sum + day.downloads, 0),
      series,
    },
    tasks: {
      feedback,
      attachmentIssues,
      ...(governance
        ? { contacts: governance[3], failedMail: governance[4] }
        : {}),
    },
    drafts,
    topResources: topCounts.flatMap((item) => {
      const resource = topResources.find(
        (resource) => resource.id === item.resourceId,
      );
      return resource ? [{ ...resource, views: item._count._all }] : [];
    }),
    recentChanges: recentChanges.map((item) => ({
      id: item.id,
      action: item.action,
      entityType: item.entityType,
      actor: item.actor.name,
      createdAt: item.createdAt,
    })),
    governance: governance
      ? {
          students: governance[0],
          staff: governance[1],
          protectedStaff: governance[2],
        }
      : null,
    authenticatorEnabled: !!user.mfaEnabledAt,
  });
});
