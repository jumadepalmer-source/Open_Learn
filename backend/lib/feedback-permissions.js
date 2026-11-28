import { hasPermission, canManageSubject } from "./permissions.js";
export function canReviewFeedback(user, item) {
  return (
    hasPermission(user, "feedback") &&
    (!item.resourceId ||
      Boolean(item.resource && canManageSubject(user, item.resource.subjectId)))
  );
}
export function canDeleteFeedback(user, item) {
  return item.userId === user.id || canReviewFeedback(user, item);
}
