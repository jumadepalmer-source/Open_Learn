"use client";
import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Laptop,
  LockKeyhole,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import {
  Button,
  EmptyState,
  Field,
  LoadError,
  Modal,
  PageLoader,
  formatDate,
  useToast,
} from "./ui";

const TITLES = {
  enroll: "Connect Google Authenticator",
  disable: "Turn off two-step verification",
  recovery: "Create new recovery codes",
  sessions: "Sign out other devices",
};
const EVENTS = {
  admin_signed_in: "Administrator sign-in",
  mfa_enabled: "Authenticator connected",
  mfa_disabled: "Authenticator disconnected",
  mfa_recovery_rotated: "Recovery codes replaced",
  admin_sessions_revoked: "Other sessions signed out",
};
export default function AdminSecurity() {
  const { data, loading, error, refresh } = useApi("/api/auth/mfa");
  const { user, setUser } = usePlatform();
  const toast = useToast();
  const [action, setAction] = useState(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) {
      setAction(null);
      setSetup(null);
      setCodes(null);
      setPassword("");
      setCode("");
    }
  };
  const start = (value) => {
    setPassword("");
    setCode("");
    setSetup(null);
    setCodes(null);
    setAction(value);
  };
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const endpoint =
        action === "enroll" ? (setup ? "enable" : "enroll") : action;
      const result = await apiFetch(`/api/auth/mfa/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(
          endpoint === "enable"
            ? { code }
            : { password, ...(data.enabledAt ? { code } : {}) },
        ),
      });
      setPassword("");
      setCode("");
      if (endpoint === "enroll") {
        setSetup(result);
        return;
      }
      setUser(result.user);
      setSetup(null);
      setAction(null);
      if (result.recoveryCodes) setCodes(result.recoveryCodes);
      refresh();
      toast.success(
        endpoint === "enable"
          ? "Two-step verification is now enabled."
          : endpoint === "disable"
            ? "Your authenticator has been disconnected."
            : endpoint === "recovery"
              ? "New recovery codes are ready."
              : "Your other devices have been signed out.",
      );
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied securely to your clipboard.");
    } catch {
      toast.error("Copying wasn’t available. Please save the codes manually.");
    }
  }
  function downloadCodes() {
    const content = `OpenLearn administrator recovery codes\nAccount: ${user.email}\n\n${codes.join("\n")}\n\nEach code works once. Store this file in a private place.\n`;
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/plain" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "openlearn-recovery-codes.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Your recovery codes were downloaded.");
  }
  if (loading) return <PageLoader />;
  if (error) return <LoadError onRetry={refresh} />;
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Administrator security
          </p>
          <h1>A little more peace of mind.</h1>
          <p>
            Protect your account, keep recovery options ready, and review
            security activity.
          </p>
        </div>
      </div>
      <section className="security-status panel">
        <span className="security-status-icon">
          <ShieldCheck size={30} />
        </span>
        <div>
          <span
            className={`security-pill ${data.enabledAt ? "security-protected" : ""}`}
          >
            {data.enabledAt ? (
              <>
                <Check size={12} />
                Two-step verification on
              </>
            ) : (
              "Authenticator not connected"
            )}
          </span>
          <h2>Google Authenticator.</h2>
          <p>
            {data.enabledAt
              ? "Your password and a fresh code protect administrator sign-in."
              : "Protect your administrator account with the rotating six-digit code from Google Authenticator."}
          </p>
        </div>
        <Button
          variant={data.enabledAt ? "secondary" : "primary"}
          disabled={!data.enabledAt && !data.setupAvailable}
          onClick={() => start(data.enabledAt ? "disable" : "enroll")}
        >
          <Smartphone size={16} />
          {data.enabledAt
            ? "Manage Google Authenticator"
            : "Connect Google Authenticator"}
        </Button>
        {!data.setupAvailable && !data.enabledAt && (
          <p className="security-setup-note">
            Authenticator setup is waiting for your platform administrator to
            finish configuration.
          </p>
        )}
      </section>
      <div className="dashboard-stats">
        <dl className="dashboard-stats-container">
          {[
            [
              ShieldCheck,
              "Sign-in protection",
              data.enabledAt ? "Two steps" : "Password",
            ],
            [
              KeyRound,
              "Recovery codes",
              data.enabledAt
                ? `${data.recoveryCodesRemaining} available`
                : "Not created",
            ],
            [
              LockKeyhole,
              "Last sign-in",
              data.lastSignInAt
                ? formatDate(data.lastSignInAt)
                : "This session",
            ],
          ].map(([Icon, label, value]) => (
            <div className="dashboard-stat" key={label}>
              <div>
                <dt>{label}</dt>
                <dd className="security-stat-value">{value}</dd>
              </div>
              <span className="dashboard-stat-icon">
                <Icon size={20} />
              </span>
            </div>
          ))}
        </dl>
      </div>
      <div className="security-actions-grid">
        <section className="panel security-action-card">
          <span className="security-action-icon">
            <KeyRound size={22} />
          </span>
          <h2>Keep a way back in.</h2>
          <p>
            Recovery codes let you sign in if your phone is unavailable. Each
            code works once; creating a new set replaces the old one.
          </p>
          <Button
            variant="secondary"
            disabled={!data.enabledAt}
            onClick={() => start("recovery")}
          >
            Create new recovery codes
          </Button>
        </section>
        <section className="panel security-action-card">
          <span className="security-action-icon">
            <Laptop size={22} />
          </span>
          <h2>Leave other devices behind.</h2>
          <p>
            Sign out every other session, including browsers you no longer use.
            Your current session stays open after verification.
          </p>
          <Button variant="secondary" onClick={() => start("sessions")}>
            Sign out other devices
          </Button>
        </section>
      </div>
      <section className="mt-8">
        <div className="section-heading">
          <h2>Your security activity</h2>
          <button
            className="text-sm font-semibold text-brand"
            onClick={refresh}
          >
            Refresh activity
          </button>
        </div>
        {data.events.length ? (
          <div className="panel security-event-list">
            {data.events.map((event) => (
              <article key={event.id}>
                <span>
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <h3>{EVENTS[event.action] || "Security settings updated"}</h3>
                  <p>{event.detail}</p>
                </div>
                <time dateTime={event.createdAt}>
                  {new Date(event.createdAt).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </time>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel">
            <EmptyState
              icon={ShieldCheck}
              title="Your security history starts here"
            >
              Sign-ins and changes to your protection will appear here.
            </EmptyState>
          </div>
        )}
      </section>
      <Modal
        open={Boolean(action || codes)}
        onClose={close}
        title={
          codes
            ? "Save your recovery codes"
            : setup
              ? "Scan, then verify"
              : TITLES[action] || "Administrator security"
        }
        busy={busy}
        wide={Boolean(setup || codes)}
      >
        {codes ? (
          <div className="space-y-5">
            <p className="text-sm leading-7 text-muted">
              Save these codes somewhere private. They are shown only now, and
              each code can be used once instead of an authenticator code.
            </p>
            <div className="recovery-code-grid">
              {codes.map((value) => (
                <code key={value}>{value}</code>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={() => copy(codes.join("\n"))}
              >
                <Copy size={15} />
                Copy codes
              </Button>
              <Button variant="secondary" onClick={downloadCodes}>
                <Download size={15} />
                Download codes
              </Button>
              <Button onClick={close}>I’ve saved my codes</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            {setup ? (
              <>
                <p className="text-sm leading-7 text-muted">
                  In Google Authenticator, tap +, choose Scan a QR code, and
                  scan this QR code. Then enter its six-digit OpenLearn code to
                  finish setup.
                </p>
                <div className="mfa-setup-layout">
                  <img
                    src={setup.qrCode}
                    alt="Scan to add OpenLearn to your authenticator app"
                    width={256}
                    height={256}
                  />
                  <div>
                    <h3>Make the connection yours.</h3>
                    <p>
                      This setup expires in ten minutes. Your next sign-in will
                      ask for your password and a fresh app code.
                    </p>
                    <details className="mfa-manual-key">
                      <summary>Enter a setup key instead</summary>
                      <code>{setup.secret}</code>
                      <button
                        type="button"
                        className="text-sm font-semibold text-brand"
                        onClick={() => copy(setup.secret)}
                      >
                        Copy setup key
                      </button>
                    </details>
                  </div>
                </div>
                <Field label="Authenticator code" required>
                  <input
                    className="control mfa-code-input"
                    autoFocus
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    required
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                  />
                </Field>
              </>
            ) : (
              <>
                <p className="text-sm leading-7 text-muted">
                  {action === "enroll"
                    ? "Confirm your password to connect an authenticator app. You’ll scan a QR code and save recovery codes next."
                    : action === "disable"
                      ? "Confirm your identity before removing the authenticator step from future sign-ins. Your previous sessions will be signed out."
                      : action === "recovery"
                        ? "Confirm your identity to replace every previous recovery code with a new set."
                        : "Confirm your identity to sign out other browsers and devices."}
                </p>
                <Field label="Current password" required>
                  <input
                    className="control"
                    type="password"
                    autoFocus
                    autoComplete="current-password"
                    required
                    maxLength={100}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                {data.enabledAt && (
                  <Field
                    label="Authenticator or recovery code"
                    required
                    hint="Use a fresh app code or one unused recovery code."
                  >
                    <input
                      className="control"
                      autoComplete="one-time-code"
                      required
                      minLength={6}
                      maxLength={64}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </Field>
                )}
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={close}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                busy={busy}
                variant={action === "disable" ? "danger" : "primary"}
              >
                {setup
                  ? "Verify and enable"
                  : action === "enroll"
                    ? "Continue to setup"
                    : action === "disable"
                      ? "Turn off two-step verification"
                      : action === "recovery"
                        ? "Create recovery codes"
                        : "Sign out other devices"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
