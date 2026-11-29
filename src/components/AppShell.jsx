"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Bookmark,
  LayoutDashboard,
  MessageSquare,
  FolderKanban,
  Shapes,
  Users,
  Activity,
  LogOut,
  UserRound,
  ChevronDown,
  Search,
  Download,
  ShieldCheck,
  House,
  MailPlus,
  Coffee,
  BellRing,
} from "lucide-react";
import { PlatformProvider, usePlatform } from "./PlatformContext";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import { AskAiMark } from "./CyiperAvatar";
import CyiperPanel from "./CyiperPanel";
import { InstallAppButton, usePwa } from "./PwaProvider";
import MotionPage from "./MotionPage";
import UserAvatar from "./UserAvatar";
import ResourceSearch from "./ResourceSearch";
import SignOutDialog from "./SignOutDialog";
import ApiCacheProvider from "./ApiCacheProvider";
import ResourceCatalogProvider from "./ResourceCatalogProvider";
import DesktopNotificationPrompt from "./DesktopNotificationPrompt";
import { NotificationsProvider } from "./NotificationsProvider";
import { hasPermission } from "@backend/lib/permissions";
import { assistantFor } from "@shared/assistant-personas.mjs";
import CoffeeIcon from "./CoffeeIcon";
import { motion, useReducedMotion } from "framer-motion";

function Shell({ children }) {
  const { user, open, toggle } = usePlatform();
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const pwa = usePwa();
  const reduced = useReducedMotion();
  const [accountOpen, setAccountOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [listLocations, setListLocations] = useState({});
  const accountRef = useRef(null);
  const aiButton = useRef(null);
  const wasOpen = useRef(open);
  const staff = ["admin", "super_admin"].includes(user.role);
  const requestedAssistant = assistantFor(user);
  const assistant =
    requestedAssistant?.kind !== "administration" ||
    hasPermission(user, "resources")
      ? requestedAssistant
      : null;
  useEffect(() => {
    if (
      [
        "/dashboard/library",
        "/dashboard/saved",
        "/dashboard/admin/resources",
      ].includes(path)
    ) {
      const query = params.toString();
      const href = path + (query ? "?" + query : "");
      setListLocations((old) =>
        old[path] === href ? old : { ...old, [path]: href },
      );
    }
  }, [path, params]);
  useEffect(() => {
    if (!open && wasOpen.current) aiButton.current?.focus();
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    const keyboard = (event) => {
      if (assistant && event.altKey && event.key.toLowerCase() === "i") {
        event.preventDefault();
        toggle();
      }
      if (event.key === "Escape") setAccountOpen(false);
    };
    const outside = (event) => {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false);
    };
    document.addEventListener("keydown", keyboard);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keyboard);
      document.removeEventListener("pointerdown", outside);
    };
  }, [toggle, assistant]);
  useEffect(() => {
    setAccountOpen(false);
    document
      .querySelector(".workspace-main")
      ?.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);
  const links = [
    ["/dashboard", "Overview", LayoutDashboard],
    ...(!staff
      ? [
          ["/dashboard/library", "Resource library", BookOpen],
          ["/dashboard/saved", "Saved resources", Bookmark],
          ["/dashboard/support", "Support OpenLearn", CoffeeIcon],
        ]
      : []),
    ...(!staff || hasPermission(user, "feedback")
      ? [
          [
            "/dashboard/feedback",
            hasPermission(user, "feedback") ? "Feedback inbox" : "Feedback",
            MessageSquare,
          ],
        ]
      : []),
    ...(hasPermission(user, "resources")
      ? [["/dashboard/admin/resources", "Manage resources", FolderKanban]]
      : []),
    ...(hasPermission(user, "categories")
      ? [["/dashboard/admin/categories", "Categories", Shapes]]
      : []),
    ...(hasPermission(user, "invitations")
      ? [["/dashboard/admin/invitations", "Staff invitations", MailPlus]]
      : []),
    ...(staff ? [["/dashboard/admin/security", "Security", ShieldCheck]] : []),
    ...(user.role === "super_admin"
      ? [
          ["/dashboard/admin/users", "Accounts", Users],
          ["/dashboard/admin/activity", "Activity", Activity],
        ]
      : []),
  ];
  return (
    <div className={staff ? "app-shell admin-shell" : "app-shell"}>
      <header className="app-header">
        <div className="page-gutter flex items-center justify-between gap-3 py-3">
          <Link href="/dashboard" aria-label="OpenLearn dashboard">
            <Logo />
          </Link>
          <form
            className="header-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              router.push(
                `${staff ? "/dashboard/admin/resources" : "/dashboard/library"}?q=${encodeURIComponent(search)}`,
              );
            }}
          >
            <ResourceSearch value={search} onChange={setSearch} />
          </form>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="navbar-action navbar-home-action"
              aria-label="Return to homepage"
              title="Home"
            >
              <House size={17} />
              <span>Home</span>
            </Link>
            {assistant && (
              <button
                ref={aiButton}
                type="button"
                className="ask-ai-button navbar-action"
                onClick={() => toggle()}
                aria-label={
                  assistant.kind === "administration"
                    ? `Ask ${assistant.name}`
                    : "Ask AI"
                }
                aria-expanded={open}
                aria-pressed={open}
                aria-controls="cyiper-panel"
                aria-keyshortcuts="Alt+I"
                title={
                  assistant.kind === "administration"
                    ? `Ask ${assistant.name} (Alt + I)`
                    : "Ask AI (Alt + I)"
                }
              >
                <AskAiMark />
                <span>Ask {assistant.name}</span>
              </button>
            )}
            <InstallAppButton className="navbar-pwa-status" />
            <span className="mx-1 hidden h-5 w-px bg-edge sm:block" />
            <ThemeToggle />
            <div className="relative" ref={accountRef}>
              <button
                className="account-button"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => setAccountOpen(!accountOpen)}
                aria-label="Account menu"
              >
                <UserAvatar user={user} />
                <span className="account-trigger-name hidden text-left xl:block">
                  <span className="block truncate text-sm font-bold">
                    {user.name.split(" ")[0]}
                  </span>
                </span>
                <ChevronDown size={14} className="hidden text-muted sm:block" />
              </button>
              {accountOpen && (
                <div className="dropdown account-dropdown" role="menu">
                  <div className="account-dropdown-identity">
                    <UserAvatar user={user} size={39} />
                    <div>
                      <strong>{user.name}</strong>
                      <span className="account-dropdown-role">
                        {user.role === "super_admin"
                          ? "Super administrator"
                          : user.role === "admin"
                            ? "Administrator"
                            : "Student"}
                      </span>
                      <small>{user.email}</small>
                    </div>
                  </div>
                  <Link role="menuitem" href="/dashboard/profile">
                    <UserRound size={16} />
                    My profile
                  </Link>
                  <Link role="menuitem" href="/dashboard/profile#notifications">
                    <BellRing size={16} />
                    Desktop notifications
                  </Link>
                  <Link role="menuitem" href="/">
                    <BookOpen size={16} />
                    About OpenLearn
                  </Link>
                  {pwa?.canInstall && (
                    <button
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        pwa?.install();
                      }}
                    >
                      <Download size={16} />
                      Install OpenLearn
                    </button>
                  )}
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      setSignOutOpen(true);
                    }}
                  >
                    <LogOut size={16} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <nav
          className="page-gutter app-nav"
          aria-label="Learning platform navigation"
        >
          {links.map(([href, label, Icon]) => {
            const active = ["/", "/dashboard"].includes(href)
              ? path === href
              : path.startsWith(href);
            return (
              <Link
                key={href}
                href={listLocations[href] || href}
                prefetch={true}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : ""}
              >
                {active && (
                  <motion.span
                    className="nav-active-indicator"
                    layoutId="platform-active-nav"
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { type: "tween", duration: 0.18, ease: "easeOut" }
                    }
                    aria-hidden="true"
                  />
                )}
                <Icon size={16} strokeWidth={1.8} />
                {label}
              </Link>
            );
          })}
        </nav>
      </header>
      <div
        className={`page-gutter app-body ${assistant && open ? "assistant-open" : ""}`}
      >
        {assistant && open && (
          <CyiperPanel assistant={assistant} onClose={() => toggle(false)} />
        )}
        <main
          id="main-content"
          className="workspace-main scrollbar-thin"
          tabIndex={-1}
        >
          <MotionPage>
            {path === "/dashboard" && <DesktopNotificationPrompt />}
            {children}
          </MotionPage>
          <footer className="workspace-footer">
            <span>OpenLearn · A little learning, every day.</span>
            {(!staff || hasPermission(user, "feedback")) && (
              <Link href="/dashboard/feedback">
                {staff ? "Feedback inbox" : "Share feedback"}
              </Link>
            )}
          </footer>
        </main>
      </div>
      <SignOutDialog open={signOutOpen} onClose={() => setSignOutOpen(false)} />
    </div>
  );
}
export default function AppShell({ user, children }) {
  return (
    <PlatformProvider initialUser={user}>
      <ApiCacheProvider>
        <NotificationsProvider>
          <ResourceCatalogProvider>
            <Shell>{children}</Shell>
          </ResourceCatalogProvider>
        </NotificationsProvider>
      </ApiCacheProvider>
    </PlatformProvider>
  );
}
