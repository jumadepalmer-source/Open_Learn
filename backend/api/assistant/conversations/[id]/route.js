import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async (_, { params }) => {
  const user = await requireRole("student", "super_admin");
  const conversation = await temporaryConversations.get(
    user,
    (await params).id,
  );
  return privateJson({ conversation });
});
export const DELETE = api(async (_, { params }) => {
  const user = await requireRole("student", "super_admin");
  await temporaryConversations.remove(user, (await params).id);
  return Response.json({ ok: true });
});
