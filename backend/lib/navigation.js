import { isStaff, hasPermission } from "./permissions.js";
const destinations = [
  {
    id: "notifications",
    label: "Open your notifications",
    href: "/dashboard/notifications",
    description:
      "Read your updates and manage desktop notifications from your profile.",
  },
  {
    id: "dashboard",
    label: "Open your dashboard",
    href: "/dashboard",
    description: "Your overview, recent resources, and notices.",
  },
  {
    id: "library",
    label: "Open the resource library",
    href: "/dashboard/library",
    description: "Browse and filter the learning materials available to you.",
  },
  {
    id: "saved",
    label: "Open saved resources",
    href: "/dashboard/saved",
    description: "Return to the materials you have bookmarked.",
  },
  {
    id: "feedback",
    label: "Open feedback",
    href: "/dashboard/feedback",
    description: "Share feedback or review replies from administrators.",
  },
  {
    id: "profile",
    label: "Open your profile",
    href: "/dashboard/profile",
    description: "Update your name and learning preferences.",
  },
];
const studentDestinations = [
  {
    id: "support",
    label: "Open support options",
    href: "/dashboard/support",
    description:
      "See optional ways to support OpenLearn, including the Buy Me a Coffee link.",
  },
];
export function navigationFor(user) {
  return [
    ...destinations,
    ...(user.role === "student" ? studentDestinations : []),
    ...(isStaff(user)
      ? [
          {
            id: "security",
            label: "Open administrator security",
            href: "/dashboard/admin/security",
            description:
              "Connect your authenticator app, manage recovery codes, and sign out other devices.",
          },
          {
            id: "manage",
            label: "Manage learning resources",
            href: "/dashboard/admin/resources",
            description:
              "Review drafts and manage published or archived resources.",
          },
          {
            id: "upload",
            label: "Add a learning resource",
            href: "/dashboard/admin/resources/new",
            description:
              "Prepare learning material and choose its publication status.",
          },
          {
            id: "categories",
            label: "Open resource categories",
            href: "/dashboard/admin/categories",
            description:
              "Review the subjects and academic categories in your library.",
          },
        ]
      : []),
    ...(user.role === "super_admin"
      ? [
          {
            id: "users",
            label: "Manage platform accounts",
            href: "/dashboard/admin/users",
            description: "Review accounts, create staff, and manage access.",
          },
          {
            id: "activity",
            label: "Open platform activity",
            href: "/dashboard/admin/activity",
            description:
              "Review the audit trail, connections, and platform notices.",
          },
        ]
      : []),
    ...(hasPermission(user, "invitations")
      ? [
          {
            id: "invitations",
            label: "Invite and review staff",
            href: "/dashboard/admin/invitations",
            description:
              "Invite staff and approve their submitted profiles before access begins.",
          },
        ]
      : []),
  ].filter(
    (item) =>
      !["manage", "upload", "categories"].includes(item.id) ||
      hasPermission(
        user,
        item.id === "categories" ? "categories" : "resources",
      ),
  );
}
export function approvedNavigation(user, href) {
  if (
    typeof href !== "string" ||
    !href.startsWith("/dashboard") ||
    href.includes("\\")
  )
    return null;
  let url;
  try {
    url = new URL(href, "https://openlearn.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://openlearn.invalid") return null;
  const destination = navigationFor(user).find(
    (item) => item.href === url.pathname,
  );
  if (!destination) return null;
  const query = new URLSearchParams();
  if (destination.id === "library")
    for (const key of [
      "q",
      "subjectId",
      "educationLevel",
      "curriculum",
      "grade",
      "type",
      "course",
      "topic",
    ]) {
      const value = url.searchParams.get(key);
      if (value) query.set(key, value.slice(0, 200));
    }
  return {
    ...destination,
    href: destination.href + (query.size ? "?" + query : ""),
  };
}

export function navigationInAnswer(user, text) {
  const approved = new Map();
  for (const match of text.matchAll(/\]\(\s*(\/dashboard[^\s)]*)\s*\)/g)) {
    const action = approvedNavigation(user, match[1]);
    if (action) approved.set(action.href, action);
  }
  return [...approved.values()];
}
