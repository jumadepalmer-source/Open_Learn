import { z } from "zod";
import { createHash, createHmac } from "node:crypto";
import { canManageSubject, hasPermission, isStaff } from "./permissions.js";
import {
  encryptTotpSecret,
  decryptTotpSecret,
  mfaConfigured,
} from "./mfa-crypto.js";
const allowedHosts = ["fcm.googleapis.com", "web.push.apple.com"];
export function trustedPushEndpoint(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (allowedHosts.includes(host) ||
        host === "updates.push.services.mozilla.com" ||
        host.endsWith(".push.services.mozilla.com") ||
        host.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
const key = (length) =>
  z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .refine(
      (value) => Buffer.from(value, "base64url").length === length,
      "Invalid browser encryption key.",
    );
export const subscriptionInput = z.object({
  endpoint: z
    .string()
    .url()
    .max(4096)
    .refine(trustedPushEndpoint, "Use a supported browser push subscription."),
  expirationTime: z.number().nullish(),
  keys: z.object({ p256dh: key(65), auth: key(16) }),
});
export const endpointHash = (value) =>
  createHash("sha256").update(value).digest("hex");
export const sealSubscription = (value, id) =>
  encryptTotpSecret(JSON.stringify(value), `push:${id}`);
export const openSubscription = (value, id) =>
  JSON.parse(decryptTotpSecret(value, `push:${id}`));
export function pushConfigured(env = process.env) {
  return (
    env.WEB_PUSH_ENABLED !== "false" &&
    mfaConfigured() &&
    Buffer.from(env.VAPID_PUBLIC_KEY || "", "base64url").length === 65 &&
    Buffer.from(env.VAPID_PRIVATE_KEY || "", "base64url").length === 32 &&
    /^(mailto:|https:\/\/)/.test(env.VAPID_SUBJECT || "")
  );
}
export function safeNotificationHref(value) {
  try {
    const url = new URL(value, "https://openlearn.invalid");
    if (
      url.origin !== "https://openlearn.invalid" ||
      url.username ||
      url.password ||
      !/^\/dashboard(?:\/|$)/.test(url.pathname) ||
      url.pathname.includes("\\")
    )
      return null;
    return `${url.pathname}${url.search}${url.hash}`.slice(0, 500);
  } catch {
    return null;
  }
}
export const pushReceiptToken = (id) =>
  createHmac("sha256", process.env.VAPID_PRIVATE_KEY || "")
    .update(`openlearn:push-receipt:${id}`)
    .digest("hex");
export function categoryAllowed(preference, category) {
  return (
    category === "test" ||
    (preference?.[category] !== false &&
      (category !== "cyiper" || preference?.cyiper === true))
  );
}
export function notificationResourceAllowed(notification) {
  const { category, resource, user } = notification;
  if (category === "cyiper") {
    const reply =
      /^cyiper:reply:[a-f0-9]{64}$/.test(notification.dedupeKey || "") &&
      /^\/dashboard\?assistant=open(?:&reply=[a-f0-9]{64})?$/.test(
        notification.href || "",
      ) &&
      !notification.resourceId;
    return reply || resource?.status === "published";
  }
  if (["resources", "assignments"].includes(category))
    return resource?.status === "published";
  if (category === "uploads")
    return (
      !!resource?.fileKey &&
      hasPermission(user, "resources") &&
      canManageSubject(user, resource.subjectId)
    );
  if (category === "downloads")
    return (
      !!resource?.fileKey &&
      (isStaff(user)
        ? canManageSubject(user, resource.subjectId)
        : resource.status === "published" && resource.allowDownload)
    );
  return true;
}
export function nativeNotificationPreview(notification) {
  const category = notification.category;
  if (
    category === "account" &&
    /^feedback:submitted:[a-f0-9]{64}$/.test(notification.dedupeKey || "")
  )
    return {
      title: "Your feedback has been received",
      body: "Your message was saved in OpenLearn. Follow any reply from your feedback page.",
    };
  if (category === "test")
    return {
      title: "OpenLearn notifications are ready",
      body: "Your browser is connected to OpenLearn notifications.",
    };
  if (
    category === "account" &&
    /^sign-in:[a-f0-9]{64}$/.test(notification.dedupeKey || "")
  )
    return {
      title: "Signed in to OpenLearn",
      body: "A successful sign-in was recorded for your account.",
    };
  const previews = {
    resources: [
      "New learning material",
      "An update is waiting in your OpenLearn library.",
    ],
    assignments: [
      "An assignment update",
      "An assignment or deadline update is waiting in OpenLearn.",
    ],
    announcements: [
      "An OpenLearn announcement",
      "Your learning community has a new announcement.",
    ],
    cyiper: notification.dedupeKey?.startsWith("cyiper:reply:")
      ? [
          "Cyiper has replied",
          "Your response is ready in your current learning session.",
        ]
      : [
          "Cyiper is ready to help",
          "Document assistance is ready for a saved resource.",
        ],
    uploads: [
      "Your file has been uploaded",
      "Your learning material was saved in OpenLearn.",
    ],
    downloads: [
      "Your download is ready",
      "OpenLearn prepared the file. Your browser handles saving it.",
    ],
    app: [
      "OpenLearn is installed",
      "Your learning app is ready to open from your device’s apps.",
    ],
  };
  const [title, body] = previews[category] || [
    "An update from OpenLearn",
    "A new update is waiting in your learning space.",
  ];
  return { title, body };
}
export function deviceLabel(agent = "") {
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(agent)
    ? "Windows"
    : /Android/.test(agent)
      ? "Android"
      : /iPhone|iPad/.test(agent)
        ? "iOS"
        : /Macintosh/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "this device";
  return `${browser} on ${os}`;
}
