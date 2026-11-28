"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useNotifications } from "./NotificationsProvider";
import { usePlatform } from "./PlatformContext";
import { Button } from "./ui";

export default function DesktopNotificationPrompt() {
  const state = useNotifications();
  const { user } = usePlatform();
  const reduced = useReducedMotion();
  const [dismissed, setDismissed] = useState(true);
  const key = `openlearn:desktop-prompt:${user.id}`;
  useEffect(() => {
    try {
      setDismissed(Number(localStorage.getItem(key) || 0) > Date.now());
    } catch {
      setDismissed(false);
    }
  }, [key]);
  const active =
    state.device &&
    state.permission === "granted" &&
    state.settings.data?.preferences.enabled;
  const visible =
    state.supported &&
    state.deviceChecked &&
    state.permission !== "denied" &&
    state.settings.data?.configured &&
    !active &&
    !dismissed;
  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(key, String(Date.now() + 7 * 86400000));
    } catch {}
  }
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.aside
          className="desktop-notification-prompt"
          aria-label="Desktop notifications"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.22 }}
        >
          <div className="desktop-notification-prompt-inner">
            <span
              className="desktop-notification-prompt-icon"
              aria-hidden="true"
            >
              <BellRing size={21} />
            </span>
            <div className="desktop-notification-prompt-copy">
              <h2>Keep up with your learning.</h2>
              <p>
                Get new resource, exam and announcement alerts on your device,
                even when this window is closed.
              </p>
            </div>
            <div className="desktop-notification-prompt-actions">
              <Button busy={state.busy} onClick={state.enable}>
                Enable desktop notifications
              </Button>
              <div>
                <Link href="/dashboard/profile#notifications">
                  Choose updates
                </Link>
                <button type="button" onClick={dismiss} disabled={state.busy}>
                  Not now
                </button>
              </div>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
