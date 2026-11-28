import { temporaryConversations } from "@backend/lib/conversation-store";
import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
export const GET = api(async (_, { params }) => {
  const user = await requireRole("student", "super_admin");
  return privateJson(
    await temporaryConversations.response(user, (await params).reference),
  );
});
