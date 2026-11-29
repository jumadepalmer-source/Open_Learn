"use client";
import NotificationSettings from "./NotificationSettings";
import LearningPreferences from "./LearningPreferences";
import { useState } from "react";
import { ShieldCheck, ExternalLink, KeyRound } from "lucide-react";
import { usePlatform } from "./PlatformContext";
import { apiFetch, useApi } from "@/lib/client";
import { Button, Field, useToast } from "./ui";
import UserAvatar from "./UserAvatar";
import Link from "next/link";
import ProfilePhotoPicker from "./ProfilePhotoPicker";
export default function ProfilePage() {
  const { user, setUser } = usePlatform();
  const categories = useApi("/api/categories");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [photo, setPhoto] = useState(null),
    [photoBusy, setPhotoBusy] = useState(false);
  const staff = ["admin", "super_admin"].includes(user.role);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow !mb-2 !mt-0 !text-brand">
            Make yourself at home
          </p>
          <h1>Your learning profile.</h1>
          <p>A little context helps make this space more useful to you.</p>
        </div>
      </div>
      <div className="profile-grid">
        <section className="panel form-panel">
          <div className="profile-photo-heading">
            <UserAvatar user={user} size={64} />
            <div>
              <h2>Personal details</h2>
              <p>
                {staff
                  ? "Your administrator profile"
                  : "Your photo is provided by your Google account."}
              </p>
            </div>
          </div>
          {staff && (
            <div className="profile-photo-editor">
              <ProfilePhotoPicker
                user={user}
                file={photo}
                onChange={setPhoto}
                disabled={photoBusy}
              />
              <div className="profile-photo-picker-actions">
                {photo && (
                  <Button
                    busy={photoBusy}
                    onClick={async () => {
                      setPhotoBusy(true);
                      try {
                        const form = new FormData();
                        form.set("photo", photo);
                        const result = await apiFetch("/api/profile/photo", {
                          method: "POST",
                          body: form,
                        });
                        setUser(result.user);
                        setPhoto(null);
                        toast.success("Your profile photo has been saved.");
                      } catch (error) {
                        toast.error(error.message);
                      } finally {
                        setPhotoBusy(false);
                      }
                    }}
                  >
                    Save photo
                  </Button>
                )}
                {user.avatarUrl && (
                  <Button
                    variant="secondary"
                    disabled={photoBusy}
                    onClick={async () => {
                      setPhotoBusy(true);
                      try {
                        const result = await apiFetch("/api/profile/photo", {
                          method: "DELETE",
                        });
                        setUser(result.user);
                        setPhoto(null);
                        toast.success("Your profile photo has been removed.");
                      } catch (error) {
                        toast.error(error.message);
                      } finally {
                        setPhotoBusy(false);
                      }
                    }}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
            </div>
          )}
          <form
            id="profile-form"
            className="space-y-5"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              setBusy(true);
              try {
                const data = await apiFetch("/api/auth/me", {
                  method: "PATCH",
                  body: JSON.stringify({
                    name: form.get("name"),
                    bio: form.get("bio") || null,
                    educationLevel: form.get("educationLevel") || null,
                    curriculum: form.get("curriculum") || null,
                    ...(!staff
                      ? {
                          grade: form.get("grade") || null,
                          course: form.get("course") || null,
                          topic: form.get("topic") || null,
                          preferredSubjectIds: form.getAll(
                            "preferredSubjectIds",
                          ),
                          preferredResourceTypes: form.getAll(
                            "preferredResourceTypes",
                          ),
                        }
                      : {}),
                    emailResourceUpdates:
                      !staff && form.get("emailResourceUpdates") === "on",
                  }),
                });
                setUser(data.user);
                toast("Your profile has been updated.");
              } catch (error) {
                toast.error(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Your name" required>
              <input
                className="control"
                name="name"
                defaultValue={user.name}
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
              />
            </Field>
            <Field
              label="Email address"
              hint={
                staff
                  ? "Staff email addresses are managed by your super administrator."
                  : "Your email is linked to your Google account."
              }
            >
              <input
                className="control opacity-70"
                value={user.email}
                readOnly
                type="email"
              />
            </Field>
            <Field label="Academic level">
              <select
                className="control"
                name="educationLevel"
                defaultValue={user.educationLevel || ""}
              >
                <option value="">Choose a level</option>
                {(categories.data?.categories || [])
                  .filter((c) => c.kind === "level")
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Curriculum or programme">
              <select
                className="control"
                name="curriculum"
                defaultValue={user.curriculum || ""}
              >
                <option value="">Choose a curriculum</option>
                {(categories.data?.categories || [])
                  .filter((c) => c.kind === "curriculum")
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              label="A little about your learning"
              hint="Interests, subjects, or goals you’d like to focus on."
            >
              <textarea
                className="control"
                name="bio"
                defaultValue={user.bio || ""}
                rows={3}
                maxLength={1000}
              />
            </Field>
            {!staff && (
              <label className="email-preference">
                <input
                  type="checkbox"
                  name="emailResourceUpdates"
                  defaultChecked={Boolean(user.emailResourceUpdates)}
                />
                <span>
                  <strong>Email me about new resources</strong>
                  <small>
                    Receive an email when new learning material is published.
                    You can turn these updates off at any time.
                  </small>
                </span>
              </label>
            )}
            {staff && (
              <Button busy={busy} type="submit">
                Save your profile
              </Button>
            )}
          </form>
        </section>
        <div className="profile-sidebar">
          <section className="panel p-5">
            <ShieldCheck size={24} className="mb-4 text-brand" />
            <h2 className="text-lg">Your account</h2>
            <p className="mt-3 text-sm leading-7 text-muted">
              {staff
                ? "You have a dedicated staff account. Access is based on the role and subjects assigned by your super administrator."
                : "Your student account uses Google for secure sign-in. Your password stays with Google."}
            </p>
            <p className="mt-4 inline-block rounded-lg bg-subtle px-3 py-2 text-sm capitalize">
              {user.role.replaceAll("_", " ")}
            </p>
            {!staff && (
              <a
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand"
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noopener noreferrer"
              >
                Manage Google account security
                <ExternalLink size={14} />
              </a>
            )}
            {staff && (
              <Link
                href="/dashboard/admin/security"
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand"
              >
                <ShieldCheck size={16} />
                Google Authenticator & two-step verification
              </Link>
            )}
          </section>
          {!staff && (
            <section className="profile-learning-preferences panel p-5">
              <LearningPreferences
                user={user}
                categories={categories.data?.categories || []}
                formId="profile-form"
              />
              <Button
                busy={busy}
                type="submit"
                form="profile-form"
                className="w-fit self-start"
              >
                Save your profile
              </Button>
            </section>
          )}
          {staff && (
            <section className="panel p-5">
              <h2 className="mb-5 flex items-center gap-2 text-lg">
                <KeyRound size={19} />
                Change password
              </h2>
              <form
                className="space-y-5"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const element = event.currentTarget;
                  const form = new FormData(element);
                  setPasswordBusy(true);
                  try {
                    await apiFetch("/api/auth/change-password", {
                      method: "POST",
                      body: JSON.stringify({
                        currentPassword: form.get("currentPassword"),
                        password: form.get("password"),
                      }),
                    });
                    element.reset();
                    toast(
                      "Password changed. Other sessions have been signed out.",
                    );
                  } catch (error) {
                    toast.error(error.message);
                  } finally {
                    setPasswordBusy(false);
                  }
                }}
              >
                <Field label="Current password" required>
                  <input
                    className="control"
                    type="password"
                    name="currentPassword"
                    required
                    maxLength={100}
                    autoComplete="current-password"
                  />
                </Field>
                <Field
                  label="New password"
                  required
                  hint="Use at least 10 characters and no more than 72 UTF-8 bytes."
                >
                  <input
                    className="control"
                    type="password"
                    name="password"
                    required
                    minLength={10}
                    maxLength={72}
                    autoComplete="new-password"
                  />
                </Field>
                <Button variant="secondary" busy={passwordBusy} type="submit">
                  Update password
                </Button>
              </form>
            </section>
          )}
        </div>
      </div>
      <NotificationSettings />
    </>
  );
}
