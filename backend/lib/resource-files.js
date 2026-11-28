import { prisma } from "./db.js";
import { httpError } from "./errors.js";
import { audit } from "./api.js";
import { removeStoredFile } from "./storage.js";
import { invalidateKnowledge } from "./knowledge.js";
import { scheduleKnowledge } from "./schedule-knowledge.js";
import { queueActivityNotification } from "./activity-notifications.js";
import { queueResourceNotifications } from "./notifications.js";
import { schedulePushDelivery } from "./schedule-push.js";
import { invalidateSearchCatalog } from "./search-catalog.js";

export async function attachResourceFile(user, resource, stored) {
  try {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.resource.updateMany({
        where: { id: resource.id, updatedAt: resource.updatedAt },
        data: { ...stored, extractionSections: [] },
      });
      if (!updated.count)
        throw httpError(
          409,
          "This resource changed while the file was uploading. Reload it before trying again.",
        );
      await invalidateKnowledge(tx, resource.id);
      await audit(
        tx,
        user,
        "resource.file_uploaded",
        "resource",
        resource.id,
        stored.fileName,
      );
      const saved = await tx.resource.findUnique({
        where: { id: resource.id },
      });
      await queueActivityNotification(tx, user.id, "file_uploaded", {
        resource: saved,
      });
      await queueResourceNotifications(tx, saved, { kind: "updated" });
    });
  } catch (error) {
    await removeStoredFile(stored.fileKey).catch(() => {});
    throw error;
  }
  await removeStoredFile(resource.fileKey).catch(() =>
    console.error("Previous private file cleanup required:", resource.id),
  );
  await invalidateSearchCatalog();
  scheduleKnowledge(resource.id);
  schedulePushDelivery();
  return Response.json({
    ok: true,
    fileName: stored.fileName,
    extractionStatus: stored.extractionStatus,
  });
}
