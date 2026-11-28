import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  const user = await requireRole("student", "super_admin");
  return privateJson({
    conversations: await temporaryConversations.list(user),
  });
});
export const DELETE = api(async () => {
  const user = await requireRole("student", "super_admin");
  await temporaryConversations.clear(user);
  return Response.json({ ok: true });
});
