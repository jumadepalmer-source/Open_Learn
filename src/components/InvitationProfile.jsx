"use client";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { STAFF_PERMISSION_LABELS } from "@shared/learning.mjs";
import { apiFetch, useApi } from "@/lib/client";
import { Button, EmptyState, Field, PageLoader, useToast } from "./ui";
import ProfilePhotoPicker from "./ProfilePhotoPicker";
import InvitationPasswordFields from "./InvitationPasswordFields";
export default function InvitationProfile({ token }) {
  const { data, loading, error } = useApi(
    `/api/invitations/${encodeURIComponent(token)}`,
  );
  const toast = useToast();
  const [busy, setBusy] = useState(false),
    [submitted, setSubmitted] = useState(false);
  const [photo, setPhoto] = useState(null);
  if (loading) return <PageLoader />;
  if (submitted)
    return (
      <section className="panel invitation-profile-confirmation">
        <CheckCircle2 size={42} />
        <h1>Your next step is in good hands.</h1>
        <p>
          Your profile has been submitted. An authorized administrator will
          review it, and you’ll receive an email with the decision.
        </p>
        <Link href="/" className="btn btn-primary">
          Return to OpenLearn
        </Link>
      </section>
    );
  if (error)
    return (
      <div className="panel">
        <EmptyState
          title="This invitation is no longer available"
          icon={ShieldCheck}
          action={
            <Link className="btn btn-secondary" href="/contact">
              Get in touch
            </Link>
          }
        >
          The link may have expired or already been used. Ask the person who
          invited you for help.
        </EmptyState>
      </div>
    );
  return (
    <div className="panel invitation-profile-card">
      <div className="invitation-profile-heading">
        <span className="security-status-icon">
          <ShieldCheck size={29} />
        </span>
        <p className="eyebrow">You’re invited</p>
        <h1>Make your place on the team.</h1>
        <p>
          {data.invitedBy} invited you to join OpenLearn as{" "}
          {data.role === "super_admin"
            ? "a super administrator"
            : "an administrator"}
          . Create your profile to begin the review.
        </p>
      </div>
      <div className="invitation-permission-chips">
        {data.permissions.map((permission) => (
          <span key={permission}>
            {STAFF_PERMISSION_LABELS[permission] || permission}
          </span>
        ))}
      </div>
      <form
        className="mt-6 space-y-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = new FormData(event.currentTarget);
          if (form.get("password") !== form.get("confirmPassword")) {
            toast.error("Your passwords do not match. Please check them.");
            return;
          }
          setBusy(true);
          try {
            const profile = {
              name: form.get("name"),
              password: form.get("password"),
              staffTitle: form.get("staffTitle"),
              institution: form.get("institution"),
              bio: form.get("bio"),
            };
            const body = photo ? new FormData() : JSON.stringify(profile);
            if (photo) {
              for (const [key, value] of Object.entries(profile))
                body.set(key, value);
              body.set("photo", photo);
            }
            await apiFetch(`/api/invitations/${encodeURIComponent(token)}`, {
              method: "POST",
              body,
            });
            setSubmitted(true);
            toast.success("Your profile is ready for review.");
          } catch (error) {
            toast.error(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <ProfilePhotoPicker file={photo} onChange={setPhoto} disabled={busy} />
        <Field
          label="Invited email address"
          hint="This address is linked to your private invitation."
        >
          <input
            className="control"
            id="invited-username"
            name="username"
            value={data.email}
            readOnly
            type="email"
            autoComplete="username"
          />
        </Field>
        <Field label="Your full name" required>
          <input
            className="control"
            name="name"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your role or job title" required>
            <input
              className="control"
              name="staffTitle"
              required
              minLength={2}
              maxLength={120}
              placeholder="For example, Mathematics teacher"
            />
          </Field>
          <Field label="School or institution" required>
            <input
              className="control"
              name="institution"
              required
              minLength={2}
              maxLength={160}
              autoComplete="organization"
            />
          </Field>
        </div>
        <Field
          label="Introduce yourself"
          required
          hint="Tell the reviewer about your work and the students you support."
        >
          <textarea
            className="control"
            name="bio"
            required
            minLength={10}
            maxLength={1000}
            rows={4}
          />
        </Field>
        <InvitationPasswordFields disabled={busy} />
        <p className="text-xs leading-6 text-muted">
          Submitting a profile does not grant access. You can sign in after
          approval. By continuing, you agree to the{" "}
          <Link href="/terms" className="text-brand">
            Terms
          </Link>{" "}
          and can review our{" "}
          <Link href="/privacy" className="text-brand">
            Privacy notice
          </Link>
          .
        </p>
        <Button busy={busy} type="submit" className="w-full">
          Submit profile for review
        </Button>
      </form>
    </div>
  );
}
