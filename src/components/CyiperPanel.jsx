"use client";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsLeft,
  CircleAlert,
  Copy,
  GraduationCap,
  Layers,
  LoaderCircle,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  PanelTop,
} from "lucide-react";
import { usePlatform } from "./PlatformContext";
import { AtlasAvatar, CyiperAvatar } from "./CyiperAvatar";
import { Modal, Button, useToast } from "./ui";
import RichText from "./RichText";
import UserAvatar from "./UserAvatar";
import VoiceDictation from "./VoiceDictation";
import FileTypeIcon from "./FileTypeIcon";
import { fileTypeInfo } from "@shared/file-types.mjs";
import { resourceLinkKey, unlinkedSources } from "@shared/assistant-links.mjs";
function AssistantAvatar({ assistant, small = false }) {
  return assistant.kind === "administration" ? (
    <AtlasAvatar small={small} />
  ) : (
    <CyiperAvatar small={small} />
  );
}

function UserMessage({ message, user, onEdit }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  return (
    <article className="cyiper-user-message cyiper-message-enter">
      <div className="cyiper-user-identity">
        <span>{user.name.split(" ")[0]}</span>
        <UserAvatar user={user} size={25} />
      </div>
      <p>{message.content}</p>
      <div className="cyiper-user-actions">
        <button
          className="icon-button"
          type="button"
          aria-label={copied ? "Message copied" : "Copy message"}
          title="Copy message"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message.content);
              setCopied(true);
              toast.success("Your message has been copied.");
              setTimeout(() => setCopied(false), 1400);
            } catch {
              toast.error("Your message could not be copied.");
            }
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
        <button
          className="icon-button"
          type="button"
          aria-label="Edit and resend message"
          title="Edit and resend"
          onClick={() => onEdit(message.content)}
        >
          <Pencil size={14} />
        </button>
      </div>
    </article>
  );
}

function Activity({ message }) {
  const activities = (message.activities || []).filter(
    (item) => item.stage !== "response",
  );
  if (!message.pending && !activities.length) return null;
  return (
    <details className="cyiper-activity">
      <summary>
        <Sparkles size={14} />
        <span
          className={
            message.pending && !message.content ? "cyiper-thinking-text" : ""
          }
        >
          {message.pending && !message.content
            ? "Thinking…"
            : message.pending
              ? "Responding…"
              : message.error
                ? "Response incomplete"
                : message.notice
                  ? "Response stopped"
                  : "Execution complete"}
        </span>
        {message.metrics?.totalMs > 0 && (
          <small>{(message.metrics.totalMs / 1000).toFixed(1)}s</small>
        )}
        <ChevronDown size={12} />
      </summary>
      {activities.length > 0 && (
        <ul>
          {activities.map((item) => (
            <li key={item.stage}>
              {item.state === "running" ? (
                <LoaderCircle size={13} className="animate-spin" />
              ) : item.state === "complete" ? (
                <CheckCircle2 size={13} className="text-accent" />
              ) : (
                <CircleAlert size={13} />
              )}
              <span>{item.label || "Preparing your response"}</span>
              {Number.isFinite(item.durationMs) && (
                <small>
                  {item.durationMs < 1000
                    ? `${Math.round(item.durationMs)} ms`
                    : `${(item.durationMs / 1000).toFixed(1)} s`}
                </small>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function Answer({ message, retry, assistant }) {
  const toast = useToast();
  const { toggle } = usePlatform();
  const navigate = useCallback(() => {
    if (window.innerWidth < 1024) toggle(false);
  }, [toggle]);
  const [copied, setCopied] = useState(false);
  const linkSources = useMemo(
    () => [...(message.resourceCatalog || []), ...(message.sources || [])],
    [message.resourceCatalog, message.sources],
  );
  const origin =
    typeof window === "undefined" ? undefined : window.location.origin;
  const extraSources = unlinkedSources(
    message.content,
    message.sources,
    origin,
  );
  const actions = (message.actions || []).filter(
    (action) => !resourceLinkKey(action.href, origin),
  );
  return (
    <article
      className={`cyiper-message-enter ${assistant.kind === "administration" ? "atlas-answer" : ""}`}
      aria-busy={Boolean(message.pending)}
      data-response-id={message.serverId || message.id}
      tabIndex={-1}
    >
      <div className="cyiper-message-identity">
        <AssistantAvatar assistant={assistant} small />
        <span>{assistant.name}</span>
      </div>
      <Activity message={message} />
      {message.content && (
        <div className="cyiper-answer-body">
          <RichText
            text={message.displayContent ?? message.content}
            sources={linkSources}
            onNavigate={navigate}
          />
        </div>
      )}
      {(message.content || message.metrics) && (
        <div className="cyiper-output-status">
          {message.pending ? (
            <span className="cyiper-stream-status">
              <span className="typing-caret" aria-hidden="true" /> Writing
              response
            </span>
          ) : (
            <>
              {message.metrics?.totalMs > 0 && (
                <span title="Measured backend execution time">
                  {(message.metrics.totalMs / 1000).toFixed(1)} s
                </span>
              )}
              {message.metrics?.outputTokens > 0 && (
                <span>
                  {message.metrics.outputTokens.toLocaleString()} output tokens
                </span>
              )}
              {message.metrics?.tokensPerSecond > 0 && (
                <span title="Provider output tokens divided by measured generation time">
                  {message.metrics.tokensPerSecond.toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                  })}{" "}
                  tokens/s
                </span>
              )}
            </>
          )}
        </div>
      )}
      {!message.pending && extraSources.length > 0 && (
        <div className="cyiper-sources" aria-label="Learning resources used">
          {extraSources.map((source) => (
            <Link
              key={source.id}
              href={source.href}
              onClick={navigate}
              title={source.fileName || source.title}
            >
              <FileTypeIcon file={source} size={18} />
              <span className="cyiper-source-label">{source.title}</span>
              {fileTypeInfo(source).extension && (
                <small>{fileTypeInfo(source).extension}</small>
              )}
            </Link>
          ))}
        </div>
      )}
      {!message.pending && actions.length > 0 && (
        <nav
          className="cyiper-navigation cyiper-navigation-compact"
          aria-label="Suggested platform navigation"
        >
          {actions.map((action) => (
            <Link key={action.href} href={action.href} onClick={navigate}>
              <PanelTop size={14} />
              <span>{action.label}</span>
            </Link>
          ))}
        </nav>
      )}
      {message.notice && (
        <p className="cyiper-notice" role="status">
          {message.notice}
        </p>
      )}
      {message.error && (
        <p className="cyiper-notice">
          This response didn’t finish. You can try again.
        </p>
      )}
      {!message.pending && (
        <div className="cyiper-response-actions">
          {message.content && (
            <button
              className="icon-button"
              title={copied ? "Copied" : "Copy answer"}
              aria-label={copied ? "Answer copied" : "Copy answer"}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message.content);
                  setCopied(true);
                  toast.success("Answer copied to clipboard.");
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  toast("Could not copy the answer.", true);
                }
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          )}
          {message.prompt && (
            <button
              onClick={() => retry(message.prompt)}
              className={message.retry ? "cyiper-retry" : "icon-button"}
              title="Retry response"
              aria-label="Retry response"
            >
              <RotateCcw size={14} />
              {message.retry && "Try again"}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export default function CyiperPanel({ assistant, onClose }) {
  const reduced = useReducedMotion();
  const {
    user,
    messages,
    conversations,
    conversationId,
    responseTarget,
    busy,
    draft,
    setDraft,
    send,
    stop,
    newChat,
    selectChat,
    deleteChat,
    clearChats,
  } = usePlatform();
  const [menu, setMenu] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [viewport, setViewport] = useState(null);
  const [focused, setFocused] = useState(false);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const panel = useRef(null);
  const textarea = useRef(null);
  const scroll = useRef(null);
  const nearBottom = useRef(true);
  const revealedResponse = useRef(null);
  const toast = useToast();
  const pathname = usePathname();
  const title =
    conversations.find((item) => item.id === conversationId)?.title ||
    messages.find((item) => item.role === "user")?.content.slice(0, 55) ||
    "New chat";
  const context = /\/library\/[^/]+$/.test(pathname)
    ? "Current learning resource"
    : assistant.kind === "administration"
      ? "Resource management"
      : "Your learning platform";
  const suggestions = assistant.prompts;
  const placeholders =
    assistant.kind === "administration"
      ? ["Ask Atlas to review your resources", ...suggestions.slice(0, 2)]
      : [
          "What can I help you with today?",
          "Help me find a learning resource",
          "Show me around OpenLearn",
        ];
  useEffect(() => {
    const media = window.matchMedia("(max-width:1023px)");
    const update = () => {
      setMobile(media.matches);
      const view = window.visualViewport;
      setViewport({
        top: view?.offsetTop || 0,
        left: view?.offsetLeft || 0,
        width: view?.width || window.innerWidth,
        height: view?.height || window.innerHeight,
      });
    };
    update();
    media.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    setVoiceAvailable(
      Boolean(
        navigator.mediaDevices?.getUserMedia &&
        window.MediaRecorder &&
        window.isSecureContext,
      ),
    );
    if (media.matches)
      panel.current
        ?.querySelector('[aria-label="Close chat"]')
        ?.focus({ preventScroll: true });
    else textarea.current?.focus({ preventScroll: true });
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
    };
  }, []);
  useEffect(() => {
    if (!mobile) return;
    const main = document.querySelector(".workspace-main");
    const header = document.querySelector(".app-header");
    if (main) main.inert = true;
    if (header) header.inert = true;
    return () => {
      if (main) main.inert = false;
      if (header) header.inert = false;
    };
  }, [mobile]);
  useEffect(() => {
    const keyboard = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (confirmation) return;
        if (menu) setMenu(null);
        else onClose();
      }
      if (event.key === "Tab" && mobile && !confirmation) {
        const items = [
          ...panel.current.querySelectorAll(
            "button:not([disabled]),textarea,a[href]",
          ),
        ].filter((item) => item.offsetParent !== null);
        if (event.shiftKey && document.activeElement === items[0]) {
          event.preventDefault();
          items.at(-1)?.focus();
        } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
          event.preventDefault();
          items[0]?.focus();
        }
      }
    };
    const outside = (event) => {
      if (!event.target.closest(".cyiper-menu-host")) setMenu(null);
    };
    document.addEventListener("keydown", keyboard);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keyboard);
      document.removeEventListener("pointerdown", outside);
    };
  }, [menu, mobile, confirmation, onClose]);
  useEffect(() => {
    if (nearBottom.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages]);
  useEffect(() => {
    if (!responseTarget || revealedResponse.current === responseTarget) return;
    const target = [
      ...(panel.current?.querySelectorAll("[data-response-id]") || []),
    ].find(
      (element) => element.dataset.responseId === responseTarget.messageId,
    );
    if (!target) return;
    revealedResponse.current = responseTarget;
    nearBottom.current = false;
    setAtBottom(false);
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: reduced ? "instant" : "smooth",
      block: "start",
    });
  }, [responseTarget, messages, reduced]);
  useEffect(() => {
    if (textarea.current) {
      textarea.current.style.height = "0px";
      textarea.current.style.height = `${Math.min(160, Math.max(56, textarea.current.scrollHeight))}px`;
    }
  }, [draft]);
  useEffect(() => {
    if (draft || focused || reduced) return;
    const timer = setInterval(
      () => setPlaceholderIndex((index) => (index + 1) % 3),
      5000,
    );
    return () => clearInterval(timer);
  }, [draft, focused, reduced]);
  useEffect(() => {
    if (menu)
      panel.current?.querySelector(`[data-menu="${menu}"] button`)?.focus();
  }, [menu]);
  const choose = (prompt) => {
    setDraft(prompt);
    setMenu(null);
    textarea.current?.focus();
  };
  const submit = (event) => {
    event?.preventDefault();
    if (!draft.trim() || busy) return;
    nearBottom.current = true;
    setAtBottom(true);
    send(draft);
    setMenu(null);
  };
  const menuKeys = (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [
      ...event.currentTarget.querySelectorAll("button:not([disabled])"),
    ];
    const index = buttons.indexOf(document.activeElement);
    buttons[
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (index + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) %
            buttons.length
    ]?.focus();
  };
  return (
    <motion.aside
      initial={reduced ? false : { opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduced ? 0 : 0.2 }}
      id="cyiper-panel"
      ref={panel}
      role="dialog"
      aria-modal={mobile || undefined}
      aria-label={`${assistant.name} chat`}
      className="cyiper-panel"
      style={
        mobile && viewport
          ? {
              top: viewport.top,
              left: viewport.left,
              width: viewport.width,
              height: viewport.height,
              bottom: "auto",
              right: "auto",
            }
          : undefined
      }
    >
      <header className="cyiper-header">
        <div className="cyiper-menu-host">
          <button
            className="cyiper-chat-title"
            aria-label="Chat menu"
            aria-haspopup="menu"
            aria-expanded={menu === "chats"}
            onClick={() => setMenu(menu === "chats" ? null : "chats")}
          >
            <span>{title}</span>
            <ChevronDown size={13} />
          </button>
          {menu === "chats" && (
            <div
              role="menu"
              data-menu="chats"
              onKeyDown={menuKeys}
              className="dropdown cyiper-chat-menu"
            >
              <button
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  newChat();
                  setMenu(null);
                  textarea.current?.focus();
                }}
              >
                <Plus size={15} />
                New chat
              </button>
              <p className="dropdown-label">This sign-in session</p>
              <div className="max-h-60 overflow-y-auto scrollbar-thin">
                {conversations.map((item) => (
                  <div
                    className={`cyiper-history-row ${item.id === conversationId ? "active" : ""}`}
                    key={item.id}
                  >
                    <button
                      role="menuitem"
                      disabled={busy}
                      title={item.title}
                      onClick={() => {
                        selectChat(item.id);
                        setMenu(null);
                      }}
                    >
                      {item.title}
                    </button>
                    <button
                      role="menuitem"
                      disabled={busy}
                      aria-label={`Delete chat ${item.title}`}
                      onClick={() => {
                        setMenu(null);
                        setConfirmation({ id: item.id, title: item.title });
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
              {!conversations.length && (
                <p className="px-3 py-2 text-sm text-muted">
                  Temporary conversations appear here until you sign out or they
                  expire.
                </p>
              )}
              {conversations.length > 0 && (
                <button
                  role="menuitem"
                  disabled={busy}
                  className="text-red-600 dark:text-red-400"
                  onClick={() => {
                    setMenu(null);
                    setConfirmation({ all: true });
                  }}
                >
                  Clear all chats
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            className="icon-button"
            disabled={busy}
            aria-label={`New ${assistant.name} chat`}
            title="New chat"
            onClick={() => {
              newChat();
              textarea.current?.focus();
            }}
          >
            <SquarePen size={14} />
          </button>
          <button
            className="icon-button"
            aria-label="Close chat"
            title={`Close ${assistant.name}`}
            onClick={onClose}
          >
            <ChevronsLeft size={16} />
          </button>
        </div>
      </header>
      <div className="cyiper-identity">
        <AssistantAvatar assistant={assistant} small />
        <span>{assistant.name}</span>
        <small>{assistant.description}</small>
      </div>
      <div className="cyiper-scroll-host">
        <div
          ref={scroll}
          className="cyiper-scroll scrollbar-thin"
          onScroll={(event) => {
            const element = event.currentTarget;
            nearBottom.current =
              element.scrollHeight - element.scrollTop - element.clientHeight <
              80;
            setAtBottom(nearBottom.current);
          }}
        >
          {!messages.length ? (
            <div className="cyiper-welcome">
              <div className="cyiper-orbit" aria-hidden="true">
                <span>
                  <Layers size={18} />
                </span>
                <span>
                  <GraduationCap size={19} />
                </span>
                <span>
                  <BookOpen size={19} />
                </span>
                <span>
                  <Bot size={18} />
                </span>
              </div>
              <div className="cyiper-welcome-content">
                <div className="flex items-center justify-center gap-2.5">
                  <AssistantAvatar assistant={assistant} />
                  <span className="text-[28px] font-semibold tracking-[-0.05em]">
                    {assistant.name}
                  </span>
                </div>
                <h2>
                  {assistant.kind === "administration" ? (
                    <>
                      Your resources.
                      <br />
                      In good order.
                    </>
                  ) : (
                    <>
                      Your platform.
                      <br />A little clearer.
                    </>
                  )}
                </h2>
                <p>
                  {assistant.kind === "administration"
                    ? `Hi ${user.name.split(" ")[0]}! I can review resources you’re authorized to manage, help prepare learning content, and guide you through the admin workspace. You approve and apply every change.`
                    : `Hi ${user.name.split(" ")[0]}! Find your way around OpenLearn, locate a resource, or get a hand with the page you're on.`}
                </p>
                <button
                  className="cyiper-welcome-button"
                  onClick={() => {
                    nearBottom.current = true;
                    send(
                      assistant.kind === "administration"
                        ? "Help me review my authorized resources and drafts."
                        : "Help me discover the learning resources available to me.",
                    );
                  }}
                >
                  {assistant.kind === "administration"
                    ? "Review my resources"
                    : "Explore my learning resources"}
                </button>
              </div>
            </div>
          ) : (
            <div
              role="log"
              aria-label={`${assistant.name} conversation`}
              aria-live="polite"
              aria-relevant="additions"
              className="cyiper-messages"
            >
              {messages.map((message) =>
                message.role === "user" ? (
                  <UserMessage
                    message={message}
                    user={user}
                    onEdit={choose}
                    key={message.id}
                  />
                ) : (
                  <Answer
                    key={message.id}
                    message={message}
                    assistant={assistant}
                    retry={(prompt) => {
                      nearBottom.current = true;
                      send(prompt);
                    }}
                  />
                ),
              )}
            </div>
          )}
        </div>
        {!atBottom && messages.length > 0 && (
          <button
            className="cyiper-latest"
            onClick={() => {
              nearBottom.current = true;
              scroll.current.scrollTo({
                top: scroll.current.scrollHeight,
                behavior: "smooth",
              });
            }}
          >
            <ArrowDown size={14} />
            Latest message
          </button>
        )}
      </div>
      <footer className="cyiper-footer">
        <div className="cyiper-context">
          <div>
            <span>
              {assistant.kind === "administration"
                ? `${assistant.name} · OpenLearn assistant`
                : "OpenLearn assistant"}
            </span>
            <span className="cyiper-context-label">
              <BookOpen size={12} />
              {context}
            </span>
          </div>
          <p>Grounded in your resources. Chats end when you sign out.</p>
        </div>
        <form className="cyiper-composer" onSubmit={submit}>
          {voiceOpen && (
            <VoiceDictation
              onClose={() => setVoiceOpen(false)}
              onInsert={(text) => {
                const next = (draft + " " + text).trim();
                if (next.length > 4000) {
                  toast.error(
                    "That transcript exceeds the remaining message space. Shorten it before inserting.",
                  );
                  return false;
                }
                setDraft(next);
                textarea.current?.focus();
                return true;
              }}
            />
          )}
          <div className="cyiper-workspace-pill">
            <BookOpen size={12} />
            <span>OpenLearn</span>
          </div>
          <label htmlFor="cyiper-input" className="sr-only">
            Message {assistant.name}
          </label>
          <div className="cyiper-input-host">
            <textarea
              id="cyiper-input"
              ref={textarea}
              placeholder={
                focused
                  ? assistant.kind === "administration"
                    ? `Ask ${assistant.name} for help`
                    : "What can I help you with today?"
                  : ""
              }
              rows={2}
              aria-describedby="cyiper-message-limit"
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              value={draft}
              maxLength={4000}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
            {!draft && !focused && (
              <span
                key={placeholderIndex}
                className="cyiper-placeholder"
                aria-hidden="true"
              >
                {placeholders[placeholderIndex]}
              </span>
            )}
          </div>
          <div className="cyiper-composer-tools">
            <div className="flex items-center gap-2">
              {assistant.kind === "administration" && (
                <span className="cyiper-model atlas-model">
                  <AssistantAvatar assistant={assistant} small />
                  Atlas
                </span>
              )}
              <div className="cyiper-menu-host flex items-center">
                <button
                  type="button"
                  className="cyiper-prompt-button"
                  aria-haspopup="menu"
                  aria-expanded={menu === "prompts"}
                  onClick={() => setMenu(menu === "prompts" ? null : "prompts")}
                >
                  <BookOpen size={14} />
                  <span>Prompts</span>
                </button>
                {menu === "prompts" && (
                  <div
                    className="dropdown cyiper-prompts"
                    role="menu"
                    data-menu="prompts"
                    onKeyDown={menuKeys}
                  >
                    <p className="dropdown-label">
                      Try asking {assistant.name}
                    </p>
                    {suggestions.map((prompt) => (
                      <button
                        role="menuitem"
                        type="button"
                        key={prompt}
                        onClick={() => choose(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
                {voiceAvailable && (
                  <button
                    type="button"
                    className={`icon-button ${voiceOpen ? "text-accent" : ""}`}
                    aria-label="Start voice input"
                    aria-expanded={voiceOpen}
                    disabled={voiceOpen || busy}
                    onClick={() => {
                      setMenu(null);
                      setVoiceOpen(true);
                    }}
                  >
                    <Mic size={15} />
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {assistant.kind !== "administration" && (
                <span className="cyiper-model">
                  <AssistantAvatar assistant={assistant} small />
                  {assistant.name}
                </span>
              )}
              {busy ? (
                <button
                  type="button"
                  className="cyiper-send"
                  aria-label="Stop response"
                  onClick={stop}
                >
                  <Square size={12} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="cyiper-send"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                >
                  <ArrowUp size={18} />
                </button>
              )}
            </div>
          </div>
        </form>
        <div className="cyiper-composer-note" id="cyiper-message-limit">
          <span>
            {draft.length
              ? `${draft.length.toLocaleString()} / 4,000 characters`
              : "Max 4,000 characters"}
          </span>
          <span>Shift + Enter for a new line</span>
        </div>
      </footer>
      <Modal
        open={Boolean(confirmation)}
        onClose={() => setConfirmation(null)}
        title={confirmation?.all ? "Clear all chats?" : "Delete this chat?"}
        busy={deleting}
      >
        <p className="text-sm leading-6 text-muted">
          {confirmation?.all
            ? "This clears the temporary conversations in your current sign-in session."
            : `“${confirmation?.title}” and its messages will be permanently removed.`}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="secondary"
            disabled={deleting}
            onClick={() => setConfirmation(null)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            busy={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                if (confirmation.all) await clearChats();
                else await deleteChat(confirmation.id);
                setConfirmation(null);
                toast("Conversations updated.");
              } catch (error) {
                toast.error(error.message);
              } finally {
                setDeleting(false);
              }
            }}
          >
            {confirmation?.all ? "Clear chats" : "Delete chat"}
          </Button>
        </div>
      </Modal>
    </motion.aside>
  );
}
