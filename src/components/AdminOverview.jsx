"use client";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  FileClock,
  FileWarning,
  Mail,
  MessageSquare,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import { LoadError, PageLoader, formatDate } from "./ui";

export default function AdminOverview() {
  const { data, loading, error, refresh } = useApi("/api/admin/overview");
  const { user } = usePlatform();
  if (loading) return <PageLoader />;
  if (error)
    return (
      <LoadError
        onRetry={refresh}
        title="Administration details couldn’t load."
      />
    );
  const maxActivity = Math.max(
    1,
    ...data.engagement.series.flatMap((day) => [day.views, day.downloads]),
  );
  const total =
    data.library.published + data.library.draft + data.library.archived;
  const tasks = [
    [
      FileClock,
      "Drafts to finish",
      data.library.draft,
      "/dashboard/admin/resources?status=draft",
    ],
    [
      MessageSquare,
      "Feedback to review",
      data.tasks.feedback,
      "/dashboard/feedback",
    ],
    [
      FileWarning,
      "Attachments to check",
      data.tasks.attachmentIssues,
      "/dashboard/admin/resources",
    ],
    ...(data.governance
      ? [
          [
            Mail,
            "Contact messages",
            data.tasks.contacts,
            "/dashboard/admin/activity#contact-inbox",
          ],
          [
            Mail,
            "Email delivery failures",
            data.tasks.failedMail,
            "/dashboard/admin/activity#mail-delivery",
          ],
        ]
      : []),
  ];
  return (
    <div className="admin-overview">
      <div className="section-heading">
        <h2>Your administration, in focus.</h2>
        <button className="text-sm font-semibold text-brand" onClick={refresh}>
          Refresh overview
        </button>
      </div>
      <div className="admin-overview-grid">
        <section className="panel admin-activity-panel">
          <div className="admin-panel-heading">
            <div>
              <p>Library activity</p>
              <h3>A week of discovery.</h3>
            </div>
            <span className="admin-range-label">Last 7 days · UTC</span>
          </div>
          <div className="admin-chart-totals">
            <div>
              <strong>{data.engagement.views.toLocaleString()}</strong>
              <span>Resource opens</span>
            </div>
            <div>
              <strong>{data.engagement.downloads.toLocaleString()}</strong>
              <span>Downloads</span>
            </div>
          </div>
          <div
            className="admin-activity-chart"
            role="img"
            aria-label={`Resource opens and downloads over the last seven days: ${data.engagement.views} opens and ${data.engagement.downloads} downloads.`}
          >
            {data.engagement.series.map((day) => (
              <div
                className="admin-chart-day"
                key={day.day}
                title={`${day.day}: ${day.views} opens, ${day.downloads} downloads`}
              >
                <div>
                  <span
                    style={{ height: `${(day.views / maxActivity) * 100}%` }}
                  />
                  <span
                    style={{
                      height: `${(day.downloads / maxActivity) * 100}%`,
                    }}
                  />
                </div>
                <small>
                  {new Date(day.day + "T12:00:00Z").toLocaleDateString(
                    undefined,
                    { weekday: "short" },
                  )}
                </small>
              </div>
            ))}
          </div>
          <div className="admin-chart-legend">
            <span>
              <i />
              Resource opens
            </span>
            <span>
              <i />
              Downloads
            </span>
            {!data.engagement.views && !data.engagement.downloads && (
              <span>No activity recorded yet</span>
            )}
          </div>
          <table className="sr-only">
            <caption>Daily resource activity, UTC</caption>
            <thead>
              <tr>
                <th>Day</th>
                <th>Opens</th>
                <th>Downloads</th>
              </tr>
            </thead>
            <tbody>
              {data.engagement.series.map((day) => (
                <tr key={day.day}>
                  <td>{day.day}</td>
                  <td>{day.views}</td>
                  <td>{day.downloads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="panel admin-attention-panel">
          <div className="admin-panel-heading">
            <div>
              <p>A clear next step</p>
              <h3>What needs your attention.</h3>
            </div>
            <span className="security-action-icon">
              <Check size={18} />
            </span>
          </div>
          <div className="admin-task-list">
            {tasks.map(([Icon, label, count, href]) => (
              <Link key={label} href={href}>
                <span>
                  <Icon size={17} />
                </span>
                <strong>{label}</strong>
                <b>{count.toLocaleString()}</b>
                <ChevronRight size={15} />
              </Link>
            ))}
          </div>
        </section>
      </div>
      <section className="panel admin-library-health">
        <div>
          <span className="security-action-icon">
            <BookOpen size={22} />
          </span>
          <div>
            <h3>Your library at a glance.</h3>
            <p>
              {total.toLocaleString()} resources across your{" "}
              {user.role === "super_admin" ? "platform" : "assigned subjects"}.
            </p>
          </div>
        </div>
        <div className="admin-publication-status">
          {[
            ["Published", data.library.published, "published"],
            ["Drafts", data.library.draft, "draft"],
            ["Archived", data.library.archived, "archived"],
          ].map(([label, value, state]) => (
            <Link
              key={state}
              href={`/dashboard/admin/resources?status=${state}`}
            >
              <span className={`publication-dot publication-${state}`} />
              {label}
              <strong>{value.toLocaleString()}</strong>
            </Link>
          ))}
        </div>
      </section>
      {data.governance && (
        <div className="dashboard-stats">
          <dl className="dashboard-stats-container">
            {[
              [Users, "Active students", data.governance.students],
              [Users, "Active staff", data.governance.staff],
              [
                ShieldCheck,
                "Staff with two-step verification",
                `${data.governance.protectedStaff} / ${data.governance.staff}`,
              ],
            ].map(([Icon, label, value]) => (
              <div className="dashboard-stat" key={label}>
                <div>
                  <dt>{label}</dt>
                  <dd className="dashboard-stat-value">
                    {typeof value === "number" ? value.toLocaleString() : value}
                  </dd>
                </div>
                <span className="dashboard-stat-icon">
                  <Icon size={20} />
                </span>
              </div>
            ))}
          </dl>
        </div>
      )}
      <Link
        href="/dashboard/admin/security"
        className="panel admin-security-link"
      >
        <span className="security-action-icon">
          <ShieldCheck size={22} />
        </span>
        <div>
          <strong>
            {data.authenticatorEnabled
              ? "Your administrator account has an extra layer of protection."
              : "Add another layer of protection to your admin account."}
          </strong>
          <p>
            {data.authenticatorEnabled
              ? "Review your security activity and recovery options."
              : "Connect an authenticator app and keep recovery codes ready."}
          </p>
        </div>
        <ArrowRight size={18} />
      </Link>
      <div className="admin-overview-grid">
        <section className="panel admin-detail-panel">
          <div className="admin-panel-heading">
            <div>
              <p>Useful to your learners</p>
              <h3>Most opened this week.</h3>
            </div>
            <Link href="/dashboard/library">View library</Link>
          </div>
          {data.topResources.length ? (
            <div className="admin-resource-rankings">
              {data.topResources.map((resource, index) => (
                <Link
                  key={resource.id}
                  href={`/dashboard/library/${resource.id}`}
                >
                  <span>{index + 1}</span>
                  <div>
                    <strong>{resource.title}</strong>
                    <small>{resource.subject.name}</small>
                  </div>
                  <b>
                    {resource.views.toLocaleString()}
                    <small>opens</small>
                  </b>
                </Link>
              ))}
            </div>
          ) : (
            <p className="admin-panel-empty">
              Resource activity will appear as learners open your materials.
            </p>
          )}
        </section>
        <section className="panel admin-detail-panel">
          <div className="admin-panel-heading">
            <div>
              <p>Keep things moving</p>
              <h3>Pick up a draft.</h3>
            </div>
            <Link href="/dashboard/admin/resources?status=draft">
              View drafts
            </Link>
          </div>
          {data.drafts.length ? (
            <div className="admin-draft-list">
              {data.drafts.map((resource) => (
                <Link
                  key={resource.id}
                  href={`/dashboard/admin/resources/${resource.id}/edit`}
                >
                  <FileClock size={18} />
                  <div>
                    <strong>{resource.title}</strong>
                    <small>
                      {resource.subject.name} · Updated{" "}
                      {formatDate(resource.updatedAt)}
                    </small>
                  </div>
                  <ChevronRight size={15} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="admin-panel-empty">
              No drafts waiting. Add a resource when your next piece of material
              is ready.
            </p>
          )}
        </section>
      </div>
      <section className="panel admin-detail-panel">
        <div className="admin-panel-heading">
          <div>
            <p>A record of the work</p>
            <h3>
              {data.governance
                ? "Recent platform changes."
                : "Your recent changes."}
            </h3>
          </div>
          {data.governance && (
            <Link href="/dashboard/admin/activity">View activity</Link>
          )}
        </div>
        {data.recentChanges.length ? (
          <div className="admin-recent-changes">
            {data.recentChanges.map((event) => (
              <article key={event.id}>
                <span className="publication-dot publication-published" />
                <div>
                  <strong>{event.action.replaceAll("_", " ")}</strong>
                  <small>
                    {event.actor} · {event.entityType}
                  </small>
                </div>
                <time dateTime={event.createdAt}>
                  {new Date(event.createdAt).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
              </article>
            ))}
          </div>
        ) : (
          <p className="admin-panel-empty">
            Administrative changes will appear here as you work.
          </p>
        )}
      </section>
    </div>
  );
}
