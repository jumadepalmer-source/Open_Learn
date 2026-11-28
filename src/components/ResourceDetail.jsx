"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Download,
  ExternalLink,
  Flag,
  Pencil,
  Sparkles,
  BookOpen,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import {
  LoadError,
  Button,
  Modal,
  PageLoader,
  StatusBadge,
  formatBytes,
  formatDate,
  useToast,
} from "./ui";
import RichText from "./RichText";
import FeedbackForm from "./FeedbackForm";
import ResourceAttachment from "./ResourceAttachment";
import ResourceSourceExcerpt from "./ResourceSourceExcerpt";
import { RESOURCE_TYPE_LABELS } from "@shared/learning.mjs";
import { hasPermission } from "@backend/lib/permissions";
export default function ResourceDetail({ id }) {
  const { data, loading, error, refresh } = useApi(`/api/resources/${id}`);
  const { user, ask } = usePlatform();
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const viewed = useRef(null);
  const resource = data?.resource;
  const staff = ["admin", "super_admin"].includes(user.role);
  useEffect(() => {
    if (resource) setSaved(resource.bookmarked);
  }, [resource]);
  useEffect(() => {
    if (!resource || viewed.current === id) return;
    viewed.current = id;
    apiFetch(`/api/resources/${id}/activity`, { method: "POST" }).catch(
      () => {},
    );
  }, [resource, id]);
  if (loading) return <PageLoader />;
  if (error)
    return (
      <div className="space-y-5">
        <Link
          className="text-sm font-semibold text-brand"
          href="/dashboard/library"
        >
          Back to the library
        </Link>
        <LoadError onRetry={refresh} />
      </div>
    );
  const info = [
    ["Subject", resource.subject.name],
    ["Academic level", resource.educationLevel],
    ["Curriculum", resource.curriculum],
    ["Grade or class", resource.grade],
    ["Course", resource.course],
    ["Topic", resource.topic],
    ["Subtopic", resource.subtopic],
    ["Target group", resource.targetGroup],
    ["Learning category", resource.educationalCategory],
    ["Exam year", resource.examYear],
    [
      "Duration",
      resource.examDurationMinutes
        ? `${resource.examDurationMinutes} minutes`
        : null,
    ],
    ["Total marks", resource.totalMarks],
    [
      "Deadline",
      resource.dueAt
        ? new Date(resource.dueAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })
        : null,
    ],
    ["Added by", resource.author.name],
    [
      "Published",
      resource.publishedAt
        ? formatDate(resource.publishedAt)
        : "Not published yet",
    ],
  ].filter(([, value]) => value);
  return (
    <>
      <Link
        href="/dashboard/library"
        className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-brand"
      >
        <BookOpen size={15} />
        Back to the library
      </Link>
      <div className="page-heading">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="eyebrow">{resource.subject.name}</span>
            {resource.status !== "published" && (
              <StatusBadge status={resource.status} />
            )}
            <span className="rounded-md bg-subtle px-2 py-1 text-xs capitalize text-muted">
              {RESOURCE_TYPE_LABELS[resource.type] || resource.type}
            </span>
          </div>
          <h1>{resource.title}</h1>
          <p className="max-w-3xl whitespace-pre-line">
            {resource.description}
          </p>
        </div>
      </div>
      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          busy={saving}
          variant="secondary"
          onClick={async () => {
            const next = !saved;
            setSaving(true);
            try {
              await apiFetch(`/api/resources/${id}/bookmark`, {
                method: next ? "PUT" : "DELETE",
              });
              setSaved(next);
              toast(
                next
                  ? "Resource saved for later."
                  : "Resource removed from saved items.",
              );
            } catch (error) {
              toast(error.message, true);
            } finally {
              setSaving(false);
            }
          }}
        >
          <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
          {saved ? "Saved" : "Save for later"}
        </Button>
        {resource.hasFile && (resource.allowDownload || staff) && (
          <a
            className="btn btn-secondary"
            href={`/api/resources/${id}/file?download=true`}
          >
            <Download size={16} />
            Download
            {resource.fileSize ? ` · ${formatBytes(resource.fileSize)}` : ""}
          </a>
        )}
        <Button
          onClick={() =>
            ask(
              `Tell me what this resource covers and show me how to open, save, or download it.`,
            )
          }
        >
          <Sparkles size={16} />
          Ask Cyiper for help
        </Button>
        {hasPermission(user, "resources") && (
          <Link
            className="btn btn-secondary"
            href={`/dashboard/admin/resources/${id}/edit`}
          >
            <Pencil size={15} />
            Edit resource
          </Link>
        )}
      </div>
      <div className="resource-detail-grid">
        <div className="min-w-0 space-y-5">
          <ResourceSourceExcerpt resourceId={id} />
          {resource.learningObjectives && (
            <section className="panel p-5 sm:p-7">
              <h2 className="text-lg">What this resource covers</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-muted">
                {resource.learningObjectives}
              </p>
            </section>
          )}
          {resource.content && (
            <article className="panel p-5 sm:p-7">
              <RichText text={resource.content} />
            </article>
          )}
          {resource.externalUrl && (
            <div className="panel p-5">
              <h2 className="mb-2 text-lg">
                {resource.type === "video"
                  ? "Watch and learn"
                  : "Explore the learning link"}
              </h2>
              <p className="mb-4 text-sm leading-6 text-muted">
                This resource is hosted outside OpenLearn and opens in a new
                tab.
              </p>
              <a
                href={resource.externalUrl}
                className="btn btn-secondary"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={16} />
                Open {resource.type === "video" ? "video" : "learning link"}
              </a>
              <p className="mt-3 break-all text-xs text-muted">
                {new URL(resource.externalUrl).hostname}
              </p>
            </div>
          )}
          {resource.hasFile && (
            <ResourceAttachment
              key={resource.id}
              resource={resource}
              canDownload={resource.allowDownload || staff}
            />
          )}
          {!resource.content && !resource.hasFile && !resource.externalUrl && (
            <p className="rounded-xl border border-edge bg-subtle/50 p-4 text-sm leading-7 text-muted">
              Add learning content to make this draft ready for students.
            </p>
          )}
        </div>
        <aside className="space-y-4">
          <section className="panel p-5">
            <h2 className="mb-5 text-base">About this resource</h2>
            <dl className="resource-info">
              {info.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="panel p-5">
            <Flag size={19} className="mb-3 text-muted" />
            <h3 className="text-sm">Help keep the library useful</h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              Something unclear, missing, or not quite right? Let your
              administrators know.
            </p>
            <Button
              variant="secondary"
              className="mt-4 w-full"
              onClick={() => setFeedback(true)}
            >
              Share feedback
            </Button>
          </section>
        </aside>
      </div>
      <Modal
        open={feedback}
        onClose={() => setFeedback(false)}
        title="Share resource feedback"
      >
        <FeedbackForm resourceId={id} onComplete={() => setFeedback(false)} />
      </Modal>
    </>
  );
}
