import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireAssistantUser } from "@backend/lib/assistant-auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async () => {
  const user = await requireAssistantUser();
  return privateJson({
    conversations: await temporaryConversations.list(user),
  });
});
export const DELETE = api(async () => {
  const user = await requireAssistantUser();
  await temporaryConversations.clear(user);
  return Response.json({ ok: true });
});
