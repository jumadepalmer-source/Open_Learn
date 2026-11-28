import { api } from "@backend/lib/api";
import { manageAuthenticator } from "@backend/lib/admin-security";
export const POST = api((request) =>
  manageAuthenticator(request, "revoke_sessions"),
);
