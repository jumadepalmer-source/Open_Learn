from langchain_core.tools import tool
from urllib.parse import urlencode
from typing import Literal


def create_navigation_tool(role: str, permissions=None):
    @tool
    def platform_navigation(destination: Literal["dashboard", "library", "bookmarks", "feedback", "profile", "support", "manage resources", "upload", "categories", "users", "activity", "security", "invitations", "notifications"], query: str = "") -> dict:
        """Get a verified platform link and instructions for a student's or staff member's role."""
        routes = {
            "dashboard": ("/dashboard", "Your overview, recently opened resources, and notices."),
            "library": ("/dashboard/library", "Search by keyword, subject, level, curriculum, grade, course, topic, and resource type."),
            "bookmarks": ("/dashboard/saved", "Your saved learning resources. Use the bookmark button on a resource to save it."),
            "feedback": ("/dashboard/feedback", "Share feedback or report an issue. You can also report issues from a resource page."),
            "profile": ("/dashboard/profile", "Update your name and learning preferences."),
            "notifications": ("/dashboard/notifications", "Your updates and unread notifications. Enable desktop notifications explicitly in your profile."),
        }
        if role in {"admin", "super_admin"}:
            routes.update({
                "manage resources": ("/dashboard/admin/resources", "Manage resources within your assigned subjects. Drafts are visible to authorized staff only."),
                "upload": ("/dashboard/admin/resources/new", "Add a title, description, subject and academic metadata, attach a supported file or link, then save a draft or publish."),
                "categories": ("/dashboard/admin/categories", "Organize subjects, levels and curricula. Restricted administrators must ask a super administrator to edit categories."),
                "security": ("/dashboard/admin/security", "Connect an authenticator app for administrator two-step verification, replace recovery codes, review security activity, or sign out other devices."),
            })
        if role == "student":
            routes["support"] = (
                "/dashboard/support",
                "Optional ways to support OpenLearn, including a Buy me a coffee link. If no personal destination is configured, it opens the provider homepage. Paystack checkout is available only when configured.",
            )
        if role == "super_admin":
            routes["users"] = ("/dashboard/admin/users", "Create dedicated staff accounts, assign subjects, suspend accounts, and manage staff roles.")
            routes["activity"] = ("/dashboard/admin/activity", "Review the administrative audit trail and manage platform notices.")
        allowed = set(permissions if permissions is not None else ["resources", "categories", "feedback", "reports"])
        if role in {"admin", "super_admin"} and (role == "super_admin" or "invitations" in allowed):
            routes["invitations"] = ("/dashboard/admin/invitations", "Invite staff with assigned responsibilities. Review their submitted profiles before approving access.")
        if role == "admin":
            if "resources" not in allowed:
                routes.pop("manage resources", None)
                routes.pop("upload", None)
            if "categories" not in allowed:
                routes.pop("categories", None)
        normalized = destination.strip().casefold()
        match = routes.get(normalized)
        if not match:
            return {"available_destinations": list(routes), "message": "Choose a destination available to this role."}
        href = match[0]
        if normalized == "library" and query:
            href += "?" + urlencode({"q": query[:200]})
        return {"href": href, "instructions": match[1]}
    return platform_navigation
