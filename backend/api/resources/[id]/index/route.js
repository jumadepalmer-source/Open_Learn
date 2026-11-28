import { requirePermission, accessibleResource } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import { api, privateJson, audit } from "@backend/lib/api";
import { invalidateKnowledge } from "@backend/lib/knowledge";
import { scheduleKnowledge } from "@backend/lib/schedule-knowledge";
export const POST = api(async (request, { params }) => {
  const user = await requirePermission("resources"),
    resource = await accessibleResource(user, (await params).id);
  await prisma.$transaction(async (tx) => {
    await invalidateKnowledge(tx, resource.id);
    await audit(
      tx,
      user,
      "resource.index_requested",
      "resource",
      resource.id,
      resource.title,
    );
  });
  scheduleKnowledge(resource.id);
  return privateJson({ queued: true }, { status: 202 });
});
