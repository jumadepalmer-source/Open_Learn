"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/client";
import { createTextStream } from "@/lib/streamed-text";
import { sessionSourceId } from "@/lib/session-channel.mjs";
import { assistantFor } from "@shared/assistant-personas.mjs";
import { useToast } from "./ui";
const PlatformContext = createContext(null);
export const usePlatform = () => useContext(PlatformContext);
function conversationMessages(conversation) {
  return conversation.messages.map((item, index) => ({
    ...item,
    serverId: item.id,
    activities: item.metrics?.stages || [],
    sources: item.sources || [],
    actions: item.actions || [],
    notice: item.status === "interrupted" ? "Response stopped." : null,
    error: item.status === "error" ? "This response did not finish." : null,
    prompt:
      item.role === "assistant"
        ? conversation.messages[index - 1]?.content
        : undefined,
    retry: item.status === "error" || item.status === "interrupted",
  }));
}

export function PlatformProvider({ initialUser, children }) {
  const [user, setUser] = useState(initialUser);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [libraryView, setLibraryView] = useState("cards");
  const [replyTarget, setReplyTarget] = useState(null);
  const [responseTarget, setResponseTarget] = useState(null);
  const handledReply = useRef(null);
  const resetScope = useRef(`${initialUser.id}:${initialUser.sessionVersion}`);
  const abort = useRef(null);
  const textStream = useRef(null);
  const currentRequest = useRef(0);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useToast();
  const assistantName = assistantFor(user)?.name || "assistant";
  useEffect(() => {
    try {
      const view = localStorage.getItem("openlearn:library-view");
      if (["cards", "grid", "list"].includes(view)) setLibraryView(view);
    } catch {}
  }, []);
  useEffect(() => {
    if (searchParams.get("assistant") === "open") {
      setOpen(true);
      const reference = searchParams.get("reply");
      if (
        /^[a-f0-9]{64}$/.test(reference || "") &&
        reference !== handledReply.current
      )
        setReplyTarget(reference);
    }
  }, [searchParams]);
  useEffect(() => {
    const openNotification = (event) => {
      const url = new URL(event.detail.href, window.location.origin);
      if (url.searchParams.get("assistant") !== "open") return;
      setOpen(true);
      const reference = url.searchParams.get("reply");
      if (/^[a-f0-9]{64}$/.test(reference || "")) {
        handledReply.current = null;
        setReplyTarget(reference);
      }
    };
    window.addEventListener("openlearn:notification-open", openNotification);
    return () =>
      window.removeEventListener(
        "openlearn:notification-open",
        openNotification,
      );
  }, []);
  useEffect(() => {
    if (!replyTarget) return;
    const displayed = messages.find(
      (message) => message.replyRef === replyTarget,
    );
    if (displayed) {
      handledReply.current = replyTarget;
      setResponseTarget({
        messageId: displayed.serverId || displayed.id,
        reference: replyTarget,
      });
      setReplyTarget(null);
      return;
    }
    if (busy) return;
    const controller = new AbortController();
    apiFetch(`/api/assistant/responses/${replyTarget}`, {
      signal: controller.signal,
    })
      .then(({ conversation, messageId }) => {
        if (controller.signal.aborted) return;
        setConversationId(conversation.id);
        setMessages(conversationMessages(conversation));
        handledReply.current = replyTarget;
        setResponseTarget({ messageId, reference: replyTarget });
        setReplyTarget(null);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        handledReply.current = replyTarget;
        setReplyTarget(null);
        toast.error(error.message);
      });
    return () => controller.abort();
  }, [replyTarget, messages, busy, toast]);
  // Cyiper is an on-demand platform assistant; learning resources stay primary.
  const toggle = useCallback(
    (value) =>
      setOpen((previous) => {
        const next = typeof value === "boolean" ? value : !previous;
        try {
          localStorage.setItem(
            `openlearn:cyiper:${initialUser.id}`,
            next ? "open" : "closed",
          );
        } catch {}
        return next;
      }),
    [initialUser.id],
  );
  const loadConversations = useCallback(async () => {
    try {
      const data = await apiFetch("/api/assistant/conversations");
      setConversations(data.conversations);
    } catch (error) {
      toast.error(error.message);
    }
  }, [toast]);
  useEffect(() => {
    if (open) loadConversations();
  }, [open, loadConversations]);
  useEffect(
    () => () => {
      currentRequest.current++;
      textStream.current?.cancel();
      abort.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const scope = `${initialUser.id}:${initialUser.sessionVersion}`;
    if (resetScope.current === scope) return;
    resetScope.current = scope;
    abort.current?.abort();
    currentRequest.current++;
    textStream.current?.cancel();
    textStream.current = null;
    abort.current = null;
    setBusy(false);
    setMessages([]);
    setConversations([]);
    setConversationId(null);
    setDraft("");
    setReplyTarget(null);
    setResponseTarget(null);
    handledReply.current = null;
    setUser(initialUser);
  }, [initialUser.id, initialUser.sessionVersion]);
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("openlearn-session");
    channel.onmessage = (event) => {
      if (
        event.data?.type === "session-ended" &&
        event.data.source !== sessionSourceId()
      ) {
        window.dispatchEvent(new Event("openlearn:signed-out"));
        currentRequest.current++;
        textStream.current?.cancel();
        abort.current?.abort();
        setMessages([]);
        setConversations([]);
        setConversationId(null);
        setDraft("");
        window.location.replace(
          initialUser.role === "student" ? "/login" : "/admin/login",
        );
      }
    };
    return () => channel.close();
  }, [initialUser.id, initialUser.role]);

  const send = async (input) => {
    const message = input.trim();
    if (!message || message.length > 4000 || abort.current) return;
    setOpen(true);
    setBusy(true);
    setDraft("");
    const controller = new AbortController();
    abort.current = controller;
    const requestId = ++currentRequest.current;
    const pendingId = crypto.randomUUID();
    const humanId = crypto.randomUUID();
    setMessages((old) => [
      ...old,
      { id: humanId, role: "user", content: message },
      {
        id: pendingId,
        role: "assistant",
        content: "",
        pending: true,
        activities: [],
        sources: [],
        resourceCatalog: [],
        actions: [],
        prompt: message,
      },
    ]);
    let receivedDone = false;
    let streamError = false;
    const patch = (update) => {
      if (requestId !== currentRequest.current) return;
      setMessages((old) =>
        old.map((item) =>
          item.id === pendingId
            ? typeof update === "function"
              ? update(item)
              : { ...item, ...update }
            : item,
        ),
      );
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const display = createTextStream({
      onText: (displayContent, content) => patch({ content, displayContent }),
      immediate: () => reduced.matches || document.hidden,
    });
    textStream.current = display;
    const flush = () => display.flush();
    const visibility = () => {
      if (document.hidden) display.flush();
    };
    controller.signal.addEventListener("abort", flush, { once: true });
    document.addEventListener("visibilitychange", visibility);
    try {
      const requestChat = (id) =>
        fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message,
            conversationId: id,
            currentPath: pathname,
          }),
          signal: controller.signal,
        });
      let response = await requestChat(conversationId);
      if (response.status === 404 && conversationId) {
        await response.body?.cancel();
        setConversationId(null);
        setMessages((items) =>
          items.filter((item) => item.id === humanId || item.id === pendingId),
        );
        toast.info(
          "Your previous temporary chat expired. Starting a new chat with your message.",
        );
        response = await requestChat(null);
      }
      if (!response.ok) {
        const error = await response.json();
        if (error.conversationId) setConversationId(error.conversationId);
        throw new Error(error.error || `${assistantName} could not respond.`);
      }
      if (!response.body)
        throw new Error("Streaming is unavailable. Please try again.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const handle = (line) => {
        if (!line.trim() || requestId !== currentRequest.current) return;
        const event = JSON.parse(line);
        if (event.type === "meta") setConversationId(event.conversationId);
        else if (event.type === "delta") {
          display.append(event.text);
        } else if (event.type === "activity")
          patch((item) => ({
            ...item,
            activities: [
              ...item.activities.filter(
                (activity) => activity.stage !== event.stage,
              ),
              event,
            ],
          }));
        else if (event.type === "resource_catalog")
          patch({ resourceCatalog: event.resources });
        else if (event.type === "sources") patch({ sources: event.sources });
        else if (event.type === "actions") patch({ actions: event.actions });
        else if (event.type === "metrics") patch({ metrics: event.metrics });
        else if (event.type === "error") {
          if (!streamError) toast.error(event.message);
          streamError = true;
          patch({ error: event.message, retry: true });
        } else if (event.type === "done") {
          receivedDone = true;
          if (event.messageId)
            patch({ serverId: event.messageId, replyRef: event.replyRef });
        }
      };
      try {
        while (true) {
          const { done, value } = await reader.read();
          buffer += done
            ? decoder.decode()
            : decoder.decode(value, { stream: true });
          let index;
          while ((index = buffer.indexOf("\n")) >= 0) {
            handle(buffer.slice(0, index));
            buffer = buffer.slice(index + 1);
          }
          if (done) {
            if (buffer.trim()) handle(buffer);
            break;
          }
        }
      } finally {
        reader.releaseLock();
      }
      if (!receivedDone && !streamError)
        throw new Error("The response ended early. Please try again.");
      if (!streamError) await display.finish();
      if (controller.signal.aborted)
        throw new DOMException("Stopped", "AbortError");
    } catch (error) {
      if (controller.signal.aborted) {
        toast.info(`${assistantName}’s response was stopped.`);
        patch({ notice: "Response stopped.", retry: true });
      } else {
        toast.error(
          error.message ||
            `Could not reach ${assistantName}. Please try again.`,
        );
        patch({
          error:
            error.message ||
            `Could not reach ${assistantName}. Please try again.`,
          retry: true,
        });
      }
    } finally {
      display.flush();
      display.cancel();
      controller.signal.removeEventListener("abort", flush);
      document.removeEventListener("visibilitychange", visibility);
      patch((item) => ({
        ...item,
        pending: false,
        activities: item.activities.map((activity) => ({
          ...activity,
          state:
            activity.state === "running"
              ? receivedDone
                ? "complete"
                : "unconfirmed"
              : activity.state,
        })),
      }));
      if (requestId === currentRequest.current) {
        abort.current = null;
        textStream.current = null;
        setBusy(false);
        loadConversations();
      }
    }
  };
  const newChat = () => {
    if (busy) return;
    setMessages([]);
    setConversationId(null);
    setDraft("");
  };
  const selectChat = async (id) => {
    if (busy) return;
    try {
      const { conversation } = await apiFetch(
        `/api/assistant/conversations/${id}`,
      );
      setConversationId(id);
      setMessages(conversationMessages(conversation));
      setDraft("");
    } catch (error) {
      if (error.status === 404) {
        setConversations((items) => items.filter((item) => item.id !== id));
        if (conversationId === id) newChat();
        toast.info("That temporary chat has expired. Start a new chat.");
        return;
      }
      toast(error.message, true);
    }
  };
  const deleteChat = async (id) => {
    await apiFetch(`/api/assistant/conversations/${id}`, { method: "DELETE" });
    if (conversationId === id) newChat();
    await loadConversations();
  };
  const clearChats = async () => {
    await apiFetch("/api/assistant/conversations", { method: "DELETE" });
    newChat();
    await loadConversations();
  };
  const ask = (prompt) => {
    setOpen(true);
    setDraft(prompt);
  };
  return (
    <PlatformContext.Provider
      value={{
        user,
        setUser,
        open,
        toggle,
        messages,
        conversationId,
        responseTarget,
        conversations,
        busy,
        draft,
        setDraft,
        libraryView,
        setLibraryView,
        send,
        newChat,
        selectChat,
        deleteChat,
        clearChats,
        stop: () => abort.current?.abort(),
        ask,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
}
