"use client";
import { useState } from "react";
import Link from "next/link";
import UserAvatar from "./UserAvatar";
import { Copy, MailPlus, ShieldCheck, Users } from "lucide-react";
import { STAFF_PERMISSION_LABELS } from "@shared/learning.mjs";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import {
  Button,
  EmptyState,
  Field,
  LoadError,
  Modal,
  PageLoader,
  StatusBadge,
  formatDate,
  useToast,
} from "./ui";
const DEFAULT = {
  email: "",
  role: "admin",
  permissions: ["resources", "feedback", "reports"],
  managedSubjectIds: [],
  expiresInHours: 48,
};
export default function InvitationsPage() {
  const { user } = usePlatform();
  const { data, loading, error, refresh } = useApi("/api/admin/invitations");
  const categories = useApi("/api/categories");
  const toast = useToast();
  const [form, setForm] = useState(DEFAULT),
    [invite, setInvite] = useState(false),
    [review, setReview] = useState(null),
    [note, setNote] = useState(""),
    [filter, setFilter] = useState("all"),
    [busy, setBusy] = useState(false),
    [link, setLink] = useState(null);
  const subjects = (categories.data?.categories || []).filter(
    (item) =>
      item.kind === "subject" &&
      (!user.managedSubjectIds.length ||
        user.role === "super_admin" ||
        user.managedSubjectIds.includes(item.id)),
  );
  const change = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function act(invitation, action) {
    setBusy(true);
    try {
      const result = await apiFetch(`/api/admin/invitations/${invitation.id}`, {
        method: "POST",
        body: JSON.stringify({
          action,
          note: note || undefined,
          expiresInHours: 48,
        }),
      });
      if (result.invitationUrl) setLink(result.invitationUrl);
      setReview(null);
      setNote("");
      refresh();
      toast.success(
        action === "approve"
          ? "Administrator profile approved."
          : action === "reject"
            ? "The profile review has been recorded."
            : action === "resend"
              ? "A new invitation has been queued."
              : "The invitation has been revoked.",
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  const items = (data?.invitations || []).filter(
    (item) => filter === "all" || item.status === filter,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            A thoughtful way to grow your team
          </p>
          <h1>The right people. The right access.</h1>
          <p>
            Invite staff, assign responsibilities, and review every profile
            before access begins.
          </p>
        </div>
        <Button
          disabled={loading || !data?.setupAvailable}
          onClick={() => {
            setForm({
              ...DEFAULT,
              permissions: DEFAULT.permissions.filter((permission) =>
                data.availablePermissions.includes(permission),
              ),
              managedSubjectIds:
                user.role !== "super_admin" && user.managedSubjectIds.length
                  ? [...user.managedSubjectIds]
                  : [],
            });
            setInvite(true);
          }}
        >
          <MailPlus size={17} />
          Invite administrator
        </Button>
      </div>
      <section className="panel invitation-workflow-note">
        <ShieldCheck size={23} />
        <div>
          <strong>Invited. Verified. Approved.</strong>
          <p>
            Recipients create their own profile and password from a single-use
            invitation. They can sign in only after an authorized administrator
            approves their application.
          </p>
        </div>
      </section>
      <div
        className="mail-filter-tabs"
        aria-label="Filter administrator invitations"
      >
        {[
          ["all", "All invitations"],
          ["pending", "Invited"],
          ["submitted", "Awaiting review"],
          ["approved", "Approved"],
          ["rejected", "Not approved"],
          ["expired", "Expired"],
          ["revoked", "Revoked"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={`btn ${filter === value ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {loading ? (
        <PageLoader />
      ) : error ? (
        <LoadError onRetry={refresh} />
      ) : !items.length ? (
        <div className="panel">
          <EmptyState title="Room for your next teammate" icon={Users}>
            Invitations and submitted profiles will appear here.
          </EmptyState>
        </div>
      ) : (
        <div className="invitation-list">
          {items.map((item) => (
            <article className="panel invitation-card" key={item.id}>
              <div className="invitation-card-heading">
                {item.applicant && (
                  <UserAvatar user={item.applicant} size={42} />
                )}
                <div>
                  <h2>{item.applicant?.name || item.email}</h2>
                  {item.applicant && <p>{item.email}</p>}
                </div>
                <StatusBadge status={item.status} />
              </div>
              <div className="invitation-card-meta">
                <span>{item.role.replaceAll("_", " ")}</span>
                <span>Invited by {item.invitedBy.name}</span>
                <span>
                  {item.status === "pending" || item.status === "expired"
                    ? `Expires ${new Date(item.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
                    : `Updated ${formatDate(item.updatedAt)}`}
                </span>
              </div>
              <div className="invitation-permission-chips">
                {item.permissions.map((permission) => (
                  <span key={permission}>
                    {STAFF_PERMISSION_LABELS[permission] || permission}
                  </span>
                ))}
              </div>
              <div className="invitation-actions">
                {item.status === "submitted" ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setReview(item);
                      setNote("");
                    }}
                  >
                    Review profile
                  </Button>
                ) : null}
                {["pending", "expired"].includes(item.status) && (
                  <Button
                    variant="secondary"
                    busy={busy}
                    onClick={() => act(item, "resend")}
                  >
                    Send a new link
                  </Button>
                )}
                {["pending", "submitted"].includes(item.status) && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setReview({ ...item, revoke: true });
                      setNote("");
                    }}
                  >
                    Revoke invitation
                  </Button>
                )}
                {item.status === "approved" && user.role === "super_admin" && (
                  <Link
                    href="/dashboard/admin/users"
                    className="text-sm font-semibold text-brand"
                  >
                    Manage account access
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <Modal
        open={invite}
        onClose={() => !busy && setInvite(false)}
        title="Invite an administrator"
        busy={busy}
        wide
      >
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              const result = await apiFetch("/api/admin/invitations", {
                method: "POST",
                body: JSON.stringify(form),
              });
              setInvite(false);
              setLink(result.invitationUrl);
              refresh();
              toast.success("The invitation is queued for delivery.");
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Their email address" required>
            <input
              className="control"
              type="email"
              required
              maxLength={200}
              value={form.email}
              onChange={(event) => change("email", event.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Administrator role">
              <select
                className="control"
                value={form.role}
                onChange={(event) => change("role", event.target.value)}
              >
                <option value="admin">Administrator</option>
                {data?.canInviteSuperAdmin && (
                  <option value="super_admin">Super administrator</option>
                )}
              </select>
            </Field>
            <Field label="Invitation expires after">
              <select
                className="control"
                value={form.expiresInHours}
                onChange={(event) =>
                  change("expiresInHours", Number(event.target.value))
                }
              >
                {[
                  [24, "24 hours"],
                  [48, "48 hours"],
                  [72, "3 days"],
                  [168, "7 days"],
                ].map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {form.role === "super_admin" ? (
            <p className="text-sm leading-7 text-muted">
              Super administrators can manage all platform areas, staff access,
              and subjects.
            </p>
          ) : (
            <>
              <fieldset className="invitation-permission-fields">
                <legend>Responsibilities</legend>
                {(data?.availablePermissions || []).map((permission) => (
                  <label className="checkbox-row" key={permission}>
                    <input
                      type="checkbox"
                      checked={form.permissions.includes(permission)}
                      onChange={(event) =>
                        change(
                          "permissions",
                          event.target.checked
                            ? [...form.permissions, permission]
                            : form.permissions.filter(
                                (value) => value !== permission,
                              ),
                        )
                      }
                    />
                    {STAFF_PERMISSION_LABELS[permission]}
                  </label>
                ))}
              </fieldset>
              <fieldset className="invitation-permission-fields">
                <legend>Subjects they can manage</legend>
                <p>
                  {user.role !== "super_admin" && user.managedSubjectIds.length
                    ? "Choose from your assigned subjects."
                    : "Leave subjects unchecked to assign all subjects."}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {subjects.map((subject) => (
                    <label className="checkbox-row" key={subject.id}>
                      <input
                        type="checkbox"
                        checked={form.managedSubjectIds.includes(subject.id)}
                        onChange={(event) =>
                          change(
                            "managedSubjectIds",
                            event.target.checked
                              ? [...form.managedSubjectIds, subject.id]
                              : form.managedSubjectIds.filter(
                                  (value) => value !== subject.id,
                                ),
                          )
                        }
                      />
                      {subject.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              type="button"
              disabled={busy}
              onClick={() => setInvite(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              busy={busy}
              disabled={form.role === "admin" && !form.permissions.length}
            >
              Send invitation
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!review}
        onClose={() => !busy && setReview(null)}
        title={
          review?.revoke
            ? "Revoke this invitation?"
            : "Review administrator profile"
        }
        busy={busy}
        wide
      >
        {review?.revoke ? (
          <p className="text-sm leading-7 text-muted">
            The invitation for {review.email} will stop working. A submitted
            profile will not receive access.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="invitation-applicant-summary">
              <h3>{review?.applicant?.name}</h3>
              <p>{review?.email}</p>
              <p>
                {review?.applicant?.staffTitle} ·{" "}
                {review?.applicant?.institution}
              </p>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold">
                About this applicant
              </h4>
              <p className="whitespace-pre-wrap text-sm leading-7 text-muted">
                {review?.applicant?.bio}
              </p>
            </div>
            <Field
              label="Review note"
              hint="Optional. A rejection note is included in the applicant’s email."
            >
              <textarea
                className="control"
                rows={3}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setReview(null)}
          >
            Cancel
          </Button>
          {review?.revoke ? (
            <Button
              variant="danger"
              busy={busy}
              onClick={() => act(review, "revoke")}
            >
              Revoke invitation
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                busy={busy}
                onClick={() => act(review, "reject")}
              >
                Do not approve
              </Button>
              <Button busy={busy} onClick={() => act(review, "approve")}>
                Approve profile
              </Button>
            </>
          )}
        </div>
      </Modal>
      <Modal
        open={!!link}
        onClose={() => setLink(null)}
        title="Your invitation is ready"
      >
        <p className="text-sm leading-7 text-muted">
          The invitation is queued for email delivery. You can also copy this
          private link for the intended recipient. It expires at the time set on
          the invitation.
        </p>
        <input
          className="control mt-4"
          value={link || ""}
          readOnly
          aria-label="Private invitation link"
          onFocus={(event) => event.target.select()}
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                toast.success("The invitation link has been copied.");
              } catch {
                toast.error("Select the link and copy it manually.");
              }
            }}
          >
            <Copy size={15} />
            Copy link
          </Button>
          <Button onClick={() => setLink(null)}>Done</Button>
        </div>
      </Modal>
    </>
  );
}
