"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Info, TriangleAlert, X } from "lucide-react";

const ToastContext = createContext(null);
const TONES = {
  success: {
    Icon: Check,
    fallback: "Action completed successfully",
    role: "status",
  },
  error: { Icon: X, fallback: "Something went wrong", role: "alert" },
  warning: {
    Icon: TriangleAlert,
    fallback: "This needs attention",
    role: "alert",
  },
  info: { Icon: Info, fallback: "A new update", role: "status" },
};
function summary(title, fallback) {
  const words = title.match(/\S+/g) || [];
  if (!words.length) return fallback;
  if (words.length < 3) return `${fallback} (${words.join(" ")})`;
  return words.length > 5 ? `${words.slice(0, 5).join(" ")}…` : words.join(" ");
}
export function ToastProvider({ children }) {
  const [messages, setMessages] = useState([]);
  const [mounted, setMounted] = useState(false);
  const timers = useRef(new Map());
  const activeMessages = useRef(new Map());
  const reduced = useReducedMotion();
  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    activeMessages.current.delete(id);
    setMessages((current) => current.filter((message) => message.id !== id));
  }, []);
  const show = useCallback(
    ({ title, description, kind = "info", duration }) => {
      const key = JSON.stringify([kind, String(title || ""), description]);
      const existing = [...activeMessages.current.values()].find(
        (item) => item.key === key,
      );
      const id =
        existing?.id ||
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const message = {
        id,
        key,
        title: String(title || ""),
        description,
        kind: TONES[kind] ? kind : "info",
        expiresAt: Date.now() + (duration ?? (kind === "error" ? 6000 : 4200)),
      };
      clearTimeout(timers.current.get(id));
      activeMessages.current.delete(id);
      activeMessages.current.set(id, message);
      while (activeMessages.current.size > 3) {
        const oldest = activeMessages.current.keys().next().value;
        clearTimeout(timers.current.get(oldest));
        timers.current.delete(oldest);
        activeMessages.current.delete(oldest);
      }
      setMessages([...activeMessages.current.values()]);
      timers.current.set(
        id,
        setTimeout(
          () => dismiss(id),
          duration ?? (kind === "error" ? 6000 : 4200),
        ),
      );
      return id;
    },
    [dismiss],
  );
  useEffect(() => {
    setMounted(true);
    for (const message of activeMessages.current.values()) {
      if (!timers.current.has(message.id)) {
        timers.current.set(
          message.id,
          setTimeout(
            () => dismiss(message.id),
            Math.max(0, message.expiresAt - Date.now()),
          ),
        );
      }
    }
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current.clear();
    };
  }, [dismiss]);
  const api = useMemo(() => {
    const notify = (title, error = false) =>
      show({ title, kind: error ? "error" : "success" });
    return Object.assign(notify, {
      show,
      dismiss,
      success: (title, description) =>
        show({ title, description, kind: "success" }),
      error: (title, description) =>
        show({ title, description, kind: "error" }),
      warning: (title, description) =>
        show({ title, description, kind: "warning" }),
      info: (title, description) => show({ title, description, kind: "info" }),
    });
  }, [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted &&
        createPortal(
          <div
            className="notification-viewport"
            aria-label="Notifications"
            aria-live="polite"
            aria-relevant="additions"
          >
            <AnimatePresence initial={false}>
              {messages.map((message) => {
                const tone = TONES[message.kind];
                const Icon = tone.Icon;
                const detail = [
                  message.title || tone.fallback,
                  message.description,
                ]
                  .filter(Boolean)
                  .join("\n");
                return (
                  <motion.div
                    key={message.id}
                    layout
                    initial={
                      reduced
                        ? { opacity: 1 }
                        : { opacity: 0, y: -12, scale: 0.97 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={
                      reduced
                        ? { opacity: 0 }
                        : { opacity: 0, y: -6, scale: 0.97 }
                    }
                    transition={{
                      duration: reduced ? 0 : 0.18,
                      ease: [0.2, 0.65, 0.3, 1],
                    }}
                    className="multiplayer-toast"
                    data-toast-kind={message.kind}
                    role={tone.role}
                    aria-atomic="true"
                  >
                    <span
                      className={`notification-icon notification-${message.kind}`}
                      aria-hidden="true"
                    >
                      <Icon size={12} strokeWidth={2.5} />
                    </span>
                    <span
                      className="notification-title"
                      title={detail}
                      aria-hidden="true"
                    >
                      {message.kind === "error" || message.kind === "warning"
                        ? message.title || tone.fallback
                        : summary(message.title, tone.fallback)}
                    </span>
                    <span className="sr-only">{detail}</span>
                    <button
                      type="button"
                      onClick={() => dismiss(message.id)}
                      aria-label="Dismiss notification"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast requires ToastProvider.");
  return toast;
}
