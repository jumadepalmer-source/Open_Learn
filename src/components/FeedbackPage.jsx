"use client";
import { useState } from "react";
import { MessageSquare, Plus, Flag, Trash2 } from "lucide-react";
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
import FeedbackForm from "./FeedbackForm";
import { hasPermission } from "@backend/lib/permissions";
export default function FeedbackPage() {
  const { user } = usePlatform();
  const staff = hasPermission(user, "feedback");
  const learner = user.role === "student";
  const { data, loading, error, refresh } = useApi("/api/feedback");
  const toast = useToast();
  const [filter, setFilter] = useState("");
  const [create, setCreate] = useState(false);
  const [review, setReview] = useState(null);
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("resolved");
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState(null);
  const items =
    data?.feedback.filter((item) => !filter || item.status === filter) || [];
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            A better learning experience, together
          </p>
          <h1>
            {staff ? "The feedback inbox" : "Your voice makes a difference."}
          </h1>
          <p>
            {staff
              ? "Listen to learners, resolve resource issues, and keep the library useful."
              : "Share an idea, report a problem, or tell us what helped you understand."}
          </p>
        </div>
        {learner && <Button onClick={() => setCreate(true)}>
          <Plus size={16} />
          Share feedback
        </Button>}
      </div>
      <div className="mb-5 flex items-center gap-3">
        <label htmlFor="feedback-status" className="text-sm text-muted">
          Show
        </label>
        <select
          id="feedback-status"
          className="control max-w-[180px]"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="">All feedback</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
        </select>
        <span className="ml-auto text-sm text-muted">
          {items.length} {items.length === 1 ? "message" : "messages"}
        </span>
      </div>
      {loading ? (
        <PageLoader />
      ) : error ? (
        <LoadError onRetry={refresh} />
      ) : !items.length ? (
        <div className="panel">
          <EmptyState
            icon={MessageSquare}
            title={
              staff
                ? "You’re all caught up"
                : "A conversation starts with a thought"
            }
          >
            {staff
              ? "Student feedback and resource reports will appear here."
              : "Your feedback and responses from your administrators will appear here."}
          </EmptyState>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <article className="panel feedback-card" key={item.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-brand">
                  {item.kind === "issue" ? (
                    <Flag size={17} />
                  ) : (
                    <MessageSquare size={17} />
                  )}
                </span>
                <strong className="text-sm">
                  {item.kind === "issue"
                    ? "Resource issue"
                    : item.kind === "rating"
                      ? `Usefulness rating · ${item.rating}/5`
                      : "Feedback"}
                </strong>
                <StatusBadge status={item.status} />
                <time
                  className="ml-auto text-xs text-muted"
                  dateTime={item.createdAt}
                >
                  {formatDate(item.createdAt)}
                </time>
              </div>
              {item.resource && (
                <p className="mt-3 text-sm font-semibold">
                  {item.resource.title}
                </p>
              )}
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-muted">
                {item.message}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-muted">
                  {staff
                    ? `From ${item.user.name}`
                    : "Sent to your administrators"}
                </span>
                <div className="feedback-item-actions">
                  {item.canReview && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setReview(item);
                        setReply(item.adminReply || "");
                        setStatus(item.status === "open" ? "resolved" : "open");
                      }}
                    >
                      Review feedback
                    </Button>
                  )}
                  {item.canDelete && (
                    <Button
                      variant="secondary"
                      onClick={() => setRemoval({ item, target: "feedback" })}
                    >
                      <Trash2 size={14} />
                      Delete feedback
                    </Button>
                  )}
                </div>
              </div>
              {item.adminReply && (
                <div className="feedback-reply">
                  <strong>Administrator response</strong>
                  <p>{item.adminReply}</p>
                  {item.canReview && (
                    <button
                      className="feedback-remove-response"
                      onClick={() => setRemoval({ item, target: "reply" })}
                    >
                      <Trash2 size={13} />
                      Remove response
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <Modal
        open={Boolean(removal)}
        onClose={() => setRemoval(null)}
        title={
          removal?.target === "reply"
            ? "Remove this response?"
            : "Delete this feedback?"
        }
        busy={busy}
      >
        <p className="text-sm leading-7 text-muted">
          {removal?.target === "reply"
            ? "This removes the administrator response and returns the feedback to Open. The learner’s original message stays in the inbox."
            : "This removes the feedback and its administrator response from the inbox. This cannot be undone."}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => setRemoval(null)}
            disabled={busy}
          >
            Keep it
          </Button>
          <Button
            busy={busy}
            onClick={async () => {
              if (!removal || busy) return;
              setBusy(true);
              try {
                await apiFetch(
                  `/api/feedback/${removal.item.id}${removal.target === "reply" ? "?target=reply" : ""}`,
                  { method: "DELETE" },
                );
                toast.success(
                  removal.target === "reply"
                    ? "The response has been removed."
                    : "Feedback deleted.",
                );
                setRemoval(null);
                refresh();
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 size={15} />
            {removal?.target === "reply"
              ? "Remove response"
              : "Delete feedback"}
          </Button>
        </div>
      </Modal>
      <Modal
        open={create}
        onClose={() => setCreate(false)}
        title="Share your thoughts"
      >
        <FeedbackForm
          onComplete={() => {
            setCreate(false);
            refresh();
            toast("Your feedback has been sent.");
          }}
        />
      </Modal>
      <Modal
        open={Boolean(review)}
        onClose={() => setReview(null)}
        title="Review feedback"
        busy={busy}
      >
        <form
          className="space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            try {
              await apiFetch(`/api/feedback/${review.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status, adminReply: reply || null }),
              });
              setReview(null);
              refresh();
              toast("Feedback updated.");
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="rounded-lg bg-subtle p-3 text-sm leading-7 text-muted">
            {review?.message}
          </p>
          <Field label="Reply to the learner">
            <textarea
              className="control"
              value={reply}
              rows={4}
              maxLength={3000}
              onChange={(event) => setReply(event.target.value)}
            />
          </Field>
          <Field label="Status">
            <select
              className="control"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="open">Open · Needs attention</option>
              <option value="resolved">Resolved</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setReview(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button busy={busy} type="submit">
              Save response
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
