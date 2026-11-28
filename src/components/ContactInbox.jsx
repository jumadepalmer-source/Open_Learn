"use client";
import { useState } from "react";
import { Mail } from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { LoadError, Button, formatDate, useToast } from "./ui";
export default function ContactInbox() {
  const { data, loading, error, refresh } = useApi("/api/admin/contact");
  const [busy, setBusy] = useState(null);
  const toast = useToast();
  return (
    <section className="mb-8" id="contact-inbox">
      <div className="section-heading">
        <h2 className="inline-flex items-center gap-2">
          <Mail size={18} />
          Contact messages
        </h2>
        <span className="text-xs text-muted">Most recent 50 messages</span>
      </div>
      {loading ? (
        <p className="text-sm text-muted">Opening the contact inbox…</p>
      ) : error ? (
        <LoadError onRetry={refresh} />
      ) : !data.messages.length ? (
        <div className="panel p-5 text-sm text-muted">
          Messages from the public contact page will appear here.
        </div>
      ) : (
        <div className="space-y-3">
          {data.messages.map((message) => (
            <details key={message.id} className="contact-inbox-message panel">
              <summary>
                <span>
                  <strong>{message.subject}</strong>
                  <small>
                    {message.name} · {formatDate(message.createdAt)}
                  </small>
                </span>
                <span className={`status-badge status-${message.status}`}>
                  {message.status}
                </span>
              </summary>
              <div>
                <a href={`mailto:${message.email}`}>{message.email}</a>
                <p>{message.message}</p>
                <Button
                  variant="secondary"
                  busy={busy === message.id}
                  onClick={async () => {
                    setBusy(message.id);
                    try {
                      await apiFetch(`/api/admin/contact/${message.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({
                          status:
                            message.status === "open" ? "resolved" : "open",
                        }),
                      });
                      refresh();
                      toast.success(
                        message.status === "open"
                          ? "Contact message marked as resolved."
                          : "Contact message opened for review.",
                      );
                    } catch (error) {
                      toast.error(error.message);
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {message.status === "open"
                    ? "Mark resolved"
                    : "Reopen message"}
                </Button>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
