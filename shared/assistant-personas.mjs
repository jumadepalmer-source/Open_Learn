const STUDENT = Object.freeze({
  name: "Cyiper",
  description: "Your platform assistant",
  kind: "student",
  prompts: [
    "Help me find a resource in the library",
    "How do I open and download a learning resource?",
    "Where can I find my recently opened resources?",
    "How do I save a resource for later?",
    "How do I send feedback to my administrators?",
  ],
});
const SUPER_ADMIN = Object.freeze({
  name: "Atlas",
  description: "Your administration assistant",
  kind: "administration",
  prompts: [
    "Show me the drafts I can manage",
    "Review this resource for publication readiness",
    "Help me improve a resource description",
    "What should I check before publishing a resource?",
    "Open the resource management center",
  ],
});
export function assistantFor(user) {
  return user?.role === "student"
    ? STUDENT
    : ["admin", "super_admin"].includes(user?.role)
      ? SUPER_ADMIN
      : null;
}
