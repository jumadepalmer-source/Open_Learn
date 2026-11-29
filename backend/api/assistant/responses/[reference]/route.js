import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireAssistantUser } from "@backend/lib/assistant-auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async (_, { params }) => {
  const user = await requireAssistantUser();
  return privateJson(
    await temporaryConversations.response(user, (await params).reference),
  );
});
