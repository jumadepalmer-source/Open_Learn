import { randomBytes, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { httpError } from "./errors.js";

export const GOOGLE_POPUP_COOKIE = "openlearn_google_popup";
export async function createPopupChallenge(key) {
  const nonce = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  const transaction = await new SignJWT({ nonce, csrf })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn-google-popup")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
  return { nonce, csrf, transaction };
}
export async function verifyPopupChallenge(raw, csrf, key) {
  if (!raw)
    throw httpError(
      400,
      "Your Google sign-in attempt expired. Please try again.",
    );
  let payload;
  try {
    ({ payload } = await jwtVerify(raw, key, {
      issuer: "openlearn-google-popup",
      algorithms: ["HS256"],
    }));
  } catch {
    throw httpError(
      400,
      "Your Google sign-in attempt expired. Please try again.",
    );
  }
  const expected = Buffer.from(
    typeof payload.csrf === "string" ? payload.csrf : "",
  );
  const actual = Buffer.from(typeof csrf === "string" ? csrf : "");
  if (
    !expected.length ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual) ||
    typeof payload.nonce !== "string"
  )
    throw httpError(
      400,
      "Google sign-in could not be verified. Please try again.",
    );
  return payload.nonce;
}
