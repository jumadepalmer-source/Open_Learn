import { prisma } from "./db.js";
import { canManageSubject, httpError, resourceScope } from "./auth.js";
import { resourceSearchPlan } from "../../shared/resource-search.mjs";

export const resourceInclude = (userId) => ({
  subject: true,
  author: { select: { name: true } },
  bookmarks: { where: { userId }, select: { userId: true } },
  _count: { select: { activity: true } },
});
export function serializeResource(resource, full = false) {
  const {
    fileKey,
    extractedText,
    extractionSections,
    indexLeaseId,
    indexLeaseUntil,
    indexContentHash,
    content,
    bookmarks,
    _count,
    ...safe
  } = resource;
  return {
    ...safe,
    hasFile: Boolean(fileKey),
    bookmarked: Boolean(bookmarks?.length),
    activityCount: _count?.activity || 0,
    ...(full
      ? {
          content,
          documentText:
            /wordprocessingml|presentationml|spreadsheetml|csv|text\/vtt|subrip/.test(
              resource.mimeType || "",
            ) && resource.extractionStatus === "ready"
              ? extractedText
              : null,
        }
      : {}),
  };
}

export async function validateResource(user, data, existing) {
  const subject = await prisma.category.findUnique({
    where: { id: data.subjectId },
  });
  if (!subject || subject.kind !== "subject")
    throw httpError(400, "Choose an existing subject.");
  if (!canManageSubject(user, data.subjectId))
    throw httpError(403, "You can only manage your assigned subjects.");
  if (
    data.status === "published" &&
    !data.content &&
    !data.externalUrl &&
    !existing?.fileKey
  )
    throw httpError(
      400,
      "Add learning content, a file, or a learning link before publishing.",
    );
}

export function libraryWhere(user, params) {
  const where = { AND: [resourceScope(user)] };
  const q = (params.get("q") || "").trim().slice(0, 200);
  const search = resourceSearchPlan(q);
  if (search.types.length) where.AND.push({ type: { in: search.types } });
  if (q)
    for (const term of search.terms)
      where.AND.push({
        OR: [
          "title",
          "description",
          "topic",
          "subtopic",
          "course",
          "targetGroup",
          "educationalCategory",
          "extractedText",
          "content",
          "grade",
          "educationLevel",
          "curriculum",
          "fileName",
          "mimeType",
        ]
          .map((field) => ({
            [field]: { contains: term, mode: "insensitive" },
          }))
          .concat({
            subject: { name: { contains: term, mode: "insensitive" } },
          }),
      });
  for (const key of [
    "subjectId",
    "educationLevel",
    "curriculum",
    "grade",
    "type",
    "status",
    "course",
    "topic",
    "subtopic",
    "targetGroup",
    "educationalCategory",
  ]) {
    const value = params.get(key)?.slice(0, 150);
    if (value) where.AND.push({ [key]: value });
  }
  if (params.get("bookmarked") === "true")
    where.AND.push({ bookmarks: { some: { userId: user.id } } });
  return where;
}
