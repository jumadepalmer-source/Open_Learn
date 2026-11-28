import { z } from "zod";
import { prisma } from "@backend/lib/db";
import { requireRole } from "@backend/lib/auth";
import { api, audit, readJson, privateJson } from "@backend/lib/api";
export const PATCH = api(async (request, { params }) => {
  const user = await requireRole("super_admin");
  const data = z
    .object({ status: z.enum(["open", "resolved"]) })
    .parse(await readJson(request, 1000));
  const message = await prisma.$transaction(async (tx) => {
    const updated = await tx.contactMessage.update({
      where: { id: (await params).id },
      data,
    });
    await audit(
      tx,
      user,
      "contact.status_changed",
      "contact",
      updated.id,
      `${updated.subject}: ${updated.status}`,
    );
    return updated;
  });
  return privateJson({ message });
});
