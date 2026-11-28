import { cookies } from "next/headers";
import { googleStudent } from "@backend/lib/google-student";
import { createSession, httpError } from "@backend/lib/auth";
import { scheduleMailDelivery } from "@backend/lib/schedule-mail";
import {
  finishGoogleLogin,
  appOrigin,
  OAUTH_COOKIE,
} from "@backend/lib/google-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) {
  try {
    const profile = await finishGoogleLogin(request);
    const user = await googleStudent(profile);
    await createSession(user, { signIn: true });
    scheduleMailDelivery();
    return Response.redirect(new URL(profile.next, appOrigin(request)), 303);
  } catch (error) {
    return Response.redirect(
      new URL(
        `/student/login?error=${error.status === 403 ? "account_restricted" : "google_failed"}`,
        appOrigin(request),
      ),
      303,
    );
  } finally {
    (await cookies()).delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });
  }
}
