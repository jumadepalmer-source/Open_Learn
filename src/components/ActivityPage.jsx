"use client";
import { useState } from "react";
import {
  Activity,
  Megaphone,
  Plus,
  Trash2,
  Database,
  Sparkles,
  ShieldCheck,
  FolderOpen,
  Mail,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import ContactInbox from "./ContactInbox";
import MailStatus from "./MailStatus";
import {
  LoadError,
  Button,
  EmptyState,
  Field,
  Modal,
  PageLoader,
  formatDate,
  useToast,
} from "./ui";
export default function ActivityPage() {
  const { data, loading, error, refresh } = useApi("/api/admin/audit");
  const system = useApi("/api/admin/system");
  const dashboard = useApi("/api/dashboard");
  const toast = useToast();
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(null);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">Platform oversight</p>
          <h1>Keep a clear view of your platform.</h1>
          <p>
            Review important actions, check platform connections, and share
            notices with learners.
          </p>
        </div>
        <Button
          onClick={() => {
            setCreate(true);
          }}
        >
          <Plus size={17} />
          Publish a notice
        </Button>
      </div>
      <ContactInbox />
      <MailStatus />
      <section className="mb-8">
        <div className="section-heading">
          <h2>Platform connections</h2>
          <button
            className="text-sm font-semibold text-brand"
            onClick={system.refresh}
          >
            Refresh
          </button>
        </div>
        {system.error ? (
          <LoadError onRetry={system.refresh} />
        ) : (
          <div className="connections-grid">
            {[
              [Database, "Database", "database"],
              [Sparkles, "Cyiper assistant", "assistant"],
              [ShieldCheck, "Student Google sign-in", "studentSignIn"],
              [FolderOpen, "Resource storage", "storage"],
              [Mail, "Password reset email", "passwordResetEmail"],
            ].map(([Icon, label, key]) => (
              <div className="panel connection-card" key={key}>
                <Icon size={19} className="text-brand" />
                <strong>{label}</strong>
                <span
                  className={
                    system.data?.connections[key] === "setup_required" ||
                    system.data?.connections[key] === "offline"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-accent"
                  }
                >
                  {system.loading
                    ? "Checking…"
                    : system.data?.connections[key]?.replaceAll("_", " ")}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="mb-8">
        <div className="section-heading">
          <h2>Notices for your learners</h2>
        </div>
        {dashboard.data?.notices.length ? (
          <div className="space-y-3">
            {dashboard.data.notices.map((notice) => (
              <article className="panel notice-card" key={notice.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3>{notice.title}</h3>
                    <p className="whitespace-pre-line">{notice.body}</p>
                    <time dateTime={notice.createdAt}>
                      {formatDate(notice.createdAt)}
                    </time>
                  </div>
                  <button
                    className="icon-button"
                    title="Remove notice"
                    aria-label={`Remove notice ${notice.title}`}
                    onClick={() => {
                      setRemove(notice);
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">
            Published notices will appear here and on the learning dashboard.
          </p>
        )}
      </section>
      <section>
        <div className="section-heading">
          <h2>Administrative activity</h2>
          <span className="text-xs text-muted">Most recent 100 actions</span>
        </div>
        {loading ? (
          <PageLoader />
        ) : error ? (
          <LoadError onRetry={refresh} />
        ) : !data.logs.length ? (
          <div className="panel">
            <EmptyState icon={Activity} title="The activity log starts here">
              Important content and account actions will be recorded as your
              team uses the platform.
            </EmptyState>
          </div>
        ) : (
          <div className="panel table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Details</th>
                  <th>By</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap font-semibold capitalize">
                      {log.action.replaceAll(".", " · ").replaceAll("_", " ")}
                    </td>
                    <td className="max-w-xs break-words text-muted">
                      {log.detail || log.entityType}
                    </td>
                    <td>{log.actor.name}</td>
                    <td className="whitespace-nowrap text-xs text-muted">
                      {formatDate(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Modal
        open={create}
        onClose={() => setCreate(false)}
        title="Publish a learning notice"
        busy={busy}
      >
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setBusy(true);
            try {
              await apiFetch("/api/notices", {
                method: "POST",
                body: JSON.stringify({
                  title: form.get("title"),
                  body: form.get("body"),
                }),
              });
              setCreate(false);
              refresh();
              dashboard.refresh();
              toast("Your notice has been published.");
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Title" required>
            <input
              className="control"
              name="title"
              required
              minLength={3}
              maxLength={160}
            />
          </Field>
          <Field
            label="Message"
            required
            hint="This notice appears on every signed-in learner’s dashboard."
          >
            <textarea
              className="control"
              name="body"
              required
              rows={5}
              minLength={5}
              maxLength={3000}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setCreate(false)}
            >
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Publish notice
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(remove)}
        onClose={() => setRemove(null)}
        title="Remove this notice?"
        busy={busy}
      >
        <p className="text-sm leading-7 text-muted">
          “{remove?.title}” will be removed from the learning dashboard.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setRemove(null)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await apiFetch(`/api/notices/${remove.id}`, {
                  method: "DELETE",
                });
                setRemove(null);
                dashboard.refresh();
                refresh();
                toast("Notice removed.");
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Remove notice
          </Button>
        </div>
      </Modal>
    </>
  );
}
