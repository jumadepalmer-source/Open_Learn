import { requirePermission } from "@backend/lib/auth";
import { prisma } from "@backend/lib/db";
import {
  accessibleResource,
  requireUser,
  httpError,
  isStaff,
} from "@backend/lib/auth";
import { api, readFormData } from "@backend/lib/api";
import {
  storeFile,
  readStoredFile,
  MAX_FILE_SIZE,
  signedResourceDownload,
} from "@backend/lib/storage";
import { attachResourceFile } from "@backend/lib/resource-files";
import { mediaRange } from "@backend/lib/media-range";
import { queueActivityNotification } from "@backend/lib/activity-notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
export const runtime = "nodejs";
export const POST = api(async (request, { params }) => {
  const user = await requirePermission("resources");
  const resource = await accessibleResource(user, (await params).id);
  if (
    Number(request.headers.get("content-length") || 0) >
    MAX_FILE_SIZE + 65536
  )
    throw httpError(
      413,
      "Videos support up to 100 MB; documents support up to 20 MB.",
    );
  const form = await readFormData(request, MAX_FILE_SIZE + 65536);
  const file = form.get("file");
  if (
    !file ||
    typeof file.arrayBuffer !== "function" ||
    file.size > MAX_FILE_SIZE
  )
    throw httpError(
      400,
      "Choose a supported file. Videos support up to 100 MB; documents support up to 20 MB.",
    );
  const stored = await storeFile(file);
  return attachResourceFile(user, resource, stored);
});
export const GET = api(async (request, { params }) => {
  const user = await requireUser();
  const resource = await accessibleResource(user, (await params).id);
  if (!resource.fileKey)
    throw httpError(404, "This resource has no attached file.");
  const download = new URL(request.url).searchParams.get("download") === "true";
  if (download && !resource.allowDownload && !isStaff(user))
    throw httpError(403, "Downloads are disabled for this resource.");
  const range = download
    ? null
    : mediaRange(request.headers.get("range"), resource.fileSize);
  if (range === false)
    return new Response(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${resource.fileSize}`,
        "Cache-Control": "private, no-store",
      },
    });
  const direct =
    resource.fileKey.startsWith("s3:") &&
    (process.env.VERCEL === "1" || process.env.DIRECT_S3_TRANSFERS === "true");
  const buffer = direct ? null : await readStoredFile(resource.fileKey, range);
  if (download) {
    await prisma.$transaction(async (tx) => {
      await tx.resourceActivity.create({
        data: { userId: user.id, resourceId: resource.id, action: "download" },
      });
      await queueActivityNotification(tx, user.id, "download_ready", {
        resource,
        sessionId: user.sessionId,
      });
    });
    schedulePushDelivery();
  }
  const fallbackName = resource.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const disposition =
    download || resource.mimeType.includes("officedocument")
      ? "attachment"
      : "inline";
  const contentDisposition = `${disposition}; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(resource.fileName).replace(/'/g, "%27")}`;
  if (direct)
    return new Response(null, {
      status: 307,
      headers: {
        Location: await signedResourceDownload(resource.fileKey, {
          mimeType: resource.mimeType,
          disposition: contentDisposition,
        }),
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  return new Response(buffer, {
    status: range ? 206 : 200,
    headers: {
      "Accept-Ranges": "bytes",
      ...(range
        ? {
            "Content-Range": `bytes ${range.start}-${range.end}/${resource.fileSize}`,
          }
        : {}),
      "Content-Type": resource.mimeType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": contentDisposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
});
