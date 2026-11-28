import { destroySession } from "@backend/lib/auth";
import { api } from "@backend/lib/api";
import { cancelAdminChallenge } from "@backend/lib/admin-security";
export const POST = api(async () => {
  await destroySession();
  await cancelAdminChallenge();
  return Response.json({ ok: true });
});
