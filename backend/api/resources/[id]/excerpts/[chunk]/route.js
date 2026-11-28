import { requireUser, accessibleResource, httpError } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async (request, { params }) => {
  const user = await requireUser(),
    { id, chunk } = await params,
    resource = await accessibleResource(user, id);
  const excerpt =
    resource.indexStatus === "ready"
      ? await prisma.resourceChunk.findFirst({
          where: { id: chunk, resourceId: id },
          select: { id: true, content: true, page: true, section: true },
        })
      : null;
  if (!excerpt)
    throw httpError(
      404,
      "This excerpt changed. Open the latest document instead.",
    );
  return privateJson({ excerpt });
});
