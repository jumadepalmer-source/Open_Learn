"use client";
import {
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useToast } from "@/components/ToastProvider";
import { apiFetch } from "./api-request.mjs";
import { ApiCacheContext } from "./api-cache-context";
import {
  clientCacheTtl,
  EMPTY_API_STATE,
  IDLE_API_STATE,
} from "./api-data-cache.mjs";
export { apiFetch };
export function useApi(url) {
  const toast = useToast();
  const provider = useContext(ApiCacheContext);
  const store = url && clientCacheTtl(url) ? provider : null;
  const subscribe = useCallback(
    (listener) => (store ? store.subscribe(url, listener) : () => {}),
    [store, url],
  );
  const snapshot = useCallback(
    () =>
      store ? store.snapshot(url) : url ? EMPTY_API_STATE : IDLE_API_STATE,
    [store, url],
  );
  const serverSnapshot = useCallback(
    () => (url ? EMPTY_API_STATE : IDLE_API_STATE),
    [url],
  );
  const cached = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (store) {
      store.load(url).catch(() => {});
      return;
    }
    if (!url) {
      setState({ data: null, loading: false, error: null });
      return;
    }
    const abort = new AbortController();
    setState((old) => ({ ...old, loading: true, error: null }));
    apiFetch(url, { signal: abort.signal })
      .then((data) => {
        if (!abort.signal.aborted)
          setState({ data, error: null, loading: false });
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          setState({ data: null, loading: false, error });
          toast.error(error.message);
        }
      });
    return () => abort.abort();
  }, [url, version, toast, store]);
  useEffect(() => {
    if (store && cached.error) toast.error(cached.error.message);
  }, [store, cached.error, toast]);
  const refresh = useCallback(
    (force = false) => {
      if (store) {
        if (force === true) store.invalidate(url);
        else store.refresh(url);
      } else setVersion((v) => v + 1);
    },
    [store, url],
  );
  return { ...(store ? cached : state), refresh };
}
