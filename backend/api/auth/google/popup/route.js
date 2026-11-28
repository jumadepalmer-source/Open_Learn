import { cookies } from "next/headers";
import { z } from "zod";
import { api, privateJson, readJson } from "@backend/lib/api";
import { createSession, httpError, secretKey } from "@backend/lib/auth";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
import { googleConfigured } from "@backend/lib/google-auth";
import { googleStudent } from "@backend/lib/google-student";
import { verifyGoogleIdentity } from "@backend/lib/google-identity";
import {
  createPopupChallenge,
  verifyPopupChallenge,
  GOOGLE_POPUP_COOKIE,
} from "@backend/lib/google-popup";
import { hit, clientAddress, tooManyAttempts } from "@backend/lib/rateLimit";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function rate(request) {
  const limit = hit(`google-popup:${clientAddress(request)}`, {
    max: 30,
    windowMs: 600000,
  });
  return limit.allowed ? null : tooManyAttempts(limit.retryAfter);
}
export const GET = api(async (request) => {
  const limited = rate(request);
  if (limited) return limited;
  if (!googleConfigured())
    throw httpError(503, "Google sign-in is not configured yet.");
  const { nonce, csrf, transaction } = await createPopupChallenge(secretKey());
  (await cookies()).set(GOOGLE_POPUP_COOKIE, transaction, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/api/auth/google",
  });
  return privateJson({ nonce, csrf, clientId: process.env.GOOGLE_CLIENT_ID });
});
export const POST = api(async (request) => {
  const limited = rate(request);
  if (limited) return limited;
  const data = z
    .object({
      credential: z.string().min(1).max(12000),
      csrf: z.string().min(1).max(100),
    })
    .parse(await readJson(request, 16000));
  const jar = await cookies();
  try {
    if (!googleConfigured())
      throw httpError(503, "Google sign-in is not configured yet.");
    const nonce = await verifyPopupChallenge(
      jar.get(GOOGLE_POPUP_COOKIE)?.value,
      data.csrf,
      secretKey(),
    );
    const profile = await verifyGoogleIdentity(data.credential, {
      clientId: process.env.GOOGLE_CLIENT_ID,
      nonce,
      allowedDomain: process.env.GOOGLE_ALLOWED_DOMAIN,
    });
    const user = await googleStudent(profile);
    await createSession(user, { signIn: true });
    scheduleMailDelivery();
    return privateJson({
      user: { id: user.id, name: user.name, role: user.role },
    });
  } catch (error) {
    if (error.status) throw error;
    if (
      error.code?.startsWith("ERR_JWT") ||
      error.code?.startsWith("ERR_JWS") ||
      error.code === "ERR_JOSE_ALG_NOT_ALLOWED"
    )
      throw httpError(
        400,
        "Google sign-in could not be verified. Please try again.",
      );
    throw error;
  } finally {
    jar.delete({ name: GOOGLE_POPUP_COOKIE, path: "/api/auth/google" });
  }
});
