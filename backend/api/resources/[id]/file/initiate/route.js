import { requirePermission, accessibleResource } from "@backend/lib/auth";
import { api, readJson, privateJson } from "@backend/lib/api";
import { prepareDirectUpload } from "@backend/lib/storage";
import { createUploadTicket } from "@backend/lib/upload-ticket";

export const POST = api(async (request, { params }) => {
  const user = await requirePermission("resources");
  const resource = await accessibleResource(user, (await params).id);
  if (process.env.STORAGE_DRIVER !== "s3")
    return privateJson({ direct: false });
  const { fileName, size } = await readJson(request, 2048);
  const upload = await prepareDirectUpload(fileName, size);
  const ticket = await createUploadTicket(user, resource, upload);
  return privateJson({
    direct: true,
    uploadUrl: upload.uploadUrl,
    contentType: upload.mimeType,
    ticket,
  });
});
