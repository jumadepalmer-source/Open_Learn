import { createRemoteJWKSet, jwtVerify } from "jose";
import { httpError } from "./errors.js";
const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
export async function verifyGoogleIdentity(
  idToken,
  { clientId, nonce, allowedDomain },
  keys = googleKeys,
) {
  const { payload } = await jwtVerify(idToken, keys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: clientId,
    algorithms: ["RS256"],
    requiredClaims: ["exp", "iat", "sub", "email"],
    maxTokenAge: "1h",
    clockTolerance: 30,
  });
  if (
    payload.nonce !== nonce ||
    payload.email_verified !== true ||
    typeof payload.email !== "string" ||
    payload.email.length > 200 ||
    !/^\S+@\S+\.\S+$/.test(payload.email) ||
    typeof payload.sub !== "string" ||
    !payload.sub
  )
    throw httpError(400, "Please use a verified Google account.");
  if (allowedDomain && payload.hd !== allowedDomain)
    throw httpError(403, "Please use your institution's Google account.");
  return {
    subject: payload.sub,
    email: payload.email.toLowerCase(),
    name: String(payload.name || payload.email.split("@")[0]).slice(0, 120),
    avatarUrl:
      typeof payload.picture === "string" &&
      payload.picture.startsWith("https://")
        ? payload.picture
        : null,
  };
}
