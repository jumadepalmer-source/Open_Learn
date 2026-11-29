"use client";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  Smartphone,
  ArrowLeft,
} from "lucide-react";
import { Button, Field, useToast } from "./ui";
import { apiFetch } from "@/lib/client";
import GoogleSignInButton from "./GoogleSignInButton";
const ERRORS = {
  google_configuration:
    "Google sign-in is awaiting configuration. Your administrator can enable it with the Google OAuth credentials.",
  google_failed: "Google sign-in did not finish. Please try again.",
  account_restricted:
    "This account is restricted or belongs to a staff member. Staff should use administrator sign-in.",
};
export default function LoginForm({ googleConfigured, mode = "student" }) {
  const params = useSearchParams();
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const reportedError = useRef(null);
  const next =
    /^\/dashboard(?:[/?#]|$)/.test(params.get("next") || "") &&
    !params.get("next").includes("\\")
      ? params.get("next")
      : "/dashboard";
  const toast = useToast();
  const callbackError = ERRORS[params.get("error")];
  useEffect(() => {
    if (callbackError && reportedError.current !== callbackError) {
      reportedError.current = callbackError;
      toast.error(callbackError);
    }
  }, [callbackError, toast]);
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.18 };
  return (
    <div className={`login-form login-form-${mode}`}>
      <h1 className="text-3xl">
        {mode === "admin"
          ? challenge
            ? "Verify your sign-in."
            : "Welcome back, administrator."
          : "A good place to keep learning."}
      </h1>
      <p className="login-intro mt-3 text-[.9375rem] leading-7 text-muted">
        {mode === "admin"
          ? challenge
            ? `Confirm it’s you before opening administration${challenge.email ? ` for ${challenge.email}` : ""}.`
            : "Manage your learning library and support the people who use it."
          : "Welcome to OpenLearn. Your resources and your next discovery are waiting."}
      </p>
      <AnimatePresence mode="wait" initial={false}>
        {mode === "student" ? (
          <motion.div
            key="student"
            className="login-mode-panel"
            initial={reduced ? false : { opacity: 0.65 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            <h2 className="mb-2 text-lg">Sign in with Google</h2>
            <p className="mb-6 text-sm leading-7 text-muted">
              Use your Google account to access the student portal. If you’re
              new here, we’ll create your student account when you sign in.
            </p>
            {googleConfigured ? (
              <GoogleSignInButton
                next={next}
                onSuccess={() => {
                  toast.success("Welcome to your learning space.");
                  router.replace(next);
                  router.refresh();
                }}
                onError={(message) => {
                  toast.error(message);
                }}
              />
            ) : (
              <>
                <button className="btn btn-secondary w-full gap-3" disabled>
                  Continue with Google
                </button>
                <p className="mt-4 text-sm leading-6 text-muted">
                  Student sign-in will be available once your administrator
                  connects Google.
                </p>
              </>
            )}
            <p className="login-consent-note">
              By continuing, you agree to our <Link href="/terms">Terms</Link>{" "}
              and can read how we handle your information in our{" "}
              <Link href="/privacy">Privacy notice</Link>.
            </p>
            <div className="login-account-note mt-6">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck size={17} className="text-brand" />
                Your own learning space
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">
                Save resources, return to recent materials, and keep your
                conversations with Cyiper together.
              </p>
            </div>
          </motion.div>
        ) : challenge ? (
          <motion.form
            key="mfa"
            className="space-y-5"
            initial={reduced ? false : { opacity: 0.65 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              try {
                const result = await apiFetch("/api/auth/mfa/verify", {
                  method: "POST",
                  body: JSON.stringify({ code }),
                });
                if (result.recoveryCodeUsed)
                  toast.info(
                    "Recovery code used successfully. It can’t be used again.",
                  );
                else toast.success("Your sign-in has been verified.");
                router.replace(next);
                router.refresh();
              } catch (error) {
                toast.error(error.message);
                if (/expired|session changed/i.test(error.message)) {
                  setChallenge(null);
                  setCode("");
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="mfa-sign-in-note">
              <span>
                <Smartphone size={22} />
              </span>
              <div>
                <strong>
                  {recovery
                    ? "Use a saved recovery code"
                    : "Open Google Authenticator"}
                </strong>
                <p>
                  {recovery
                    ? "Each recovery code works once. Enter one of the codes you saved during setup."
                    : "Enter the rotating six-digit OpenLearn code shown in Google Authenticator."}
                </p>
              </div>
            </div>
            <Field
              label={recovery ? "Recovery code" : "Verification code"}
              required
              hint="This sign-in request expires after five minutes."
            >
              <input
                className={`control mfa-code-input ${recovery ? "mfa-recovery-input" : ""}`}
                autoFocus
                autoComplete="one-time-code"
                inputMode={recovery ? "text" : "numeric"}
                value={code}
                onChange={(event) =>
                  setCode(
                    recovery
                      ? event.target.value.toUpperCase()
                      : event.target.value.replace(/\D/g, "").slice(0, 6),
                  )
                }
                required
                minLength={6}
                maxLength={recovery ? 64 : 6}
                pattern={recovery ? undefined : "[0-9]{6}"}
                placeholder={recovery ? "XXXX-XXXX-XXXX-XXXX-XXXX" : "000000"}
              />
            </Field>
            <Button className="w-full" type="submit" busy={busy}>
              Verify and sign in
            </Button>
            <button
              className="text-sm font-semibold text-brand"
              type="button"
              disabled={busy}
              onClick={() => {
                setRecovery(!recovery);
                setCode("");
              }}
            >
              {recovery
                ? "Use an authenticator code"
                : "Use a recovery code instead"}
            </button>
            <button
              className="mfa-back-button"
              type="button"
              disabled={busy}
              onClick={async () => {
                try {
                  await apiFetch("/api/auth/mfa/challenge", {
                    method: "DELETE",
                  });
                } catch (error) {
                  toast.error(error.message);
                }
                setChallenge(null);
                setCode("");
                setRecovery(false);
              }}
            >
              <ArrowLeft size={15} />
              Back to sign in
            </button>
          </motion.form>
        ) : (
          <motion.form
            key="admin"
            initial={reduced ? false : { opacity: 0.65 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            className="space-y-5"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              const data = new FormData(event.currentTarget);
              try {
                const result = await apiFetch("/api/auth/login", {
                  method: "POST",
                  body: JSON.stringify({
                    email: data.get("email"),
                    password: data.get("password"),
                  }),
                });
                if (result.mfaRequired) {
                  setChallenge({
                    expiresAt: result.expiresAt,
                    email: data.get("email"),
                  });
                  setCode("");
                  setRecovery(false);
                  toast.info("Open Google Authenticator to continue.");
                  return;
                }
                toast.success("Welcome to your learning space.");
                router.replace(next);
                router.refresh();
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Email address" required>
              <input
                name="email"
                type="email"
                className="control"
                autoComplete="username"
                required
                maxLength={200}
                placeholder="you@your-institution.edu"
              />
            </Field>
            <Field label="Password" required>
              <span className="relative">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  className="control pr-11"
                  autoComplete="current-password"
                  required
                  maxLength={100}
                />
                <button
                  className="icon-button absolute right-1.5 top-1.5"
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </Field>
            <div className="flex justify-end">
              <Link
                href="/forgot-password"
                className="text-sm font-semibold text-brand"
              >
                Forgot your password?
              </Link>
            </div>
            <Button type="submit" busy={busy} className="w-full">
              {busy ? "Signing in…" : "Sign in to administration"}
            </Button>
            <p className="text-center text-sm leading-6 text-muted">
              Staff accounts are provided by your super administrator.
            </p>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
