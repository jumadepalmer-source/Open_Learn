"use client";
import Link from "next/link";
import {
  FolderKanban,
  Plus,
  MessageSquare,
  ShieldCheck,
  MailPlus,
  Shapes,
  Activity,
  Sparkles,
} from "lucide-react";
import { usePlatform } from "./PlatformContext";
import { useApi } from "@/lib/client";
import { hasPermission } from "@backend/lib/permissions";
import { STAFF_PERMISSION_LABELS } from "@shared/learning.mjs";
import { LoadError, PageLoader } from "./ui";
import DashboardStats from "./DashboardStats";
import AdminOverview from "./AdminOverview";

export default function StaffDashboard() {
  const { user, ask } = usePlatform();
  const { data, loading, error, refresh } = useApi("/api/dashboard");
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  const tools = [
    ...(hasPermission(user, "resources")
      ? [
          [
            "/dashboard/admin/resources",
            "Manage resources",
            "Edit, publish or remove materials within your assigned subjects.",
            FolderKanban,
          ],
          [
            "/dashboard/admin/resources/new",
            "Add learning material",
            "Upload a document, exam, video or written resource.",
            Plus,
          ],
        ]
      : []),
    ...(hasPermission(user, "feedback")
      ? [
          [
            "/dashboard/feedback",
            "Learner feedback",
            "Review questions and issues, and reply to learners.",
            MessageSquare,
          ],
        ]
      : []),
    ...(hasPermission(user, "invitations")
      ? [
          [
            "/dashboard/admin/invitations",
            "Invitations and approvals",
            "Invite staff and review the profiles they submit.",
            MailPlus,
          ],
        ]
      : []),
    ...(hasPermission(user, "categories")
      ? [
          [
            "/dashboard/admin/categories",
            "Organize categories",
            "Keep subjects and academic filters useful for learners.",
            Shapes,
          ],
        ]
      : []),
    ...(user.role === "super_admin"
      ? [
          [
            "/dashboard/admin/activity",
            "Inbox and audit trail",
            "Respond to contact messages and review who changed resources.",
            Activity,
          ],
        ]
      : []),
    [
      "/dashboard/admin/security",
      "Account security",
      "Manage Google Authenticator and your signed-in devices.",
      ShieldCheck,
    ],
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Administration workspace
          </p>
          <h1>Welcome back, {user.name.trim().split(/\s+/u)[0]}.</h1>
          <p>
            Manage learning materials, support learners and keep a clear record
            of your work.
          </p>
        </div>
        {hasPermission(user, "resources") && (
          <Link
            className="btn btn-primary"
            href="/dashboard/admin/resources/new"
          >
            <Plus size={17} />
            Add a resource
          </Link>
        )}
      </div>
      {hasPermission(user, "reports") && (
        <DashboardStats stats={data.stats} staff />
      )}
      {user.role === "super_admin" && (
        <div className="staff-assistant-intro">
          <span>
            <ShieldCheck size={22} />
          </span>
          <div>
            <h2>A little help with administration.</h2>
            <p>
              Atlas can prepare replies, organize resource changes and help you
              review actions before they’re applied.
            </p>
          </div>
          <button
            className="btn btn-secondary"
            onClick={() =>
              ask(
                "Help me review the administration tasks that need attention.",
              )
            }
          >
            <Sparkles size={16} />
            Ask Atlas
          </button>
        </div>
      )}
      <section className="mb-8">
        <div className="section-heading">
          <h2>Your workspace</h2>
        </div>
        <div className="staff-tool-grid">
          {tools.map(([href, title, description, Icon]) => (
            <Link className="staff-tool-link" href={href} key={href}>
              <Icon size={21} />
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
      {hasPermission(user, "reports") && <AdminOverview />}
      <section className="staff-responsibilities">
        <h2>Your assigned responsibilities</h2>
        <div>
          {Object.entries(STAFF_PERMISSION_LABELS)
            .filter(([key]) => hasPermission(user, key))
            .map(([key, label]) => (
              <span key={key}>{label}</span>
            ))}
        </div>
        <p>
          {user.managedSubjectIds.length
            ? "Your resource access follows the subjects assigned to your account."
            : "Your role covers the subjects available in this workspace."}
        </p>
      </section>
    </>
  );
}
