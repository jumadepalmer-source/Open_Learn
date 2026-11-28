import { api } from "@backend/lib/api";
import { enableAuthenticator } from "@backend/lib/admin-security";
export const POST = api(enableAuthenticator);
