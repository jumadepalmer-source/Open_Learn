import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { randomUUID } from "node:crypto";
import { MessageChannel } from "node:worker_threads";
import {
  notificationRoute,
  handleNotificationNavigation,
} from "../src/lib/notification-navigation.mjs";

const origin = "https://learn.example.test";
test("notification navigation uses the client router and acknowledges only safe own-origin dashboard destinations", () => {
  const calls = [],
    acknowledgements = [];
  const event = {
    origin,
    data: {
      type: "OPENLEARN_NOTIFICATION_OPEN",
      href: origin + "/dashboard/library/notes",
      requestId: "request",
    },
    ports: [{ postMessage: (message) => acknowledgements.push(message) }],
  };
  assert.ok(
    handleNotificationNavigation(event, {
      origin,
      onOpen: (href) => calls.push(["open", href]),
      navigate: (href) => calls.push(["route", href]),
    }),
  );
  assert.deepEqual(calls, [
    ["open", "/dashboard/library/notes"],
    ["route", "/dashboard/library/notes"],
  ]);
  assert.deepEqual(acknowledgements, [
    { type: "OPENLEARN_NOTIFICATION_HANDLED", requestId: "request" },
  ]);
  for (const href of [
    "https://other.test/dashboard",
    "//other.test/dashboard",
    "javascript:alert(1)",
    "/login",
    "/dashboard\\admin",
    origin + "/dashboard\n",
  ])
    assert.equal(notificationRoute(href, origin), null);
});

async function workerFixture(windows) {
  const handlers = new Map(),
    calls = [];
  runInNewContext(
    await readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
    {
      URL,
      MessageChannel,
      crypto: { randomUUID },
      setTimeout,
      clearTimeout,
      fetch: async (href) => {
        calls.push(["read", href]);
      },
      self: {
        location: { href: origin + "/sw.js", origin },
        addEventListener: (name, handler) => handlers.set(name, handler),
        clients: {
          matchAll: async () => windows,
          openWindow: async (href) => calls.push(["new", href]),
        },
      },
    },
  );
  return {
    calls,
    async click(href) {
      let task;
      handlers.get("notificationclick")({
        notification: {
          data: { id: "alert-one", href },
          close: () => calls.push(["close"]),
        },
        waitUntil: (pending) => {
          task = pending;
        },
      });
      await task;
    },
  };
}
test("the real service-worker handler focuses an existing dashboard and never reloads an acknowledged app window", async () => {
  const clientCalls = [];
  const dashboard = {
    url: origin + "/dashboard/library",
    focused: false,
    visibilityState: "hidden",
    focus: async () => clientCalls.push("focus"),
    navigate: async () => clientCalls.push("reload"),
    postMessage: (event, ports) => {
      clientCalls.push(event.href);
      ports[0].postMessage({
        type: "OPENLEARN_NOTIFICATION_HANDLED",
        requestId: event.requestId,
      });
      ports[0].close();
    },
  };
  const homepage = {
    url: origin + "/",
    focused: true,
    visibilityState: "visible",
    focus: async () => clientCalls.push("wrong-window"),
  };
  const worker = await workerFixture([homepage, dashboard]);
  await worker.click("/dashboard?assistant=open&reply=" + "a".repeat(64));
  assert.deepEqual(clientCalls, [
    "focus",
    origin + "/dashboard?assistant=open&reply=" + "a".repeat(64),
  ]);
  assert.ok(!worker.calls.some(([type]) => type === "new"));
});
test("a notification opens a new window only when no same-origin app window is available", async () => {
  const worker = await workerFixture([{ url: "https://other.test/dashboard" }]);
  await worker.click("/dashboard/library/notes");
  assert.ok(
    worker.calls.some(
      ([type, href]) =>
        type === "new" && href === origin + "/dashboard/library/notes",
    ),
  );
});
