export const EMPTY_API_STATE = Object.freeze({
  data: null,
  loading: true,
  error: null,
  refreshing: false,
});
export const IDLE_API_STATE = Object.freeze({
  ...EMPTY_API_STATE,
  loading: false,
});
export function clientCacheTtl(url) {
  const path = new URL(url, "https://openlearn.invalid").pathname;
  // Only the read-only MFA status/counts snapshot. Challenges, QR enrollment,
  // secrets and recovery codes never enter this cache.
  if (path === "/api/auth/mfa") return 15000;
  if (/^\/api\/resources\/[^/]+\/file$/.test(path)) return 0;
  if (/^\/api\/(auth|invitations|assistant|chat)(?:\/|$)/.test(path)) return 0;
  if (path.startsWith("/api/notifications")) return 5000;
  if (
    /^\/api\/(resources|categories|dashboard|profile|feedback|support)(?:\/|$)/.test(
      path,
    ) ||
    path.startsWith("/api/admin/")
  )
    return 60000;
  return 0;
}
function affected(url, mutation) {
  const path = new URL(mutation, "https://openlearn.invalid").pathname;
  if (path === "/api/auth/me") return true;
  if (path.startsWith("/api/auth/mfa/")) return url === "/api/auth/mfa";
  if (/^\/api\/resources\/[^/]+\/activity$/.test(path))
    return (
      url.startsWith("/api/dashboard") || url.startsWith("/api/admin/overview")
    );
  if (path.startsWith("/api/resources") || path.startsWith("/api/categories"))
    return (
      /^\/api\/(resources|categories|dashboard|feedback)(?:\?|\/|$)/.test(
        url,
      ) || /^\/api\/admin\/(overview|audit)/.test(url)
    );
  if (path.startsWith("/api/feedback"))
    return (
      /^\/api\/(feedback|dashboard|notifications)/.test(url) ||
      /^\/api\/admin\/(overview|audit)/.test(url)
    );
  if (path.startsWith("/api/notifications"))
    return url.startsWith("/api/notifications");
  if (path.startsWith("/api/admin/"))
    return url.startsWith("/api/admin/") || url.startsWith("/api/dashboard");
  if (path.startsWith("/api/notices"))
    return url.startsWith("/api/dashboard") || url.startsWith("/api/admin/");
  if (path.startsWith("/api/support")) return url.startsWith("/api/support");
  return path.startsWith("/api/profile");
}
function simpleResourceList(url) {
  const parsed = new URL(url, "https://openlearn.invalid");
  return (
    parsed.pathname === "/api/resources" &&
    [...parsed.searchParams.keys()].every((key) =>
      ["page", "pageSize"].includes(key),
    ) &&
    (!parsed.searchParams.get("page") ||
      parsed.searchParams.get("page") === "1")
  );
}

export function createApiDataCache({
  fetcher,
  now = Date.now,
  maximum = 120,
  requestTimeoutMs = 45000,
} = {}) {
  const records = new Map(),
    drafts = new Map();
  let retainCount = 0,
    disposed = false;
  const recordFor = (url) => {
    if (!records.has(url)) {
      records.set(url, {
        snapshot: EMPTY_API_STATE,
        expiresAt: 0,
        generation: 0,
        pending: null,
        controller: null,
        listeners: new Set(),
      });
      if (records.size > maximum)
        for (const [key, record] of records) {
          if (!record.listeners.size && !record.pending && key !== url) {
            records.delete(key);
            break;
          }
        }
    }
    return records.get(url);
  };
  const announce = (record) =>
    record.listeners.forEach((listener) => listener());
  function load(url) {
    const record = recordFor(url);
    if (disposed) return Promise.resolve(null);
    if (record.expiresAt > now() && record.snapshot.data !== null)
      return Promise.resolve(record.snapshot.data);
    if (record.pending) return record.pending;
    const generation = record.generation;
    const controller = new AbortController();
    const timeout = setTimeout(
      () =>
        controller.abort(
          new Error(
            "Loading is taking longer than expected. Please try again.",
          ),
        ),
      requestTimeoutMs,
    );
    record.controller = controller;
    record.snapshot = {
      ...record.snapshot,
      loading: record.snapshot.data === null,
      refreshing: true,
      error: null,
    };
    announce(record);
    const pending = Promise.resolve()
      .then(() => fetcher(url, { signal: controller.signal }))
      .then((data) => {
        if (!disposed && generation === record.generation) {
          record.expiresAt = now() + clientCacheTtl(url);
          record.snapshot = {
            data,
            loading: false,
            error: null,
            refreshing: false,
          };
          announce(record);
        }
        return data;
      })
      .catch((error) => {
        if (!disposed && generation === record.generation) {
          const keepData =
            ![401, 403].includes(error.status) && record.snapshot.data !== null;
          record.snapshot = {
            data: keepData ? record.snapshot.data : null,
            loading: false,
            error: keepData ? null : error,
            refreshing: false,
          };
          announce(record);
        }
        throw error;
      })
      .finally(() => {
        clearTimeout(timeout);
        if (record.pending === pending) {
          record.pending = null;
          record.controller = null;
        }
      });
    record.pending = pending;
    return pending;
  }
  function invalidate(url) {
    const record = records.get(url);
    if (!record) return;
    record.expiresAt = 0;
    record.generation++;
    record.controller?.abort();
    record.pending = null;
    record.snapshot = {
      ...record.snapshot,
      error: null,
      loading: record.snapshot.data === null,
      refreshing: Boolean(record.listeners.size),
    };
    announce(record);
    if (record.listeners.size) load(url).catch(() => {});
  }
  function mutate({ url, method, data }) {
    const resource = data?.resource;
    const deleted =
      data?.deletedIds ||
      (method === "DELETE" && /^\/api\/resources\/[^/]+$/.test(url)
        ? [url.split("/").pop()]
        : []);
    for (const [key, record] of records) {
      const previous = record.snapshot.data;
      if (resource && key === `/api/resources/${resource.id}` && previous)
        record.snapshot = {
          ...record.snapshot,
          data: { ...previous, resource },
        };
      if (
        previous?.resources &&
        (simpleResourceList(key) || deleted.length) &&
        (resource || deleted.length)
      ) {
        let rows = previous.resources,
          total = previous.total;
        const pageSize = previous.pageSize || 12;
        if (deleted.length) {
          const removed = rows.filter((item) => deleted.includes(item.id));
          rows = rows.filter((item) => !deleted.includes(item.id));
          total = Math.max(0, total - removed.length);
        }
        if (resource) {
          const present = rows.some((item) => item.id === resource.id);
          if (present)
            rows = rows.map((item) =>
              item.id === resource.id ? resource : item,
            );
          else if (method === "POST" && url === "/api/resources") {
            rows = [resource, ...rows].slice(0, pageSize);
            total++;
          }
        }
        record.snapshot = {
          ...record.snapshot,
          data: {
            ...previous,
            resources: rows,
            total,
            pages: Math.max(1, Math.ceil(total / pageSize)),
            start: total ? ((previous.page || 1) - 1) * pageSize + 1 : 0,
            end: Math.min(total, (previous.page || 1) * pageSize),
          },
        };
      }
      if (
        deleted.includes(
          new URL(key, "https://openlearn.invalid").pathname.split("/").at(-1),
        ) &&
        previous?.resource
      )
        record.snapshot = { ...EMPTY_API_STATE };
      if (affected(key, url)) invalidate(key);
    }
  }
  function clear() {
    disposed = true;
    for (const record of records.values()) {
      record.generation++;
      record.controller?.abort();
      record.snapshot = EMPTY_API_STATE;
      announce(record);
    }
    records.clear();
    drafts.clear();
  }
  return {
    snapshot: (url) => recordFor(url).snapshot,
    subscribe(url, listener) {
      const record = recordFor(url);
      record.listeners.add(listener);
      return () => record.listeners.delete(listener);
    },
    load,
    refresh(url) {
      if (!records.get(url)?.pending) invalidate(url);
    },
    invalidate,
    mutate,
    clear,
    retain() {
      disposed = false;
      retainCount++;
    },
    release() {
      retainCount--;
      queueMicrotask(() => {
        if (retainCount <= 0) clear();
      });
    },
    readDraft: (key) => drafts.get(key) || null,
    saveDraft(key, value) {
      if (disposed) return;
      drafts.delete(key);
      drafts.set(key, value);
      while (drafts.size > 6) drafts.delete(drafts.keys().next().value);
    },
    removeDraft: (key) => drafts.delete(key),
  };
}
