"use client";
import Link from "next/link";
import { useState } from "react";
import { Pencil, Search, Users, ShieldCheck, MailPlus } from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import {
  LoadError,
  Button,
  EmptyState,
  Field,
  Modal,
  PageLoader,
  StatusBadge,
  formatDate,
  useToast,
} from "./ui";
import { STAFF_PERMISSION_LABELS } from "@shared/learning.mjs";
import { DEFAULT_STAFF_PERMISSIONS } from "@backend/lib/permissions";
export default function AccountsPage() {
  const { user } = usePlatform(),
    accounts = useApi("/api/admin/users"),
    categories = useApi("/api/categories"),
    toast = useToast();
  const [query, setQuery] = useState(""),
    [edit, setEdit] = useState(null),
    [form, setForm] = useState({}),
    [busy, setBusy] = useState(false);
  const users = (accounts.data?.users || []).filter((item) =>
    (item.name + " " + item.email).toLowerCase().includes(query.toLowerCase()),
  );
  const subjects = (categories.data?.categories || []).filter(
    (item) => item.kind === "subject",
  );
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const toggle = (key, value, checked) =>
    change(
      key,
      checked
        ? [...(form[key] || []), value]
        : (form[key] || []).filter((item) => item !== value),
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">Platform governance</p>
          <h1>The right access for everyone.</h1>
          <p>
            Review accounts, assign responsibilities, and protect your learning
            community.
          </p>
        </div>
        <Link className="btn btn-primary" href="/dashboard/admin/invitations">
          <MailPlus size={17} />
          Invite an administrator
        </Link>
      </div>
      <div className="panel mb-5 p-4 text-sm leading-7 text-muted">
        <strong className="inline-flex items-center gap-2 text-fg">
          <ShieldCheck size={17} />
          Access starts with approval
        </strong>
        <p>
          Students sign in through Google. Invited staff create their own
          profiles and passwords, then wait for an authorized administrator to
          review them.
        </p>
      </div>
      <div className="search-control mb-5 max-w-lg">
        <Search size={18} />
        <input
          className="control"
          placeholder="Find a person by name or email…"
          aria-label="Search accounts"
          value={query}
          maxLength={200}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {accounts.loading ? (
        <PageLoader />
      ) : accounts.error ? (
        <LoadError onRetry={accounts.refresh} />
      ) : !users.length ? (
        <div className="panel">
          <EmptyState icon={Users} title="No accounts match your search">
            Try a different name or email.
          </EmptyState>
        </div>
      ) : (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Status</th>
                <th>Subjects</th>
                <th>Sign-in protection</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id}>
                  <td className="table-title">
                    {item.name}
                    {item.id === user.id && <small>You</small>}
                    <small>{item.email}</small>
                  </td>
                  <td className="capitalize">
                    {item.role.replaceAll("_", " ")}
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                  <td>
                    {item.role === "student"
                      ? "Published material"
                      : !item.managedSubjectIds.length
                        ? "All subjects"
                        : item.managedSubjectIds
                            .map(
                              (id) =>
                                subjects.find((s) => s.id === id)?.name ||
                                "Assigned subject",
                            )
                            .join(", ")}
                  </td>
                  <td>
                    {item.role === "student"
                      ? "Google sign-in"
                      : item.mfaEnabledAt
                        ? "Google Authenticator enabled"
                        : "Password only"}
                    {item.lastSignInAt && (
                      <small className="block text-muted">
                        Last sign-in {formatDate(item.lastSignInAt)}
                      </small>
                    )}
                  </td>
                  <td>{formatDate(item.createdAt)}</td>
                  <td>
                    {["pending_review", "rejected"].includes(item.status) ? (
                      <Link
                        href="/dashboard/admin/invitations"
                        className="text-brand"
                      >
                        Review profile
                      </Link>
                    ) : (
                      <button
                        className="icon-button"
                        disabled={item.id === user.id}
                        aria-label={`Manage ${item.name}`}
                        onClick={() => {
                          setEdit(item);
                          setForm({
                            ...item,
                            staffPermissions: item.staffPermissions.length
                              ? item.staffPermissions
                              : DEFAULT_STAFF_PERMISSIONS,
                          });
                        }}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={Boolean(edit)}
        onClose={() => setEdit(null)}
        title="Manage account access"
        busy={busy}
        wide
      >
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            try {
              await apiFetch(`/api/admin/users/${edit.id}`, {
                method: "PATCH",
                body: JSON.stringify({
                  status: form.status,
                  ...(edit.role !== "student"
                    ? {
                        role: form.role,
                        managedSubjectIds: form.managedSubjectIds,
                        ...(form.role === "admin"
                          ? { staffPermissions: form.staffPermissions }
                          : {}),
                      }
                    : {}),
                }),
              });
              setEdit(null);
              accounts.refresh();
              toast.success(
                "Account access updated. Existing sessions have been signed out.",
              );
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="rounded-lg bg-subtle p-3">
            <strong>{edit?.name}</strong>
            <p className="text-sm text-muted">{edit?.email}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {edit?.role !== "student" && (
              <Field label="Staff role">
                <select
                  className="control"
                  value={form.role || "admin"}
                  onChange={(event) => change("role", event.target.value)}
                >
                  <option value="admin">Administrator</option>
                  <option value="super_admin">Super administrator</option>
                </select>
              </Field>
            )}
            <Field label="Account status">
              <select
                className="control"
                value={form.status || "active"}
                onChange={(event) => change("status", event.target.value)}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </Field>
          </div>
          {form.role === "admin" && (
            <>
              <fieldset className="permission-options">
                <legend>Responsibilities</legend>
                {Object.entries(STAFF_PERMISSION_LABELS).map(([key, label]) => (
                  <label className="checkbox-row" key={key}>
                    <input
                      type="checkbox"
                      checked={form.staffPermissions?.includes(key) || false}
                      onChange={(event) =>
                        toggle("staffPermissions", key, event.target.checked)
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <fieldset className="permission-options">
                <legend>Assigned subjects</legend>
                <p className="text-sm text-muted">
                  Leave unchecked for all subjects.
                </p>
                {subjects.map((subject) => (
                  <label className="checkbox-row" key={subject.id}>
                    <input
                      type="checkbox"
                      checked={
                        form.managedSubjectIds?.includes(subject.id) || false
                      }
                      onChange={(event) =>
                        toggle(
                          "managedSubjectIds",
                          subject.id,
                          event.target.checked,
                        )
                      }
                    />
                    {subject.name}
                  </label>
                ))}
              </fieldset>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setEdit(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              busy={busy}
              disabled={form.role === "admin" && !form.staffPermissions?.length}
            >
              Save access
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
