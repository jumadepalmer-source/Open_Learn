/* Only public static assets are cached. Account data and learning files always use the network. */
const VERSION = "openlearn-public-v6";
// Development only uses push; bypass asset caching so hot reload stays current.
const DEVELOPMENT =
  new URL(self.location.href).searchParams.get("development") === "true";
const OFFLINE = "/offline.html";
const PUBLIC_ASSETS = [
  OFFLINE,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/fonts/inter-variable.woff2",
  "/brand/openlearn-logo.png",
  "/icons/favicon-32.png",
  "/icon.png",
];
self.addEventListener("install", (event) => {
  if (DEVELOPMENT) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(PUBLIC_ASSETS)),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (key) => key.startsWith("openlearn-public-") && key !== VERSION,
              )
              .map((key) => caches.delete(key)),
          ),
        ),
      self.clients.claim(),
    ]),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "CLEAR_OPENLEARN_NOTIFICATIONS")
    event.waitUntil(
      self.registration.getNotifications().then((notifications) =>
        notifications.forEach((notification) => {
          if (notification.tag.startsWith("openlearn:")) notification.close();
        }),
      ),
    );
});

function notificationDestination(value) {
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin &&
      !url.username &&
      !url.password &&
      /^\/dashboard(?:\/|$)/.test(url.pathname)
      ? url.href
      : new URL("/dashboard/notifications", self.location.origin).href;
  } catch {
    return new URL("/dashboard/notifications", self.location.origin).href;
  }
}
self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload;
      try {
        payload = event.data?.json();
      } catch {
        return;
      }
      if (
        !payload ||
        typeof payload.id !== "string" ||
        !/^[A-Za-z0-9-]{1,100}$/.test(payload.id)
      )
        return;
      const title =
        typeof payload.title === "string"
          ? payload.title.slice(0, 100)
          : "An update from OpenLearn";
      const body =
        typeof payload.body === "string"
          ? payload.body.slice(0, 200)
          : "An update is waiting in your learning space.";
      await self.registration.showNotification(title, {
        body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: `openlearn:${payload.id}`,
        renotify: false,
        timestamp: Number.isFinite(payload.timestamp)
          ? payload.timestamp
          : Date.now(),
        data: { id: payload.id, href: notificationDestination(payload.href) },
      });
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      clients.forEach((client) =>
        client.postMessage({
          type: "OPENLEARN_NOTIFICATION_RECEIVED",
          category: payload.category,
        }),
      );
      if (
        typeof payload.deliveryId === "string" &&
        typeof payload.receiptToken === "string" &&
        /^[a-f0-9]{64}$/.test(payload.receiptToken)
      ) {
        await fetch("/api/notifications/receipts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "omit",
          body: JSON.stringify({
            id: payload.deliveryId,
            token: payload.receiptToken,
          }),
        }).catch(() => {});
      }
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const href = notificationDestination(event.notification.data?.href);
      const id = event.notification.data?.id;
      const read =
        typeof id === "string" && /^[A-Za-z0-9-]{1,100}$/.test(id)
          ? fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
              method: "POST",
              credentials: "include",
            }).catch(() => {})
          : Promise.resolve();
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const existing = windows
        .filter((client) => new URL(client.url).origin === self.location.origin)
        .sort((a, b) => {
          const score = (client) =>
            Number(new URL(client.url).pathname.startsWith("/dashboard")) * 4 +
            Number(client.focused) * 2 +
            Number(client.visibilityState === "visible");
          return score(b) - score(a);
        })[0];
      if (existing) {
        await existing.focus().catch(() => {});
        const handled = await new Promise((resolve) => {
          const channel = new MessageChannel();
          const requestId = crypto.randomUUID();
          const finish = (result) => {
            clearTimeout(timeout);
            channel.port1.close();
            resolve(result);
          };
          const timeout = setTimeout(() => finish(false), 2000);
          channel.port1.onmessage = (message) => {
            if (
              message.data?.type === "OPENLEARN_NOTIFICATION_HANDLED" &&
              message.data.requestId === requestId
            )
              finish(true);
          };
          try {
            existing.postMessage(
              { type: "OPENLEARN_NOTIFICATION_OPEN", requestId, href },
              [channel.port2],
            );
          } catch {
            finish(false);
          }
        });
        // A sleeping tab running an older build may not have the router bridge.
        // Current app windows acknowledge without discarding their private cache.
        if (!handled) await existing.navigate(href);
      } else await self.clients.openWindow(href);
      await read;
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  if (DEVELOPMENT) return;
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        async () => (await caches.match(OFFLINE)) || Response.error(),
      ),
    );
    return;
  }
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/dashboard") ||
    url.search
  )
    return;
  const isPublic =
    PUBLIC_ASSETS.includes(url.pathname) ||
    url.pathname.startsWith("/file-icons/") ||
    (url.pathname.startsWith("/_next/static/") &&
      /(?:^|[/-])[a-f0-9]{8,}\.(?:js|css)$/.test(url.pathname));
  if (!isPublic) return;
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (
        response.ok &&
        !response.headers.get("Cache-Control")?.includes("no-store")
      ) {
        const cache = await caches.open(VERSION);
        await cache.put(request, response.clone());
        const keys = await cache.keys();
        if (keys.length > 100) {
          const remove = keys.find(
            (key) => !PUBLIC_ASSETS.includes(new URL(key.url).pathname),
          );
          if (remove) await cache.delete(remove);
        }
      }
      return response;
    })(),
  );
});
