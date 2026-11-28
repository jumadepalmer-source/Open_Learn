import { SignJWT, jwtVerify } from "jose";
import { httpError } from "./errors.js";

function key() {
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32)
    throw httpError(503, "Private uploads are not configured.");
  return new TextEncoder().encode(process.env.AUTH_SECRET);
}
export async function createUploadTicket(user, resource, upload) {
  return new SignJWT({
    key: upload.key,
    name: upload.fileName,
    size: upload.size,
    resourceId: resource.id,
    resourceVersion: resource.updatedAt.toISOString(),
    sessionId: user.sessionId,
    sessionVersion: user.sessionVersion || 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer("openlearn:upload")
    .setAudience("openlearn:resource-file")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key());
}
export async function verifyUploadTicket(token, user, resource) {
  let payload;
  try {
    if (typeof token !== "string" || token.length > 4096) throw new Error();
    ({ payload } = await jwtVerify(token, key(), {
      issuer: "openlearn:upload",
      audience: "openlearn:resource-file",
      algorithms: ["HS256"],
    }));
  } catch {
    throw httpError(400, "This upload has expired. Choose your file again.");
  }
  if (
    payload.sub !== user.id ||
    payload.sessionId !== user.sessionId ||
    payload.sessionVersion !== (user.sessionVersion || 0) ||
    payload.resourceId !== resource.id
  )
    throw httpError(403, "This upload belongs to a different session.");
  if (payload.resourceVersion !== resource.updatedAt.toISOString())
    throw httpError(
      409,
      "This resource changed during the upload. Reload it before trying again.",
    );
  return { key: payload.key, fileName: payload.name, size: payload.size };
}
