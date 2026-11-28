import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { requireRole, STAFF_ROLES, httpError } from "@backend/lib/auth";
import { api, readJson, audit } from "@backend/lib/api";
import { categoryInput } from "@backend/lib/validation";
import { invalidateSearchCatalog } from "@backend/lib/search-catalog";
async function guard() {
  const user = await requirePermission("categories");
  if (user.role === "admin" && user.managedSubjectIds.length)
    throw httpError(
      403,
      "Ask a super administrator to change platform categories.",
    );
  return user;
}
export const PATCH = api(async (request, { params }) => {
  const user = await guard();
  const id = (await params).id;
  const data = categoryInput.parse(await readJson(request));
  let parent = data.parentId;
  const visited = new Set([id]);
  while (parent) {
    if (visited.has(parent))
      throw httpError(400, "Categories cannot contain a cycle.");
    visited.add(parent);
    const category = await prisma.category.findUnique({
      where: { id: parent },
    });
    if (!category) throw httpError(400, "Parent category does not exist.");
    parent = category.parentId;
  }
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) throw httpError(404, "Category not found.");
  if (
    existing.kind === "subject" &&
    data.kind !== "subject" &&
    (await prisma.resource.count({ where: { subjectId: id } }))
  )
    throw httpError(
      409,
      "A subject with resources cannot change its category type.",
    );
  const category = await prisma.$transaction(async (tx) => {
    const item = await tx.category.update({ where: { id }, data });
    await audit(tx, user, "category.updated", "category", id, data.name);
    return item;
  });
  await invalidateSearchCatalog();
  return Response.json({ category });
});
export const DELETE = api(async (_, { params }) => {
  const user = await guard();
  const id = (await params).id;
  if (await prisma.user.count({ where: { managedSubjectIds: { has: id } } }))
    throw httpError(
      409,
      "Remove this subject from administrator assignments first.",
    );
  await prisma.$transaction(async (tx) => {
    await tx.category.delete({ where: { id } });
    await audit(tx, user, "category.deleted", "category", id);
  });
  await invalidateSearchCatalog();
  return Response.json({ ok: true });
});
