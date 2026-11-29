import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireAssistantUser } from "@backend/lib/assistant-auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async (_, { params }) => {
  const user = await requireAssistantUser();
  const conversation = await temporaryConversations.get(
    user,
    (await params).id,
  );
  return privateJson({ conversation });
});
export const DELETE = api(async (_, { params }) => {
  const user = await requireAssistantUser();
  await temporaryConversations.remove(user, (await params).id);
  return Response.json({ ok: true });
});
