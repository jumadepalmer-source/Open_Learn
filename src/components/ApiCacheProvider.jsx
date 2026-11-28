"use client";
import { useEffect, useMemo } from "react";
import { ApiCacheContext } from "@/lib/api-cache-context";
import { createApiDataCache } from "@/lib/api-data-cache.mjs";
import { apiFetch } from "@/lib/api-request.mjs";
import { usePlatform } from "./PlatformContext";

export default function ApiCacheProvider({ children }) {
  const { user } = usePlatform();
  const scope = JSON.stringify([
    user.id,
    user.role,
    user.sessionVersion,
    user.sessionId,
    [...(user.staffPermissions || [])].sort(),
    [...(user.managedSubjectIds || [])].sort(),
  ]);
  const store = useMemo(
    () => createApiDataCache({ fetcher: apiFetch }),
    [scope],
  );
  useEffect(() => {
    store.retain();
    const channel =
      "BroadcastChannel" in window
        ? new BroadcastChannel("openlearn-data")
        : null;
    const mutation = (event) => {
      store.mutate(event.detail);
      channel?.postMessage({
        scope,
        url: event.detail.url,
        method: event.detail.method,
      });
    };
    if (channel)
      channel.onmessage = (event) => {
        if (event.data?.scope !== scope) return;
        store.mutate(event.data);
        if (
          /^\/api\/(resources|categories)(?:\/|$)/.test(event.data.url) &&
          !/^\/api\/resources\/[^/]+\/activity$/.test(event.data.url)
        )
          window.dispatchEvent(
            new CustomEvent("openlearn:resource-catalog-changed", {
              detail: { fromMutation: true },
            }),
          );
      };
    const catalog = (event) => {
      if (!event.detail?.fromMutation)
        store.mutate({ url: "/api/resources", method: "INVALIDATE" });
    };
    const logout = () => store.clear();
    window.addEventListener("openlearn:api-mutated", mutation);
    window.addEventListener("openlearn:signed-out", logout);
    window.addEventListener("openlearn:resource-catalog-changed", catalog);
    return () => {
      window.removeEventListener("openlearn:api-mutated", mutation);
      window.removeEventListener("openlearn:signed-out", logout);
      window.removeEventListener("openlearn:resource-catalog-changed", catalog);
      channel?.close();
      store.release();
    };
  }, [store, scope]);
  return (
    <ApiCacheContext.Provider value={store}>
      {children}
    </ApiCacheContext.Provider>
  );
}
