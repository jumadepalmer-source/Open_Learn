"use client";
import { UNIVERSITY_RESOURCES } from "@shared/university-catalog.mjs";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  GraduationCap,
  LibraryBig,
  Search,
  ShieldCheck,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import { CyiperAvatar } from "./CyiperAvatar";
import BrandMark from "./BrandMark";
import FileTypeIcon from "./FileTypeIcon";

const resources = [
  UNIVERSITY_RESOURCES[1],
  UNIVERSITY_RESOURCES[9],
  UNIVERSITY_RESOURCES[5],
].map((resource) => ({
  ...resource,
  subject: resource.subject.name,
  color: resource.subject.color,
  tag: resource.label,
}));
export default function LandingHero() {
  const reduced = useReducedMotion();
  const item = {
    hidden: { opacity: 0.4, y: reduced ? 0 : 12 },
    visible: { opacity: 1, y: 0 },
  };
  return (
    <section className="hero-v2" aria-labelledby="hero-title">
      <div className="hero-surface">
        <motion.div
          className="hero-copy"
          initial="hidden"
          animate="visible"
          transition={{ staggerChildren: reduced ? 0 : 0.07 }}
        >
          <motion.span variants={item} className="hero-kicker">
            <span className="hero-kicker-icon">
              <GraduationCap size={15} />
            </span>
            Your learning, a little more organized
          </motion.span>
          <motion.h1 variants={item} id="hero-title">
            A clearer space
            <br />
            for your <span>next idea.</span>
          </motion.h1>
          <motion.p variants={item}>
            The notes you need. The resources worth keeping. Bring your learning
            together in one calm, organized place.
          </motion.p>
          <motion.div variants={item} className="hero-actions">
            <Link href="/dashboard" className="btn btn-primary">
              Open learning platform
              <ArrowRight size={16} />
            </Link>
            <a href="#platform-preview" className="hero-preview-link">
              Take a look around
              <ChevronRight size={16} />
            </a>
          </motion.div>
          <motion.div variants={item} className="hero-benefit-list">
            <span>
              <Check size={14} />
              Resources that make sense
            </span>
            <span>
              <Check size={14} />A collection that’s yours
            </span>
            <span>
              <Check size={14} />A hand from Cyiper
            </span>
          </motion.div>
          <motion.div variants={item} className="hero-sign-in-note">
            <ShieldCheck size={15} />
            <span>A simple start with your Google account.</span>
          </motion.div>
        </motion.div>
        <motion.div
          className="hero-product-wrap"
          initial={reduced ? false : { opacity: 0.4, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0 : 0.6,
            delay: reduced ? 0 : 0.12,
            ease: [0.2, 0.65, 0.3, 1],
          }}
        >
          <div
            className="hero-product-window"
            aria-label="Preview of the OpenLearn resource library"
          >
            <div className="hero-product-top">
              <span>
                <span className="hero-preview-logo">
                  <BrandMark size={29} />
                </span>
                OpenLearn<span className="hero-product-dot">.</span>
              </span>
              <span className="hero-product-preview-label">
                Library preview
              </span>
              <span className="hero-product-monogram">
                <BrandMark size={24} />
              </span>
            </div>
            <div className="hero-product-nav">
              <Link
                href="/dashboard/library"
                className="hero-preview-tab-active"
              >
                <LibraryBig size={14} />
                Resource library
              </Link>
              <Link href="/dashboard/saved">
                <Bookmark size={14} />
                Saved for later
              </Link>
            </div>
            <div className="hero-product-body">
              <div className="hero-product-heading">
                <div>
                  <p>YOUR LEARNING SPACE</p>
                  <h2>A good place to begin.</h2>
                </div>
                <span className="hero-sample-label">
                  <span />
                  University collection
                </span>
              </div>
              <Link
                href="/dashboard/library"
                className="hero-product-search"
                aria-label="Open the learning resource search"
              >
                <Search size={16} />
                <span>Find your next learning resource…</span>
                <ArrowRight size={14} />
              </Link>
              <div className="hero-resource-list">
                {resources.map((resource, index) => (
                  <Link
                    key={resource.subject}
                    href={`/dashboard/library?q=${encodeURIComponent(resource.subject)}`}
                    className={`hero-resource-row ${index === 0 ? "hero-resource-selected" : ""}`}
                  >
                    <span
                      className={`hero-resource-icon subject-${resource.color}`}
                    >
                      <FileTypeIcon file={resource} size={30} />
                    </span>
                    <div>
                      <span className="hero-resource-subject">
                        {resource.subject}
                        <span>{resource.tag}</span>
                      </span>
                      <strong>{resource.title}</strong>
                    </div>
                    <ArrowUpRight
                      size={16}
                      className="hero-resource-bookmark"
                    />
                  </Link>
                ))}
              </div>
              <Link
                href="/dashboard?assistant=open"
                className="hero-assistant-note"
              >
                <CyiperAvatar small />
                <div>
                  <strong>A little help from Cyiper.</strong>
                  <span>Find a resource. Find your way.</span>
                </div>
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
          <div className="hero-product-footnote">
            <span className="hero-footnote-icon">
              <Bookmark size={15} />
            </span>
            <p>
              <small className="hero-footnote-eyebrow">
                Your saved collection
              </small>
              Keep the useful things.
              <span>Come back whenever you’re ready.</span>
            </p>
            <span className="hero-footnote-check">
              <Check size={12} />
            </span>
          </div>
        </motion.div>
      </div>
      <div className="hero-bottom-note">
        <span>Come curious. Leave a little clearer.</span>
        <span>
          <BookOpen size={13} />
          Notes, revision, and room for your next question.
        </span>
      </div>
    </section>
  );
}
