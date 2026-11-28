"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Menu, X } from "lucide-react";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import { InstallAppButton } from "./PwaProvider";

export default function PublicNav() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const toggle = useRef(null);
  const reduced = useReducedMotion();
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const key = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    const click = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", click);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", click);
    };
  }, []);
  const links = [
    ["/#resources", "Resources"],
    ["/#cyiper", "Meet Cyiper"],
    ["/#how-it-works", "How it works"],
    ["/about", "About us"],
    ["/contact", "Contact us"],
  ];
  return (
    <header ref={ref} className="public-header">
      <nav className="public-nav" aria-label="Public navigation">
        <Link href="/" aria-label="OpenLearn home">
          <Logo />
        </Link>
        <div className="public-nav-links">
          {links.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className="public-sign-in">
            Sign in
          </Link>
          <Link href="/dashboard" className="btn btn-primary public-access">
            Access platform
          </Link>
          <button
            ref={toggle}
            className="icon-button public-menu-toggle"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="public-mobile-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="public-mobile-nav"
            className="public-mobile-nav"
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}
          >
            <div>
              {links.map(([href, label]) => (
                <Link key={href} href={href} onClick={() => setOpen(false)}>
                  {label}
                </Link>
              ))}
              <Link href="/dashboard" onClick={() => setOpen(false)}>
                Access E-Learning Platform
              </Link>
              <InstallAppButton className="public-install-button" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
