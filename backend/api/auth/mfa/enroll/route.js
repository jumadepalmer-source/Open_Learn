import { api } from "@backend/lib/api";
import { beginEnrollment } from "@backend/lib/admin-security";
export const POST = api(beginEnrollment);
