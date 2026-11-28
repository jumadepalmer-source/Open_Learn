"use client";
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import LoadingSpinner from "./LoadingSpinner";
import LoadingDots from "./LoadingDots";
import { createPortal } from "react-dom";
import {
  RefreshCw,
  X,
  Inbox,
  FileText,
  Video,
  Image as ImageIcon,
  ClipboardList,
  BookOpen,
  FileQuestion,
} from "lucide-react";

export function Button({
  children,
  busy,
  variant = "primary",
  className = "",
  ...props
}) {
  const ref = useRef(null);
  const idleWidth = useRef(0);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const reduced = useReducedMotion();
  useEffect(() => {
    const measure = () => {
      if (!busyRef.current && ref.current)
        idleWidth.current = ref.current.getBoundingClientRect().width;
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.button
      ref={ref}
      whileTap={reduced || busy ? undefined : { opacity: 0.88 }}
      transition={{ duration: reduced ? 0 : 0.12 }}
      className={`btn btn-${variant} ${className}`}
      {...props}
      style={{
        ...props.style,
        ...(busy && idleWidth.current ? { minWidth: idleWidth.current } : {}),
      }}
      disabled={busy || props.disabled}
      aria-busy={busy || undefined}
    >
      {busy && <LoadingSpinner size={16} />}
      {busy && typeof children === "string"
        ? children.replace(/(?:\.{3}|…)\s*$/u, "")
        : children}
      {busy && <LoadingDots />}
    </motion.button>
  );
}
export function Field({
  label,
  children,
  hint,
  required = false,
  className = "",
}) {
  return (
    <label className={`field ${className}`}>
      <span>
        {label}
        {required && (
          <span className="text-brand" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function LoadError({ onRetry, title = "This section couldn’t load." }) {
  return (
    <div className="panel">
      <EmptyState
        icon={RefreshCw}
        title={title}
        action={
          onRetry && (
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          )
        }
      >
        Try loading this section again when your connection is ready.
      </EmptyState>
    </div>
  );
}
export function PageLoader() {
  return (
    <div className="space-y-5 py-5" role="status">
      <span className="sr-only">Loading learning resources</span>
      <div className="skeleton h-9 w-64" />
      <div className="skeleton h-5 w-80 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="skeleton h-36" />
        ))}
      </div>
      <div className="skeleton h-64 w-full" />
    </div>
  );
}
export function EmptyState({ title, children, action, icon: Icon = Inbox }) {
  return (
    <div className="empty-state">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-subtle text-muted">
        <Icon size={23} strokeWidth={1.6} />
      </span>
      <h3 className="text-lg">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function StatusBadge({ status }) {
  return (
    <span className={`status-badge status-${status}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}
const ICONS = {
  notes: BookOpen,
  revision: FileQuestion,
  assignment: ClipboardList,
  video: Video,
  image: ImageIcon,
  document: FileText,
};
export function ResourceIcon({ type, size = 22, className = "" }) {
  const Icon = ICONS[type] || FileText;
  return (
    <Icon
      size={size}
      strokeWidth={1.6}
      className={className}
      aria-hidden="true"
    />
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
  busy = false,
  className = "",
}) {
  const ref = useRef(null);
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  const reduced = useReducedMotion();
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => setMounted(true), []);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector("input,button,textarea,select")?.focus();
    const keyboard = (event) => {
      if (event.key === "Escape" && !busyRef.current) {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== "Tab") return;
      const items = [
        ...(ref.current?.querySelectorAll(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
        ) || []),
      ];
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("keydown", keyboard);
      document.body.style.overflow = oldOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open]);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) onClose();
          }}
        >
          <motion.section
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: reduced ? 0 : 0.2,
              ease: [0.2, 0.65, 0.3, 1],
            }}
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`modal-card ${wide ? "max-w-2xl" : "max-w-md"} ${className}`}
          >
            <header className="mb-5 flex items-center justify-between gap-4">
              <h2 id={titleId} className="text-xl">
                {title}
              </h2>
              <button
                className="icon-button"
                aria-label="Close dialog"
                onClick={onClose}
                disabled={busy}
              >
                <X size={20} />
              </button>
            </header>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
export { ToastProvider, useToast } from "./ToastProvider";
export const formatDate = (date) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
export const formatBytes = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
