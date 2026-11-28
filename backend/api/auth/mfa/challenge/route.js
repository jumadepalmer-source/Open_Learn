import { api } from "@backend/lib/api";
import { cancelAdminChallenge } from "@backend/lib/admin-security";
export const DELETE = api(cancelAdminChallenge);
