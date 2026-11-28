"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Download, ExternalLink, RefreshCw, WifiOff, X } from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from "framer-motion";
import { isOpenLearnInstallation } from "@/lib/pwa";
import { apiFetch } from "@/lib/client";
import BrandMark from "./BrandMark";
import { useToast } from "./ui";
import LoadingSpinner from "./LoadingSpinner";
import LoadingDots from "./LoadingDots";
import { handleNotificationNavigation } from "@/lib/notification-navigation.mjs";

const PwaContext = createContext(null);
export const usePwa = () => useContext(PwaContext);
export function PwaProvider({ children }) {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [checked, setChecked] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [nudgeReady, setNudgeReady] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(true);
  const observedInstalled = useRef(false);
  const installActive = useRef(false);
  const reloading = useRef(false);
  const reduced = useReducedMotion();
  const path = usePathname();
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const open = (event) =>
      handleNotificationNavigation(event, {
        origin: window.location.origin,
        onOpen: (href) =>
          window.dispatchEvent(
            new CustomEvent("openlearn:notification-open", {
              detail: { href },
            }),
          ),
        navigate: (href) => {
          if (
            href !==
            window.location.pathname +
              window.location.search +
              window.location.hash
          )
            router.push(href, { scroll: false });
        },
      });
    navigator.serviceWorker.addEventListener("message", open);
    return () => navigator.serviceWorker.removeEventListener("message", open);
  }, [router]);

  useEffect(() => {
    let disposed = false;
    let registrationInterval;
    const display = window.matchMedia(
      "(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)",
    );
    const inApp = () => display.matches || navigator.standalone === true;
    const sync = () => {
      if (!disposed) {
        setStandalone(inApp());
        setInstalled(inApp() || observedInstalled.current);
      }
    };
    const check = async () => {
      sync();
      let timer;
      try {
        if (navigator.getInstalledRelatedApps) {
          const apps = await Promise.race([
            navigator.getInstalledRelatedApps(),
            new Promise((resolve) => {
              timer = setTimeout(() => resolve(null), 1500);
            }),
          ]);
          if (Array.isArray(apps))
            observedInstalled.current = apps.some((app) =>
              isOpenLearnInstallation(app, window.location.origin),
            );
        }
      } catch {
      } finally {
        clearTimeout(timer);
        if (!disposed) {
          sync();
          setChecked(true);
        }
      }
      return inApp() || observedInstalled.current;
    };
    check();
    try {
      setNudgeDismissed(
        sessionStorage.getItem("openlearn:install-dismissed") === "yes",
      );
    } catch {
      setNudgeDismissed(false);
    }
    const nudgeTimer = setTimeout(() => setNudgeReady(true), 6000);
    const onInstallPrompt = (event) => {
      event.preventDefault();
      window.__openLearnInstallPrompt = event;
      observedInstalled.current = false;
      sync();
      setPrompt(event);
      setChecked(true);
    };
    if (window.__openLearnInstallPrompt)
      onInstallPrompt(window.__openLearnInstallPrompt);
    const done = () => {
      observedInstalled.current = true;
      setInstalled(true);
      setInstalling(false);
      installActive.current = false;
      setPrompt(null);
      toast.success("OpenLearn is ready to open.");
      apiFetch("/api/notifications/activity", {
        method: "POST",
        body: JSON.stringify({ event: "app_installed" }),
      })
        .then(() => window.dispatchEvent(new Event("openlearn:app-installed")))
        .catch(() => {});
    };
    const visibility = () => {
      if (document.visibilityState === "visible") check();
    };
    const online = () => setOffline(!navigator.onLine);
    online();
    display.addEventListener("change", sync);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", done);
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    const controllerChange = () => {
      if (reloading.current) window.location.reload();
    };
    if ("serviceWorker" in navigator && window.isSecureContext) {
      const development = process.env.NODE_ENV !== "production";
      navigator.serviceWorker
        .register(development ? "/sw.js?development=true" : "/sw.js", {
          scope: "/",
          updateViaCache: "none",
        })
        .then((registration) => {
          if (disposed || development) return;
          if (registration.waiting) setWaiting(registration.waiting);
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker?.addEventListener("statechange", () => {
              if (
                worker.state === "installed" &&
                navigator.serviceWorker.controller &&
                !disposed
              ) {
                setWaiting(worker);
                setUpdateDismissed(false);
              }
            });
          });
          registrationInterval = setInterval(
            () => registration.update().catch(() => {}),
            3600000,
          );
        })
        .catch(() => {});
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        controllerChange,
      );
    }
    return () => {
      disposed = true;
      clearInterval(registrationInterval);
      clearTimeout(nudgeTimer);
      display.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", done);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
      navigator.serviceWorker?.removeEventListener(
        "controllerchange",
        controllerChange,
      );
    };
  }, [toast]);
  useEffect(() => {
    if (!installing) return;
    const timer = setTimeout(() => {
      setInstalling(false);
      installActive.current = false;
    }, 15000);
    return () => clearTimeout(timer);
  }, [installing]);
  const dismissNudge = () => {
    setNudgeDismissed(true);
    try {
      sessionStorage.setItem("openlearn:install-dismissed", "yes");
    } catch {}
  };
  const install = async () => {
    if (installed || installActive.current || !prompt) return;
    installActive.current = true;
    setInstalling(true);
    setPrompt(null);
    window.__openLearnInstallPrompt = null;
    try {
      // Keep the native prompt on the original click; awaiting a fresh check
      // first would lose the browser's required user activation.
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome !== "accepted") {
        setInstalling(false);
        installActive.current = false;
        dismissNudge();
        toast.info(
          "Installation cancelled",
          "You can install OpenLearn from here whenever you’re ready.",
        );
      }
    } catch {
      setInstalling(false);
      installActive.current = false;
      toast.error(
        "Installation couldn’t start",
        "Try again, or use your browser’s app menu.",
      );
    }
  };
  const entrance = {
    initial: reduced ? false : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 10 },
    transition: { duration: reduced ? 0 : 0.2 },
  };
  const offer =
    checked &&
    !standalone &&
    (installed || Boolean(prompt) || installing) &&
    nudgeReady &&
    !nudgeDismissed &&
    !offline &&
    !waiting &&
    !/^\/(login|student\/login|admin\/login|invite|forgot-password|reset-password)/.test(
      path,
    );
  return (
    <MotionConfig reducedMotion="user">
      <PwaContext.Provider
        value={{
          install,
          installed,
          standalone,
          checked,
          installing,
          canInstall: Boolean(prompt) && !installed,
        }}
      >
        {children}
        <AnimatePresence>
          {offline && (
            <motion.div
              key="offline"
              {...entrance}
              className="pwa-offline"
              role="status"
            >
              <WifiOff size={15} />
              You’re offline. Reconnect to open or save learning resources.
            </motion.div>
          )}
          {offer && (
            <motion.aside
              key="install"
              {...entrance}
              className="pwa-install-nudge"
              aria-label={
                installed ? "Open the OpenLearn app" : "Install OpenLearn app"
              }
            >
              <span className="pwa-nudge-icon">
                <BrandMark size={29} />
              </span>
              <div>
                <strong>Your learning, a tap away.</strong>
                <p>
                  {installed
                    ? "OpenLearn is ready on your device."
                    : "Add OpenLearn to your apps."}
                </p>
              </div>
              <InstallAppButton className="pwa-nudge-install" />
              <button
                type="button"
                className="pwa-nudge-close"
                onClick={dismissNudge}
                aria-label="Dismiss install suggestion"
              >
                <X size={15} />
              </button>
            </motion.aside>
          )}
          {waiting && !updateDismissed && (
            <motion.div
              key="update"
              {...entrance}
              className="pwa-update"
              role="status"
            >
              <RefreshCw size={17} />
              <div>
                <strong>A fresh version is ready.</strong>
                <p>Save your work, then reload when you’re ready.</p>
              </div>
              <button
                onClick={() => {
                  reloading.current = true;
                  waiting.postMessage({ type: "SKIP_WAITING" });
                }}
              >
                Reload
              </button>
              <button
                aria-label="Dismiss update notification"
                onClick={() => setUpdateDismissed(true)}
              >
                <X size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </PwaContext.Provider>
    </MotionConfig>
  );
}
export function InstallAppButton({
  className = "btn btn-secondary",
  label = "Install app",
}) {
  const pwa = usePwa();
  if (!pwa || pwa.standalone) return null;
  if (pwa.installed)
    return (
      <a
        className={className}
        aria-label="Open app"
        href="/dashboard"
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLink size={16} />
        <span>Open app</span>
      </a>
    );
  if (pwa.checked && !pwa.canInstall && !pwa.installing) return null;
  const busy = !pwa.checked || pwa.installing;
  return (
    <button
      type="button"
      className={className}
      onClick={pwa.install}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={
        !pwa.checked ? "Checking app" : pwa.installing ? "Installing" : label
      }
    >
      {busy ? <LoadingSpinner size={16} /> : <Download size={16} />}
      <span>
        {!pwa.checked ? "Checking app" : pwa.installing ? "Installing" : label}
      </span>
      {busy && <LoadingDots />}
    </button>
  );
}
