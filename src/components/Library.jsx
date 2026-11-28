"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useAnimate,
  useReducedMotion,
} from "framer-motion";
import {
  BookOpen,
  Bookmark,
  Search,
  SlidersHorizontal,
  Plus,
  Pencil,
  Archive,
  Eye,
  Trash2,
  Send,
  FileText,
  LayoutGrid,
  List,
  Rows3,
  RefreshCw,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import ResourceCard from "./ResourceCard";
import ResourceSearch from "./ResourceSearch";
import { FileIdentity } from "./FileTypeIcon";
import ResourceSkeleton from "./ResourceSkeleton";
import ResourcePagination from "./ResourcePagination";
import { paginationInput, paginationRange } from "@shared/pagination.mjs";
import { RESOURCE_TYPES, RESOURCE_TYPE_LABELS } from "@shared/learning.mjs";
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
export default function Library({ saved = false, manage = false }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { user, libraryView: view, setLibraryView: setView } = usePlatform();
  const [changingView, setChangingView] = useState(false);
  const [resourceGrid, animateView] = useAnimate();
  const viewTransition = useRef(0);
  const facets = useApi("/api/resources/facets");
  const [query, setQuery] = useState(params.get("q") || "");
  const [advanced, setAdvanced] = useState(manage);
  const reduced = useReducedMotion();
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(null);
  const results = useRef(null);
  const pageChanged = useRef(false);
  const urlParams = new URLSearchParams(params.toString());
  if (saved) urlParams.set("bookmarked", "true");
  const { requestedPage, pageSize } = paginationInput(urlParams, 6);
  urlParams.set("page", String(requestedPage));
  urlParams.set("pageSize", String(pageSize));
  urlParams.sort();
  const { data, loading, error, refresh } = useApi(
    `/api/resources?${urlParams}`,
  );
  const categories = useApi("/api/categories");
  const setFilter = (key, value) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    if (key === "page" || key === "pageSize") pageChanged.current = true;
    const href = `${pathname}${next.size ? "?" + next : ""}`;
    (key === "page" ? router.push : router.replace)(href, {
      scroll: false,
    });
  };
  useEffect(() => {
    if (!data || loading || error) return;
    if (requestedPage !== data.page) {
      const next = new URLSearchParams(params.toString());
      if (data.page === 1) next.delete("page");
      else next.set("page", String(data.page));
      router.replace(`${pathname}${next.size ? "?" + next : ""}`, {
        scroll: false,
      });
    }
    if (pageChanged.current) {
      pageChanged.current = false;
      results.current?.scrollIntoView({
        behavior: reduced ? "instant" : "smooth",
        block: "start",
      });
    }
  }, [data, loading, error, requestedPage, params, pathname, router, reduced]);
  useEffect(() => {
    const next = params.get("q") || "";
    setQuery(next);
  }, [params]);
  const search = (event) => {
    event.preventDefault();
    setFilter("q", query.trim());
  };
  const allCategories = categories.data?.categories || [];
  const filterOptions = [
    [
      "subjectId",
      "Subject",
      allCategories
        .filter((c) => c.kind === "subject")
        .map((c) => [c.id, c.name]),
    ],
    [
      "educationLevel",
      "Academic level",
      allCategories
        .filter((c) => c.kind === "level")
        .map((c) => [c.name, c.name]),
    ],
    [
      "curriculum",
      "Curriculum",
      allCategories
        .filter((c) => c.kind === "curriculum")
        .map((c) => [c.name, c.name]),
    ],
    [
      "type",
      "Resource type",
      RESOURCE_TYPES.map((v) => [v, RESOURCE_TYPE_LABELS[v]]),
    ],
  ];
  useEffect(
    () => () => {
      viewTransition.current++;
    },
    [],
  );
  const selectView = async (value) => {
    if (value === view || changingView) return;
    const turn = ++viewTransition.current;
    const element = resourceGrid.current;
    const apply = () => {
      setView(value);
      try {
        localStorage.setItem("openlearn:library-view", value);
      } catch {}
    };
    if (reduced || !element) {
      apply();
      return;
    }
    setChangingView(true);
    await animateView(
      element,
      { opacity: 0 },
      { duration: 0.08, ease: "easeOut" },
    );
    if (turn !== viewTransition.current) return;
    apply();
    await new Promise(requestAnimationFrame);
    if (turn !== viewTransition.current) return;
    await animateView(
      element,
      { opacity: 1 },
      { duration: 0.14, ease: "easeOut" },
    );
    if (turn === viewTransition.current) setChangingView(false);
  };
  const changeStatus = async (resource, status) => {
    setBusy(resource.id);
    try {
      await apiFetch(`/api/resources/${resource.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast(
        `Resource ${status === "published" ? "published" : status === "draft" ? "moved to drafts" : "archived"}.`,
      );
      refresh();
    } catch (error) {
      toast(error.message, true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            {manage ? "Content administration" : "Make room for discovery"}
          </p>
          <h1>
            {manage
              ? "Manage learning resources"
              : saved
                ? "Saved for later"
                : "Your resource library"}
          </h1>
          <p>
            {manage
              ? "Prepare, organize, and publish the materials students learn from."
              : saved
                ? "The useful things you’ve kept close. Pick up a resource when you’re ready."
                : "Good material, thoughtfully organized. Find something worth exploring."}
          </p>
        </div>
        {manage && (
          <Link
            href="/dashboard/admin/resources/new"
            className="btn btn-primary"
          >
            <Plus size={17} />
            Add a resource
          </Link>
        )}
      </div>
      <section
        className="panel library-filters"
        aria-label="Resource search and filters"
      >
        <form onSubmit={search} className="flex items-center gap-2">
          <ResourceSearch
            value={query}
            onChange={setQuery}
            className="flex-1"
            label="Search the resource library"
            placeholder="Search a title, topic, or subject…"
          />
          <Button type="submit">Search</Button>
          <button
            type="button"
            className="icon-button"
            aria-label="More filters"
            aria-expanded={advanced}
            aria-controls="advanced-resource-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            <SlidersHorizontal size={19} />
          </button>
        </form>
        <div className="filter-grid">
          {filterOptions.map(([key, label, options]) => (
            <Field label={label} key={key}>
              <select
                className="control"
                value={params.get(key) || ""}
                onChange={(event) => setFilter(key, event.target.value)}
              >
                <option value="">All {label.toLowerCase()}s</option>
                {options.map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {advanced && (
            <motion.div
              id="advanced-resource-filters"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{
                duration: reduced ? 0 : 0.24,
                ease: [0.2, 0.65, 0.3, 1],
              }}
              style={{ overflow: "hidden", display: "flow-root" }}
            >
              <div className="filter-grid">
                <Field label="Grade or class">
                  <select
                    className="control"
                    value={params.get("grade") || ""}
                    onChange={(event) => setFilter("grade", event.target.value)}
                  >
                    <option value="">All grades</option>
                    {allCategories
                      .filter((c) => c.kind === "grade")
                      .map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </Field>
                {[
                  ["course", "Course"],
                  ["topic", "Topic"],
                  ["subtopic", "Subtopic"],
                  ["targetGroup", "Target group"],
                  ["educationalCategory", "Learning category"],
                ].map(([key, label]) => (
                  <Field label={label} key={key}>
                    <select
                      className="control"
                      value={params.get(key) || ""}
                      onChange={(event) => setFilter(key, event.target.value)}
                    >
                      <option value="">All {label.toLowerCase()}s</option>
                      {(facets.data?.facets[key] || []).map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </Field>
                ))}
                {manage && (
                  <Field label="Publication status">
                    <select
                      className="control"
                      value={params.get("status") || ""}
                      onChange={(event) =>
                        setFilter("status", event.target.value)
                      }
                    >
                      <option value="">All statuses</option>
                      {["draft", "published", "archived"].map((v) => (
                        <option value={v} key={v}>
                          {v[0].toUpperCase() + v.slice(1)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {categories.error && (
          <p className="mt-3 text-sm text-muted">
            Categories could not be loaded. You can still search by keyword.
          </p>
        )}
      </section>
      <div className="filter-summary resource-results-start" ref={results}>
        <span>
          {loading
            ? "Finding your resources…"
            : `${data?.total || 0} ${data?.total === 1 ? "resource" : "resources"}${saved ? " saved" : " available"}`}
        </span>
        {!manage && (
          <div
            className="library-view-controls"
            role="group"
            aria-label="Resource display"
          >
            {[
              ["cards", "Cards", Rows3],
              ["grid", "Compact grid", LayoutGrid],
              ["list", "List", List],
            ].map(([value, label, Icon]) => (
              <button
                className="icon-button"
                key={value}
                title={label}
                aria-label={`${label} view`}
                aria-pressed={view === value}
                disabled={changingView}
                onClick={() => selectView(value)}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        )}
        {!manage && user.role === "student" && (
          <button
            onClick={() => {
              const next = new URLSearchParams();
              for (const key of [
                "educationLevel",
                "curriculum",
                "grade",
                "course",
                "topic",
              ])
                if (user[key]) next.set(key, user[key]);
              if (user.preferredSubjectIds?.length === 1)
                next.set("subjectId", user.preferredSubjectIds[0]);
              router.replace(`${pathname}?${next}`, { scroll: false });
            }}
          >
            Use my preferences
          </button>
        )}
        {params.size > 0 && (
          <button
            onClick={() => {
              setQuery("");
              router.replace(pathname, { scroll: false });
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      {loading ? (
        <ResourceSkeleton view={view} manage={manage} />
      ) : error ? (
        <LoadError onRetry={refresh} />
      ) : !data.resources.length ? (
        <div className="panel">
          <EmptyState
            icon={saved ? Bookmark : BookOpen}
            title={
              params.size
                ? "No resources match those filters"
                : saved
                  ? "Your saved collection starts here"
                  : "No learning resources yet"
            }
            action={
              <Link
                className="btn btn-secondary"
                href={
                  manage
                    ? "/dashboard/admin/resources/new"
                    : "/dashboard/library"
                }
              >
                {manage ? "Add the first resource" : "Explore the library"}
              </Link>
            }
          >
            {params.size
              ? "Try a different keyword or clear a filter to make a little more room."
              : saved
                ? "Use the bookmark button on any resource to save it here for later."
                : "Published resources will appear here when your administrators add them."}
          </EmptyState>
        </div>
      ) : manage ? (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Learning resource</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Added</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.resources.map((resource) => (
                <tr key={resource.id}>
                  <td className="table-title">
                    <Link href={`/dashboard/library/${resource.id}`}>
                      {resource.title}
                    </Link>
                    <small className="capitalize">
                      {RESOURCE_TYPE_LABELS[resource.type]} ·{" "}
                      {resource.educationLevel}
                    </small>
                    {resource.hasFile && (
                      <FileIdentity
                        file={resource}
                        compact
                        size={22}
                        className="mt-2"
                      />
                    )}
                    <small>
                      Cyiper: {resource.indexStatus}
                      {["failed", "unsupported"].includes(
                        resource.indexStatus,
                      ) && (
                        <button
                          className="ml-2 text-brand"
                          disabled={busy === resource.id}
                          onClick={async () => {
                            setBusy(resource.id);
                            try {
                              await apiFetch(
                                `/api/resources/${resource.id}/index`,
                                { method: "POST" },
                              );
                              toast.success(
                                "Document processing has been queued.",
                              );
                              refresh();
                            } catch (error) {
                              toast.error(error.message);
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          Retry processing
                        </button>
                      )}
                    </small>
                  </td>
                  <td>{resource.subject.name}</td>
                  <td>
                    <StatusBadge status={resource.status} />
                  </td>
                  <td className="whitespace-nowrap text-xs text-muted">
                    {formatDate(resource.createdAt)}
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link
                        className="icon-button"
                        href={`/dashboard/admin/resources/${resource.id}/edit`}
                        title="Edit resource"
                        aria-label={`Edit ${resource.title}`}
                      >
                        <Pencil size={16} />
                      </Link>
                      <button
                        className="icon-button"
                        disabled={busy === resource.id}
                        onClick={() =>
                          changeStatus(
                            resource,
                            resource.status === "published"
                              ? "draft"
                              : "published",
                          )
                        }
                        title={
                          resource.status === "published"
                            ? "Unpublish resource"
                            : "Publish resource"
                        }
                        aria-label={`${resource.status === "published" ? "Unpublish" : "Publish"} ${resource.title}`}
                      >
                        <Send size={16} />
                      </button>
                      {resource.status !== "archived" && (
                        <button
                          className="icon-button"
                          disabled={busy === resource.id}
                          onClick={() => changeStatus(resource, "archived")}
                          title="Archive resource"
                          aria-label={`Archive ${resource.title}`}
                        >
                          <Archive size={16} />
                        </button>
                      )}
                      <button
                        className="icon-button"
                        disabled={busy === resource.id}
                        onClick={() => {
                          setDeleting(resource);
                        }}
                        title="Delete resource"
                        aria-label={`Delete ${resource.title}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={resourceGrid}
          className={`resource-grid resource-view-${view}`}
        >
          {data.resources.map((resource) => (
            <ResourceCard
              key={`${resource.id}-${resource.bookmarked}`}
              resource={resource}
              view={view}
              onBookmarkChange={saved ? refresh : undefined}
            />
          ))}
        </div>
      )}
      {data && !error && (
        <ResourcePagination
          data={paginationRange(
            data.total,
            data.pageSize || pageSize,
            data.page,
          )}
          disabled={loading}
          onPage={(page) => setFilter("page", String(page))}
          onPageSize={(size) => setFilter("pageSize", String(size))}
        />
      )}
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this resource?"
        busy={Boolean(busy)}
      >
        <p className="text-sm leading-7 text-muted">
          “{deleting?.title}” and its attached file will be permanently removed.
          Students’ bookmarks for this resource will also be removed.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setDeleting(null)}
            disabled={Boolean(busy)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={Boolean(busy)}
            onClick={async () => {
              setBusy(deleting.id);
              try {
                await apiFetch(`/api/resources/${deleting.id}`, {
                  method: "DELETE",
                });
                setDeleting(null);
                toast("Resource deleted.");
                refresh();
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(null);
              }
            }}
          >
            Delete resource
          </Button>
        </div>
      </Modal>
    </>
  );
}
