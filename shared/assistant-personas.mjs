const STUDENT = Object.freeze({
  name: "Cyiper",
  description: "Your platform assistant",
  kind: "student",
  prompts: [
    "Help me find a resource in the library",
    "How do I open and download a learning resource?",
    "How do I save a resource for later?",
    "Help me understand the document I’m reading",
    "How do I send feedback to my administrators?",
  ],
});
const SUPER_ADMIN = Object.freeze({
  name: "Atlas",
  description: "Your administration assistant",
  kind: "administration",
  prompts: [
    "Show me the feedback that needs a reply",
    "Help me draft a reply to a contact message",
    "Help me review and organize draft resources",
    "Help me remove selected resources with a clear audit trail",
    "Show me recent resource changes and who made them",
  ],
});
export function assistantFor(user) {
  return user?.role === "student"
    ? STUDENT
    : user?.role === "super_admin"
      ? SUPER_ADMIN
      : null;
}
