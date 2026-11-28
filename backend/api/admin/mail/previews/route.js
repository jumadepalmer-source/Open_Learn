import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { emailPreviews } from "@backend/lib/email-previews";
export const GET = api(async () => {
  await requireRole("super_admin");
  return privateJson({ previews: emailPreviews() });
});
