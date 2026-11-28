"use client";
import Link from "next/link";
import { Bookmark, BookOpen, FileText } from "lucide-react";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { apiFetch } from "@/lib/client";
import { ResourceIcon, StatusBadge, useToast, formatDate } from "./ui";
import LoadingSpinner from "./LoadingSpinner";
import LoadingDots from "./LoadingDots";
import { RESOURCE_TYPE_LABELS } from "@shared/learning.mjs";
import FileTypeIcon, { FileIdentity } from "./FileTypeIcon";
export default function ResourceCard({
  resource,
  onBookmarkChange,
  view = "cards",
}) {
  const [bookmarked, setBookmarked] = useState(resource.bookmarked);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const reduced = useReducedMotion();
  const extension = resource.fileName?.split(".").at(-1).toUpperCase();
  return (
    <motion.article
      className={`resource-card panel resource-card-${view}`}
      initial={reduced ? false : { opacity: 0.5, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      whileHover={reduced || view === "list" ? undefined : { y: -3 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.2, 0.65, 0.3, 1] }}
    >
      <Link
        href={`/dashboard/library/${resource.id}`}
        tabIndex={-1}
        aria-hidden="true"
        className={`resource-art subject-${resource.subject.color}`}
      >
        <span className="resource-art-title">
          <small>
            {resource.type === "revision"
              ? "Revision collection"
              : "Learning resource"}
          </small>
          {resource.subject.name}
        </span>
        {resource.hasFile ? (
          <FileTypeIcon file={resource} size={48} />
        ) : (
          <ResourceIcon type={resource.type} size={43} />
        )}
      </Link>
      <div className="resource-card-body">
        <div className="resource-card-meta">
          <span>{RESOURCE_TYPE_LABELS[resource.type] || resource.type}</span>
          <span aria-hidden="true">·</span>
          <span>{resource.educationLevel}</span>
          {resource.status !== "published" && (
            <StatusBadge status={resource.status} />
          )}
        </div>
        <h3>
          <Link href={`/dashboard/library/${resource.id}`}>
            {resource.title}
          </Link>
        </h3>
        <p>{resource.description}</p>
        <div className="resource-card-footer">
          <FileIdentity file={resource} size={24} compact />
          <span className="ml-auto">
            {resource.grade || resource.curriculum}
          </span>
          <button
            className={`icon-button bookmark-button ${bookmarked ? "saved" : ""}`}
            aria-label={
              bookmarked
                ? `Remove ${resource.title} from saved resources`
                : `Save ${resource.title}`
            }
            aria-pressed={bookmarked}
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={async () => {
              const next = !bookmarked;
              setBusy(true);
              setBookmarked(next);
              try {
                await apiFetch(`/api/resources/${resource.id}/bookmark`, {
                  method: next ? "PUT" : "DELETE",
                });
                toast(
                  next
                    ? "Resource saved for later."
                    : "Resource removed from saved items.",
                );
                onBookmarkChange?.(resource.id, next);
              } catch (error) {
                setBookmarked(!next);
                toast(error.message, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? (
              <span className="icon-loading-indicator">
                <LoadingSpinner size={14} />
                <LoadingDots />
              </span>
            ) : (
              <Bookmark size={17} fill={bookmarked ? "currentColor" : "none"} />
            )}
          </button>
        </div>
      </div>
    </motion.article>
  );
}
