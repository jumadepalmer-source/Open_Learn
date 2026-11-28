import { startGoogleLogin, appOrigin } from "@backend/lib/google-auth";
import { hit, clientAddress, tooManyAttempts } from "@backend/lib/rateLimit";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) {
  const limit = hit(`google:${clientAddress(request)}`, {
    max: 20,
    windowMs: 600000,
  });
  if (!limit.allowed) return tooManyAttempts(limit.retryAfter);
  try {
    return Response.redirect(await startGoogleLogin(request), 303);
  } catch {
    return Response.redirect(
      new URL("/student/login?error=google_configuration", appOrigin(request)),
      303,
    );
  }
}
