"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { useNotifications } from "./NotificationsProvider";
export default function NotificationBell() {
  const notifications = useNotifications();
  const [open, setOpen] = useState(false);
  const host = useRef(null),
    button = useRef(null);
  const id = useId();
  const unread = notifications.inbox.data?.unread || 0;
  useEffect(() => {
    const outside = (event) => {
      if (!host.current?.contains(event.target)) setOpen(false);
    };
    const key = (event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="notification-bell-host" ref={host}>
      <button
        ref={button}
        type="button"
        className="icon-button notification-bell-button"
        aria-label={
          unread ? `Notifications, ${unread} unread` : "Notifications"
        }
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <section
          id={id}
          className="notification-popover"
          aria-label="Your notifications"
        >
          <header>
            <h2>Notifications</h2>
            {unread > 0 && (
              <button onClick={notifications.markAllRead}>Mark all read</button>
            )}
          </header>
          <div>
            {notifications.inbox.loading ? (
              <p>Opening your updates…</p>
            ) : !notifications.inbox.data?.items.length ? (
              <p>You’re all caught up. New updates will appear here.</p>
            ) : (
              notifications.inbox.data.items.slice(0, 5).map((item) => (
                <Link
                  key={item.id}
                  className={item.readAt ? "" : "notification-unread"}
                  href={item.href}
                  onClick={() => {
                    notifications.markRead(item.id);
                    setOpen(false);
                  }}
                >
                  <span className="notification-read-dot" />
                  <div>
                    <strong>{item.title}</strong>
                    <small>
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        dateStyle: "medium",
                      })}
                    </small>
                  </div>
                  <ChevronRight size={14} />
                </Link>
              ))
            )}
          </div>
          <footer>
            <Link
              href="/dashboard/notifications"
              onClick={() => setOpen(false)}
            >
              View all updates
            </Link>
            <Link
              href="/dashboard/profile#notifications"
              onClick={() => setOpen(false)}
            >
              Notification settings
            </Link>
          </footer>
        </section>
      )}
    </div>
  );
}
