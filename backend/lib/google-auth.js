import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { secretKey, httpError } from "./auth.js";
import { safeNext } from "./validation.js";
import { verifyGoogleIdentity } from "./google-identity.js";

export const OAUTH_COOKIE = "openlearn_google_oauth";
export const googleConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export function appOrigin(request) {
  if (!process.env.APP_URL && process.env.NODE_ENV === "production")
    throw httpError(503, "APP_URL must be configured.");
  return new URL(process.env.APP_URL || request.url).origin;
}

export async function startGoogleLogin(request) {
  if (!googleConfigured())
    throw httpError(
      503,
      "Google sign-in is not configured yet. Please contact your platform administrator.",
    );
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const transaction = await new SignJWT({ verifier, state, nonce, next })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("openlearn-oauth")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(secretKey());
  (await cookies()).set(OAUTH_COOKIE, transaction, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/api/auth/google",
  });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: `${appOrigin(request)}/api/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url;
}

export async function finishGoogleLogin(request) {
  if (!googleConfigured())
    throw httpError(503, "Google sign-in is not configured.");
  const url = new URL(request.url);
  const raw = (await cookies()).get(OAUTH_COOKIE)?.value;
  if (!raw)
    throw httpError(400, "Your sign-in attempt expired. Please try again.");
  let transaction;
  try {
    ({ payload: transaction } = await jwtVerify(raw, secretKey(), {
      issuer: "openlearn-oauth",
      algorithms: ["HS256"],
    }));
  } catch {
    throw httpError(400, "Your sign-in attempt expired. Please try again.");
  }
  const actual = Buffer.from(url.searchParams.get("state") || "");
  const expected = Buffer.from(transaction.state);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw httpError(
      400,
      "Google sign-in could not be verified. Please try again.",
    );
  if (url.searchParams.has("error") || !url.searchParams.get("code"))
    throw httpError(400, "Google sign-in was cancelled. You can try again.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      code: url.searchParams.get("code"),
      redirect_uri: `${appOrigin(request)}/api/auth/google/callback`,
      grant_type: "authorization_code",
      code_verifier: transaction.verifier,
    }),
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok)
    throw httpError(
      400,
      "Google could not complete sign-in. Please try again.",
    );
  const tokens = await response.json();
  const profile = await verifyGoogleIdentity(tokens.id_token, {
    clientId: process.env.GOOGLE_CLIENT_ID,
    nonce: transaction.nonce,
    allowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN,
  });
  return {
    ...profile,
    next: safeNext(transaction.next),
  };
}
