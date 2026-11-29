"use client";
import Link from "next/link";
import { BookOpen, Plus, Megaphone, Sparkles } from "lucide-react";
import { useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import { LoadError, PageLoader, EmptyState, formatDate } from "./ui";
import ResourceCard from "./ResourceCard";
import DashboardStats from "./DashboardStats";
import AdminOverview from "./AdminOverview";
import StaffDashboard from "./StaffDashboard";
import { CyiperAvatar } from "./CyiperAvatar";
import UserAvatar from "./UserAvatar";
import { SupportCard } from "./SupportCheckout";
import { hasPermission } from "@backend/lib/permissions";
export default function Dashboard() {
  const { user } = usePlatform();
  return ["admin", "super_admin"].includes(user.role) ? (
    <StaffDashboard />
  ) : (
    <LearnerDashboard />
  );
}
function LearnerDashboard() {
  const { data, loading, error, refresh } = useApi("/api/dashboard");
  const { user, ask } = usePlatform();
  const staff = ["admin", "super_admin"].includes(user.role);
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            {staff ? "Content administration" : "Your learning space"}
          </p>
          <h1 className="dashboard-greeting">
            {!staff && <UserAvatar user={user} size={44} />}Welcome back,{" "}
            {user.name.split(" ")[0]}.
          </h1>
          <p>
            {staff
              ? "Keep your learning library useful, organized, and up to date."
              : "A good day to understand something new. Where would you like to start?"}
          </p>
        </div>
        <Link
          className="btn btn-primary dashboard-home-action"
          href={
            hasPermission(user, "resources")
              ? "/dashboard/admin/resources/new"
              : "/dashboard/library"
          }
        >
          {hasPermission(user, "resources") ? (
            <Plus size={17} />
          ) : (
            <BookOpen size={17} />
          )}
          {hasPermission(user, "resources")
            ? "Add a resource"
            : "Explore the library"}
        </Link>
      </div>
      {(!staff || hasPermission(user, "reports")) && (
        <DashboardStats stats={data.stats} staff={staff} />
      )}
      {hasPermission(user, "reports") && <AdminOverview />}
      <div className="welcome-banner panel">
        <div className="flex items-start gap-3.5">
          <span className="mt-1">
            <CyiperAvatar />
          </span>
          <div>
            <h2>Need a hand finding your way?</h2>
            <p>
              {staff
                ? "Need a hand with organizing or publishing materials? Cyiper can walk you through the workflow."
                : "Cyiper can help you find resources, use the platform, and understand what's on this page."}
            </p>
          </div>
        </div>
        <button
          className="btn btn-secondary shrink-0 dashboard-home-action"
          onClick={() =>
            ask(
              staff
                ? "How do I upload and publish a learning resource?"
                : "Help me find a resource in the library.",
            )
          }
        >
          <Sparkles size={16} className="text-brand" />
          Ask Cyiper
        </button>
      </div>
      {data.recent.length > 0 && (
        <section className="mb-8">
          <div className="section-heading">
            <h2>Pick up where you left off</h2>
            <Link href="/dashboard/library">Browse the library</Link>
          </div>
          <div className="recent-grid">
            {data.recent.map((resource) => (
              <Link
                className="panel recent-resource"
                key={resource.id}
                href={`/dashboard/library/${resource.id}`}
              >
                <span
                  className={`recent-icon subject-${resource.subject.color}`}
                >
                  <BookOpen size={20} />
                </span>
                <div>
                  <strong>{resource.title}</strong>
                  <span>
                    {resource.subject.name} · Opened{" "}
                    {formatDate(resource.viewedAt)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="mb-8">
        <div className="section-heading">
          <h2>Explore by subject</h2>
          <span className="text-sm text-muted">
            {data.subjects.length} subjects
          </span>
        </div>
        {data.subjects.length ? (
          <div className="subject-list">
            {data.subjects.map((subject) => (
              <Link
                key={subject.id}
                className={`subject-link subject-${subject.color}`}
                href={`/dashboard/library?subjectId=${subject.id}`}
              >
                <span>
                  <BookOpen size={15} />
                </span>
                {subject.name}
                <small>{subject._count.resources}</small>
              </Link>
            ))}
          </div>
        ) : (
          <div className="panel p-5 text-sm text-muted">
            Your administrator will add subjects here.
          </div>
        )}
      </section>
      <section className="mb-8">
        <div className="section-heading">
          <h2>Fresh from the library</h2>
          <Link href="/dashboard/library">View all resources</Link>
        </div>
        {data.resources.length ? (
          <div className="resource-grid">
            {data.resources.map((resource) => (
              <ResourceCard key={resource.id} resource={resource} />
            ))}
          </div>
        ) : (
          <div className="panel">
            <EmptyState title="Your library is taking shape" icon={BookOpen}>
              Published learning resources will appear here.{" "}
              {staff
                ? "Add a resource to get started."
                : "Check back soon for materials from your administrators."}
            </EmptyState>
          </div>
        )}
      </section>
      {!staff && <SupportCard />}
      {data.notices.length > 0 && (
        <section>
          <div className="section-heading">
            <h2 className="inline-flex items-center gap-2">
              <Megaphone size={18} className="text-muted" />
              From your administrators
            </h2>
          </div>
          <div className="dashboard-notices">
            {data.notices.map((notice) => (
              <article
                className="dashboard-notice"
                key={notice.id}
                id={`announcement-${notice.id}`}
              >
                <h3>{notice.title}</h3>
                <p className="whitespace-pre-line">{notice.body}</p>
                <time dateTime={notice.createdAt}>
                  {formatDate(notice.createdAt)}
                </time>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
