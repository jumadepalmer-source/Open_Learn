import { apiFetch } from "./api-request.mjs";

// Keep multi-megabyte bodies away from Vercel's API gateway. File validation,
// authorization and the committed database change still happen on the server.
export async function uploadResourceFile(id, file) {
  const path = `/api/resources/${encodeURIComponent(id)}/file`;
  if (file.size > 3 * 1024 * 1024) {
    const upload = await apiFetch(path + "/initiate", {
      method: "POST",
      body: JSON.stringify({ fileName: file.name, size: file.size }),
    });
    if (upload.direct) {
      let response;
      try {
        response = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": upload.contentType },
          body: file,
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
      } catch {
        throw new Error("The file upload was interrupted. Please try again.");
      }
      if (!response.ok)
        throw new Error("The file could not be uploaded. Please try again.");
      return apiFetch(path + "/complete", {
        method: "POST",
        body: JSON.stringify({ ticket: upload.ticket }),
      });
    }
  }
  const body = new FormData();
  body.set("file", file);
  return apiFetch(path, { method: "POST", body });
}
