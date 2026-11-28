import { requireUser, resourceScope } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  const user = await requireUser();
  const rows = await prisma.resource.findMany({
    where: resourceScope(user),
    select: {
      subject: { select: { id: true, name: true } },
      educationLevel: true,
      curriculum: true,
      grade: true,
      course: true,
      topic: true,
      subtopic: true,
      targetGroup: true,
      educationalCategory: true,
      type: true,
    },
    take: 5000,
  });
  const facets = {
    subjects: [
      ...new Map(rows.map((row) => [row.subject.id, row.subject])).values(),
    ].sort((a, b) => a.name.localeCompare(b.name)),
  };
  for (const key of [
    "educationLevel",
    "curriculum",
    "grade",
    "course",
    "topic",
    "subtopic",
    "targetGroup",
    "educationalCategory",
    "type",
  ])
    facets[key] = [
      ...new Set(rows.map((row) => row[key]).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b));
  return privateJson({ facets });
});
