import { api } from "@backend/lib/api";
import { completeAdminChallenge } from "@backend/lib/admin-security";
export const POST = api(completeAdminChallenge);
