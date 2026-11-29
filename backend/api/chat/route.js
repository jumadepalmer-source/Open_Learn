import { z } from "zod";
import { httpError } from "@backend/lib/auth";
import { requireAssistantUser } from "@backend/lib/assistant-auth";
import { api, readJson } from "@backend/lib/api";
import { hit, tooManyAttempts } from "@backend/lib/rateLimit";
import { assistantResources } from "@backend/lib/assistant-context";
import {
  approvedNavigation,
  navigationInAnswer,
} from "@backend/lib/navigation";
import {
  replyReference,
  temporaryConversations,
} from "@backend/lib/conversation-store";
import { STAFF_PERMISSIONS, hasPermission } from "@backend/lib/permissions";
import { prisma } from "@backend/lib/db";
import { queueActivityNotification } from "@backend/lib/activity-notifications";
import { schedulePushDelivery } from "@backend/lib/schedule-push";
import { linkedSources } from "@shared/assistant-links.mjs";
export const runtime = "nodejs";
export const maxDuration = 120;
export const POST = api(async (request) => {
  const started = performance.now();
  const user = await requireAssistantUser();
  const assistantName = user.role === "student" ? "Cyiper" : "Atlas";
  const rate = hit(`assistant:${user.id}`, { max: 30, windowMs: 600000 });
  if (!rate.allowed)
    return tooManyAttempts(
      rate.retryAfter,
      "You have sent quite a few questions. Try again in a few minutes.",
    );
  const data = z
    .object({
      message: z.string().trim().min(1).max(4000),
      conversationId: z.string().min(1).max(100).nullable().optional(),
      currentPath: z
        .string()
        .max(300)
        .regex(/^\/dashboard(?:\/[^?#\\]*)?$/)
        .default("/dashboard"),
    })
    .parse(await readJson(request, 20000));
  if (!process.env.AI_SERVICE_TOKEN || process.env.AI_SERVICE_TOKEN.length < 32)
    throw httpError(
      503,
      `${assistantName} is waiting for its AI service connection. Please try again shortly.`,
    );
  const conversation = await temporaryConversations.begin(
    user,
    data.conversationId,
    data.message,
  );
  const upstreamAbort = new AbortController();
  await temporaryConversations.attach(
    user,
    conversation.id,
    conversation.leaseId,
    upstreamAbort,
  );
  const encoder = new TextEncoder();
  let disconnected = false,
    reader;
  const disconnect = () => {
    disconnected = true;
    upstreamAbort.abort();
    reader?.cancel().catch(() => {});
  };
  request.signal.addEventListener("abort", disconnect, { once: true });
  if (request.signal.aborted) disconnect();
  const stream = new ReadableStream({
    async start(controller) {
      let answer = "",
        complete = false,
        failed = false,
        firstTokenMs = null,
        outputTokens = 0,
        generationMs = 0;
      const sources = new Map(),
        actions = new Map(),
        stages = new Map();
      const send = (event) => {
        if (!disconnected)
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      const activity = (stage, label, state, durationMs) => {
        const previous = stages.get(stage);
        const now = performance.now();
        const elapsed = Number.isFinite(durationMs)
          ? Math.max(0, durationMs)
          : state !== "running" && previous
            ? now - previous.started
            : undefined;
        const entry = {
          stage,
          label,
          state,
          started: previous?.started || now,
          ...(elapsed === undefined ? {} : { durationMs: elapsed }),
        };
        stages.set(stage, entry);
        send({
          type: "activity",
          stage,
          label,
          state,
          ...(elapsed === undefined ? {} : { durationMs: Math.round(elapsed) }),
        });
      };
      const timeout = setTimeout(() => upstreamAbort.abort(), 110000);
      let sourceMap = new Map();
      try {
        send({ type: "meta", conversationId: conversation.id });
        activity("context", "Checking your learning space", "running");
        const resources = await assistantResources(
          user,
          data.message,
          data.currentPath,
          upstreamAbort.signal,
        );
        if (upstreamAbort.signal.aborted) throw new Error("Request stopped");
        for (const resource of resources) {
          const file = {
            fileName: resource.fileName,
            mimeType: resource.mimeType,
            fileSize: resource.fileSize,
            resourceType: resource.type,
          };
          sourceMap.set(resource.id, {
            id: resource.id,
            title: resource.title,
            href: resource.href,
            ...file,
          });
          for (const citation of resource.citations || [])
            sourceMap.set(citation.id, { ...citation, ...file });
        }
        // Send only scoped public file metadata before any answer text. This
        // lookup is distinct from citations: merely loading a file into the
        // context must not display it as a document used by the answer.
        send({
          type: "resource_catalog",
          resources: resources.map((resource) => sourceMap.get(resource.id)),
        });
        activity("context", "Learning context ready", "complete");
        const upstream = await fetch(
          `${process.env.AI_ENGINE_URL || "http://127.0.0.1:8001"}/v1/assistant/stream`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.AI_SERVICE_TOKEN}`,
            },
            body: JSON.stringify({
              message: data.message,
              current_path: data.currentPath,
              actor: {
                id: user.id,
                role: user.role,
                firstName: user.name.trim().split(/\s+/u)[0].slice(0, 80),
                educationLevel: user.educationLevel,
                curriculum: user.curriculum,
                permissions: STAFF_PERMISSIONS.filter((permission) =>
                  hasPermission(user, permission),
                ),
              },
              resources,
              history: conversation.history,
            }),
            signal: AbortSignal.any([upstreamAbort.signal, request.signal]),
            cache: "no-store",
          },
        );
        if (!upstream.ok || !upstream.body) {
          await upstream.body?.cancel();
          throw new Error("AI service unavailable");
        }
        reader = upstream.body.getReader();
        let buffer = "";
        const decoder = new TextDecoder();
        const handle = (line) => {
          if (!line.trim() || complete || failed) return;
          const event = JSON.parse(line);
          if (event.type === "delta" && typeof event.text === "string") {
            if (answer.length + event.text.length > 60000)
              throw new Error("Response limit reached");
            if (firstTokenMs === null)
              firstTokenMs = performance.now() - started;
            answer += event.text;
            send({ type: "delta", text: event.text });
          } else if (event.type === "activity")
            activity(
              String(event.stage).slice(0, 150),
              String(event.label).slice(0, 200),
              ["running", "complete", "failed"].includes(event.state)
                ? event.state
                : "running",
              event.duration_ms,
            );
          else if (event.type === "usage") {
            if (Number.isFinite(event.output_tokens))
              outputTokens += Math.max(0, event.output_tokens);
            if (Number.isFinite(event.generation_ms))
              generationMs += Math.max(0, event.generation_ms);
          } else if (event.type === "sources" && Array.isArray(event.sources)) {
            for (const source of event.sources)
              if (sourceMap.has(source.id))
                sources.set(source.id, sourceMap.get(source.id));
            send({ type: "sources", sources: [...sources.values()] });
          } else if (event.type === "navigation") {
            const action = approvedNavigation(user, event.href);
            if (action) {
              actions.set(action.href, action);
              send({ type: "actions", actions: [...actions.values()] });
            }
          } else if (event.type === "error") {
            failed = true;
            send({
              type: "error",
              message:
                typeof event.message === "string"
                  ? event.message.slice(0, 300)
                  : `${assistantName} could not complete this answer.`,
              code: "model_error",
            });
          } else if (event.type === "done") complete = true;
        };
        while (!disconnected) {
          const { value, done } = await reader.read();
          buffer += done
            ? decoder.decode()
            : decoder.decode(value, { stream: true });
          if (buffer.length > 262144) throw new Error("Invalid event stream");
          let index;
          while ((index = buffer.indexOf("\n")) >= 0) {
            handle(buffer.slice(0, index));
            buffer = buffer.slice(index + 1);
          }
          if (done) {
            if (buffer.trim()) handle(buffer);
            break;
          }
          if (complete || failed) {
            await reader.cancel();
            break;
          }
        }
        if (!complete && !failed && !disconnected)
          throw new Error("The response ended early");
        if (complete && !answer.trim()) throw new Error("Empty response");
        if (complete) {
          for (const action of navigationInAnswer(user, answer))
            actions.set(action.href, action);
          if (actions.size)
            send({ type: "actions", actions: [...actions.values()] });
        }
      } catch {
        failed = !upstreamAbort.signal.aborted && !disconnected;
        complete = false;
        if (!disconnected)
          send({
            type: "error",
            message: failed
              ? `${assistantName} could not finish this response. Please try again shortly.`
              : "This response was stopped. You can try again.",
            code: failed ? "model_error" : "interrupted",
          });
      } finally {
        clearTimeout(timeout);
        request.signal.removeEventListener("abort", disconnect);
        upstreamAbort.abort();
        for (const source of linkedSources(
          answer,
          [...sourceMap.values()],
          new URL(request.url).origin,
        ))
          if (!sources.has(source.id)) sources.set(source.id, source);
        if (sources.size)
          send({ type: "sources", sources: [...sources.values()] });
        for (const entry of stages.values())
          if (entry.state === "running")
            activity(
              entry.stage,
              entry.label,
              complete ? "complete" : "unconfirmed",
            );
        const metrics = {
          totalMs: Math.round(performance.now() - started),
          firstTokenMs: firstTokenMs === null ? null : Math.round(firstTokenMs),
          ...(outputTokens > 0
            ? {
                outputTokens,
                generationMs: Math.round(generationMs),
                tokensPerSecond:
                  generationMs > 0
                    ? Math.round((outputTokens / (generationMs / 1000)) * 10) /
                      10
                    : null,
              }
            : {}),
          stages: [...stages.values()].map(({ started, ...entry }) => entry),
        };
        const messageId = await temporaryConversations.finish(
          user,
          conversation.id,
          conversation.leaseId,
          {
            content:
              answer ||
              (failed ? "This response did not finish." : "Response stopped."),
            sources: [...sources.values()],
            actions: [...actions.values()],
            status: complete ? "complete" : failed ? "error" : "interrupted",
            metrics,
          },
        );
        if (complete && messageId && !disconnected) {
          try {
            await prisma.$transaction((tx) =>
              queueActivityNotification(tx, user.id, "cyiper_replied", {
                messageId,
                sessionId: user.sessionId,
                assistantName,
              }),
            );
            schedulePushDelivery();
          } catch {
            console.error(
              "The completed assistant reply alert could not be queued.",
            );
          }
        }
        if (!disconnected) {
          send({ type: "metrics", metrics });
          if (complete && messageId)
            send({
              type: "done",
              messageId,
              replyRef: replyReference(messageId),
            });
          controller.close();
        }
        try {
          reader?.releaseLock();
        } catch {}
      }
    },
    cancel() {
      disconnect();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
