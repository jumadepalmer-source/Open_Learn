"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Mail,
  Send,
  Clock3,
  TriangleAlert,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { Button, EmptyState, LoadError, StatusBadge, useToast } from "./ui";
const FILTERS = [
  ["all", "All messages"],
  ["queued", "Queued"],
  ["sent", "Submitted"],
  ["failed", "Failed"],
  ["cancelled", "Cancelled"],
];
export default function MailStatus() {
  const [filter, setFilter] = useState("all");
  const [cursor, setCursor] = useState(null);
  const [connection, setConnection] = useState(null);
  const [checking, setChecking] = useState(false);
  const [retrying, setRetrying] = useState(null);
  const params = new URLSearchParams({ status: filter });
  if (cursor) params.set("cursor", cursor);
  const { data, loading, error, refresh } = useApi(`/api/admin/mail?${params}`);
  const toast = useToast();
  async function checkConnection() {
    setChecking(true);
    try {
      const result = await apiFetch("/api/admin/mail?verify=1");
      setConnection(result.connection);
      if (result.connection.status === "ready")
        toast.success(result.connection.message);
      else toast.warning(result.connection.message);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setChecking(false);
    }
  }
  return (
    <section className="mb-8" id="mail-delivery">
      <div className="section-heading">
        <h2 className="inline-flex items-center gap-2">
          <Mail size={18} />
          Email notifications
        </h2>
        <button className="text-sm font-semibold text-brand" onClick={refresh}>
          Refresh email status
        </button>
      </div>
      {error ? (
        <LoadError onRetry={refresh} />
      ) : (
        <>
          <div className="dashboard-stats">
            <dl className="dashboard-stats-container">
              {[
                [Clock3, "Queued messages", data?.queued],
                [Send, "Submitted to provider", data?.sent],
                [TriangleAlert, "Delivery failures", data?.failed],
              ].map(([Icon, label, value]) => (
                <div className="dashboard-stat" key={label}>
                  <div>
                    <dt>{label}</dt>
                    <dd className="dashboard-stat-value">
                      {loading ? "—" : value.toLocaleString()}
                    </dd>
                  </div>
                  <span className="dashboard-stat-icon">
                    <Icon size={19} />
                  </span>
                </div>
              ))}
            </dl>
          </div>
          <div className="panel mail-provider-panel">
            <span className="security-action-icon">
              <ShieldCheck size={20} />
            </span>
            <div>
              <strong>
                {loading
                  ? "Checking email configuration…"
                  : data.configured
                    ? `${data.provider === "brevo" ? "Brevo API" : "SMTP"} configured`
                    : "Email delivery is waiting for configuration"}
              </strong>
              <p>
                {connection?.message ||
                  "Contact receipts, staff alerts, resource updates, and password resets use your configured provider. Resource updates are optional for students."}
              </p>
            </div>
            <Button
              variant="secondary"
              busy={checking}
              onClick={checkConnection}
              disabled={loading || !data?.configured}
            >
              Check connection
            </Button>
          </div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted">
              Review how messages look before they reach someone’s inbox.
            </p>
            <Link
              className="font-semibold text-brand"
              href="/dashboard/admin/emails"
            >
              Preview email designs →
            </Link>
          </div>
          <div
            className="mail-filter-tabs"
            aria-label="Filter email delivery history"
          >
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                className={`btn ${value === filter ? "btn-primary" : "btn-secondary"}`}
                aria-pressed={value === filter}
                onClick={() => {
                  setFilter(value);
                  setCursor(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="text-sm leading-7 text-muted" role="status">
              Opening email delivery history…
            </p>
          ) : data.jobs.length ? (
            <div className="mail-job-list">
              {data.jobs.map((job) => (
                <article className="panel mail-job" key={job.id}>
                  <span className="security-action-icon">
                    <Mail size={18} />
                  </span>
                  <div className="mail-job-content">
                    <div>
                      <h3>{job.subject}</h3>
                      <StatusBadge status={job.status} />
                    </div>
                    <p className="mail-recipient">{job.recipient}</p>
                    <div className="mail-job-meta">
                      <span>{job.type.replaceAll("_", " ")}</span>
                      <span>
                        {job.attempts}{" "}
                        {job.attempts === 1 ? "attempt" : "attempts"}
                      </span>
                      <time dateTime={job.createdAt}>
                        {new Date(job.createdAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </time>
                    </div>
                    {job.lastError && (
                      <p className="mail-job-reason">
                        {job.lastError.startsWith("brevo_401")
                          ? "Brevo authorization needs attention. Check the API key and authorized server IPs."
                          : "The provider could not accept this message. Queued messages retry automatically."}
                      </p>
                    )}
                    {job.status === "queued" && job.attempts > 0 && (
                      <p className="mail-job-reason">
                        Next attempt:{" "}
                        {new Date(job.nextAttemptAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    )}
                  </div>
                  {job.status === "failed" && (
                    <Button
                      variant="secondary"
                      busy={retrying === job.id}
                      disabled={!!retrying}
                      onClick={async () => {
                        setRetrying(job.id);
                        try {
                          await apiFetch(`/api/admin/mail/${job.id}/retry`, {
                            method: "POST",
                          });
                          toast.success("The message is queued for retry.");
                          refresh();
                        } catch (error) {
                          toast.error(error.message);
                        } finally {
                          setRetrying(null);
                        }
                      }}
                    >
                      <RefreshCw size={14} />
                      Retry message
                    </Button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="panel">
              <EmptyState
                icon={Mail}
                title={
                  filter === "all"
                    ? "Your delivery history starts here"
                    : "No messages in this view"
                }
              >
                Contact receipts and notification emails will appear here as
                people use the platform.
              </EmptyState>
            </div>
          )}
          {(cursor || data?.nextCursor) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {cursor && (
                <Button variant="secondary" onClick={() => setCursor(null)}>
                  Newest messages
                </Button>
              )}
              {data?.nextCursor && (
                <Button
                  variant="secondary"
                  onClick={() => setCursor(data.nextCursor)}
                >
                  Older messages
                </Button>
              )}
            </div>
          )}
          <p className="mt-4 text-xs leading-6 text-muted">
            Submitted messages have been accepted by the email provider. Inbox
            delivery depends on the recipient’s mail service.
          </p>
        </>
      )}
    </section>
  );
}
