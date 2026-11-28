"use client";
import { UNIVERSITY_RESOURCES } from "@shared/university-catalog.mjs";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  GraduationCap,
  Grid2X2,
  House,
  Layers,
  LayoutDashboard,
  List,
  Mic,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import Logo from "./Logo";
import { AskAiMark, CyiperAvatar } from "./CyiperAvatar";
import FileTypeIcon from "./FileTypeIcon";
import { resourceSuggestions } from "@shared/resource-search.mjs";

// Public metadata from the published university collection.
const SAMPLES = [0, 9, 5, 1, 8, 10, 3, 6, 7, 11, 2, 4].map(
  (index) => UNIVERSITY_RESOURCES[index],
);

function Highlight({ text, query }) {
  const index = text.toLowerCase().indexOf(query.trim().toLowerCase());
  if (index < 0 || !query.trim()) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.trim().length)}</mark>
      {text.slice(index + query.trim().length)}
    </>
  );
}

function PreviewResource({ resource }) {
  const href = `/dashboard/library/${resource.id}`;
  return (
    <article className="platform-demo-resource">
      <Link
        href={href}
        className={`platform-demo-resource-art subject-${resource.subject.color}`}
        tabIndex={-1}
        aria-hidden="true"
      >
        <span>
          <small>
            {resource.label === "Revision"
              ? "Revision collection"
              : "Learning resource"}
          </small>
          <strong>{resource.subject.name}</strong>
        </span>
        <span className="platform-demo-file-orbit">
          <FileTypeIcon file={resource} size={38} />
        </span>
      </Link>
      <div className="platform-demo-resource-copy">
        <span className="platform-demo-resource-meta">
          {resource.label}
          <span aria-hidden="true">·</span>
          {resource.grade}
        </span>
        <h4>
          <Link href={href}>{resource.title}</Link>
        </h4>
        <p>{resource.description}</p>
        <div className="platform-demo-resource-file">
          <FileTypeIcon file={resource} size={21} />
          <span>
            <strong title={resource.fileName}>{resource.fileName}</strong>
            <small>{resource.extension}</small>
          </span>
          <Link
            href={href}
            className="platform-demo-round-action"
            aria-label={`Open ${resource.title} to save it`}
            title="Open resource to save it"
          >
            <Bookmark size={15} />
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function PlatformPreview() {
  const reduced = useReducedMotion();
  const id = useId();
  const searchHost = useRef(null),
    input = useRef(null),
    composer = useRef(null);
  const [tab, setTab] = useState("library"),
    [view, setView] = useState("grid");
  const [query, setQuery] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    [active, setActive] = useState(-1);
  const [appliedQuery, setAppliedQuery] = useState(""),
    [subject, setSubject] = useState(""),
    [format, setFormat] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const suggestions = useMemo(
    () =>
      query.trim().length >= 2
        ? resourceSuggestions(SAMPLES, query)
            .filter((item) => item.kind === "Resource")
            .slice(0, 3)
        : [],
    [query],
  );
  const visibleSuggestions = searchOpen && suggestions.length > 0;
  const resources = useMemo(() => {
    const searched = appliedQuery
      ? new Set(
          resourceSuggestions(SAMPLES, appliedQuery)
            .filter((item) => item.kind === "Resource")
            .map((item) => item.id),
        )
      : null;
    return SAMPLES.filter(
      (item) =>
        (!searched || searched.has(item.id)) &&
        (!subject || item.subject.name === subject) &&
        (!format || item.extension === format),
    );
  }, [appliedQuery, subject, format]);
  useEffect(() => {
    const outside = (event) => {
      if (!searchHost.current?.contains(event.target)) setSearchOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  useEffect(() => {
    if (assistantOpen) composer.current?.focus({ preventScroll: true });
  }, [assistantOpen]);
  function search(event) {
    event?.preventDefault();
    setAppliedQuery(query.trim());
    setTab("library");
    setSearchOpen(false);
    setAssistantOpen(false);
    setActive(-1);
  }
  function choose(item) {
    setQuery(item.label);
    setAppliedQuery(item.label);
    setTab("library");
    setSearchOpen(false);
    setAssistantOpen(false);
    setActive(-1);
  }
  function changeTab(next) {
    setTab(next);
    setAssistantOpen(false);
  }
  function reset() {
    setQuery("");
    setAppliedQuery("");
    setSubject("");
    setFormat("");
    setSearchOpen(false);
  }
  return (
    <figure
      className={`platform-demo ${assistantOpen ? "platform-demo-assistant-open" : ""}`}
      aria-label="Interactive OpenLearn platform preview"
    >
      <div className="platform-demo-frame">
        <div className="platform-demo-toolbar">
          <Link
            className="platform-demo-brand"
            href="/dashboard"
            aria-label="Open OpenLearn"
          >
            <Logo size={28} />
          </Link>
          <form
            className="platform-demo-search"
            role="search"
            onSubmit={search}
            ref={searchHost}
          >
            <Search size={16} aria-hidden="true" />
            <input
              ref={input}
              aria-label="Search the platform preview"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={visibleSuggestions}
              aria-controls={`${id}-suggestions`}
              aria-activedescendant={
                visibleSuggestions && active >= 0
                  ? `${id}-suggestion-${active}`
                  : undefined
              }
              placeholder="Find your next learning resource…"
              value={query}
              maxLength={200}
              autoComplete="off"
              onFocus={() => setSearchOpen(true)}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchOpen(true);
                setActive(-1);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchOpen(false);
                  return;
                }
                if (!visibleSuggestions) return;
                if (["ArrowDown", "ArrowUp"].includes(event.key)) {
                  event.preventDefault();
                  setActive(
                    (index) =>
                      (index +
                        (event.key === "ArrowDown" ? 1 : -1) +
                        suggestions.length) %
                      suggestions.length,
                  );
                } else if (event.key === "Enter" && active >= 0) {
                  event.preventDefault();
                  choose(suggestions[active]);
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="platform-demo-search-clear"
                aria-label="Clear preview search"
                onClick={() => {
                  reset();
                  input.current?.focus();
                }}
              >
                <X size={14} />
              </button>
            )}
            <button
              type="submit"
              className="platform-demo-search-submit"
              aria-label="Search preview resources"
            >
              <Search size={15} />
            </button>
            <AnimatePresence>
              {visibleSuggestions && (
                <motion.div
                  className="platform-demo-suggestions"
                  id={`${id}-suggestions`}
                  role="listbox"
                  aria-label="Preview search suggestions"
                  initial={{ opacity: 0, y: reduced ? 0 : -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.14 }}
                >
                  <p>In the university collection</p>
                  {suggestions.map((item, index) => (
                    <button
                      type="button"
                      role="option"
                      id={`${id}-suggestion-${index}`}
                      aria-selected={active === index}
                      key={item.id}
                      onPointerMove={() => setActive(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(item)}
                    >
                      <FileTypeIcon file={item} size={25} />
                      <span>
                        <strong>
                          <Highlight text={item.label} query={query} />
                        </strong>
                        <small>{item.detail}</small>
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </form>
          <div className="platform-demo-toolbar-actions">
            <Link
              href="/"
              className="platform-demo-round-action platform-demo-home"
              aria-label="OpenLearn home"
            >
              <House size={16} />
            </Link>
            <button
              type="button"
              className="platform-demo-ask"
              onClick={() => setAssistantOpen((value) => !value)}
              aria-controls={`${id}-assistant`}
              aria-pressed={assistantOpen}
            >
              <AskAiMark />
              <span>Ask AI</span>
            </button>
            <span
              className="platform-demo-identity"
              title="Illustrative learner profile"
            >
              <span className="platform-demo-person">
                <GraduationCap size={18} />
              </span>
              <span>Your space</span>
              <ChevronDown size={12} aria-hidden="true" />
            </span>
          </div>
        </div>
        <nav
          className="platform-demo-navigation"
          aria-label="Platform preview navigation"
        >
          <div
            role="tablist"
            aria-label="Preview pages"
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
              event.preventDefault();
              const next = tab === "library" ? "overview" : "library";
              changeTab(next);
              event.currentTarget
                .querySelector(`[id="${id}-${next}-tab"]`)
                ?.focus();
            }}
          >
            {[
              ["overview", "Overview", LayoutDashboard],
              ["library", "Resource library", BookOpen],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`${id}-${key}-tab`}
                aria-selected={tab === key}
                aria-controls={`${id}-${key}-panel`}
                tabIndex={tab === key ? 0 : -1}
                onClick={() => changeTab(key)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
          <Link href="/dashboard/saved">
            <Bookmark size={15} />
            Saved resources
          </Link>
          <span className="platform-demo-preview-label">Platform preview</span>
        </nav>
        <div className="platform-demo-workspace">
          <aside
            className="platform-demo-assistant"
            id={`${id}-assistant`}
            aria-label="Cyiper sample conversation"
          >
            <div className="platform-demo-assistant-header">
              <CyiperAvatar small />
              <span>
                <strong>Cyiper</strong>
                <small>Your platform assistant</small>
              </span>
              <button
                type="button"
                className="platform-demo-round-action platform-demo-assistant-close"
                aria-label="Back to preview resources"
                onClick={() => setAssistantOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div className="platform-demo-conversation">
              <span className="platform-demo-example-label">
                A little help along the way
              </span>
              <div className="platform-demo-user-message">
                <span className="platform-demo-user-avatar" aria-hidden="true">
                  Y
                </span>
                <p>Where can I find resources about force and motion?</p>
              </div>
              <div className="platform-demo-response">
                <div className="platform-demo-response-byline">
                  <CyiperAvatar small />
                  <strong>Cyiper</strong>
                  <span>
                    <Check size={11} />
                    Found in the library
                  </span>
                </div>
                <p>
                  Here are a few university materials to get you started. Pick
                  the format that works for you.
                </p>
                <ul>
                  {SAMPLES.slice(0, 3).map((resource) => (
                    <li key={resource.id}>
                      <Link href={`/dashboard/library/${resource.id}`}>
                        <FileTypeIcon file={resource} size={18} />
                        <span>{resource.title}</span>
                        <small>{resource.extension}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="platform-demo-answer-note">
                  Want to look a little closer? Open a resource and ask your
                  next question.
                </p>
              </div>
            </div>
            <div className="platform-demo-assistant-bottom">
              <span>
                <BookOpen size={11} />
                Grounded in your learning resources
              </span>
              <Link
                ref={composer}
                href="/dashboard?assistant=open"
                className="platform-demo-composer"
              >
                <span>Ask Cyiper about a resource…</span>
                <span className="platform-demo-composer-tools">
                  <span>
                    <Mic size={15} />
                    <small>Cyiper</small>
                  </span>
                  <span className="platform-demo-send">
                    <ArrowUp size={16} />
                  </span>
                </span>
              </Link>
              <small>Illustrative conversation · open Cyiper to chat</small>
            </div>
          </aside>
          <section
            className="platform-demo-board"
            aria-label="Sample learning workspace"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                role="tabpanel"
                id={`${id}-${tab}-panel`}
                aria-labelledby={`${id}-${tab}-tab`}
                initial={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : 7 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : -4 }}
                transition={{ duration: reduced ? 0 : 0.18 }}
              >
                <header className="platform-demo-page-heading">
                  <div>
                    <span>Your learning space</span>
                    <h3>
                      {tab === "overview"
                        ? "Make room for your next idea."
                        : "A good place to get curious."}
                    </h3>
                    <p>
                      {tab === "overview"
                        ? "A few useful things, all within reach."
                        : "Notes, revision and a little more understanding."}
                    </p>
                  </div>
                  <span className="platform-demo-grade">
                    <GraduationCap size={13} />
                    University
                  </span>
                </header>
                {tab === "overview" ? (
                  <>
                    <div
                      className="platform-demo-stats"
                      aria-label="University collection at a glance"
                    >
                      {[
                        [SAMPLES.length, "Learning resources", BookOpen],
                        [2, "Subjects to explore", Layers],
                        [5, "File formats", Bookmark],
                      ].map(([value, label, Icon]) => (
                        <div key={label}>
                          <span>
                            <small>{label}</small>
                            <strong>{value}</strong>
                          </span>
                          <span className="platform-demo-stat-icon">
                            <Icon size={17} />
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="platform-demo-help">
                      <CyiperAvatar small />
                      <div>
                        <strong>A little help, right where you are.</strong>
                        <p>Find a resource. Follow a question. Keep going.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAssistantOpen(true)}
                      >
                        <Sparkles size={15} />
                        <span>Ask Cyiper</span>
                      </button>
                    </div>
                    <div className="platform-demo-section-title">
                      <h4>Something worth exploring</h4>
                      <button
                        type="button"
                        onClick={() => changeTab("library")}
                      >
                        Browse resources
                      </button>
                    </div>
                    <div className="platform-demo-recent">
                      {[SAMPLES[4], SAMPLES[0], SAMPLES[3]].map((resource) => (
                        <Link
                          href={`/dashboard/library/${resource.id}`}
                          key={resource.id}
                        >
                          <span className="platform-demo-recent-icon">
                            <FileTypeIcon file={resource} size={25} />
                          </span>
                          <span>
                            <strong>{resource.title}</strong>
                            <small>
                              {resource.subject.name} · {resource.extension}
                            </small>
                          </span>
                        </Link>
                      ))}
                    </div>
                    <div className="platform-demo-section-title">
                      <h4>Find your subject</h4>
                    </div>
                    <div className="platform-demo-subjects">
                      {["Mathematics", "Statistics", "Engineering"].map(
                        (name) => (
                          <button
                            type="button"
                            key={name}
                            onClick={() => {
                              setSubject(name);
                              setTab("library");
                            }}
                          >
                            <BookOpen size={17} />
                            <span>{name}</span>
                            <small>
                              {
                                SAMPLES.filter(
                                  (item) => item.subject.name === name,
                                ).length
                              }{" "}
                              resources
                            </small>
                          </button>
                        ),
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="platform-demo-filters">
                      <label>
                        <span>Subject</span>
                        <span>
                          <select
                            value={subject}
                            onChange={(event) => setSubject(event.target.value)}
                            aria-label="Preview subject"
                          >
                            <option value="">All subjects</option>
                            <option>Engineering</option>
                            <option>Statistics</option>
                            <option>Mathematics</option>
                          </select>
                          <ChevronDown size={13} />
                        </span>
                      </label>
                      <label>
                        <span>File format</span>
                        <span>
                          <select
                            value={format}
                            onChange={(event) => setFormat(event.target.value)}
                            aria-label="Preview file format"
                          >
                            <option value="">All formats</option>
                            {["DOCX", "PDF", "PPTX", "XLSX"].map(
                              (extension) => (
                                <option key={extension}>{extension}</option>
                              ),
                            )}
                          </select>
                          <ChevronDown size={13} />
                        </span>
                      </label>
                      <Link
                        href="/dashboard/library"
                        className="platform-demo-filter-link"
                      >
                        <SlidersHorizontal size={15} />
                        <span>More filters</span>
                      </Link>
                    </div>
                    <div className="platform-demo-results-bar">
                      <span role="status">
                        {appliedQuery
                          ? `Results for “${appliedQuery}”`
                          : `${resources.length} university resources`}
                      </span>
                      <div role="group" aria-label="Preview resource display">
                        <button
                          type="button"
                          aria-label="Preview grid view"
                          aria-pressed={view === "grid"}
                          onClick={() => setView("grid")}
                        >
                          <Grid2X2 size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label="Preview list view"
                          aria-pressed={view === "list"}
                          onClick={() => setView("list")}
                        >
                          <List size={16} />
                        </button>
                      </div>
                    </div>
                    {resources.length ? (
                      <div
                        className={`platform-demo-resources platform-demo-resources-${view}`}
                      >
                        {resources.slice(0, 3).map((resource) => (
                          <PreviewResource
                            resource={resource}
                            key={resource.id}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="platform-demo-empty">
                        <Search size={24} />
                        <strong>A little room for a different search.</strong>
                        <p>
                          Try statistics, mathematics, slides or a file format.
                        </p>
                        <button type="button" onClick={reset}>
                          Clear preview filters
                        </button>
                      </div>
                    )}
                    <div className="platform-demo-library-footer">
                      <span>
                        {resources.length > 3
                          ? `Showing 3 of ${resources.length} resources`
                          : "A few ideas from the university collection"}
                      </span>
                      <Link href="/dashboard/library">
                        Explore the full library
                      </Link>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </section>
        </div>
      </div>
      <figcaption>
        <span>
          <span className="platform-demo-caption-icon">
            <BookOpen size={14} />
          </span>
          A little structure. A lot to discover.
        </span>
        <span>Interactive preview · original university materials</span>
      </figcaption>
    </figure>
  );
}
