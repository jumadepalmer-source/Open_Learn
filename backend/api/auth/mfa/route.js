import { api } from "@backend/lib/api";
import { getAdminSecurity } from "@backend/lib/admin-security";
export const GET = api(getAdminSecurity);
