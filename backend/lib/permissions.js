export const STAFF_ROLES = ["admin", "super_admin"];
export { STAFF_PERMISSION_KEYS as STAFF_PERMISSIONS } from "../../shared/learning.mjs";
export const DEFAULT_STAFF_PERMISSIONS = [
  "resources",
  "categories",
  "feedback",
  "reports",
];
export const isStaff = (user) => STAFF_ROLES.includes(user?.role);
export function hasPermission(user, permission) {
  if (user?.role === "super_admin") return true;
  if (user?.role !== "admin") return false;
  const permissions = user.staffPermissions?.length
    ? user.staffPermissions
    : DEFAULT_STAFF_PERMISSIONS;
  return permissions.includes(permission);
}
export function canManageSubject(user, subjectId) {
  return (
    user.role === "super_admin" ||
    (user.role === "admin" &&
      (!user.managedSubjectIds.length ||
        user.managedSubjectIds.includes(subjectId)))
  );
}
export function resourceScope(user) {
  if (!isStaff(user)) return { status: "published" };
  return user.role === "admin" && user.managedSubjectIds.length
    ? { subjectId: { in: user.managedSubjectIds } }
    : {};
}
