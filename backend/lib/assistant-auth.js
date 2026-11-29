import { requireRole, httpError } from "./auth.js";
import { hasPermission } from "./permissions.js";

export async function requireAssistantUser() {
  const user = await requireRole("student", "admin", "super_admin");
  if (user.role === "admin" && !hasPermission(user, "resources"))
    throw httpError(403, "Atlas is available to staff with resource access.");
  return user;
}
