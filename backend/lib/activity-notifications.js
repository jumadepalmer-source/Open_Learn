import { createHash } from "node:crypto";
import { queueUserNotification } from "./notifications.js";

const fingerprint = (value) =>
  createHash("sha256").update(String(value)).digest("hex");

export function activityEvent(
  kind,
  {
    sessionId,
    resource,
    messageId,
    assistantName,
    feedbackId,
    now = Date.now(),
  } = {},
) {
  switch (kind) {
    case "signed_in":
      if (!sessionId)
        throw new Error("A sign-in notification needs a session.");
      return {
        key: `sign-in:${fingerprint(sessionId)}`,
        category: "account",
        title: "You’re signed in to OpenLearn",
        body: "A successful sign-in was recorded for your account.",
        href: "/dashboard/profile",
      };
    case "file_uploaded":
      if (!resource?.id || !resource.updatedAt)
        throw new Error("An upload notification needs its saved resource.");
      return {
        key: `file-upload:${resource.id}:${new Date(resource.updatedAt).toISOString()}`,
        category: "uploads",
        title: "Your file has been uploaded",
        body: "Your learning material was saved. You can review its details and publication settings.",
        href: `/dashboard/admin/resources/${encodeURIComponent(resource.id)}/edit`,
        resourceId: resource.id,
      };
    case "download_ready":
      if (!resource?.id || !sessionId)
        throw new Error(
          "A download notification needs its resource and session.",
        );
      return {
        key: `download:${resource.id}:${fingerprint(sessionId)}:${Math.floor(now / 60000)}`,
        category: "downloads",
        title: "Your download is ready",
        body: "OpenLearn prepared the file. Your browser handles saving it to your device.",
        href: `/dashboard/library/${encodeURIComponent(resource.id)}`,
        resourceId: resource.id,
      };
    case "cyiper_replied":
      if (!messageId)
        throw new Error("A reply notification needs a completed message.");
      return {
        key: `cyiper:reply:${fingerprint(messageId)}`,
        category: "cyiper",
        title: `${assistantName || "Cyiper"} has replied`,
        body: "Your assistant’s response is ready in your current learning session.",
        href: `/dashboard?assistant=open&reply=${fingerprint(messageId)}`,
      };
    case "app_installed":
      if (!sessionId)
        throw new Error("An installation notification needs a session.");
      return {
        key: `app-installed:${fingerprint(sessionId)}`,
        category: "app",
        title: "OpenLearn is installed",
        body: "Your app is ready. Open it from your device’s apps whenever you want to learn.",
        href: "/dashboard",
      };
    case "feedback_submitted":
      if (!feedbackId || !sessionId)
        throw new Error(
          "Feedback confirmation needs a saved submission and session.",
        );
      return {
        key: `feedback:submitted:${fingerprint(feedbackId)}`,
        category: "account",
        title: "Your feedback has been received",
        body: "Your message is saved in OpenLearn. You can follow any administrator reply from your feedback page.",
        href: "/dashboard/feedback",
      };
    default:
      throw new Error("Unsupported notification activity.");
  }
}

export function queueActivityNotification(tx, userId, kind, context) {
  const local = [
    "cyiper_replied",
    "download_ready",
    "app_installed",
    "feedback_submitted",
  ].includes(kind);
  if (local && !context?.sessionId)
    throw new Error("This activity needs its originating session.");
  return queueUserNotification(
    tx,
    userId,
    activityEvent(kind, context),
    local ? { onlySessionId: context.sessionId } : undefined,
  );
}
