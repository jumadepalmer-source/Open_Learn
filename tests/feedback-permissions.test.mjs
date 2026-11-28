import test from "node:test";
import assert from "node:assert/strict";
import {
  canReviewFeedback,
  canDeleteFeedback,
} from "../backend/lib/feedback-permissions.js";
const item = {
  userId: "learner",
  resourceId: "physics-paper",
  resource: { subjectId: "physics" },
};
test("learners can remove their own feedback, including an archived resource, without gaining reply moderation", () => {
  const student = { id: "learner", role: "student" };
  assert.equal(canDeleteFeedback(student, item), true);
  assert.equal(canReviewFeedback(student, item), false);
  assert.equal(
    canDeleteFeedback({ ...student, id: "other-learner" }, item),
    false,
  );
});
test("feedback moderation requires its permission and an assigned subject while shared general feedback remains available", () => {
  const staff = {
    id: "moderator",
    role: "admin",
    staffPermissions: ["feedback"],
    managedSubjectIds: ["physics"],
  };
  assert.equal(canReviewFeedback(staff, item), true);
  assert.equal(canDeleteFeedback(staff, item), true);
  assert.equal(
    canReviewFeedback({ ...staff, managedSubjectIds: ["maths"] }, item),
    false,
  );
  assert.equal(
    canDeleteFeedback({ ...staff, staffPermissions: ["resources"] }, item),
    false,
  );
  assert.equal(
    canReviewFeedback(staff, { ...item, resourceId: null, resource: null }),
    true,
  );
  assert.equal(
    canDeleteFeedback({ id: "owner", role: "super_admin" }, item),
    true,
  );
});
