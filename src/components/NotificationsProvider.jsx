"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { apiFetch, useApi } from "@/lib/client";
import { usePlatform } from "./PlatformContext";
import { useToast } from "./ToastProvider";
import { browserDeadline, createPushSubscriber } from "@/lib/browser-push.mjs";
const Context = createContext(null);
export const useNotifications = () => useContext(Context);
async function hash(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
function publicKey(value) {
  const base64 = (value + "=".repeat((4 - (value.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}
export function NotificationsProvider({ children }) {
  const { user } = usePlatform();
  const toast = useToast();
  const inbox = useApi("/api/notifications"),
    settings = useApi("/api/notifications/settings");
  const [supported, setSupported] = useState(false),
    [embedded, setEmbedded] = useState(false),
    [permission, setPermission] = useState("default"),
    [device, setDevice] = useState(null),
    [deviceChecked, setDeviceChecked] = useState(false),
    [busy, setBusy] = useState(false),
    [testStatus, setTestStatus] = useState(null);
  const current = useRef(true),
    poll = useRef(null);
  const subscribe = useRef(null);
  if (!subscribe.current) subscribe.current = createPushSubscriber();
  const refreshInbox = inbox.refresh,
    refreshSettings = settings.refresh;
  const checkDevice = useCallback(async () => {
    if (
      !("serviceWorker" in navigator) ||
      !("Notification" in window) ||
      window.top !== window ||
      Notification.permission !== "granted"
    ) {
      setDevice(null);
      setDeviceChecked(true);
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager?.getSubscription();
      if (!subscription) {
        if (current.current) setDevice(null);
        return;
      }
      const endpointHash = await hash(subscription.endpoint);
      const result = await apiFetch("/api/notifications/subscriptions/check", {
        method: "POST",
        body: JSON.stringify({ endpointHash }),
      });
      if (current.current)
        setDevice(result.active ? { ...result.device, endpointHash } : null);
    } catch {
      if (current.current) setDevice(null);
    } finally {
      if (current.current) setDeviceChecked(true);
    }
  }, []);
  const checkPermission = useCallback(async () => {
    const value =
      "Notification" in window ? Notification.permission : "default";
    if (current.current) setPermission(value);
    await checkDevice();
    return value;
  }, [checkDevice]);
  useEffect(() => {
    current.current = true;
    let disposed = false;
    const inPreview = window.top !== window;
    setEmbedded(inPreview);
    setSupported(
      !inPreview &&
        window.isSecureContext &&
        "Notification" in window &&
        "serviceWorker" in navigator &&
        "PushManager" in window,
    );
    checkPermission();
    let watch;
    const changed = () => {
      if (!disposed) checkPermission();
    };
    const visible = () => {
      if (document.visibilityState === "visible") changed();
    };
    window.addEventListener("focus", changed);
    document.addEventListener("visibilitychange", visible);
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((value) => {
        if (disposed) return;
        watch = value;
        watch.addEventListener("change", changed);
      })
      .catch(() => {});
    const message = (event) => {
      if (event.data?.type === "OPENLEARN_NOTIFICATION_RECEIVED") {
        refreshInbox(true);
        if (["resources", "assignments"].includes(event.data.category))
          window.dispatchEvent(new Event("openlearn:resource-catalog-changed"));
      }
    };
    navigator.serviceWorker?.addEventListener("message", message);
    const installed = () => refreshInbox();
    window.addEventListener("openlearn:app-installed", installed);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshInbox();
    }, 60000);
    return () => {
      current.current = false;
      disposed = true;
      clearInterval(timer);
      clearTimeout(poll.current);
      watch?.removeEventListener("change", changed);
      window.removeEventListener("focus", changed);
      document.removeEventListener("visibilitychange", visible);
      navigator.serviceWorker?.removeEventListener("message", message);
      window.removeEventListener("openlearn:app-installed", installed);
    };
  }, [user.id, user.sessionVersion, checkPermission, refreshInbox]);
  async function enable() {
    if (busy) return;
    if (!supported) {
      toast.info(
        "This browser does not support desktop push. Your in-app updates are still available.",
      );
      return;
    }
    if (!settings.data?.configured) {
      toast.info(
        "Desktop notifications are waiting for platform configuration.",
      );
      return;
    }
    if (Notification.permission === "denied") {
      toast.info(
        "Browser permission is blocked",
        "In this site’s browser settings, set Notifications to Allow, then return to enable alerts.",
      );
      return;
    }
    setBusy(true);
    try {
      const granted =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      setPermission(granted);
      if (granted !== "granted") {
        toast.info(
          granted === "denied"
            ? "Notifications are blocked in your browser settings."
            : "Notifications remain off. You can enable them whenever you’re ready.",
        );
        return;
      }
      await browserDeadline(
        navigator.serviceWorker.register(
          process.env.NODE_ENV === "production"
            ? "/sw.js"
            : "/sw.js?development=true",
          { scope: "/" },
        ),
        10000,
        "The notification service is still preparing. Please try again in a moment.",
      );
      const registration = await browserDeadline(
        navigator.serviceWorker.ready,
        10000,
        "The app is still preparing notifications. Try again in a moment.",
      );
      registration.update().catch(() => {});
      registration.waiting?.postMessage({ type: "SKIP_WAITING" });
      let subscription = await browserDeadline(
        registration.pushManager.getSubscription(),
        10000,
        "Your browser is still preparing its notification connection. Please try again shortly.",
      );
      if (!subscription)
        subscription = await subscribe.current(registration.pushManager, {
          userVisibleOnly: true,
          applicationServerKey: publicKey(settings.data.publicKey),
        });
      let result;
      try {
        result = await apiFetch("/api/notifications/subscriptions", {
          method: "POST",
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
      } catch (error) {
        if (error.status !== 409) throw error;
        await subscription.unsubscribe();
        subscription = await subscribe.current(registration.pushManager, {
          userVisibleOnly: true,
          applicationServerKey: publicKey(settings.data.publicKey),
        });
        result = await apiFetch("/api/notifications/subscriptions", {
          method: "POST",
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
      }
      setDevice({
        id: result.id,
        deviceLabel: result.deviceLabel,
        endpointHash: result.endpointHash,
      });
      refreshSettings();
      toast.success("Desktop notifications are now enabled.");
    } catch (error) {
      toast.error(
        error.name === "NotAllowedError"
          ? "Notifications were not allowed. Review this browser’s site settings."
          : error.name === "AbortError"
            ? "The browser’s push service could not connect. Please try again shortly."
            : error.message || "Notifications could not be enabled.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function unsubscribeLocal() {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) await subscription.unsubscribe().catch(() => {});
    registration?.active?.postMessage({
      type: "CLEAR_OPENLEARN_NOTIFICATIONS",
    });
    setDevice(null);
  }
  async function disableDevice({ silent = false } = {}) {
    if (!silent) setBusy(true);
    try {
      if (device)
        await apiFetch("/api/notifications/subscriptions", {
          method: "DELETE",
          body: JSON.stringify({ id: device.id }),
        });
    } catch (error) {
      if (!silent) toast.error(error.message);
    } finally {
      await unsubscribeLocal().catch(() => {});
      if (!silent) {
        refreshSettings();
        setBusy(false);
        toast.success("Notifications are off on this device.");
      }
    }
  }
  async function disableAll() {
    setBusy(true);
    try {
      await apiFetch("/api/notifications/settings", {
        method: "PATCH",
        body: JSON.stringify({ enabled: false }),
      });
      await unsubscribeLocal();
      refreshSettings();
      toast.success("Desktop notifications are off on all devices.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function updatePreferences(values) {
    try {
      await apiFetch("/api/notifications/settings", {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      refreshSettings();
      toast.success("Your notification preferences were updated.");
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function removeDevice(id) {
    if (id === device?.id) return disableDevice();
    setBusy(true);
    try {
      await apiFetch("/api/notifications/subscriptions", {
        method: "DELETE",
        body: JSON.stringify({ id }),
      });
      refreshSettings();
      toast.success("That device will no longer receive notifications.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function sendTest() {
    if (!device) return;
    setBusy(true);
    setTestStatus("Queueing a test through the browser push service…");
    try {
      const result = await apiFetch("/api/notifications/test", {
        method: "POST",
        body: JSON.stringify({ endpointHash: device.endpointHash }),
      });
      refreshInbox();
      toast.success("Your test notification has been queued.");
      let attempts = 0;
      const check = async () => {
        try {
          const resultStatus = await apiFetch(
            `/api/notifications/${result.notificationId}/delivery`,
          );
          if (!current.current) return;
          if (resultStatus.received) {
            setTestStatus("Received by this browser’s service worker.");
            return;
          }
          if (resultStatus.failed || resultStatus.cancelled) {
            setTestStatus(
              "Delivery did not finish. Check this device’s notification settings and try again.",
            );
            return;
          }
          setTestStatus(
            resultStatus.accepted
              ? "Accepted by your browser’s push service. Waiting for this device…"
              : "Queued for delivery. The backend will retry temporary connection failures.",
          );
          if (++attempts < 25) poll.current = setTimeout(check, 2000);
        } catch {
          if (current.current)
            setTestStatus("The delivery check is temporarily unavailable.");
        }
      };
      clearTimeout(poll.current);
      poll.current = setTimeout(check, 1000);
    } catch (error) {
      setTestStatus(null);
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function markRead(id) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
      refreshInbox();
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function markAllRead() {
    try {
      await apiFetch("/api/notifications/read-all", { method: "POST" });
      refreshInbox();
    } catch (error) {
      toast.error(error.message);
    }
  }
  return (
    <Context.Provider
      value={{
        inbox,
        settings,
        supported,
        embedded,
        permission,
        device,
        deviceChecked,
        busy,
        testStatus,
        enable,
        checkPermission,
        disableDevice,
        disableAll,
        updatePreferences,
        removeDevice,
        sendTest,
        markRead,
        markAllRead,
      }}
    >
      {children}
    </Context.Provider>
  );
}
