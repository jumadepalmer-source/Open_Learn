"use client";
import { Bell, BellOff, Monitor, RefreshCw, ShieldCheck } from "lucide-react";
import { NOTIFICATION_CATEGORIES } from "@shared/learning.mjs";
import { useNotifications } from "./NotificationsProvider";
import { usePlatform } from "./PlatformContext";
import Link from "next/link";
import { Button, LoadError, useToast } from "./ui";
export default function NotificationSettings() {
  const state = useNotifications();
  const toast = useToast();
  const { user } = usePlatform();
  const { settings } = state;
  const preferences = settings.data?.preferences;
  const active =
    !!state.device && state.permission === "granted" && preferences?.enabled;
  return (
    <section
      className="panel notification-settings form-panel"
      id="notifications"
    >
      <div className="notification-settings-title">
        <span className="security-action-icon">
          <Bell size={22} />
        </span>
        <div>
          <h2>Updates that meet you where you are.</h2>
          <p>
            Get native device alerts for the updates you choose, even when the
            OpenLearn window is closed.
          </p>
        </div>
      </div>
      {settings.error ? (
        <LoadError onRetry={settings.refresh} />
      ) : settings.loading ? (
        <p className="text-sm leading-7 text-muted" role="status">
          Opening notification settings…
        </p>
      ) : (
        <>
          <div className="notification-device-status">
            <Monitor size={23} />
            <div>
              <strong>
                {!state.supported
                  ? state.embedded
                    ? "Open OpenLearn in your browser"
                    : "In-app notifications are available"
                  : state.permission === "denied"
                    ? "Blocked by browser settings"
                    : active
                      ? "Desktop notifications are enabled"
                      : "Desktop notifications are off on this device"}
              </strong>
              <p>
                {!state.supported
                  ? state.embedded
                    ? "Embedded previews cannot request device alerts. Open this page in a browser tab to enable them; your in-app history is still available here."
                    : "This browser does not offer native push here. Your notification history stays available inside OpenLearn."
                  : state.permission === "denied"
                    ? "In this site’s browser settings, set Notifications to Allow, then return here. OpenLearn will detect the change."
                    : active
                      ? "Your device is registered for background push. Your browser and operating system control when and where alerts appear."
                      : "Allow notifications to receive selected updates outside OpenLearn. On supported desktop browsers, you do not need to install the app."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {active ? (
              <>
                <Button
                  variant="secondary"
                  busy={state.busy}
                  onClick={() => state.disableDevice()}
                >
                  <BellOff size={16} />
                  Turn off on this device
                </Button>
                <Button
                  variant="secondary"
                  busy={state.busy}
                  onClick={state.sendTest}
                >
                  Send test notification
                </Button>
              </>
            ) : !state.supported && state.embedded ? (
              <a
                className="btn btn-secondary"
                href="/dashboard/profile#notifications"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in browser
              </a>
            ) : state.permission === "denied" ? (
              <Button
                variant="secondary"
                onClick={async () => {
                  const permission = await state.checkPermission();
                  if (permission === "denied")
                    toast.info(
                      "Browser permission is blocked",
                      "Set Notifications to Allow in this site’s browser settings, then check again.",
                    );
                  else
                    toast.success(
                      "Permission checked",
                      "Choose Enable desktop notifications to register this device.",
                    );
                }}
              >
                <RefreshCw size={16} />
                Check permission
              </Button>
            ) : (
              <Button
                busy={state.busy}
                disabled={
                  !state.supported ||
                  state.permission === "denied" ||
                  !settings.data.configured
                }
                onClick={state.enable}
              >
                <Bell size={16} />
                Enable desktop notifications
              </Button>
            )}
          </div>
          {!settings.data.configured && (
            <p className="mt-3 text-xs leading-6 text-muted">
              Native delivery is waiting for your platform administrator to
              finish configuration.
            </p>
          )}
          {state.testStatus && (
            <p className="notification-test-status" role="status">
              {state.testStatus}
            </p>
          )}
          <Link
            className="notification-history-link"
            href="/dashboard/notifications"
          >
            View your notification history
          </Link>
          <p className="notification-delivery-help">
            If a test does not appear, allow OpenLearn in this browser’s site
            settings and enable notification banners for your browser or
            installed app in your device settings. Do Not Disturb can hide
            banners. The browser’s background service must be allowed to run;
            private browsing does not receive these alerts.
          </p>
          <fieldset className="notification-category-fields">
            <legend>Choose the updates you receive</legend>
            {Object.entries(NOTIFICATION_CATEGORIES)
              .filter(
                ([key]) =>
                  key !== "uploads" ||
                  ["admin", "super_admin"].includes(user.role),
              )
              .map(([key, label]) => (
                <label className="notification-preference-row" key={key}>
                  <span>
                    <strong>{label}</strong>
                    {key === "cyiper" && (
                      <small>
                        Completed assistant replies on this device, plus
                        document assistance for saved resources.
                      </small>
                    )}
                    {key === "assignments" && (
                      <small>
                        New assignments and reminders for deadlines provided by
                        staff.
                      </small>
                    )}
                    {key === "account" && (
                      <small>
                        Successful sign-ins and updates about your account.
                      </small>
                    )}
                    {key === "uploads" && (
                      <small>A confirmation after your file is saved.</small>
                    )}
                    {key === "downloads" && (
                      <small>
                        When a requested file is ready for your browser to save.
                      </small>
                    )}
                    {key === "app" && (
                      <small>
                        A confirmation when you install OpenLearn on this
                        device.
                      </small>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences[key]}
                    onChange={(event) =>
                      state.updatePreferences({ [key]: event.target.checked })
                    }
                  />
                </label>
              ))}
          </fieldset>
          {settings.data.devices.length > 0 && (
            <div className="notification-device-list">
              <h3>Your registered devices</h3>
              {settings.data.devices.map((device) => (
                <div key={device.id}>
                  <Monitor size={17} />
                  <span>
                    <strong>
                      {device.deviceLabel}
                      {device.id === state.device?.id ? " · This device" : ""}
                    </strong>
                    <small>
                      Updated{" "}
                      {new Date(device.updatedAt).toLocaleDateString(
                        undefined,
                        { dateStyle: "medium" },
                      )}
                    </small>
                  </span>
                  <button
                    disabled={state.busy}
                    onClick={() => state.removeDevice(device.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <Button
                variant="secondary"
                busy={state.busy}
                onClick={state.disableAll}
              >
                Disable desktop notifications everywhere
              </Button>
            </div>
          )}
          <p className="mt-5 flex items-start gap-2 text-xs leading-6 text-muted">
            <ShieldCheck size={15} className="mt-1 shrink-0" />
            Device alerts use a short OpenLearn preview. Your full account
            details and conversations stay out of lock-screen notifications.
          </p>
        </>
      )}
    </section>
  );
}
