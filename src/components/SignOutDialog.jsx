"use client";
import { useRef, useState } from "react";
import { apiFetch } from "@/lib/client";
import { browserDeadline } from "@/lib/browser-push.mjs";
import { sessionSourceId } from "@/lib/session-channel.mjs";
import { usePlatform } from "./PlatformContext";
import { useNotifications } from "./NotificationsProvider";
import { Button, Modal, useToast } from "./ui";

export default function SignOutDialog({ open, onClose }) {
  const { user } = usePlatform();
  const notifications = useNotifications(),
    toast = useToast();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sign out of OpenLearn?"
      busy={busy}
      className="sign-out-dialog"
    >
      <p>You can sign back in whenever you’re ready.</p>
      <div className="sign-out-actions">
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button
          busy={busy}
          onClick={async () => {
            if (pending.current) return;
            pending.current = true;
            setBusy(true);
            try {
              // A slow native unsubscribe must not prevent server-side logout.
              await browserDeadline(
                notifications.disableDevice({ silent: true }),
                4000,
                "Device cleanup is still finishing.",
              ).catch(() => {});
              await apiFetch("/api/auth/logout", { method: "POST" });
              window.dispatchEvent(new Event("openlearn:signed-out"));
              if ("BroadcastChannel" in window) {
                const channel = new BroadcastChannel("openlearn-session");
                channel.postMessage({
                  type: "session-ended",
                  source: sessionSourceId(),
                });
                channel.close();
              }
              window.google?.accounts?.id?.disableAutoSelect();
              toast.success(
                "Signed out successfully",
                "You can sign back in whenever you’re ready.",
              );
              onClose();
              window.location.replace(
                user.role === "student" ? "/login" : "/admin/login",
              );
            } catch (error) {
              toast.error("Couldn’t sign out", error.message);
            } finally {
              pending.current = false;
              setBusy(false);
            }
          }}
        >
          {busy ? "Signing out" : "Sign out"}
        </Button>
      </div>
    </Modal>
  );
}
