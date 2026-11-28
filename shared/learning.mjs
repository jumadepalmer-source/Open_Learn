export const RESOURCE_TYPES = [
  "notes",
  "revision",
  "assignment",
  "mock_exam",
  "predicted_exam",
  "video",
  "document",
  "image",
];
export const RESOURCE_TYPE_LABELS = {
  notes: "Notes",
  revision: "Revision",
  assignment: "Assignment",
  mock_exam: "Mock exam",
  predicted_exam: "Predicted exam",
  video: "Video",
  document: "Document",
  image: "Image",
};
export const STAFF_PERMISSION_LABELS = {
  resources: "Upload and manage learning resources",
  categories: "Organize educational categories",
  feedback: "Review and respond to learner feedback",
  reports: "View reports for assigned subjects",
  invitations: "Invite staff and review their applications",
};
export const STAFF_PERMISSION_KEYS = Object.keys(STAFF_PERMISSION_LABELS);
export const NOTIFICATION_CATEGORIES = {
  resources: "Learning materials",
  announcements: "Announcements",
  assignments: "Assignments and deadlines",
  account: "Account updates",
  cyiper: "Cyiper replies and document readiness",
  uploads: "Your file uploads",
  downloads: "Download readiness",
  app: "App installation",
};
