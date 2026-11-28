import { requirePermission, accessibleResource } from "@backend/lib/auth";
import { api, readJson } from "@backend/lib/api";
import {
  completeDirectUpload,
  removePendingUpload,
} from "@backend/lib/storage";
import { verifyUploadTicket } from "@backend/lib/upload-ticket";
import { attachResourceFile } from "@backend/lib/resource-files";

export const POST = api(async (request, { params }) => {
  const user = await requirePermission("resources");
  const resource = await accessibleResource(user, (await params).id);
  const { ticket } = await readJson(request, 6144);
  const pending = await verifyUploadTicket(ticket, user, resource);
  try {
    const stored = await completeDirectUpload(pending);
    return await attachResourceFile(user, resource, stored);
  } finally {
    await removePendingUpload(pending.key).catch(() => {});
  }
});
