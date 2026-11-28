"use client";
import { useState } from "react";
import { Plus, Pencil, Trash2, Shapes } from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import {
  LoadError,
  Button,
  EmptyState,
  Field,
  Modal,
  PageLoader,
  useToast,
} from "./ui";
const DEFAULT = { name: "", kind: "subject", color: "blue", parentId: null };
export default function CategoriesPage() {
  const { user } = usePlatform();
  const { data, loading, error, refresh } = useApi("/api/categories");
  const toast = useToast();
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(DEFAULT);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const restricted = user.role === "admin" && user.managedSubjectIds.length > 0;
  const categories = data?.categories || [];
  const items = categories.filter((c) => !filter || c.kind === filter);
  const change = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const parentName = (id) =>
    categories.find((item) => item.id === id)?.name || "None";
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            A place for everything
          </p>
          <h1>Organize the learning library.</h1>
          <p>
            Subjects, academic levels, curricula, grades, courses, and topics
            help students find their way.
          </p>
        </div>
        {!restricted && (
          <Button
            onClick={() => {
              setEdit({});
              setForm(DEFAULT);
            }}
          >
            <Plus size={16} />
            Add category
          </Button>
        )}
      </div>
      {restricted && (
        <div className="panel mb-5 p-4 text-sm leading-6 text-muted">
          You can manage resources in your assigned subjects. Ask a super
          administrator to update the platform’s categories.
        </div>
      )}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {[
          ["", "All categories"],
          ["subject", "Subjects"],
          ["level", "Academic levels"],
          ["curriculum", "Curricula"],
          ["grade", "Grades"],
          ["course", "Courses"],
          ["topic", "Topics"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={`btn ${filter === value ? "btn-primary" : "btn-secondary"}`}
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
          <EmptyState title="A little structure starts here" icon={Shapes}>
            Add a category to give your learning resources a useful home.
          </EmptyState>
        </div>
      ) : (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Type</th>
                <th>Parent category</th>
                {!restricted && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span
                      className={`inline-flex items-center gap-2 font-semibold subject-${item.color}`}
                    >
                      <span className="category-color" />
                      {item.name}
                    </span>
                  </td>
                  <td className="capitalize text-muted">{item.kind}</td>
                  <td className="text-muted">{parentName(item.parentId)}</td>
                  {!restricted && (
                    <td>
                      <div className="table-actions">
                        <button
                          className="icon-button"
                          title="Edit category"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => {
                            setEdit(item);
                            setForm({
                              name: item.name,
                              kind: item.kind,
                              color: item.color,
                              parentId: item.parentId,
                            });
                          }}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-button"
                          title="Delete category"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => {
                            setRemove(item);
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={Boolean(edit)}
        onClose={() => setEdit(null)}
        title={edit?.id ? "Edit category" : "Add a category"}
        busy={busy}
      >
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            try {
              await apiFetch(
                edit.id ? `/api/categories/${edit.id}` : "/api/categories",
                {
                  method: edit.id ? "PATCH" : "POST",
                  body: JSON.stringify(form),
                },
              );
              setEdit(null);
              refresh();
              toast("Category saved.");
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Category name" required>
            <input
              className="control"
              required
              minLength={2}
              maxLength={100}
              value={form.name}
              onChange={(event) => change("name", event.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Type">
              <select
                className="control"
                value={form.kind}
                onChange={(event) => change("kind", event.target.value)}
              >
                {[
                  "subject",
                  "level",
                  "curriculum",
                  "grade",
                  "course",
                  "topic",
                ].map((v) => (
                  <option key={v} value={v}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Color">
              <select
                className="control"
                value={form.color}
                onChange={(event) => change("color", event.target.value)}
              >
                {["blue", "green", "purple", "amber", "rose", "teal"].map(
                  (v) => (
                    <option key={v} value={v}>
                      {v[0].toUpperCase() + v.slice(1)}
                    </option>
                  ),
                )}
              </select>
            </Field>
          </div>
          <Field label="Parent category">
            <select
              className="control"
              value={form.parentId || ""}
              onChange={(event) =>
                change("parentId", event.target.value || null)
              }
            >
              <option value="">No parent category</option>
              {categories
                .filter((item) => item.id !== edit?.id)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.kind}
                  </option>
                ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setEdit(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Save category
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(remove)}
        onClose={() => setRemove(null)}
        title="Delete this category?"
        busy={busy}
      >
        <p className="text-sm leading-7 text-muted">
          Remove “{remove?.name}”? Categories with resources, child categories,
          or administrator assignments must be cleared before they can be
          removed.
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
                await apiFetch(`/api/categories/${remove.id}`, {
                  method: "DELETE",
                });
                setRemove(null);
                refresh();
                toast("Category removed.");
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Delete category
          </Button>
        </div>
      </Modal>
    </>
  );
}
