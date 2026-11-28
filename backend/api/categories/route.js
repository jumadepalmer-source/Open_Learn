import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import {
  requireUser,
  requireRole,
  STAFF_ROLES,
  canManageSubject,
  httpError,
} from "@backend/lib/auth";
import { api, readJson, privateJson, audit } from "@backend/lib/api";
import { categoryInput } from "@backend/lib/validation";
import { invalidateSearchCatalog } from "@backend/lib/search-catalog";
export const GET = api(async () => {
  await requireUser();
  return privateJson({
    categories: await prisma.category.findMany({
      orderBy: [{ kind: "asc" }, { name: "asc" }],
    }),
  });
});
export const POST = api(async (request) => {
  const user = await requirePermission("categories");
  if (user.role === "admin" && user.managedSubjectIds.length)
    throw httpError(
      403,
      "Ask a super administrator to change platform categories.",
    );
  const data = categoryInput.parse(await readJson(request));
  if (
    data.parentId &&
    !(await prisma.category.findUnique({ where: { id: data.parentId } }))
  )
    throw httpError(400, "Choose an existing parent category.");
  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.category.create({ data });
    await audit(
      tx,
      user,
      "category.created",
      "category",
      created.id,
      created.name,
    );
    return created;
  });
  await invalidateSearchCatalog();
  return privateJson({ category }, { status: 201 });
});
