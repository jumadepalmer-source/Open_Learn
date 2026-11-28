"use client";
import { useState } from "react";
import { apiFetch } from "@/lib/client";
import { Button, Field, useToast } from "./ui";
export default function FeedbackForm({
  resourceId,
  onComplete,
  initialKind = "feedback",
}) {
  const [kind, setKind] = useState(initialKind);
  const [rating, setRating] = useState(5);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <form
      className="space-y-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
          await apiFetch("/api/feedback", {
            method: "POST",
            body: JSON.stringify({
              resourceId,
              kind,
              message,
              rating: kind === "rating" ? rating : null,
            }),
          });
          toast.success("Your feedback has been sent.");
          setMessage("");
          onComplete?.();
        } catch (error) {
          toast.error(error.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="What would you like to share?">
        <select
          className="control"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="feedback">A suggestion or general feedback</option>
          <option value="issue">A problem with a resource</option>
          <option value="rating">How useful this material was</option>
        </select>
      </Field>
      {kind === "rating" && (
        <Field label="Usefulness rating">
          <select
            className="control"
            value={rating}
            onChange={(event) => setRating(Number(event.target.value))}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} / 5
                {n === 5 ? " · Very useful" : n === 1 ? " · Not useful" : ""}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field
        label="Your message"
        required
        hint="Tell us what worked, what was unclear, or what needs fixing."
      >
        <textarea
          className="control"
          rows={5}
          minLength={5}
          maxLength={3000}
          required
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <Button type="submit" busy={busy}>
        Send feedback
      </Button>
    </form>
  );
}
