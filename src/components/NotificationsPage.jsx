"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/lib/client";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications } from "./NotificationsProvider";
import { Button, EmptyState, LoadError, PageLoader } from "./ui";
export default function NotificationsPage() {
  const state = useNotifications();
  const [cursors, setCursors] = useState([null]);
  const cursor = cursors.at(-1);
  const history = useApi(
    cursor ? `/api/notifications?cursor=${encodeURIComponent(cursor)}` : null,
  );
  const { data, loading, error, refresh } = cursor ? history : state.inbox;
  const markRead = async (id) => {
    await state.markRead(id);
    if (cursor) history.refresh();
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Your learning updates
          </p>
          <h1>A little less to miss.</h1>
          <p>
            Resources, announcements, replies, and account updates in one place.
          </p>
        </div>
        <Link
          href="/dashboard/profile#notifications"
          className="btn btn-secondary"
        >
          Manage notifications
        </Link>
      </div>
      <div className="section-heading">
        <span className="text-sm text-muted">{data?.unread || 0} unread</span>
        {!!data?.unread && (
          <Button
            variant="secondary"
            onClick={async () => {
              await state.markAllRead();
              if (cursor) history.refresh();
            }}
          >
            <CheckCheck size={15} />
            Mark all read
          </Button>
        )}
      </div>
      {loading ? (
        <PageLoader />
      ) : error ? (
        <LoadError onRetry={refresh} />
      ) : !data.items.length ? (
        <div className="panel">
          <EmptyState title="Your next update will be right here" icon={Bell}>
            Come back for new materials, announcements, and replies from your
            administrators.
          </EmptyState>
        </div>
      ) : (
        <div className="notification-history">
          {data.items.map((item) => (
            <article
              key={item.id}
              className={`panel ${item.readAt ? "" : "notification-unread"}`}
            >
              <span className="security-action-icon">
                <Bell size={18} />
              </span>
              <div>
                <span className="notification-history-category">
                  {item.category === "test"
                    ? "Test notification"
                    : item.category}
                </span>
                <h2>
                  <Link href={item.href} onClick={() => markRead(item.id)}>
                    {item.title}
                  </Link>
                </h2>
                <p>{item.body}</p>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
              </div>
              {!item.readAt && (
                <button
                  className="text-xs font-semibold text-brand"
                  onClick={() => markRead(item.id)}
                >
                  Mark read
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      {(cursors.length > 1 || data?.nextCursor) && (
        <nav className="pagination" aria-label="Notification history pages">
          <Button
            variant="secondary"
            disabled={cursors.length === 1 || loading}
            onClick={() => setCursors((previous) => previous.slice(0, -1))}
          >
            Newer updates
          </Button>
          <span>Page {cursors.length}</span>
          <Button
            variant="secondary"
            disabled={!data?.nextCursor || loading}
            onClick={() =>
              setCursors((previous) => [...previous, data.nextCursor])
            }
          >
            Older updates
          </Button>
        </nav>
      )}
    </>
  );
}
