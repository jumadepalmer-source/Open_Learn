"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Field, useToast } from "./ui";
import { apiFetch } from "@/lib/client";
export default function PasswordRecovery({ reset = false }) {
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const toast = useToast();
  return (
    <div>
      <h1 className="text-2xl">
        {reset ? "Choose a new password" : "Reset your password"}
      </h1>
      <p className="mt-3 text-sm leading-7 text-muted">
        {reset
          ? "Use at least 10 characters. Updating your password also signs out your previous sessions."
          : "Administrator accounts can request a reset link by email. Students continue with their Google account."}
      </p>
      {message ? (
        <p className="mt-6 text-sm leading-7 text-muted">{message}</p>
      ) : (
        <form
          className="mt-6 space-y-5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            const form = new FormData(event.currentTarget);
            try {
              const data = await apiFetch(
                `/api/auth/${reset ? "reset-password" : "forgot-password"}`,
                {
                  method: "POST",
                  body: JSON.stringify(
                    reset
                      ? {
                          token: params.get("token"),
                          password: form.get("password"),
                        }
                      : { email: form.get("email") },
                  ),
                },
              );
              const confirmation = reset
                ? "Your password has been updated. You can now sign in."
                : data.message;
              setMessage(confirmation);
              toast.success(confirmation);
            } catch (error) {
              toast.error(error.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field
            label={reset ? "New password" : "Administrator email"}
            required
          >
            <input
              className="control"
              name={reset ? "password" : "email"}
              type={reset ? "password" : "email"}
              required
              minLength={reset ? 10 : undefined}
              maxLength={reset ? 72 : 200}
              autoComplete={reset ? "new-password" : "email"}
            />
          </Field>
          <Button type="submit" busy={busy} className="w-full">
            {reset ? "Update password" : "Send reset link"}
          </Button>
        </form>
      )}
      <Link
        href="/admin/login"
        className="mt-6 inline-block text-sm font-semibold text-brand"
      >
        Back to sign in
      </Link>
    </div>
  );
}
